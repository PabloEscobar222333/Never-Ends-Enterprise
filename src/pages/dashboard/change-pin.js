// Forced PIN change after a temporary PIN (the temp token can only call change-pin).
import { apiRequest } from '../../api.js';
import { setSession, state, getToken } from '../../state.js';
import { navigate } from '../../router.js';
import { MUST_CHANGE_KEY } from './index.js';

export const weakPinReason = (pin) => {
  if (!/^\d{4}$/.test(pin)) return 'Your PIN must be exactly 4 digits.';
  if (/^(\d)\1{3}$/.test(pin)) return 'Avoid one digit repeated (like 1111).';
  const d = pin.split('').map(Number);
  if (d.every((n, i) => !i || n === d[i - 1] + 1) || d.every((n, i) => !i || n === d[i - 1] - 1)) return 'Avoid straight runs (like 1234 or 9876).';
  return null;
};

export function render(main) {
  if (!getToken()) { navigate('/dashboard/login', { replace: true }); return; }
  main.innerHTML = `
    <div class="auth-wrap">
      <form class="auth-card" novalidate data-form>
        <a href="/" class="wordmark"><span class="wm-top">NEVER ENDS</span><span class="wm-bottom">ENTERPRISE</span></a>
        <div><h1>Choose a new PIN</h1><p class="muted" style="margin-top:6px">You signed in with a temporary PIN. Choose your own 4-digit PIN to continue.</p></div>
        <div class="field">
          <label for="new-pin">New PIN</label>
          <input id="new-pin" name="pin" class="input pin-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password" autofocus aria-describedby="pin-hint" />
          <p class="field-hint" id="pin-hint">No repeated digits (1111) or straight runs (1234, 9876).</p>
        </div>
        <div class="field">
          <label for="confirm-pin">Confirm new PIN</label>
          <input id="confirm-pin" name="confirm" class="input pin-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password" />
        </div>
        <p class="field-error" data-error role="alert"></p>
        <button class="btn btn-green btn-lg btn-block" type="submit">Save PIN and continue</button>
      </form>
    </div>`;
  const form = main.querySelector('[data-form]');
  const err = main.querySelector('[data-error]');
  form.addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const reason = weakPinReason(form.pin.value);
    if (reason) { err.textContent = reason; form.pin.focus(); return; }
    if (form.pin.value !== form.confirm.value) { err.textContent = 'The two PINs do not match.'; form.confirm.focus(); return; }
    try {
      const res = await apiRequest('/auth/change-pin', { method: 'POST', body: { new_pin: form.pin.value } });
      const remember = !!localStorage.getItem('nee_token');
      setSession(res.token, res.user || state.user, remember);
      sessionStorage.removeItem(MUST_CHANGE_KEY);
      navigate('/dashboard', { replace: true });
      const { showToast } = await import('../../components/toast.js');
      showToast('Your new PIN is saved.', 'success');
    } catch (ex) {
      err.textContent = ex.message;
      if (ex.status === 401) navigate('/dashboard/login', { replace: true });
    }
  });
}
