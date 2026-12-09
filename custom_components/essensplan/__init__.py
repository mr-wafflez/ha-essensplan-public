"""Local meal planner with recipes and a generated native shopping list."""
import asyncio
import logging

from .compat import vol
from homeassistant.components import websocket_api
from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (CONF_COOK_NOTIFY, CONF_MEAL_NAMES, CONF_MEALS_PER_DAY, CONF_NUTRITION_ENABLED, CONF_OFF_PASSWORD, CONF_OFF_STAGING, CONF_OFF_USER,
                    DEFAULT_MEALS_PER_DAY, DOMAIN, PLATFORMS, parse_meal_names)
from .listeners import Listeners
from .model import (CATEGORIES, NUTRITION_OPERATIONS, OPERATIONS, UNDOABLE_OPERATIONS, auto_tags, initial_state, mutate, normalize_state,
                    shopping, shopping_week)
from .frontend import async_register_frontend, async_setup_frontend_entry, async_unload_frontend_entry
from .sync import ShoppingSync
from .nutrition import candidates, ingredient_overview, search_index, summary, totals
from .products import ProductLookup
from .kitchen import Kitchen

_LOGGER = logging.getLogger(__name__)


class Planner(Listeners):
    def __init__(self, hass, meals_per_day=DEFAULT_MEALS_PER_DAY, *, nutrition_enabled=False, meal_names=()):
        self.hass = hass
        self.meals_per_day = meals_per_day
        self.meal_names = list(meal_names)
        self.nutrition_enabled = nutrition_enabled
        self.products = None
        self.store = Store(hass, 1, DOMAIN)
        self.state = initial_state()
        self.lock = asyncio.Lock()
        self.listeners = set()
        self._derived = (None, None, None)
        self._undo = None  # (revision after the change, state before it)

    @staticmethod
    def today():
        return dt_util.now().date().isoformat()

    def shopping(self):
        """Only the shopping list; cheap, for the to-do entity and the sync."""
        return shopping(self.state, self.today())

    def shopping_state(self):
        return {'shopping': self.shopping(), 'revision': self.state['revision']}

    def _computed(self):
        """Nutrition summaries and automatic tags, computed once per stored state."""
        state, nutrition, computed = self._derived
        if state is not self.state or nutrition != self.nutrition_enabled:
            ingredients = self.state.get('ingredients', {})
            computed = {'auto_tags': {rid: tags for rid, recipe in self.state['recipes'].items()
                                      if (tags := auto_tags(recipe, ingredients))}}
            if self.nutrition_enabled:
                # Compact on purpose: every open card loads this snapshot. The ingredient
                # list is fetched separately by the dialogs that need it.
                computed['nutrition'] = {rid: summary(totals(recipe, ingredients))
                                         for rid, recipe in self.state['recipes'].items()}
            self._derived = self.state, self.nutrition_enabled, computed
        return computed

    def snapshot(self):
        """Everything a card shows. The state is replaced, never changed in place, so no copy is needed."""
        today = self.today()
        products = self.products
        return {**self.state, **self._computed(), 'meals_per_day': self.meals_per_day, 'meal_names': self.meal_names,
                'modules': {'nutrition': self.nutrition_enabled,
                            'contribute': bool(self.nutrition_enabled and products and products.can_contribute),
                            'contribute_test_server': bool(products and products.auth is not None)},
                'categories': list(CATEGORIES), 'today': today,
                'shopping': shopping(self.state, today), 'shopping_week': shopping_week(self.state, today)}

    async def change(self, operation, payload, revision=None):
        async with self.lock:
            if revision is not None and revision != self.state['revision']:
                raise ValueError('Daten wurden inzwischen geändert. Bitte neu laden und erneut versuchen.')
            if operation in NUTRITION_OPERATIONS and not self.nutrition_enabled:
                raise ValueError('Das Nährwertmodul ist deaktiviert')
            if operation == 'undo':
                if not self._undo or self._undo[0] != self.state['revision']:
                    raise ValueError('Das lässt sich nicht mehr rückgängig machen.')
                new = {**self._undo[1], 'revision': self.state['revision'] + 1}
            else:
                new = mutate(self.state, operation, payload, self.today(), self.meals_per_day)
            await self.store.async_save(new)
            self._undo = (new['revision'], self.state) if operation in UNDOABLE_OPERATIONS else None
            self.state = new
            self.notify()
            return self.snapshot()


def _planner(hass, connection, msg, nutrition=False):
    """The loaded planner, or None after sending the matching error."""
    planner = hass.data.get(DOMAIN)
    if nutrition and (planner is None or not planner.nutrition_enabled):
        connection.send_error(msg['id'], 'not_enabled', 'Das Nährwertmodul ist deaktiviert')
        return None
    if planner is None:
        connection.send_error(msg['id'], 'not_loaded', 'Essensplan ist nicht geladen')
    return planner


async def async_setup(hass, config):
    await async_register_frontend(hass)
    for command in (ws_get, ws_change, ws_nutrition_search, ws_barcode_lookup, ws_product_search, ws_ingredients,
                    ws_product_contribute, ws_subscribe, ws_cook, ws_cook_subscribe):
        websocket_api.async_register_command(hass, command)
    async def sync_shopping_list(call):
        planner = hass.data.get(DOMAIN)
        if planner is None:
            raise HomeAssistantError('Essensplan ist nicht geladen')
        await planner.sync.sync_now(call.data['retry_unconfirmed'])
    hass.services.async_register(DOMAIN, 'sync_shopping_list', sync_shopping_list,
        schema=vol.Schema({vol.Optional('retry_unconfirmed', default=False): bool}))
    return True


async def async_setup_entry(hass, entry):
    planner = Planner(
        hass,
        entry.options.get(CONF_MEALS_PER_DAY, DEFAULT_MEALS_PER_DAY),
        nutrition_enabled=entry.options.get(CONF_NUTRITION_ENABLED, False),
        meal_names=parse_meal_names(entry.options.get(CONF_MEAL_NAMES)) or (),
    )
    if planner.nutrition_enabled:
        await hass.async_add_executor_job(search_index)
        account = None
        if entry.options.get(CONF_OFF_USER) and entry.options.get(CONF_OFF_PASSWORD):
            account = (entry.options[CONF_OFF_USER], entry.options[CONF_OFF_PASSWORD])
        planner.products = ProductLookup(async_get_clientsession(hass), account,
                                         entry.options.get(CONF_OFF_STAGING, False))
    planner.state = normalize_state(await planner.store.async_load() or initial_state())
    planner.sync = ShoppingSync(hass, entry, planner)
    planner.kitchen = Kitchen(hass, planner, entry.options.get(CONF_COOK_NOTIFY, []))
    await planner.kitchen.load()
    hass.data[DOMAIN] = planner
    entry.async_on_unload(async_track_time_change(hass, planner.notify, hour=0, minute=0, second=0))
    try:
        await async_setup_frontend_entry(hass)
        await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
        await planner.sync.start()
        planner.kitchen.register_voice()
        entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    except Exception:
        planner.kitchen.unload()
        await planner.sync.stop()
        async_unload_frontend_entry(hass)
        hass.data.pop(DOMAIN, None)
        raise
    return True


async def async_unload_entry(hass, entry):
    if await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        hass.data[DOMAIN].kitchen.unload()
        await hass.data[DOMAIN].sync.stop()
        async_unload_frontend_entry(hass)
        hass.data.pop(DOMAIN, None)
        return True
    return False


async def _async_options_updated(hass, entry):
    await hass.config_entries.async_reload(entry.entry_id)


@websocket_api.websocket_command({vol.Required('type'): 'essensplan/get'})
@websocket_api.async_response
async def ws_get(hass, connection, msg):
    if (planner := _planner(hass, connection, msg)) is None:
        return
    connection.send_result(msg['id'], planner.snapshot())


@websocket_api.websocket_command({
    vol.Required('type'): 'essensplan/change',
    vol.Required('operation'): vol.In([*OPERATIONS, 'undo']),
    vol.Required('payload'): dict,
    vol.Required('revision'): vol.All(int, vol.Range(min=0)),
})
@websocket_api.async_response
async def ws_change(hass, connection, msg):
    # Meal data is shared household data, writable by ordinary authenticated users,
    # like a household to-do list. Read-only dashboard mode is not an access boundary.
    if (planner := _planner(hass, connection, msg)) is None:
        return
    try:
        result = await planner.change(msg['operation'], msg['payload'], msg['revision'])
    except (ValueError, KeyError, TypeError, AttributeError) as err:
        connection.send_error(msg['id'], 'invalid_input', str(err))
    except (OSError, HomeAssistantError):
        _LOGGER.exception('Essensplan konnte nicht gespeichert werden')
        connection.send_error(msg['id'], 'save_failed', 'Speichern fehlgeschlagen; Details im HA-Protokoll')
    else:
        connection.send_result(msg['id'], result)


@websocket_api.websocket_command({
    vol.Required('type'): 'essensplan/nutrition_search',
    vol.Required('queries'): [str],
})
@websocket_api.async_response
async def ws_nutrition_search(hass, connection, msg):
    if (planner := _planner(hass, connection, msg, nutrition=True)) is None:
        return
    queries = msg['queries']
    if len(queries) > 100 or any(len(query) > 200 for query in queries):
        connection.send_error(msg['id'], 'invalid_input', 'Zu viele oder zu lange Suchbegriffe')
        return
    recipes, ingredients = planner.state['recipes'], planner.state.get('ingredients', {})
    results = await hass.async_add_executor_job(
        lambda: [candidates(query, recipes, ingredients) for query in queries])
    connection.send_result(msg['id'], results)


@websocket_api.websocket_command({
    vol.Required('type'): 'essensplan/barcode_lookup',
    vol.Required('barcode'): str,
})
@websocket_api.async_response
async def ws_barcode_lookup(hass, connection, msg):
    if (planner := _planner(hass, connection, msg, nutrition=True)) is None:
        return
    try:
        product = await planner.products.find(msg['barcode'], planner.state)
    except (ValueError, TypeError, AttributeError) as err:
        connection.send_error(msg['id'], 'lookup_failed', str(err))
    else:
        connection.send_result(msg['id'], product)


@websocket_api.websocket_command({
    vol.Required('type'): 'essensplan/product_search',
    vol.Required('query'): str,
})
@websocket_api.async_response
async def ws_product_search(hass, connection, msg):
    if (planner := _planner(hass, connection, msg, nutrition=True)) is None:
        return
    try:
        products = await planner.products.search(msg['query'])
    except (ValueError, TypeError, AttributeError) as err:
        connection.send_error(msg['id'], 'search_failed', str(err))
    else:
        connection.send_result(msg['id'], products)


@websocket_api.websocket_command({vol.Required('type'): 'essensplan/ingredients'})
@websocket_api.async_response
async def ws_ingredients(hass, connection, msg):
    if (planner := _planner(hass, connection, msg, nutrition=True)) is None:
        return
    state = planner.state
    result = await hass.async_add_executor_job(ingredient_overview, state)
    connection.send_result(msg['id'], {'revision': state['revision'], 'ingredient_list': result})


@websocket_api.websocket_command({vol.Required('type'): 'essensplan/subscribe'})
@callback
def ws_subscribe(hass, connection, msg):
    """Tell open cards about changes and the new day instead of letting them poll."""
    if (planner := _planner(hass, connection, msg)) is None:
        return

    @callback
    def forward():
        connection.send_message(websocket_api.event_message(msg['id'], {
            'revision': planner.state['revision'], 'today': planner.today()}))

    connection.subscriptions[msg['id']] = planner.subscribe(forward)
    connection.send_result(msg['id'])


@websocket_api.websocket_command({
    vol.Required('type'): 'essensplan/product_contribute',
    vol.Required('product'): dict,
    vol.Required('consent'): True,
})
@websocket_api.async_response
async def ws_product_contribute(hass, connection, msg):
    """Add a product or its missing nutrition facts to Open Food Facts (public, ODbL / CC BY-SA)."""
    if (planner := _planner(hass, connection, msg, nutrition=True)) is None:
        return
    try:
        result = await planner.products.contribute(msg['product'])
    except (ValueError, TypeError, AttributeError) as err:
        connection.send_error(msg['id'], 'contribute_failed', str(err))
    else:
        connection.send_result(msg['id'], result)


COOK_ACTIONS = ['start', 'update', 'end', 'missing', 'timer_start', 'timer_pause', 'timer_resume', 'timer_cancel']


@websocket_api.websocket_command({
    vol.Required('type'): 'essensplan/cook',
    vol.Required('action'): vol.In(COOK_ACTIONS),
    vol.Optional('payload', default={}): dict,
})
@websocket_api.async_response
async def ws_cook(hass, connection, msg):
    """Cooking sessions and timers, shared by every open card and by Assist."""
    if (planner := _planner(hass, connection, msg)) is None:
        return
    try:
        state, ref = await planner.kitchen.act(msg['action'], msg['payload'])
    except (ValueError, KeyError, TypeError) as err:
        connection.send_error(msg['id'], 'invalid_input', str(err))
    except (OSError, HomeAssistantError):
        _LOGGER.exception('Kochmodus konnte nicht gespeichert werden')
        connection.send_error(msg['id'], 'save_failed', 'Speichern fehlgeschlagen; Details im HA-Protokoll')
    else:
        connection.send_result(msg['id'], {**state, 'ref': ref})


@websocket_api.websocket_command({vol.Required('type'): 'essensplan/cook_subscribe'})
@callback
def ws_cook_subscribe(hass, connection, msg):
    """Send the cooking state now and after every change; it is small, so it is sent whole."""
    if (planner := _planner(hass, connection, msg)) is None:
        return

    @callback
    def forward():
        connection.send_message(websocket_api.event_message(msg['id'], planner.kitchen.snapshot()))

    connection.subscriptions[msg['id']] = planner.kitchen.subscribe(forward)
    connection.send_result(msg['id'])
    forward()
