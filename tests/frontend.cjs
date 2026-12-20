/* Browser tests with a mocked HA WebSocket boundary. Requires Playwright and its Chromium.
   Every scenario in tests/browser/ starts on a fresh page with the same base data, so a failure
   points at one area and does not depend on the steps of another scenario.
   Run all: node tests/frontend.cjs   Run some: node tests/frontend.cjs week shopping */
const assert = require('node:assert/strict');
const {launch, openCard, textImage} = require('./browser/harness.cjs');

const SCENARIOS = ['sync', 'cooking', 'ocr', 'nutrition', 'recipes', 'editor', 'shopping', 'routes', 'week']
  .map(name => require(`./browser/${name}.cjs`));

(async () => {
  const only = process.argv.slice(2);
  const unknown = only.filter(name => !SCENARIOS.some(s => s.name === name));
  if (unknown.length) throw Error(`Unbekannte Szenarien: ${unknown.join(', ')}`);
  const browser = await launch();
  const failed = [];
  try {
    for (const scenario of SCENARIOS) {
      if (only.length && !only.includes(scenario.name)) continue;
      const ctx = await openCard(browser);
      try {
        await scenario.run({...ctx, textImage});
        assert.deepEqual(ctx.errors, [], 'no page errors');
        assert.deepEqual(ctx.external, [], 'no requests outside Home Assistant');
        console.log(`PASS ${scenario.name}: ${scenario.covers}`);
      } catch (err) {
        failed.push(scenario.name);
        console.error(`FAIL ${scenario.name}:`, err);
      } finally {
        await ctx.page.close();
      }
    }
  } finally { await browser.close(); }
  if (failed.length) { console.error(`FAILED: ${failed.join(', ')}`); process.exitCode = 1; }
  else console.log('PASS: all browser scenarios');
})().catch(err => { console.error(err); process.exitCode = 1; });
