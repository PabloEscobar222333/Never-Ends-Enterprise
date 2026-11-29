// Make > Model > Year selectors driven by the vehicle taxonomy setting.
import { escapeHtml } from '../lib/escape.js';

export function makeOptions(taxonomy, selected = '') {
  return ['<option value="">Any brand</option>',
    ...Object.keys(taxonomy || {}).sort().map((m) => `<option value="${escapeHtml(m)}" ${m === selected ? 'selected' : ''}>${escapeHtml(m)}</option>`)].join('');
}

export function modelOptions(taxonomy, make, selected = '') {
  const models = taxonomy?.[make]?.models || [];
  return ['<option value="">Any model</option>',
    ...models.map((m) => `<option value="${escapeHtml(m)}" ${m === selected ? 'selected' : ''}>${escapeHtml(m)}</option>`)].join('');
}

export function yearOptions(taxonomy, make, selected = '') {
  const years = [...(taxonomy?.[make]?.years || [])].sort((a, b) => b - a);
  return ['<option value="">Any year</option>',
    ...years.map((y) => `<option value="${y}" ${String(y) === String(selected) ? 'selected' : ''}>${y}</option>`)].join('');
}

/** Wire three <select>s so Model and Year follow Make. */
export function bindVehicleSelects({ make, model, year }, taxonomy, initial = {}) {
  make.innerHTML = makeOptions(taxonomy, initial.make);
  const refresh = (keep = {}) => {
    const m = make.value;
    model.innerHTML = modelOptions(taxonomy, m, keep.model);
    model.disabled = !m;
    if (year) {
      year.innerHTML = yearOptions(taxonomy, m, keep.year);
      year.disabled = !m;
    }
  };
  refresh(initial);
  make.addEventListener('change', () => refresh());
  return refresh;
}
