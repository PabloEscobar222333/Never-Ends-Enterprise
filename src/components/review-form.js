// Review form: accessible 1–5 star radio group, optional title (120) and text (1,000 with a counter).
// Signed-out visitors can start writing; the draft is kept through sign-in and restored afterwards.
import { openModal } from './modal.js';
import { apiRequest } from '../api.js';
import { state } from '../state.js';
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';
import { showToast } from './toast.js';

const LABELS = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' };
const draftKey = (productId) => `nee_review_draft_${productId}`;

export const getDraft = (productId) => {
  try { return JSON.parse(sessionStorage.getItem(draftKey(productId)) || 'null'); } catch { return null; }
};
const saveDraft = (productId, draft) => sessionStorage.setItem(draftKey(productId), JSON.stringify(draft));
const clearDraft = (productId) => sessionStorage.removeItem(draftKey(productId));

/**
 * openReviewForm({ product, existing }) → resolves { product: {avg_rating, review_count}, status } or null.
 */
export function openReviewForm({ product, existing = null }) {
  return new Promise((resolve) => {
    const draft = getDraft(product.id);
    const values = {
      rating: draft?.rating ?? existing?.rating ?? 0,
      title: draft?.title ?? existing?.title ?? '',
      body: draft?.body ?? existing?.body ?? '',
    };
    const needsApproval = state.settings?.reviews_need_approval === true;
    const content = document.createElement('form');
    content.noValidate = true;
    content.style.cssText = 'display:grid;gap:18px';
    content.innerHTML = `
      <p class="muted" style="margin-top:-8px">${escapeHtml(product.name)}</p>
      <fieldset class="field">
        <legend class="field-label" id="rating-legend">Your rating <span aria-hidden="true" style="color:var(--danger)">*</span></legend>
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
          <div class="star-input" role="radiogroup" aria-labelledby="rating-legend" aria-required="true">
            ${[5, 4, 3, 2, 1].map((n) => `
              <input type="radio" id="star-${n}" name="rating" value="${n}" ${values.rating === n ? 'checked' : ''} />
              <label for="star-${n}" title="${LABELS[n]}">${icon('star')}<span class="sr-only">${n} star${n > 1 ? 's' : ''}, ${LABELS[n]}</span></label>`).join('')}
          </div>
          <span class="muted" data-rating-label aria-hidden="true">${values.rating ? LABELS[values.rating] : 'Tap a star'}</span>
        </div>
        <p class="field-error" data-err="rating" role="alert"></p>
      </fieldset>
      <div class="field">
        <label for="review-title">Title <span class="muted" style="font-weight:400">(optional)</span></label>
        <input id="review-title" name="title" class="input" maxlength="120" value="${escapeHtml(values.title)}" placeholder="Sum it up in a few words" />
      </div>
      <div class="field">
        <label for="review-body">Your review <span class="muted" style="font-weight:400">(optional)</span></label>
        <textarea id="review-body" name="body" class="textarea" rows="5" maxlength="1000" aria-describedby="review-count" placeholder="Did it fit? How is the quality? How was the service?">${escapeHtml(values.body)}</textarea>
        <div class="char-count" id="review-count" aria-live="polite"></div>
      </div>
      ${needsApproval ? `<p class="field-hint">${icon('info')} Reviews appear after the shop checks them.</p>` : ''}
      ${!state.user ? `<p class="field-hint">${icon('lock')} You'll sign in on the next step. Your review is kept while you do.</p>` : ''}
      <button type="submit" class="btn btn-green btn-lg btn-block">${existing ? 'Save changes' : state.user ? 'Post review' : 'Continue'}</button>`;

    let submitted = false;
    const modal = openModal({
      title: existing ? 'Edit your review' : 'Write a review',
      content,
      onClose: () => { if (!submitted) resolve(null); },
    });

    const body = content.querySelector('#review-body');
    const counter = content.querySelector('#review-count');
    const updateCount = () => {
      const n = body.value.length;
      counter.textContent = `${n.toLocaleString()} / 1,000`;
      counter.classList.toggle('is-over', n > 1000);
    };
    updateCount();
    body.addEventListener('input', updateCount);
    content.addEventListener('change', (e) => {
      if (e.target.name === 'rating') {
        content.querySelector('[data-rating-label]').textContent = LABELS[e.target.value];
        content.querySelector('[data-err="rating"]').textContent = '';
      }
    });

    content.addEventListener('submit', async (e) => {
      e.preventDefault();
      const rating = Number(content.querySelector('input[name="rating"]:checked')?.value || 0);
      const payload = { rating, title: content.querySelector('#review-title').value.trim(), body: body.value.trim() };
      if (!rating) {
        content.querySelector('[data-err="rating"]').textContent = 'Please choose a star rating.';
        content.querySelector('#star-5').focus();
        return;
      }
      if (payload.body.length > 1000) return;

      if (!state.user) {
        saveDraft(product.id, payload);
        submitted = true;
        modal.close();
        const { openSignIn } = await import('./auth-modal.js');
        const user = await openSignIn({ reason: 'Sign in to post your review.' });
        if (!user) {
          showToast('Your review draft is saved. Sign in any time to post it.', 'info');
          return resolve(null);
        }
        // Return them to their draft
        return resolve(await openReviewForm({ product, existing }));
      }

      const btn = content.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const res = existing
          ? await apiRequest(`/reviews/${existing.id}`, { method: 'PUT', body: payload })
          : await apiRequest(`/products/${product.id}/reviews`, { method: 'POST', body: payload });
        clearDraft(product.id);
        submitted = true;
        modal.close();
        showToast(res.status === 'Pending' ? 'Thanks! Your review will appear after the shop checks it.' : existing ? 'Your review was updated.' : 'Thanks! Your review is live.', 'success');
        resolve(res);
      } catch (ex) {
        showToast(ex.message, 'error');
        if (ex.status === 409) { clearDraft(product.id); submitted = true; modal.close(); resolve({ conflict: true }); }
      } finally {
        btn.disabled = false;
      }
    });
  });
}
