"""Current meal, refreshed at local midnight and after every transaction."""
from homeassistant.components.sensor import SensorEntity
from homeassistant.helpers.entity import EntityCategory
from .const import DOMAIN
from .model import meals_for


async def async_setup_entry(hass, entry, async_add_entities):
    planner = hass.data[DOMAIN]
    async_add_entities([MealSensor(planner), SyncSensor(planner.sync), CookingSensor(planner)])


class MealSensor(SensorEntity):
    _attr_should_poll = False
    _attr_name = 'Essensplan Heute'
    _attr_unique_id = 'essensplan_today'
    _attr_icon = 'mdi:food-fork-drink'

    def __init__(self, planner):
        self.planner = planner

    async def async_added_to_hass(self):
        self.async_on_remove(self.planner.subscribe(self.async_write_ha_state))

    @property
    def native_value(self):
        data = self.planner.snapshot()
        names = [data['recipes'][m['recipe_id']]['name'] for m in meals_for(data, data['today'])
                 if m and m['recipe_id'] in data['recipes']]
        return (' · '.join(names) or 'Noch nichts geplant')[:255]

    @property
    def extra_state_attributes(self):
        data = self.planner.snapshot()
        meals = [{'slot': slot, **meal, 'name': data['recipes'].get(meal['recipe_id'], {}).get('name')}
                 for slot, meal in enumerate(meals_for(data, data['today'])) if meal]
        meal = meals[0] if meals else {}
        return {'essensplan': True, 'revision': data['revision'], 'date': data['today'],
                'recipe_id': meal.get('recipe_id'), 'servings': meal.get('servings'),
                'meals_per_day': data['meals_per_day'], 'meals': meals}


class SyncSensor(SensorEntity):
    _attr_should_poll = False
    _attr_name = 'Essensplan Synchronisation'
    _attr_unique_id = 'essensplan_sync_status'
    _attr_icon = 'mdi:sync'
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, sync):
        self.sync = sync

    async def async_added_to_hass(self):
        self.async_on_remove(self.sync.subscribe(self.async_write_ha_state))

    @property
    def native_value(self):
        return self.sync.state

    @property
    def extra_state_attributes(self):
        return {'enabled': self.sync.enabled, 'target': self.sync.target, 'last_success': self.sync.last_success,
                'error': self.sync.error}


class CookingSensor(SensorEntity):
    """What is being cooked right now, for automations such as brighter kitchen lights."""
    _attr_should_poll = False
    _attr_name = 'Essensplan Kochmodus'
    _attr_unique_id = 'essensplan_cooking'
    _attr_icon = 'mdi:chef-hat'

    def __init__(self, planner):
        self.planner = planner

    async def async_added_to_hass(self):
        self.async_on_remove(self.planner.kitchen.subscribe(self.async_write_ha_state))
        self.async_on_remove(self.planner.subscribe(self.async_write_ha_state))

    def _active(self):
        state = self.planner.kitchen.state
        session = state['sessions'].get(state.get('active'))
        recipe = self.planner.state['recipes'].get(session['recipe_id']) if session else None
        return session, recipe

    @property
    def native_value(self):
        session, recipe = self._active()
        return recipe['name'][:255] if recipe else 'aus'

    @property
    def extra_state_attributes(self):
        session, recipe = self._active()
        timers = [{'label': t['label'], 'state': t['state'], 'ends_at': t['ends_at'], 'remaining': t['remaining']}
                  for t in self.planner.kitchen.state['timers'].values()]
        return {'active': bool(recipe), 'recipe_id': recipe and recipe['id'],
                'step': session and session['step'], 'steps': recipe and len(recipe['steps']),
                'portions': session and session['portions'], 'sessions': len(self.planner.kitchen.state['sessions']),
                'timers': timers, 'ringing': any(t['state'] == 'ringing' for t in timers)}
