// Updates pushed by Home Assistant, the navigation and the detail view of today's dish.
const assert = require('node:assert/strict');

module.exports = {
 name: 'sync',
 covers: 'one push subscription, navigation, tap to details',
 async run({page, card, editRecipe, textImage, external}) {
 // Changes are pushed by Home Assistant: one subscription, a reload only for a new revision or day.
 await page.waitForFunction(()=>pushes.length===1);
 assert.deepEqual(await page.evaluate(()=>pushes[0].message),{type:'essensplan/subscribe'});
 const reloads=()=>page.evaluate(()=>calls.filter(c=>c.type==='essensplan/get').length);
 const before=await reloads();
 await page.evaluate(()=>pushes[0].callback({revision:state.revision,today:state.today}));
 assert.equal(await reloads(),before);
 // With the subscription, a changed sensor in a HA state update does not load a second time.
 await page.evaluate(()=>{card.hass={...hass,states:{'sensor.essensplan_heute':{last_updated:'neu',attributes:{essensplan:true}}}};});
 assert.equal(await reloads(),before);
 await page.evaluate(()=>{state.revision++;pushes[0].callback({revision:state.revision,today:state.today});});
 await page.waitForFunction(n=>calls.filter(c=>c.type==='essensplan/get').length===n+1,before);
 assert.match(await card.locator('#today').innerText(),/Hähnchen-Curry <sicher>/);
 assert.equal(await card.locator('nav [data-mode]').count(),4);
 assert.equal(await card.locator('nav [data-mode="today"]').getAttribute('aria-current'),'page');
 assert.equal(await card.locator('[data-act="week"]').count(),0);
 await card.locator('#today').click();
 assert.equal(await card.locator('h2').innerText(),'Hähnchen-Curry <sicher>');
 assert.match(await card.locator('ul').innerText(),/250 g Hähnchen/);
 },
};
