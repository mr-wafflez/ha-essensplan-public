// Navigation through Home Assistant dashboard routes instead of inside the card.
const assert = require('node:assert/strict');

module.exports = {
 name: 'routes',
 covers: 'dashboard routes with date and slot, cook=1, new card on a route, view paths, mobile width',
 async run({page, card, editRecipe, textImage, external}) {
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
 // Slot identity survives a separate dashboard route and a newly created card.
 await page.evaluate(()=>{
  state.meals_per_day=2;
  state.recipes.salad={id:'salad',name:'Salat',servings:'4',image:'',ingredients:[{quantity:'200',unit:'g',name:'Tomaten'}],steps:['Mischen.']};
  state.plan['2026-10-15']=[{recipe_id:'r1',servings:'2'},{recipe_id:'salad',servings:'6'}];state.revision++;return card.load();
 });
 await page.evaluate(()=>{card.setConfig({mode:'today',detail_path:'/lovelace/rezept'});card._mode='today';card.render();});
 await card.locator('#today-1').click();assert.match(page.url(),/meal_date=2026-10-15&meal_slot=1&from=today$/);
 await page.evaluate(()=>{card.remove();const next=document.createElement('essensplan-card');next.setConfig({mode:'detail'});document.querySelector('main').append(next);next.hass=hass;window.card=next;});
 await card.locator('h2').waitFor();assert.equal(await card.locator('h2').innerText(),'Salat');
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
 },
};
