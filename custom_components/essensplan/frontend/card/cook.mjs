/* Cooking mode: one session in Home Assistant, shared by every open card and by Assist. Mixed into the card class. */
import {esc, pretty, prepareRecipeImage, isSection, isIngredientSection, scaleStepText} from './util.mjs?v=0.21.0';

// Same rules as cooking.step_timers in Python: lower bound of a range, no duplicates.
const STEP_TIME = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|bis)\s*(\d+(?:[.,]\d+)?))?\s*(Sekunden|Sek\.?|Minuten|Minute|Min\.?|Stunden|Stunde|Std\.?)(?![a-zäöü])/gi;
export function durationLabel(seconds) {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
  return [h && `${h} Std.`, m && `${m} Min.`, s && `${s} Sek.`].filter(Boolean).join(' ') || '0 Sek.';
}
export function stepTimers(step) {
  const result = [];
  for (const match of String(step || '').matchAll(STEP_TIME)) {
    const unit = match[3].toLowerCase();
    const factor = unit.startsWith('sek') ? 1 : unit.startsWith('std') || unit.startsWith('stunde') ? 3600 : 60;
    const seconds = Math.round(Number(match[1].replace(',', '.')) * factor);
    if (seconds > 0 && seconds <= 86400 && !result.some(t => t.seconds === seconds)) result.push({seconds, label: durationLabel(seconds)});
  }
  return result;
}
const clock = seconds => {
  const s = Math.max(0, Math.round(seconds)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(r).padStart(2, '0')}`;
};

export const cookMethods = {
  async cookSubscribe() {
    const connection = this._hass?.connection;
    if (this._cookUnsub || this._cookSubscribing || !connection?.subscribeMessage || !this.isConnected) return;
    this._cookSubscribing = true;
    try {
      const unsubscribe = await connection.subscribeMessage(state => this.cookState(state), {type: 'essensplan/cook_subscribe'});
      if (this.isConnected) this._cookUnsub = unsubscribe; else unsubscribe();
    } catch { this._cookUnsub = null; } finally { this._cookSubscribing = false; }
  },
  cookUnsubscribe() {
    const unsubscribe = this._cookUnsub; this._cookUnsub = null;
    Promise.resolve().then(() => unsubscribe?.()).catch(() => {});
    clearInterval(this._cookTicker); this._cookTicker = null;
    this.cookSound(false);
  },
  cookState(state) {
    const before = JSON.stringify(this._cook?.sessions || {}) + Object.keys(this._cook?.timers || {}).join();
    this._cook = state;
    this._cookOffset = Date.parse(state.now) - Date.now();
    const open = this.shadowRoot.querySelector('dialog.cook');
    if (open) this._cookRedraw?.();
    else if (before !== JSON.stringify(state.sessions || {}) + Object.keys(state.timers || {}).join()) {
      const banner = this.shadowRoot.querySelector('[data-cook-banner]');
      if (banner) banner.outerHTML = this.cookBannerHTML();
      else if (!this.shadowRoot.querySelector('dialog, form') && this.data) this.render();
      this.bindCookBanner();
    }
    this.cookTick();
  },
  cookNow() { return Date.now() + (this._cookOffset || 0); },
  timerLeft(timer) {
    if (timer.state === 'paused') return timer.remaining;
    if (timer.state === 'ringing') return 0;
    return (Date.parse(timer.ends_at) - this.cookNow()) / 1000;
  },
  cookTick() {
    // One second ticker for the countdowns; only runs while a timer exists.
    const timers = Object.values(this._cook?.timers || {});
    if (!timers.length) { clearInterval(this._cookTicker); this._cookTicker = null; this.cookSound(false); return; }
    const update = () => {
      for (const el of this.shadowRoot.querySelectorAll('[data-countdown]')) {
        const timer = this._cook?.timers?.[el.dataset.countdown];
        if (timer) el.textContent = timer.state === 'ringing' ? 'Fertig!' : clock(this.timerLeft(timer));
      }
    };
    update();
    if (!this._cookTicker) this._cookTicker = setInterval(update, 1000);
    this.cookSound(timers.some(t => t.state === 'ringing') && Boolean(this.shadowRoot.querySelector('dialog.cook')));
  },
  cookSound(on) {
    // A soft double beep every 1.5 s while a timer rings and the cooking mode is open.
    if (!on) { clearInterval(this._beep); this._beep = null; return; }
    if (this._beep) return;
    const beep = () => {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this._audio = this._audio || new AudioCtx();
        const ctx = this._audio;
        for (const start of [0, 0.25]) {
          const osc = ctx.createOscillator(), gain = ctx.createGain();
          osc.frequency.value = 880; gain.gain.value = 0.0001;
          osc.connect(gain); gain.connect(ctx.destination);
          const t = ctx.currentTime + start;
          gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
          osc.start(t); osc.stop(t + 0.22);
        }
      } catch {}
    };
    beep();
    this._beep = setInterval(beep, 1500);
  },
  async cookCall(action, payload) {
    const result = await this._hass.callWS({type: 'essensplan/cook', action, payload});
    this.cookState(result);
    return result.ref;
  },
  cookBannerHTML() {
    const sessions = Object.values(this._cook?.sessions || {}).filter(s => this.data?.recipes?.[s.recipe_id])
      .sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
    const timers = Object.values(this._cook?.timers || {});
    if (!sessions.length && !timers.length) return '<div data-cook-banner hidden></div>';
    const row = s => {
      const r = this.data.recipes[s.recipe_id];
      return `<div class="cook-resume"><button type="button" class="primary" data-cook-resume="${esc(s.id)}">👩‍🍳 Weiter kochen: ${esc(r.name)}</button>
        <span class="muted">${s.step ? `Schritt ${s.step} von ${r.steps.length}` : 'Zutaten bereitlegen'}</span>
        <button type="button" class="link" data-cook-stop="${esc(s.id)}" aria-label="Kochen von ${esc(r.name)} beenden">Beenden</button></div>`;
    };
    return `<section class="cook-banner" data-cook-banner aria-label="Gerade am Kochen">${sessions.map(row).join('')}${this.timersHTML(false)}</section>`;
  },
  bindCookBanner() {
    const root = this.shadowRoot;
    root.querySelectorAll('[data-cook-banner] [data-cook-resume]').forEach(b => b.onclick = () => this.openCookMode(b, b.dataset.cookResume));
    root.querySelectorAll('[data-cook-banner] [data-cook-stop]').forEach(b => b.onclick = () => this.cookCall('end', {session_id: b.dataset.cookStop}).catch(() => {}));
    root.querySelectorAll('[data-cook-banner] [data-timer]').forEach(b => b.onclick = () => this.timerAction(b));
  },
  timersHTML(controls = true) {
    const timers = Object.values(this._cook?.timers || {}).sort((a, b) => (a.state === 'ringing' ? -1 : 0) - (b.state === 'ringing' ? -1 : 0) || String(a.ends_at).localeCompare(String(b.ends_at)));
    if (!timers.length) return '';
    return `<div class="cook-timers" role="list" aria-label="Kochtimer">${timers.map(t => `<div role="listitem" class="timer ${t.state}">
      <span class="timer-label">⏱ ${esc(t.label)}</span><b data-countdown="${esc(t.id)}" aria-live="${t.state === 'ringing' ? 'assertive' : 'off'}">${t.state === 'ringing' ? 'Fertig!' : clock(this.timerLeft(t))}</b>
      ${t.state === 'ringing' ? `<button type="button" class="primary" data-timer="timer_cancel" data-id="${esc(t.id)}">Aus</button>` :
        `${controls ? `<button type="button" data-timer="${t.state === 'paused' ? 'timer_resume' : 'timer_pause'}" data-id="${esc(t.id)}" aria-label="${t.state === 'paused' ? 'Weiter' : 'Pause'}: ${esc(t.label)}">${t.state === 'paused' ? '▶' : '❚❚'}</button>` : ''}
        <button type="button" data-timer="timer_cancel" data-id="${esc(t.id)}" aria-label="Timer ${esc(t.label)} löschen">✕</button>`}</div>`).join('')}</div>`;
  },
  timerAction(button) {
    button.disabled = true;
    this.cookCall(button.dataset.timer, {timer_id: button.dataset.id}).catch(err => { this._cookError = err.message; this._cookRedraw?.(); });
  },
  async openCookMode(trigger, sessionId) {
    let session = this._cook?.sessions?.[sessionId];
    if (!session) {
      const {meal, direct, r, stamp, slot} = this.detailContext();
      if (!r) return;
      try {
        sessionId = await this.cookCall('start', {recipe_id: r.id, portions: this._portions,
          ...(!direct && meal ? {date: stamp, slot} : {})});
      } catch (err) { this._error = err.message || String(err); this.render(); return; }
    }
    this.shadowRoot.querySelector('dialog.cook')?.remove();
    let lock = null, editing = false;
    const SIZES = ['normal', 'gross', 'riesig'];
    let size = 0;
    try { size = Math.max(0, SIZES.indexOf(localStorage.getItem('essensplan-cook-size'))); } catch {}
    const dialog = document.createElement('dialog');
    dialog.className = 'cook';
    const current = () => this._cook?.sessions?.[sessionId];
    const recipe = () => this.data.recipes[current()?.recipe_id];
    dialog.setAttribute('aria-label', `Kochmodus: ${recipe()?.name || ''}`);
    const wake = async () => {
      try { if (navigator.wakeLock && document.visibilityState === 'visible' && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener?.('release', () => { lock = null; }); } } catch { lock = null; }
    };
    const onVisible = () => { if (dialog.open) wake(); };
    // Optimistic: the screen follows a tap at once; Home Assistant's push confirms or corrects it.
    const send = (payload, redraw = true) => {
      const s = current();
      if (s) Object.assign(s, payload, payload.portions != null ? {portions: String(payload.portions)} : {});
      if (redraw) draw();
      return this.cookCall('update', {session_id: sessionId, ...payload}).catch(err => { this._cookError = err.message || String(err); draw(); });
    };
    const qty = (s, r, i, idx) => s.overrides?.[idx] != null ? Number(s.overrides[idx]) : Number((Number(i.quantity) * Number(s.portions) / Number(r.servings)).toFixed(3));
    const draw = () => {
      const s = current(), r = recipe();
      if (!s || !r) { if (dialog.open) dialog.close(); return; }
      if (editing) return;
      // Pages: 0 = preparation, then one per real step; section headings only label the steps below them.
      const real = r.steps.map((step, i) => isSection(step) ? null : i + 1).filter(Boolean);
      const pages = real.length + 1, checked = new Set(s.checked);
      const page = s.step ? Math.max(1, real.findIndex(i => i >= s.step) + 1 || real.length) : 0;
      const factor = Number(s.portions) / Number(r.servings);
      const line = (i, idx) => {
        if (i.quantity == null) return `<span>${esc(i.name)}</span>`;
        const own = s.overrides?.[idx] != null, amount = `${pretty(qty(s, r, i, idx))}${i.unit ? ` ${esc(this.unitLabel ? this.unitLabel(i.unit) : i.unit)}` : ""}`;
        return `<span><button type="button" class="amt${own ? ' own' : ''}" data-amt="${idx}" aria-label="Menge von ${esc(i.name)} ändern: ${amount}">${amount}</button> ${esc(i.name)}${own ? ' <small class="adj">angepasst</small>' : ''}</span>`;
      };
      const prepRow = (i, idx) => {
        if (isIngredientSection(i)) return `<li class="section" role="presentation"><h4>${esc(i.name.trim().slice(0, -1))}</h4></li>`;
        const missing = s.missing?.[idx] != null;
        return `<li class="${missing ? 'missing' : ''}"><label><input type="checkbox" data-tick="${idx}"${checked.has(idx) ? ' checked' : ''}>${line(i, idx)}</label>
          <button type="button" class="miss" data-miss="${idx}" aria-pressed="${missing}">${missing ? '🛒 Auf der Liste' : 'Fehlt'}</button></li>`;
      };
      const list = items => `<ul class="cook-list">${items.map(i => isIngredientSection(i)
        ? `<li class="section" role="presentation"><h4>${esc(i.name.trim().slice(0, -1))}</h4></li>` : `<li>${line(i, r.ingredients.indexOf(i))}</li>`).join('')}</ul>`;
      let body;
      if (page === 0) {
        body = `<p class="cook-kicker">Vorbereitung</p><h2>Zutaten bereitlegen</h2>
          ${r.note ? `<p class="cook-note">📝 <b>Notiz vom letzten Mal:</b> ${esc(r.note)}</p>` : ''}
          ${r.ingredients.length ? `<ul class="cook-list prep">${r.ingredients.map(prepRow).join('')}</ul>
          <p class="hint">„Fehlt“ setzt die Zutat mit der Menge auf die Einkaufsliste dieser Woche.</p>` : '<p>Keine Zutaten eingetragen.</p>'}`;
      } else {
        const raw = real[page - 1], step = r.steps[raw - 1];
        const heading = r.steps.slice(0, raw - 1).reverse().find(isSection);
        const used = this.stepIngredients(step, r.ingredients);
        // A suggested timer disappears while the same one runs for this step.
        const running = Object.values(this._cook?.timers || {}).filter(x => x.session_id === sessionId && x.step === page);
        const suggested = stepTimers(step).filter(x => !running.some(y => y.seconds === x.seconds));
        body = `<div class="cook-split"><div class="cook-main"><p class="cook-kicker">${heading ? `${esc(heading.trim().slice(0, -1))} · ` : ''}Schritt ${page} von ${pages - 1}</p>
          <p class="cook-step">${scaleStepText(step, factor)}</p>
          ${suggested.length ? `<div class="step-timers">${suggested.map(t => `<button type="button" class="timer-start" data-start="${t.seconds}">⏱ ${esc(t.label)} starten</button>`).join('')}</div>` : ''}</div>
          <aside class="cook-side">${used.length ? `<h3>Dafür brauchst du</h3>${list(used)}` : ''}
          <details class="cook-all"${used.length ? '' : ' open'}><summary>Alle Zutaten</summary>${list(r.ingredients)}</details></aside></div>`;
      }
      const last = page === pages - 1;
      const dishes = Object.values(this._cook?.sessions || {}).filter(d => this.data.recipes[d.recipe_id]).sort((a, b) => String(a.started).localeCompare(String(b.started)));
      dialog.dataset.size = SIZES[size];
      dialog.innerHTML = `<header class="cook-head"><div><small>Kochmodus</small><strong>${esc(r.name)}</strong></div>${this.portionHTML(Number(s.portions), this.cookBase(s, r))}
        <button type="button" class="cook-tool" data-size aria-label="Schriftgröße: ${SIZES[size]}" title="Schriftgröße">A<span>A</span></button>
        <button type="button" class="cook-tool" data-add-dish aria-label="Weiteres Gericht gleichzeitig kochen" title="Weiteres Gericht">🍲 +</button>
        <button type="button" class="cook-tool" data-add-timer aria-label="Eigenen Timer stellen" title="Eigener Timer">⏱ +</button>
        <button type="button" class="cook-close" data-cook-close aria-label="Kochmodus schließen, später weitermachen">✕</button></header>
        ${dishes.length > 1 ? `<nav class="cook-dishes" aria-label="Gerichte">${dishes.map(d => {
          const dr = this.data.recipes[d.recipe_id], steps = dr.steps.filter(x => !isSection(x)).length;
          return `<button type="button" data-dish="${esc(d.id)}" aria-current="${d.id === sessionId}">${esc(dr.name)} <small>${d.step ? `${Math.min(steps, dr.steps.slice(0, d.step).filter(x => !isSection(x)).length)}/${steps}` : 'Vorb.'}</small></button>`;
        }).join('')}</nav>` : ''}
        <div class="cook-progress" aria-hidden="true">${Array.from({length: pages}, (_, i) => `<span class="${i < page ? 'done' : i === page ? 'now' : ''}"></span>`).join('')}</div>
        ${this.timersHTML()}
        ${this._cookError ? `<p class="cook-error" role="alert">${esc(this._cookError)}</p>` : ''}
        <section class="cook-body" aria-live="polite">${body}</section>
        <footer class="cook-nav"><button type="button" data-cook-step="-1"${page ? '' : ' disabled'}>← Zurück</button>
        ${last ? '<button type="button" class="primary" data-cook-finish>Fertig ✓</button>' : `<button type="button" class="primary" data-cook-step="1">${page ? 'Nächster Schritt' : 'Los geht’s'} →</button>`}</footer>`;
      this._cookError = '';
      dialog.querySelectorAll('[data-portion]').forEach(b => b.onclick = () => {
        const base = this.cookBase(s, r);
        this._portions = Number(s.portions);
        this.setPortions(b.dataset.portion, base);
        send({portions: this._portions});
      });
      dialog.querySelectorAll('[data-tick]').forEach(b => b.onchange = () => {
        const next = new Set(current().checked), n = Number(b.dataset.tick);
        b.checked ? next.add(n) : next.delete(n);
        send({checked: [...next]}, false);
      });
      dialog.querySelectorAll('[data-miss]').forEach(b => b.onclick = () => {
        b.disabled = true;
        this.cookCall('missing', {session_id: sessionId, index: Number(b.dataset.miss), missing: b.getAttribute('aria-pressed') !== 'true'})
          .catch(err => { this._cookError = err.message; draw(); });
      });
      dialog.querySelectorAll('[data-amt]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); editAmount(Number(b.dataset.amt), b); });
      dialog.querySelectorAll('[data-cook-step]').forEach(b => b.onclick = () => go(Number(b.dataset.cookStep)));
      dialog.querySelectorAll('[data-start]').forEach(b => b.onclick = () => {
        b.disabled = true;
        const seconds = Number(b.dataset.start);
        this.cookCall('timer_start', {session_id: sessionId, seconds, label: `Schritt ${page}: ${durationLabel(seconds)}`, step: page})
          .catch(err => { this._cookError = err.message; draw(); });
      });
      dialog.querySelectorAll('[data-timer]').forEach(b => b.onclick = () => this.timerAction(b));
      dialog.querySelector('[data-add-timer]').onclick = () => addTimer();
      dialog.querySelector('[data-add-dish]').onclick = () => addDish();
      dialog.querySelector('[data-size]').onclick = () => {
        size = (size + 1) % SIZES.length;
        try { localStorage.setItem('essensplan-cook-size', SIZES[size]); } catch {}
        draw();
        dialog.querySelector('[data-size]')?.focus();
      };
      dialog.querySelectorAll('[data-dish]').forEach(b => b.onclick = () => { sessionId = b.dataset.dish; this._cookError = ''; draw(); });
      dialog.querySelector('[data-cook-close]').onclick = () => dialog.close();
      const finish = dialog.querySelector('[data-cook-finish]');
      if (finish) finish.onclick = () => this.openFinish(dialog, sessionId);
      dialog.querySelector('.cook-body').scrollTop = 0;
      this.cookTick();
    };
    const modal = (html, setup) => {
      // Small dialogs inside the cooking mode; while open, pushes do not redraw underneath.
      const box = document.createElement('dialog');
      box.className = 'amount-edit';
      box.innerHTML = html;
      editing = true;
      box.addEventListener('close', () => { box.remove(); editing = false; draw(); });
      dialog.append(box);
      box.showModal();
      setup(box);
    };
    const addTimer = () => modal(`<form method="dialog"><h3>Eigener Timer</h3>
        <label for="timer-minutes">Minuten</label><input id="timer-minutes" inputmode="decimal" autocomplete="off" value="10">
        <label for="timer-label">Name (optional)</label><input id="timer-label" maxlength="60" autocomplete="off" placeholder="z. B. Nudeln">
        <div class="amount-error" role="alert"></div>
        <div class="amount-actions"><button type="submit" class="primary">Starten</button><button type="button" data-cancel>Abbrechen</button></div></form>`, box => {
      const minutes = box.querySelector('#timer-minutes');
      minutes.select();
      box.querySelector('[data-cancel]').onclick = () => box.close();
      box.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        const seconds = Math.round(Number(minutes.value.replace(',', '.')) * 60);
        if (!Number.isFinite(seconds) || seconds < 1 || seconds > 86400) { box.querySelector('.amount-error').textContent = 'Bitte 0,1 bis 1440 Minuten eingeben.'; return; }
        try {
          await this.cookCall('timer_start', {session_id: sessionId, seconds, label: box.querySelector('#timer-label').value.trim() || durationLabel(seconds)});
          box.close();
        } catch (err) { box.querySelector('.amount-error').textContent = err.message; }
      };
    });
    const editAmount = (idx, trigger) => {
      const s = current(), r = recipe(), i = r.ingredients[idx], now = qty(s, r, i, idx), own = s.overrides?.[idx] != null;
      modal(`<form method="dialog"><h3>Wie viel ${esc(i.name)} hast du?</h3>
        <label for="amount-input">Vorhandene Menge${i.unit ? ` in ${esc(i.unit)}` : ''}</label>
        <input id="amount-input" inputmode="decimal" autocomplete="off" value="${esc(pretty(now))}">
        <p class="hint">Laut Rezept gerade ${esc(pretty(now))} ${esc(i.unit)}. Gilt nur für diesen Kochmodus.</p>
        <div class="amount-error" role="alert"></div>
        <div class="amount-actions"><button type="button" class="primary" data-scale>Rest anpassen</button><button type="button" data-only>Nur diese Zutat</button></div>
        <div class="amount-actions">${own ? '<button type="button" data-undo>Zurücksetzen</button>' : ''}<button type="button" data-cancel>Abbrechen</button></div></form>`, box => {
        const input = box.querySelector('input');
        input.select();
        const read = () => {
          const v = Number(String(input.value).trim().replace(/\s/g, '').replace(',', '.'));
          if (!Number.isFinite(v) || v <= 0 || v > 1000000) { box.querySelector('.amount-error').textContent = 'Bitte eine Menge größer als 0 eingeben.'; input.focus(); return null; }
          return Number(v.toFixed(3));
        };
        const overrides = {...(s.overrides || {})};
        const done = payload => { box.close(); send(payload); trigger.isConnected && trigger.focus(); };
        box.querySelector('[data-scale]').onclick = () => {
          const v = read(); if (v == null) return;
          // Scale everything by the share that is available; other own amounts stay as entered.
          delete overrides[idx];
          const base = Number(i.quantity) * Number(s.portions) / Number(r.servings);
          done({overrides, portions: Math.min(100, Math.max(0.1, Number((Number(s.portions) * v / base).toFixed(3))))});
        };
        box.querySelector('[data-only]').onclick = () => { const v = read(); if (v == null) return; overrides[idx] = String(v); done({overrides}); };
        box.querySelector('[data-undo]')?.addEventListener('click', () => { delete overrides[idx]; done({overrides}); });
        box.querySelector('[data-cancel]').onclick = () => box.close();
        box.querySelector('form').onsubmit = e => { e.preventDefault(); box.querySelector('[data-scale]').click(); };
      });
    };
    const go = d => {
      const s = current(), r = recipe(); if (!s || !r) return;
      const real = r.steps.map((step, i) => isSection(step) ? null : i + 1).filter(Boolean);
      const page = s.step ? Math.max(1, real.findIndex(i => i >= s.step) + 1 || real.length) : 0;
      const target = Math.min(real.length, Math.max(0, page + d));
      const next = target ? real[target - 1] : 0;
      if (next !== s.step) send({step: next});
    };
    const addDish = () => {
      // Mealprep: cook another dish at the same time; today's planned dishes come first.
      const busy = new Set(Object.values(this._cook?.sessions || {}).map(d => `${d.recipe_id}|${d.date}|${d.slot}`));
      const today = this.mealsFor(this.data.today).map((m, slot) => m && !m.prepared_from && this.data.recipes[m.recipe_id]
        ? {r: this.data.recipes[m.recipe_id], date: this.data.today, slot} : null).filter(x => x && !busy.has(`${x.r.id}|${x.date}|${x.slot}`));
      modal(`<form method="dialog"><h3>Weiteres Gericht</h3>
        ${today.length ? `<p class="hint">Heute geplant</p><div class="dish-list">${today.map(x => `<button type="button" data-pick="${esc(x.r.id)}" data-date="${esc(x.date)}" data-slot="${x.slot}">${esc(x.r.name)}</button>`).join('')}</div>` : ''}
        <label for="dish-search">Rezept suchen</label><input id="dish-search" type="search" autocomplete="off" placeholder="z. B. Reis">
        <div class="dish-list" data-results></div><div class="amount-error" role="alert"></div>
        <div class="amount-actions"><button type="button" data-cancel>Abbrechen</button></div></form>`, box => {
        const search = box.querySelector('#dish-search'), results = box.querySelector('[data-results]');
        const update = () => {
          const words = search.value.toLocaleLowerCase('de').trim().split(/\s+/).filter(Boolean);
          const found = Object.values(this.data.recipes).filter(r => words.length && words.every(w => r.name.toLocaleLowerCase('de').includes(w)))
            .sort((a, b) => a.name.localeCompare(b.name, 'de')).slice(0, 8);
          results.innerHTML = found.map(r => `<button type="button" data-pick="${esc(r.id)}">${esc(r.name)}</button>`).join('') || (words.length ? '<p class="hint">Kein Rezept gefunden.</p>' : '');
        };
        search.oninput = update;
        box.querySelector('[data-cancel]').onclick = () => box.close();
        box.addEventListener('click', async e => {
          const b = e.target.closest('[data-pick]'); if (!b) return;
          b.disabled = true;
          const planned = b.dataset.date ? {date: b.dataset.date, slot: Number(b.dataset.slot)} : {};
          try { sessionId = await this.cookCall('start', {recipe_id: b.dataset.pick, ...planned}); box.close(); }
          catch (err) { box.querySelector('.amount-error').textContent = err.message; b.disabled = false; }
        });
        search.focus();
      });
    };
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
      this._cookRedraw = null;
      this.cookSound(false);
      dialog.remove();
      // The session stays in Home Assistant; the banner offers to continue.
      const s = current();
      if (s) this._portions = Number(s.portions);
      if (!this.shadowRoot.querySelector('dialog')) this.render();
      this.shadowRoot.querySelector('[data-cook]')?.focus();
    });
    this._cookRedraw = draw;
    this.shadowRoot.append(dialog);
    draw();
    dialog.showModal();
    document.addEventListener('visibilitychange', onVisible);
    wake();
  },
  cookBase(s, r) {
    if (s.date == null) return Number(r.servings);
    const meal = this.mealsFor(s.date)[s.slot];
    return Number(meal?.cook_servings || meal?.servings || r.servings);
  },
  openFinish(cookDialog, sessionId) {
    // Wrap up: rating, a note for next time, a photo, cooked mark and leftovers in one place.
    const s = this._cook.sessions[sessionId], r = this.data.recipes[s.recipe_id];
    const meal = s.date != null ? this.mealsFor(s.date)[s.slot] : null;
    const planned = meal && meal.recipe_id === r.id && !meal.prepared_from;
    const spare = planned && !meal.cook_servings ? Number((Number(s.portions) - Number(meal.servings)).toFixed(3)) : 0;
    const box = document.createElement('dialog');
    box.className = 'amount-edit finish';
    box.innerHTML = `<form method="dialog"><h3>Guten Appetit! 🍽️</h3>
      <fieldset class="stars"><legend>Wie war’s?</legend>${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="rating" value="${n}"${r.rating === n ? ' checked' : ''}><span aria-hidden="true">★</span><span class="sr">${n} von 5</span></label>`).join('')}</fieldset>
      <label for="finish-note">Notiz fürs nächste Mal</label><textarea id="finish-note" maxlength="2000" placeholder="z. B. weniger Salz, 5 Minuten länger backen">${esc(r.note || '')}</textarea>
      <label for="finish-photo">${r.image ? 'Neues Foto als Rezeptbild (optional)' : 'Foto vom Ergebnis als Rezeptbild (optional)'}</label>
      <input id="finish-photo" type="file" accept="image/*" capture="environment">
      ${planned && !meal.cooked ? '<label class="check-line"><input type="checkbox" id="finish-cooked" checked> Im Plan als gekocht markieren</label>' : ''}
      ${spare > 0 ? `<label class="check-line"><input type="checkbox" id="finish-leftovers" checked> ${pretty(spare)} Portionen übrig – Reste einplanen</label>` : ''}
      <p class="amount-error" role="alert"></p>
      <div class="amount-actions"><button type="submit" class="primary">Fertig</button><button type="button" data-cancel>Zurück zum Rezept</button></div></form>`;
    cookDialog.append(box);
    box.addEventListener('close', () => box.remove());
    box.querySelector('[data-cancel]').onclick = () => box.close();
    box.showModal();
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const submit = box.querySelector('[type=submit]'), error = box.querySelector('.amount-error');
      submit.disabled = true;
      try {
        const feedback = {id: r.id, note: box.querySelector('#finish-note').value, cooked: true};
        const rating = box.querySelector('[name=rating]:checked');
        if (rating) feedback.rating = Number(rating.value);
        const file = box.querySelector('#finish-photo').files[0];
        if (file) { error.textContent = 'Foto wird hochgeladen …'; feedback.image = await this.uploadImage(await prepareRecipeImage(file, 20)); }
        // Saved directly: change() would redraw the card and close this dialog midway.
        const save = async (operation, payload) => { this.data = await this._hass.callWS({type: 'essensplan/change', operation, payload, revision: this.data.revision}); };
        await save('recipe_feedback', feedback);
        if (box.querySelector('#finish-cooked')?.checked) await save('mark_cooked', {date: s.date, slot: s.slot, cooked: true});
        const leftovers = box.querySelector('#finish-leftovers')?.checked;
        await this.cookCall('end', {session_id: sessionId}).catch(() => {});
        box.close(); cookDialog.close();
        const next = Object.values(this._cook?.sessions || {}).find(d => this.data.recipes[d.recipe_id]);
        if (next && !leftovers) { this.openCookMode(null, next.id); return; }
        if (leftovers) { this._cookPrefill = Number(s.portions); this.openRecipeDialog(r.id, null, true, {date: s.date, slot: s.slot}, true); this._cookPrefill = undefined; }
      } catch (err) { error.textContent = err.message || String(err); submit.disabled = false; }
    };
  }
};
