/* Unit tests for the text rules of the local screenshot import. No browser, no OCR engine. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const load = () => import(pathToFileURL(path.join(__dirname, '../custom_components/essensplan/frontend/recipe-ocr.mjs')).href);

test('a liter read as a digit or capital I is corrected for liquids', async () => {
  const {fixLiterAmount} = await load();
  for (const [read, fixed] of [
    ['11 Gemüsebrühe', '1 l Gemüsebrühe'], ['21 Wasser', '2 l Wasser'], ['0,51 Milch', '0,5 l Milch'],
    ['1,51 Hühnerbrühe', '1,5 l Hühnerbrühe'], ['1 I Gemüsefond', '1 l Gemüsefond'], ['1I Apfelsaft', '1 l Apfelsaft'],
    ['1| Kokosmilch', '1 l Kokosmilch'], ['11 trockener Weißwein', '1 l trockener Weißwein'],
  ]) assert.equal(fixLiterAmount(read), fixed, read);
});

test('counts of other things and lines with a unit stay as read', async () => {
  const {fixLiterAmount} = await load();
  for (const line of ['11 Eier', '11 Lasagneplatten', '1 l Gemüsebrühe', '1 l Milch', '200 ml Sahne', '12 Kartoffeln',
    '111 Wasser', '11 ml Essig', '1 Brühwürfel', '11 g Butter', 'Wasser', '2 EL Öl'])
    assert.equal(fixLiterAmount(line), line, line);
});

test('the corrected line parses as one liter', async () => {
  const {fixLiterAmount, parseIngredientLines} = await load();
  assert.deepEqual(parseIngredientLines(fixLiterAmount('11 Gemüsebrühe')), [{name: 'Gemüsebrühe', quantity: '1', unit: 'l'}]);
});
