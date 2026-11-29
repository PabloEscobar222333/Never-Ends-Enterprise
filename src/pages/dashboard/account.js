// Account: change PIN, sign out.
import { apiRequest } from '../../api.js';
import { state, setSession, signOut } from '../../state.js';
import { icon } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/escape.js';
import { navigate } from '../../router.js';
import { showToast } from '../../components/toast.js';
import { weakPinReason } from './change-pin.js';

export function render(ui) {
  const u = state.user || {};
  ui.content.innerHTML = `
    <section class="panel">
      <h2>Signed in as</h2>
      <div class="contact-line"><span class="ic">${icon('user')}</span><div><small>Owner</small><strong>${escapeHtml(u.email || u.phone || '')}</strong></div></div>
    </section>
    <form class="panel" data-pin novalidate>
      <h2>Change PIN</h2>
      <div class="form-grid cols-2">
        <div class="field span-2"><label for="cur-pin">Current PIN</label><input id="cur-pin" name="current" class="input pin-input" type="password" inputmode="numeric" maxlength="4" autocomplete="current-password" /></div>
        <div class="field"><label for="n-pin">New PIN</label><input id="n-pin" name="pin" class="input pin-input" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" /></div>
        <div class="field"><label for="c-pin">Confirm new PIN</label><input id="c-pin" name="confirm" class="input pin-input" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" /></div>
      </div>
      <p class="field-hint">No repeated digits (1111) or straight runs (1234, 9876). After 5 wrong PINs, sign-in locks for 15 minutes.</p>
      <p class="field-error" data-error role="alert"></p>
      <div style="display:flex;justify-content:flex-end"><button class="btn btn-green" type="submit">${icon('lock')} Change PIN</button></div>
    </form>
    <section class="panel">
      <h2>Sign out</h2>
      <p class="panel-sub">Signs this device out of the dashboard.</p>
      <button type="button" class="btn btn-outline" style="justify-self:start" data-signout>${icon('logout')} Sign out</button>
    </section>`;

  const form = ui.content.querySelector('[data-pin]');
  form.addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = form.querySelector('[data-error]');
    err.textContent = '';
    const reason = weakPinReason(form.pin.value);
    if (!/^\d{4}$/.test(form.current.value)) { err.textContent = 'Enter your current 4-digit PIN.'; return; }
    if (reason) { err.textContent = reason; return; }
    if (form.pin.value !== form.confirm.value) { err.textContent = 'The two new PINs do not match.'; return; }
    try {
      const res = await apiRequest('/auth/change-pin', { method: 'POST', body: { current_pin: form.current.value, new_pin: form.pin.value } });
      setSession(res.token, res.user, !!localStorage.getItem('nee_token'));
      form.reset();
      showToast('PIN changed.', 'success');
    } catch (ex) { err.textContent = ex.message; }
  });
  ui.content.querySelector('[data-signout]').addEventListener('click', () => {
    signOut();
    navigate('/dashboard/login');
  });
}
