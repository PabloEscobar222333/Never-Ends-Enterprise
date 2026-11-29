// Customer sign-in: one field (email or phone) or Google, then a display name for reviews.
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

    const stepIdentify = () => {
      content.innerHTML = `
        <p class="muted" style="margin-bottom:16px">${escapeHtml(reason)} No password needed.</p>
        ${googleSignInAvailable() ? `
          <button type="button" class="btn btn-outline btn-block" data-google>${icon('google')} Continue with Google</button>
          <div style="display:flex;align-items:center;gap:12px;margin:16px 0;color:var(--text-muted);font-size:var(--fs-xs)">
            <span style="flex:1;height:1px;background:var(--border)"></span>OR<span style="flex:1;height:1px;background:var(--border)"></span></div>` : ''}
        <form data-identify novalidate style="display:grid;gap:14px">
          <div class="field">
            <label for="signin-id">Email or phone number</label>
            <input id="signin-id" class="input" name="identifier" autocomplete="username" inputmode="email" required autofocus placeholder="you@example.com or 024 123 4567" />
            <p class="field-error" data-error role="alert"></p>
          </div>
          <label class="check"><input type="checkbox" name="remember" checked /> Keep me logged in on this device</label>
          <button class="btn btn-green btn-block btn-lg" type="submit">Continue</button>
        </form>`;

      content.querySelector('[data-identify]').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const btn = form.querySelector('button[type="submit"]');
        const err = form.querySelector('[data-error]');
        const identifier = form.identifier.value.trim();
        const remember = form.remember.checked;
        err.textContent = '';
        if (!identifier) { err.textContent = 'Enter your email or phone number.'; form.identifier.focus(); return; }
        btn.disabled = true;
        try {
          const res = await apiRequest('/auth/identify', { method: 'POST', body: { identifier, remember } });
          if (res.next === 'pin') {
            err.innerHTML = 'This is the shop owner account. Please sign in at <a href="/dashboard/login">the owner login</a>.';
            return;
          }
          setSession(res.token, res.user, remember);
          if (res.needs_name) stepName(res.user);
          else finish(res.user);
        } catch (ex) {
          err.textContent = ex.message;
        } finally {
          btn.disabled = false;
        }
      });

      content.querySelector('[data-google]')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const { getGoogleIdToken } = await import('../lib/firebase.js');
          const idToken = await getGoogleIdToken();
          const remember = content.querySelector('[name="remember"]')?.checked ?? true;
          const res = await apiRequest('/auth/google', { method: 'POST', body: { idToken, remember } });
          setSession(res.token, res.user, remember);
          if (res.needs_name) stepName(res.user);
          else finish(res.user);
        } catch (ex) {
          if (!ex.cancelled) showToast(ex.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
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
    else stepIdentify();
  });
}
