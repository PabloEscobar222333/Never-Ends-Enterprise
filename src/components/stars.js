import { icon } from '../lib/icons.js';

/** Read-only star row. */
export function stars(rating, { label = true } = {}) {
  const r = Math.max(0, Math.min(5, Number(rating) || 0));
  let out = '';
  for (let i = 1; i <= 5; i++) {
    if (r >= i - 0.25) out += icon('star');
    else if (r >= i - 0.75) out += icon('star-half');
    else out += icon('star', { className: 'is-empty' });
  }
  const aria = label ? `role="img" aria-label="Rated ${r.toFixed(1)} out of 5"` : 'aria-hidden="true"';
  return `<span class="stars" ${aria}>${out}</span>`;
}

/** Compact "★ 4.5 (12)" */
export function ratingInline(avg, count) {
  const n = Number(count) || 0;
  if (!n) return `<span class="rating-inline">${icon('star', { className: 'is-empty' })}<span>No reviews</span></span>`;
  return `<span class="rating-inline" aria-label="Rated ${Number(avg).toFixed(1)} out of 5 from ${n} review${n === 1 ? '' : 's'}">
    <span style="color:var(--star)">${icon('star')}</span><strong>${Number(avg).toFixed(1)}</strong><span>(${n})</span></span>`;
}
