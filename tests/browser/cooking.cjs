// Portions in the details and the cooking mode, whose sessions and timers live in Home Assistant.
const assert = require('node:assert/strict');

module.exports = {
 name: 'cooking',
 covers: 'portions, cooking mode with sessions, timers, finish, several dishes, leftovers, cook from today',
 async run({page, card, editRecipe, textImage, external}) {
 await card.locator('#today').click();
 // Portion change in the detail view and the step-by-step cooking mode; the plan stays untouched.
 const changesBefore=await page.evaluate(()=>calls.filter(c=>c.type==='essensplan/change'&&!['recipe_feedback','mark_cooked'].includes(c.operation)).length);
 await card.locator('[data-portion="1"]').click();
 assert.match(await card.locator('.portions output').innerText(),/3 Portionen/);
 assert.match(await card.locator('ul.ingredients').innerText(),/375 g Hähnchen/);
 await page.evaluate(()=>{window.wakeRequests=0;Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{wakeRequests++;return {release:async()=>{},addEventListener(){}};}}});});
 await card.locator('[data-cook]').click();
 const cook=card.locator('dialog.cook');
 await cook.waitFor();
 assert.match(await cook.locator('.cook-body').innerText(),/Zutaten bereitlegen[\s\S]*375 g Hähnchen/);
 await cook.locator('[data-tick="0"]').check();
 // Own amount for one ingredient, then scale the rest from an available amount.
 await cook.locator('[data-amt="0"]').click();
 const amountBox=cook.locator('dialog.amount-edit');
 await amountBox.locator('input').fill('0');
 await amountBox.locator('[data-only]').click();
 assert.match(await amountBox.locator('.amount-error').innerText(),/größer als 0/);
 await amountBox.locator('input').fill('300');
 await amountBox.locator('[data-only]').click();
 await amountBox.waitFor({state:'detached'});
 assert.match(await cook.locator('.cook-body').innerText(),/300 g Hähnchen angepasst/);
 assert.ok(await cook.locator('[data-tick="0"]').isChecked(),'tick survives the amount change');
 await cook.locator('[data-amt="0"]').click();
 await amountBox.locator('input').fill('250');
 await amountBox.locator('[data-scale]').click();
 await amountBox.waitFor({state:'detached'});
 assert.match(await cook.locator('.portions output').innerText(),/2 Portionen/);
 assert.doesNotMatch(await cook.locator('.cook-body').innerText(),/angepasst/);
 await cook.locator('[data-portion="1"]').click();
 assert.match(await cook.locator('.cook-body').innerText(),/375 g Hähnchen/);
 await cook.locator('[data-cook-step="1"]').click();
 assert.match(await cook.locator('.cook-kicker').innerText(),/Schritt 1 von 2/i);
 assert.match(await cook.locator('.cook-step').innerText(),/Hähnchen würfeln/);
 assert.match(await cook.locator('.cook-side > .cook-list').innerText(),/375 g Hähnchen/);
 await cook.locator('[data-portion="1"]').click();
 assert.match(await cook.locator('.cook-side > .cook-list').innerText(),/500 g Hähnchen/);
 await page.evaluate(()=>pushes[0].callback({revision:++state.revision,today:state.today}));
 await page.waitForTimeout(100);
 assert.equal(await cook.count(),1,'background refresh keeps the cooking mode open');
 await cook.locator('[data-cook-step="1"]').click();
 assert.match(await cook.locator('[data-cook-finish]').innerText(),/Fertig/);
 await cook.locator('[data-cook-step="-1"]').click();
 assert.match(await cook.locator('.cook-kicker').innerText(),/Schritt 1 von 2/i);
 assert.ok(await page.evaluate(()=>wakeRequests)>=1,'screen stays awake while cooking');
 // The session lives in Home Assistant: step, ticks and portions are stored there.
 const session=await page.evaluate(()=>Object.values(cooking.sessions));
 assert.equal(session.length,1);
 assert.deepEqual([session[0].step,session[0].checked,session[0].portions,session[0].date,session[0].slot],[1,[0],'4','2026-10-15',0]);
 // Another device (or Assist) moves on: the open cooking mode follows the push.
 await page.evaluate(()=>{Object.values(cooking.sessions)[0].step=2;cookPush();});
 await cook.locator('.cook-kicker',{hasText:'Schritt 2 von 2'}).waitFor();
 await page.evaluate(()=>{Object.values(cooking.sessions)[0].step=1;cookPush();});
 await cook.locator('.cook-kicker',{hasText:'Schritt 1 von 2'}).waitFor();
 await cook.locator('[data-cook-close]').click();
 await cook.waitFor({state:'detached'});
 assert.match(await card.locator('.portions output').innerText(),/4 Portionen/);
 // Closing only pauses: a banner offers to continue, with the same step.
 const banner=card.locator('[data-cook-banner]');
 assert.match(await banner.innerText(),/Weiter kochen: Hähnchen-Curry <sicher>[\s\S]*Schritt 1 von 2/);
 await banner.locator('[data-cook-resume]').click();
 await cook.waitFor();
 assert.match(await cook.locator('.cook-kicker').innerText(),/Schritt 1 von 2/i);
 // Missing ingredients go on the shopping list with the amount for these portions.
 await cook.locator('[data-cook-step="-1"]').click();
 await cook.locator('[data-miss="0"]').click();
 await cook.locator('[data-miss="0"][aria-pressed=true]').waitFor();
 assert.match(await cook.locator('[data-miss="0"]').innerText(),/Auf der Liste/);
 assert(await page.evaluate(()=>state.shopping.some(i=>i.summary==='500 g Hähnchen'&&i.extra)));
 await cook.locator('[data-miss="0"]').click();
 await cook.locator('[data-miss="0"][aria-pressed=false]').waitFor();
 // Timers named in a step start with one tap, run in Home Assistant and ring in the cooking mode.
 await cook.locator('[data-cook-step="1"]').click();
 await cook.locator('[data-cook-step="1"]').click();
 assert.deepEqual(await cook.locator('[data-start]').allInnerTexts(),['⏱ 10 Min. starten']);
 await cook.locator('[data-start="600"]').click();
 const timer=cook.locator('.timer').first();
 await timer.waitFor();
 assert.match(await timer.innerText(),/Schritt 2: 10 Min\.\s*(9:5\d|10:00)/);
 assert.equal(await cook.locator('[data-start]').count(),0,'a running step timer is not offered again');
 const call=await page.evaluate(()=>calls.findLast(c=>c.action==='timer_start').payload);
 assert.equal(call.seconds,600);assert.equal(call.step,2);
 await timer.locator('[data-timer="timer_pause"]').click();
 await cook.locator('.timer.paused').waitFor();
 await cook.locator('.timer [data-timer="timer_resume"]').click();
 await cook.locator('.timer.running').waitFor();
 // An own timer from the header; errors from Home Assistant show in the dialog.
 await cook.locator('[data-add-timer]').click();
 const timerBox=cook.locator('dialog.amount-edit');
 await timerBox.locator('#timer-minutes').fill('0');
 await timerBox.locator('[type=submit]').click();
 assert.match(await timerBox.locator('.amount-error').innerText(),/0,1 bis 1440/);
 await timerBox.locator('#timer-minutes').fill('1,5');
 await timerBox.locator('#timer-label').fill('Nudeln');
 await timerBox.locator('[type=submit]').click();
 await timerBox.waitFor({state:'detached'});
 assert.equal(await cook.locator('.timer').count(),2);
 assert.equal(await page.evaluate(()=>calls.findLast(c=>c.action==='timer_start').payload.seconds),90);
 // Ringing: red timer, beep, one tap turns it off.
 await page.evaluate(()=>{const t=Object.values(cooking.timers).find(x=>x.label==='Nudeln');t.state='ringing';cookPush();});
 const ringing=cook.locator('.timer.ringing');
 await ringing.waitFor();
 assert.match(await ringing.innerText(),/Nudeln\s*Fertig!/);
 assert(await page.evaluate(()=>Boolean(card._beep)),'a ringing timer beeps while cooking');
 await ringing.locator('[data-timer="timer_cancel"]').click();
 await ringing.waitFor({state:'detached'});
 assert(await page.evaluate(()=>!card._beep));
 // Finish: rating and a note for next time, cooked in the plan, the session ends with its timers.
 await cook.locator('[data-cook-finish]').click();
 const finish=cook.locator('dialog.finish');
 await finish.waitFor();
 await finish.locator('.stars label').nth(3).click();
 await finish.locator('#finish-note').fill('Weniger Salz');
 assert(await finish.locator('#finish-cooked').isChecked());
 assert.match(await finish.innerText(),/2 Portionen übrig – Reste einplanen/);
 await finish.locator('#finish-leftovers').uncheck();
 await finish.locator('[type=submit]').click();
 await cook.waitFor({state:'detached'});
 const feedback=await page.evaluate(()=>calls.findLast(c=>c.operation==='recipe_feedback').payload);
 assert.deepEqual(feedback,{id:'r1',note:'Weniger Salz',cooked:true,rating:4});
 assert(await page.evaluate(()=>state.plan['2026-10-15'][0].cooked===true && !Object.keys(cooking.sessions).length && !Object.keys(cooking.timers).length));
 await card.locator('[data-cook-banner]').waitFor({state:'attached'});
 assert.equal(await card.locator('[data-cook-resume]').count(),0);
 // The note shows up the next time, on the first page.
 await card.locator('[data-cook]').click();
 await cook.waitFor();
 assert.match(await cook.locator('.cook-note').innerText(),/Notiz vom letzten Mal: Weniger Salz/);
 // Several dishes at once: a second one from the search, then switch between them.
 await page.evaluate(()=>{state.recipes.reis={id:'reis',name:'Reis',servings:'2',image:'',steps:['Für den Reis:','200 g Reis 12 Minuten kochen.'],
  ingredients:[{name:'Für den Reis:',quantity:null,unit:''},{name:'Reis',quantity:'200',unit:'g'}]};state.revision++;return card.load();});
 await cook.locator('[data-add-dish]').click();
 const dishBox=cook.locator('dialog.amount-edit');
 await dishBox.locator('#dish-search').fill('rei');
 await dishBox.locator('[data-pick="reis"]').click();
 await dishBox.waitFor({state:'detached'});
 assert.match(await cook.locator('.cook-head strong').innerText(),/^Reis$/);
 assert.deepEqual((await cook.locator('.cook-dishes button').allInnerTexts()).map(x=>x.replace(/\s+/g,' ')),['Hähnchen-Curry <sicher> Vorb.','Reis Vorb.']);
 // Sections head the list; the step counts only real steps and names its section; amounts follow the portions.
 assert.match(await cook.locator('.cook-list.prep').innerText(),/FÜR DEN REIS[\s\S]*200 g Reis/i);
 await cook.locator('[data-portion="1"]').click();
 await cook.locator('[data-cook-step="1"]').click();
 assert.match(await cook.locator('.cook-kicker').innerText(),/Für den Reis · Schritt 1 von 1/i);
 assert.equal(await cook.locator('.cook-step mark.scaled').innerText(),'300 g');
 assert.equal(await page.evaluate(()=>Object.values(cooking.sessions).find(s=>s.recipe_id==='reis').step),2);
 await cook.locator('[data-dish]').first().click();
 assert.match(await cook.locator('.cook-head strong').innerText(),/Hähnchen-Curry/);
 // Larger text for reading from a distance, remembered on this device.
 await cook.locator('[data-size]').click();
 assert.equal(await cook.getAttribute('data-size'),'gross');
 assert.equal(await page.evaluate(()=>localStorage.getItem('essensplan-cook-size')),'gross');
 await cook.locator('[data-size]').click();
 await cook.locator('[data-size]').click();
 assert.equal(await cook.getAttribute('data-size'),'normal');
 // Finishing one dish switches to the other one that is still cooking.
 await cook.locator('[data-dish]').last().click();
 await cook.locator('[data-cook-finish]').click();
 await cook.locator('dialog.finish [type=submit]').click();
 await cook.locator('.cook-head strong',{hasText:'Hähnchen-Curry'}).waitFor();
 assert.deepEqual(await page.evaluate(()=>Object.values(cooking.sessions).map(s=>s.recipe_id)),['r1']);
 // Leftovers: finishing with more portions than planned opens the planning with the cooked amount.
 await cook.locator('[data-cook-step="1"]').click();
 await cook.locator('[data-cook-step="1"]').click();
 await cook.locator('[data-cook-finish]').click();
 await cook.locator('#finish-leftovers').check();
 await cook.locator('dialog.finish [type=submit]').click();
 const leftoverDialog=card.locator('dialog:not(.cook)');
 await leftoverDialog.locator('#plan-leftover:not([hidden])').waitFor();
 assert.equal(await leftoverDialog.locator('#plan-cook').inputValue(),'4');
 assert.equal(await leftoverDialog.locator('#leftover-servings').inputValue(),'2');
 await leftoverDialog.locator('[data-close], button:has-text("Abbrechen")').first().click();
 await page.evaluate(()=>{delete state.recipes.reis;});
 await page.evaluate(()=>{cooking.sessions={};cookPush();state.plan['2026-10-15'][0].cooked=false;delete state.recipes.r1.note;delete state.recipes.r1.rating;state.revision++;return card.load();});
 await card.locator('[data-portion="reset"]').click();
 assert.match(await card.locator('ul.ingredients').innerText(),/250 g Hähnchen/);
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.type==='essensplan/change'&&!['recipe_feedback','mark_cooked'].includes(c.operation)).length),changesBefore,'portions do not change the plan');
 assert.equal(await card.locator('nav [data-mode="today"]').getAttribute('aria-current'),'page');
 await card.locator('[data-back]').click();
 await card.locator('#today').waitFor();
 await card.locator('#today').click();
 await card.locator('[data-mode="today"]').click();
 // "Kochen" on the today tile goes straight to the cooking mode of that dish.
 await card.locator('[data-cook-today="0"]').click();
 await card.locator('dialog.cook .cook-body').waitFor();
 assert.match(await card.locator('dialog.cook').getAttribute('aria-label'),/Hähnchen-Curry/);
 await card.locator('dialog.cook [data-cook-close]').click();
 await card.locator('dialog.cook').waitFor({state:'detached'});
 // A ringing timer can be switched off from the banner.
 await page.evaluate(()=>{cooking.timers.tb={id:'tb',session_id:null,label:'Ofen',seconds:60,state:'ringing',ends_at:new Date().toISOString(),remaining:null,step:null};cookPush();});
 await card.locator('[data-cook-banner] [data-timer="timer_cancel"]').click();
 await card.locator('[data-cook-banner] .timer').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>'tb' in cooking.timers),false);
 // "Beenden" in the banner ends the paused session without opening it.
 await card.locator('[data-cook-banner] [data-cook-stop]').click();
 await card.locator('[data-cook-resume]').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>Object.keys(cooking.sessions).length),0);
 await card.locator('[data-mode="week"]').click();
 assert.equal(await card.locator('h2').innerText(),'Wochenplan');
 assert.equal(await card.locator('nav [data-mode="week"]').getAttribute('aria-current'),'page');
 assert.equal(await card.locator('.day').count(),7);
 },
};
