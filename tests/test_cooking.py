"""Cooking sessions, timers and spoken durations; no Home Assistant needed."""
from datetime import datetime, timedelta, timezone
import importlib.util
from pathlib import Path
import sys
from types import ModuleType
import unittest

component = Path(__file__).parents[1] / 'custom_components/essensplan'
package = ModuleType('essensplan_cooking_test')
package.__path__ = [str(component)]
sys.modules[package.__name__] = package
for name in ('nutrition', 'model', 'cooking'):
    spec = importlib.util.spec_from_file_location(f'{package.__name__}.{name}', component / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
cooking = sys.modules[f'{package.__name__}.cooking']
model = sys.modules[f'{package.__name__}.model']

NOW = datetime(2026, 12, 2, 18, 0, tzinfo=timezone.utc)
RECIPES = {'r1': {'id': 'r1', 'name': 'Bolognese', 'servings': '4', 'steps': ['Zwiebel würfeln.', 'Hack anbraten, 10-12 Min. köcheln.'],
                  'ingredients': [{'name': 'Hackfleisch', 'quantity': '500', 'unit': 'g'},
                                  {'name': 'Zwiebel', 'quantity': None, 'unit': ''},
                                  {'name': 'passierte Tomaten', 'quantity': '1', 'unit': 'l'}]}}


class DurationTests(unittest.TestCase):
    def test_spoken_and_typed_durations(self):
        cases = {'10 Minuten': 600, 'zehn Minuten': 600, 'eine halbe Stunde': 1800, 'anderthalb Stunden': 5400,
                 '90 Sekunden': 90, '1:30': 90, '5': 300, '1,5 Stunden': 5400, 'eine Stunde und 20 Minuten': 4800,
                 'fünf Minuten': 300, 'zweieinhalb Minuten': 150}
        for text, seconds in cases.items():
            self.assertEqual(cooking.parse_duration(text), seconds, text)
        for bad in ('', 'bald', None, '25 Stunden'):
            self.assertIsNone(cooking.parse_duration(bad), bad)

    def test_step_timers_take_lower_bound_and_skip_duplicates(self):
        self.assertEqual(cooking.step_timers('10-12 Min. köcheln, dann 10 Minuten ruhen, 1,5 Std. backen, 30 Sek. mixen'),
                         [{'seconds': 600, 'label': '10 Min.'}, {'seconds': 5400, 'label': '1 Std. 30 Min.'},
                          {'seconds': 30, 'label': '30 Sek.'}])
        self.assertEqual(cooking.step_timers('Minze hacken, 180 Grad'), [])


class SessionTests(unittest.TestCase):
    def act(self, action, payload, now=NOW, servings=None):
        self.state, ref = cooking.cook(self.state, action, payload, now, RECIPES, servings)
        return ref

    def setUp(self):
        self.state = cooking.initial_cooking()

    def test_start_reuses_the_same_dish_and_uses_planned_portions(self):
        sid = self.act('start', {'recipe_id': 'r1', 'date': '2026-12-02', 'slot': 0}, servings='2')
        self.assertEqual(self.state['sessions'][sid]['portions'], '2')
        self.assertEqual(self.act('start', {'recipe_id': 'r1', 'date': '2026-12-02', 'slot': 0}), sid)
        other = self.act('start', {'recipe_id': 'r1'})
        self.assertNotEqual(other, sid)
        self.assertEqual((self.state['sessions'][other]['portions'], self.state['active']), ('4', other))
        with self.assertRaises(ValueError):
            self.act('start', {'recipe_id': 'weg'})
        with self.assertRaises(ValueError):
            self.act('start', {'recipe_id': 'r1', 'date': '2026-12-02'})

    def test_update_validates_and_is_atomic(self):
        sid = self.act('start', {'recipe_id': 'r1'})
        self.act('update', {'session_id': sid, 'step': 2, 'checked': [2, 0, 0], 'portions': '2,5', 'overrides': {'0': '400'}})
        session = self.state['sessions'][sid]
        self.assertEqual((session['step'], session['checked'], session['portions'], session['overrides']),
                         (2, [0, 2], '2.5', {'0': '400'}))
        before = self.state
        for bad in ({'step': 3}, {'checked': [3]}, {'portions': 0}, {'overrides': {'1': '5'}}, {'overrides': {'0': '-1'}},
                    {'step': 1, 'checked': ['x']}):
            with self.assertRaises(ValueError, msg=bad):
                self.act('update', {'session_id': sid, **bad})
        self.assertIs(self.state, before)
        self.assertEqual(cooking.scaled_amount(RECIPES['r1'], session, 0), '400 g Hackfleisch')
        self.assertEqual(cooking.scaled_amount(RECIPES['r1'], session, 2), '0,63 l passierte Tomaten')

    def test_timers_run_pause_resume_and_ring(self):
        sid = self.act('start', {'recipe_id': 'r1'})
        tid = self.act('timer_start', {'seconds': 600, 'session_id': sid, 'step': 2})
        timer = self.state['timers'][tid]
        self.assertEqual((timer['label'], timer['state'], timer['ends_at']), ('10 Min.', 'running', '2026-12-02T18:10:00+00:00'))
        self.act('timer_pause', {'timer_id': tid}, NOW + timedelta(minutes=4))
        self.assertEqual((self.state['timers'][tid]['state'], self.state['timers'][tid]['remaining']), ('paused', 360))
        self.act('timer_resume', {'timer_id': tid}, NOW + timedelta(minutes=30))
        self.assertEqual(self.state['timers'][tid]['ends_at'], '2026-12-02T18:36:00+00:00')
        self.assertEqual(cooking.expire(self.state, NOW + timedelta(minutes=35)), [])
        self.assertEqual(cooking.expire(self.state, NOW + timedelta(minutes=36)), [tid])
        self.assertEqual(self.state['timers'][tid]['state'], 'ringing')
        self.act('timer_cancel', {'timer_id': tid})
        self.assertEqual(self.state['timers'], {})
        for bad in ({'seconds': 0}, {'seconds': 86401}, {'seconds': '60'}, {'seconds': 60, 'session_id': 'weg'}):
            with self.assertRaises(ValueError):
                self.act('timer_start', bad)
        for _ in range(cooking.MAX_TIMERS):
            self.act('timer_start', {'seconds': 60})
        with self.assertRaises(ValueError):
            self.act('timer_start', {'seconds': 60})

    def test_end_removes_session_timers_and_old_sessions_expire(self):
        sid = self.act('start', {'recipe_id': 'r1'})
        self.act('timer_start', {'seconds': 60, 'session_id': sid})
        free = self.act('timer_start', {'seconds': 60})
        self.act('end', {'session_id': sid})
        self.assertEqual((list(self.state['timers']), self.state['sessions'], self.state['active']), ([free], {}, None))
        old = self.act('start', {'recipe_id': 'r1'}, NOW - timedelta(hours=25))
        cooking.cleanup(self.state, NOW)
        self.assertNotIn(old, self.state['sessions'])

    def test_find_spoken_ingredient(self):
        recipe = RECIPES['r1']
        self.assertEqual(cooking.find_ingredient(recipe, 'Hack'), 0)
        self.assertEqual(cooking.find_ingredient(recipe, 'Tomaten'), 2)
        self.assertEqual(cooking.find_ingredient(recipe, 'Zwiebeln'), 1)
        self.assertIsNone(cooking.find_ingredient(recipe, 'Sahne'))


class SectionTests(unittest.TestCase):
    def test_sections_do_not_shop_count_or_cook(self):
        self.assertTrue(cooking.is_section('Für die Soße:'))
        self.assertFalse(cooking.is_section('Alles mischen: dann backen.'))
        self.assertFalse(cooking.is_section(':'))
        nutrition = sys.modules[f'{package.__name__}.nutrition']
        self.assertTrue(nutrition.ignored_by_default('Für den Teig:'))
        state = model.mutate(model.initial_state(), 'save_recipe', {'name': 'Lasagne', 'servings': 4, 'steps': ['Für die Soße:', 'Köcheln.'],
            'ingredients': [{'name': 'Für die Soße:', 'quantity': '', 'unit': ''}, {'name': 'Tomaten', 'quantity': '400', 'unit': 'g'}]}, '2026-12-02')
        rid = next(iter(state['recipes']))
        state = model.mutate(state, 'set_meal', {'date': '2026-12-02', 'recipe_id': rid, 'servings': 4}, '2026-12-02')
        self.assertEqual([i['summary'] for i in model.shopping(state, '2026-12-02')], ['400 g Tomaten'])
        self.assertEqual(model.auto_tags(state['recipes'][rid], {}), ['vegetarisch'])


class KitchenModelTests(unittest.TestCase):
    TODAY = '2026-12-02'

    def change(self, state, op, payload):
        return model.mutate(state, op, payload, self.TODAY)

    def test_missing_items_join_the_shopping_week(self):
        state = model.initial_state()
        state = self.change(state, 'add_extra', {'id': 'a' * 32, 'text': '500 g Hackfleisch'})
        state = self.change(state, 'add_extra', {'id': 'a' * 32, 'text': '500 g Hackfleisch'})
        items = model.shopping(state, self.TODAY)
        self.assertEqual([(i['summary'], i['extra']) for i in items], [('500 g Hackfleisch', 'a' * 32)])
        state = self.change(state, 'complete', {'uid': items[0]['uid'], 'completed': True})
        self.assertTrue(model.shopping(state, self.TODAY)[0]['completed'])
        state = self.change(state, 'remove_extra', {'id': 'a' * 32})
        self.assertEqual((model.shopping(state, self.TODAY), state['completed']), ([], []))
        for bad in ({'id': 'x', 'text': 'Salz'}, {'id': 'b' * 32, 'text': ''}):
            with self.assertRaises(ValueError):
                self.change(state, 'add_extra', bad)
        # Extras of a past week drop out of the list and, after eight weeks, out of the storage.
        old = {**state, 'extras': [{'id': 'c' * 32, 'text': 'Mehl', 'week': '2026-09-28'}]}
        self.assertEqual(model.shopping(old, self.TODAY), [])
        self.assertEqual([e['id'] for e in self.change(old, 'add_extra', {'id': 'd' * 32, 'text': 'Ei'})['extras']], ['d' * 32])

    def test_feedback_note_rating_image_survive_edits(self):
        state = self.change(model.initial_state(), 'save_recipe', {'name': 'Curry', 'servings': 2, 'ingredients': [], 'steps': []})
        rid = next(iter(state['recipes']))
        image = '/api/image/serve/' + 'f' * 32 + '/original'
        state = self.change(state, 'recipe_feedback', {'id': rid, 'note': ' weniger Salz ', 'rating': 4, 'image': image,
                                                       'cooked': True})
        state = self.change(state, 'save_recipe', {'id': rid, 'name': 'Curry', 'servings': 2, 'ingredients': [], 'steps': [],
                                                   'image': image})
        recipe = state['recipes'][rid]
        self.assertEqual((recipe['note'], recipe['rating'], recipe['cooked_count'], recipe['last_cooked']),
                         ('weniger Salz', 4, 1, self.TODAY))
        state = self.change(state, 'recipe_feedback', {'id': rid, 'note': '', 'rating': None})
        self.assertNotIn('note', state['recipes'][rid])
        self.assertNotIn('rating', state['recipes'][rid])
        for bad in ({'rating': 6}, {'note': 'x' * 2001}, {'image': 'https://example.org/a.jpg'}):
            with self.assertRaises(ValueError):
                self.change(state, 'recipe_feedback', {'id': rid, **bad})


if __name__ == '__main__':
    unittest.main()
