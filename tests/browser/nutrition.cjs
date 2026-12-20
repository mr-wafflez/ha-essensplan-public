// The optional nutrition module: catalog of ingredients, search and scan, own products, amounts.
const assert = require('node:assert/strict');

module.exports = {
 name: 'nutrition',
 covers: 'ingredient catalog, search, scan, product entry, amounts table',
 async run({page, card, editRecipe, textImage, external}) {
 await card.locator('[data-mode="recipes"]').click();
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
 },
};
