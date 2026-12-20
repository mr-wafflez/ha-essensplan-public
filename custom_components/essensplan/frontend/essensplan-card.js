/* Essensplan – bundled with the integration; no CDN or build step. */
import {esc, offsetDay, monday} from './card/util.mjs';
import {CARD_STYLES} from './card/styles.mjs';
import {planMethods} from './card/plan.mjs';
import {recipesMethods} from './card/recipes.mjs';
import {editorMethods} from './card/editor.mjs';
import {nutritionMethods} from './card/nutrition.mjs';
import {shoppingMethods} from './card/shopping.mjs';
import {cookMethods} from './card/cook.mjs';

// The tabs of the navigation; "detail" is a recipe view opened from one of them.
const TABS = [['today','🍽️','Heute'],['week','🗓️','Woche'],['recipes','📖','Rezepte'],['shopping','🛒','Einkauf']];
const TAB_MODES = TABS.map(([mode])=>mode);
const MODES = [...TAB_MODES, 'detail'];

// Click actions of the rendered view, keyed by data attribute (without "data-").
const CLICK_ACTIONS = {
  favorite(el,id) { this.change('favorite',{id,favorite:!this.data.recipes[id].favorite}); },
  amount(el,key) { this.shoppingAmount(key,el); },
  'slot-open'(el,date) {
    const slot=Number(el.dataset.slot);
    if (this.mealsFor(date)[slot]) this.openSlotDialog(date,slot,el); else this.openRecipePicker(date,slot,el);
  },
  cooked(el,date) { this.change('mark_cooked',{date,slot:Number(el.dataset.slot),cooked:el.getAttribute('aria-pressed')!=='true'}); },
  back() { this._recipeId=null; this.navigate(this.backMode()); },
  mode(el,mode) { this._recipeId=null; this.navigate(mode); },
  shift(el,days) { this.week=offsetDay(this.week,Number(days)); this.render(); },
  detail(el,date) { this._recipeId=null; this.navigate('detail',date,Number(el.dataset.slot || 0)); },
  portion(el,action) {
    this.setPortions(action,this.detailContext().base); this.render();
    (this.shadowRoot.querySelector(`[data-portion="${action}"]:not([disabled])`)||this.shadowRoot.querySelector('[data-cook]'))?.focus();
  },
  cook(el) { this.cookFromDetail(el); },
  recipe(el,id) { this.openRecipeDialog(id,el); },
  'recipe-open'(el,id) { this.openRecipeDialog(id,el); },
  'cook-today'(el,slot) { this._recipeId=null; this.navigate('detail',this.data.today,Number(slot),{cook:true}); },
  ingredients(el) { this.openIngredients(el); },
  schedule(el,id) { this.openQuickSchedule(id,el); },
  'shopping-shift'(el,days) {
    const week=this.data.shopping_week||monday(this.data.today);
    this.change('shopping_week',{date:offsetDay(week,Number(days))});
  },
  async act(el,action) {
    switch(action) {
      case 'reload': await this.load(); break;
      case 'week': this.navigate('week'); break;
      case 'new': this.editor(); break;
      case 'this-week': this.week=monday(this.data.today); this.render(); break;
      case 'suggest': this.openSuggestions(el); break;
      case 'undo':
        if (await this.change('undo',{})) { this._undoOffer=null; this._notice='Rückgängig gemacht.'; this.render(); this.shadowRoot.querySelector('[role=status]')?.focus(); }
        break;
      case 'shopping-week': if (await this.change('shopping_week',{date:this.week})) this.navigate('shopping'); break;
    }
  },
};
const CLICK_SELECTOR = Object.keys(CLICK_ACTIONS).map(key=>`[data-${key}]`).join(',');

class EssensplanCard extends HTMLElement {
  constructor() {
    super(); this.attachShadow({mode:'open'});
    this.shadowRoot.addEventListener('click', event=>this.onClick(event));
    this._urlChanged = () => this.render();
  }
  setConfig(config) {
    const localPath=path=>typeof path==='string' && /^\/(?![\/\\])/.test(path) && !/[\\\r\n\t]/.test(path);
    if (!MODES.includes(config.mode || 'today')) throw new Error('mode: today, week, recipes, detail oder shopping');
    for (const key of ['detail_path','week_path']) {
      if (config[key] && !localPath(config[key])) throw new Error(`${key} muss ein lokaler Dashboard-Pfad sein`);
    }
    if (config.view_paths != null) {
      if (typeof config.view_paths!=='object' || Array.isArray(config.view_paths) ||
          Object.entries(config.view_paths).some(([mode,path])=>!MODES.includes(mode)||!localPath(path))) {
        throw new Error('view_paths muss Essensplan-Ansichten auf lokale Dashboard-Pfade abbilden.');
      }
    }
    if (config.image_max_mb !== undefined && (!Number.isInteger(config.image_max_mb) || config.image_max_mb < 1 || config.image_max_mb > 20)) throw new Error('image_max_mb: 1–20');
    this.config = {mode:'today', ...config};
    this._mode = this._selectedDate = this._selectedSlot = this._backMode = undefined;
    if (this._hass) this.load();
  }
  set hass(hass) {
    this._hass = hass;
    // Warm kitchen look by default, light or dark like the HA theme; `design: ha` keeps the HA theme colors.
    this.dataset.design = this.config?.design === 'ha' ? 'ha' : 'warm';
    this.toggleAttribute('data-dark', Boolean(hass.themes?.darkMode));
    if (!this.data) this.load();
    else if (!this._unsubscribe) {
      // Fallback without the push subscription: reload when the "Essensplan Heute" sensor changes.
      if (!hass.states[this._sensorId]?.attributes.essensplan) {
        this._sensorId = Object.keys(hass.states).find(id => hass.states[id].attributes.essensplan === true);
      }
      const token = hass.states[this._sensorId]?.last_updated;
      if (token !== this._token) { this._token = token; this.load(); }
    }
    this.subscribe();
  }
  connectedCallback() {
    window.addEventListener('popstate', this._urlChanged);
    window.addEventListener('location-changed', this._urlChanged);
    // Home Assistant pushes changes; the poll is only a fallback, rarely needed.
    this._interval = window.setInterval(() => {
      if (!this._unsubscribe || Date.now() - (this._loadedAt || 0) > 600000) this.load();
    }, 60000);
    if (this._hass) { this.load(); this.subscribe(); }
  }
  async subscribe() {
    const connection=this._hass?.connection;
    if (this._unsubscribe || this._subscribing || !connection?.subscribeMessage || !this.isConnected) return;
    this._subscribing=true;
    try {
      const unsubscribe=await connection.subscribeMessage(event=>{
        if (!this.data || event.revision!==this.data.revision || event.today!==this.data.today) this.load();
      },{type:'essensplan/subscribe'});
      if (this.isConnected) this._unsubscribe=unsubscribe;
      else unsubscribe();
    } catch {
      this._unsubscribe=null;
    } finally { this._subscribing=false; }
    this.cookSubscribe();
  }
  disconnectedCallback() {
    clearInterval(this._interval); clearTimeout(this._undoTimer);
    this.lockPageScroll();
    const unsubscribe=this._unsubscribe; this._unsubscribe=null;
    Promise.resolve().then(()=>unsubscribe?.()).catch(()=>{});
    this.cookUnsubscribe();
    this.clearImagePreview();
    this.clearOcrPreview();
    this._barcodeStop?.();
    window.removeEventListener('popstate', this._urlChanged);
    window.removeEventListener('location-changed', this._urlChanged);
  }
  getCardSize() { return this.config?.mode === 'today' ? 3 * (this.data ? this.slotCount(this.data.today) : 1) : 8; }
  getGridOptions() { return {columns:12, min_columns:6}; }
  static getStubConfig() { return {mode:'today'}; }
  async load() {
    if (!this._hass || !this.config || this._loading || !this.isConnected) return;
    this._loading = true;
    try {
      this.data = await this._hass.callWS({type:'essensplan/get'});
      this._loadedAt = Date.now();
      this._loadError = '';
      // Preserve an editor and its unsaved text across background refreshes.
      if (!this.shadowRoot.querySelector('dialog, form') && !this._isInteracting) this.render();
    } catch (err) {
      this._loadError = err.message || String(err);
      if (!this.data) this.render();
    } finally { this._loading = false; }
  }
  async change(operation, payload, revision = this.data.revision) {
    if (this._saving) return;
    this._saving = true;
    try {
      this.data = await this._hass.callWS({type:'essensplan/change', operation, payload, revision});
      this._error = ''; this.render();
      return true;
    } catch (err) {
      this._error = err.message || String(err);
      // Refresh the revision so an intentional retry in a reopened dialog works.
      await this.load();
      const box = this.shadowRoot.querySelector('#error');
      if (box) box.textContent = this._error;
      return false;
    } finally { this._saving = false; }
  }
  backMode() {
    const params = new URLSearchParams(location.search);
    // In-card navigation knows its origin; after a route change the URL carries it.
    if (TAB_MODES.includes(this._backMode)) return this._backMode;
    if (TAB_MODES.includes(params.get('from'))) return params.get('from');
    const stamp = this._selectedDate || params.get('meal_date') || this.data?.today;
    return stamp === this.data?.today ? 'today' : 'week';
  }
  navigate(mode, stamp, slot = 0, {cook = false} = {}) {
    const current = this._mode || this.config.mode;
    if (mode === 'detail' && current !== 'detail') this._backMode = current;
    if (mode === 'week' && this.data) this.week = monday(stamp || this.data.today);
    const path = this.config.view_paths?.[mode] ||
      (mode === 'detail' ? this.config.detail_path : mode === 'week' ? this.config.week_path : undefined);
    if (path) {
      const url = new URL(path, location.origin);
      if (stamp) url.searchParams.set('meal_date', stamp);
      if (mode === 'detail' && slot) url.searchParams.set('meal_slot', slot);
      if (mode === 'detail' && TAB_MODES.includes(current)) url.searchParams.set('from', current);
      if (mode === 'detail' && cook) url.searchParams.set('cook', '1');
      if (url.pathname+url.search+url.hash === location.pathname+location.search+location.hash) return;
      history.pushState(null, '', url.pathname+url.search+url.hash);
      window.dispatchEvent(new CustomEvent('location-changed',{detail:{replace:false}}));
    } else {
      this._mode = mode; this._selectedDate = stamp; this._selectedSlot = slot; this.render();
      const button = cook && this.shadowRoot.querySelector('[data-cook]:not([disabled])');
      if (button) this.cookFromDetail(button);
    }
  }
  // Every dialog of the card. It replaces an open dialog of the same kind, appends itself and is
  // ready for showModal(). Any [data-close] button closes it unless canClose() says no (also for
  // Escape). Closing removes it, runs onClose and returns focus to the button that opened it;
  // handOver(next) swaps to the next dialog without that focus jump.
  makeDialog({html='', labelledBy, label, className, trigger, parent=this.shadowRoot, replace='dialog', onClose}={}) {
    if (replace) parent.querySelector(replace)?.remove();
    const dialog=document.createElement('dialog');
    if (className) dialog.className=className;
    if (labelledBy) dialog.setAttribute('aria-labelledby',labelledBy);
    if (label) dialog.setAttribute('aria-label',label);
    dialog.innerHTML=html;
    const mayClose=()=>dialog.canClose?.()!==false;
    dialog.addEventListener('click',event=>{
      if (event.target.closest('[data-close]')?.closest('dialog')===dialog && mayClose()) dialog.close();
    });
    dialog.addEventListener('cancel',event=>{if(event.target===dialog && !mayClose()) event.preventDefault();});
    dialog.addEventListener('close',event=>{
      if (event.target!==dialog) return;
      dialog.remove();
      onClose?.();
      if (trigger?.isConnected) trigger.focus();
    });
    dialog.handOver=next=>{dialog.remove();next();};
    // iOS scrolls the page behind a modal dialog: lock it while one is open, and
    // swallow swipes that land outside anything inside the dialog that can scroll.
    dialog.addEventListener('touchmove',event=>{if(!this.canScrollInside(event,dialog)) event.preventDefault();},{passive:false});
    const show=dialog.showModal.bind(dialog), remove=dialog.remove.bind(dialog);
    dialog.showModal=()=>{show();this.lockPageScroll();};
    dialog.remove=()=>{remove();this.lockPageScroll();};
    parent.append(dialog);
    return dialog;
  }
  canScrollInside(event, dialog) {
    for (const el of event.composedPath()) {
      if (el.nodeType===1) {
        const {overflowY}=getComputedStyle(el);
        if (/auto|scroll/.test(overflowY) && el.scrollHeight>el.clientHeight+1) return true;
      }
      if (el===dialog) break;
    }
    return false;
  }
  lockPageScroll() {
    const locked=this.isConnected && Boolean(this.shadowRoot?.querySelector('dialog[open]'));
    if (locked===(this._pageOverflow!==undefined)) return;
    const root=document.documentElement;
    if (locked) { this._pageOverflow=root.style.overflow; root.style.overflow='hidden'; }
    else { root.style.overflow=this._pageOverflow; this._pageOverflow=undefined; }
  }
  mealsFor(stamp) { return this.data.plan[stamp] || []; }
  slotCount(stamp) { return Math.max(this.data.meals_per_day || 1, this.mealsFor(stamp).length); }
  // Names from the options ("Mittag, Abend"), else numbered.
  slotName(slot) { return this.data?.meal_names?.[slot] || `Gericht ${slot+1}`; }
  recipeFor(stamp, slot = 0) {
    const meal = Number.isInteger(slot) && slot >= 0 ? this.mealsFor(stamp)[slot] : null;
    return {meal, recipe:this.data.recipes[meal?.recipe_id]};
  }
  render() {
    if (!this.config) return;
    this.clearImagePreview();
    this.clearOcrPreview();
    this._barcodeStop?.();
    const mode = this._mode || this.config.mode;
    const d = this.data;
    let body = '';
    if (!d) body = `<p>${esc(this._loadError || 'Essensplan wird geladen …')}</p><button data-act="reload">Erneut laden</button>`;
    else {
      const routeDate = new URLSearchParams(location.search).get('meal_date');
      const weekDate = mode==='week' && /^\d{4}-\d{2}-\d{2}$/.test(routeDate || '') &&
        Number.isFinite(new Date(`${routeDate}T12:00:00`).getTime()) ? routeDate : d.today;
      this.week ||= monday(weekDate);
      if (mode === 'today') body = this.todayHTML();
      if (mode === 'week') body = this.weekHTML();
      if (mode === 'detail') body = this.detailHTML();
      if (mode === 'recipes') body = this.recipesHTML();
      if (mode === 'shopping') body = this.shoppingHTML();
    }
    const active = d && mode === 'detail' ? this.backMode() : mode;
    const nav = d ? `<nav aria-label="Essensplan">${TABS.map(([key,icon,label])=>
      `<button type="button" data-mode="${key}"${active===key?' aria-current="page"':''}><span class="ico" aria-hidden="true">${icon}</span><span>${label}</span></button>`).join('')}</nav>` : '';
    this.shadowRoot.innerHTML = `<style>${CARD_STYLES}</style><ha-card>${nav}<div id="error" role="alert">${esc(this._error)}</div>${this._notice?`<p role="status" tabindex="-1">${esc(this._notice)}</p>`:''}${d?this.cookBannerHTML():''}${body}${this.undoHTML()}</ha-card>`;
    this.bind();
    this.autoCook(mode);
  }
  // After removing or deleting: a short notice that can undo it, instead of asking first.
  offerUndo(text) {
    this._undoOffer={text, revision:this.data.revision};
    clearTimeout(this._undoTimer);
    this._undoTimer=setTimeout(()=>{this._undoOffer=null; this.shadowRoot.querySelector('.undo-toast')?.remove();},10000);
    const card=this.shadowRoot.querySelector('ha-card');
    card?.querySelector('.undo-toast')?.remove();
    card?.insertAdjacentHTML('beforeend',this.undoHTML());
  }
  undoHTML() {
    const offer=this._undoOffer;
    // Any later change, here or on another device, ends the offer.
    if (!offer || offer.revision!==this.data?.revision) return '';
    return `<div class="undo-toast" role="status"><span>${esc(offer.text)}</span><button type="button" data-act="undo">Rückgängig</button></div>`;
  }
  onClick(event) {
    // One delegated listener for the buttons of the rendered view; dialogs handle their own clicks.
    // The path is fixed at dispatch, so it stays right even when a handler redrew the clicked element.
    const path=event.composedPath();
    const inside=path.slice(0,path.indexOf(this.shadowRoot));
    if (inside.some(node=>node.localName==='dialog')) return;
    const el=inside.find(node=>node.matches?.(CLICK_SELECTOR));
    if (!el) return;
    const name=Object.keys(CLICK_ACTIONS).find(key=>el.hasAttribute(`data-${key}`));
    CLICK_ACTIONS[name].call(this,el,el.getAttribute(`data-${name}`));
  }
  bind() {
    const root=this.shadowRoot;
    this.bindCookBanner();
    const search=root.querySelector('#recipe-search'), favorites=root.querySelector('#favorites-only');
    if (search && favorites) {
      const normalized=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('de');
      const update=()=>{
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
      };
      search.oninput=()=>{this._recipeSearch=search.value;update();};
      root.querySelectorAll('[data-tag-filter]').forEach(button=>button.onclick=()=>{
        // Categories exclude each other; tags combine (all must match).
        const key=button.dataset.tagFilter, active=new Set(this._tagFilter||[]);
        if (active.has(key)) active.delete(key);
        else { if (key.startsWith('c:')) for (const k of active) if (k.startsWith('c:')) active.delete(k); active.add(key); }
        this._tagFilter=[...active];
        root.querySelectorAll('[data-tag-filter]').forEach(b=>b.setAttribute('aria-pressed',String(active.has(b.dataset.tagFilter))));
        update();
      });
      favorites.onclick=()=>{
        this._favoritesOnly=!this._favoritesOnly;
        favorites.setAttribute('aria-pressed',String(this._favoritesOnly));
        favorites.textContent=this._favoritesOnly?'★ Nur Favoriten':'☆ Nur Favoriten';
        update();
      };
      update();
    }
    this.bindRecipeImages(root);
    root.querySelectorAll('[data-check]').forEach(el=>el.onchange=()=>this.change('complete',{uid:el.dataset.check,completed:el.checked}));
    root.querySelector('.shop-done')?.addEventListener('toggle',event=>{this._showDone=event.target.open;});
    // Don't replace a focused week selector or portion input on background updates.
    root.querySelectorAll('select,input').forEach(el=>{
      el.onfocus=()=>{this._isInteracting=true;};el.onblur=()=>{this._isInteracting=false;};
    });
    root.querySelectorAll('[data-today-slot]').forEach(tile=>{
      const slot=Number(tile.dataset.todaySlot);
      tile.onclick=()=>{
        this._recipeId=null;
        if(this.recipeFor(this.data.today,slot).recipe) this.navigate('detail',this.data.today,slot);
        else if(Object.keys(this.data.recipes).length) this.openRecipePicker(this.data.today,slot,tile);
        else this.navigate('recipes');
      };
    });
  }
}
if(!customElements.get('essensplan-card')) customElements.define('essensplan-card',EssensplanCard);
window.customCards=window.customCards||[];
if (!window.customCards.some(card=>card.type==='essensplan-card')) {
  window.customCards.push({type:'essensplan-card',name:'Essensplan',description:'Tagesgericht, Wochenplan, Rezepte und Einkaufsliste',preview:false});
}
Object.assign(EssensplanCard.prototype, planMethods, recipesMethods, editorMethods, nutritionMethods, shoppingMethods, cookMethods);
