// Recipes from screenshots: text recognition runs locally, the result is reviewed before it is used.
const assert = require('node:assert/strict');

module.exports = {
 name: 'ocr',
 covers: 'local screenshot import: one page, three pages, review and apply',
 async run({page, card, editRecipe, textImage, external}) {
 await card.locator('[data-mode="recipes"]').click();await card.locator('[data-act="new"]').click();
 const screenshot=await textImage(page,['Kartoffelsuppe','Für 4 Portionen','Zutaten:','500 g Kartoffeln','2 EL Öl','Zubereitung:','Kartoffeln waschen und kochen.'],{height:570,gap:70});
 await card.locator('#recipe-screenshot').setInputFiles({name:'rezept.png',mimeType:'image/png',buffer:Buffer.from(screenshot,'base64')});
 await card.locator('#ocr-review').waitFor({timeout:30000});
 await card.locator('#ocr-preview').waitFor();
 assert(await card.locator('#ocr-preview').evaluate(img=>img.decode().then(()=>img.naturalHeight<570)));
 const recognizedLines=(await card.locator('#ocr-text').inputValue()).split('\n');
 assert.equal(recognizedLines.length,2);
 assert.equal(recognizedLines[0],'500 g Kartoffeln');
 await card.locator('#ocr-text').fill('500 g Kartoffeln\n2ELÖl');
 assert.match(await card.locator('#ocr-flags').innerText(),/Bitte prüfen: 2ELÖl/);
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
 const pagePng=async (name, lines)=>({name,mimeType:'image/png',buffer:await textImage(page,lines)});
 const pages=await Promise.all([
  pagePng('1.png',['Zutaten:','500 g Kartoffeln','100 g Butter']),
  pagePng('2.png',['100 g Butter','200 g Mehl','Zubereitung:','1. Kartoffeln kochen.','2. Milch erhitzen.']),
  pagePng('3.png',['2. Milch erhitzen.','3. Alles gut mischen.','Speichern und teilen','Nicht Teil des Rezepts.']),
 ]);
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
 },
};
