// The recipe editor and the first planning of a new recipe; colors of both designs.
const assert = require('node:assert/strict');

module.exports = {
 name: 'editor',
 covers: 'new recipe, favorites, planning with leftovers, design, unsaved text, re-import, images',
 async run({page, card, editRecipe, textImage, external}) {
 await card.locator('[data-mode="recipes"]').click();
 const screenshot=await textImage(page,['Kartoffelsuppe','Für 4 Portionen','Zutaten:','500 g Kartoffeln','2 EL Öl','Zubereitung:','Kartoffeln waschen und kochen.'],{height:570,gap:70});
 await card.locator('[data-act="new"]').click();
 await card.locator('#name').fill('Testgericht');
 const rows=card.locator('.ingredient-row');
 await rows.nth(0).locator('[data-name]').fill('Kartoffeln');
 await rows.nth(0).locator('[data-quantity]').fill('1');
 await rows.nth(0).locator('[data-unit]').selectOption('kg');
 await rows.nth(0).locator('[data-name]').press('Enter');
 await rows.nth(1).locator('[data-name]').fill('Eier');
 await card.locator('#add-ingredient').click();
 await rows.nth(2).locator('[data-name]').fill('Entfernen');
 await rows.nth(2).locator('[data-remove]').click();
 await card.locator('#steps').fill('Schneiden.\nKochen.');
 await card.locator('#minutes').fill('25');
 await card.locator('button[type=submit]').click();
 await card.locator('[data-recipe-card="new"]').waitFor();
 await card.locator('#recipe-search').fill('Kartoffeln');
 assert.equal(await card.locator('[data-recipe-card]:visible').count(),1);
 await card.locator('[data-favorite="new"]').click();
 await card.locator('[data-favorite="new"][aria-pressed=true]').waitFor();
 await card.locator('#recipe-search').clear();
 await card.locator('#favorites-only').click();
 assert.equal(await card.locator('[data-recipe-card]:visible').count(),1);
 await card.locator('#favorites-only').click();
 assert.deepEqual(await page.evaluate(()=>calls.find(c=>c.operation==='save_recipe'&&!c.payload.id).payload.ingredients),
  [{name:'Kartoffeln',quantity:'1',unit:'kg'},{name:'Eier',quantity:'',unit:''}]);
 assert.match(await card.locator('.recipe-card').last().innerText(),/25 Min/);
 await card.locator('[data-recipe="new"]').tap();
 const dialog=card.locator('dialog');
 assert.match(await dialog.innerText(),/1 kg Kartoffeln/);
 assert.match(await dialog.innerText(),/Schneiden/);
 await dialog.locator('[data-plan]').click();
 // The quick sheet offers 14 days; the full dialog stays one tap away.
 assert.equal(await dialog.locator('[data-quick-day]').count(),14);
 await dialog.locator('[data-more-options]').click();
 assert(await dialog.locator('#replace-meal input').isVisible());
 await dialog.locator('[type=submit]').click();
 assert(await dialog.isVisible());
 await dialog.locator('#plan-date').fill('2026-10-17');
 await dialog.locator('#plan-servings').fill('2');
 await dialog.locator('#plan-cook').fill('6');
 assert.match(await dialog.locator('#plan-spare').innerText(),/4 Portionen übrig/);
 await dialog.locator('#plan-add-leftover').click();
 assert.equal(await dialog.locator('#leftover-date').inputValue(),'2026-10-18');
 assert.equal(await dialog.locator('#leftover-servings').inputValue(),'4');
 await dialog.locator('[type=submit]').click();
 assert.match(await card.locator('[role=status]').innerText(),/Kochtag.*Reste/);
 assert(await page.evaluate(()=>state.plan['2026-10-17'][0].servings==='2' &&
  state.plan['2026-10-18'][0].servings==='4' && state.plan['2026-10-18'][0].prepared_from.date==='2026-10-17' &&
  state.plan['2026-10-15'][0].recipe_id==='r1'));
 await page.setViewportSize({width:375,height:812});
 await page.evaluate(()=>document.documentElement.style.cssText='--primary-text-color:#eee;--card-background-color:#242629;--secondary-text-color:#ccc;--primary-color:#385473');
 // Warm design by default, dark like the HA theme; "design: ha" keeps the HA theme colors.
 assert.equal(await card.getAttribute('data-design'),'warm');
 await page.evaluate(()=>{card.dataset.design='ha';});
 await card.locator('[data-recipe="new"]').tap();
 assert(await dialog.locator('img').evaluate(img=>img.complete && img.naturalWidth > 0));
 assert(await dialog.evaluate(el=>el.getBoundingClientRect().width<innerWidth && getComputedStyle(el).color==='rgb(238, 238, 238)'));
 await page.keyboard.press('Escape');
 await page.evaluate(()=>{card.dataset.design='warm';card.toggleAttribute('data-dark',true);});
 await card.locator('[data-recipe="new"]').tap();
 assert.equal(await dialog.evaluate(el=>getComputedStyle(el).color),'rgb(244, 236, 228)');
 assert.equal(await dialog.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(37, 32, 28)');
 await page.keyboard.press('Escape');
 await page.evaluate(()=>card.toggleAttribute('data-dark',false));
 assert.equal(await page.evaluate(()=>{hass.themes={darkMode:true};card.hass=hass;return card.hasAttribute('data-dark');}),true);
 await page.evaluate(()=>{hass.themes={darkMode:false};card.hass=hass;});
 await dialog.waitFor({state:'hidden'});
 await page.setViewportSize({width:1024,height:768});
 // Unsaved text survives a periodic/background fetch.
 await editRecipe('new');await card.locator('#name').fill('Ungespeichert');
 assert.equal(await rows.nth(0).locator('[data-unit]').inputValue(),'kg');
 assert.equal(await rows.nth(1).locator('[data-quantity]').inputValue(),'');
 await page.evaluate(()=>card.load());assert.equal(await card.locator('#name').inputValue(),'Ungespeichert');
 await card.locator('#cancel').click();
 await editRecipe('new');
 await card.locator('#recipe-screenshot').setInputFiles({name:'rezept.png',mimeType:'image/png',buffer:Buffer.from(screenshot,'base64')});
 await card.locator('#ocr-review').waitFor({timeout:30000});
 await card.locator('#ocr-text').fill('500 g Kartoffeln\n1 TL Oregano');
 assert.match(await card.locator('#ocr-diff').innerText(),/1 neu.*Kartoffeln/);
 await card.locator('#apply-ocr').click();
 assert.equal(await rows.nth(0).locator('[data-quantity]').inputValue(),'1');
 assert.equal(await rows.nth(2).locator('[data-name]').inputValue(),'Oregano');
 await card.locator('#cancel').click();
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=','base64');
 await page.route('**/api/image/serve/**',route=>route.fulfill({body:png,contentType:'image/png'}));
 await page.evaluate(()=>{
  window.uploads=0;
  hass.fetchWithAuth=async (url,options)=>{
   if(url!=='/api/image/upload' || options.body.get('file').type!=='image/jpeg') throw Error('unexpected upload');
   const id=(++window.uploads===1?'ab':'cd').repeat(16);
   return {ok:true,json:async()=>({id})};
  };
 });
 for(const id of ['ab','cd']){
  await editRecipe('new');
  await card.locator('#image-file').setInputFiles({name:'bild.png',mimeType:'image/png',buffer:png});
  await card.locator('#image-preview').waitFor();
  await card.locator('button[type=submit]').click();
  await card.locator(`img[src="/api/image/serve/${id.repeat(16)}/original"]`).waitFor({state:'attached'});
 }
 await editRecipe('new');
 await card.locator('#remove-image').click();
 await card.locator('button[type=submit]').click();
 await card.locator('[data-recipe-card="new"]').waitFor();
 assert(await page.evaluate(()=>state.recipes.new.image==='' && uploads===2));
 },
};
