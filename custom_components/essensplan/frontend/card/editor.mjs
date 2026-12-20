/* The recipe editor: form, ingredient rows, screenshot import, recipe image and saving. Mixed into the card class. */
import {asset, esc, prepareRecipeImage, unitOptions} from './util.mjs';

export const editorMethods = {
  clearOcrPreview() {
    this._ocrAbort?.abort();
    this._ocrAbort=null;
    for (const url of this._ocrPreviewUrls || []) URL.revokeObjectURL(url);
    this._ocrPreviewUrls=[];
  },
  clearImagePreview() {
    if (this._imagePreviewUrl) URL.revokeObjectURL(this._imagePreviewUrl);
    this._imagePreviewUrl=null;
  },
  async uploadImage(blob) {
    const form = new FormData();
    form.append('file',blob,'rezeptbild.jpg');
    const response = await this._hass.fetchWithAuth('/api/image/upload',{method:'POST',body:form});
    if (response.status === 413) throw new Error('Das Bild ist für den Upload zu groß.');
    if (response.status === 401 || response.status === 403) throw new Error('Der Bildupload ist nicht erlaubt. Bitte erneut in Home Assistant anmelden.');
    if (!response.ok) throw new Error('Das Bild konnte nicht hochgeladen werden. Bitte erneut versuchen.');
    const uploaded=await response.json();
    if (!/^[0-9a-f]{32}$/.test(uploaded.id || '')) throw new Error('Home Assistant hat den Bildupload nicht bestätigt.');
    return `/api/image/serve/${uploaded.id}/original`;
  },
  editor(id) {
    this.clearOcrPreview();
    this.clearImagePreview();
    const r = this.data.recipes[id] || {name:'',servings:4,image:'',ingredients:[],steps:[]};
    this._editId = id || null;
    this._editRevision = this.data.revision;
    this.shadowRoot.querySelector('ha-card').innerHTML = this.editorHTML(r, id);
    const form=this.shadowRoot.querySelector('form');
    const field=key=>this.shadowRoot.querySelector(`#${key}`);
    // State shared by the parts of the editor; saving locks all of them.
    const ed={id, r, form, field, ingredients:field('ingredients'), addIngredient:field('add-ingredient'),
      saving:false, image:{path:r.image, pending:null, preparing:false, selection:0}};
    this.bindTagSuggestions(field('tags'),field('tag-suggestions'));
    this.bindIngredientRows(ed);
    this.bindScreenshotImport(ed);
    this.bindRecipeImage(ed);
    this.bindRecipeSave(ed);
  },
  editorHTML(r, id) {
    return `<h2>${id?'Rezept bearbeiten':'Neues Rezept'}</h2><div id="error" role="alert"></div><form>
      <div class="actions"><button type="button" id="choose-screenshot">Rezept aus Screenshots</button></div>
      <input id="recipe-screenshot" type="file" multiple accept="image/png,image/jpeg,image/webp" aria-label="Bis zu drei Rezept-Screenshots auswählen" hidden>
      <div id="ocr-order" hidden><p class="hint">Sortiere die Bilder in Lesereihenfolge.</p><ol id="ocr-files"></ol>
        <button type="button" id="ocr-read">Screenshots lesen</button><button type="button" id="ocr-clear-files">Auswahl verwerfen</button></div>
      <p class="hint" id="ocr-status" role="status"></p>
      <div id="ocr-review" hidden>
        <div id="ocr-ingredients-panel"><div class="ocr-columns"><div id="ocr-ingredient-images"><img id="ocr-preview" hidden alt="Ausschnitt der Zutatenliste"></div>
          <div><label for="ocr-text">Erkannte Zutaten · eine pro Zeile</label><textarea id="ocr-text"></textarea>
          <ul id="ocr-flags" class="hint" aria-live="polite" hidden></ul><p id="ocr-diff" class="hint"></p></div></div></div>
        <div id="ocr-steps-panel"><div class="ocr-columns"><div id="ocr-step-images"></div>
          <div><label for="ocr-steps">Erkannte Zubereitung · ein Schritt pro Zeile</label><textarea id="ocr-steps"></textarea>
          <p id="ocr-step-hint" class="hint" hidden></p></div></div></div>
        <div class="actions"><button type="button" id="apply-ocr">Neue Zutaten hinzufügen</button>
          <button type="button" id="apply-ocr-steps">Zubereitung ergänzen</button>
          <button type="button" id="apply-ocr-both">Beides übernehmen</button>
          <button type="button" id="cancel-ocr">Vorschau verwerfen</button></div>
        <p class="hint">Vorhandene Zutaten und Zubereitungsschritte bleiben erhalten.</p></div>
      <label for="name">Rezeptname</label><input id="name" required maxlength="200" value="${esc(r.name)}">
      <label for="servings">Portionen im Grundrezept</label><input id="servings" type="number" min="0.1" max="100" step="0.1" required value="${esc(r.servings)}">
      <label for="minutes">Zubereitungsdauer in Minuten (optional)</label><input id="minutes" type="number" min="1" max="1440" step="1" value="${esc(r.minutes ?? '')}">
      ${(this.data.categories||[]).length?`<label for="category">Kategorie</label><select id="category"><option value="">Keine Kategorie</option>
        ${this.data.categories.map(c=>`<option ${r.category===c?'selected':''}>${esc(c)}</option>`).join('')}</select>`:''}
      <label for="tags">Tags · mit Komma trennen (optional)</label><input id="tags" maxlength="400" autocomplete="off" placeholder="z. B. Kinder, Grillen" value="${esc((r.tags||[]).join(', '))}">
      <div class="tag-suggestions" id="tag-suggestions"></div>
      ${this._editId&&this.data.auto_tags?.[this._editId]?.length?`<p class="hint">Automatisch: ${esc(this.data.auto_tags[this._editId].join(', '))}</p>`:''}
      <label for="image-file">Rezeptbild (optional)</label><input id="image-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
      <img id="image-preview" class="image-preview" alt="Vorschau des Rezeptbilds" ${r.image?`src="${esc(r.image)}"`:'hidden'}>
      <div class="actions"><button type="button" id="choose-image">Bild auswählen</button><button type="button" id="remove-image" ${r.image?'':'hidden'}>Bild entfernen</button></div>
      <p class="hint" id="image-status" role="status">${r.image?'Rezeptbild gespeichert.':'Noch kein Bild ausgewählt.'}</p>
      <fieldset class="ingredients-field"><legend>Zutaten</legend>
      <p class="hint">Menge und Einheit sind optional. Bei Dezimalmengen geht Komma oder Punkt. Eine Zeile ohne Menge, die mit Doppelpunkt endet (z. B. „Für die Soße:“), wird zur Abschnittsüberschrift.</p>
      <div id="ingredients"></div><button type="button" id="add-ingredient">+ Zutat hinzufügen</button></fieldset>
      <label for="steps">Zubereitung · ein Schritt pro Zeile; „Für die Soße:“ als eigene Zeile beginnt einen Abschnitt</label><textarea id="steps">${esc(r.steps.join('\n'))}</textarea><div class="actions spacer"><button class="primary" type="submit">Rezept speichern</button><button type="button" id="cancel">Abbrechen</button>${id&&this.data.recipes[id]?'<button type="button" class="danger" id="delete-recipe">Rezept löschen</button>':''}</div></form>`;
  },
  // One row per ingredient; Enter moves on or adds a row, at most 100 rows.
  bindIngredientRows(ed) {
    const {ingredients, addIngredient}=ed;
    const appendIngredient=(item={}, focus=false)=>{
      if (ingredients.childElementCount >= 100) return;
      const row=document.createElement('div');
      row.className='ingredient-row';
      const currentUnit=item.unit === 'stk' ? 'stück' : item.unit || '';
      row.innerHTML=`<label class="ingredient-name">Zutat<input data-name maxlength="200" placeholder="z. B. Paprika" value="${esc(item.name ?? '')}"></label>
        <label>Menge<input data-quantity inputmode="decimal" placeholder="z. B. 2" value="${esc(item.quantity ?? '')}"></label>
        <label>Einheit<select data-unit>${unitOptions(currentUnit)}</select></label>
        <button type="button" data-remove aria-label="Zutat entfernen" title="Zutat entfernen">×</button>`;
      const name=row.querySelector('[data-name]');
      row.querySelector('[data-remove]').onclick=()=>{
        const next=row.nextElementSibling || row.previousElementSibling;
        row.remove();
        addIngredient.disabled=false;
        (next?.querySelector('[data-name]') || addIngredient).focus();
      };
      row.onkeydown=event=>{
        if (event.key !== 'Enter' || event.isComposing || !event.target.matches('input')) return;
        event.preventDefault();
        if (name.value.trim()) {
          if (row.nextElementSibling) row.nextElementSibling.querySelector('[data-name]').focus();
          else ed.appendIngredient({},true);
        } else name.focus();
      };
      ingredients.append(row);
      addIngredient.disabled=ingredients.childElementCount >= 100;
      if (focus) name.focus();
    };
    ed.appendIngredient=appendIngredient;
    (ed.r.ingredients.length ? ed.r.ingredients : [{}]).forEach(item=>appendIngredient(item));
    addIngredient.onclick=()=>appendIngredient({},true);
  },
  // Up to three screenshots, read locally; the result is reviewed before anything is added.
  bindScreenshotImport(ed) {
    const {form, field, ingredients}=ed;
    const screenshot=field('recipe-screenshot'), choose=field('choose-screenshot'), status=field('ocr-status');
    const review=field('ocr-review'), raw=field('ocr-text');
    const crop=field('ocr-preview'), flagsList=field('ocr-flags'), stepsDraft=field('ocr-steps');
    const order=field('ocr-order'), fileList=field('ocr-files');
    let ocr, flags=[], files=[];
    const resetReview=()=>{
      review.hidden=true;
      raw.value=stepsDraft.value='';
      flags=[];
      crop.removeAttribute('src');
      crop.hidden=true;
      field('ocr-ingredient-images').replaceChildren(crop);
      field('ocr-step-images').replaceChildren();
      this.clearOcrPreview();
    };
    const ingredientKey=name=>name.normalize('NFKC').toLocaleLowerCase('de').trim().replace(/\s+/g,' ');
    const previewItems=()=>{
      const lines=raw.value.slice(0,16000).split(/\r?\n/).map(line=>line.trim());
      const warnings=[...new Set([...flags.filter(line=>lines.includes(line)),...lines.filter(ocr?.uncertainAmount || (()=>false))])];
      flagsList.replaceChildren(...warnings.map(line=>{const li=document.createElement('li');li.textContent='Bitte prüfen: '+line;return li;}));
      flagsList.hidden=!warnings.length;
      const known=new Set([...ingredients.querySelectorAll('[data-name]')].map(input=>ingredientKey(input.value)));
      const added=[], skipped=[];
      for (const item of ocr?.parseIngredientLines(raw.value.slice(0,16000)) || []) {
        const key=ingredientKey(item.name);
        if (known.has(key)) skipped.push(item.name);
        else {known.add(key);added.push(item);}
      }
      field('ocr-diff').textContent=`${added.length} neu${skipped.length ? ` · übersprungen: ${skipped.join(', ')}` : ''}`;
      return added;
    };
    raw.oninput=previewItems;
    ingredients.addEventListener('input',()=>{if(!review.hidden) previewItems();});
    choose.onclick=()=>screenshot.click();
    const renderOrder=(focusIndex, direction)=>{
      order.hidden=!files.length;
      fileList.replaceChildren(...files.map((file,index)=>{
        const li=document.createElement('li');
        li.textContent=file.name+' ';
        for (const move of [-1,1]) {
          const button=document.createElement('button');
          button.type='button';
          button.textContent=move<0?'↑':'↓';
          button.setAttribute('aria-label',`Bild ${index+1} nach ${move<0?'oben':'unten'}`);
          const target=index+move;
          button.disabled=target<0 || target>=files.length;
          button.onclick=()=>{
            [files[index],files[target]]=[files[target],files[index]];
            renderOrder(target,move);
          };
          li.append(button);
        }
        return li;
      }));
      if (focusIndex!=null) {
        const buttons=[...fileList.children[focusIndex].querySelectorAll('button:not(:disabled)')];
        (buttons[direction>0?buttons.length-1:0] || field('ocr-read')).focus();
      }
    };
    const recognize=async()=>{
      if (!files.length || ed.saving) return;
      const selected=files;
      files=[];
      renderOrder();
      resetReview();
      const controller=new AbortController();
      this._ocrAbort=controller;
      const active=()=>form.isConnected && !controller.signal.aborted;
      choose.disabled=true;
      status.textContent='Screenshots werden lokal gelesen …';
      try {
        ocr=await import(asset('recipe-ocr.mjs'));
        const result=await ocr.recognizeRecipe(selected,(page,progress)=>{
          if (active()) status.textContent=`Bild ${page} von ${selected.length} wird lokal gelesen … ${progress} %`;
        },controller.signal);
        if (!active()) return;
        if (!result.lines.length && !result.steps.length) {
          throw new Error('Keine Zutaten oder Zubereitung erkannt. Wähle möglichst einen Ausschnitt mit der passenden Überschrift.');
        }
        flags=result.uncertain;
        for (const {kind,index,preview} of result.previews) {
          const image=kind==='ingredients' && crop.hidden?crop:document.createElement('img');
          image.alt=`${kind==='ingredients'?'Zutaten':'Zubereitung'} · Bild ${index+1}`;
          const url=URL.createObjectURL(preview);
          this._ocrPreviewUrls.push(url);
          image.src=url;
          image.hidden=false;
          field(kind==='ingredients'?'ocr-ingredient-images':'ocr-step-images').append(image);
        }
        raw.value=result.lines.join('\n');
        stepsDraft.value=result.steps.join('\n');
        field('ocr-ingredients-panel').hidden=field('apply-ocr').hidden=!result.lines.length;
        field('ocr-steps-panel').hidden=field('apply-ocr-steps').hidden=!result.steps.length;
        field('apply-ocr-both').hidden=!(result.lines.length && result.steps.length);
        const hint=field('ocr-step-hint');
        hint.hidden=!result.uncertainSteps.length;
        hint.textContent=result.uncertainSteps.length?`Bitte prüfe diese Textstellen oder Fortsetzungen: ${[...new Set(result.uncertainSteps)].join(' · ')}`:'';
        review.hidden=false;
        previewItems();
        status.textContent=`${result.lines.length} Zutatenzeilen und ${result.steps.length} Schritte erkannt. Prüfe den Text vor dem Übernehmen.`;
      } catch (error) {
        if (active()) status.textContent=error.message || 'Screenshots konnten nicht gelesen werden.';
      } finally { if (active()) choose.disabled=false; }
    };
    screenshot.onchange=()=>{
      const selected=[...screenshot.files];
      screenshot.value='';
      if (!selected.length || ed.saving) return;
      resetReview();
      files=selected.length<=3?selected:[];
      renderOrder();
      if (!files.length) status.textContent='Wähle höchstens drei Screenshots auf einmal.';
      else if (files.length===1) recognize();
      else {status.textContent='';field('ocr-read').focus();}
    };
    field('ocr-read').onclick=recognize;
    field('ocr-clear-files').onclick=()=>{files=[];renderOrder();choose.focus();};
    field('cancel-ocr').onclick=()=>{resetReview();status.textContent='Vorschau verworfen.';choose.focus();};
    const apply=(withIngredients,withSteps)=>{
      if (!ocr || ed.saving) return;
      const editorSteps=field('steps');
      const current=editorSteps.value.split('\n').filter(line=>line.trim());
      const known=new Set(current.map(ingredientKey));
      const newSteps=withSteps?stepsDraft.value.split('\n').map(line=>line.trim()).filter(line=>
        line && !known.has(ingredientKey(line))):[];
      if (current.length+newSteps.length>100 || newSteps.some(step=>step.length>4000)) {
        status.textContent='Kürze die Vorschau. Ein Rezept erlaubt 100 Schritte mit je höchstens 4.000 Zeichen.';
        return;
      }
      const draft=withIngredients?previewItems():[];
      if (!draft.length && !newSteps.length) {
        status.textContent='Keine neuen Zutaten oder Schritte zum Übernehmen.';
        return;
      }
      if (draft.length) for (const row of [...ingredients.children]) {
        if (![...row.querySelectorAll('input,select')].some(el=>el.value.trim())) row.remove();
      }
      const added=draft.slice(0,100-ingredients.childElementCount);
      added.forEach(item=>ed.appendIngredient({...item,name:item.name.slice(0,200)}));
      if (newSteps.length) {
        const separator=editorSteps.value && !editorSteps.value.endsWith('\n')?'\n':'';
        editorSteps.value+=separator+newSteps.join('\n');
      }
      status.textContent=`${added.length} neue Zutaten und ${newSteps.length} Schritte übernommen.${added.length<draft.length?' Höchstens 100 Zutaten passen in ein Rezept.':''}`;
      resetReview();
      if (newSteps.length) editorSteps.focus();
      else ingredients.querySelector('[data-name]')?.focus();
    };
    field('apply-ocr').onclick=()=>apply(true,false);
    field('apply-ocr-steps').onclick=()=>apply(false,true);
    field('apply-ocr-both').onclick=()=>apply(true,true);
  },
  // The recipe image is prepared locally and uploaded only when the recipe is saved.
  bindRecipeImage(ed) {
    const {form, field}=ed;
    const imageStatus=field('image-status'), preview=field('image-preview'), fileInput=field('image-file');
    const chooseImage=field('choose-image'), removeImage=field('remove-image'), saveButton=form.querySelector('[type=submit]');
    ed.busy=value=>{chooseImage.disabled=value;removeImage.disabled=value;saveButton.disabled=value;};
    const busy=ed.busy;
    chooseImage.onclick=()=>fileInput.click();
    fileInput.onchange=async()=>{
      const file=fileInput.files[0];
      if(!file || ed.saving) return;
      const token=++ed.image.selection;
      ed.image.preparing=true;busy(true);field('error').textContent='';imageStatus.textContent='Bild wird vorbereitet …';
      try {
        const blob=await prepareRecipeImage(file, this.config.image_max_mb);
        if(!form.isConnected || token!==ed.image.selection) return;
        this.clearImagePreview();ed.image.pending=blob;
        this._imagePreviewUrl=URL.createObjectURL(blob);
        preview.src=this._imagePreviewUrl;preview.hidden=false;removeImage.hidden=false;
        imageStatus.textContent='Bild ausgewählt · wird mit dem Rezept gespeichert.';
      } catch(err) {
        if(form.isConnected && token===ed.image.selection) {field('error').textContent=err.message || String(err);imageStatus.textContent='Bitte ein anderes Bild auswählen.';}
      } finally {
        if(form.isConnected && token===ed.image.selection) {ed.image.preparing=false;busy(false);fileInput.value='';}
      }
    };
    removeImage.onclick=()=>{
      ++ed.image.selection;ed.image.pending=null;ed.image.path='';this.clearImagePreview();
      preview.removeAttribute('src');preview.hidden=true;removeImage.hidden=true;
      imageStatus.textContent='Kein Bild ausgewählt. Änderung mit dem Rezept speichern.';
    };
  },
  // Cancel, delete (undo instead of a question), and saving: rows and tags are checked, a new image
  // is uploaded, then the recipe is saved; a failure keeps every input.
  bindRecipeSave(ed) {
    const {id, r, form, field, ingredients, addIngredient, busy}=ed;
    const imageStatus=field('image-status');
    field('cancel').onclick = ()=>this.render();
    const remove=field('delete-recipe');
    if (remove) remove.onclick=async()=>{
      // No question first: the notice that follows offers to undo it.
      if (await this.change('delete_recipe',{id},this._editRevision)) this.offerUndo(`„${r.name}“ gelöscht.`);
      else if (form.isConnected) field('error').textContent=this._error;
    };
    form.onsubmit = async e => {
      e.preventDefault();
      if(ed.image.preparing || ed.saving || this._saving) return;
      const value = key=>field(key).value;
      const items=[];
      for (const row of ingredients.children) {
        const name=row.querySelector('[data-name]'), quantity=row.querySelector('[data-quantity]'), unit=row.querySelector('[data-unit]');
        const item={name:name.value.trim(),quantity:quantity.value.trim(),unit:unit.value};
        if (!item.name && !item.quantity && !item.unit) continue;
        if (!item.name || (!item.quantity && item.unit)) {
          field('error').textContent=!item.name?'Bitte gib der Zutat einen Namen.':'Bitte gib eine Menge an oder wähle „Ohne Einheit“.';
          (item.name ? quantity : name).focus();
          return;
        }
        items.push(item);
      }
      const tags=this.parseTags(value('tags'));
      if (tags.length>12 || tags.some(tag=>tag.length>30)) {
        field('error').textContent='Höchstens 12 Tags mit je bis zu 30 Zeichen.'; field('tags').focus(); return;
      }
      const payload = {name:value('name'),servings:value('servings'),minutes:value('minutes') ? Number(value('minutes')) : null,image:ed.image.path,
        category:field('category')?.value||'',tags,
        ingredients:items,
        steps:value('steps').split('\n').filter(s=>s.trim())};
      if (this._editId) payload.id=this._editId;
      ed.saving=true;busy(true);field('cancel').disabled=true;
      form.querySelectorAll('input,textarea,select,[data-remove],#add-ingredient').forEach(input=>{input.disabled=true;});
      try {
        if(ed.image.pending) {
          imageStatus.textContent='Bild wird hochgeladen …';
          ed.image.path=await this.uploadImage(ed.image.pending);ed.image.pending=null;payload.image=ed.image.path;
          imageStatus.textContent='Bild hochgeladen · Rezept wird gespeichert …';
        }
        if(!await this.change('save_recipe',payload,this._editRevision) && form.isConnected) {
          imageStatus.textContent='Rezept noch nicht gespeichert. Deine Eingaben bleiben erhalten.';
        }
      } catch(err) {if(form.isConnected) {
        field('error').textContent=err.message || String(err);
        imageStatus.textContent='Bild noch nicht gespeichert. Du kannst es erneut versuchen.';
      }}
      finally {
        ed.saving=false;
        if(form.isConnected) {
          busy(false);field('cancel').disabled=false;
          form.querySelectorAll('input,textarea,select,[data-remove]').forEach(input=>{input.disabled=false;});
          addIngredient.disabled=ingredients.childElementCount >= 100;
        }
      }
    };
  },
};
