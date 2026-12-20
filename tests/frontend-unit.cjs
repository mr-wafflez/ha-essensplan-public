/* Unit tests for card rendering/actions, using a minimal DOM boundary. No browser. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source=require('./card-source.cjs').cardSource();
// Clicks go through the card's one delegated listener, as in the browser.
function click(card,el){card.onClick({composedPath:()=>[el,card.shadowRoot]});}
function makeCard(config={mode:'today'}) {
 let Klass;
 const tile={dataset:{todaySlot:'0'},matches:selector=>selector.split(',').includes('[data-today-slot]'),
  hasAttribute:name=>name==='data-today-slot',getAttribute:()=>'0'},error={textContent:''};
 const root={innerHTML:'',addEventListener(){},querySelectorAll(selector){return selector==='[data-today-slot]' && this.innerHTML.includes('id="today"') ? [tile] : [];},querySelector(selector){
  if(selector==='#today' && this.innerHTML.includes('id="today"'))return tile;
  if(selector==='#error')return error;
  return null;
 }};
 const location={origin:'http://test.local',search:''};
 const events=[];
 const sandbox={HTMLElement:class{constructor(){this.isConnected=true;}attachShadow(){this.shadowRoot=root;}},
  customElements:{get:()=>false,define:(_,K)=>{Klass=K;}},window:{customCards:[],dispatchEvent:e=>events.push(e.type)},
  location,history:{pushState:(_s,_t,url)=>{location.url=url;location.search=new URL(url,location.origin).search;}},
  CustomEvent:class{constructor(type, options){this.type=type;this.detail=options.detail;}},URL,URLSearchParams,Intl,Date,setTimeout,clearTimeout};
 vm.runInNewContext(source,sandbox);
 const card=new Klass();card.setConfig(config);
 card.data={today:'2026-10-15',revision:0,recipes:{r1:{id:'r1',name:'Curry <b> & "',servings:'4',image:'',ingredients:[{quantity:'500',unit:'g',name:'Hähnchen'}],steps:['Schneiden <script>.','Garen.']}},
  plan:{'2026-10-15':[{recipe_id:'r1',servings:'2'}]},shopping:[],shopping_week:'2026-10-12'};
 card.render();
 return {card,root,tile,location,events};
}

test('recipe content is escaped and ingredients scale to planned portions',()=>{
 const {card,root,tile}=makeCard();assert(root.innerHTML.includes('Curry &lt;b&gt; &amp; &quot;'));
 click(card,tile);assert(root.innerHTML.includes('<b>250 g</b> Hähnchen'));assert(!root.innerHTML.includes('<script>'));
});
test('empty day opens recipe picker, or recipes when none exist',()=>{
 const {card,root}=makeCard();card.data.plan={};card.render();
 let picked=null;card.openRecipePicker=(date,slot)=>{picked=[date,slot];};
 click(card,root.querySelector('#today'));assert.deepEqual(picked,['2026-10-15',0]);
 card.data.recipes={};card.render();click(card,root.querySelector('#today'));
 assert.equal(card._mode,'recipes');
});
test('a tile has no long press any more; a tap opens the recipe',()=>{
 const {card,tile}=makeCard();
 assert.equal(tile.onpointerdown,undefined);
 click(card,tile);assert.equal(card._mode,'detail');
});
test('configured navigation uses local URL, date query and HA event',()=>{
 const {card,tile,location,events}=makeCard({mode:'today',detail_path:'/essensplan/rezept',week_path:'/essensplan/woche'});
 click(card,tile);assert.equal(location.url,'/essensplan/rezept?meal_date=2026-10-15&from=today');assert(events.includes('location-changed'));
});
test('dashboard tabs use their own paths without changing the current card mode',()=>{
 const {card,location,events,root}=makeCard({mode:'week',view_paths:{
  today:'/essensplan/heute',week:'/essensplan/woche',recipes:'/essensplan/rezepte',shopping:'/essensplan/einkauf'}});
 assert(root.innerHTML.includes('data-mode="week" aria-current="page"'));
 for(const [mode,path] of [['recipes','rezepte'],['shopping','einkauf'],['today','heute'],['week','woche']]){
  card.navigate(mode);
  assert.equal(location.url,'/essensplan/'+path);
  assert.equal(card._mode,undefined);
 }
 assert.equal(events.filter(event=>event==='location-changed').length,4);
});
test('weekly rendering crosses year boundary and includes seven days',()=>{
 const {card}=makeCard();card.week='2026-12-28';const html=card.weekHTML();
 assert.equal((html.match(/class="day /g)||[]).length,7);assert(html.includes('data-date="2027-01-03"'));
});
test('configuration rejects external routes and unknown modes',()=>{
 for(const config of [{mode:'unknown'},{mode:'today',detail_path:'https://example.com'},{mode:'today',week_path:'//example.com'}])assert.throws(()=>makeCard(config));
});
test('explicit edit revision is preserved even after background data refresh',async()=>{
 const {card}=makeCard();let sent;
 card.data.revision=9;card._hass={callWS:async msg=>{sent=msg;return card.data;}};
 await card.change('save_recipe',{name:'Draft'},3);
 assert.equal(sent.revision,3);
});
