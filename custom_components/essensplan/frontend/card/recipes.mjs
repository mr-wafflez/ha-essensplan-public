/* Recipe cards, the recipe dialog and planning a recipe. The editor lives in editor.mjs. Mixed into the card class. */
import {asset, esc, offsetDay, monday, labelDate, pretty, ingredientListHTML, stepListHTML} from './util.mjs';

export const recipesMethods = {
  recipeImage(r) {
    const fallback = asset('recipe-placeholder.svg');
    return `<img data-recipe-image src="${esc(r.image || fallback)}" alt="" loading="lazy" decoding="async">`;
  },
  recipeTags(r) {
    // Category, free tags and the tags Home Assistant computes (vegetarisch, schnell).
    const own=new Set((r.tags||[]).map(tag=>tag.toLocaleLowerCase('de')));
    return {category:r.category||'', tags:r.tags||[],
      auto:(this.data.auto_tags?.[r.id]||[]).filter(tag=>!own.has(tag.toLocaleLowerCase('de')))};
  },
  tagChipsHTML(r) {
    const {category,tags,auto}=this.recipeTags(r);
    const icons={vegetarisch:'🌱 ',schnell:'⏱ '};
    const chips=[...(category?[`<span class="tag category">${esc(category)}</span>`]:[]),
      ...tags.map(tag=>`<span class="tag">${esc(tag)}</span>`),
      ...auto.map(tag=>`<span class="tag auto" title="automatisch">${icons[tag]||''}${esc(tag)}</span>`)];
    return chips.length?`<div class="tags">${chips.join('')}</div>`:'';
  },
  // Filter keys: c:<category> or t:<tag in lower case>; free and automatic tags of the same name match alike.
  recipeFilterKeys(r) {
    const {category,tags,auto}=this.recipeTags(r);
    return new Set([...(category?[`c:${category}`]:[]),...[...tags,...auto].map(tag=>`t:${tag.toLocaleLowerCase('de')}`)]);
  },
  // Shows the recipe cards that match the search words, the favorites switch and all active tag filters.
  filterRecipeCards() {
    const root=this.shadowRoot, search=root.querySelector('#recipe-search');
    if (!search) return;
    const normalized=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('de');
    const words=normalized(search.value).trim().split(/\s+/).filter(Boolean);
    let found=0;
    root.querySelectorAll('[data-recipe-card]').forEach(card=>{
      const r=this.data.recipes[card.dataset.recipeCard];
      const {category,tags,auto}=this.recipeTags(r);
      const haystack=normalized([r.name,category,...tags,...auto,...r.ingredients.map(i=>i.name)].join(' '));
      const keys=this.recipeFilterKeys(r);
      card.hidden=(this._favoritesOnly&&!r.favorite)||!(this._tagFilter||[]).every(key=>keys.has(key))||
        !words.every(word=>haystack.includes(word));
      if (!card.hidden) found++;
    });
    root.querySelector('#recipe-match-count').textContent=found?`${found} Rezepte`:'Keine passenden Rezepte';
  },
  tagFilterOptions() {
    const counts=new Map(), labels=new Map();
    for (const r of Object.values(this.data.recipes)) {
      const {category,tags,auto}=this.recipeTags(r);
      for (const [key,label] of [...(category?[[`c:${category}`,category]]:[]),...[...tags,...auto].map(tag=>[`t:${tag.toLocaleLowerCase('de')}`,tag])]) {
        counts.set(key,(counts.get(key)||0)+1); if (!labels.has(key)) labels.set(key,label);
      }
    }
    const order=this.data.categories||[];
    return [...counts.keys()].map(key=>({key,label:labels.get(key),count:counts.get(key),category:key.startsWith('c:')}))
      .sort((a,b)=>(b.category-a.category)||(a.category?order.indexOf(a.label)-order.indexOf(b.label):(b.count-a.count)||a.label.localeCompare(b.label,'de')));
  },
  recipeMeta(r) {
    return `${r.minutes ? `${esc(r.minutes)} Min. · ` : 'Dauer nicht angegeben · '}${esc(r.servings)} Portionen`;
  },
  parseTags(value) {
    const seen=new Set();
    return value.split(',').map(tag=>tag.trim().replace(/\s+/g,' ')).filter(tag=>{
      const key=tag.toLocaleLowerCase('de'); if(!tag||seen.has(key)) return false; seen.add(key); return true;});
  },
  bindTagSuggestions(input, box) {
    // Tags already used elsewhere, one tap adds them; keeps the spelling consistent.
    const known=[...new Set(Object.values(this.data.recipes).flatMap(r=>r.tags||[]))].sort((a,b)=>a.localeCompare(b,'de'));
    const draw=()=>{
      const current=new Set(this.parseTags(input.value).map(tag=>tag.toLocaleLowerCase('de')));
      const free=known.filter(tag=>!current.has(tag.toLocaleLowerCase('de')));
      box.innerHTML=free.length?`<span class="hint">Vorhandene Tags:</span> ${free.map(tag=>`<button type="button" class="tag-add" data-add-tag="${esc(tag)}">+ ${esc(tag)}</button>`).join('')}`:'';
    };
    box.onclick=event=>{
      const tag=event.target.closest('[data-add-tag]')?.dataset.addTag; if(!tag) return;
      input.value=[...this.parseTags(input.value),tag].join(', '); draw(); input.focus();
    };
    input.addEventListener('input',draw); draw();
  },
  recipesHTML() {
    const calendar = '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-9 2v7m-3.5-3.5h7"/>';
    const book = '<path d="M12 6v15M3 5c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2z"/>';
    const bubble = (action, id, label, icon) => `<button class="bubble" data-${action}="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg></button>`;
    return `<div class="row"><h2>Unsere Rezepte</h2><div class="actions">${this.data.modules?.nutrition?'<button data-ingredients>Zutatenkatalog</button>':''}<button class="primary" data-act="new">+ Rezept</button></div></div>
      <div class="row"><label style="flex:1">Rezepte oder Zutaten suchen<input type="search" id="recipe-search" placeholder="z. B. Paprika" value="${esc(this._recipeSearch || '')}"></label>
      <button type="button" id="favorites-only" data-favorites-only aria-pressed="${Boolean(this._favoritesOnly)}">${this._favoritesOnly?'★ Nur Favoriten':'☆ Nur Favoriten'}</button></div>
      ${(()=>{const options=this.tagFilterOptions(), active=new Set(this._tagFilter||[]);
        return options.length?`<div class="tag-filter" role="group" aria-label="Nach Kategorie oder Tag filtern">${options.map(o=>
          `<button type="button" class="${o.category?'category':''}" data-tag-filter="${esc(o.key)}" aria-pressed="${active.has(o.key)}">${esc(o.label)} <small>${o.count}</small></button>`).join('')}</div>`:'';})()}
      <p id="recipe-match-count" class="muted" aria-live="polite"></p>
      <div class="recipe-grid">${Object.values(this.data.recipes).map(r=>`<article class="recipe-card" data-recipe-card="${esc(r.id)}">
      <div class="recipe-media">${this.recipeImage(r)}<button type="button" class="fav" data-favorite="${esc(r.id)}" aria-pressed="${Boolean(r.favorite)}" aria-label="${esc(r.name)} als Favorit${r.favorite?' entfernen':' markieren'}" title="Favorit">${r.favorite?'★':'☆'}</button><div class="bubbles">${bubble('schedule',r.id,`${r.name} einplanen`,calendar)}${bubble('recipe',r.id,`Rezeptdetails: ${r.name}`,book)}</div></div>
      <div class="recipe-info"><h3><button type="button" class="recipe-name" data-recipe-open="${esc(r.id)}">${esc(r.name)}</button></h3><small>${this.recipeMeta(r)}</small>${this.tagChipsHTML(r)}</div></article>`).join('')}</div>
      ${Object.keys(this.data.recipes).length?'':'<p>Hier entsteht eure persönliche Rezeptsammlung. Bilder sind optional.</p>'}`;
  },
  // Cooking mode straight from the recipe list, with the recipe's own portions and no planned meal.
  cookRecipe(id, trigger) {
    return this.startCooking(trigger, {recipe_id: id, portions: Number(this.data.recipes[id].servings)});
  },
  // The recipe on its own: picture, ingredients, steps, and what to do with it.
  openRecipeDialog(id, trigger) {
    const r = this.data.recipes[id];
    if (!r || this._saving) return;
    const dialog = this.makeDialog({labelledBy: 'recipe-dialog-title', trigger, html: this.recipeDetailsHTML(r)});
    this.bindRecipeImages(dialog);
    dialog.querySelector('[data-plan]').onclick=()=>dialog.handOver(()=>this.openQuickSchedule(id,trigger));
    dialog.querySelector('[data-edit-recipe]').onclick=()=>dialog.handOver(()=>this.editor(id));
    const cook=dialog.querySelector('[data-cook-recipe]');
    if (cook) cook.onclick=()=>dialog.handOver(()=>this.cookRecipe(id,trigger));
    const amounts=dialog.querySelector('[data-amounts-detail]');
    if (amounts) amounts.onclick=()=>this.openAmounts(id,trigger);
    dialog.showModal();
  },
  recipeDetailsHTML(r) {
    return `<div class="recipe-media detail-cover">${this.recipeImage(r)}</div><h2 id="recipe-dialog-title">${esc(r.name)}</h2><p class="muted">${this.recipeMeta(r)}</p>${this.tagChipsHTML(r)}${this.nutritionHTML(r,true)}
      ${r.note?`<p class="cook-note">📝 <b>Notiz:</b> ${esc(r.note)}</p>`:''}
      <h3>Zutaten</h3>${ingredientListHTML(r.ingredients, i=>i.quantity == null ? esc(i.name) : `${pretty(Number(i.quantity))} ${esc(i.unit)} ${esc(i.name)}`, '')}
      <h3>Zubereitung</h3>${r.steps.length ? '' : '<p>Keine Zubereitung eingetragen.</p>'}${stepListHTML(r.steps)}
      <div class="actions"><button class="primary" data-plan>Einplanen</button>${r.steps.length||r.ingredients.length?'<button data-cook-recipe>👩‍🍳 Kochmodus</button>':''}<button data-edit-recipe>Bearbeiten</button>${this.data.modules?.nutrition && r.ingredients.length?'<button data-amounts-detail>Mengen &amp; Nährwerte</button>':''}<button data-close>Schließen</button></div>`;
  },
  // The full planning form: date, place, portions and meal prep. editMeal {date, slot} changes a
  // planned meal; openLeftover opens the leftover part at once; cookServings prefills the cooked amount.
  openScheduleDialog(id, trigger, {editMeal, openLeftover=false, cookServings}={}) {
    const r = this.data.recipes[id];
    if (!r || this._saving) return;
    const existing=editMeal ? this.mealsFor(editMeal.date)[editMeal.slot] : null;
    const current=existing && existing.recipe_id===id ? existing : null;
    const dialog = this.makeDialog({labelledBy: 'recipe-dialog-title', trigger, html: this.scheduleFormHTML(r, current, editMeal, cookServings)});
    this.bindScheduleForm(dialog, id, r, current, editMeal);
    dialog.showModal();
    if (openLeftover) dialog.querySelector('#plan-add-leftover:not([hidden])')?.click();
  },
  scheduleFormHTML(r, current, editMeal, cookServings) {
    return `<h2 id="recipe-dialog-title">${esc(r.name)} ${current?'ändern':'einplanen'}</h2><form>
      <label for="plan-date">Datum</label><input required type="date" id="plan-date" value="${esc(editMeal?.date || this.data.today)}" ${editMeal?'readonly':''}>
      <label for="plan-slot">Platz im Tagesplan</label><select id="plan-slot" ${editMeal?'disabled':''}></select>
      <label for="plan-servings">Portionen an diesem Platz</label><input required type="number" min="0.1" max="100" step="0.1" id="plan-servings" value="${esc(current?.servings || r.servings)}">
      <label for="plan-source">Mealprep</label><select id="plan-source"></select>
      <div id="plan-cook-row"><label for="plan-cook">Insgesamt kochen (optional)</label><input type="number" min="0.1" max="100" step="0.1" id="plan-cook" value="${esc(current?.cook_servings ?? cookServings ?? '')}" placeholder="Wie geplant">
      <p id="plan-spare" class="hint" aria-live="polite"></p>
      <button type="button" id="plan-add-leftover" hidden>Reste einplanen</button>
      <fieldset id="plan-leftover" hidden><legend>Reste einplanen</legend>
        <label for="leftover-date">Wann esst ihr die Reste?</label><input type="date" id="leftover-date">
        <label for="leftover-slot">Freier Platz im Tagesplan</label><select id="leftover-slot"></select>
        <label for="leftover-servings">Portionen für diesen Termin</label><input type="number" min="0.001" max="100" step="any" id="leftover-servings">
        <button type="button" id="plan-remove-leftover">Termin weglassen</button>
      </fieldset></div>
      <label id="replace-meal" hidden><input type="checkbox"> Belegten Platz ersetzen</label>
      <p role="alert" id="dialog-error"></p><div class="actions"><button type="submit" class="primary">${current?'Speichern':'Einplanen'}</button><button type="button" data-close>Abbrechen</button></div></form>`;
  },
  bindScheduleForm(dialog, id, r, current, editMeal) {
    const revision = this.data.revision;
    const form=dialog.querySelector('form'), date=dialog.querySelector('#plan-date'), slot=dialog.querySelector('#plan-slot');
    const source=dialog.querySelector('#plan-source'), cook=dialog.querySelector('#plan-cook');
    const eat=dialog.querySelector('#plan-servings'), leftover=dialog.querySelector('#plan-leftover');
    const leftoverDate=dialog.querySelector('#leftover-date'), leftoverSlot=dialog.querySelector('#leftover-slot');
    const leftoverServings=dialog.querySelector('#leftover-servings'), addLeftover=dialog.querySelector('#plan-add-leftover');
    const spareText=dialog.querySelector('#plan-spare');
    const replace=dialog.querySelector('#replace-meal'), check=replace.querySelector('input'), error=dialog.querySelector('#dialog-error');
    const planned=Object.keys(this.data.plan).flatMap(d=>this.mealsFor(d).map((m,s)=>({m,d,s})));
    const reserved=(stamp,index)=>planned.filter(({m,d,s})=>!(d===date.value&&s===Number(slot.value)) &&
      m?.prepared_from?.date===stamp && m.prepared_from.slot===index).reduce((sum,{m})=>sum+Number(m.servings),0);
    const updateLeftoverSlots=()=>{
      const selected=leftoverSlot.value;
      const options=Array.from({length:this.data.meals_per_day || 1},(_,i)=>i).filter(i=>
        (leftoverDate.value>date.value || leftoverDate.value===date.value && i>Number(slot.value)) &&
        !this.mealsFor(leftoverDate.value)[i]);
      leftoverSlot.innerHTML=options.length?options.map(i=>`<option value="${i}">${esc(this.slotName(i))}</option>`).join(''):
        '<option value="">Kein freier späterer Platz</option>';
      if (options.some(i=>String(i)===selected)) leftoverSlot.value=selected;
    };
    let addTerm=false, spare=0;
    const updateCook=()=>{
      cook.disabled=Boolean(source.value);
      dialog.querySelector('#plan-cook-row').hidden=cook.disabled;
      if (cook.disabled) addTerm=false;
      spare=Number((Number(cook.value || eat.value)-Number(eat.value)-reserved(date.value,Number(slot.value))).toFixed(3));
      spareText.textContent=spare>0?`${pretty(spare)} Portionen übrig.`:'Koche mehr Portionen, wenn du Reste einplanen möchtest.';
      addLeftover.hidden=cook.disabled || addTerm || spare<=0 || !date.value;
      leftover.hidden=!addTerm;
      for (const control of [leftoverDate,leftoverSlot,leftoverServings]) {
        control.disabled=!addTerm;
        control.required=addTerm;
      }
      leftoverDate.min=date.value;
      leftoverServings.max=String(Math.max(0,spare));
      if(addTerm) updateLeftoverSlots();
    };
    addLeftover.onclick=()=>{
      addTerm=true;
      leftoverDate.value=offsetDay(date.value,1);
      leftoverServings.value=String(spare);
      updateCook();
      leftoverDate.focus();
    };
    dialog.querySelector('#plan-remove-leftover').onclick=()=>{addTerm=false;updateCook();addLeftover.focus();};
    leftoverDate.onchange=updateLeftoverSlots;
    eat.oninput=cook.oninput=updateCook;
    const updateOccupied=()=>{
      replace.hidden=Boolean(editMeal)||!this.mealsFor(date.value)[Number(slot.value)];
      check.required=!replace.hidden;check.checked=false;
      const selected=source.value || (current?.prepared_from ? `${current.prepared_from.date}/${current.prepared_from.slot}` : '');
      const available=[];
      for (const stamp of Object.keys(this.data.plan).sort()) this.mealsFor(stamp).forEach((batch,index)=>{
        if (!batch || batch.recipe_id!==id || !batch.cook_servings || (stamp>date.value || stamp===date.value && index>=Number(slot.value))) return;
        const used=reserved(stamp,index);
        const left=Number(batch.cook_servings)-Number(batch.servings)-used;
        if(left>0.0001) available.push([`${stamp}/${index}`,` ${batch.cooked?'Vorbereitet':'Geplant'}: ${labelDate(stamp)}, ${esc(this.slotName(index))} (${pretty(left)} frei)`]);
      });
      source.innerHTML='<option value="">Frisch kochen</option>'+available.map(([value,label])=>`<option value="${esc(value)}">${esc(label)}</option>`).join('');
      if (available.some(([value])=>value===selected)) source.value=selected;
      updateCook();
    };
    const updateSlots=()=>{
      const meals=this.mealsFor(date.value);
      slot.innerHTML=Array.from({length:this.slotCount(date.value)},(_,i)=>`<option value="${i}">${esc(this.slotName(i))}${meals[i]?' · belegt':''}</option>`).join('');
      const free=Array.from(slot.options).find(option=>!meals[Number(option.value)]);
      if(editMeal) slot.value=String(editMeal.slot);
      else if(free) slot.value=free.value;
      updateOccupied();
    };
    date.onchange=updateSlots;slot.onchange=updateOccupied;source.onchange=updateCook;updateSlots();
    form.onsubmit=async event=>{
      event.preventDefault();
      if (this._saving || !form.reportValidity()) return;
      if (this.data.revision !== revision) {
        error.textContent='Der Plan wurde geändert. Öffne den Dialog erneut, um freie Plätze zu prüfen.';return;
      }
      const payload={date:date.value,slot:Number(slot.value),servings:dialog.querySelector('#plan-servings').value,recipe_id:id};
      if (!editMeal && this.mealsFor(payload.date)[payload.slot] && !check.checked) {
        updateOccupied();return;
      }
      const [sourceDate,sourceSlot]=source.value.split('/');
      payload.prepared_from=sourceDate ? {date:sourceDate,slot:Number(sourceSlot)} : null;
      payload.cook_servings=sourceDate ? null : cook.value || null;
      if (addTerm) payload.leftover={date:leftoverDate.value,slot:Number(leftoverSlot.value),servings:leftoverServings.value};
      const submit=form.querySelector('[type=submit]');
      submit.disabled=true;
      this._notice='';
      if (await this.change('set_meal',payload,revision)) {
        this.week=monday(payload.date);
        this._notice=payload.leftover
          ? `${r.name}: Kochtag ${labelDate(payload.date)}, Reste ${labelDate(payload.leftover.date)}.`
          : `${r.name} wurde für ${labelDate(payload.date)} eingeplant.`;
        this.render();
        this.shadowRoot.querySelector('[role=status]')?.focus();
      } else if (dialog.isConnected) {
        error.textContent=this._error;
        submit.disabled=false;
      }
    };
  },
  bindRecipeImages(root) {
    root.querySelectorAll('[data-recipe-image]').forEach(img=>{
      const fallback=()=>{img.onerror=null;img.src=asset('recipe-placeholder.svg');};
      img.onerror=fallback;
      if(img.complete && !img.naturalWidth) fallback();
    });
  },
};
