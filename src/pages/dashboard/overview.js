// Overview: views, WhatsApp clicks, directions, calls, shares, rating, new reviews, top products (7/30/90 days).
import { apiRequest } from '../../api.js';
import { icon } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/escape.js';
import { productPath } from '../../lib/format.js';

const CHANNEL_LABELS = { whatsapp: 'WhatsApp', facebook: 'Facebook', x: 'X', telegram: 'Telegram', copy: 'Copy link', native: 'Phone share', photo: 'Saved photo', other: 'Other' };

export async function render(ui) {
  let range = sessionStorage.getItem('nee_range') || '7d';
  ui.actions.innerHTML = `
    <div class="segmented" role="group" aria-label="Date range" style="width:auto">
      ${['7d', '30d', '90d'].map((r) => `<button type="button" data-range="${r}" aria-pressed="${r === range}" aria-label="Last ${r.replace('d', ' days')}">${r}</button>`).join('')}
    </div>`;
  ui.actions.addEventListener('click', (e) => {
    const b = e.target.closest('[data-range]');
    if (!b) return;
    range = b.dataset.range;
    sessionStorage.setItem('nee_range', range);
    ui.actions.querySelectorAll('[data-range]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    load();
  });

  async function load() {
    ui.content.setAttribute('aria-busy', 'true');
    try {
      const d = await apiRequest(`/owner/analytics?range=${range}`);
      paint(d);
    } catch (err) {
      ui.content.innerHTML = `<div class="panel"><p class="field-error">${escapeHtml(err.message)}</p></div>`;
    } finally {
      ui.content.removeAttribute('aria-busy');
    }
  }

  function paint(d) {
    const days = Number(d.range.replace('d', ''));
    const t = d.totals;
    const tiles = [
      ['eye', 'Product views', t.views, true],
      ['whatsapp', 'WhatsApp clicks', t.whatsapp],
      ['route', 'Direction clicks', t.maps],
      ['phone', 'Calls', t.calls],
      ['share', 'Shares', t.shares],
      ['star', 'Average rating', d.rating.count ? `${d.rating.average.toFixed(1)}★` : '–'],
    ];
    ui.content.innerHTML = `
      <div class="stat-grid">
        ${tiles.map(([ic, label, n, dark]) => `
          <div class="stat ${dark ? 'is-dark' : ''}"><span class="stat-ic">${icon(ic)}</span><span class="stat-label">${label}</span><span class="stat-num">${typeof n === 'number' ? n.toLocaleString() : n}</span></div>`).join('')}
      </div>
      ${d.reviews.pending || d.reviews.reported ? `
        <a class="panel" href="/dashboard/reviews" style="grid-template-columns:auto 1fr auto;align-items:center;color:inherit">
          <span class="stat-ic" style="width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--warning-tint);color:var(--warning)">${icon('warn')}</span>
          <span><strong>${d.reviews.pending ? `${d.reviews.pending} review${d.reviews.pending === 1 ? '' : 's'} waiting for approval` : ''}${d.reviews.pending && d.reviews.reported ? ' · ' : ''}${d.reviews.reported ? `${d.reviews.reported} hidden after reports` : ''}</strong>
          <span class="muted" style="display:block;font-size:var(--fs-sm)">Tap to check them.</span></span>${icon('chev-right')}
        </a>` : ''}
      <div class="panel">
        <h2>Product views per day <span class="muted" style="font-size:var(--fs-sm);font-weight:500">${d.reviews.new_reviews} new review${d.reviews.new_reviews === 1 ? '' : 's'} in this period</span></h2>
        ${barChart(d.daily, days)}
      </div>
      <div class="form-grid cols-2">
        <div class="panel">
          <h2>Top products</h2>
          ${d.top_products.length ? `<ol class="rank-list">${d.top_products.map((p) => `
            <li><a href="${productPath(p)}" target="_blank" rel="noopener" style="color:var(--brand-black);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(p.name)}</a>
            <span class="meta">${p.views} view${p.views === 1 ? '' : 's'} · ${p.whatsapp} chat${p.whatsapp === 1 ? '' : 's'}</span></li>`).join('')}</ol>`
            : '<p class="muted">No product activity yet in this period.</p>'}
        </div>
        <div class="panel">
          <h2>Shares by channel</h2>
          ${d.shares_by_channel.length ? hbars(d.shares_by_channel) : '<p class="muted">No shares yet in this period.</p>'}
        </div>
      </div>`;
    bindChart(ui.content);
  }

  await load();
}

function barChart(daily, days) {
  const views = {};
  for (const r of daily) if (r.type === 'view') views[r.day] = r.n;
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    series.push({ key, label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), n: views[key] || 0 });
  }
  const max = Math.max(1, ...series.map((s) => s.n));
  return `
    <div class="chart" data-chart>
      <div class="chart-tip" hidden></div>
      <div class="chart-bars" role="img" aria-label="Bar chart of product views per day; full numbers in the table below">
        ${series.map((s) => `<button type="button" class="bar-hit" data-tip="${s.label}: ${s.n} view${s.n === 1 ? '' : 's'}" aria-label="${s.label}: ${s.n} views">
          <span class="bar ${s.n ? '' : 'is-zero'}" style="height:${(s.n / max) * 100}%"></span></button>`).join('')}
      </div>
      <div class="chart-axis"><span>${series[0].label}</span><span>Max ${max} / day</span><span>${series[series.length - 1].label}</span></div>
      <table class="sr-only"><caption>Product views per day</caption><thead><tr><th>Day</th><th>Views</th></tr></thead>
        <tbody>${series.map((s) => `<tr><td>${s.label}</td><td>${s.n}</td></tr>`).join('')}</tbody></table>
    </div>`;
}

function bindChart(root) {
  const chart = root.querySelector('[data-chart]');
  if (!chart) return;
  const tip = chart.querySelector('.chart-tip');
  const show = (el) => {
    const r = el.getBoundingClientRect();
    const c = chart.getBoundingClientRect();
    const bar = el.querySelector('.bar').getBoundingClientRect();
    tip.textContent = el.dataset.tip;
    tip.style.left = `${r.left - c.left + r.width / 2}px`;
    tip.style.top = `${bar.top - c.top - 6}px`;
    tip.hidden = false;
  };
  chart.addEventListener('pointerover', (e) => { const el = e.target.closest('.bar-hit'); if (el) show(el); });
  chart.addEventListener('focusin', (e) => { const el = e.target.closest('.bar-hit'); if (el) show(el); });
  chart.addEventListener('pointerleave', () => { tip.hidden = true; });
  chart.addEventListener('focusout', () => { tip.hidden = true; });
}

function hbars(rows) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return `<div class="hbars">${rows.map((r) => `
    <div class="hbar"><span>${escapeHtml(CHANNEL_LABELS[r.channel] || r.channel)}</span>
      <span class="hbar-track" aria-hidden="true"><span style="width:${(r.n / max) * 100}%"></span></span><span class="n">${r.n}</span></div>`).join('')}</div>`;
}
