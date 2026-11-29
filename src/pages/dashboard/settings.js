// Site settings: announcement, review approval, categories, vehicle taxonomy, FAQ, "Why buy from us".
import { apiRequest } from '../../api.js';
import { loadSettings, setSettings } from '../../state.js';
import { icon } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/escape.js';
import { showToast } from '../../components/toast.js';

const WHY_ICONS = [['radiator', 'Radiator'], ['cool', 'Cooling'], ['cert', 'Certificate'], ['scale', 'Scale'], ['headset', 'Advice'], ['pin', 'Location'], ['truck', 'Delivery'], ['tools', 'Tools'], ['medal', 'Medal'], ['handshake', 'Handshake'], ['shield', 'Shield'], ['clock', 'Clock'], ['tag', 'Price tag']];

export async function render(ui) {
  const s = structuredClone(await loadSettings(true));
  s.faq ||= [];
  s.why_us ||= [];
  s.part_categories ||= [];
  s.accessory_categories ||= [];
  s.vehicle_taxonomy ||= {};
  s.announcement ||= { enabled: false, text: '', link: '' };
  ui.actions.innerHTML = `<a class="btn btn-ghost" href="/dashboard/account">${icon('user-gear')} <span>Account</span></a>`;

  const save = async (keys, btn) => {
    const body = Object.fromEntries(keys.map((k) => [k, s[k]]));
    if (btn) btn.disabled = true;
    try {
      const updated = await apiRequest('/settings', { method: 'PUT', body });
      setSettings(updated);
      showToast('Saved. The site shows the change within about 30 seconds.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  const paint = () => {
    const years = Object.values(s.vehicle_taxonomy)[0]?.years || [];
    ui.content.innerHTML = `
      <section class="panel" data-sec="announcement">
        <h2>Announcement banner</h2>
        <label class="switch"><input type="checkbox" data-ann-enabled ${s.announcement.enabled ? 'checked' : ''} /> Show the banner at the top of the site</label>
        <div class="form-grid cols-2">
          <div class="field"><label for="ann-text">Message (200 characters)</label><input id="ann-text" class="input" maxlength="200" data-ann-text value="${escapeHtml(s.announcement.text || '')}" /></div>
          <div class="field"><label for="ann-link">Link (optional)</label><input id="ann-link" class="input" data-ann-link placeholder="/shop?make=Toyota" value="${escapeHtml(s.announcement.link || '')}" /></div>
        </div>
        <div style="display:flex;justify-content:flex-end"><button type="button" class="btn btn-green" data-save="announcement">Save banner</button></div>
      </section>

      <section class="panel">
        <h2>Reviews</h2>
        <label class="switch"><input type="checkbox" data-approval ${s.reviews_need_approval ? 'checked' : ''} /> New reviews wait for my approval before they appear</label>
        <p class="field-hint">When off, reviews go live straight away. You can always hide a review later.</p>
      </section>

      ${['part_categories'].map((key) => `
      <section class="panel" data-sec="${key}">
        <h2>Radiator categories (vehicle types)</h2>
        <div class="tag-list">${s[key].map((c, i) => `<span class="tag">${escapeHtml(c)}
          <button type="button" data-cat-up="${key}:${i}" aria-label="Move ${escapeHtml(c)} earlier" ${i === 0 ? 'hidden' : ''}>${icon('chev-left')}</button>
          <button type="button" data-cat-remove="${key}:${i}" aria-label="Remove ${escapeHtml(c)}">${icon('close')}</button></span>`).join('')}</div>
        <form class="add-row" data-cat-add="${key}"><label class="sr-only" for="add-${key}">New category</label>
          <input id="add-${key}" class="input" maxlength="100" placeholder="New category name" />
          <button class="btn btn-outline" type="submit">${icon('plus')} Add</button></form>
        <p class="field-hint">Renaming a category does not change existing radiators — edit those radiators too.</p>
        <div style="display:flex;justify-content:flex-end"><button type="button" class="btn btn-green" data-save="${key}">Save categories</button></div>
      </section>`).join('')}

      <section class="panel" data-sec="vehicle_taxonomy">
        <h2>Vehicle brands & models</h2>
        <p class="panel-sub">These drive the Make > Model > Year search. Years: ${years.length ? `${Math.min(...years)}–${Math.max(...years)}` : 'not set'}.</p>
        <div class="form-grid cols-2">
          <div class="field"><label for="yr-from">Years from</label><input id="yr-from" class="input" type="number" data-yr-from value="${years.length ? Math.min(...years) : 2000}" /></div>
          <div class="field"><label for="yr-to">Years to</label><input id="yr-to" class="input" type="number" data-yr-to value="${years.length ? Math.max(...years) : new Date().getFullYear()}" /></div>
        </div>
        <div style="display:grid;gap:8px">
          ${Object.entries(s.vehicle_taxonomy).map(([make, d]) => `
            <details class="make-block"><summary>${escapeHtml(make)} <span class="muted" style="font-weight:500;font-size:var(--fs-sm)">${d.models.length} models ${icon('chev-down')}</span></summary>
              <div class="mb-body">
                <div class="tag-list">${d.models.map((m, i) => `<span class="tag">${escapeHtml(m)}<button type="button" data-model-remove="${escapeHtml(make)}|${i}" aria-label="Remove ${escapeHtml(m)}">${icon('close')}</button></span>`).join('')}</div>
                <form class="add-row" data-model-add="${escapeHtml(make)}"><label class="sr-only" for="m-${escapeHtml(make)}">New model for ${escapeHtml(make)}</label>
                  <input id="m-${escapeHtml(make)}" class="input" maxlength="100" placeholder="Add a model" /><button class="btn btn-outline" type="submit">${icon('plus')} Add</button></form>
                <button type="button" class="btn btn-ghost btn-sm" style="justify-self:start;color:var(--danger)" data-make-remove="${escapeHtml(make)}">${icon('trash')} Remove ${escapeHtml(make)}</button>
              </div></details>`).join('')}
        </div>
        <form class="add-row" data-make-add><label class="sr-only" for="new-make">New brand</label>
          <input id="new-make" class="input" maxlength="60" placeholder="Add a brand, e.g. Peugeot" /><button class="btn btn-outline" type="submit">${icon('plus')} Add brand</button></form>
        <div style="display:flex;justify-content:flex-end"><button type="button" class="btn btn-green" data-save="vehicle_taxonomy">Save vehicles</button></div>
      </section>

      <section class="panel" data-sec="why_us">
        <h2>"Why buy from Never Ends" points</h2>
        <div class="list-editor">${s.why_us.map((w, i) => `
          <div class="le-row" data-why="${i}">
            <div class="form-grid cols-2">
              <div class="field"><label for="w-t-${i}">Title</label><input id="w-t-${i}" class="input" maxlength="80" data-why-title value="${escapeHtml(w.title)}" /></div>
              <div class="field"><label for="w-i-${i}">Icon</label><select id="w-i-${i}" class="select" data-why-icon>${WHY_ICONS.map(([v, l]) => `<option value="${v}" ${w.icon === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
              <div class="field span-2"><label for="w-x-${i}">Text</label><input id="w-x-${i}" class="input" maxlength="300" data-why-text value="${escapeHtml(w.text)}" /></div>
            </div>
            <div class="le-tools"><button type="button" class="btn btn-ghost btn-sm" data-why-remove="${i}">${icon('trash')} Remove</button></div>
          </div>`).join('')}</div>
        ${s.why_us.length < 8 ? `<button type="button" class="btn btn-outline" style="justify-self:start" data-why-add>${icon('plus')} Add a point</button>` : ''}
        <div style="display:flex;justify-content:flex-end"><button type="button" class="btn btn-green" data-save="why_us">Save points</button></div>
      </section>

      <section class="panel" data-sec="faq">
        <h2>FAQ</h2>
        <div class="list-editor">${s.faq.map((f, i) => `
          <div class="le-row" data-faq="${i}">
            <div class="field"><label for="fq-${i}">Question</label><input id="fq-${i}" class="input" maxlength="200" data-faq-q value="${escapeHtml(f.q)}" /></div>
            <div class="field"><label for="fa-${i}">Answer</label><textarea id="fa-${i}" class="textarea" rows="3" maxlength="2000" data-faq-a style="min-height:80px">${escapeHtml(f.a)}</textarea></div>
            <div class="le-tools">
              <button type="button" class="icon-btn is-sm" data-faq-move="${i}:-1" aria-label="Move question up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
              <button type="button" class="icon-btn is-sm" data-faq-move="${i}:1" aria-label="Move question down" ${i === s.faq.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
              <button type="button" class="btn btn-ghost btn-sm" data-faq-remove="${i}">${icon('trash')} Remove</button>
            </div>
          </div>`).join('')}</div>
        <button type="button" class="btn btn-outline" style="justify-self:start" data-faq-add>${icon('plus')} Add a question</button>
        <div style="display:flex;justify-content:flex-end"><button type="button" class="btn btn-green" data-save="faq">Save FAQ</button></div>
      </section>`;
  };

  // Read text inputs back into s before any repaint or save
  const collect = () => {
    const c = ui.content;
    s.announcement = {
      enabled: c.querySelector('[data-ann-enabled]').checked,
      text: c.querySelector('[data-ann-text]').value.trim(),
      link: c.querySelector('[data-ann-link]').value.trim(),
    };
    c.querySelectorAll('[data-why]').forEach((row) => {
      const w = s.why_us[Number(row.dataset.why)];
      w.title = row.querySelector('[data-why-title]').value.trim();
      w.text = row.querySelector('[data-why-text]').value.trim();
      w.icon = row.querySelector('[data-why-icon]').value;
    });
    c.querySelectorAll('[data-faq]').forEach((row) => {
      const f = s.faq[Number(row.dataset.faq)];
      f.q = row.querySelector('[data-faq-q]').value.trim();
      f.a = row.querySelector('[data-faq-a]').value.trim();
    });
    const from = Number(c.querySelector('[data-yr-from]').value);
    const to = Number(c.querySelector('[data-yr-to]').value);
    if (from >= 1950 && to <= 2100 && from <= to) {
      const yrs = Array.from({ length: to - from + 1 }, (_, i) => from + i);
      for (const d of Object.values(s.vehicle_taxonomy)) d.years = yrs;
    }
  };
  const repaint = () => {
    const open = [...ui.content.querySelectorAll('details[open] summary')].map((x) => x.firstChild.textContent.trim());
    const y = window.scrollY;
    paint();
    ui.content.querySelectorAll('details.make-block').forEach((d) => { if (open.includes(d.querySelector('summary').firstChild.textContent.trim())) d.open = true; });
    window.scrollTo(0, y);
  };

  ui.content.addEventListener('click', (e) => {
    const t = e.target;
    const saveBtn = t.closest('[data-save]');
    if (saveBtn) {
      collect();
      const key = saveBtn.dataset.save;
      if (key === 'faq') s.faq = s.faq.filter((f) => f.q && f.a);
      if (key === 'why_us') s.why_us = s.why_us.filter((w) => w.title && w.text);
      return save([key], saveBtn).then(repaint);
    }
    const act = (sel) => t.closest(`[${sel}]`)?.getAttribute(sel);
    let v;
    if ((v = act('data-cat-remove'))) { collect(); const [k, i] = v.split(':'); s[k].splice(Number(i), 1); return repaint(); }
    if ((v = act('data-cat-up'))) { collect(); const [k, i] = v.split(':'); const n = Number(i); [s[k][n - 1], s[k][n]] = [s[k][n], s[k][n - 1]]; return repaint(); }
    if ((v = act('data-model-remove'))) { collect(); const [m, i] = v.split('|'); s.vehicle_taxonomy[m].models.splice(Number(i), 1); return repaint(); }
    if ((v = act('data-make-remove'))) {
      if (!confirm(`Remove ${v} and all its models from the search?`)) return undefined;
      collect(); delete s.vehicle_taxonomy[v]; return repaint();
    }
    if (t.closest('[data-why-add]')) { collect(); s.why_us.push({ icon: 'check', title: '', text: '' }); return repaint(); }
    if ((v = act('data-why-remove'))) { collect(); s.why_us.splice(Number(v), 1); return repaint(); }
    if (t.closest('[data-faq-add]')) { collect(); s.faq.push({ q: '', a: '' }); repaint(); ui.content.querySelector(`#fq-${s.faq.length - 1}`)?.focus(); return undefined; }
    if ((v = act('data-faq-remove'))) { collect(); s.faq.splice(Number(v), 1); return repaint(); }
    if ((v = act('data-faq-move'))) {
      collect();
      const [i, d] = v.split(':').map(Number);
      const j = i + d;
      if (j >= 0 && j < s.faq.length) [s.faq[i], s.faq[j]] = [s.faq[j], s.faq[i]];
      return repaint();
    }
    return undefined;
  });

  ui.content.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const input = f.querySelector('input');
    const value = input.value.trim();
    if (!value) return;
    collect();
    if (f.dataset.catAdd) {
      const k = f.dataset.catAdd;
      if (s[k].some((c) => c.toLowerCase() === value.toLowerCase())) return showToast('That category already exists.', 'warning');
      s[k].push(value);
    } else if (f.dataset.modelAdd) {
      const models = s.vehicle_taxonomy[f.dataset.modelAdd].models;
      if (models.some((m) => m.toLowerCase() === value.toLowerCase())) return showToast('That model already exists.', 'warning');
      models.push(value);
    } else if (f.hasAttribute('data-make-add')) {
      if (s.vehicle_taxonomy[value]) return showToast('That brand already exists.', 'warning');
      const yrs = Object.values(s.vehicle_taxonomy)[0]?.years || Array.from({ length: new Date().getFullYear() - 1999 }, (_, i) => 2000 + i);
      s.vehicle_taxonomy[value] = { models: [], years: yrs };
    }
    repaint();
    return undefined;
  });

  ui.content.addEventListener('change', (e) => {
    if (e.target.matches('[data-approval]')) {
      s.reviews_need_approval = e.target.checked;
      save(['reviews_need_approval']);
    }
  });

  paint();
}
