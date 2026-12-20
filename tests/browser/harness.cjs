/* Shared setup for the browser tests: a page with the card, loaded as in Home Assistant, and a
   mocked HA WebSocket boundary (window.state, window.calls, window.cooking). Requires Playwright. */
const path = require('node:path');
const {createRequire} = require('node:module');
const req = createRequire(path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES || process.cwd()+'/node_modules','_entry.js'));
const {chromium} = req('playwright');

const launch = () => chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.ESSENSPLAN_BROWSER_EXECUTABLE?{executablePath:process.env.ESSENSPLAN_BROWSER_EXECUTABLE}:{})});

// A fresh page with the base data: one recipe (r1), planned today, one shopping item.
async function openCard(browser) {
 const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.route('http://essensplan.test/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="de"><body style="font-family:sans-serif;background:#f5f5f5"><main style="max-width:700px;margin:24px auto"></main></body></html>'}));
 await page.route('**/recipe-placeholder.svg',route=>route.fulfill({path:path.join(__dirname,'../../custom_components/essensplan/frontend/recipe-placeholder.svg'),contentType:'image/svg+xml'}));
 const external=[];
 await page.route(url=>url.origin!=='http://essensplan.test', route=>{external.push(route.request().url());return route.abort();});
 await page.route('http://essensplan.test/essensplan_static/**',route=>{
  // Served under a versioned path as in Home Assistant; an unversioned absolute path would fail here.
  const name=new URL(route.request().url()).pathname.replace(/^\/essensplan_static\/9\.9\.9\//,'');
  if (name==='recipe-placeholder.svg') return route.fallback();
  if (!/^(essensplan-card\.js|card\/[a-z]+\.mjs|recipe-ocr\.mjs|barcode\/(?:scanner\.mjs|zxing-browser\.min\.js)|ocr\/[a-z0-9.-]+)$/.test(name)) return route.fulfill({status:404,body:''});
  return route.fulfill({path:path.join(__dirname,'../../custom_components/essensplan/frontend',name),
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
 await card.locator('#today').waitFor();
 // Edit lives in the recipe details.
 const editRecipe=async id=>{await card.locator(`[data-recipe="${id}"]`).click();await card.locator('dialog [data-edit-recipe]').click();};
 return {page, card, errors, external, editRecipe};
}

// A PNG with text lines, drawn in the page; used for screenshot import and OCR.
async function textImage(page, lines, {width=940, height=440, gap=55}={}) {
 const data=await page.evaluate(({lines,width,height,gap})=>{
  const c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.fillStyle='#111';ctx.font='32px Arial';
  lines.forEach((line,i)=>ctx.fillText(line,46,65+i*gap));
  return c.toDataURL('image/png').split(',')[1];
 },{lines,width,height,gap});
 return Buffer.from(data,'base64');
}

module.exports = {launch, openCard, textImage};
