/* Unit tests for the cooking helpers of the card (step timers, scaled step text, sections). No browser. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('./card-source.cjs').cardSource() +
  '\nthis.__cook = {scaleStepText, stepTimers, durationLabel, stepListHTML, ingredientListHTML, isSection, isIngredientSection};';
const sandbox = {HTMLElement: class {}, customElements: {get: () => false, define() {}}, window: {customCards: []},
  location: {origin: 'http://test.local', search: ''}, history: {}, URL, URLSearchParams, Intl, Date, setTimeout, clearTimeout};
vm.runInNewContext(source, sandbox);
const c = sandbox.__cook;

test('step timers match the Python rules', () => {
  // Values come from the vm context; compare as JSON.
  assert.equal(JSON.stringify(c.stepTimers('10-12 Min. köcheln, dann 10 Minuten ruhen, 1,5 Std. backen, 30 Sek. mixen').map(t => [t.seconds, t.label])),
    JSON.stringify([[600, '10 Min.'], [5400, '1 Std. 30 Min.'], [30, '30 Sek.']]));
  assert.equal(c.stepTimers('Minze hacken, bei 180 Grad').length, 0);
  assert.equal(c.durationLabel(3725), '1 Std. 2 Min. 5 Sek.');
});

test('amounts in the step text follow the portions, times and temperatures do not', () => {
  const html = c.scaleStepText('500 g Hack mit 2 EL Öl 10 Minuten bei 180 Grad braten, 1,5 l Brühe <dazu>.', 0.5);
  assert.match(html, /<mark class="scaled" title="Im Rezept: 500 g">250 g<\/mark> Hack/);
  assert.match(html, /<mark class="scaled" title="Im Rezept: 2 EL">1 EL<\/mark>/);
  assert.match(html, /<mark class="scaled" title="Im Rezept: 1,5 l">0,75 l<\/mark>/);
  assert.match(html, /10 Minuten bei 180 Grad/);
  assert.match(html, /&lt;dazu&gt;/);
  assert.equal(c.scaleStepText('500 g <b>', 1), '500 g &lt;b&gt;');
  assert.equal(c.scaleStepText('2 Gläser und 3 Eier', 2), '2 Gläser und 3 Eier');
});

test('section headings group ingredients and steps, numbers count only real steps', () => {
  assert.equal(c.isSection('Für die Soße:'), true);
  assert.equal(c.isSection('Alles mischen: dann backen.'), false);
  assert.equal(c.isIngredientSection({name: 'Für den Teig:', quantity: null}), true);
  assert.equal(c.isIngredientSection({name: 'Mehl:', quantity: '200'}), false);
  const steps = c.stepListHTML(['Zwiebel würfeln.', 'Für die Soße:', 'Tomaten <rein>.', 'Köcheln.']);
  assert.equal(steps, '<ol start="1"><li>Zwiebel würfeln.</li></ol><h4 class="step-section">Für die Soße</h4><ol start="2"><li>Tomaten &lt;rein&gt;.</li><li>Köcheln.</li></ol>');
  const list = c.ingredientListHTML([{name: 'Für den Teig:', quantity: null}, {name: 'Mehl', quantity: '200', unit: 'g'}], i => i.name);
  assert.equal(list, '<ul class="ingredients"><li class="section" role="presentation"><h4>Für den Teig</h4></li><li>Mehl</li></ul>');
});
