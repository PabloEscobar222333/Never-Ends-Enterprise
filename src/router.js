// History-API router with real paths (shareable product links). Pages are code-split.
import * as home from './pages/home.js';

const routes = [
  { name: 'home', path: /^\/$/, load: () => Promise.resolve(home) },
  { name: 'catalog', path: /^\/shop\/?$/, load: () => import('./pages/catalog.js') },
  { name: 'product', path: /^\/product\/(\d+)(?:-[^/]*)?\/?$/, keys: ['id'], load: () => import('./pages/product.js') },
  { name: 'about', path: /^\/about\/?$/, load: () => import('./pages/about.js') },
  { name: 'contact', path: /^\/contact\/?$/, load: () => import('./pages/contact.js') },
  { name: 'dashboard', path: /^\/dashboard(?:\/([a-z-]+))?(?:\/([a-z0-9-]+))?\/?$/, keys: ['section', 'id'], load: () => import('./pages/dashboard/index.js'), dashboard: true },
];

const listeners = new Set();
let current = { route: null, module: null, cleanup: null, key: '' };
let renderId = 0;

export const onRouteChange = (fn) => listeners.add(fn);

function match(pathname) {
  for (const route of routes) {
    const m = route.path.exec(pathname);
    if (m) {
      const params = {};
      (route.keys || []).forEach((k, i) => { params[k] = m[i + 1] ? decodeURIComponent(m[i + 1]) : undefined; });
      return { route, params };
    }
  }
  return { route: { name: 'notfound', load: () => import('./pages/not-found.js') }, params: {} };
}

async function render({ isPop = false } = {}) {
  const id = ++renderId;
  const main = document.getElementById('main');
  const { route, params } = match(location.pathname);
  const ctx = { params, query: new URLSearchParams(location.search), path: location.pathname, isPop };
  const key = `${route.name}:${JSON.stringify(params)}`;

  // Same page, only the query string changed (catalog filters): let the page update itself.
  if (current.route === route && current.key === key && current.module?.update) {
    current.module.update(ctx);
    listeners.forEach((fn) => fn(route, ctx));
    return;
  }

  try { current.cleanup?.(); } catch { /* ignore */ }
  document.body.classList.toggle('is-dashboard', !!route.dashboard);
  document.body.classList.remove('has-sticky-bar');

  let module;
  try {
    module = await route.load();
  } catch (err) {
    console.error(err);
    if (id !== renderId) return;
    main.innerHTML = `<div class="container empty-state"><h1>We couldn't load this page</h1><p>Check your connection and try again.</p><button class="btn btn-black" onclick="location.reload()">Reload</button></div>`;
    return;
  }
  if (id !== renderId) return;

  main.innerHTML = '';
  current = { route, module, cleanup: null, key };
  try {
    const cleanup = await module.render(main, ctx);
    if (id === renderId) current.cleanup = typeof cleanup === 'function' ? cleanup : null;
  } catch (err) {
    console.error(err);
    if (id === renderId) {
      main.innerHTML = `<div class="container empty-state"><div class="empty-icon">!</div><h1>Something went wrong</h1><p>${String(err.message || '').replace(/[<>&]/g, '')}</p><a class="btn btn-black" href="/">Back to home</a></div>`;
    }
  }
  if (id !== renderId) return;
  listeners.forEach((fn) => fn(route, ctx));

  if (isPop) {
    const y = history.state?.scrollY || 0;
    requestAnimationFrame(() => window.scrollTo(0, y));
  } else if (location.hash) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) requestAnimationFrame(() => { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); target.focus?.({ preventScroll: true }); });
    else window.scrollTo(0, 0);
  } else {
    window.scrollTo(0, 0);
  }
  if (!isPop) main.focus({ preventScroll: true });
}

function saveScroll() {
  try { history.replaceState({ ...(history.state || {}), scrollY: window.scrollY }, ''); } catch { /* ignore */ }
}

export function navigate(url, { replace = false } = {}) {
  const target = new URL(url, location.origin);
  if (target.origin !== location.origin) { location.href = url; return; }
  saveScroll();
  history[replace ? 'replaceState' : 'pushState']({}, '', target.pathname + target.search + target.hash);
  return render();
}

/** Update the query string without re-rendering (e.g. typing in a price box). */
export function replaceQuery(params) {
  const url = new URL(location.href);
  url.search = params.toString();
  history.replaceState(history.state, '', url.pathname + url.search);
}

// ---- Prefetching: make the next page feel instant ----
const warmed = new Set();
function warm(href) {
  let url;
  try { url = new URL(href, location.origin); } catch { return; }
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const { route, params } = match(url.pathname);
  if (!warmed.has(route.name)) { warmed.add(route.name); route.load().catch(() => warmed.delete(route.name)); }
  if (route.name === 'product' && Number(params.id) > 0) {
    import('./lib/prefetch.js').then(({ fetchProduct }) => fetchProduct(params.id).catch(() => {}));
  }
}

function idle(fn) {
  if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: 3000 });
  else setTimeout(fn, 1500);
}

export function startRouter() {
  history.scrollRestoration = 'manual';
  // Touch or hover on a link: start loading that page's code (and a product's data) before the tap/click lands.
  const onIntent = (e) => {
    const a = e.target.closest?.('a[href^="/"]');
    if (a && !a.target && !a.hasAttribute('download')) warm(a.getAttribute('href'));
  };
  document.addEventListener('touchstart', onIntent, { passive: true, capture: true });
  document.addEventListener('mouseover', onIntent, { passive: true });
  // Once the first page is up and the browser is idle, fetch the code for the main shop pages.
  const conn = navigator.connection;
  if (!conn?.saveData && !/2g/.test(conn?.effectiveType || '')) {
    window.addEventListener('load', () => idle(() => ['/shop', '/product/0'].forEach(warm)), { once: true });
  }
  window.addEventListener('popstate', () => render({ isPop: true }));
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download') || a.dataset.external !== undefined) return;
    const href = a.getAttribute('href');
    if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/api/') || /\.(xml|txt|jpg|png|webp)$/.test(href)) return;
    e.preventDefault();
    if (href === location.pathname + location.search) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    navigate(href);
  });
  return render();
}
