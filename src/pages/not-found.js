import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';
import { setMeta } from '../lib/seo.js';

export function render(main, { message } = {}) {
  setMeta({ title: 'Page not found', description: 'This page could not be found.' });
  let robots = document.head.querySelector('meta[name="robots"]');
  if (!robots) {
    robots = document.createElement('meta');
    robots.name = 'robots';
    document.head.appendChild(robots);
  }
  robots.content = 'noindex';
  main.innerHTML = `
    <div class="container notfound">
      <div class="big" aria-hidden="true">4<span>0</span>4</div>
      <h1 style="font-size:var(--fs-xl)">We couldn't find that page</h1>
      <p class="muted" style="max-width:460px">${escapeHtml(message || 'The link may be old or mistyped. Try searching, or browse our radiators.')}</p>
      <div class="hero-cta" style="justify-content:center">
        <a class="btn btn-black btn-lg btn-dot" href="/shop">Browse radiators <span class="dot">${icon('arrow-right')}</span></a>
        <a class="btn btn-outline btn-lg" href="/">Go home</a>
      </div>
    </div>`;
  return () => robots.remove();
}
