/* Shared helpers of the Essensplan card. */
// Files of the integration, under the same versioned path as this module.
export const asset = name => new URL(`../${name}`, import.meta.url).href;
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const localDate = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export function offsetDay(stamp, n) { const d = new Date(`${stamp}T12:00:00`); d.setDate(d.getDate()+n); return localDate(d); }
export function monday(stamp) { const d = new Date(`${stamp}T12:00:00`); return offsetDay(stamp, -((d.getDay()+6)%7)); }
export const labelDate = stamp => new Date(`${stamp}T12:00:00`).toLocaleDateString('de-DE', {weekday:'long',day:'2-digit',month:'2-digit'});
// Units a recipe or shopping item can use, with their display label; the keys match UNITS in model.py.
export const UNITS = {'':'', g:'g', kg:'kg', ml:'ml', l:'l', 'stück':'Stück', el:'EL', tl:'TL', prise:'Prise', bund:'Bund', dose:'Dose'};
export const unitOptions = (selected, empty = 'Ohne Einheit') => Object.entries(UNITS).map(([value, label]) =>
  `<option value="${value}"${value === (selected || '') ? ' selected' : ''}>${label || empty}</option>`).join('');
// Whole days from a to b (ISO dates).
export const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
// Last day each recipe was cooked: the mark from the cooking mode or a cooked plan entry, whichever is later.
export function lastCooked(recipes, plan, today) {
  const last = new Map();
  for (const r of Object.values(recipes)) if (r.last_cooked) last.set(r.id, r.last_cooked);
  for (const [stamp, meals] of Object.entries(plan)) for (const meal of meals || []) {
    if (meal?.cooked && stamp <= today && !(last.get(meal.recipe_id) >= stamp)) last.set(meal.recipe_id, stamp);
  }
  return last;
}
export function cookedAgo(stamp, today) {
  if (!stamp) return 'noch nie gekocht';
  const days = daysBetween(stamp, today);
  if (days <= 0) return 'heute gekocht';
  if (days === 1) return 'gestern gekocht';
  if (days < 14) return `vor ${days} Tagen gekocht`;
  if (days < 60) return `vor ${Math.round(days / 7)} Wochen gekocht`;
  return `vor ${Math.round(days / 30)} Monaten gekocht`;
}
// Ranked recipe ids for each free place: long not cooked and favourites first, quick dishes on
// weekdays. Nothing planned within three days of the place; within a week it drops behind.
export function suggestMeals({recipes, plan, places, last}) {
  const planned = new Map();
  for (const [stamp, meals] of Object.entries(plan)) for (const meal of meals || []) {
    if (meal) planned.set(meal.recipe_id, [...(planned.get(meal.recipe_id) || []), stamp]);
  }
  const distance = (r, stamp) => Math.min(...(planned.get(r.id) || []).map(day => Math.abs(daysBetween(day, stamp))));
  const score = (r, stamp) => {
    const cooked = last.get(r.id);
    let points = Math.min(cooked ? daysBetween(cooked, stamp) : 60, 60);
    if (r.favorite) points += 20;
    if (r.rating) points += (r.rating - 3) * 5;
    const minutes = Number(r.minutes) || 0, weekday = new Date(`${stamp}T12:00:00`).getDay() % 6 !== 0;
    if (weekday && minutes && minutes <= 30) points += 10;
    if (weekday && minutes > 45) points -= 15;
    if (distance(r, stamp) < 7) points -= 40;
    return points;
  };
  return places.map(({date}) => Object.values(recipes)
    .filter(r => distance(r, date) > 3)
    .map(r => [r, score(r, date)])
    .sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name, 'de'))
    .map(([r]) => r.id));
}
export const pretty = n => new Intl.NumberFormat('de-DE',{maximumFractionDigits:3}).format(n);

export async function prepareRecipeImage(file, maxMB = 20) {
  if (!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)) {
    throw new Error('Bitte ein JPEG-, PNG-, WebP- oder GIF-Bild auswählen.');
  }
  if (!file.size || file.size > maxMB * 1024 * 1024) throw new Error('Das Bild darf höchstens ' + maxMB + ' MB groß sein.');
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end));
  const matches = {
    'image/jpeg': bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
    'image/png': bytes[0] === 137 && ascii(1, 8) === 'PNG\r\n\x1a\n',
    'image/webp': ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP',
    'image/gif': ['GIF87a','GIF89a'].includes(ascii(0, 6)),
  };
  if (!matches[file.type]) throw new Error('Dateiinhalt passt nicht zum Bildformat.');
  const source = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve,reject)=>{
      const img = new Image();
      img.onload=()=>resolve(img);
      img.onerror=()=>reject(new Error('Das Bild konnte nicht geöffnet werden. Bitte ein anderes Bild auswählen.'));
      img.src=source;
    });
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 50000000) {
      throw new Error('Die Bildauflösung ist zu groß. Bitte ein kleineres Bild auswählen.');
    }
    const scale = Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const context=canvas.getContext('2d');
    if (!context) throw new Error('Dieser Browser kann das Bild nicht vorbereiten.');
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      if(blob && blob.type==='image/jpeg' && blob.size < 9*1024*1024) resolve(blob);
      else reject(new Error('Das Bild konnte nicht verkleinert werden. Bitte ein anderes Bild auswählen.'));
    },'image/jpeg',0.85));
  } finally { URL.revokeObjectURL(source); }
}

// "Für die Soße:" — a short line ending with a colon heads a section (same rules as nutrition.is_section and is_ingredient_section).
export const isSection = text => { const t = String(text || '').trim(); return t.endsWith(':') && !t.includes('\n') && t.length > 1 && t.length <= 60; };
export const isIngredientSection = i => i.quantity == null && String(i.name || '').trim().endsWith(':');

// Amounts in a step text follow the chosen portions: "500 g Hackfleisch" -> "250 g Hackfleisch".
// Only amounts with a kitchen unit change; times, temperatures and counts stay as written.
const STEP_AMOUNT = /(\d+(?:[.,]\d+)?)(\s*)(kg|g|ml|l|EL|TL|Esslöffel|Teelöffel|Becher|Dosen?|Prisen?)(?![\p{L}])/giu;
export function scaleStepText(step, factor) {
  const text = String(step || '');
  if (!Number.isFinite(factor) || Math.abs(factor - 1) < 0.001) return esc(text).replace(/\n/g, '<br>');
  let html = '', last = 0;
  for (const match of text.matchAll(STEP_AMOUNT)) {
    const value = Number(match[1].replace(',', '.')) * factor;
    const shown = pretty(Number(value.toFixed(value < 10 ? 2 : 0)));
    html += esc(text.slice(last, match.index)) + `<mark class="scaled" title="Im Rezept: ${esc(match[0])}">${shown}${esc(match[2])}${esc(match[3])}</mark>`;
    last = match.index + match[0].length;
  }
  return (html + esc(text.slice(last))).replace(/\n/g, '<br>');
}

// Lists with section headings; step numbers count only real steps.
export function ingredientListHTML(items, line, cls = 'ingredients') {
  if (!items.length) return `<ul class="${cls}"><li>Keine Zutaten eingetragen</li></ul>`;
  return `<ul class="${cls}">${items.map((i, idx) => isIngredientSection(i)
    ? `<li class="section" role="presentation"><h4>${esc(i.name.trim().slice(0, -1))}</h4></li>` : `<li>${line(i, idx)}</li>`).join('')}</ul>`;
}
export function stepListHTML(steps, render = s => esc(s).replace(/\n/g, '<br>')) {
  let html = '', open = false, number = 0;
  for (const step of steps) {
    if (isSection(step)) { if (open) html += '</ol>'; html += `<h4 class="step-section">${esc(step.trim().slice(0, -1))}</h4>`; open = false; continue; }
    if (!open) { html += `<ol start="${number + 1}">`; open = true; }
    number++; html += `<li>${render(step)}</li>`;
  }
  return html + (open ? '</ol>' : '');
}
