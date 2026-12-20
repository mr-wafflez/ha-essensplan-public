/* Today, week plan, slot actions and recipe detail. Mixed into the card class. */
import {asset, esc, offsetDay, monday, labelDate, pretty, ingredientListHTML, stepListHTML, scaleStepText, isIngredientSection,
  lastCooked, cookedAgo, suggestMeals} from './util.mjs';

export const planMethods = {
  todayHTML() {
    const stamp = this.data.today, count = this.slotCount(stamp);
    return `<div class="meals">${Array.from({length:count},(_,slot)=>{
      const {meal, recipe} = this.recipeFor(stamp, slot);
      const cook = recipe && (recipe.steps?.length || recipe.ingredients?.length);
      return `<div class="today-meal"><button class="tile" id="${slot ? `today-${slot}` : 'today'}" data-today-slot="${slot}" aria-label="${esc(this.slotName(slot))}: ${esc(recipe?.name || 'Heute noch nichts geplant')}. ${recipe ? 'Tippen für das Rezept.' : 'Tippen, um ein Gericht auszuwählen.'}">
      <span class="tile-media${recipe?.image?'':' empty'}" aria-hidden="true">${recipe?.image ? `<img class="hero" alt="" src="${esc(recipe.image)}">` : '<span class="emoji">🍽️</span>'}</span>
      <span class="tile-text"><small>${esc(this.config.title || 'Heute auf dem Tisch')} · ${esc(labelDate(stamp))}${count>1?` · ${esc(this.slotName(slot))}`:''}</small>
      <strong>${esc(recipe?.name || 'Noch nichts geplant')}</strong>${meal ? `<small>${esc(meal.servings)} Portionen${meal.prepared_from?' · '+esc(this.prepLabel(meal.prepared_from)):''}</small>` : ''}<span class="cta">${meal ? 'Rezept öffnen ›' : 'Gericht auswählen ›'}</span></span></button>${cook?`<button type="button" class="tile-cook" data-cook-today="${slot}" aria-label="${esc(recipe.name)} jetzt kochen">👩‍🍳 Kochen</button>`:''}</div>`;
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
  // Tap 1 chose the slot; tap 2 on a recipe plans it with the recipe's own portions.
  // Portions and meal prep stay one tap away in the slot sheet.
  openRecipePicker(date,slot,trigger,replace=false) {
    const revision=this.data.revision;
    const last=lastCooked(this.data.recipes,this.data.plan,this.data.today);
    // The choice of filters and order stays for the next pick in this session.
    const prefs=this._pickerPrefs||={chips:[],sort:'favorites',tag:''};
    const recipes=Object.values(this.data.recipes);
    const chips=[['favorite','★ Favoriten',r=>r.favorite],['t:schnell','⏱ bis 30 Min.',null],['t:vegetarisch','🌱 vegetarisch',null]]
      .map(([key,label,test])=>({key,label,test:test||(r=>this.recipeFilterKeys(r).has(key))}))
      .filter(chip=>recipes.some(chip.test));
    const options=this.tagFilterOptions().filter(o=>!chips.some(chip=>chip.key===o.key));
    const group=(label,items)=>items.length?`<optgroup label="${label}">${items.map(o=>`<option value="${esc(o.key)}"${prefs.tag===o.key?' selected':''}>${esc(o.label)} (${o.count})</option>`).join('')}</optgroup>`:'';
    const sorts=[['favorites','Favoriten zuerst'],['oldest','Lange nicht gekocht'],['recent','Zuletzt gekocht'],['name','A–Z']];
    // No autofocus on the search: on phones it would open the keyboard over the recipes.
    const dialog=this.makeDialog({className:'sheet',labelledBy:'picker-title',trigger,html:`<div class="sheet-head"><h2 id="picker-title" tabindex="-1" autofocus>Rezept auswählen</h2><button type="button" data-close aria-label="Schließen">✕</button></div>
      <p class="sheet-sub">${esc(labelDate(date))} · ${esc(this.slotName(slot))}</p>
      <label>Rezepte oder Zutaten suchen<input type="search"></label>
      ${chips.length?`<div class="tag-filter picker-chips" role="group" aria-label="Rezepte eingrenzen">${chips.map(chip=>
        `<button type="button" data-chip="${esc(chip.key)}" aria-pressed="${prefs.chips.includes(chip.key)}">${esc(chip.label)}</button>`).join('')}</div>`:''}
      <div class="picker-options"><label>Sortieren<select data-sort>${sorts.map(([value,label])=>`<option value="${value}"${prefs.sort===value?' selected':''}>${label}</option>`).join('')}</select></label>
      ${options.length?`<label>Kategorie oder Tag<select data-tag><option value="">Alle</option>${group('Kategorie',options.filter(o=>o.category))+group('Tags',options.filter(o=>!o.category))}</select></label>`:''}</div>
      <p role="alert" id="dialog-error"></p>
      <div class="picker-list picker-grid sheet-scroll" aria-live="polite"></div>`});
    const search=dialog.querySelector('input'), sort=dialog.querySelector('[data-sort]'), tag=dialog.querySelector('[data-tag]');
    const list=dialog.querySelector('.picker-list'), error=dialog.querySelector('#dialog-error');
    const never='0000-00-00';
    const update=()=>{
      prefs.sort=sort.value; prefs.tag=tag?.value||'';
      const words=search.value.toLocaleLowerCase('de').trim().split(/\s+/);
      const active=chips.filter(chip=>prefs.chips.includes(chip.key));
      const matches=recipes.filter(r=>active.every(chip=>chip.test(r)) && (!prefs.tag||this.recipeFilterKeys(r).has(prefs.tag)) &&
        words.every(word=>{const {category,tags,auto}=this.recipeTags(r);
          return [r.name,category,...tags,...auto,...r.ingredients.map(i=>i.name)].join(' ').toLocaleLowerCase('de').includes(word);}));
      const order={favorites:(a,b)=>Number(Boolean(b.favorite))-Number(Boolean(a.favorite)),
        oldest:(a,b)=>(last.get(a.id)||never).localeCompare(last.get(b.id)||never),
        recent:(a,b)=>(last.get(b.id)||never).localeCompare(last.get(a.id)||never), name:()=>0}[prefs.sort];
      matches.sort((a,b)=>order(a,b)||a.name.localeCompare(b.name,'de'));
      list.innerHTML=matches.length?matches.map(r=>`<button type="button" class="pick" data-pick="${esc(r.id)}">${this.recipeImage(r)}<span>${r.favorite?'★ ':''}${esc(r.name)}<small>${r.minutes?`${esc(r.minutes)} Min. · `:''}${esc(cookedAgo(last.get(r.id),this.data.today))}</small></span></button>`).join(''):
        '<p>Keine passenden Rezepte.</p>';
      this.bindRecipeImages(list);
    };
    dialog.querySelectorAll('[data-chip]').forEach(button=>button.onclick=()=>{
      const key=button.dataset.chip;
      prefs.chips=prefs.chips.includes(key)?prefs.chips.filter(k=>k!==key):[...prefs.chips,key];
      button.setAttribute('aria-pressed',String(prefs.chips.includes(key)));
      update();
    });
    search.oninput=sort.onchange=update;
    if (tag) tag.onchange=update;
    list.onclick=event=>{
      const id=event.target.closest('[data-pick]')?.dataset.pick;
      if (!id) return;
      if (this.data.revision!==revision || (!replace && this.mealsFor(date)[slot])) {
        error.textContent='Der Platz wurde geändert. Öffne die Rezeptwahl erneut.';
        return;
      }
      const r=this.data.recipes[id];
      this.planDirectly(dialog,{date,slot,recipe_id:id,servings:r.servings},r,revision);
    };
    update();
    dialog.showModal();
    if (window.matchMedia?.('(pointer: fine)').matches) search.focus();
  },
  async planDirectly(dialog, payload, recipe, revision) {
    const error=dialog.querySelector('#dialog-error');
    dialog.querySelectorAll('button').forEach(b=>b.disabled=true);
    this._notice='';
    if (await this.change('set_meal',payload,revision)) {
      this.week=monday(payload.date);
      this._notice=`${recipe.name} wurde für ${labelDate(payload.date)} eingeplant.`;
      dialog.remove();
      this.render();
      this.shadowRoot.querySelector('[role=status]')?.focus();
    } else if (dialog.isConnected) {
      error.textContent=this._error;
      dialog.querySelectorAll('button').forEach(b=>b.disabled=false);
    }
  },
  firstFreeSlot(stamp) {
    const meals=this.mealsFor(stamp);
    for (let i=0;i<this.slotCount(stamp);i++) if (!meals[i]) return i;
    return -1;
  },
  // From a recipe: tap 1 opened this sheet; tap 2 on a day uses its first free slot.
  openQuickSchedule(id, trigger) {
    const r=this.data.recipes[id];
    if (!r || this._saving) return;
    const revision=this.data.revision;
    const days=Array.from({length:14},(_,i)=>offsetDay(this.data.today,i));
    const short=stamp=>new Date(`${stamp}T12:00:00`).toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit'});
    const dialog=this.makeDialog({className:'sheet',labelledBy:'quick-title',trigger,html:`<div class="sheet-head"><h2 id="quick-title" tabindex="-1" autofocus>${esc(r.name)} einplanen</h2><button type="button" data-close aria-label="Schließen">✕</button></div>
      <p class="muted sheet-sub">Tag antippen: ${esc(pretty(Number(r.servings)))} Portionen am nächsten freien Platz.</p><p role="alert" id="dialog-error"></p>
      <div class="quick-days sheet-scroll">${days.map((stamp,i)=>{
        const free=this.firstFreeSlot(stamp), names=this.mealsFor(stamp).filter(Boolean).map(m=>this.data.recipes[m.recipe_id]?.name || '?');
        return `<button type="button" class="quick-day" data-quick-day="${stamp}"${free<0?' disabled':''}><strong>${esc(i===0?'Heute':i===1?'Morgen':short(stamp))}</strong><small>${free<0?'Voll · ':''}${esc(names.join(' · ') || 'frei')}</small></button>`;
      }).join('')}</div>
      <div class="actions"><button type="button" data-more-options>Mehr Optionen: Datum, Portionen, Mealprep …</button></div>`});
    dialog.querySelectorAll('[data-quick-day]').forEach(el=>el.onclick=()=>{
      const stamp=el.dataset.quickDay, slot=this.firstFreeSlot(stamp);
      if (this.data.revision!==revision || slot<0) {
        dialog.querySelector('#dialog-error').textContent='Der Plan wurde geändert. Öffne die Auswahl erneut.';
        return;
      }
      this.planDirectly(dialog,{date:stamp,slot,recipe_id:id,servings:r.servings},r,revision);
    });
    dialog.querySelector('[data-more-options]').onclick=()=>dialog.handOver(()=>this.openScheduleDialog(id,trigger));
    dialog.showModal();
  },
  // Free places of the shown week from today on.
  freePlaces() {
    const places=[];
    for (let i=0;i<7;i++) {
      const date=offsetDay(this.week,i);
      if (date<this.data.today) continue;
      const meals=this.mealsFor(date);
      for (let slot=0;slot<this.slotCount(date);slot++) if (!meals[slot]) places.push({date,slot});
    }
    return places;
  },
  openSuggestions(trigger) {
    const places=this.freePlaces(), revision=this.data.revision;
    if (!places.length || this._saving) return;
    const last=lastCooked(this.data.recipes,this.data.plan,this.data.today);
    const ranked=suggestMeals({recipes:this.data.recipes,plan:this.data.plan,places,last});
    const chosen=[];
    places.forEach((_,i)=>{chosen[i]=ranked[i].find(id=>!chosen.includes(id)) ?? null;});
    const keep=chosen.map(id=>id!==null);
    const short=stamp=>new Date(`${stamp}T12:00:00`).toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit'});
    const dialog=this.makeDialog({className:'sheet',labelledBy:'suggest-title',trigger,html:`<div class="sheet-head"><h2 id="suggest-title" tabindex="-1" autofocus>Vorschläge für die Woche</h2><button type="button" data-close aria-label="Schließen">✕</button></div>
      <p class="muted sheet-sub">Länger nicht gekochte Gerichte und Favoriten zuerst, unter der Woche eher schnelle. Abwählen oder tauschen, dann einplanen.</p>
      <div class="suggest-list sheet-scroll"></div><p role="alert" id="dialog-error"></p>
      <div class="actions"><button type="button" class="primary" data-apply></button><button type="button" data-close>Abbrechen</button></div>`});
    const list=dialog.querySelector('.suggest-list'), apply=dialog.querySelector('[data-apply]'), error=dialog.querySelector('#dialog-error');
    const missing=chosen.filter(id=>id===null).length;
    const draw=()=>{
      list.innerHTML=places.map(({date,slot},i)=>{
        const r=this.data.recipes[chosen[i]], where=`${short(date)}${this.slotCount(date)>1?` · ${esc(this.slotName(slot))}`:''}`;
        if (!r) return '';
        return `<div class="suggest-row"><label class="check"><input type="checkbox" data-keep="${i}"${keep[i]?' checked':''}>
          <img class="thumb" alt="" loading="lazy" src="${esc(r.image || asset('recipe-placeholder.svg'))}"><span class="slot-text"><small>${esc(where)}</small><strong>${r.favorite?'★ ':''}${esc(r.name)}</strong>
          <small>${r.minutes?`${esc(r.minutes)} Min. · `:''}${esc(cookedAgo(last.get(r.id),this.data.today))}</small></span></label>
          <button type="button" data-swap="${i}" aria-label="Anderes Gericht für ${esc(where)}">↻ Anderes</button></div>`;
      }).join('')+(missing?`<p class="hint">${missing===1?'Für einen Platz':`Für ${missing} Plätze`} gibt es kein Rezept, das nicht schon in diesen Tagen geplant ist.</p>`:'');
      const count=keep.filter(Boolean).length;
      apply.textContent=count===1?'1 Gericht einplanen':`${count} Gerichte einplanen`;
      apply.disabled=!count;
    };
    // Dishes of unchecked rows are free again for the others.
    const taken=i=>new Set(chosen.filter((id,j)=>j!==i && keep[j]));
    const next=i=>{
      const used=taken(i), options=ranked[i].filter(id=>id===chosen[i] || !used.has(id));
      return options[(options.indexOf(chosen[i])+1)%options.length];
    };
    list.onclick=event=>{
      const swap=event.target.closest('[data-swap]');
      if (!swap) return;
      const i=Number(swap.dataset.swap);
      chosen[i]=next(i); keep[i]=true;
      draw();
      list.querySelector(`[data-swap="${i}"]`)?.focus();
    };
    list.onchange=event=>{
      const box=event.target.closest('[data-keep]');
      if (!box) return;
      const i=Number(box.dataset.keep);
      keep[i]=box.checked;
      if (keep[i] && taken(i).has(chosen[i])) chosen[i]=next(i);
      draw();
      list.querySelector(`[data-keep="${i}"]`)?.focus();
    };
    apply.onclick=async()=>{
      const items=places.map((place,i)=>keep[i]&&chosen[i]?{...place,recipe_id:chosen[i],servings:this.data.recipes[chosen[i]].servings}:null).filter(Boolean);
      dialog.querySelectorAll('button,input').forEach(b=>b.disabled=true);
      if (await this.change('plan_meals',{items},revision)) {
        this.offerUndo(items.length===1?'1 Gericht eingeplant.':`${items.length} Gerichte eingeplant.`);
      } else if (dialog.isConnected) {
        error.textContent=this._error;
        dialog.querySelectorAll('button,input').forEach(b=>b.disabled=false);
      }
    };
    draw();
    dialog.showModal();
  },
  weekHTML() {
    const hasRecipes = Object.keys(this.data.recipes).length > 0;
    return `<div class="row"><h2>Wochenplan</h2><div class="actions"><button type="button" data-shift="-7" aria-label="Vorherige Woche">←</button><button type="button" data-act="this-week">Heute</button><button type="button" data-shift="7" aria-label="Nächste Woche">→</button></div></div>
      <p class="muted">${esc(labelDate(this.week))} – ${esc(labelDate(offsetDay(this.week,6)))}</p>
      ${!hasRecipes ? '<p>Lege zuerst unter „Rezepte“ dein erstes Gericht an.</p>' :
        (free=>free ? `<div class="actions"><button type="button" data-act="suggest">✨ Vorschläge für ${free===1?'den freien Platz':`${free} freie Plätze`}</button></div>` : '')(this.freePlaces().length)}
      ${Array.from({length:7},(_,i)=>{const stamp=offsetDay(this.week,i),count=this.slotCount(stamp);
        return `<section class="day ${stamp===this.data.today?'today':''}" data-date="${stamp}"><div class="day-head"><strong>${esc(labelDate(stamp))}</strong>${stamp===this.data.today?'<span class="badge">Heute</span>':''}</div>
        ${Array.from({length:count},(_,slot)=>this.slotHTML(stamp,slot,count)).join('')}</section>`;}).join('')}
      <p class="hint">Tippe auf ein Gericht, um es zu ändern, oder auf <b>＋</b>, um ein Rezept zu wählen. Änderungen gelten sofort. Die Einkaufsliste bleibt auf ihrer Woche, bis du sie umstellst.</p>
      <div class="actions"><button type="button" data-act="shopping-week">Einkaufsliste für diese Woche anzeigen</button></div>
      <p class="hint">Gerichte pro Tag: ${this.data.meals_per_day || 1}. Änderbar unter Einstellungen → Geräte & Dienste → Essensplan → Konfigurieren (1–6). Bereits belegte zusätzliche Plätze bleiben erhalten.</p>`;
  },
  slotHTML(stamp, slot, count) {
    const {meal, recipe} = this.recipeFor(stamp, slot);
    const label = `${esc(this.slotName(slot))} am ${labelDate(stamp)}`;
    const title = count > 1 ? `<small>${esc(this.slotName(slot))}</small>` : '';
    if (!meal || !recipe) {
      const can = Object.keys(this.data.recipes).length > 0;
      // A free place is one slim line; the planned dishes carry the week.
      const what = count > 1 || this.data.meal_names?.[slot] ? this.slotName(slot) : 'Gericht';
      return `<div class="slot empty"><button type="button" class="slot-main" data-slot-open="${stamp}" data-slot="${slot}" aria-label="${esc(label)}: noch offen${can?'. Rezept auswählen':''}"${can?'':' disabled'}><span aria-hidden="true">＋</span> ${esc(what)}</button></div>`;
    }
    const spare = meal.cook_servings ? this.sparePortions(stamp, slot, meal) : 0;
    const notes = [`${pretty(Number(meal.servings))} Portionen`];
    if (meal.prepared_from) notes.push(this.prepLabel(meal.prepared_from));
    else if (meal.cook_servings) notes.push(`${pretty(Number(meal.cook_servings))} Portionen ${meal.cooked?'gekocht':'zum Kochen geplant'}`);
    if (spare > 0) notes.push(`${pretty(spare)} Portionen noch nicht verplant`);
    const check = meal.cooked ? 'Gekocht · Rückgängig' : 'Als gekocht markieren';
    return `<div class="slot filled${meal.cooked?' cooked':''}"><button type="button" class="slot-main" data-slot-open="${stamp}" data-slot="${slot}" aria-label="${esc(label)}: ${esc(recipe.name)}. Tippen zum Ändern"><img class="thumb" alt="" loading="lazy" src="${esc(recipe.image || asset('recipe-placeholder.svg'))}"><span class="slot-text">${title}<strong>${esc(recipe.name)}</strong><small>${esc(notes.join(' · '))}</small></span></button>${
      !meal.prepared_from && stamp <= this.data.today ? `<button type="button" class="slot-check" data-cooked="${stamp}" data-slot="${slot}" aria-pressed="${Boolean(meal.cooked)}" aria-label="${check}" title="${check}">✓</button>` : ''}</div>`;
  },
  openSlotDialog(date, slot, trigger) {
    const {meal, recipe} = this.recipeFor(date, slot);
    if (!meal || !recipe || this._saving) return;
    const revision = this.data.revision;
    const spare = meal.cook_servings ? this.sparePortions(date, slot, meal) : 0;
    const canCook = !meal.prepared_from && date <= this.data.today;
    const dialog = this.makeDialog({labelledBy: 'slot-title', trigger, html: `<h2 id="slot-title">${esc(recipe.name)}</h2>
      <p class="muted">${esc(labelDate(date))}${this.slotCount(date)>1?` · ${esc(this.slotName(slot))}`:''} · ${esc(pretty(Number(meal.servings)))} Portionen</p>
      <div class="picker-list">
        <button type="button" data-slot-action="view">Rezept ansehen</button>
        <button type="button" data-slot-action="edit">Portionen und Mealprep ändern</button>
        <button type="button" data-slot-action="replace">Anderes Rezept wählen</button>
        ${spare>0?'<button type="button" data-slot-action="leftover">Reste einplanen</button>':''}
        ${canCook?`<button type="button" data-slot-action="cooked">${meal.cooked?'Gekocht · Rückgängig':'Als gekocht markieren'}</button>`:''}
        <button type="button" class="danger" data-slot-action="remove">Aus dem Plan entfernen</button>
      </div><p role="alert" id="slot-error"></p><button type="button" data-close>Schließen</button>`});
    const error = dialog.querySelector('#slot-error'), handOver = dialog.handOver;
    const apply = async (operation, payload) => {
      const ok = await this.change(operation, payload, revision);
      if (!ok && dialog.isConnected) error.textContent = this._error;
      return ok;
    };
    dialog.querySelectorAll('[data-slot-action]').forEach(button => button.onclick = () => {
      switch (button.dataset.slotAction) {
        case 'view': handOver(() => {this._recipeId = null; this.navigate('detail', date, slot);}); break;
        case 'edit': handOver(() => this.openScheduleDialog(meal.recipe_id, trigger, {editMeal: {date, slot}})); break;
        case 'leftover': handOver(() => this.openScheduleDialog(meal.recipe_id, trigger, {editMeal: {date, slot}, openLeftover: true})); break;
        case 'replace': handOver(() => this.openRecipePicker(date, slot, trigger, true)); break;
        case 'cooked': apply('mark_cooked', {date, slot, cooked: !meal.cooked}); break;
        case 'remove':
          // No question first: the notice that follows offers to undo it.
          apply('set_meal', {date, slot, recipe_id: null, servings: meal.servings})
            .then(ok => ok && this.offerUndo(`${recipe.name} aus dem Plan entfernt.`));
          break;
      }
    });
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
    return `${back}${r.image?`<img class="hero" src="${esc(r.image)}" alt="${esc(r.name)}">`:''}<h2>${esc(r.name)}</h2><p class="muted">${pretty(servings)} Portionen geplant${direct?'':` · ${esc(labelDate(stamp))}${this.slotCount(stamp)>1?` · ${esc(this.slotName(slot))}`:''}`}</p>
      ${meal?.prepared_from&&!direct?`<p>${esc(this.prepLabel(meal.prepared_from))}.</p>`:meal?.cook_servings&&!direct?`<p>Kochmenge: insgesamt ${esc(meal.cook_servings)} Portionen.</p>`:''}
      <div class="cook-bar">${this.portionHTML(portions, base)}<button type="button" class="primary" data-cook${r.steps.length||r.ingredients.length?'':' disabled'}>👩‍🍳 Kochmodus</button></div>
      ${r.note?`<p class="cook-note">📝 <b>Notiz:</b> ${esc(r.note)}</p>`:''}
      <h3>Zutaten</h3>${ingredientListHTML(r.ingredients, i=>this.amountHTML(i, factor))}
      <h3>Zubereitung</h3>${r.steps.length ? '' : '<p>Keine Zubereitung eingetragen.</p>'}${stepListHTML(r.steps, s=>scaleStepText(s, factor))}<p class="hint">Die Mengen passen sich den gewählten Portionen an, auch Gramm- und Literangaben im Zubereitungstext (markiert). Das ändert nicht den Plan.</p>`;
  },
  stepIngredients(step, ingredients) {
    const norm = v => v.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('de');
    const text = norm(step);
    return ingredients.filter(i => !isIngredientSection(i)).filter(i => {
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
    this.cookFromDetail(button);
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
