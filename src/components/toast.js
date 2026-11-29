import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';

const ICONS = { success: 'check-circle', warning: 'warn', error: 'warn', info: 'info' };

/** showToast(message, 'success' | 'warning' | 'error' | 'info') */
export function showToast(message, type = 'success', { timeout = 4200 } = {}) {
  const host = document.getElementById('toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  if (type === 'error') el.setAttribute('role', 'alert');
  el.innerHTML = `${icon(ICONS[type] || 'info')}<span>${escapeHtml(message)}</span>`;
  host.appendChild(el);
  const remove = () => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 250);
  };
  setTimeout(remove, type === 'error' ? timeout + 2000 : timeout);
  el.addEventListener('click', remove);
  while (host.children.length > 3) host.firstElementChild.remove();
}
