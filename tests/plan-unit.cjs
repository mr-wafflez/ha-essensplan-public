/* Unit tests for the planning helpers of the card (cooking history, suggestions). No browser. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('./card-source.cjs').cardSource() +
  '\nthis.__plan = {lastCooked, cookedAgo, suggestMeals, daysBetween};';
const sandbox = {HTMLElement: class {}, customElements: {get: () => false, define() {}}, window: {customCards: []},
  location: {origin: 'http://test.local', search: ''}, history: {}, URL, URLSearchParams, Intl, Date, setTimeout, clearTimeout};
vm.runInNewContext(source, sandbox);
const p = sandbox.__plan;
const json = value => JSON.parse(JSON.stringify(value));

const recipes = {
  quick: {id: 'quick', name: 'Schnelle Pfanne', minutes: 20},
  slow: {id: 'slow', name: 'Schmorbraten', minutes: 120},
  fav: {id: 'fav', name: 'Lieblingsessen', minutes: 30, favorite: true, last_cooked: '2026-12-01'},
  old: {id: 'old', name: 'Alter Klassiker', minutes: 30, last_cooked: '2026-09-01'},
  planned: {id: 'planned', name: 'Schon geplant', minutes: 15},
};

test('last cooked combines the cooking mode mark and cooked plan entries', () => {
  const plan = {'2026-12-05': [{recipe_id: 'fav', cooked: true}], '2026-12-06': [{recipe_id: 'quick'}],
    '2026-12-20': [{recipe_id: 'old', cooked: true}]};
  const last = p.lastCooked(recipes, plan, '2026-12-09');
  assert.deepEqual(json([...last]), [['fav', '2026-12-05'], ['old', '2026-09-01']]);
  assert.equal(p.cookedAgo(undefined, '2026-12-09'), 'noch nie gekocht');
  assert.equal(p.cookedAgo('2026-12-08', '2026-12-09'), 'gestern gekocht');
  assert.equal(p.cookedAgo('2026-12-04', '2026-12-09'), 'vor 5 Tagen gekocht');
  assert.equal(p.cookedAgo('2026-11-11', '2026-12-09'), 'vor 4 Wochen gekocht');
  assert.equal(p.cookedAgo('2026-09-01', '2026-12-09'), 'vor 3 Monaten gekocht');
});

test('suggestions prefer long not cooked dishes and favourites, quick ones on weekdays, nothing planned nearby', () => {
  const plan = {'2026-12-12': [{recipe_id: 'planned', servings: '2'}]};
  const last = p.lastCooked(recipes, plan, '2026-12-09');
  // Thursday and Saturday: the slow roast drops behind on a weekday only.
  const [thursday, saturday] = json(p.suggestMeals({recipes, plan, last,
    places: [{date: '2026-12-10', slot: 0}, {date: '2026-12-26', slot: 0}]}));
  assert.ok(!thursday.includes('planned'), 'planned two days later');
  assert.ok(saturday.includes('planned'), 'two weeks later it is fine again');
  assert.deepEqual(thursday, ['old', 'quick', 'slow', 'fav'], 'cooked last week comes last, even as favourite');
  assert.ok(thursday.indexOf('slow') > thursday.indexOf('quick'), 'long dishes drop behind on weekdays');
  assert.deepEqual(saturday, ['old', 'slow', 'quick', 'planned', 'fav'], 'no weekday bonus on Saturday: equal scores, by name');
  const [nextWeek] = json(p.suggestMeals({recipes, plan, last, places: [{date: '2026-12-17', slot: 0}]}));
  assert.equal(nextWeek.at(-1), 'planned', 'planned five days earlier: offered, but last');
});
