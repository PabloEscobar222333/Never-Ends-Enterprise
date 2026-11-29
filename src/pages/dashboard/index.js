// /dashboard/... — owner area. Every API call is also checked for the owner role on the server.
import '../../styles/dashboard.css';
import { state, isOwner, signOut } from '../../state.js';
import { icon } from '../../lib/icons.js';
import { navigate } from '../../router.js';
import { setMeta } from '../../lib/seo.js';

const SECTIONS = {
  overview: { label: 'Overview', icon: 'chart', load: () => import('./overview.js') },
  products: { label: 'Radiators', icon: 'radiator', load: () => import('./products.js') },
  reviews: { label: 'Reviews', icon: 'star', load: () => import('./reviews.js') },
  shop: { label: 'Shop info', icon: 'store', load: () => import('./shop.js') },
  settings: { label: 'Site settings', icon: 'sliders', load: () => import('./settings.js') },
  account: { label: 'Account', icon: 'user-gear', load: () => import('./account.js') },
};
export const MUST_CHANGE_KEY = 'nee_must_change_pin';

export async function render(main, ctx) {
  const section = ctx.params.section || 'overview';
  setMeta({ title: 'Owner dashboard' });
  let robots = document.head.querySelector('meta[name="robots"]');
  if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.appendChild(robots); }
  robots.content = 'noindex, nofollow';

  if (section === 'login') return (await import('./login.js')).render(main, ctx);
  if (section === 'change-pin') return (await import('./change-pin.js')).render(main, ctx);

  if (!isOwner()) {
    navigate(`/dashboard/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
    return undefined;
  }
  if (sessionStorage.getItem(MUST_CHANGE_KEY)) {
    navigate('/dashboard/change-pin', { replace: true });
    return undefined;
  }

  const def = SECTIONS[section];
  if (!def) { navigate('/dashboard', { replace: true }); return undefined; }

  main.innerHTML = `
    <div class="dash">
      <aside class="dash-side on-dark" aria-label="Dashboard">
        <a href="/" class="wordmark on-dark"><span class="wm-top">NEVER ENDS</span><span class="wm-bottom">ENTERPRISE</span></a>
        <div class="owner-tag">Owner dashboard · ${escapeText(state.user?.display_name || state.user?.email || state.user?.phone || '')}</div>
        <nav style="display:grid;gap:4px">
          ${Object.entries(SECTIONS).map(([key, s]) => `<a class="nav" href="/dashboard${key === 'overview' ? '' : `/${key}`}" ${key === section ? 'aria-current="page"' : ''}>${icon(s.icon)} ${s.label}</a>`).join('')}
        </nav>
        <div class="side-foot">
          <a class="nav" href="/" target="_blank" rel="noopener">${icon('eye')} View site</a>
          <a class="nav" href="#" data-signout>${icon('logout')} Sign out</a>
        </div>
      </aside>
      <div class="dash-main">
        <header class="dash-top">
          <h1 data-dash-title>${def.label}</h1>
          <div data-dash-actions style="display:flex;gap:8px"></div>
        </header>
        <div class="dash-content" data-dash-content><div class="panel"><div class="skeleton sk-line" style="width:40%"></div><div class="skeleton sk-line"></div></div></div>
      </div>
      <nav class="dash-tabbar" aria-label="Dashboard">
        ${['overview', 'products', 'reviews', 'shop'].map((key) => `<a href="/dashboard${key === 'overview' ? '' : `/${key}`}" ${key === section ? 'aria-current="page"' : ''}>${icon(SECTIONS[key].icon)}${SECTIONS[key].label.replace(' info', '')}</a>`).join('')}
        <a href="/dashboard/settings" ${section === 'settings' || section === 'account' ? 'aria-current="page"' : ''}>${icon('menu')}More</a>
      </nav>
    </div>`;

  main.querySelector('[data-signout]').addEventListener('click', (e) => {
    e.preventDefault();
    signOut();
    navigate('/dashboard/login');
  });

  const mod = await def.load();
  const content = main.querySelector('[data-dash-content]');
  const ui = {
    content,
    setTitle: (t) => { main.querySelector('[data-dash-title]').textContent = t; },
    actions: main.querySelector('[data-dash-actions]'),
  };
  return mod.render(ui, ctx);
}

function escapeText(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
