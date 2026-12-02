"""Cooking mode in a real Home Assistant: WebSocket, timers, storage, shopping list and Assist.

Run inside the HA Python environment with the component path, e.g.
python tests/ha_runtime_cooking.py custom_components/essensplan
It uses a temporary configuration folder and never touches a running HA instance.
"""
import asyncio
import importlib.util
import json
import logging
from pathlib import Path
import sys
import tempfile
import types
from unittest.mock import MagicMock

from homeassistant.components import websocket_api
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.core import Context, HomeAssistant
from homeassistant import loader
from homeassistant.config_entries import ConfigEntries
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er, floor_registry as fr
from homeassistant.setup import async_setup_component


def load(component, name, filename):
    spec = importlib.util.spec_from_file_location(name, component / filename)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


async def verify(component):
    package = types.ModuleType('essensplan_cook_runtime')
    package.__path__ = [str(component)]
    sys.modules[package.__name__] = package
    integration = load(component, package.__name__ + '.integration', '__init__.py')
    kitchen_module = sys.modules[integration.Kitchen.__module__]

    with tempfile.TemporaryDirectory(prefix='essensplan-cook-runtime-') as directory:
        hass = HomeAssistant(directory)
        hass.config.language = 'de'
        loader.async_setup(hass)
        hass.config_entries = ConfigEntries(hass, {})
        await hass.config_entries.async_initialize()
        dr.async_setup(hass)
        await dr.async_load(hass)
        await er.async_load(hass)
        await ar.async_load(hass)
        await fr.async_load(hass)
        assert await async_setup_component(hass, 'homeassistant', {})
        for command in (integration.ws_cook, integration.ws_cook_subscribe, integration.ws_get):
            websocket_api.async_register_command(hass, command)
        planner = integration.Planner(hass)
        hass.data[integration.DOMAIN] = planner
        await planner.change('save_recipe', {'name': 'Bolognese', 'servings': 4,
            'steps': ['Zwiebel würfeln.', 'Für die Soße:', 'Hackfleisch anbraten und 10 Minuten köcheln.'],
            'ingredients': [{'name': 'Für die Soße:', 'quantity': '', 'unit': ''}, {'name': 'Hackfleisch', 'quantity': '500', 'unit': 'g'},
                            {'name': 'Zwiebel', 'quantity': '', 'unit': ''}]})
        rid = next(iter(planner.state['recipes']))
        planner.kitchen = integration.Kitchen(hass, planner)
        await planner.kitchen.load()

        sent = []
        connection = ActiveConnection(logging.getLogger('essensplan_cook_runtime'), hass, sent.append,
                                      MagicMock(is_admin=False, id='runtime-user'), MagicMock(), '127.0.0.1')

        def results(message_id):
            return [m if isinstance(m, dict) else json.loads(m) for m in sent
                    if (m if isinstance(m, dict) else json.loads(m)).get('id') == message_id]

        async def call(message_id, payload):
            connection.async_handle({'id': message_id, **payload})
            for _ in range(250):
                await asyncio.sleep(0.02)
                await hass.async_block_till_done()
                if [m for m in results(message_id) if m['type'] == 'result']:
                    break
            return [m for m in results(message_id) if m['type'] == 'result'][0]

        # Subscribers get the state right away and after every change.
        assert (await call(1, {'type': 'essensplan/cook_subscribe'}))['success']
        events = lambda: [m['event'] for m in results(1) if m['type'] == 'event']
        assert events()[-1]['sessions'] == {}
        got = await call(2, {'type': 'essensplan/cook', 'action': 'start', 'payload': {'recipe_id': rid}})
        assert got['success'], got
        sid = got['result']['ref']
        got = await call(3, {'type': 'essensplan/cook', 'action': 'update',
                             'payload': {'session_id': sid, 'step': 1, 'checked': [0], 'portions': 2}})
        assert got['success'] and events()[-1]['sessions'][sid]['step'] == 1, got
        got = await call(4, {'type': 'essensplan/cook', 'action': 'update', 'payload': {'session_id': sid, 'step': 4}})
        assert not got['success'] and got['error']['code'] == 'invalid_input', got

        # Missing ingredients go on the generated shopping list and come off again.
        got = await call(5, {'type': 'essensplan/cook', 'action': 'missing',
                             'payload': {'session_id': sid, 'index': 1, 'missing': True}})
        assert got['success'], got
        assert [i['summary'] for i in planner.snapshot()['shopping']] == ['250 g Hackfleisch'], planner.snapshot()['shopping']
        await call(6, {'type': 'essensplan/cook', 'action': 'missing', 'payload': {'session_id': sid, 'index': 1, 'missing': False}})
        assert planner.snapshot()['shopping'] == [] and planner.kitchen.state['sessions'][sid]['missing'] == {}

        # A timer runs in Home Assistant and rings when its time is up, with an event for automations.
        fired = []
        hass.bus.async_listen(kitchen_module.EVENT_TIMER_FINISHED, lambda event: fired.append(event.data))
        got = await call(7, {'type': 'essensplan/cook', 'action': 'timer_start',
                             'payload': {'seconds': 1, 'label': 'Nudeln', 'session_id': sid}})
        tid = got['result']['ref']
        for _ in range(150):
            await asyncio.sleep(0.02)
            await hass.async_block_till_done()
            if fired:
                break
        assert fired and fired[0]['label'] == 'Nudeln' and fired[0]['recipe'] == 'Bolognese', fired
        assert planner.kitchen.state['timers'][tid]['state'] == 'ringing'
        assert events()[-1]['timers'][tid]['state'] == 'ringing'

        # Everything survives a restart: a new Kitchen loads the stored sessions and timers.
        await planner.kitchen.store.async_save(planner.kitchen.state)
        reloaded = integration.Kitchen(hass, planner)
        await reloaded.load()
        assert reloaded.state['sessions'][sid]['step'] == 1 and reloaded.state['timers'][tid]['state'] == 'ringing'
        reloaded.unload()

        # Assist: the cooking sentences reach the active session through the real conversation agent.
        # No web server in this test: http counts as loaded and only takes view registrations.
        hass.http = MagicMock()
        hass.config.components.add('http')
        assert await async_setup_component(hass, 'conversation', {})
        await hass.async_block_till_done()
        planner.kitchen.register_voice()
        assert planner.kitchen._voice is not None
        from homeassistant.components.conversation import async_converse

        async def say(text):
            result = await async_converse(hass, text, None, Context(), language='de')
            return result.response.speech['plain']['speech']

        # The section heading is skipped and named; numbers count only real steps.
        assert (await say('nächster Schritt')).startswith('Für die Soße, Schritt 2 von 2: Hackfleisch anbraten')
        assert planner.kitchen.state['sessions'][sid]['step'] == 3
        assert await say('wie viel Hackfleisch brauche ich') == 'Du brauchst 250 g Hackfleisch.'
        assert await say('wie viel Zwiebel brauche ich') == 'Für Zwiebel steht im Rezept keine Menge.'
        assert await say('Schritt Timer starten') == 'Timer für 10 Min. läuft.'
        assert 'Schritt 2: 10 Min.' in [t['label'] for t in planner.kitchen.state['timers'].values()]
        assert await say('Kochtimer zwanzig Minuten') == 'Kochtimer für 20 Min. läuft.'
        assert (await say('wie lange noch')).startswith('Schritt 2: 10 Min.: noch')
        assert (await say('Schritt zurück')).startswith('Schritt 1 von 2')

        got = await call(8, {'type': 'essensplan/cook', 'action': 'end', 'payload': {'session_id': sid}})
        assert got['success'] and got['result']['sessions'] == {}
        assert await say('nächster Schritt') == 'Gerade ist kein Kochmodus offen. Starte ihn in den Rezeptdetails.'
        planner.kitchen.unload()
        await hass.async_stop(force=True)
    print('PASS: real HA cooking sessions over WebSocket, validation, missing items on the shopping list, '
          'timer rings with event, storage after restart, Assist sentences for steps, amounts and timers')


if __name__ == '__main__':
    asyncio.run(verify(Path(sys.argv[1])))
