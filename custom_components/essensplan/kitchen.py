"""Home Assistant side of the cooking mode: storage, timers, notifications and Assist."""
import asyncio
from datetime import datetime
import logging
from uuid import uuid4

from homeassistant.core import callback
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .cooking import (cleanup, cook, duration_label, expire, find_ingredient, initial_cooking, is_section,
                      parse_duration, scaled_amount, step_timers)

_LOGGER = logging.getLogger(__name__)
EVENT_TIMER_FINISHED = 'essensplan_timer_finished'

# Sentences for Assist. Wildcards ({zeit}, {zutat}) are matched by Home Assistant's
# sentence triggers; "Kochtimer" keeps the built-in "Timer ..." intents untouched.
VOICE = {
    'next': ['nächster Schritt', 'Schritt weiter', 'weiter kochen', 'nächster Kochschritt'],
    'back': ['vorheriger Schritt', 'Schritt zurück', 'einen Schritt zurück'],
    'repeat': ['Schritt wiederholen', 'wiederhole den Schritt', 'lies den Schritt vor', 'was ist der aktuelle Schritt',
               'welcher Schritt ist dran'],
    'step_timer': ['Schritt Timer starten', 'starte den Schritt Timer', 'Timer für diesen Schritt'],
    'timer': ['Kochtimer {zeit}', 'Kochtimer für {zeit}', 'Kochtimer auf {zeit}', 'stelle einen Kochtimer auf {zeit}',
              'stelle einen Kochtimer für {zeit}'],
    'left': ['wie lange noch', 'wie lange läuft der Kochtimer noch', 'wie lange läuft der Kochtimer'],
    'amount': ['wie viel {zutat} brauche ich', 'wie viele {zutat} brauche ich', 'wie viel {zutat}', 'wie viele {zutat}'],
}


class Kitchen:
    def __init__(self, hass, planner, notify_services=()):
        self.hass = hass
        self.planner = planner
        self.notify_services = list(notify_services)
        self.store = Store(hass, 1, f'{DOMAIN}.cooking')
        self.state = initial_cooking()
        self.lock = asyncio.Lock()
        self.listeners = set()
        self._alarms = {}
        self._voice = None

    async def load(self):
        stored = await self.store.async_load() or initial_cooking()
        self.state = {**initial_cooking(), **stored}
        now = dt_util.utcnow()
        cleanup(self.state, now)
        expire(self.state, now)
        self._schedule()

    def unload(self):
        for cancel in self._alarms.values():
            cancel()
        self._alarms.clear()
        if self._voice:
            self._voice()
            self._voice = None

    def subscribe(self, listener):
        self.listeners.add(listener)
        return lambda: self.listeners.discard(listener)

    @callback
    def _notify(self):
        for listener in tuple(self.listeners):
            listener()

    def snapshot(self):
        return {'sessions': self.state['sessions'], 'timers': self.state['timers'], 'active': self.state.get('active'),
                'now': dt_util.utcnow().isoformat()}

    def _plan_servings(self, payload):
        date, slot = payload.get('date'), payload.get('slot')
        if date is None:
            return None
        meals = self.planner.state['plan'].get(date, [])
        meals = [meals] if isinstance(meals, dict) else meals
        meal = meals[slot] if isinstance(slot, int) and 0 <= slot < len(meals) else None
        return meal.get('cook_servings', meal['servings']) if meal else None

    async def act(self, action, payload):
        async with self.lock:
            now = dt_util.utcnow()
            if action == 'missing':
                new, ref = await self._missing(payload)
            else:
                new, ref = cook(self.state, action, payload, now, self.planner.state['recipes'],
                                self._plan_servings(payload) if action == 'start' else None)
            await self.store.async_save(new)
            self.state = new
            self._schedule()
            self._notify()
            return self.snapshot(), ref

    async def _missing(self, payload):
        """Put an ingredient on the shopping list as missing, or take it off again."""
        state = {**self.state, 'sessions': dict(self.state['sessions'])}
        session = state['sessions'].get(payload.get('session_id'))
        if session is None:
            raise ValueError('Diese Kochsitzung ist beendet.')
        recipe = self.planner.state['recipes'].get(session['recipe_id'])
        index = payload.get('index')
        if recipe is None or type(index) is not int or not 0 <= index < len(recipe['ingredients']):
            raise ValueError('Ungültige Zutat')
        session = state['sessions'][session['id']] = {**session, 'missing': dict(session.get('missing', {}))}
        key = str(index)
        if payload.get('missing') is True and key not in session['missing']:
            extra_id = uuid4().hex
            await self.planner.change('add_extra', {'id': extra_id, 'text': scaled_amount(recipe, session, index)})
            session['missing'][key] = extra_id
        elif payload.get('missing') is False and key in session['missing']:
            try:
                await self.planner.change('remove_extra', {'id': session['missing'][key]})
            except ValueError:
                pass  # already removed from the list by hand
            del session['missing'][key]
        session['updated'] = dt_util.utcnow().isoformat()
        return state, session['id']

    def _schedule(self):
        for cancel in self._alarms.values():
            cancel()
        self._alarms = {}
        for timer in self.state['timers'].values():
            if timer['state'] == 'running':
                when = datetime.fromisoformat(timer['ends_at'])
                self._alarms[timer['id']] = async_track_point_in_utc_time(self.hass, self._ring, when)

    async def _ring(self, _now):
        async with self.lock:
            rung = expire(self.state, dt_util.utcnow())
            if not rung:
                return
            await self.store.async_save(self.state)
            self._schedule()
        self._notify()
        for tid in rung:
            timer = self.state['timers'][tid]
            session = self.state['sessions'].get(timer.get('session_id')) or {}
            recipe = self.planner.state['recipes'].get(session.get('recipe_id'), {})
            self.hass.bus.async_fire(EVENT_TIMER_FINISHED, {'label': timer['label'], 'recipe': recipe.get('name'),
                                                            'timer_id': tid})
            for service in self.notify_services:
                self.hass.async_create_task(self.hass.services.async_call('notify', service, {
                    'title': 'Essensplan', 'message': f"Timer „{timer['label']}“ ist abgelaufen"
                    + (f" ({recipe['name']})" if recipe.get('name') else '') + '.'}))

    # --- Assist -------------------------------------------------------------------------

    def register_voice(self):
        """Register the cooking sentences with the default conversation agent, if it is there."""
        try:
            from homeassistant.components.conversation.agent_manager import get_agent_manager
            manager = get_agent_manager(self.hass)
            cancels = [manager.register_trigger(sentences=sentences, trigger_callback=self._listener(kind))
                       for kind, sentences in VOICE.items()]
        except Exception:  # noqa: BLE001 - voice control is optional
            _LOGGER.info('Sprachbefehle für den Kochmodus sind nicht verfügbar', exc_info=True)
            return

        def cancel_all():
            for cancel in cancels:
                cancel()
        self._voice = cancel_all

    def _listener(self, kind):
        async def heard(user_input, result):
            slots = {name: str(entity.text or entity.value).strip() for name, entity in result.entities.items()}
            try:
                return await self.voice(kind, slots)
            except ValueError as err:
                return str(err)
        return heard

    async def voice(self, kind, slots=None):
        """Answer one spoken cooking command; returns the sentence Assist says."""
        slots = slots or {}
        session = self.state['sessions'].get(self.state.get('active'))
        if kind == 'left':
            running = sorted((t for t in self.state['timers'].values() if t['state'] in ('running', 'paused')),
                             key=lambda t: t['ends_at'] or '')
            if not running:
                return 'Es läuft gerade kein Kochtimer.'
            now = dt_util.utcnow()
            parts = [f"{t['label']}: noch {duration_label(t['remaining'] if t['state'] == 'paused' else max(1, round((datetime.fromisoformat(t['ends_at']) - now).total_seconds())))}"
                     for t in running]
            return '. '.join(parts) + '.'
        if kind == 'timer':
            seconds = parse_duration(slots.get('zeit'))
            if not seconds:
                return 'Die Zeit habe ich nicht verstanden. Sag zum Beispiel: Kochtimer zehn Minuten.'
            await self.act('timer_start', {'seconds': seconds, 'label': duration_label(seconds),
                                           'session_id': session['id'] if session else None})
            return f'Kochtimer für {duration_label(seconds)} läuft.'
        if session is None:
            return 'Gerade ist kein Kochmodus offen. Starte ihn in den Rezeptdetails.'
        recipe = self.planner.state['recipes'].get(session['recipe_id'])
        if recipe is None:
            return 'Das Rezept gibt es nicht mehr.'
        step = session['step']
        if kind in ('next', 'back'):
            # Section headings ("Für die Soße:") are not steps of their own.
            delta = 1 if kind == 'next' else -1
            step += delta
            while 0 < step <= len(recipe['steps']) and is_section(recipe['steps'][step - 1]):
                step += delta
            step = min(max(step, 0), len(recipe['steps']))
            if step and is_section(recipe['steps'][step - 1]):
                step = session['step']
            await self.act('update', {'session_id': session['id'], 'step': step})
        if kind == 'amount':
            index = find_ingredient(recipe, slots.get('zutat'))
            if index is None:
                return f"{slots.get('zutat', 'Diese Zutat')} kommt in diesem Rezept nicht vor."
            item = recipe['ingredients'][index]
            if item['quantity'] is None and str(index) not in session.get('overrides', {}):
                return f"Für {item['name']} steht im Rezept keine Menge."
            return f'Du brauchst {scaled_amount(recipe, session, index)}.'
        if kind == 'step_timer':
            timers = step_timers(recipe['steps'][step - 1]) if step else []
            if not timers:
                return 'In diesem Schritt steht keine Zeit.'
            number = sum(1 for s in recipe['steps'][:step] if not is_section(s))
            await self.act('timer_start', {'seconds': timers[0]['seconds'], 'label': f"Schritt {number}: {timers[0]['label']}",
                                           'session_id': session['id'], 'step': step})
            return f"Timer für {timers[0]['label']} läuft."
        if step == 0:
            return f"{recipe['name']}: Zuerst die Zutaten bereitlegen. Sag nächster Schritt, wenn du so weit bist."
        real = [i for i, s in enumerate(recipe['steps'], 1) if not is_section(s)]
        number = real.index(step) + 1 if step in real else step
        text = recipe['steps'][step - 1]
        last = ' Das ist der letzte Schritt.' if real and step == real[-1] else ''
        heading = next((s.strip()[:-1] for s in reversed(recipe['steps'][:step - 1]) if is_section(s)), '')
        return f"{heading + ', ' if heading else ''}Schritt {number} von {len(real)}: {text}{last}"
