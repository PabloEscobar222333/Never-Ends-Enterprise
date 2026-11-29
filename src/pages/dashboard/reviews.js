// Review moderation: filter by status and rating; hide/unhide, approve, reply, mark verified buyer.
import { apiRequest } from '../../api.js';
import { icon } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/escape.js';
import { formatDate, productPath } from '../../lib/format.js';
import { stars } from '../../components/stars.js';
import { showToast } from '../../components/toast.js';
import { updateCardRating } from '../../components/product-card.js';

const FILTERS = [['', 'All'], ['Pending', 'Waiting'], ['Published', 'Published'], ['Hidden', 'Hidden'], ['reported', 'Reported']];

export async function render(ui) {
  let status = '';
  let rating = '';
  let page = 1;

  ui.content.innerHTML = `
    <div class="inv-tools">
      <div class="tabs-pills" data-filters>${FILTERS.map(([v, l]) => `<button type="button" class="chip ${v === status ? 'is-active' : ''}" data-status="${v}" aria-pressed="${v === status}">${l}</button>`).join('')}</div>
      <label class="sr-only" for="rv-rating">Filter by rating</label>
      <select id="rv-rating" class="select" style="width:auto;border-radius:999px" data-rating>
        <option value="">Any rating</option>${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${n} star${n > 1 ? 's' : ''}</option>`).join('')}
      </select>
    </div>
    <div class="inv-list" data-list aria-live="polite"></div>
    <nav class="pagination" data-pages aria-label="Pages"></nav>`;

  const list = ui.content.querySelector('[data-list]');

  async function load() {
    const q = new URLSearchParams({ page });
    if (status === 'reported') q.set('reported', '1'); else if (status) q.set('status', status);
    if (rating) q.set('rating', rating);
    try {
      const data = await apiRequest(`/owner/reviews?${q}`);
      paint(data);
    } catch (err) {
      list.innerHTML = `<div class="panel"><p class="field-error">${escapeHtml(err.message)}</p></div>`;
    }
  }

  function paint(data) {
    if (!data.reviews.length) {
      list.innerHTML = `<div class="panel empty-state"><div class="empty-icon">${icon('star')}</div><h2>No reviews here</h2><p>Try another filter.</p></div>`;
    } else {
      list.innerHTML = data.reviews.map((r) => `
        <article class="panel mod-item" data-id="${r.id}">
          <div class="mod-head">
            <div style="display:grid;gap:4px">
              <a href="${productPath({ id: r.product_id, slug: r.product_slug })}" target="_blank" rel="noopener" style="font-weight:600">${escapeHtml(r.product_name)}</a>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:var(--fs-sm)">
                ${stars(r.rating)} <strong>${escapeHtml(r.display_name)}</strong>
                <span class="muted">${formatDate(r.created_at)}</span>
                <span class="muted">${escapeHtml(r.email || r.phone || '')}</span>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <span class="badge ${r.status === 'Published' ? 'badge-tint' : r.status === 'Pending' ? 'badge-warning' : 'badge-soft'}">${r.status === 'Pending' ? 'Waiting' : r.status}</span>
              ${r.report_count ? `<span class="badge badge-danger">${icon('flag')} ${r.report_count} report${r.report_count === 1 ? '' : 's'}</span>` : ''}
              ${r.verified_buyer ? `<span class="badge badge-tint">${icon('check')} Verified</span>` : ''}
            </div>
          </div>
          ${r.title ? `<strong>${escapeHtml(r.title)}</strong>` : ''}
          ${r.body ? `<p style="white-space:pre-line;overflow-wrap:anywhere">${escapeHtml(r.body)}</p>` : '<p class="muted">(Stars only, no text)</p>'}
          <div class="mod-actions">
            ${r.status !== 'Published' ? `<button type="button" class="btn btn-green btn-sm" data-set-status="Published">${icon('check')} ${r.status === 'Pending' ? 'Approve' : 'Unhide'}</button>` : ''}
            ${r.status !== 'Hidden' ? `<button type="button" class="btn btn-outline btn-sm" data-set-status="Hidden">${icon('eye-off')} Hide</button>` : ''}
            <label class="switch" style="font-size:var(--fs-sm)"><input type="checkbox" data-verified ${r.verified_buyer ? 'checked' : ''} /> Verified buyer</label>
          </div>
          <form data-reply style="display:grid;gap:8px">
            <label class="field-label" for="reply-${r.id}">${icon('reply')} Your reply (shown under the review)</label>
            <textarea id="reply-${r.id}" class="textarea" rows="2" maxlength="1000" style="min-height:72px" placeholder="Thank the customer or answer their question">${escapeHtml(r.owner_reply || '')}</textarea>
            <div style="display:flex;gap:8px;justify-content:flex-end">
              ${r.owner_reply ? '<button type="button" class="btn btn-ghost btn-sm" data-clear-reply>Remove reply</button>' : ''}
              <button type="submit" class="btn btn-black btn-sm">Save reply</button>
            </div>
          </form>
        </article>`).join('');
    }
    const pages = ui.content.querySelector('[data-pages]');
    pages.innerHTML = data.pages > 1 ? Array.from({ length: data.pages }, (_, i) => `<a href="#" data-page="${i + 1}" ${i + 1 === data.page ? 'aria-current="page"' : ''}>${i + 1}</a>`).join('') : '';
  }

  async function patch(id, body, message) {
    try {
      const res = await apiRequest(`/owner/reviews/${id}`, { method: 'PATCH', body });
      if (res.product) updateCardRating(res.review.product_id, res.product.avg_rating, res.product.review_count);
      showToast(message, 'success');
      await load();
    } catch (err) { showToast(err.message, 'error'); }
  }

  ui.content.addEventListener('click', (e) => {
    const f = e.target.closest('[data-status]');
    if (f) {
      status = f.dataset.status;
      page = 1;
      ui.content.querySelectorAll('[data-status]').forEach((b) => { b.classList.toggle('is-active', b === f); b.setAttribute('aria-pressed', String(b === f)); });
      return load();
    }
    const pg = e.target.closest('[data-page]');
    if (pg) { e.preventDefault(); page = Number(pg.dataset.page); return load(); }
    const item = e.target.closest('[data-id]');
    if (!item) return undefined;
    const id = item.dataset.id;
    const s = e.target.closest('[data-set-status]');
    if (s) return patch(id, { status: s.dataset.setStatus }, s.dataset.setStatus === 'Published' ? 'Review is now published.' : 'Review hidden.');
    if (e.target.closest('[data-clear-reply]')) return patch(id, { owner_reply: '' }, 'Reply removed.');
    return undefined;
  });
  ui.content.addEventListener('change', (e) => {
    if (e.target.matches('[data-rating]')) { rating = e.target.value; page = 1; load(); }
    if (e.target.matches('[data-verified]')) patch(e.target.closest('[data-id]').dataset.id, { verified_buyer: e.target.checked }, e.target.checked ? 'Marked as verified buyer.' : 'Verified badge removed.');
  });
  ui.content.addEventListener('submit', (e) => {
    e.preventDefault();
    const item = e.target.closest('[data-id]');
    patch(item.dataset.id, { owner_reply: e.target.querySelector('textarea').value }, 'Reply saved.');
  });

  await load();
}
