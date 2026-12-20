// The recipe list: categories and tags, the details dialog and deleting with undo.
const assert = require('node:assert/strict');

module.exports = {
 name: 'recipes',
 covers: 'tags and filters, details, cooking mode from a recipe, delete and undo',
 async run({page, card, editRecipe, textImage, external}) {
 await card.locator('[data-mode="recipes"]').click();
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
 },
};
