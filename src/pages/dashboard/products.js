// Products: inventory list (Live / Hidden / Out of stock tabs, search, select-all, bulk actions, quick toggles)
// and the multi-step add/edit form at /dashboard/products/new and /dashboard/products/:id.
import { apiRequest } from '../../api.js';
import { icon, categoryIcon } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/escape.js';
import { formatCedis, productPath, debounce, imgUrl } from '../../lib/format.js';
import { showToast } from '../../components/toast.js';
import { navigate } from '../../router.js';

const TABS = [['all', 'All'], ['live', 'Live'], ['hidden', 'Hidden'], ['out', 'Out of stock']];

export async function render(ui, ctx) {
  if (ctx.params.id) {
    const { renderForm } = await import('./product-form.js');
    return renderForm(ui, ctx.params.id === 'new' ? null : Number(ctx.params.id));
  }

  let tab = ctx.query.get('tab') || 'all';
  let search = '';
  let products = [];
  const selected = new Set();

  ui.actions.innerHTML = `<a class="btn btn-green" href="/dashboard/products/new">${icon('plus')} <span>Add radiator</span></a>`;
  ui.content.innerHTML = `
    <div class="tabs-pills" role="tablist" aria-label="Inventory" data-tabs></div>
    <div class="inv-tools">
      <form class="search-pill" role="search" data-search>
        ${icon('search')}<label class="sr-only" for="inv-q">Search radiators</label>
        <input id="inv-q" type="search" placeholder="Search name, car, brand, part no." autocomplete="off" />
      </form>
      <label class="check" style="background:#fff;border:1px solid var(--border);border-radius:999px;padding:0 16px;min-height:46px">
        <input type="checkbox" data-select-all /> Select all
      </label>
    </div>
    <div class="bulk-bar" data-bulk hidden>
      <strong data-bulk-count></strong>
      <button type="button" class="btn btn-sm" data-bulk-action="status:Hidden">${icon('eye-off')} Hide</button>
      <button type="button" class="btn btn-sm" data-bulk-action="status:Live">${icon('eye')} Show</button>
      <button type="button" class="btn btn-sm" data-bulk-action="stock:In Stock">${icon('check')} In stock</button>
      <button type="button" class="btn btn-sm" data-bulk-action="stock:Out of Stock">${icon('close')} Out of stock</button>
    </div>
    <div class="inv-list" data-list aria-live="polite"></div>`;

  const list = ui.content.querySelector('[data-list]');

  async function load() {
    list.innerHTML = Array.from({ length: 4 }, () => '<div class="inv-row"><span></span><div class="inv-thumb skeleton"></div><div><div class="skeleton sk-line" style="width:60%"></div><div class="skeleton sk-line" style="width:30%"></div></div></div>').join('');
    try {
      const data = await apiRequest(`/owner/products?tab=${tab === 'all' ? '' : tab}&search=${encodeURIComponent(search)}`);
      products = data.products;
      for (const id of [...selected]) if (!products.some((p) => p.id === id)) selected.delete(id);
      paintTabs(data.counts);
      paintList();
    } catch (err) {
      list.innerHTML = `<div class="panel"><p class="field-error">${escapeHtml(err.message)}</p></div>`;
    }
  }

  function paintTabs(counts) {
    ui.content.querySelector('[data-tabs]').innerHTML = TABS.map(([key, label]) => `
      <button type="button" role="tab" class="chip ${tab === key ? 'is-active' : ''}" aria-selected="${tab === key}" data-tab="${key}">${label} <span class="count">${counts[key] ?? 0}</span></button>`).join('');
  }

  function paintList() {
    if (!products.length) {
      list.innerHTML = `<div class="panel empty-state"><div class="empty-icon">${icon('box')}</div><h2>No radiators here</h2>
        <p>${search ? 'No radiators match your search.' : 'Add your first radiator so customers can find it.'}</p>
        <a class="btn btn-green" href="/dashboard/products/new">${icon('plus')} Add radiator</a></div>`;
      updateBulk();
      return;
    }
    list.innerHTML = products.map((p) => `
      <article class="inv-row ${selected.has(p.id) ? 'is-selected' : ''}" data-id="${p.id}">
        <input type="checkbox" class="pick" data-pick ${selected.has(p.id) ? 'checked' : ''} aria-label="Select ${escapeHtml(p.name)}" />
        ${p.cover ? `<img class="inv-thumb" src="${escapeHtml(imgUrl(p.cover, 160))}" alt="" width="64" height="64" loading="lazy" decoding="async" />` : `<span class="inv-thumb">${categoryIcon(p.category)}</span>`}
        <div class="inv-info">
          <a class="name" href="/dashboard/products/${p.id}">${escapeHtml(p.name)}</a>
          <div class="meta">
            <strong style="color:var(--brand-black)">${formatCedis(p.price)}</strong>
            <span>${escapeHtml(p.category || '')}</span>
            ${p.status === 'Hidden' ? '<span class="badge badge-soft" style="height:22px">Hidden</span>' : ''}
            ${p.stock === 'Out of Stock' ? '<span class="badge badge-danger" style="height:22px">Out of stock</span>' : ''}
            <span>${icon('eye')} ${p.views}</span>
          </div>
        </div>
        <div class="inv-actions">
          <label class="switch"><input type="checkbox" data-toggle="status" ${p.status === 'Live' ? 'checked' : ''} /> Live</label>
          <label class="switch"><input type="checkbox" data-toggle="stock" ${p.stock === 'In Stock' ? 'checked' : ''} /> In stock</label>
          <span class="spacer"></span>
          <button type="button" class="icon-btn is-sm star-toggle" data-toggle-featured aria-pressed="${p.featured}" aria-label="${p.featured ? 'Remove from featured' : 'Mark as featured'}" title="Featured">${icon('star')}</button>
          <button type="button" class="icon-btn is-sm" data-duplicate aria-label="Duplicate ${escapeHtml(p.name)}" title="Duplicate">${icon('clone')}</button>
          <a class="icon-btn is-sm" href="${productPath(p)}" target="_blank" rel="noopener" aria-label="View on site" title="View on site">${icon('eye')}</a>
          <a class="icon-btn is-sm is-black" href="/dashboard/products/${p.id}" aria-label="Edit ${escapeHtml(p.name)}" title="Edit">${icon('pen')}</a>
        </div>
      </article>`).join('');
    updateBulk();
  }

  function updateBulk() {
    const bar = ui.content.querySelector('[data-bulk]');
    bar.hidden = selected.size === 0;
    ui.content.querySelector('[data-bulk-count]').textContent = `${selected.size} selected`;
    const all = ui.content.querySelector('[data-select-all]');
    all.checked = products.length > 0 && products.every((p) => selected.has(p.id));
    all.indeterminate = selected.size > 0 && !all.checked;
  }

  async function bulk(ids, body, message) {
    try {
      await apiRequest('/products/bulk', { method: 'PATCH', body: { ids, ...body } });
      showToast(message, 'success');
      await load();
    } catch (err) {
      showToast(err.message, 'error');
      await load();
    }
  }

  ui.content.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) {
      tab = t.dataset.tab;
      selected.clear();
      history.replaceState(history.state, '', `/dashboard/products${tab === 'all' ? '' : `?tab=${tab}`}`);
      return load();
    }
    const action = e.target.closest('[data-bulk-action]');
    if (action) {
      const [key, value] = action.dataset.bulkAction.split(':');
      const ids = [...selected];
      selected.clear();
      return bulk(ids, { [key]: value }, `${ids.length} product${ids.length === 1 ? '' : 's'} updated.`);
    }
    const row = e.target.closest('[data-id]');
    if (!row) return undefined;
    const id = Number(row.dataset.id);
    const p = products.find((x) => x.id === id);
    if (e.target.closest('[data-toggle-featured]')) {
      return bulk([id], { featured: !p.featured }, p.featured ? 'Removed from featured.' : 'Marked as featured.');
    }
    if (e.target.closest('[data-duplicate]')) {
      try {
        const res = await apiRequest(`/products/${id}/duplicate`, { method: 'POST' });
        showToast('Copy created (hidden). Edit it, then set it Live.', 'success');
        return navigate(`/dashboard/products/${res.id}`);
      } catch (err) { return showToast(err.message, 'error'); }
    }
    return undefined;
  });

  ui.content.addEventListener('change', (e) => {
    if (e.target.matches('[data-select-all]')) {
      if (e.target.checked) products.forEach((p) => selected.add(p.id));
      else selected.clear();
      return paintList();
    }
    const row = e.target.closest('[data-id]');
    if (!row) return undefined;
    const id = Number(row.dataset.id);
    if (e.target.matches('[data-pick]')) {
      if (e.target.checked) selected.add(id); else selected.delete(id);
      row.classList.toggle('is-selected', e.target.checked);
      return updateBulk();
    }
    const toggle = e.target.dataset.toggle;
    if (toggle === 'status') return bulk([id], { status: e.target.checked ? 'Live' : 'Hidden' }, e.target.checked ? 'Product is live.' : 'Product hidden from the site.');
    if (toggle === 'stock') return bulk([id], { stock: e.target.checked ? 'In Stock' : 'Out of Stock' }, e.target.checked ? 'Marked in stock.' : 'Marked out of stock.');
    return undefined;
  });

  const form = ui.content.querySelector('[data-search]');
  const doSearch = debounce(() => { search = form.querySelector('input').value.trim(); load(); }, 300);
  form.addEventListener('input', doSearch);
  form.addEventListener('submit', (e) => { e.preventDefault(); doSearch(); });

  await load();
  return undefined;
}
