/* Shopping list view and amounts for unmeasured ingredients. Mixed into the card class. */
import {esc, offsetDay, monday, labelDate, unitOptions} from './util.mjs';

// Order of the sections, the way through a supermarket; matches SECTIONS in sections.py.
export const SECTIONS = ['Obst & Gemüse', 'Brot & Backwaren', 'Fleisch & Fisch', 'Kühlregal', 'Nudeln, Reis & Vorrat',
  'Konserven & Soßen', 'Gewürze & Öl', 'Tiefkühl', 'Sonstiges'];

export const shoppingMethods = {
  shoppingHTML() {
    const week = this.data.shopping_week || monday(this.data.today), current = monday(this.data.today);
    const title = week === current ? 'Diese Woche' : week === offsetDay(current,7) ? 'Nächste Woche' : 'Einkaufswoche';
    return `<h2>Einkaufsliste</h2><div class="row shopping-week"><button type="button" data-shopping-shift="-7" aria-label="Vorherige Einkaufswoche"${week<=current?' disabled':''}>←</button>
      <p><strong>${title}</strong><br><span class="muted">${esc(labelDate(week))} – ${esc(labelDate(offsetDay(week,6)))}</span></p>
      <button type="button" data-shopping-shift="7" aria-label="Nächste Einkaufswoche">→</button></div>${this.shoppingListHTML() || '<p>Noch keine Zutaten. Plane Gerichte für diese Woche.</p>'}<p class="hint">Ergänzte Mengen gelten nur für diese Einkaufswoche. Geänderte Mengen werden wieder offen. Die Liste wechselt nur über die Pfeile; am Montag rückt eine vergangene Woche von selbst weiter.</p>`;
  },
  // Grouped by supermarket section; checked items wait at the end, folded away.
  shoppingListHTML() {
    const row=i=>`<div class="row"><label class="check ${i.completed?'done':''}" style="flex:1"><input type="checkbox" data-check="${i.uid}" ${i.completed?'checked':''}><span>${esc(i.summary)}</span></label>${i.amount_key?`<button type="button" data-amount="${esc(i.amount_key)}">${i.amount?'Menge ändern':'Menge ergänzen'}</button>`:''}</div>`;
    const items=this.data.shopping, open=items.filter(i=>!i.completed), done=items.filter(i=>i.completed);
    const section=i=>i.section||'Sonstiges';
    const order=[...new Set([...SECTIONS, ...open.map(section)])];
    return order.map(name=>{
      const list=open.filter(i=>section(i)===name);
      return list.length?`<h3 class="shop-section">${esc(name)} <small>${list.length}</small></h3>${list.map(row).join('')}`:'';
    }).join('')+(done.length?`<details class="shop-done"${this._showDone?' open':''}><summary>Erledigt (${done.length})</summary>${done.map(row).join('')}</details>`:'');
  },
  shoppingAmount(key, trigger) {
    const item=this.data.shopping.find(i=>i.amount_key===key);
    if (!item || this._saving) return;
    const revision=this.data.revision;
    const dialog=this.makeDialog({labelledBy:'amount-title',trigger,replace:null,html:`<h2 id="amount-title">${esc(item.ingredient)}</h2><form><p class="hint">Nur für diese Einkaufswoche. Leer lassen setzt die Menge zurück.</p>
      <label>Menge<input id="shopping-quantity" inputmode="decimal" value="${esc(item.amount?.quantity ?? '')}"></label>
      <label>Einheit<select id="shopping-unit">${unitOptions(item.amount?.unit)}</select></label>
      <p role="alert"></p><div class="actions"><button class="primary" type="submit">Speichern</button><button type="button" data-close>Abbrechen</button></div></form>`});
    dialog.querySelector('form').onsubmit=async event=>{
      event.preventDefault();
      if (await this.change('shopping_amount',{key,quantity:dialog.querySelector('#shopping-quantity').value.trim(),
        unit:dialog.querySelector('#shopping-unit').value},revision)) return;
      dialog.querySelector('[role=alert]').textContent=this._error;
    };
    dialog.showModal();
  }
};
