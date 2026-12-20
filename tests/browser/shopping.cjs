// The shopping list: ticking, amounts for open items, supermarket sections and the shopping week.
const assert = require('node:assert/strict');

module.exports = {
 name: 'shopping',
 covers: 'checklist, open amounts, sections, done items, shopping week',
 async run({page, card, editRecipe, textImage, external}) {
 await card.locator('[data-mode="shopping"]').click();await card.locator('[data-check="s1"]').check();
 assert(await page.evaluate(()=>calls.some(c=>c.operation==='complete'&&c.payload.completed)));
 await page.evaluate(()=>{
  state.shopping.push({uid:'s2',amount_key:'open',ingredient:'Paprika',summary:'Paprika (Menge offen)',completed:false});
  card.data=structuredClone(state);card.render();
 });
 await card.locator('[data-amount="open"]').click();
 await card.locator('#shopping-quantity').fill('2');
 await card.locator('#shopping-unit').selectOption('stück');
 await card.locator('dialog [type=submit]').click();
 assert.match(await card.locator('[data-check="s2"]').locator('..').innerText(),/2 stück Paprika/);
 // Grouped by supermarket section; checked items fold away under "Erledigt".
 await page.evaluate(()=>{
  state.shopping=[{uid:'g1',summary:'2 Zwiebeln',section:'Obst & Gemüse',completed:false},
   {uid:'g2',summary:'200 g Feta',section:'Kühlregal',completed:false},
   {uid:'g3',summary:'1 Gurke',section:'Obst & Gemüse',completed:true}];
  card.data=structuredClone(state);card.render();
 });
 assert.deepEqual(await card.locator('h3.shop-section').allTextContents(),['Obst & Gemüse 1','Kühlregal 1']);
 assert.equal(await card.locator('details.shop-done summary').innerText(),'Erledigt (1)');
 assert.equal(await card.locator('details.shop-done [data-check="g3"]').count(),1);
 assert.equal(await card.locator('details.shop-done').evaluate(d=>d.open),false);
 // The shopping week changes only through its own arrows, never back before this week.
 await page.evaluate(()=>{state.shopping_week='2026-10-12';state.revision++;card.setConfig({mode:'shopping'});return card.load();});
 assert.match(await card.locator('.shopping-week').innerText(),/Diese Woche/);
 assert(await card.locator('[data-shopping-shift="-7"]').isDisabled());
 await card.locator('[data-shopping-shift="7"]').click();
 await card.locator('.shopping-week',{hasText:'Nächste Woche'}).waitFor();
 assert.equal(await page.evaluate(()=>state.shopping_week),'2026-10-19');
 await card.locator('[data-shopping-shift="-7"]').click();
 await card.locator('.shopping-week',{hasText:'Diese Woche'}).waitFor();
 },
};
