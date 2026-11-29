// Owner sign-in: shop phone number + 4-digit PIN (nothing else).
import { apiRequest } from '../../api.js';
import { setSession, isOwner } from '../../state.js';
import { icon } from '../../lib/icons.js';
import { navigate } from '../../router.js';
import { MUST_CHANGE_KEY } from './index.js';

export function render(main, { query }) {
  const next = query.get('next')?.startsWith('/dashboard') ? query.get('next') : '/dashboard';
  if (isOwner() && !sessionStorage.getItem(MUST_CHANGE_KEY)) { navigate(next, { replace: true }); return; }

  main.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card">
        <a href="/" class="wordmark"><span class="wm-top">NEVER ENDS</span><span class="wm-bottom">ENTERPRISE</span></a>
        <div><h1>Owner sign in</h1><p class="muted" style="margin-top:6px">Manage products, shop info and reviews.</p></div>
        ${query.get('expired') ? `<p class="loc-status is-error" role="alert">${icon('lock')} Your session ended. Please sign in again.</p>` : ''}
        <form data-form novalidate style="display:grid;gap:16px">
          <div class="field">
            <label for="owner-phone">Phone number</label>
            <input id="owner-phone" name="phone" class="input" type="tel" inputmode="tel" autocomplete="tel" placeholder="024 123 4567" required autofocus />
          </div>
          <div class="field">
            <label for="owner-pin">4-digit PIN</label>
            <input id="owner-pin" name="pin" class="input pin-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="current-password" />
          </div>
          <label class="check"><input type="checkbox" name="remember" /> Keep me logged in on this device</label>
          <p class="field-error" data-error role="alert"></p>
          <button class="btn btn-green btn-lg btn-block" type="submit" data-submit>Sign in</button>
        </form>
        <a href="/" class="muted" style="font-size:var(--fs-sm);text-align:center">${icon('arrow-left')} Back to the shop</a>
      </div>
    </div>`;

  const form = main.querySelector('[data-form]');
  const err = main.querySelector('[data-error]');

  const done = (res, remember) => {
    setSession(res.token, res.user, remember);
    if (res.must_change_pin) {
      sessionStorage.setItem(MUST_CHANGE_KEY, '1');
      navigate('/dashboard/change-pin', { replace: true });
    } else {
      sessionStorage.removeItem(MUST_CHANGE_KEY);
      navigate(next, { replace: true });
    }
  };

  form.pin.addEventListener('input', () => {
    form.pin.value = form.pin.value.replace(/\D/g, '').slice(0, 4);
    if (form.pin.value.length === 4 && form.phone.value.trim()) form.requestSubmit();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const btn = main.querySelector('[data-submit]');
    const phone = form.phone.value.trim();
    if (!phone) { err.textContent = 'Enter the shop phone number.'; form.phone.focus(); return; }
    if (!/^\d{4}$/.test(form.pin.value)) { err.textContent = 'Enter your 4-digit PIN.'; form.pin.focus(); return; }
    btn.disabled = true;
    try {
      const remember = form.remember.checked;
      const res = await apiRequest('/auth/login', { method: 'POST', body: { phone, pin: form.pin.value, remember } });
      done(res, remember);
    } catch (ex) {
      err.textContent = ex.message;
      form.pin.value = '';
      form.pin.focus();
    } finally {
      btn.disabled = false;
    }
  });
}
