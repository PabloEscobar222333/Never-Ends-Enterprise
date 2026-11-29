// Multi-step radiator form: 1) details, 2) fitment, 3) photos. Each step is checked before moving on.
// (The shop sells radiators only, so the original 'part or accessory' step is skipped: every product is stored as 'parts'.)
// The same form edits an existing product (with Delete).
import { apiRequest } from '../../api.js';
import { loadSettings } from '../../state.js';
import { icon } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/escape.js';
import { productPath, imgUrl } from '../../lib/format.js';
import { compressImage, dataUrlBytes } from '../../lib/image-compress.js';
import { makeOptions, modelOptions } from '../../components/vehicle-search.js';
import { showToast } from '../../components/toast.js';
import { navigate } from '../../router.js';

const STEPS = ['Type', 'Details', 'Fitment', 'Photos']; // step 0 (type) is not shown
const MAX_PHOTOS = 5;
const FIT_HINTS = {
  specific: 'Add each car brand and model this radiator fits.',
  universal: 'Shown to customers as "Universal fit — suitable for most cars".',
  none: 'No vehicles listed. Customers are asked to send their car details on WhatsApp so you can check.',
};
const MAX_BYTES = 2 * 1024 * 1024;

export async function renderForm(ui, id) {
  ui.setTitle(id ? 'Edit radiator' : 'Add radiator');
  ui.actions.innerHTML = `<a class="btn btn-ghost" href="/dashboard/products" aria-label="All products">${icon('arrow-left')} <span>All products</span></a>`;

  const settings = await loadSettings();
  const tax = settings.vehicle_taxonomy || {};
  let p = {
    main_type: 'parts', name: '', brand: '', category: '', part_number: '', condition: 'New', price: '', stock: 'In Stock',
    status: 'Live', featured: false, description: '', fit_mode: 'specific', compatibility: [], images: [],
  };
  if (id) {
    try {
      const data = await apiRequest(`/owner/products/${id}`);
      p = { ...p, ...data, price: String(data.price), fit_mode: data.compatibility_text === 'Universal Fit' ? 'universal' : data.compatibility_text === 'N/A' ? 'none' : 'specific', images: data.images.map((src) => ({ src })) };
    } catch (err) {
      ui.content.innerHTML = `<div class="panel"><p class="field-error">${escapeHtml(err.message)}</p><a class="btn btn-black" href="/dashboard/products">Back</a></div>`;
      return;
    }
  }
  let step = 1;
  let saving = false;

  const root = ui.content;
  root.innerHTML = `
    <ol class="stepper" aria-label="Steps" style="grid-template-columns:repeat(3,1fr)">${STEPS.slice(1).map((s, i) => `<li data-step-ind="${i + 1}">${i + 1}. ${s}</li>`).join('')}</ol>
    <form class="panel" data-form novalidate></form>`;
  const form = root.querySelector('[data-form]');

  const paintStepper = () => {
    root.querySelectorAll('[data-step-ind]').forEach((li) => {
      const n = Number(li.dataset.stepInd);
      li.classList.toggle('is-done', n < step);
      if (n === step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  };

  const nav = () => `
    <p class="field-error" data-error role="alert"></p>
    <div class="form-nav">
      <div style="display:flex;gap:8px">
        ${step > 1 ? `<button type="button" class="btn btn-outline" data-prev>${icon('chev-left')} Back</button>` : ''}
        ${id ? `<button type="button" class="btn btn-ghost" data-delete style="color:var(--danger)">${icon('trash')} Delete</button>` : ''}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${id && step < 3 ? '<button type="button" class="btn btn-outline" data-save>Save now</button>' : ''}
        ${step < 3 ? `<button type="submit" class="btn btn-black btn-dot">Next <span class="dot">${icon('chev-right')}</span></button>`
          : `<button type="submit" class="btn btn-green btn-lg">${icon('check')} ${id ? 'Save changes' : 'Publish radiator'}</button>`}
      </div>
    </div>`;

  const steps = [
    () => '', // step 0 (part or accessory) is not used: every product is a radiator
    () => {
      const cats = settings.part_categories || [];
      return `
      <h2>Radiator details</h2>
      <div class="form-grid cols-2">
        <div class="field span-2"><label for="pf-name">Radiator name *</label>
          <input id="pf-name" name="name" class="input" maxlength="255" required value="${escapeHtml(p.name)}" placeholder="e.g. Toyota Corolla Radiator (Automatic)" /></div>
        <div class="field ac-field"><label for="pf-brand">Car brand</label>
          <input id="pf-brand" name="brand" class="input" maxlength="100" value="${escapeHtml(p.brand || '')}" placeholder="Start typing, e.g. Toyota"
            autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="pf-brand-list" />
          <ul class="autocomplete brand-suggest" id="pf-brand-list" role="listbox" aria-label="Car brands" hidden></ul>
          <p class="field-error" id="pf-brand-err" data-field-error="brand" role="alert" hidden></p></div>
        <div class="field"><label for="pf-cat">Vehicle type *</label>
          <select id="pf-cat" name="category" class="select" required>
            <option value="">Choose a vehicle type</option>
            ${[...new Set([...cats, p.category].filter(Boolean))].map((c) => `<option ${c === p.category ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
          </select></div>
        <div class="field"><label for="pf-part">Part number</label>
          <input id="pf-part" name="part_number" class="input" maxlength="100" value="${escapeHtml(p.part_number || '')}" placeholder="Optional" /></div>
        <div class="field"><label for="pf-price">Price (₵) *</label>
          <input id="pf-price" name="price" class="input" type="number" inputmode="decimal" min="0" step="0.01" required value="${escapeHtml(p.price)}" placeholder="0.00" /></div>
        <fieldset class="field"><legend class="field-label">Condition</legend>
          <div class="segmented">${['New', 'Used', 'Refurbished'].map((c) => `<label><input type="radio" name="condition" value="${c}" ${p.condition === c ? 'checked' : ''} /><span>${c}</span></label>`).join('')}</div></fieldset>
        <fieldset class="field"><legend class="field-label">Stock</legend>
          <div class="segmented">${['In Stock', 'Out of Stock'].map((c) => `<label><input type="radio" name="stock" value="${c}" ${p.stock === c ? 'checked' : ''} /><span>${c}</span></label>`).join('')}</div></fieldset>
        <div class="field span-2"><label for="pf-desc">Description</label>
          <textarea id="pf-desc" name="description" class="textarea" maxlength="5000" rows="4" placeholder="Engine size, automatic or manual, core thickness, what's included (cap, drain plug)…">${escapeHtml(p.description || '')}</textarea></div>
        <label class="switch"><input type="checkbox" name="status_live" ${p.status === 'Live' ? 'checked' : ''} /> Show on the site (Live)</label>
        <label class="switch"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''} /> Featured on the home page</label>
      </div>`;
    },
    () => `
      <h2>Which cars does it fit?</h2>
      <fieldset class="field fit-mode"><legend class="sr-only">Fitment</legend>
        <div class="segmented">${[['specific', 'Specific cars'], ['universal', 'Universal fit'], ['none', 'None / N/A']].map(([v, l]) => `<label><input type="radio" name="fit_mode" value="${v}" ${p.fit_mode === v ? 'checked' : ''} /><span>${l}</span></label>`).join('')}</div>
        <p class="field-hint" data-fit-hint>${FIT_HINTS[p.fit_mode]}</p>
      </fieldset>
      <div data-fit-area ${p.fit_mode !== 'specific' ? 'hidden' : ''} style="display:grid;gap:14px">
        <div class="fit-builder">
          <div class="field"><label for="fb-make">Brand</label><select id="fb-make" class="select">${makeOptions(tax).replace('Any brand', 'Choose brand')}</select></div>
          <div class="field"><label for="fb-model">Model</label><select id="fb-model" class="select" disabled><option value="">Choose model</option></select></div>
          <div class="field"><label for="fb-from">From year</label><select id="fb-from" class="select" disabled><option value="">Any</option></select></div>
          <div class="field"><label for="fb-to">To year</label><select id="fb-to" class="select" disabled><option value="">Any</option></select></div>
          <button type="button" class="btn btn-black" data-add-fit>${icon('plus')} Add</button>
        </div>
        <div>
          <p class="field-label" style="margin-bottom:8px">Added vehicles (${p.compatibility.length})</p>
          <div class="tag-list" data-fit-tags>${fitTags()}</div>
        </div>
      </div>`,
    () => `
      <h2>Photos <span class="muted" style="font-size:var(--fs-sm);font-weight:500">${p.images.length} / ${MAX_PHOTOS}</span></h2>
      <p class="panel-sub">The first photo is the cover. Drag to reorder, or use the arrows. Photos are shrunk on your phone before upload.</p>
      <div class="photo-grid" data-photos>
        ${p.images.map((img, i) => `
          <div class="photo-tile ${i === 0 ? 'is-cover' : ''}" draggable="true" data-idx="${i}">
            <img src="${escapeHtml(imgUrl(img.src, 400))}" alt="Photo ${i + 1}" decoding="async" />
            ${i === 0 ? '<span class="badge ph-badge">Cover</span>' : ''}
            ${img.bytes ? `<span class="ph-size">${Math.round(img.bytes / 1024)} KB</span>` : ''}
            <div class="ph-actions">
              <button type="button" class="icon-btn" data-move="-1" aria-label="Move photo ${i + 1} left" ${i === 0 ? 'disabled' : ''}>${icon('chev-left')}</button>
              ${i !== 0 ? `<button type="button" class="icon-btn" data-cover aria-label="Make photo ${i + 1} the cover" title="Set as cover">${icon('star')}</button>` : ''}
              <button type="button" class="icon-btn" data-remove-photo aria-label="Remove photo ${i + 1}">${icon('trash')}</button>
              <button type="button" class="icon-btn" data-move="1" aria-label="Move photo ${i + 1} right" ${i === p.images.length - 1 ? 'disabled' : ''}>${icon('chev-right')}</button>
            </div>
          </div>`).join('')}
        ${p.images.length < MAX_PHOTOS ? `
          <label class="photo-add">${icon('image')}<span>Add photos</span><span class="muted" style="font-weight:400;font-size:var(--fs-xs)">Camera or gallery</span>
            <input type="file" accept="image/*" multiple data-file class="sr-only" /></label>` : ''}
      </div>
      <p class="field-hint" data-photo-status aria-live="polite"></p>`,
  ];

  function fitTags() {
    return p.compatibility.map((c, i) => `<span class="tag">${escapeHtml(`${c.make} ${c.model}${c.years ? ` · ${c.years}` : ''}`)}
      <button type="button" data-remove-fit="${i}" aria-label="Remove ${escapeHtml(`${c.make} ${c.model}`)}">${icon('close')}</button></span>`).join('')
      || '<span class="muted" style="font-size:var(--fs-sm)">No vehicles yet. Add at least one, or tick Universal fit.</span>';
  }

  const paint = () => {
    paintStepper();
    form.innerHTML = steps[step]() + nav();
    if (step === 1) bindBrandSuggest();
    if (step === 2) bindFitBuilder();
    if (step === 3) bindPhotos();
    form.querySelector('input:not([type=hidden]), select, textarea')?.focus({ preventScroll: true });
  };

  const errorEl = () => form.querySelector('[data-error]');

  // Collect the visible step's fields into p
  const collect = () => {
    const f = form;
    if (step === 1) {
      p.name = f.name.value.trim();
      p.brand = f.brand.value.trim();
      p.category = f.category.value;
      p.part_number = f.part_number.value.trim();
      p.price = f.price.value.trim();
      p.condition = f.querySelector('[name="condition"]:checked')?.value || 'New';
      p.stock = f.querySelector('[name="stock"]:checked')?.value || 'In Stock';
      p.description = f.description.value.trim();
      p.status = f.status_live.checked ? 'Live' : 'Hidden';
      p.featured = f.featured.checked;
    }
    if (step === 2) p.fit_mode = f.querySelector('[name="fit_mode"]:checked')?.value || 'specific';
  };

  const validate = () => {
    if (step === 1) {
      if (p.name.length < 3) return ['Enter a radiator name (at least 3 characters).', 'name'];
      if (!p.category) return ['Choose a vehicle type.', 'category'];
      if (!(Number(p.price) > 0)) return ['Enter a price greater than 0.', 'price'];
      if (p.brand) {
        const known = knownBrand(p.brand);
        if (!known) return [brandError(p.brand), 'brand'];
        p.brand = known;
      }
    }
    if (step === 2 && p.fit_mode === 'specific' && !p.compatibility.length) return 'Add at least one vehicle, or choose Universal fit or None / N/A.';
    if (step === 3 && !p.images.length) return 'Add at least one photo so customers can see the radiator.';
    return null;
  };

  const showError = (res) => {
    const [msg, field] = Array.isArray(res) ? res : [res];
    errorEl().textContent = msg;
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    form.querySelectorAll('[data-field-error]').forEach((el) => { el.hidden = true; el.textContent = ''; });
    if (field && form[field]) { form[field].setAttribute('aria-invalid', 'true'); form[field].focus(); }
    const under = field && form.querySelector(`[data-field-error="${field}"]`);
    if (under) { under.textContent = msg; under.hidden = false; notify(msg); }
  };

  async function save() {
    if (saving) return;
    for (let s = 1; s < 4; s++) {
      const prev = step;
      step = s;
      const res = validate();
      step = prev;
      if (res) {
        if (s !== step) { step = s; paint(); }
        showError(res);
        return;
      }
    }
    saving = true;
    const btns = form.querySelectorAll('button');
    btns.forEach((b) => { b.disabled = true; });
    const body = {
      main_type: p.main_type, name: p.name, brand: p.brand, category: p.category, part_number: p.part_number, condition: p.condition,
      price: p.price, stock: p.stock, status: p.status, featured: p.featured, description: p.description,
      fit_mode: p.fit_mode, universal_fit: p.fit_mode === 'universal', compatibility: p.fit_mode === 'specific' ? p.compatibility : [], images: p.images.map((i) => i.src),
    };
    try {
      const res = id
        ? await apiRequest(`/products/${id}`, { method: 'PUT', body })
        : await apiRequest('/products', { method: 'POST', body });
      showToast(id ? 'Radiator saved.' : `Radiator published${p.status === 'Live' ? ' — it is live on the site now' : ' (hidden)'}.`, 'success');
      navigate(id ? '/dashboard/products' : `/dashboard/products/${res.id}`, { replace: !id });
      if (!id) setTimeout(() => window.open(productPath({ id: res.id, slug: res.slug }), '_blank', 'noopener'), 0);
    } catch (err) {
      showError(err.message);
      btns.forEach((b) => { b.disabled = false; });
    } finally {
      saving = false;
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    collect();
    const res = validate();
    if (res) return showError(res);
    if (step < 3) { step++; paint(); root.scrollIntoView({ block: 'start' }); return undefined; }
    return save();
  });

  form.addEventListener('click', async (e) => {
    if (e.target.closest('[data-prev]')) { collect(); step--; paint(); return; }
    if (e.target.closest('[data-save]')) { collect(); save(); return; }
    if (e.target.closest('[data-delete]')) {
      if (!confirm(`Delete "${p.name}"? Its reviews will be deleted too. This cannot be undone.`)) return;
      try {
        await apiRequest(`/products/${id}`, { method: 'DELETE' });
        showToast('Product deleted.', 'success');
        navigate('/dashboard/products', { replace: true });
      } catch (err) { showToast(err.message, 'error'); }
      return;
    }
    const rmFit = e.target.closest('[data-remove-fit]');
    if (rmFit) {
      p.compatibility.splice(Number(rmFit.dataset.removeFit), 1);
      form.querySelector('[data-fit-tags]').innerHTML = fitTags();
      form.querySelector('[data-fit-tags]').previousElementSibling.textContent = `Added vehicles (${p.compatibility.length})`;
    }
  });

  form.addEventListener('change', (e) => {
    if (step === 2 && e.target.name === 'fit_mode') {
      p.fit_mode = e.target.value;
      form.querySelector('[data-fit-area]').hidden = p.fit_mode !== 'specific';
      form.querySelector('[data-fit-hint]').textContent = FIT_HINTS[p.fit_mode];
      errorEl().textContent = '';
    }
  });

  // One toast per message: leaving the box and pressing Next in the same moment should not stack two.
  let lastToast = { msg: '', at: 0 };
  const notify = (msg) => {
    if (lastToast.msg === msg && Date.now() - lastToast.at < 2000) return;
    lastToast = { msg, at: Date.now() };
    showToast(msg, 'error');
  };
  const knownBrand = (value) => Object.keys(tax).find((b) => b.toLowerCase() === String(value).trim().toLowerCase());
  const brandError = (value) => `"${value}" is not in your car brand list. Pick a brand from the suggestions, or add it first in Site settings → Vehicle brands & models.`;

  // Car-brand suggestions under the Brand box (from Site settings → Vehicle brands & models).
  function bindBrandSuggest() {
    const input = form.querySelector('#pf-brand');
    const list = form.querySelector('#pf-brand-list');
    const brands = Object.keys(tax).sort((a, b) => a.localeCompare(b));
    let matches = [];
    let active = -1;

    const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
    const setActive = (i) => {
      active = i;
      list.querySelectorAll('[role="option"]').forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
      if (i >= 0) {
        input.setAttribute('aria-activedescendant', `pf-brand-opt-${i}`);
        list.querySelector(`#pf-brand-opt-${i}`)?.scrollIntoView({ block: 'nearest' });
      } else input.removeAttribute('aria-activedescendant');
    };
    const choose = (name) => { input.value = name; setErr(''); close(); };
    const err = form.querySelector('#pf-brand-err');
    const setErr = (msg) => {
      err.textContent = msg || '';
      err.hidden = !msg;
      if (msg) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', 'pf-brand-err'); }
      else { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); }
    };
    const show = () => {
      const q = input.value.trim().toLowerCase();
      if (!q) { close(); return; }
      const starts = brands.filter((b) => b.toLowerCase().startsWith(q));
      const inside = brands.filter((b) => !b.toLowerCase().startsWith(q) && b.toLowerCase().includes(q));
      matches = [...starts, ...inside].slice(0, 8);
      if (!matches.length) {
        list.innerHTML = `<li class="brand-nomatch" role="presentation">${icon('warn')}<span>No car brand matches "${escapeHtml(input.value.trim())}". Check the spelling, or add it in Site settings → Vehicle brands & models.</span></li>`;
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        setActive(-1);
        return;
      }
      // The box already holds exactly that brand.
      if ((matches.length === 1 && matches[0].toLowerCase() === q && input.value === matches[0])) { close(); return; }
      list.innerHTML = matches.map((b, i) => {
        const at = b.toLowerCase().indexOf(q);
        const label = `${escapeHtml(b.slice(0, at))}<strong>${escapeHtml(b.slice(at, at + q.length))}</strong>${escapeHtml(b.slice(at + q.length))}`;
        return `<li class="ac-item" role="option" id="pf-brand-opt-${i}" data-brand="${escapeHtml(b)}" aria-selected="false"><span class="ac-icon">${icon('car')}</span><span class="ac-name">${label}</span></li>`;
      }).join('');
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      setActive(0);
    };

    input.addEventListener('input', () => { setErr(''); show(); });
    input.addEventListener('keydown', (e) => {
      if (list.hidden) { if (e.key === 'ArrowDown') { e.preventDefault(); show(); } return; }
      if (!list.querySelector('[role="option"]')) { if (e.key === 'Escape') { e.preventDefault(); close(); } return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(matches.length - 1, active + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(0, active - 1)); }
      else if ((e.key === 'Enter' || e.key === 'Tab') && active >= 0) { if (e.key === 'Enter') e.preventDefault(); choose(matches[active]); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    // mousedown (not click) so the pick lands before the box loses focus.
    list.addEventListener('mousedown', (e) => {
      const li = e.target.closest('[data-brand]');
      if (li) { e.preventDefault(); choose(li.dataset.brand); }
    });
    input.addEventListener('blur', () => {
      // Match the saved spelling: "toyota" becomes "Toyota".
      const value = input.value.trim();
      const exact = brands.find((b) => b.toLowerCase() === value.toLowerCase());
      if (exact) input.value = exact;
      close();
      if (value && !exact) {
        const msg = brandError(value);
        setErr(msg);
        notify(msg);
      }
    });
  }

  function bindFitBuilder() {
    const make = form.querySelector('#fb-make');
    const model = form.querySelector('#fb-model');
    const from = form.querySelector('#fb-from');
    const to = form.querySelector('#fb-to');
    make.addEventListener('change', () => {
      model.innerHTML = modelOptions(tax, make.value).replace('Any model', 'Choose model');
      const years = [...(tax[make.value]?.years || [])].sort((a, b) => b - a);
      const opts = '<option value="">Any</option>' + years.map((y) => `<option>${y}</option>`).join('');
      from.innerHTML = opts;
      to.innerHTML = opts;
      [model, from, to].forEach((s) => { s.disabled = !make.value; });
    });
    // Start the fitment picker on the car brand typed in step 1.
    if (p.brand && tax[p.brand] && !p.compatibility.length) {
      make.value = p.brand;
      make.dispatchEvent(new Event('change'));
    }
    form.querySelector('[data-add-fit]').addEventListener('click', () => {
      if (!make.value || !model.value) { showError('Choose a brand and model first.'); return; }
      let a = from.value;
      let b = to.value;
      if (a && b && Number(a) > Number(b)) [a, b] = [b, a];
      const years = a && b ? (a === b ? a : `${a}-${b}`) : a || b || null;
      if (p.compatibility.some((c) => c.make === make.value && c.model === model.value && (c.years || null) === years)) { showError('That vehicle is already added.'); return; }
      p.compatibility.push({ make: make.value, model: model.value, years });
      errorEl().textContent = '';
      form.querySelector('[data-fit-tags]').innerHTML = fitTags();
      form.querySelector('[data-fit-tags]').previousElementSibling.textContent = `Added vehicles (${p.compatibility.length})`;
      model.value = '';
      model.focus();
    });
  }

  function bindPhotos() {
    const grid = form.querySelector('[data-photos]');
    const status = form.querySelector('[data-photo-status]');
    form.querySelector('[data-file]')?.addEventListener('change', async (e) => {
      const files = [...e.target.files].slice(0, MAX_PHOTOS - p.images.length);
      if (e.target.files.length > files.length) showToast(`Only ${MAX_PHOTOS} photos per product. Extra photos were skipped.`, 'warning');
      status.textContent = `Preparing ${files.length} photo${files.length === 1 ? '' : 's'}…`;
      for (const file of files) {
        try {
          const src = await compressImage(file);
          const bytes = dataUrlBytes(src);
          if (bytes > MAX_BYTES) { showToast(`"${file.name}" is still over 2 MB. Try a smaller photo.`, 'error'); continue; }
          if (!/^data:image\/(jpeg|png|webp|gif)/.test(src)) { showToast(`"${file.name}" could not be read on this device (HEIC?). Try a JPEG or take the photo again.`, 'error'); continue; }
          p.images.push({ src, bytes });
        } catch (err) { showToast(err.message, 'error'); }
      }
      paint();
    });
    const move = (from, to) => {
      if (to < 0 || to >= p.images.length) return;
      const [img] = p.images.splice(from, 1);
      p.images.splice(to, 0, img);
      paint();
    };
    grid.addEventListener('click', (e) => {
      const tile = e.target.closest('[data-idx]');
      if (!tile) return;
      const i = Number(tile.dataset.idx);
      if (e.target.closest('[data-remove-photo]')) { p.images.splice(i, 1); paint(); }
      else if (e.target.closest('[data-cover]')) move(i, 0);
      else if (e.target.closest('[data-move]')) move(i, i + Number(e.target.closest('[data-move]').dataset.move));
    });
    // Drag to reorder (desktop and most Android browsers)
    let dragFrom = null;
    grid.addEventListener('dragstart', (e) => {
      const tile = e.target.closest('[data-idx]');
      if (!tile) return;
      dragFrom = Number(tile.dataset.idx);
      tile.classList.add('is-dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    grid.addEventListener('dragover', (e) => {
      const tile = e.target.closest('[data-idx]');
      if (dragFrom === null || !tile) return;
      e.preventDefault();
      grid.querySelectorAll('.is-over').forEach((t) => t.classList.remove('is-over'));
      tile.classList.add('is-over');
    });
    grid.addEventListener('drop', (e) => {
      const tile = e.target.closest('[data-idx]');
      if (dragFrom === null || !tile) return;
      e.preventDefault();
      move(dragFrom, Number(tile.dataset.idx));
      dragFrom = null;
    });
    grid.addEventListener('dragend', () => { dragFrom = null; paint(); });
  }

  paint();
}
