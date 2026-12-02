/* Today, week plan, slot actions and recipe detail. Mixed into the card class. */
import {esc, offsetDay, labelDate, pretty} from './util.mjs?v=0.19.2';

export const planMethods = {
  todayHTML() {
    const stamp = this.data.today, count = this.slotCount(stamp);
    return `<div class="meals">${Array.from({length:count},(_,slot)=>{
      const {meal, recipe} = this.recipeFor(stamp, slot);
      return `<button class="tile" id="${slot ? `today-${slot}` : 'today'}" data-today-slot="${slot}" aria-label="Gericht ${slot+1}: ${esc(recipe?.name || 'Heute noch nichts geplant')}. ${recipe ? 'Tippen für Rezept, gedrückt halten für Wochenplan.' : 'Tippen, um ein Gericht auszuwählen.'}">
      ${recipe?.image ? `<img class="hero" alt="" src="${esc(recipe.image)}">` : '<span class="emoji" aria-hidden="true">🍽️</span>'}
      <small>${esc(this.config.title || 'Heute auf dem Tisch')} · ${esc(labelDate(stamp))}${count>1?` · Gericht ${slot+1}`:''}</small>
      <strong>${esc(recipe?.name || 'Noch nichts geplant')}</strong>${meal ? `<small>${esc(meal.servings)} Portionen${meal.prepared_from?' · '+esc(this.prepLabel(meal.prepared_from)):''}</small>` : ''}<span class="cta">${meal ? 'Rezept öffnen ›' : 'Gericht auswählen ›'}</span></button>`;
    }).join('')}</div>`;
  },
  prepLabel(source) {
    const cooked=this.mealsFor(source.date)[source.slot]?.cooked;
    return (cooked?'Vorbereitet am ':'Geplante Reste · Kochtag ')+labelDate(source.date);
  },
  sparePortions(date,slot,meal) {
    let spare=Number(meal.cook_servings)-Number(meal.servings);
    for (const stamp of Object.keys(this.data.plan)) for (const item of this.mealsFor(stamp)) {
      if (item?.prepared_from?.date===date && item.prepared_from.slot===slot) spare-=Number(item.servings);
    }
    return Number(spare.toFixed(3));
  },
  openRecipePicker(date,slot,trigger,replace=false) {
    const revision=this.data.revision;
    const recent=new Map();
    for (const stamp of Object.keys(this.data.plan).sort()) for (const meal of this.mealsFor(stamp)) {
      if (meal?.cooked) recent.set(meal.recipe_id,stamp);
    }
    const dialog=document.createElement('dialog');
    dialog.setAttribute('aria-labelledby','picker-title');
    dialog.innerHTML=`<h2 id="picker-title">Rezept auswählen</h2><p>${esc(labelDate(date))} · Gericht ${slot+1}</p>
      <label>Rezepte oder Zutaten suchen<input type="search" autofocus></label>
      <label>Rezeptauswahl<select><option value="">Alle Rezepte</option><option value="favorites">Favoriten</option>
      <option value="recent">Zuletzt gekocht</option>${(()=>{const options=this.tagFilterOptions();
        const group=(label,items)=>items.length?`<optgroup label="${label}">${items.map(o=>`<option value="${esc(o.key)}">${esc(o.label)} (${o.count})</option>`).join('')}</optgroup>`:'';
        return group('Kategorie',options.filter(o=>o.category))+group('Tags',options.filter(o=>!o.category));})()}</select></label>
      <div class="picker-list" aria-live="polite"></div><button type="button" data-close>Abbrechen</button>`;
    const search=dialog.querySelector('input'), filter=dialog.querySelector('select'), list=dialog.querySelector('.picker-list');
    const recipes=Object.values(this.data.recipes);
    const update=()=>{
      const words=search.value.toLocaleLowerCase('de').trim().split(/\s+/);
      const tagged=filter.value.includes(':');
      const matches=recipes.filter(r=>(filter.value!=='favorites'||r.favorite) &&
        (filter.value!=='recent'||recent.has(r.id)) && (!tagged||this.recipeFilterKeys(r).has(filter.value)) &&
        words.every(word=>{const {category,tags,auto}=this.recipeTags(r);
          return [r.name,category,...tags,...auto,...r.ingredients.map(i=>i.name)].join(' ').toLocaleLowerCase('de').includes(word);}));
      matches.sort((a,b)=>(filter.value==='recent'?recent.get(b.id).localeCompare(recent.get(a.id)):0)||a.name.localeCompare(b.name,'de'));
      list.innerHTML=matches.length?matches.map(r=>`<button type="button" data-pick="${esc(r.id)}">${esc(r.name)}</button>`).join(''):
        '<p>Keine passenden Rezepte.</p>';
    };
    search.oninput=filter.onchange=update;
    list.onclick=event=>{
      const id=event.target.closest('[data-pick]')?.dataset.pick;
      if (!id) return;
      if (this.data.revision!==revision || (!replace && this.mealsFor(date)[slot])) {
        list.textContent='Der Platz wurde geändert. Öffne die Rezeptwahl erneut.';
        return;
      }
      this.openRecipeDialog(id,trigger,true,{date,slot});
    };
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>{dialog.remove();trigger.focus();});
    this.shadowRoot.append(dialog);
    update();
    dialog.showModal();
  },
  weekHTML() {
    const hasRecipes = Object.keys(this.data.recipes).length > 0;
    return `<div class="row"><h2>Wochenplan</h2><div class="actions"><button type="button" data-shift="-7" aria-label="Vorherige Woche">←</button><button type="button" data-act="this-week">Heute</button><button type="button" data-shift="7" aria-label="Nächste Woche">→</button></div></div>
      <p class="muted">${esc(labelDate(this.week))} – ${esc(labelDate(offsetDay(this.week,6)))}</p>
      ${!hasRecipes ? '<p>Lege zuerst unter „Rezepte“ dein erstes Gericht an.</p>' : ''}
      ${Array.from({length:7},(_,i)=>{const stamp=offsetDay(this.week,i),count=this.slotCount(stamp);
        return `<section class="day ${stamp===this.data.today?'today':''}" data-date="${stamp}"><div class="day-head"><strong>${esc(labelDate(stamp))}</strong>${stamp===this.data.today?'<span class="badge">Heute</span>':''}</div>
        ${Array.from({length:count},(_,slot)=>this.slotHTML(stamp,slot,count)).join('')}</section>`;}).join('')}
      <p class="hint">Tippe auf ein Gericht, um es zu ändern, oder auf einen freien Platz, um ein Rezept zu wählen. Änderungen gelten sofort und stellen die Einkaufsliste auf diese Woche um.</p>
      <div class="actions"><button type="button" data-act="shopping-week">Einkaufsliste für diese Woche anzeigen</button></div>
      <p class="hint">Gerichte pro Tag: ${this.data.meals_per_day || 1}. Änderbar unter Einstellungen → Geräte & Dienste → Essensplan → Konfigurieren (1–6). Bereits belegte zusätzliche Plätze bleiben erhalten.</p>`;
  },
  slotHTML(stamp, slot, count) {
    const {meal, recipe} = this.recipeFor(stamp, slot);
    const label = `Gericht ${slot+1} am ${labelDate(stamp)}`;
    const title = count > 1 ? `<small>Gericht ${slot+1}</small>` : '';
    if (!meal || !recipe) {
      const can = Object.keys(this.data.recipes).length > 0;
      return `<div class="slot empty"><button type="button" class="slot-main" data-slot-open="${stamp}" data-slot="${slot}" aria-label="${esc(label)}: noch offen${can?'. Rezept auswählen':''}"${can?'':' disabled'}>${title}<strong>Noch offen</strong><small>${can?'Tippen, um ein Rezept zu wählen':'Noch keine Rezepte vorhanden'}</small></button></div>`;
    }
    const spare = meal.cook_servings ? this.sparePortions(stamp, slot, meal) : 0;
    const notes = [`${pretty(Number(meal.servings))} Portionen`];
    if (meal.prepared_from) notes.push(this.prepLabel(meal.prepared_from));
    else if (meal.cook_servings) notes.push(`${pretty(Number(meal.cook_servings))} Portionen ${meal.cooked?'gekocht':'zum Kochen geplant'}`);
    if (spare > 0) notes.push(`${pretty(spare)} Portionen noch nicht verplant`);
    const check = meal.cooked ? 'Gekocht · Rückgängig' : 'Als gekocht markieren';
    return `<div class="slot filled${meal.cooked?' cooked':''}"><button type="button" class="slot-main" data-slot-open="${stamp}" data-slot="${slot}" aria-label="${esc(label)}: ${esc(recipe.name)}. Tippen zum Ändern">${title}<strong>${esc(recipe.name)}</strong><small>${esc(notes.join(' · '))}</small></button>${
      !meal.prepared_from && stamp <= this.data.today ? `<button type="button" class="slot-check" data-cooked="${stamp}" data-slot="${slot}" aria-pressed="${Boolean(meal.cooked)}" aria-label="${check}" title="${check}">✓</button>` : ''}</div>`;
  },
  openSlotDialog(date, slot, trigger) {
    const {meal, recipe} = this.recipeFor(date, slot);
    if (!meal || !recipe || this._saving) return;
    const root = this.shadowRoot, revision = this.data.revision;
    const spare = meal.cook_servings ? this.sparePortions(date, slot, meal) : 0;
    const canCook = !meal.prepared_from && date <= this.data.today;
    root.querySelector('dialog')?.remove();
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-labelledby', 'slot-title');
    dialog.innerHTML = `<h2 id="slot-title">${esc(recipe.name)}</h2>
      <p class="muted">${esc(labelDate(date))}${this.slotCount(date)>1?` · Gericht ${slot+1}`:''} · ${esc(pretty(Number(meal.servings)))} Portionen</p>
      <div class="picker-list">
        <button type="button" data-slot-action="view">Rezept ansehen</button>
        <button type="button" data-slot-action="edit">Portionen und Mealprep ändern</button>
        <button type="button" data-slot-action="replace">Anderes Rezept wählen</button>
        ${spare>0?'<button type="button" data-slot-action="leftover">Reste einplanen</button>':''}
        ${canCook?`<button type="button" data-slot-action="cooked">${meal.cooked?'Gekocht · Rückgängig':'Als gekocht markieren'}</button>`:''}
        <button type="button" class="danger" data-slot-action="remove">Aus dem Plan entfernen</button>
      </div><p role="alert" id="slot-error"></p><button type="button" data-close>Schließen</button>`;
    const error = dialog.querySelector('#slot-error');
    // Hand over to the next dialog without the close handler stealing its focus.
    const handOver = next => { dialog.remove(); next(); };
    const apply = async (operation, payload) => {
      if (!(await this.change(operation, payload, revision)) && dialog.isConnected) error.textContent = this._error;
    };
    let armed = false;
    dialog.querySelectorAll('[data-slot-action]').forEach(button => button.onclick = () => {
      switch (button.dataset.slotAction) {
        case 'view': handOver(() => {this._recipeId = null; this.navigate('detail', date, slot);}); break;
        case 'edit': handOver(() => this.openRecipeDialog(meal.recipe_id, trigger, true, {date, slot})); break;
        case 'leftover': handOver(() => this.openRecipeDialog(meal.recipe_id, trigger, true, {date, slot}, true)); break;
        case 'replace': handOver(() => this.openRecipePicker(date, slot, trigger, true)); break;
        case 'cooked': apply('mark_cooked', {date, slot, cooked: !meal.cooked}); break;
        case 'remove':
          if (!armed) {armed = true; button.textContent = 'Wirklich entfernen?'; break;}
          apply('set_meal', {date, slot, recipe_id: null, servings: meal.servings});
          break;
      }
    });
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => {dialog.remove(); if (trigger?.isConnected) trigger.focus();});
    root.append(dialog);
    dialog.showModal();
  },
  detailContext() {
    const params = new URLSearchParams(location.search);
    const stamp = this._selectedDate || params.get('meal_date') || this.data.today;
    const slot = this._selectedSlot ?? Number(params.get('meal_slot') || 0);
    const {meal,recipe} = this.recipeFor(stamp, slot);
    const direct = this._recipeId ? this.data.recipes[this._recipeId] : null;
    const r = direct || recipe;
    if (!r) return {stamp, slot, meal, direct, r};
    const servings = direct ? Number(r.servings) : Number(meal.servings);
    const base = direct ? servings : Number(meal?.cook_servings || servings);
    // A portion change only affects this view; the plan stays untouched.
    const key = `${direct ? r.id : `${stamp}/${slot}/${r.id}`}@${base}`;
    if (this._portionKey !== key) { this._portionKey = key; this._portions = base; }
    return {stamp, slot, meal, direct, r, servings, base, portions:this._portions, factor:this._portions/Number(r.servings)};
  },
  amountHTML(i, factor) {
    return i.quantity == null ? esc(i.name) : `<b>${pretty(Number((Number(i.quantity)*factor).toFixed(3)))} ${esc(i.unit)}</b> ${esc(i.name)}`;
  },
  portionHTML(portions, base) {
    return `<div class="portions" role="group" aria-label="Portionen anpassen"><button type="button" data-portion="-1" aria-label="Eine Portion weniger"${portions<=1?' disabled':''}>−</button>
      <output aria-live="polite"><b>${pretty(portions)}</b> Portionen</output><button type="button" data-portion="1" aria-label="Eine Portion mehr"${portions>=100?' disabled':''}>+</button>
      ${portions!==base?`<button type="button" class="link" data-portion="reset">Zurück auf ${pretty(base)}</button>`:''}</div>`;
  },
  detailHTML() {
    const back = '<div class="actions back-row"><button type="button" data-back>← Zurück</button></div>';
    const {stamp, slot, meal, direct, r, servings, base, portions, factor} = this.detailContext();
    if (!r) return `${back}<h2>Noch kein Gericht geplant</h2><p>Wähle im Wochenplan ein Rezept aus.</p>`;
    return `${back}${r.image?`<img class="hero" src="${esc(r.image)}" alt="${esc(r.name)}">`:''}<h2>${esc(r.name)}</h2><p class="muted">${pretty(servings)} Portionen geplant${direct?'':` · ${esc(labelDate(stamp))}${this.slotCount(stamp)>1?` · Gericht ${slot+1}`:''}`}</p>
      ${meal?.prepared_from&&!direct?`<p>${esc(this.prepLabel(meal.prepared_from))}.</p>`:meal?.cook_servings&&!direct?`<p>Kochmenge: insgesamt ${esc(meal.cook_servings)} Portionen.</p>`:''}
      <div class="cook-bar">${this.portionHTML(portions, base)}<button type="button" class="primary" data-cook${r.steps.length||r.ingredients.length?'':' disabled'}>👩‍🍳 Kochmodus</button></div>
      <h3>Zutaten</h3><ul class="ingredients">${(r.ingredients.length ? r.ingredients.map(i=>`<li>${this.amountHTML(i, factor)}</li>`).join('') : '<li>Keine Zutaten eingetragen</li>')}</ul>
      <h3>Zubereitung</h3>${r.steps.length ? '' : '<p>Keine Zubereitung eingetragen.</p>'}<ol>${r.steps.map(s=>`<li>${esc(s).replace(/\n/g,'<br>')}</li>`).join('')}</ol><p class="hint">Die Mengen passen sich den gewählten Portionen an. Das ändert nicht den Plan. Zeit- oder Mengenangaben im Zubereitungstext werden nicht automatisch umgeschrieben.</p>`;
  },
  stepIngredients(step, ingredients) {
    const norm = v => v.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('de');
    const text = norm(step);
    return ingredients.filter(i => {
      const words = norm(i.name).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 4);
      return words.some(w => text.includes(w.length > 5 ? w.slice(0, -1) : w));
    });
  },
  autoCook(mode) {
    // `cook=1` in the detail route opens the cooking mode directly, e.g. from a dashboard button.
    if (mode !== 'detail') return;
    const params = new URLSearchParams(location.search);
    if (params.get('cook') !== '1') return;
    const button = this.shadowRoot.querySelector('[data-cook]:not([disabled])');
    if (!button) return;
    params.delete('cook');
    const query = params.toString();
    history.replaceState(history.state, '', location.pathname+(query?`?${query}`:'')+(location.hash||''));
    this.openCookMode(button);
  },
  openCookMode(trigger) {
    const {meal, direct, r, base, stamp, slot} = this.detailContext();
    if (!r) return;
    this.shadowRoot.querySelector('dialog.cook')?.remove();
    const pages = r.steps.length + 1;
    let page = 0, lock = null;
    const checked = new Set();
    const dialog = document.createElement('dialog');
    dialog.className = 'cook';
    dialog.setAttribute('aria-label', `Kochmodus: ${r.name}`);
    const wake = async () => {
      try { if (navigator.wakeLock && document.visibilityState === 'visible' && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener?.('release', () => { lock = null; }); } } catch { lock = null; }
    };
    const onVisible = () => { if (dialog.open) wake(); };
    const draw = () => {
      const factor = this._portions / Number(r.servings);
      const line = (i, idx) => {
        if (i.quantity == null) return `<span>${esc(i.name)}</span>`;
        const own = overrides.has(idx);
        return `<span><button type="button" class="amt${own?' own':''}" data-amt="${idx}" aria-label="Menge von ${esc(i.name)} ändern: ${pretty(qty(i, idx, factor))} ${esc(i.unit)}">${pretty(qty(i, idx, factor))} ${esc(i.unit)}</button> ${esc(i.name)}${own?' <small class="adj">angepasst</small>':''}</span>`;
      };
      const list = (items, tick) => `<ul class="cook-list">${items.map(i => {
        const idx = r.ingredients.indexOf(i);
        return tick ? `<li><label><input type="checkbox" data-tick="${idx}"${checked.has(idx)?' checked':''}>${line(i, idx)}</label></li>` : `<li>${line(i, idx)}</li>`;
      }).join('')}</ul>`;
      let body;
      if (page === 0) {
        body = `<p class="cook-kicker">Vorbereitung</p><h2>Zutaten bereitlegen</h2>${r.ingredients.length ? list(r.ingredients, true) : '<p>Keine Zutaten eingetragen.</p>'}`;
      } else {
        const step = r.steps[page - 1];
        const used = this.stepIngredients(step, r.ingredients);
        body = `<p class="cook-kicker">Schritt ${page} von ${pages - 1}</p><p class="cook-step">${esc(step).replace(/\n/g,'<br>')}</p>${used.length ? `<h3>Dafür brauchst du</h3>${list(used, false)}` : ''}
          <details class="cook-all"><summary>Alle Zutaten</summary>${list(r.ingredients, false)}</details>`;
      }
      const last = page === pages - 1;
      const done = !direct && meal && !meal.cooked;
      dialog.innerHTML = `<header class="cook-head"><div><small>Kochmodus</small><strong>${esc(r.name)}</strong></div>${this.portionHTML(this._portions, base)}<button type="button" class="cook-close" data-cook-close aria-label="Kochmodus beenden">✕</button></header>
        <div class="cook-progress" aria-hidden="true">${Array.from({length:pages},(_,i)=>`<span class="${i<page?'done':i===page?'now':''}"></span>`).join('')}</div>
        <section class="cook-body" aria-live="polite">${body}</section>
        <footer class="cook-nav"><button type="button" data-cook-step="-1"${page?'':' disabled'}>← Zurück</button>
        ${last ? `<button type="button" class="primary" data-cook-finish>${done?'Fertig · als gekocht markieren':'Fertig'}</button>` : `<button type="button" class="primary" data-cook-step="1">${page?'Nächster Schritt':'Los geht’s'} →</button>`}</footer>`;
      dialog.querySelectorAll('[data-portion]').forEach(b => b.onclick = () => { this.setPortions(b.dataset.portion, base); draw(); });
      dialog.querySelectorAll('[data-tick]').forEach(b => b.onchange = () => { const n = Number(b.dataset.tick); b.checked ? checked.add(n) : checked.delete(n); });
      dialog.querySelectorAll('[data-amt]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); editAmount(Number(b.dataset.amt), b); });
      dialog.querySelectorAll('[data-cook-step]').forEach(b => b.onclick = () => go(Number(b.dataset.cookStep)));
      dialog.querySelector('[data-cook-close]').onclick = () => dialog.close();
      const finish = dialog.querySelector('[data-cook-finish]');
      if (finish) finish.onclick = () => { dialog.close(); if (done) this.change('mark_cooked', {date:stamp, slot, cooked:true}); };
      dialog.querySelector('.cook-body').scrollTop = 0;
    };
    const overrides = new Map();
    const qty = (i, idx, factor) => overrides.has(idx) ? overrides.get(idx) : Number((Number(i.quantity) * factor).toFixed(3));
    const editAmount = (idx, trigger) => {
      const i = r.ingredients[idx];
      const factor = this._portions / Number(r.servings);
      const now = qty(i, idx, factor);
      const box = document.createElement('dialog');
      box.className = 'amount-edit';
      box.innerHTML = `<form method="dialog"><h3>Wie viel ${esc(i.name)} hast du?</h3>
        <label for="amount-input">Vorhandene Menge${i.unit?` in ${esc(i.unit)}`:''}</label>
        <input id="amount-input" inputmode="decimal" autocomplete="off" value="${esc(pretty(now))}">
        <p class="hint">Laut Rezept gerade ${esc(pretty(now))} ${esc(i.unit)}. Gilt nur für diesen Kochmodus.</p>
        <div class="amount-error" role="alert"></div>
        <div class="amount-actions"><button type="button" class="primary" data-scale>Rest anpassen</button><button type="button" data-only>Nur diese Zutat</button></div>
        <div class="amount-actions">${overrides.has(idx)?'<button type="button" data-undo>Zurücksetzen</button>':''}<button type="button" data-cancel>Abbrechen</button></div></form>`;
      const input = box.querySelector('input');
      const read = () => {
        const v = Number(String(input.value).trim().replace(/\s/g, '').replace(',', '.'));
        if (!Number.isFinite(v) || v <= 0 || v > 1000000) { box.querySelector('.amount-error').textContent = 'Bitte eine Menge größer als 0 eingeben.'; input.focus(); return null; }
        return Number(v.toFixed(3));
      };
      const done = () => { box.close(); draw(); dialog.querySelector(`[data-amt="${idx}"]`)?.focus(); };
      box.querySelector('[data-scale]').onclick = () => {
        const v = read(); if (v == null) return;
        // Scale everything by the share that is available; other own amounts stay as entered.
        overrides.delete(idx);
        const base = Number(i.quantity) * factor;
        this._portions = Math.min(100, Math.max(0.1, Number((this._portions * v / base).toFixed(3))));
        done();
      };
      box.querySelector('[data-only]').onclick = () => { const v = read(); if (v == null) return; overrides.set(idx, v); done(); };
      box.querySelector('[data-undo]')?.addEventListener('click', () => { overrides.delete(idx); done(); });
      box.querySelector('[data-cancel]').onclick = () => box.close();
      box.querySelector('form').onsubmit = e => { e.preventDefault(); box.querySelector('[data-scale]').click(); };
      box.addEventListener('close', () => { box.remove(); if (trigger.isConnected) trigger.focus(); });
      dialog.append(box);
      box.showModal();
      input.select();
    };
    const go = d => { const next = Math.min(pages - 1, Math.max(0, page + d)); if (next !== page) { page = next; draw(); } };
    let sx = null, sy = 0;
    dialog.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { sx = e.clientX; sy = e.clientY; } });
    dialog.addEventListener('pointerup', e => {
      if (sx == null) return;
      const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5 && !e.target.closest('input,button,summary,dialog.amount-edit')) go(dx < 0 ? 1 : -1);
    });
    dialog.addEventListener('keydown', e => { if (e.target.closest('dialog.amount-edit')) return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); });
    dialog.addEventListener('close', () => {
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release?.().catch(() => {}); lock = null;
      dialog.remove();
      // Show the detail view with the portions chosen while cooking.
      if (!this.shadowRoot.querySelector('dialog')) this.render();
      this.shadowRoot.querySelector('[data-cook]')?.focus();
    });
    draw();
    this.shadowRoot.append(dialog);
    dialog.showModal();
    document.addEventListener('visibilitychange', onVisible);
    wake();
  },
  setPortions(action, base) {
    const now = Number(this._portions);
    if (action === 'reset') this._portions = base;
    else {
      const step = Number(action);
      // Fractional plan amounts snap to whole portions on the first step.
      const next = Number.isInteger(now) ? now + step : (step > 0 ? Math.ceil(now) : Math.floor(now));
      this._portions = Math.min(100, Math.max(1, next));
    }
  }
};
