// Escape every piece of user or database text placed into HTML.
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"'`]/g, (c) => MAP[c]);
}

/** Tagged template that escapes interpolated values. Use raw() to insert trusted HTML. */
export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    out += (Array.isArray(v) ? v.map(toHtml).join('') : toHtml(v)) + strings[i + 1];
  }
  return new SafeHtml(out);
}

class SafeHtml {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

export const raw = (value) => new SafeHtml(String(value ?? ''));

function toHtml(v) {
  if (v instanceof SafeHtml) return v.value;
  if (v === false || v === null || v === undefined) return '';
  return escapeHtml(v);
}
