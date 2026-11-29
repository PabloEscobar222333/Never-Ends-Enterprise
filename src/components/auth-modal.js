// Customer sign-in: Google, or email + a password for this site; then a display name for reviews.
import { openModal } from './modal.js';
import { apiRequest } from '../api.js';
import { setSession, updateUser, state } from '../state.js';
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';
import { googleSignInAvailable } from '../lib/firebase.js';
import { showToast } from './toast.js';

/** Resolves with the user when signed in, or null if the visitor closes the sheet. */
export function openSignIn({ reason = 'Sign in to write a review.' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const content = document.createElement('div');
    const modal = openModal({
      title: 'Sign in',
      content,
      onClose: () => { if (!done) resolve(null); },
    });
    const finish = (user) => {
      done = true;
      modal.close();
      resolve(user);
    };

    let email = '';
    let remember = true;

    // Load Google's sign-in code as soon as the box opens, so the popup opens straight from the tap
    // (some phones block popups that open after a delay).
    const googleReady = googleSignInAvailable() ? import('../lib/firebase.js').then((m) => m.preloadGoogle?.().then(() => m)) : null;

    const signedIn = (res) => {
      setSession(res.token, res.user, remember);
      if (res.needs_name) stepName(res.user);
      else finish(res.user);
    };

    // Step 1: Google, or an email address.
    const stepStart = () => {
      content.innerHTML = `
        <p class="muted" style="margin-bottom:16px">${escapeHtml(reason)}</p>
        <button type="button" class="btn btn-outline btn-block btn-lg btn-google" data-google>${icon('google')} Continue with Google</button>
        <div class="auth-or"><span></span>or use your email<span></span></div>
        <form data-email novalidate style="display:grid;gap:14px">
          <div class="field">
            <label for="signin-email">Email address</label>
            <input id="signin-email" class="input" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="you@example.com" value="${escapeHtml(email)}" />
            <p class="field-error" data-error role="alert"></p>
          </div>
          <button class="btn btn-green btn-block btn-lg" type="submit">Continue with email</button>
        </form>`;

      const form = content.querySelector('[data-email]');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        const err = form.querySelector('[data-error]');
        err.textContent = '';
        const value = form.email.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { err.textContent = 'Enter a valid email address, e.g. you@example.com.'; form.email.focus(); return; }
        btn.disabled = true;
        try {
          const res = await apiRequest('/auth/email/start', { method: 'POST', body: { email: value } });
          email = value;
          if (res.next === 'owner') err.innerHTML = 'This is the shop owner account. Please sign in at <a href="/dashboard/login">the owner login</a>.';
          else if (res.next === 'google') err.textContent = 'This email signs in with Google. Use "Continue with Google" above.';
          else stepPassword(res.next === 'create');
        } catch (ex) {
          err.textContent = ex.message;
        } finally {
          btn.disabled = false;
        }
      });

      content.querySelector('[data-google]').addEventListener('click', async (e) => {
        if (!googleReady) { showToast('Google sign-in is not switched on yet. Please use your email for now.', 'warning'); return; }
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const { getGoogleIdToken } = await googleReady;
          const idToken = await getGoogleIdToken();
          const res = await apiRequest('/auth/google', { method: 'POST', body: { idToken, remember } });
          signedIn(res);
        } catch (ex) {
          if (!ex.cancelled) showToast(ex.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
      form.email.focus();
    };

    // Step 2: password (sign in) or a new password (first time).
    const stepPassword = (isNew) => {
      content.innerHTML = `
        <div class="auth-email-row">${icon('mail')}<span>${escapeHtml(email)}</span><button type="button" class="link-btn" data-change>Change</button></div>
        <form data-password novalidate style="display:grid;gap:14px">
          <input type="email" name="username" autocomplete="username" value="${escapeHtml(email)}" hidden />
          <div class="field">
            <label for="signin-password">${isNew ? 'Create a password' : 'Password'}</label>
            <div class="pw-wrap">
              <input id="signin-password" class="input" name="password" type="password" required minlength="${isNew ? 8 : 1}" maxlength="128"
                autocomplete="${isNew ? 'new-password' : 'current-password'}" aria-describedby="pw-hint" />
              <button type="button" class="pw-toggle" data-toggle aria-label="Show password" aria-pressed="false">${icon('eye')}</button>
            </div>
            <p class="field-hint" id="pw-hint">${isNew
              ? 'At least 8 characters. This is a new password for this website — not your email account password.'
              : 'Your password for this website (not your email account password).'}</p>
            <p class="field-error" data-error role="alert"></p>
          </div>
          <label class="check"><input type="checkbox" name="remember" ${remember ? 'checked' : ''} /> Keep me logged in on this device</label>
          <button class="btn btn-green btn-block btn-lg" type="submit">${isNew ? 'Create account and continue' : 'Sign in'}</button>
          ${isNew ? '' : '<p class="field-hint" style="text-align:center">Forgot your password? Message us on WhatsApp and we will help, or use Google if this is a Gmail address.</p>'}
        </form>`;

      const form = content.querySelector('[data-password]');
      content.querySelector('[data-change]').addEventListener('click', stepStart);
      const toggle = form.querySelector('[data-toggle]');
      toggle.addEventListener('click', () => {
        const show = form.password.type === 'password';
        form.password.type = show ? 'text' : 'password';
        toggle.setAttribute('aria-pressed', String(show));
        toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        toggle.innerHTML = icon(show ? 'eye-off' : 'eye');
        form.password.focus();
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        const err = form.querySelector('[data-error]');
        err.textContent = '';
        const password = form.password.value;
        remember = form.remember.checked;
        if (!password) { err.textContent = 'Enter your password.'; form.password.focus(); return; }
        if (isNew && password.length < 8) { err.textContent = 'Use at least 8 characters for your password.'; form.password.focus(); return; }
        btn.disabled = true;
        try {
          const res = await apiRequest(isNew ? '/auth/email/register' : '/auth/email/login', { method: 'POST', body: { email, password, remember } });
          signedIn(res);
        } catch (ex) {
          err.textContent = ex.message;
          form.password.select();
        } finally {
          btn.disabled = false;
        }
      });
      form.password.focus();
    };

    const stepName = (user) => {
      content.innerHTML = `
        <p class="muted" style="margin-bottom:16px">You're signed in. What name should we show on your reviews?</p>
        <form data-name novalidate style="display:grid;gap:14px">
          <div class="field">
            <label for="display-name">Display name</label>
            <input id="display-name" class="input" name="display_name" maxlength="60" required autofocus autocomplete="nickname" placeholder="e.g. Kwame A." value="${escapeHtml(user.display_name || '')}" />
            <p class="field-hint">Shown publicly next to your reviews. Your email or phone is never shown.</p>
            <p class="field-error" data-error role="alert"></p>
          </div>
          <button class="btn btn-green btn-block btn-lg" type="submit">Save and continue</button>
        </form>`;
      const form = content.querySelector('[data-name]');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = form.querySelector('[data-error]');
        try {
          const res = await apiRequest('/auth/profile', { method: 'PUT', body: { display_name: form.display_name.value } });
          updateUser(res.user);
          finish(res.user);
        } catch (ex) {
          err.textContent = ex.message;
        }
      });
      form.display_name.focus();
    };

    if (state.user && !state.user.display_name) stepName(state.user);
    else stepStart();
  });
}
