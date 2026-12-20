// The week plan with two meals a day: picking, changing, meal prep, suggestions and the dialogs on a phone.
const assert = require('node:assert/strict');

module.exports = {
 name: 'week',
 covers: 'two meals a day, slot names, picker, meal prep, conflicts, replace, remove/undo, suggestions, phone sheets, quick planning',
 async run({page, card, editRecipe, textImage, external}) {
 const dialog=card.locator('dialog');
 // Two independently planned meals, per-slot navigation and scaled portions.
 await page.evaluate(()=>{
  state.meals_per_day=2;
  state.recipes.salad={id:'salad',name:'Salat',servings:'4',image:'',ingredients:[{quantity:'200',unit:'g',name:'Tomaten'}],steps:['Mischen.']};
  state.plan['2026-10-15']=[{recipe_id:'r1',servings:'2'},{recipe_id:'salad',servings:'6'}];
  card.data=structuredClone(state);card.setConfig({mode:'today'});card._mode=null;card.render();
 });
 assert.equal(await card.locator('[data-today-slot]').count(),2);
 await card.locator('#today-1').click();
 assert.equal(await card.locator('h2').innerText(),'Salat');
 assert.match(await card.locator('ul').innerText(),/300 g Tomaten/);
 await card.locator('[data-mode="week"]').click();
 assert.equal(await card.locator('.slot').count(),14);
 // Empty places are slim "＋" buttons named after the slot.
 assert.match(await card.locator('[data-slot-open="2026-10-16"][data-slot="0"]').innerText(),/＋\s*Gericht 1/);
 await page.evaluate(()=>{state.meal_names=['Mittag','Abend'];card.data=structuredClone(state);card.render();});
 assert.match(await card.locator('[data-slot-open="2026-10-16"][data-slot="1"]').innerText(),/＋\s*Abend/);
 await page.evaluate(()=>{delete state.meal_names;card.data=structuredClone(state);card.render();});
 assert.equal(await card.locator('form, select, input[type=number]').count(),0);
 const pick=card.locator('[data-slot-open="2026-10-16"][data-slot="1"]');
 const slotSheet=(date,slot)=>card.locator(`[data-slot-open="${date}"][data-slot="${slot}"]`);
 const sheet=card.locator('dialog');
 await pick.click();
 // Sorting by cooking history; nothing cooked yet, so every pick says so.
 await dialog.locator('[data-sort]').selectOption('recent');
 assert.match(await dialog.locator('[data-pick]').first().innerText(),/noch nie gekocht/);
 await dialog.locator('[data-sort]').selectOption('favorites');
 await page.evaluate(()=>{state.recipes.salad.category='Salat';state.auto_tags={salad:['schnell']};});
 await dialog.locator('[data-close]').click();
 await page.evaluate(()=>card.load());
 await pick.click();
 assert.deepEqual(await dialog.locator('optgroup[label="Kategorie"] option').allInnerTexts(),['Salat (1)']);
 await dialog.locator('[data-tag]').selectOption('c:Salat');
 assert.deepEqual(await dialog.locator('[data-pick]').evaluateAll(b=>b.map(x=>x.dataset.pick)),['salad']);
 await dialog.locator('[data-tag]').selectOption('');
 // Quick chips filter in one tap; a chip without matching recipes is not offered.
 assert.deepEqual(await dialog.locator('[data-chip]').allInnerTexts(),['⏱ bis 30 Min.']);
 await dialog.locator('[data-chip="t:schnell"]').click();
 assert.deepEqual(await dialog.locator('[data-pick]').evaluateAll(b=>b.map(x=>x.dataset.pick)),['salad']);
 await dialog.locator('[data-chip="t:schnell"]').click();
 assert(await dialog.locator('[data-pick]').count()>1);
 await dialog.locator('input').fill('Tomaten');
 // Second tap plans directly with the recipe's own portions; no form in between.
 await dialog.locator('[data-pick="salad"]').click();
 await dialog.waitFor({state:'detached'});
 assert(await page.evaluate(()=>state.plan['2026-10-16'][1].recipe_id==='salad'&&state.plan['2026-10-16'][1].servings==='4'));
 assert.match(await card.locator('[role=status]').innerText(),/Salat wurde für .* eingeplant/);
 await page.evaluate(()=>{const m=state.plan['2026-10-16'];m[1]=null;while(m.length&&m.at(-1)===null)m.pop();
  if(!m.length)delete state.plan['2026-10-16'];state.revision++;return card.load();});
 await slotSheet('2026-10-15',0).click();
 assert.match(await sheet.innerText(),/Hähnchen-Curry <sicher>/);
 await sheet.locator('[data-slot-action="edit"]').click();
 assert.equal(await card.locator('dialog').count(),1);
 assert.match(await card.locator('dialog h2').innerText(),/ändern/);
 await card.locator('#plan-cook').fill('6');
 await card.locator('dialog [type=submit]').click();
 await card.locator('dialog').waitFor({state:'hidden'});
 assert.match(await card.locator('[data-date="2026-10-15"]').innerText(),/4 Portionen noch nicht verplant/);
 await slotSheet('2026-10-15',0).click();
 await sheet.locator('[data-slot-action="leftover"]').click();
 assert.equal(await dialog.locator('#leftover-date').inputValue(),'2026-10-16');
 await dialog.locator('[data-close]').click();
 await card.locator('[data-mode="recipes"]').click();
 await card.locator('[data-schedule="r1"]').click();
 await card.locator('[data-more-options]').click();
 await card.locator('#plan-date').fill('2026-10-16');
 await card.locator('#plan-source').selectOption('2026-10-15/0');
 await card.locator('#plan-servings').fill('4');
 await card.locator('dialog [type=submit]').click();
 await card.locator('dialog').waitFor({state:'hidden'});
 assert(await page.evaluate(()=>state.plan['2026-10-15'][0].cook_servings==='6' &&
  state.plan['2026-10-16'][0].prepared_from.date==='2026-10-15'));
 await card.locator('[data-mode="week"]').click();
 assert.match(await card.locator('[data-date="2026-10-16"]').innerText(),/Geplante Reste/);
 await card.locator('[data-cooked="2026-10-15"][data-slot="0"]').click();
 assert.match(await card.locator('[data-date="2026-10-16"]').innerText(),/Vorbereitet am/);
 await pick.click();
 await dialog.locator('[data-sort]').selectOption('recent');
 assert.equal(await dialog.locator('[data-pick="r1"]').count(),1);
 await dialog.locator('[data-close]').click();
 // Portions change in the schedule dialog; the cook portions and the cooked flag are kept.
 await slotSheet('2026-10-15',0).click();
 await sheet.locator('[data-slot-action="edit"]').click();
 await card.locator('#plan-servings').fill('3');
 // A background change invalidates the open dialog instead of silently overwriting it.
 await page.evaluate(()=>{state.revision++;return card.load();});
 await card.locator('dialog [type=submit]').click();
 assert.match(await card.locator('#dialog-error').innerText(),/Der Plan wurde geändert/);
 assert(await page.evaluate(()=>state.plan['2026-10-15'][0].servings==='2'));
 await card.locator('dialog [data-close]').click();
 await card.locator('dialog').waitFor({state:'detached'});
 await slotSheet('2026-10-15',0).click();
 await sheet.locator('[data-slot-action="edit"]').click();
 await card.locator('#plan-servings').fill('3');
 await card.locator('dialog [type=submit]').click();
 await card.locator('dialog').waitFor({state:'detached'});
 assert.equal(await card.locator('#error').innerText(),'');
 assert(await page.evaluate(()=>state.plan['2026-10-15'][0].servings==='3' &&
  state.plan['2026-10-15'][0].cook_servings==='6' && state.plan['2026-10-15'][1].servings==='6'));
 // Quick check button and the sheet share the same cooked toggle.
 await slotSheet('2026-10-15',1).click();
 await sheet.locator('[data-slot-action="cooked"]').click();
 assert(await page.evaluate(()=>state.plan['2026-10-15'][1].cooked===true));
 await card.locator('[data-cooked="2026-10-15"][data-slot="1"][aria-pressed=true]').click();
 assert(await page.evaluate(()=>!state.plan['2026-10-15'][1].cooked));
 // Replacing a recipe keeps the date and slot but starts from the new recipe's own defaults.
 await slotSheet('2026-10-15',1).click();
 await sheet.locator('[data-slot-action="replace"]').click();
 await sheet.locator('[data-pick="r1"]').click();
 await card.locator('dialog').waitFor({state:'detached'});
 assert(await page.evaluate(()=>state.plan['2026-10-15'][1].recipe_id==='r1' && state.plan['2026-10-15'][1].servings==='4'));
 await slotSheet('2026-10-15',1).click();
 await sheet.locator('[data-slot-action="replace"]').click();
 await sheet.locator('[data-pick="salad"]').click();
 await card.locator('dialog').waitFor({state:'detached'});
 assert(await page.evaluate(()=>state.plan['2026-10-15'][1].recipe_id==='salad'&&!state.plan['2026-10-15'][1].cook_servings));
 // Removing happens at once and can be undone; a freed lunch never moves dinner.
 await slotSheet('2026-10-15',0).click();
 await sheet.locator('[data-slot-action="remove"]').click();
 await card.locator('dialog').waitFor({state:'detached'});
 assert(await page.evaluate(()=>state.plan['2026-10-15'][0]===null&&state.plan['2026-10-15'][1].recipe_id==='salad'));
 assert.match(await card.locator('.undo-toast').innerText(),/aus dem Plan entfernt/);
 await card.locator('.undo-toast [data-act="undo"]').click();
 await card.locator('.undo-toast').waitFor({state:'detached'});
 assert(await page.evaluate(()=>state.plan['2026-10-15'][0]?.recipe_id==='r1'&&state.plan['2026-10-15'][1].recipe_id==='salad'));
 assert.match(await card.locator('[role=status]').innerText(),/Rückgängig gemacht/);
 // Suggestions fill free places of the shown week in one change; unchecked ones stay free.
 await page.evaluate(()=>{state.recipes.soup={id:'soup',name:'Suppe',servings:'3',image:'',minutes:25,ingredients:[],steps:[]};
  state.recipes.wrap={id:'wrap',name:'Wraps',servings:'2',image:'',favorite:true,ingredients:[],steps:[]};
  state.recipes.bowl={id:'bowl',name:'Zucchini-Auflauf',servings:'2',image:'',minutes:60,ingredients:[],steps:[]};return card.load();});
 await card.locator('[data-act="suggest"]').click();
 const suggest=card.locator('dialog');
 const suggestRows=suggest.locator('.suggest-row');
 const names=await suggestRows.locator('strong').allInnerTexts();
 assert.deepEqual(names.slice(0,2),['★ Wraps','Suppe'],'favourite first, then never cooked');
 assert.equal(new Set(names).size,names.length,'no dish twice');
 // Unchecked rows free their dish; swapping cycles through dishes no checked row uses.
 for(let i=1;i<names.length;i++) await suggestRows.nth(i).locator('[data-keep]').uncheck();
 assert.equal(await suggest.locator('[data-apply]').innerText(),'1 Gericht einplanen');
 await suggestRows.nth(1).locator('[data-swap]').click();
 const swapped=await suggestRows.nth(1).locator('strong').innerText();
 assert.equal(swapped,'Zucchini-Auflauf','the next free dish');
 assert.equal(await suggest.locator('[data-apply]').innerText(),'2 Gerichte einplanen','swapping keeps the row');
 await suggestRows.nth(1).locator('[data-keep]').uncheck();
 await suggest.locator('[data-apply]').click();
 await suggest.waitFor({state:'detached'});
 const suggested=await page.evaluate(()=>calls.findLast(c=>c.operation==='plan_meals').payload.items);
 assert.deepEqual(suggested.map(i=>[i.recipe_id,i.servings]),[['wrap','2']]);
 assert(await page.evaluate(date=>state.plan[date].some(m=>m?.recipe_id==='wrap'),suggested[0].date));
 assert.match(await card.locator('.undo-toast').innerText(),/1 Gericht eingeplant/);
 await card.locator('.undo-toast [data-act="undo"]').click();
 await card.locator('.undo-toast').waitFor({state:'detached'});
 assert(await page.evaluate(()=>!Object.values(state.plan).flat().some(m=>m?.recipe_id==='wrap')));
 await page.evaluate(()=>{delete state.recipes.soup;delete state.recipes.wrap;delete state.recipes.bowl;return card.load();});
 await slotSheet('2026-10-15',0).click();
 await sheet.locator('[data-slot-action="remove"]').click();
 await card.locator('.undo-toast').waitFor();
 assert(await page.evaluate(()=>state.plan['2026-10-15'][0]===null&&state.plan['2026-10-15'][1].recipe_id==='salad'));
 await slotSheet('2026-10-15',1).click();
 await sheet.locator('[data-slot-action="view"]').click();
 assert.equal(await card.locator('h2').innerText(),'Salat');
 await card.locator('[data-back]').click();
 assert.equal(await card.locator('h2').innerText(),'Wochenplan');
 // Reducing the count keeps an occupied additional slot visible; saving errors retain drafts.
 await page.evaluate(()=>{state.meals_per_day=1;card.data=structuredClone(state);card._mode='week';card.render();});
 assert.equal(await card.locator('[data-date="2026-10-15"] .slot').count(),2);
 await slotSheet('2026-10-15',1).click();
 await sheet.locator('[data-slot-action="edit"]').click();
 await card.locator('#plan-servings').fill('7');
 await page.evaluate(()=>window.rejectMeal=true);
 await card.locator('dialog [type=submit]').click();
 assert.match(await card.locator('#dialog-error').innerText(),/Speichern fehlgeschlagen/);
 assert.equal(await card.locator('#plan-servings').inputValue(),'7');
 await page.evaluate(()=>window.rejectMeal=false);
 await card.locator('dialog [type=submit]').click();
 await card.locator('dialog').waitFor({state:'detached'});
 assert.equal(await card.locator('#error').innerText(),'');
 assert(await page.evaluate(()=>state.plan['2026-10-15'][1].servings==='7'));
 // Background updates refresh the week tiles.
 await page.evaluate(()=>{state.plan['2026-10-16']=[{recipe_id:'salad',servings:'9'}];state.revision++;card._isInteracting=false;return card.load();});
 assert.match(await card.locator('[data-date="2026-10-16"]').innerText(),/Salat[\s\S]*9 Portionen/);
 // An empty slot on today's tile opens the recipe picker without a detour through the week.
 await page.evaluate(()=>{delete state.plan['2026-10-15'];state.revision++;card.setConfig({mode:'today'});return card.load();});
 await card.locator('#today').click();
 assert.match(await card.locator('dialog').innerText(),/Rezept auswählen/);
 // On a phone the whole sheet scrolls, not the page behind it; close stays visible on top.
 await page.setViewportSize({width:375,height:500});
 await page.evaluate(()=>{for(let i=0;i<12;i++)card.data.recipes['x'+i]={id:'x'+i,name:'Testgericht '+i,servings:'2',image:'',ingredients:[],steps:[]};
  document.body.style.minHeight='3000px';});
 await card.locator('dialog [data-close]').click();
 await card.locator('#today').click();
 assert.equal(await page.evaluate(()=>document.documentElement.style.overflow),'hidden','page is locked under the dialog');
 const head=card.locator('dialog .sheet-head [data-close]');
 assert(await card.locator('dialog').evaluate(d=>getComputedStyle(d).overflowY==='auto' && d.scrollHeight>d.clientHeight),'the sheet itself scrolls');
 await card.locator('dialog').evaluate(d=>{d.scrollTop=d.scrollHeight;});
 assert.equal(await page.evaluate(()=>scrollY),0,'the page behind does not scroll');
 const closeBox=await head.boundingBox();
 assert(closeBox && closeBox.y>=0 && closeBox.y+closeBox.height<=500,'close button stays in view');
 assert(await card.locator('dialog').evaluate(d=>d.getBoundingClientRect().bottom<=innerHeight));
 await head.click();
 await card.locator('dialog').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>{document.body.style.minHeight='';return document.documentElement.style.overflow;}),'','page scrolls again after closing');
 await page.evaluate(()=>{for(let i=0;i<12;i++)delete card.data.recipes['x'+i];});
 await page.setViewportSize({width:1024,height:768});
 await card.locator('#today').click();
 // Larger screens: only the list scrolls; a swipe on the fixed head is swallowed instead of moving the page.
 const swipe=el=>{const e=new Event('touchmove',{bubbles:true,cancelable:true,composed:true});el.dispatchEvent(e);return e.defaultPrevented;};
 assert(await card.locator('dialog .sheet-head h2').evaluate(swipe));
 await page.evaluate(()=>{for(let i=0;i<30;i++)card.data.recipes['y'+i]={id:'y'+i,name:'Lang '+i,servings:'2',image:'',ingredients:[],steps:[]};});
 await card.locator('dialog [data-close]').click();
 await card.locator('#today').click();
 assert(!await card.locator('dialog [data-pick]').first().evaluate(swipe),'the recipe list still scrolls');
 await card.locator('dialog [data-close]').click();
 await page.evaluate(()=>{for(let i=0;i<30;i++)delete card.data.recipes['y'+i];});
 await card.locator('#today').click();
 // A failed save keeps the picker open for a retry.
 await page.evaluate(()=>window.rejectMeal=true);
 await card.locator('dialog [data-pick="salad"]').click();
 assert.match(await card.locator('dialog #dialog-error').innerText(),/Speichern fehlgeschlagen/);
 await page.evaluate(()=>window.rejectMeal=false);
 await card.locator('dialog [data-pick="salad"]').click();
 await card.locator('dialog').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>state.plan['2026-10-15'][0].recipe_id),'salad');
 // From a recipe: calendar, then a day. Full days are disabled; the next free slot is used.
 await page.evaluate(()=>{card._mode='recipes';card.render();});
 await card.locator('[data-schedule="r1"]').click();
 assert(await card.locator('[data-quick-day="2026-10-15"]').isDisabled());
 await card.locator('[data-quick-day="2026-10-20"]').click();
 await card.locator('dialog').waitFor({state:'detached'});
 assert(await page.evaluate(()=>state.plan['2026-10-20'][0].recipe_id==='r1'&&state.plan['2026-10-20'][0].servings==='4'));
 },
};
