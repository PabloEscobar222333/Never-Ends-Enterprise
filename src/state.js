// App state: signed-in user, cached shop profile and site settings.
import { apiRequest } from './api.js';

const TOKEN_KEY = 'nee_token';
const USER_KEY = 'nee_user';
const listeners = new Set();

function storageFor(remember) {
  return remember ? localStorage : sessionStorage;
}

function read(key) {
  try {
    return localStorage.getItem(key) ?? sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

// Last known shop profile and settings, kept on the phone so a repeat visit paints the real name, announcement
// and footer instantly. Fresh copies are always fetched right after and replace these.
const SHOP_CACHE = 'nee_shop_cache_v1';
const SETTINGS_CACHE = 'nee_settings_cache_v1';
function readCache(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function writeCache(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked: fine */ }
}

export const state = {
  user: (() => { try { return JSON.parse(read(USER_KEY) || 'null'); } catch { return null; } })(),
  shop: readCache(SHOP_CACHE),
  settings: readCache(SETTINGS_CACHE),
};

export const getToken = () => read(TOKEN_KEY);

/** Save a login. "Keep me logged in" keeps it in localStorage; otherwise only for this browser session. */
export function setSession(token, user, remember = true) {
  clearStorage();
  const store = storageFor(remember);
  store.setItem(TOKEN_KEY, token);
  store.setItem(USER_KEY, JSON.stringify(user));
  state.user = user;
  emit();
}

export function updateUser(user) {
  state.user = user;
  const store = localStorage.getItem(TOKEN_KEY) ? localStorage : sessionStorage;
  store.setItem(USER_KEY, JSON.stringify(user));
  emit();
}

export function signOut() {
  clearStorage();
  state.user = null;
  emit();
}

function clearStorage() {
  for (const s of [localStorage, sessionStorage]) {
    s.removeItem(TOKEN_KEY);
    s.removeItem(USER_KEY);
  }
}

export const isOwner = () => state.user?.role === 'owner';

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn(state);
}

// ---- Shop + settings (fetched once, shared) ----
let shopPromise = null;
let settingsPromise = null;

export function loadShop(force = false) {
  if (!shopPromise || force) {
    shopPromise = apiRequest('/shop')
      .then((shop) => { state.shop = shop; writeCache(SHOP_CACHE, shop); emit(); return shop; })
      .catch((err) => { shopPromise = null; throw err; });
  }
  return shopPromise;
}

export function loadSettings(force = false) {
  if (!settingsPromise || force) {
    settingsPromise = apiRequest('/settings')
      .then((settings) => { state.settings = settings; writeCache(SETTINGS_CACHE, settings); emit(); return settings; })
      .catch((err) => { settingsPromise = null; throw err; });
  }
  return settingsPromise;
}

export function setShop(shop) { state.shop = shop; writeCache(SHOP_CACHE, shop); shopPromise = Promise.resolve(shop); emit(); }
export function setSettings(settings) { state.settings = settings; writeCache(SETTINGS_CACHE, settings); settingsPromise = Promise.resolve(settings); emit(); }
