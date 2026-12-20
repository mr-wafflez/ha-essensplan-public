/* Render the README images from a fixture. Called by tools/readme_screenshots.py. */
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');
const load = name => {
  try { return require(name); }
  catch { return createRequire(path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES || process.cwd()+'/node_modules','_entry.js'))(name); }
};
const {chromium} = load('playwright');
const [fixturePath, outDir] = process.argv.slice(2);
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const frontend = path.join(__dirname, '../custom_components/essensplan/frontend');
// Home Assistant's default light theme, so the images look like a fresh installation.
// Fixed fonts from tools/fonts (OFL), so the images do not change with the fonts of the machine that makes them.
// The card's own font stacks stay untouched; the pictures only swap the system font and the rounded one.
const fontOverride = `:host{font-family:"Readme Sans","Noto Color Emoji",sans-serif!important}
  :host([data-design=warm]) ha-card{font-family:"Readme Rounded","Noto Color Emoji",sans-serif!important}`;
const theme = `:root{--primary-color:#03a9f4;--text-primary-color:#fff;--card-background-color:#fff;
  --secondary-background-color:#e5e5e5;--divider-color:rgba(0,0,0,.12);--primary-text-color:#212121;
  --secondary-text-color:#727272;--success-color:#43a047;--warning-color:#e65100;--error-color:#db4437}
  body{margin:0;background:#fafafa;font-family:"Readme Sans",sans-serif}
  @font-face{font-family:"Readme Sans";src:url(/fonts/inter.woff2) format("woff2");font-weight:100 900}
  @font-face{font-family:"Readme Rounded";src:url(/fonts/nunito.woff2) format("woff2");font-weight:200 1000}main{max-width:720px;margin:16px auto;padding:0 12px}`;

(async () => {
  const browser = await chromium.launch({headless: true, args: ['--no-sandbox'],
    ...(process.env.ESSENSPLAN_BROWSER_EXECUTABLE ? {executablePath: process.env.ESSENSPLAN_BROWSER_EXECUTABLE} : {})});
  const page = await browser.newPage({viewport: {width: 760, height: 980}, deviceScaleFactor: 1, hasTouch: true});
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.route('http://essensplan.test/**', route => route.fulfill({contentType: 'text/html',
    body: `<!doctype html><html lang="de"><head><style>${theme}</style></head><body><main></main></body></html>`}));
  await page.route(url => url.origin !== 'http://essensplan.test', route => route.abort());
  await page.route('http://essensplan.test/fonts/*.woff2', route =>
    route.fulfill({path: path.join(__dirname, 'fonts', path.basename(new URL(route.request().url()).pathname)), contentType: 'font/woff2'}));
  await page.route('http://essensplan.test/essensplan_static/**', route => {
    const name = new URL(route.request().url()).pathname.replace(/^\/essensplan_static\/(?:9\.9\.9\/)?/, '');  // versioned like HA; recipe images may use the plain path
    if (!/^(essensplan-card\.js|card\/[a-z]+\.mjs|recipe-ocr\.mjs|recipe-placeholder\.svg|kitchen-background\.svg|ocr\/[a-z0-9.-]+)$/.test(name)) {
      return route.fulfill({status: 404, body: ''});
    }
    return route.fulfill({path: path.join(frontend, name),
      contentType: name.endsWith('.svg') ? 'image/svg+xml' : /\.m?js$/.test(name) ? 'text/javascript' : 'application/octet-stream'});
  });
  await page.goto('http://essensplan.test/');
  // Home Assistant defines <ha-card> as a block element; the test page needs a stand-in.
  await page.evaluate(() => customElements.define('ha-card', class extends HTMLElement {
    connectedCallback() { this.style.display = 'block'; }
  }));
  await page.addScriptTag({url: 'http://essensplan.test/essensplan_static/9.9.9/essensplan-card.js', type: 'module'});
  await page.waitForFunction(() => customElements.get('essensplan-card'));
  await page.evaluate(() => Promise.all(['Readme Sans', 'Readme Rounded'].map(name => document.fonts.load(`16px "${name}"`))));
  await page.evaluate(([fixture, fontOverride]) => {
    window.state = fixture.state;
    // Cooking session as Home Assistant keeps it, enough for the pictures.
    window.cooking = {sessions: {}, timers: {}, active: null};
    const cookResult = ref => ({...structuredClone(cooking), now: new Date().toISOString(), ref});
    window.hass = {states: {}, callWS: async cmd => {
      if (cmd.type === 'essensplan/cook') {
        const p = cmd.payload;
        if (cmd.action === 'start') {
          const id = 's' + Object.keys(cooking.sessions).length;
          cooking.sessions[id] = {id, recipe_id: p.recipe_id, date: p.date ?? null, slot: p.slot ?? null, portions: String(p.portions ?? 4),
            step: 0, checked: [], missing: {}, overrides: {}, started: new Date().toISOString(), updated: new Date().toISOString()};
          return cookResult(id);
        }
        if (cmd.action === 'update') { Object.assign(cooking.sessions[p.session_id], p, p.portions != null ? {portions: String(p.portions)} : {}); return cookResult(p.session_id); }
        if (cmd.action === 'missing') { cooking.sessions[p.session_id].missing[p.index] = 'x'; return cookResult(p.session_id); }
        if (cmd.action === 'timer_start') {
          const id = 't' + Object.keys(cooking.timers).length;
          cooking.timers[id] = {id, session_id: p.session_id, label: p.label, seconds: p.seconds, state: 'running',
            ends_at: new Date(Date.now() + p.seconds * 1000 - 47000).toISOString(), remaining: null, step: p.step ?? null};
          return cookResult(id);
        }
        return cookResult(null);
      }
      if (cmd.type === 'essensplan/get') return structuredClone(state);
      if (cmd.type === 'essensplan/ingredients') return {revision: state.revision, ingredient_list: fixture.ingredient_list};
      if (cmd.type === 'essensplan/nutrition_search') return cmd.queries.map(q => fixture.search[q] || []);
      if (cmd.type === 'essensplan/product_search') return fixture.products[cmd.query] || [];
      throw new Error('Im Bildskript nicht vorgesehen');
    }};
    const card = document.createElement('essensplan-card');
    // Adopted sheets survive the card's re-renders, unlike a <style> put into its shadow root.
    const fonts = new CSSStyleSheet();
    fonts.replaceSync(fontOverride);
    card.shadowRoot.adoptedStyleSheets = [fonts];
    card.setConfig({mode: 'week'});
    document.querySelector('main').append(card);
    card.hass = hass;
    window.card = card;
  }, [fixture, fontOverride]);
  const card = page.locator('essensplan-card');
  const dialog = card.locator('dialog');
  const shot = async (name, locator, maxHeight, margin = 0) => {
    // No hover or focus ring from the last click in the picture.
    await page.mouse.move(0, 0);
    await page.evaluate(() => card.shadowRoot.activeElement?.blur());
    const box = await locator.boundingBox();
    await page.screenshot({path: path.join(outDir, name), animations: 'disabled', clip: {x: box.x - margin, y: box.y - margin,
      width: box.width + 2 * margin, height: Math.min(box.height, maxHeight || box.height) + 2 * margin}});
    console.log(name);
  };
  const ids = fixture.ids;

  // Week plan with tiles, mealprep leftovers and the cooked check.
  await card.locator('.day').first().waitFor();
  await shot('wochenplan.png', card, 760, 10);

  // Recipe choice from a free slot.
  await card.locator('.slot.empty .slot-main').nth(5).click();
  await dialog.waitFor();
  await page.waitForTimeout(200);
  await shot('rezeptwahl.png', dialog);
  await dialog.locator('[data-close], button:has-text("Abbrechen")').first().click();
  await dialog.waitFor({state: 'detached'});

  // Action sheet of a mealprep cooking slot.
  await card.locator('.slot:not(.empty) .slot-main').first().click();
  await dialog.waitFor();
  await page.waitForTimeout(200);
  await shot('mealprep.png', dialog);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state: 'detached'});

  // Suggestions for the free places of the week.
  await card.locator('[data-act="suggest"]').click();
  await dialog.locator('.suggest-row').first().waitFor();
  await page.waitForTimeout(200);
  await shot('vorschlaege.png', dialog);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state: 'detached'});

  // Recipe overview with category and tag filters; one filter active.
  await page.evaluate(() => { card._mode = 'recipes'; card.render(); });
  await card.locator('[data-tag-filter="t:kinder"]').click();
  await page.waitForTimeout(300);
  await shot('rezepte-tags.png', card, 900, 10);
  await card.locator('[data-tag-filter="t:kinder"]').click();

  // Household ingredient list with suggestions.
  await card.locator('[data-ingredients]').click();
  await dialog.getByText('Vorschlag:', {exact: false}).first().waitFor();
  await dialog.locator('[data-filter="all"]').click();
  await page.waitForTimeout(200);
  await shot('zutaten-naehrwerte.png', dialog);
  // One search: foods from the BLS and products, each with kcal per 100 g.
  const cream = dialog.locator('.ing-row').filter({hasText: 'Sahne'});
  await cream.locator('[data-edit]').click();
  await cream.locator('[data-search]').click();
  await cream.getByText('Beispielhof').waitFor();
  await page.evaluate(() => card.shadowRoot.querySelector('.ing-panel').scrollIntoView({block: 'start'}));
  await page.waitForTimeout(200);
  await shot('suche.png', cream, 820);
  await cream.locator('[data-cancel]').click();
  await dialog.locator('[data-close]').click();
  await dialog.waitFor({state: 'detached'});

  // Amounts table of one recipe with missing assignments.
  await card.locator(`[data-recipe="${ids['Kartoffel-Lauch-Auflauf']}"]`).click();
  await dialog.locator('[data-amounts-detail]').click();
  await dialog.locator('.amount-row').first().waitFor();
  await page.waitForTimeout(300);
  await shot('mengen-naehrwerte.png', dialog);
  await dialog.locator('[data-close]').click();
  await dialog.waitFor({state: 'detached'});

  // Today: the planned dish as a large photo card.
  await page.evaluate(() => { card._mode = 'today'; card.render(); });
  await card.locator('#today').waitFor();
  await page.waitForTimeout(300);
  await shot('heute.png', card, 640, 10);

  // Shopping list grouped by supermarket section, two items already checked.
  await page.evaluate(() => {
    window.fullShopping = card.data.shopping;
    const seen = {};
    card.data.shopping = structuredClone(card.data.shopping).filter(item => (seen[item.section] = (seen[item.section] || 0) + 1) <= 1);
    card.data.shopping.slice(0, 2).forEach(item => { item.completed = true; });
    card._showDone = true; card._mode = 'shopping'; card.render();
  });
  await card.locator('h3.shop-section').first().waitFor();
  await shot('einkauf.png', card, 1100, 10);
  await page.evaluate(() => { card.data.shopping = window.fullShopping; card._showDone = false; });

  // Cooking mode: preparation with a missing ingredient, then a step with its timer, upright and on a tablet.
  await page.evaluate(id => { card._mode = 'recipes'; card.render(); }, ids['Linsensuppe']);
  await card.locator(`[data-recipe="${ids['Linsensuppe']}"]`).click();
  await dialog.locator('[data-close]').last().click();
  await page.evaluate(id => { card._recipeId = id; card._mode = 'detail'; card.render(); }, ids['Linsensuppe']);
  await page.setViewportSize({width: 430, height: 900});
  await card.locator('[data-cook]').click();
  const cook = card.locator('dialog.cook');
  await cook.waitFor();
  await cook.locator('[data-tick="0"]').check();
  await cook.locator('[data-tick="1"]').check();
  await cook.locator('[data-miss="3"]').click();
  await page.waitForTimeout(300);
  await page.screenshot({path: path.join(outDir, 'kochmodus-zutaten.png'), animations: 'disabled'});
  console.log('kochmodus-zutaten.png');
  await cook.locator('[data-cook-step="1"]').click();
  await cook.locator('[data-cook-step="1"]').click();
  await cook.locator('[data-cook-step="1"]').click();
  await cook.locator('[data-start]').first().click();
  await page.waitForTimeout(300);
  await page.screenshot({path: path.join(outDir, 'kochmodus-schritt.png'), animations: 'disabled'});
  console.log('kochmodus-schritt.png');
  await page.setViewportSize({width: 1180, height: 760});
  await page.waitForTimeout(300);
  await page.screenshot({path: path.join(outDir, 'kochmodus-tablet.png'), animations: 'disabled'});
  console.log('kochmodus-tablet.png');
  await cook.locator('[data-cook-close]').click();
  await page.evaluate(() => { cooking.sessions = {}; cooking.timers = {}; card._cook = {...cooking}; card._recipeId = undefined; });
  await page.setViewportSize({width: 760, height: 980});

  // Dark theme: the same warm look at night.
  await page.evaluate(() => {
    document.body.style.background = '#111';
    card.toggleAttribute('data-dark', true); card._mode = 'week'; card.render();
  });
  await card.locator('.day').first().waitFor();
  await page.waitForTimeout(300);
  await shot('dunkel.png', card, 620, 10);
  await page.evaluate(() => { document.body.style.background = ''; card.toggleAttribute('data-dark', false); card._mode = 'recipes'; card.render(); });

  // Local screenshot import review.
  const pageImage = async lines => ({name: 'rezept.png', mimeType: 'image/png', buffer: Buffer.from(await page.evaluate(lines => {
    const canvas = document.createElement('canvas'); canvas.width = 900; canvas.height = 80 + lines.length * 56;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'black'; ctx.font = '34px "Readme Sans"'; lines.forEach((line, i) => ctx.fillText(line, 40, 60 + i * 56));
    return canvas.toDataURL('image/png').split(',')[1];
  }, lines), 'base64')});
  await card.locator('[data-act="new"]').click();
  await card.locator('#recipe-screenshot').setInputFiles(await pageImage(['Zutaten:', '250 g rote Linsen', '2 Karotten',
    '1 l Gemüsebrühe', 'Zubereitung:', '1. Linsen waschen.', '2. Alles 20 Minuten kochen.']));
  await card.locator('#ocr-review').waitFor({timeout: 60000});
  await page.waitForTimeout(300);
  await shot('screenshot-pruefung.png', card.locator('#ocr-review'), 900);

  if (errors.length) throw new Error(errors.join('\n'));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
