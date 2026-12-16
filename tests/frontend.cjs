/* Browser smoke tests with a mocked HA WebSocket boundary. Requires Playwright. */
const path = require('node:path');
const {createRequire} = require('node:module');
const req = createRequire(path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES || process.cwd()+'/node_modules','_entry.js'));
const {chromium} = req('playwright');
const assert = require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.ESSENSPLAN_BROWSER_EXECUTABLE?{executablePath:process.env.ESSENSPLAN_BROWSER_EXECUTABLE}:{})});
 try {
 const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.route('http://essensplan.test/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="de"><body style="font-family:sans-serif;background:#f5f5f5"><main style="max-width:700px;margin:24px auto"></main></body></html>'}));
 await page.route('**/recipe-placeholder.svg',route=>route.fulfill({path:path.join(__dirname,'../custom_components/essensplan/frontend/recipe-placeholder.svg'),contentType:'image/svg+xml'}));
 const external=[];
 await page.route(url=>url.origin!=='http://essensplan.test', route=>{external.push(route.request().url());return route.abort();});
 await page.route('http://essensplan.test/essensplan_static/**',route=>{
  // Served under a versioned path as in Home Assistant; an unversioned absolute path would fail here.
  const name=new URL(route.request().url()).pathname.replace(/^\/essensplan_static\/9\.9\.9\//,'');
  if (name==='recipe-placeholder.svg') return route.fallback();
  if (!/^(essensplan-card\.js|card\/[a-z]+\.mjs|recipe-ocr\.mjs|barcode\/(?:scanner\.mjs|zxing-browser\.min\.js)|ocr\/[a-z0-9.-]+)$/.test(name)) return route.fulfill({status:404,body:''});
  return route.fulfill({path:path.join(__dirname,'../custom_components/essensplan/frontend',name),
   contentType:/\.m?js$/.test(name)?'text/javascript':'application/octet-stream'});
 });
 await page.goto('http://essensplan.test/');
 // Loaded as an ES module with its card/*.mjs imports, as Home Assistant does.
 await page.addScriptTag({url:'http://essensplan.test/essensplan_static/9.9.9/essensplan-card.js',type:'module'});
 await page.waitForFunction(()=>customElements.get('essensplan-card'));
 await page.evaluate(()=>{
  window.state={today:'2026-10-15',revision:0,completed:[],shopping_week:'2026-10-12',shopping:[{uid:'s1',summary:'500 g Hähnchen',completed:false}],
   recipes:{r1:{id:'r1',name:'Hähnchen-Curry <sicher>',servings:'4',image:'',ingredients:[{quantity:'500',unit:'g',name:'Hähnchen'}],steps:['Hähnchen würfeln.','Mit Kokosmilch 10-12 Minuten garen.']}},plan:{'2026-10-15':[{recipe_id:'r1',servings:'2'}]}};
  window.calls=[];
  window.pushes=[];
  // Cooking sessions as Home Assistant keeps them; every change is pushed to the subscribers.
  window.cookPushes=[];
  window.cooking={sessions:{},timers:{},active:null};
  let cookSeq=0;
  const cookSnap=()=>({...structuredClone(cooking),now:new Date().toISOString()});
  window.cookPush=()=>cookPushes.forEach(p=>p(cookSnap()));
  const cookAct=(action,p)=>{
   const s=cooking.sessions[p.session_id];let ref=p.session_id;
   if(action==='start'){
    let same=Object.values(cooking.sessions).find(x=>x.recipe_id===p.recipe_id&&x.date===(p.date??null)&&x.slot===(p.slot??null));
    if(!same){same={id:'s'+(++cookSeq),recipe_id:p.recipe_id,date:p.date??null,slot:p.slot??null,portions:String(p.portions??state.recipes[p.recipe_id].servings),
     step:0,checked:[],missing:{},overrides:{},started:new Date(Date.now()+cookSeq).toISOString()};cooking.sessions[same.id]=same;}
    same.updated=new Date().toISOString();cooking.active=same.id;ref=same.id;
   } else if(action==='update'){
    if(!s) throw Error('Diese Kochsitzung ist beendet.');
    for(const k of ['step','checked','overrides']) if(k in p) s[k]=structuredClone(p[k]);
    if('portions' in p) s.portions=String(p.portions);
    s.updated=new Date().toISOString();
   } else if(action==='end'){
    delete cooking.sessions[p.session_id];
    for(const [id,t] of Object.entries(cooking.timers)) if(t.session_id===p.session_id) delete cooking.timers[id];
    ref=null;
   } else if(action==='missing'){
    const r=state.recipes[s.recipe_id],i=r.ingredients[p.index];
    if(p.missing){const id='x'+(++cookSeq);s.missing[p.index]=id;
     state.shopping.push({uid:'u'+id,summary:`${Number(i.quantity)*Number(s.portions)/Number(r.servings)} ${i.unit} ${i.name}`,completed:false,extra:id});}
    else {const id=s.missing[p.index];delete s.missing[p.index];state.shopping=state.shopping.filter(x=>x.extra!==id);}
   } else if(action==='timer_start'){
    if(window.rejectTimer) throw Error('Höchstens 10 Timer gleichzeitig');
    ref='t'+(++cookSeq);
    cooking.timers[ref]={id:ref,session_id:p.session_id??null,label:p.label,seconds:p.seconds,state:'running',
     ends_at:new Date(Date.now()+p.seconds*1000).toISOString(),remaining:null,step:p.step??null};
   } else {
    const t=cooking.timers[p.timer_id];ref=p.timer_id;
    if(action==='timer_cancel') delete cooking.timers[p.timer_id];
    if(action==='timer_pause') Object.assign(t,{state:'paused',remaining:Math.round((Date.parse(t.ends_at)-Date.now())/1000),ends_at:null});
    if(action==='timer_resume') Object.assign(t,{state:'running',ends_at:new Date(Date.now()+t.remaining*1000).toISOString(),remaining:null});
   }
   setTimeout(cookPush,0);
   return {...cookSnap(),ref};
  };
  window.hass={states:{},connection:{subscribeMessage:async(callback,message)=>{
   if(message.type==='essensplan/cook_subscribe'){cookPushes.push(callback);setTimeout(()=>callback(cookSnap()),0);
    return ()=>{cookPushes.splice(cookPushes.indexOf(callback),1);};}
   pushes.push({callback,message});return ()=>{pushes.splice(pushes.findIndex(p=>p.callback===callback),1);};}},
  callWS:async cmd=>{calls.push(cmd);
  if(cmd.type==='essensplan/cook') return cookAct(cmd.action,cmd.payload);
  if(cmd.type==='essensplan/ingredients') return {revision:state.revision,ingredient_list:structuredClone(state.ingredient_list||[])};
  if(cmd.type==='essensplan/barcode_lookup' && cmd.barcode==='4000000000013') throw Error('Produkt nicht gefunden.');
  if(cmd.type==='essensplan/product_contribute') return {product:{barcode:cmd.product.barcode,name:`${cmd.product.name} · ${cmd.product.brand}`,basis:'100g'},
   values:cmd.product.values,photo:false,test_server:true};
  if(cmd.type==='essensplan/barcode_lookup') return {product:{barcode:cmd.barcode,name:'Testprodukt',basis:'100g'},
   values:{kcal:'539',protein:'6.3',carbs:'57.5',fat:'30.9'}};
  if(cmd.type==='essensplan/product_search') return [{barcode:'4056489116066',name:'Hackfleisch gemischt · Landjunker',quantity:'500 g',kcal:234}];
  if(cmd.type==='essensplan/nutrition_search') return cmd.queries.map(()=>[{code:'A1',name:'Hähnchen Brust, roh'}]);
  if(cmd.type==='essensplan/change'){
   if(cmd.revision!==state.revision)throw Error('Revisionskonflikt');
   const before=structuredClone(state);
   if(cmd.operation==='undo'){
    if(!window.undoState||window.undoState[0]!==state.revision)throw Error('Das lässt sich nicht mehr rückgängig machen.');
    for(const key of Object.keys(state)) delete state[key];
    Object.assign(state,structuredClone(window.undoState[1]),{revision:before.revision});
   }
   if(cmd.operation==='delete_recipe'){delete state.recipes[cmd.payload.id];}
   if(cmd.operation==='save_recipe'){const r=cmd.payload;state.recipes[r.id||'new']={...r,id:r.id||'new'};}
   if(cmd.operation==='set_ingredients'||cmd.operation==='save_amounts'){
    for(const raw of cmd.payload.items&&cmd.operation==='set_ingredients'?cmd.payload.items:cmd.payload.ingredients||[]){
     const entry=state.ingredient_list.find(e=>e.name===raw.name);
     Object.assign(entry,{nutrition:raw.nutrition,status:raw.ignore?'ignored':raw.nutrition?'mapped':'open',ignore:raw.ignore,
      label:raw.nutrition?.product?.name||'Hähnchen Brust, roh'});
     for(const [unit,grams] of Object.entries(raw.weights||{})) entry.weights[unit]={grams,source:'own'};
    }
    if(cmd.operation==='save_amounts') state.recipes[cmd.payload.id].ingredients.forEach((item,i)=>{
     item.quantity=cmd.payload.items[i].quantity||null;item.unit=cmd.payload.items[i].unit;});
    const done=cmd.operation==='save_amounts';
    state.nutrition={r1:{used:done?2:1,open:done?{}:{amount:['Zwiebel']},
     portion:{kcal:125,protein:20,carbs:1,fat:3},total:{kcal:500,protein:80,carbs:4,fat:12}}};
   }
   if(cmd.operation==='favorite'){state.recipes[cmd.payload.id].favorite=cmd.payload.favorite;}
   if(cmd.operation==='shopping_week'){state.shopping_week=cmd.payload.date;}
   if(cmd.operation==='shopping_amount'){
    const p=cmd.payload,item=state.shopping.find(i=>i.amount_key===p.key);
    item.amount={quantity:p.quantity,unit:p.unit};item.summary=p.quantity+' '+p.unit+' '+item.ingredient;
   }
   if(cmd.operation==='complete'){state.shopping.find(i=>i.uid===cmd.payload.uid).completed=cmd.payload.completed;}
   if(cmd.operation==='recipe_feedback'){
    const r=state.recipes[cmd.payload.id];
    for(const k of ['note','rating','image']) if(k in cmd.payload) r[k]=cmd.payload[k];
   }
   if(cmd.operation==='mark_cooked'){
    const p=cmd.payload, meals=state.plan[p.date];
    meals[p.slot].cooked=p.cooked;
   }
   const setMeal=p=>{
    const meals=state.plan[p.date]||[],slot=p.slot||0;
    while(meals.length<=slot)meals.push(null);
    meals[slot]=p.recipe_id?{recipe_id:p.recipe_id,servings:p.servings,...(p.cook_servings?{cook_servings:p.cook_servings}:{}),...(p.prepared_from?{prepared_from:p.prepared_from}:{})}:null;
    while(meals.length&&meals.at(-1)===null)meals.pop();
    if(meals.length)state.plan[p.date]=meals;else delete state.plan[p.date];
    if(p.leftover) {
     const {date,slot,servings}=p.leftover, target=state.plan[date] ||= [];
     while(target.length<=slot)target.push(null);
     target[slot]={recipe_id:p.recipe_id,servings,prepared_from:{date:p.date,slot:p.slot}};
    }
   };
   if(cmd.operation==='set_meal'){
    if(window.rejectMeal) throw Error('Speichern fehlgeschlagen');
    setMeal(cmd.payload);
   }
   if(cmd.operation==='plan_meals') cmd.payload.items.forEach(setMeal);
   state.revision++;
   window.undoState=['set_meal','plan_meals','delete_recipe'].includes(cmd.operation)?[state.revision,before]:null;
  }return structuredClone(state);}};
  const card=document.createElement('essensplan-card');card.setConfig({mode:'today'});document.querySelector('main').append(card);card.hass=hass;window.card=card;
 });
 const card=page.locator('essensplan-card');
 // Edit lives in the recipe details now.
 const editRecipe=async id=>{await card.locator(`[data-recipe="${id}"]`).click();await card.locator('dialog [data-edit-recipe]').click();};
 const capture=async (name, locator)=>{
  if (process.env.ESSENSPLAN_DOC_IMAGES) await locator.screenshot({path:path.join(process.env.ESSENSPLAN_DOC_IMAGES,name+'.png'),animations:'disabled'});
 };
 await card.locator('#today').waitFor();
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
 await card.locator('[data-mode="week"]').click();
 assert.equal(await card.locator('h2').innerText(),'Wochenplan');
 assert.equal(await card.locator('nav [data-mode="week"]').getAttribute('aria-current'),'page');
 assert.equal(await card.locator('.day').count(),7);
 await card.locator('[data-mode="recipes"]').click();await card.locator('[data-act="new"]').click();
 const screenshot=await page.evaluate(()=>{
  const c=document.createElement('canvas');c.width=940;c.height=570;const ctx=c.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,940,570);ctx.fillStyle='#111';ctx.font='32px Arial';
  ['Kartoffelsuppe','Für 4 Portionen','Zutaten:','500 g Kartoffeln','2 EL Öl','Zubereitung:','Kartoffeln waschen und kochen.']
   .forEach((line,i)=>ctx.fillText(line,46,65+i*70));
  return c.toDataURL('image/png').split(',')[1];
 });
 await card.locator('#recipe-screenshot').setInputFiles({name:'rezept.png',mimeType:'image/png',buffer:Buffer.from(screenshot,'base64')});
 await card.locator('#ocr-review').waitFor({timeout:30000});
 await card.locator('#ocr-preview').waitFor();
 assert(await card.locator('#ocr-preview').evaluate(img=>img.decode().then(()=>img.naturalHeight<570)));
 const recognizedLines=(await card.locator('#ocr-text').inputValue()).split('\n');
 assert.equal(recognizedLines.length,2);
 assert.equal(recognizedLines[0],'500 g Kartoffeln');
 await card.locator('#ocr-text').fill('500 g Kartoffeln\n2ELÖl');
 assert.match(await card.locator('#ocr-flags').innerText(),/Bitte prüfen: 2ELÖl/);
 await capture('screenshot-pruefung',card.locator('#ocr-review'));
 await card.locator('#ocr-text').fill('500 g Kartoffeln\n2 EL Öl');
 assert(await card.locator('#ocr-flags').isHidden());
 await card.locator('#name').fill('Eigener Name');
 await card.locator('#steps').fill('Eigene Zubereitung');
 await card.locator('#servings').fill('3');
 const cropUrl=await card.locator('#ocr-preview').getAttribute('src');
 await card.locator('#apply-ocr').click();
 assert(await page.evaluate(url=>fetch(url).then(()=>false,()=>true),cropUrl));
 assert.equal(await card.locator('#name').inputValue(),'Eigener Name');
 assert.equal(await card.locator('#servings').inputValue(),'3');
 assert.equal(await card.locator('#steps').inputValue(),'Eigene Zubereitung');
 assert.equal(await card.locator('.ingredient-row').first().locator('[data-unit]').inputValue(),'g');
 assert.equal(await card.locator('.ingredient-row').first().locator('[data-quantity]').inputValue(),'500');
 assert.deepEqual(external,[]);
 assert(await page.evaluate(()=>!calls.some(c=>c.operation==='save_recipe')));
 await card.locator('#cancel').click();
 // Three local pages can be reordered, overlap only once, and add only the preparation.
 const pagePng=async (name, lines)=>({
  name,mimeType:'image/png',buffer:Buffer.from(await page.evaluate(lines=>{
   const c=document.createElement('canvas');c.width=940;c.height=440;const ctx=c.getContext('2d');
   ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';ctx.font='32px Arial';
   lines.forEach((line,i)=>ctx.fillText(line,46,65+i*55));
   return c.toDataURL('image/png').split(',')[1];
  },lines),'base64')
 });
 const pages=await Promise.all([
  pagePng('1.png',['Zutaten:','500 g Kartoffeln','100 g Butter']),
  pagePng('2.png',['100 g Butter','200 g Mehl','Zubereitung:','1. Kartoffeln kochen.','2. Milch erhitzen.']),
  pagePng('3.png',['2. Milch erhitzen.','3. Alles gut mischen.','Speichern und teilen','Nicht Teil des Rezepts.']),
 ]);

 const savedRecipe=await page.evaluate(()=>JSON.stringify(state.recipes.r1));
 await page.evaluate(()=>{
  const generic={el:{grams:'10',source:'generic'},tl:{grams:'4',source:'generic'},prise:{grams:'0.3',source:'generic'},ml:{grams:'1',source:'generic'}};
  const entry=(key,name,extra)=>({key,name,recipes:1,units:[],unmeasured:0,status:'open',ignore:false,ignore_default:false,
   nutrition:null,label:'',weights:structuredClone(generic),defaults:structuredClone(generic),...extra});
  state.recipes.r1.ingredients.push({name:'Zwiebel',quantity:null,unit:''},{name:'Salz',quantity:null,unit:''});
  state.ingredient_list=[entry('hahnchen','Hähnchen',{units:['g']}),entry('zwiebel','Zwiebel',{unmeasured:1}),
   entry('salz','Salz',{status:'ignored',ignore:true,ignore_default:true,unmeasured:1})];
  state.nutrition={r1:{used:0,open:{mapping:['Hähnchen'],amount:['Zwiebel']},
   portion:{kcal:0,protein:0,carbs:0,fat:0},total:{kcal:0,protein:0,carbs:0,fat:0}}};
  state.modules={nutrition:true};return card.load();
 });
 // Cards stay slim: name, duration, tags; nutrition and actions live in the recipe details.
 assert.doesNotMatch(await card.locator('[data-recipe-card="r1"]').innerText(),/kcal|berechenbar|Bearbeiten|Löschen|Mengen/);
 await card.locator('[data-recipe="r1"]').click();
 assert.match(await card.locator('dialog').innerText(),/noch nicht berechenbar · 2 Zutaten offen/);
 await card.locator('dialog [data-close]').last().click();
 await card.locator('dialog').waitFor({state:'detached'});
 // The household ingredient list: one row per ingredient, suggestions, spices hidden under "Offen".
 assert.equal(await card.locator('[data-ingredients]').innerText(),'Zutatenkatalog');
 await card.locator('[data-ingredients]').click();
 const nutritionDialog=card.locator('dialog');
 await nutritionDialog.getByText('Vorschlag: Hähnchen Brust, roh',{exact:false}).first().waitFor();
 assert.match(await nutritionDialog.locator('[data-summary]').innerText(),/0 von 3 Zutaten zugeordnet · 1 zählen nicht · 2 offen/);
 assert.equal(await nutritionDialog.locator('.ing-row').count(),2);
 await nutritionDialog.locator('[data-filter="all"]').click();
 assert.match(await nutritionDialog.locator('.ing-row[data-key="salz"]').innerText(),/Zählt nicht/);
 const chicken=nutritionDialog.locator('.ing-row[data-key="hahnchen"]');
 await chicken.locator('[data-edit]').click();
 const panel=chicken.locator('.ing-panel');
 assert(await panel.locator('input[type=radio][value="A1"]').isChecked());
 // One search button: local foods first, then products from Open Food Facts, each with kcal per 100 g.
 await panel.locator('[data-search]').click();
 await panel.getByText('Hackfleisch gemischt · Landjunker').waitFor();
 assert.deepEqual(await panel.locator('.choice-heading').allInnerTexts(),['LEBENSMITTEL','PRODUKTE']);
 assert.match(await panel.locator('.choice').filter({hasText:'Landjunker'}).innerText(),/500 g · 234 kcal\/100 g/);
 assert(await panel.locator('input[type=radio][value="A1"]').isChecked());
 assert(await page.evaluate(()=>calls.some(c=>c.type==='essensplan/product_search' && c.query==='Hähnchen')));
 // Scanning: without a live camera the scan button takes a photo; the code is decoded locally and looked up at once.
 const barcodeImage=await page.evaluate(()=>{
  const code='3017620422003', left=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const parity='LLGGGL';
  const invert=bits=>bits.replace(/./g,bit=>bit==='1'?'0':'1');
  const bits='101'+[...code.slice(1,7)].map((digit,i)=>parity[i]==='L'?left[digit]:[...invert(left[digit])].reverse().join('')).join('')
    +'01010'+[...code.slice(7)].map(digit=>invert(left[digit])).join('')+'101';
  const canvas=document.createElement('canvas');canvas.width=460;canvas.height=180;
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,460,180);
  ctx.fillStyle='black';[...bits].forEach((bit,i)=>{if(bit==='1')ctx.fillRect(40+i*4,16,4,140);});
  return canvas.toDataURL('image/png').split(',')[1];
 });
 const chooserEvent=page.waitForEvent('filechooser');
 await panel.locator('[data-scan]').click();
 const chooser=await chooserEvent;
 assert.equal(await chooser.element().getAttribute('capture'),'environment');
 await chooser.setFiles({name:'barcode.png',mimeType:'image/png',buffer:Buffer.from(barcodeImage,'base64')});
 await panel.getByText('Testprodukt · Werte pro 100 g bitte prüfen.').waitFor();
 assert(await page.evaluate(()=>calls.some(cmd=>cmd.type==='essensplan/barcode_lookup' && cmd.barcode==='3017620422003')));
 assert(await panel.locator('input[type=radio][value="p:3017620422003"]').isChecked());
 assert.equal(await panel.locator('.choice-heading').first().innerText(),'GESCANNT');
 assert.equal(await panel.locator('[name=kcal]').inputValue(),'539');
 await panel.locator('[data-apply]').click();
 assert.match(await chicken.innerText(),/✓ Testprodukt/);
 assert.equal(await nutritionDialog.locator('[data-save]').innerText(),'1 Änderung speichern');
 await nutritionDialog.locator('[data-save]').click();
 assert(await page.evaluate(()=>calls.some(cmd=>cmd.operation==='set_ingredients' &&
  cmd.payload.items[0].nutrition.product.barcode==='3017620422003' && cmd.payload.items[0].name==='Hähnchen')));
 await nutritionDialog.waitFor({state:'detached'});
 await card.locator('[data-recipe="r1"]').click();
 assert.match(await nutritionDialog.innerText(),/unvollständig.*125 kcal/s);
 assert.match(await nutritionDialog.innerText(),/Gesamtgericht.*500 kcal.*Menge fehlt: Zwiebel/s);
 await nutritionDialog.locator('[data-close]').click();
 await nutritionDialog.waitFor({state:'detached'});
 // The secure-context permission failure path switches to a new, user-activated photo action.
 await page.evaluate(()=>Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{
  getUserMedia:()=>Promise.reject(new DOMException('Test permission denied','NotAllowedError'))
 }}));
 await card.locator('[data-ingredients]').click();
 await nutritionDialog.locator('.ing-row[data-key="zwiebel"] [data-edit]').click();
 await nutritionDialog.locator('[data-scan]').click();
 await nutritionDialog.getByText('Kamerazugriff verweigert.',{exact:false}).waitFor();
 const fallbackEvent=page.waitForEvent('filechooser');
 await nutritionDialog.locator('[data-scan]').click();
 await (await fallbackEvent).setFiles([]);
 // Choosing a product from the search loads its values through the checked barcode lookup.
 await nutritionDialog.locator('.ing-panel [data-search]').click();
 await nutritionDialog.locator('.choice').filter({hasText:'Landjunker'}).click();
 await nutritionDialog.getByText('Testprodukt · Werte pro 100 g bitte prüfen.').waitFor();
 assert(await nutritionDialog.locator('.ing-panel input[type=radio][value="p:4056489116066"]').isChecked());
 assert(await page.evaluate(()=>calls.some(c=>c.type==='essensplan/product_search' && c.query==='Zwiebel') &&
  calls.some(c=>c.type==='essensplan/barcode_lookup' && c.barcode==='4056489116066')));
 await nutritionDialog.locator('[data-close]').click();
 await nutritionDialog.waitFor({state:'detached'});
 await page.evaluate(()=>delete navigator.mediaDevices);
 // A product Open Food Facts lacks can be entered from the packaging, but only with consent.
 await page.evaluate(()=>{state.modules.contribute=true;state.modules.contribute_test_server=true;return card.load();});
 await card.locator('[data-ingredients]').click();
 const onion=nutritionDialog.locator('.ing-row[data-key="zwiebel"]');
 await onion.locator('[data-edit]').click();
 await onion.locator('[data-more] summary').click();
 await onion.locator('[data-barcode]').fill('4000000000013');
 await onion.locator('[data-lookup]').click();
 await onion.getByText('Produkt nicht gefunden.',{exact:false}).waitFor();
 await onion.locator('[data-contribute-open]').click();
 const contribute=onion.locator('[data-contribute]');
 assert.equal(await contribute.locator('[name=off-barcode]').inputValue(),'4000000000013');
 await contribute.locator('[name=off-name]').fill('Rote Zwiebeln');
 await contribute.locator('[name=off-brand]').fill('Beispielhof');
 for(const [name,value] of [['kcal','40'],['protein','1,2'],['carbs','7.9'],['fat','0.2']]) await contribute.locator(`[name=off-${name}]`).fill(value);
 await contribute.locator('[data-contribute-send]').click();
 await contribute.getByText('Bitte bestätigen',{exact:false}).waitFor();
 assert(!await page.evaluate(()=>calls.some(c=>c.type==='essensplan/product_contribute')));
 await contribute.locator('[name=off-consent]').check();
 await contribute.locator('[data-contribute-send]').click();
 await onion.getByText('Danke! Rote Zwiebeln · Beispielhof ist bei Open Food Facts eingetragen (Testserver).',{exact:false}).waitFor();
 const contributed=await page.evaluate(()=>calls.findLast(c=>c.type==='essensplan/product_contribute'));
 assert.deepEqual(contributed,{type:'essensplan/product_contribute',consent:true,product:{barcode:'4000000000013',name:'Rote Zwiebeln',
  brand:'Beispielhof',quantity:'',values:{kcal:'40',protein:'1.2',carbs:'7.9',fat:'0.2'}}});
 assert(await onion.locator('input[type=radio][value="p:4000000000013"]').isChecked());
 assert(await onion.locator('.contribute-box').isHidden());
 await nutritionDialog.locator('[data-close]').click();
 await nutritionDialog.waitFor({state:'detached'});
 await page.evaluate(()=>{delete state.modules.contribute;delete state.modules.contribute_test_server;return card.load();});
 // Amounts table: typing keeps focus, a piece needs a weight, one save sends amounts and the list entry.
 await card.locator('[data-recipe="r1"]').click();
 await card.locator('dialog [data-amounts-detail]').click();
 const amountRows=nutritionDialog.locator('.amount-row');
 await amountRows.nth(1).getByText('Menge fehlt').waitFor();
 assert.match(await amountRows.nth(0).innerText(),/✓ ≈ 500 g/);
 assert.match(await amountRows.nth(2).innerText(),/zählt nicht/);
 await amountRows.nth(1).locator('[data-qty]').pressSequentially('2');
 assert(await page.evaluate(()=>card.shadowRoot.activeElement?.matches('[data-qty]')));
 await amountRows.nth(1).locator('[data-unit]').selectOption('stück');
 assert.match(await amountRows.nth(1).innerText(),/Gewicht pro Stück fehlt/);
 await amountRows.nth(1).locator('[data-edit]').click();
 await amountRows.nth(1).locator('[data-weight="stück"]').fill('80');
 await amountRows.nth(1).locator('[data-apply]').click();
 assert.match(await amountRows.nth(1).innerText(),/✓ ≈ 160 g/);
 assert.match(await nutritionDialog.locator('[data-summary]').innerText(),/2 von 2 Zutaten vollständig · 1 zählen nicht · 1 Zuordnung neu/);
 await nutritionDialog.locator('[type=submit]').click();
 await nutritionDialog.waitFor({state:'detached'});
 const saved=await page.evaluate(()=>calls.findLast(cmd=>cmd.operation==='save_amounts').payload);
 assert.deepEqual(saved.items,[{quantity:'500',unit:'g'},{quantity:'2',unit:'stück'},{quantity:'',unit:''}]);
 assert.deepEqual(saved.ingredients.map(i=>[i.name,i.weights,i.nutrition?.code]),[['Zwiebel',{'stück':'80'},'A1']]);
 await card.locator('[data-recipe="r1"]').click();
 assert.match(await nutritionDialog.innerText(),/Pro Portion\n125 kcal/);
 await nutritionDialog.locator('[data-close]').last().click();
 await nutritionDialog.waitFor({state:'detached'});
 await page.evaluate(saved=>{state.recipes.r1=JSON.parse(saved);state.modules.nutrition=false;return card.load();},savedRecipe);
 await card.locator('[data-recipe="r1"]').click();
 assert.equal(await card.locator('dialog [data-amounts-detail]').count(),0);
 await card.locator('dialog [data-close]').last().click();
 await card.locator('dialog').waitFor({state:'detached'});
 assert.equal(await card.locator('[data-ingredients]').count(),0);
 // Categories and tags: chips on the cards, filter bar, editor with suggestions, recipe choice.
 await page.evaluate(()=>{
  state.categories=['Nudeln','Pfanne & Wok','Salat'];
  state.recipes.pasta={id:'pasta',name:'Tomatennudeln',servings:'2',image:'',minutes:20,category:'Nudeln',tags:['Kinder'],
   ingredients:[{name:'Nudeln',quantity:'250',unit:'g'}],steps:[]};
  state.auto_tags={pasta:['schnell','vegetarisch']};
  return card.load();
 });
 assert.match(await card.locator('[data-recipe-card="pasta"] .tags').innerText(),/Nudeln\s*Kinder\s*⏱ schnell\s*🌱 vegetarisch/);
 assert.equal(await card.locator('[data-recipe-card="r1"] .tags').count(),0);
 const filters=card.locator('.tag-filter');
 assert.deepEqual(await filters.locator('button').allInnerTexts(),['Nudeln 1','Kinder 1','schnell 1','vegetarisch 1']);
 await filters.locator('[data-tag-filter="t:vegetarisch"]').click();
 assert(await card.locator('[data-recipe-card="r1"]').isHidden());
 assert.equal(await card.locator('#recipe-match-count').innerText(),'1 Rezepte');
 await filters.locator('[data-tag-filter="t:vegetarisch"]').click();
 await card.locator('#recipe-search').fill('kinder');
 assert(await card.locator('[data-recipe-card="r1"]').isHidden());
 await card.locator('#recipe-search').fill('');
 assert(await card.locator('[data-recipe-card="r1"]').isVisible());
 await editRecipe('r1');
 await card.locator('#category').selectOption('Pfanne & Wok');
 assert.equal(await card.locator('#tag-suggestions [data-add-tag]').allInnerTexts().then(x=>x.join()),'+ Kinder');
 await card.locator('#tag-suggestions [data-add-tag="Kinder"]').click();
 assert.equal(await card.locator('#tags').inputValue(),'Kinder');
 await card.locator('#tags').fill('Kinder, Feierabend, kinder');
 await card.locator('form [type=submit]').click();
 await card.locator('[data-recipe-card="r1"]').waitFor();
 const tagged=await page.evaluate(()=>calls.findLast(c=>c.operation==='save_recipe').payload);
 assert.deepEqual([tagged.category,tagged.tags],['Pfanne & Wok',['Kinder','Feierabend']]);
 assert.match(await card.locator('[data-recipe-card="r1"] .tags').innerText(),/Pfanne & Wok\s*Kinder\s*Feierabend/);
 // The name opens the details; deleting lives in the editor, happens at once and can be undone.
 await card.locator('[data-recipe-open="pasta"]').click();
 assert.match(await card.locator('dialog h2').innerText(),/Tomatennudeln/);
 // Cooking mode straight from the recipe, with its own portions and no planned meal.
 await card.locator('dialog [data-cook-recipe]').click();
 await card.locator('dialog.cook .cook-body').waitFor();
 const started=await page.evaluate(()=>Object.values(cooking.sessions).find(x=>x.recipe_id==='pasta'));
 assert.deepEqual([started.date,started.slot,started.portions],[null,null,String(await page.evaluate(()=>state.recipes.pasta.servings))]);
 await card.locator('[data-cook-close]').click();
 await card.locator('dialog.cook').waitFor({state:'detached'});
 assert.equal(await card.locator('[data-recipe-card="pasta"]').count(),1,'back in the recipe list');
 await page.evaluate(id=>{delete cooking.sessions[id];cooking.active=null;cookPush();},started.id);
 await card.locator('[data-recipe-open="pasta"]').click();
 await card.locator('dialog [data-edit-recipe]').click();
 await card.locator('#delete-recipe').click();
 await card.locator('.undo-toast').waitFor();
 assert(await page.evaluate(()=>!state.recipes.pasta));
 assert.equal(await card.locator('[data-recipe-card="pasta"]').count(),0);
 await card.locator('.undo-toast [data-act="undo"]').click();
 await card.locator('[data-recipe-card="pasta"]').waitFor();
 assert(await page.evaluate(()=>state.recipes.pasta.name==='Tomatennudeln'));
 await editRecipe('pasta');
 await card.locator('#cancel').click();
 assert.equal(await card.locator('.undo-toast').count(),0,'the offer ends with the undo');
 await page.evaluate(saved=>{state.recipes.r1=JSON.parse(saved);delete state.recipes.pasta;delete state.auto_tags;return card.load();},savedRecipe);
 await card.locator('[data-act="new"]').click();
 await card.locator('#recipe-screenshot').setInputFiles([...pages,pages[0]]);
 assert.match(await card.locator('#ocr-status').innerText(),/höchstens drei/);
 await card.locator('#recipe-screenshot').setInputFiles([pages[1],pages[0],pages[2]]);
 await card.getByRole('button',{name:'Bild 2 nach oben'}).click();
 assert.match(await card.locator('#ocr-files li').first().innerText(),/^1.png/);
 await card.locator('#ocr-read').click();
 await card.locator('#ocr-review').waitFor({timeout:30000});
 assert.deepEqual((await card.locator('#ocr-text').inputValue()).split('\n'),['500 g Kartoffeln','100 g Butter','200 g Mehl']);
 assert.deepEqual((await card.locator('#ocr-steps').inputValue()).split('\n'),['Kartoffeln kochen.','Milch erhitzen.','Alles gut mischen.']);
 assert.equal(await card.locator('#ocr-step-images img').count(),2);
 assert.match(await card.locator('#ocr-step-hint').innerText(),/Fortsetzungen/);
 await card.locator('#steps').fill('Vorhandener Schritt.');
 const stepUrl=await card.locator('#ocr-step-images img').first().getAttribute('src');
 await card.locator('#apply-ocr-steps').click();
 assert.equal(await card.locator('#steps').inputValue(),'Vorhandener Schritt.\nKartoffeln kochen.\nMilch erhitzen.\nAlles gut mischen.');
 assert.equal(await card.locator('.ingredient-row [data-name]').first().inputValue(),'');
 assert(await page.evaluate(url=>fetch(url).then(()=>false,()=>true),stepUrl));
 await card.locator('#cancel').click();
 if(process.env.ESSENSPLAN_OCR_FIXTURE) {
  await card.locator('[data-act="new"]').click();
  await card.locator('#recipe-screenshot').setInputFiles(process.env.ESSENSPLAN_OCR_FIXTURE);
  await card.locator('#ocr-review').waitFor({timeout:30000});
  const actual=await card.locator('#ocr-text').inputValue();
  assert.deepEqual(actual.split('\n'), ['Kartoffeln','Rinderhackfleisch','Zwiebeln','Knoblauch','Tomatenmark','Olivenöl',
   'Geriebener Käse','Salz & Pfeffer','Paprikapulver edelsüß','Paprikapulver rosenscharf','Oregano','Petersilie',
   '50 g Butter','50 g Mehl','500 ml Milch','Salz & Pfeffer','Muskatnuss']);
  await card.locator('#apply-ocr').click();
  const imported=card.locator('.ingredient-row');
  assert.equal(await imported.count(),16);
  assert.equal(await imported.nth(12).locator('[data-quantity]').inputValue(),'50');
  assert.equal(await imported.nth(14).locator('[data-unit]').inputValue(),'ml');
  assert.deepEqual(external,[]);
  await card.locator('#cancel').click();
 }
 if(process.env.ESSENSPLAN_OCR_GROUPED_FIXTURE) {
  await card.locator('[data-act="new"]').click();
  await card.locator('#recipe-screenshot').setInputFiles(process.env.ESSENSPLAN_OCR_GROUPED_FIXTURE);
  await card.locator('#ocr-review').waitFor({timeout:30000});
  const preview=await card.locator('#ocr-text').inputValue();
  assert.equal(preview.split('\n').length,15);
  assert.doesNotMatch(preview,/Gespeichert|Portionen|Hackbällchen:|Sauce:|Kartoffelpüree:|Zubereitung|kochen/);
  await card.locator('#apply-ocr').click();
  const imported=card.locator('.ingredient-row');
  const items=await imported.evaluateAll(rows=>rows.map(row=>[
   row.querySelector('[data-name]').value,row.querySelector('[data-quantity]').value,row.querySelector('[data-unit]').value]));
  assert.deepEqual(items,[
   ['Hackfleisch','500','g'],['Ei','1',''],['Semmelbrösel','80','g'],['Paprikapulver','1','tl'],['Salz & Pfeffer','',''],
   ['Zwiebel','1',''],['Knoblauchzehen','2',''],['Tomatenmark','1','el'],['Sahne','200','ml'],
   ['Gemüsebrühe','100','ml'],['Petersilie, Salz & Pfeffer','',''],['Kartoffeln','1.5','kg'],['Butter','100','g'],
   ['Milch','100','ml'],['Kartoffelwasser','100','ml'],['Muskat, Salz & Pfeffer','','']]);
  assert.deepEqual(external,[]);
  await card.locator('#cancel').click();
 }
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
 // Route navigation retains the chosen date and uses real HA location changes.
 await page.evaluate(()=>{card.setConfig({mode:'today',detail_path:'/lovelace/rezept',week_path:'/lovelace/essen'});card._mode=null;card.render();});
 await card.locator('#today').click();assert.match(page.url(),/\/lovelace\/rezept\?meal_date=2026-10-15&from=today$/);
 // `cook=1` in the detail route opens the cooking mode once and leaves the URL without it.
 await page.evaluate(()=>{history.replaceState(null,'','/lovelace/rezept?meal_date=2026-10-15&from=today&cook=1');card.setConfig({mode:'detail'});card._mode=null;card.render();});
 await card.locator('dialog.cook').waitFor();
 assert.match(page.url(),/\/lovelace\/rezept\?meal_date=2026-10-15&from=today$/);
 await card.locator('[data-cook-close]').click();
 await card.locator('dialog.cook').waitFor({state:'detached'});
 await page.evaluate(()=>card.render());
 assert.equal(await card.locator('dialog.cook').count(),0,'closing the cooking mode does not reopen it');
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
 await capture('rezeptwahl',dialog);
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
 await capture('mealprep',card.locator('[data-date="2026-10-15"]'));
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
 // Slot identity survives a separate dashboard route and a newly created card.
 await page.evaluate(()=>{card.setConfig({mode:'today',detail_path:'/lovelace/rezept'});card._mode='today';card.render();});
 await card.locator('#today-1').click();assert.match(page.url(),/meal_date=2026-10-15&meal_slot=1&from=today$/);
 await page.evaluate(()=>{card.remove();const next=document.createElement('essensplan-card');next.setConfig({mode:'detail'});document.querySelector('main').append(next);next.hass=hass;window.card=next;});
 await card.locator('h2').waitFor();assert.equal(await card.locator('h2').innerText(),'Salat');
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
 // The shopping week changes only through its own arrows, never back before this week.
 await page.evaluate(()=>{state.shopping_week='2026-10-12';state.revision++;card.setConfig({mode:'shopping'});return card.load();});
 assert.match(await card.locator('.shopping-week').innerText(),/Diese Woche/);
 assert(await card.locator('[data-shopping-shift="-7"]').isDisabled());
 await card.locator('[data-shopping-shift="7"]').click();
 await card.locator('.shopping-week',{hasText:'Nächste Woche'}).waitFor();
 assert.equal(await page.evaluate(()=>state.shopping_week),'2026-10-19');
 await card.locator('[data-shopping-shift="-7"]').click();
 await card.locator('.shopping-week',{hasText:'Diese Woche'}).waitFor();
 // Mobile widths must not overflow horizontally.
 await page.setViewportSize({width:375,height:812});
 await page.evaluate(()=>{card._mode='week';card.render();});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 // Simulate HA mounting the view selected by its URL router.
 await page.evaluate(()=>{
  const paths={today:'/essensplan-plan/heute',week:'/essensplan-plan/woche',
   recipes:'/essensplan-plan/rezepte',shopping:'/essensplan-plan/einkauf',detail:'/essensplan-plan/rezept'};
  const show=()=>{
   const mode=Object.keys(paths).find(key=>paths[key]===location.pathname);
   if (!mode) return;
   card.remove();
   const next=document.createElement('essensplan-card');
   next.setConfig({mode,view_paths:paths});
   document.querySelector('main').append(next);next.hass=hass;window.card=next;
  };
  window.addEventListener('location-changed',show);
  window.addEventListener('popstate',show);
  history.replaceState(null,'',paths.today);
  show();
 });
 await card.locator('[data-mode="recipes"]').click();
 assert.match(page.url(),/\/essensplan-plan\/rezepte$/);
 await card.locator('[data-mode="recipes"][aria-current=page]').waitFor();
 await card.locator('[data-mode="week"]').click();
 assert.match(page.url(),/\/essensplan-plan\/woche$/);
 await card.locator('[data-act="shopping-week"]').click();
 assert.match(page.url(),/\/essensplan-plan\/einkauf$/);
 await card.locator('[data-mode="shopping"][aria-current=page]').waitFor();
 await page.goBack();
 await card.locator('[data-mode="week"][aria-current=page]').waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS: one navigation, back button, tap, cook from today, week tiles and action sheet, scaled ingredients, portion change, own ingredient amounts and cooking mode, recipe creation, checklist, escaping; two meals, conflict protection, replace and remove one slot, slot-specific detail URLs with origin tab, retained meals after reducing count, failed save/retry, mobile width; slim recipe cards, delete in the editor, undo, picker chips and sorting, week suggestions; shopping sections and folded checked items, slot names, slim empty places; phone sheets scroll themselves, not the page; cooking mode from the recipe dialog.');
 } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
