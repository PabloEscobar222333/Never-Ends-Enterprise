// Accessible modal / bottom sheet with focus trap, Escape to close and focus return.
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';

let openCount = 0;

export function openModal({ title, content, wide = false, onClose, labelledBy } = {}) {
  const previous = document.activeElement;
  const id = `modal-${Math.random().toString(36).slice(2, 8)}`;
  const root = document.createElement('div');
  root.className = 'modal';
  root.innerHTML = `
    <div class="modal-panel ${wide ? 'is-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="${labelledBy || `${id}-title`}">
      <div class="modal-grabber" aria-hidden="true"></div>
      <div class="modal-head">
        <h2 id="${id}-title">${escapeHtml(title || '')}</h2>
        <button type="button" class="icon-btn is-sm" data-close aria-label="Close">${icon('close')}</button>
      </div>
      <div class="modal-body"></div>
    </div>`;
  const body = root.querySelector('.modal-body');
  if (typeof content === 'string') body.innerHTML = content;
  else if (content) body.appendChild(content);

  document.body.appendChild(root);
  openCount++;
  document.documentElement.style.overflow = 'hidden';
  requestAnimationFrame(() => root.classList.add('is-open'));

  const focusables = () => [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((el) => el.offsetParent !== null);

  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') {
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  root.addEventListener('keydown', onKey);
  root.addEventListener('click', (e) => {
    if (e.target === root || e.target.closest('[data-close]')) close();
  });

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    root.classList.remove('is-open');
    openCount = Math.max(0, openCount - 1);
    if (!openCount) document.documentElement.style.overflow = '';
    setTimeout(() => root.remove(), 220);
    onClose?.();
    if (previous && document.contains(previous)) previous.focus();
  }

  setTimeout(() => {
    const auto = root.querySelector('[autofocus]') || focusables().find((el) => !el.hasAttribute('data-close')) || focusables()[0];
    auto?.focus();
  }, 60);

  return { root, body, close };
}
