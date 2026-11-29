// Owner sign-in: email or phone, then a 4-digit PIN (or Google linked to the owner account).
import { apiRequest } from '../../api.js';
import { setSession, isOwner } from '../../state.js';
import { icon } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/escape.js';
import { navigate } from '../../router.js';
import { googleSignInAvailable } from '../../lib/firebase.js';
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
            <label for="owner-id">Email or phone</label>
            <input id="owner-id" name="identifier" class="input" autocomplete="username" required autofocus />
          </div>
          <div class="field" data-pin-field hidden>
            <label for="owner-pin">4-digit PIN</label>
            <input id="owner-pin" name="pin" class="input pin-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="current-password" />
          </div>
          <label class="check"><input type="checkbox" name="remember" /> Keep me logged in on this device</label>
          <p class="field-error" data-error role="alert"></p>
          <button class="btn btn-green btn-lg btn-block" type="submit" data-submit>Continue</button>
        </form>
        ${googleSignInAvailable() ? `<button type="button" class="btn btn-outline btn-block" data-google>${icon('google')} Sign in with Google</button>` : ''}
        <a href="/" class="muted" style="font-size:var(--fs-sm);text-align:center">${icon('arrow-left')} Back to the shop</a>
      </div>
    </div>`;

  const form = main.querySelector('[data-form]');
  const err = main.querySelector('[data-error]');
  const pinField = main.querySelector('[data-pin-field]');
  let stage = 'id';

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
    if (form.pin.value.length === 4) form.requestSubmit();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const btn = main.querySelector('[data-submit]');
    const identifier = form.identifier.value.trim();
    if (!identifier) { err.textContent = 'Enter your email or phone number.'; return; }
    btn.disabled = true;
    try {
      if (stage === 'id') {
        const res = await apiRequest('/auth/identify', { method: 'POST', body: { identifier, intent: 'owner' } });
        if (res.next === 'pin') {
          stage = 'pin';
          pinField.hidden = false;
          form.identifier.readOnly = true;
          btn.textContent = 'Sign in';
          form.pin.focus();
        }
      } else {
        if (!/^\d{4}$/.test(form.pin.value)) { err.textContent = 'Enter your 4-digit PIN.'; return; }
        const remember = form.remember.checked;
        const res = await apiRequest('/auth/login', { method: 'POST', body: { identifier, pin: form.pin.value, remember } });
        done(res, remember);
      }
    } catch (ex) {
      err.textContent = ex.message;
      if (stage === 'pin') { form.pin.value = ''; form.pin.focus(); }
    } finally {
      btn.disabled = false;
    }
  });

  main.querySelector('[data-google]')?.addEventListener('click', async () => {
    err.textContent = '';
    try {
      const { getGoogleIdToken } = await import('../../lib/firebase.js');
      const idToken = await getGoogleIdToken();
      const remember = form.remember.checked;
      const res = await apiRequest('/auth/google', { method: 'POST', body: { idToken, remember, intent: 'owner' } });
      done(res, remember);
    } catch (ex) {
      if (!ex.cancelled) err.innerHTML = escapeHtml(ex.message);
    }
  });
}
