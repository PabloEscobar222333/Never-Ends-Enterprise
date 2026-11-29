import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { requireAuth, signToken, signTempToken } from '../middleware/auth.js';
import { verifyGoogleIdToken } from '../firebase-admin.js';
import {
  asyncHandler, httpError, isEmail, normalizePhone, phoneDigits, isWeakPin, rateLimit, trimOrNull,
} from '../utils.js';

const router = Router();
const signInLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many sign-in attempts. Please wait 15 minutes and try again.' });

const LOCK_MINUTES = 15;
const MAX_PIN_ATTEMPTS = 5;
const USER_FIELDS = 'id, email, phone, full_name, display_name, avatar_url, role, must_change_pin, created_at';

const publicUser = (u) => u && ({
  id: u.id, email: u.email, phone: u.phone, full_name: u.full_name, display_name: u.display_name,
  avatar_url: u.avatar_url, role: u.role,
});

async function findByIdentifier(identifier) {
  const value = String(identifier || '').trim();
  if (isEmail(value)) {
    const [user] = await query(`SELECT * FROM users WHERE LOWER(email) = LOWER($1)`, [value]);
    return { user, email: value.toLowerCase(), phone: null };
  }
  const phone = normalizePhone(value);
  if (!phone) throw httpError(400, 'Enter a valid email address or phone number.');
  const [user] = await query(
    `SELECT * FROM users WHERE regexp_replace(phone, '\\D', '', 'g') = $1`,
    [phoneDigits(phone)],
  );
  return { user, email: null, phone };
}

// Step 1: one field, email or phone.
router.post('/identify', signInLimit, asyncHandler(async (req, res) => {
  const { identifier, remember, intent } = req.body || {};
  const found = await findByIdentifier(identifier);
  let user = found.user;

  if (user?.role === 'owner') return res.json({ next: 'pin' });
  if (intent === 'owner') throw httpError(403, 'No shop owner account matches that email or phone.');

  if (!user) {
    [user] = await query(
      `INSERT INTO users (email, phone, role) VALUES ($1, $2, 'customer') RETURNING ${USER_FIELDS}`,
      [found.email, found.phone],
    );
  }
  res.json({ token: signToken(user, !!remember), user: publicUser(user), needs_name: !user.display_name });
}));

// Owner PIN sign-in.
router.post('/login', signInLimit, asyncHandler(async (req, res) => {
  const { identifier, pin, remember } = req.body || {};
  const { user } = await findByIdentifier(identifier);
  if (!user || user.role !== 'owner' || !user.pin_hash) throw httpError(401, 'Email/phone or PIN is incorrect.');

  if (user.pin_locked_until && new Date(user.pin_locked_until) > new Date()) {
    const mins = Math.ceil((new Date(user.pin_locked_until) - Date.now()) / 60000);
    throw httpError(423, `PIN sign-in is locked after too many wrong tries. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`);
  }

  const ok = /^\d{4}$/.test(String(pin || '')) && (await bcrypt.compare(String(pin), user.pin_hash));
  if (!ok) {
    const attempts = (user.failed_pin_attempts || 0) + 1;
    if (attempts >= MAX_PIN_ATTEMPTS) {
      await query(
        `UPDATE users SET failed_pin_attempts = 0, pin_locked_until = NOW() + ($2 || ' minutes')::interval WHERE id = $1`,
        [user.id, String(LOCK_MINUTES)],
      );
      throw httpError(423, `Too many wrong PINs. PIN sign-in is locked for ${LOCK_MINUTES} minutes.`);
    }
    await query(`UPDATE users SET failed_pin_attempts = $2 WHERE id = $1`, [user.id, attempts]);
    const left = MAX_PIN_ATTEMPTS - attempts;
    throw httpError(401, `Wrong PIN. ${left} ${left === 1 ? 'try' : 'tries'} left before a ${LOCK_MINUTES}-minute lock.`);
  }

  await query(`UPDATE users SET failed_pin_attempts = 0, pin_locked_until = NULL WHERE id = $1`, [user.id]);
  if (user.must_change_pin) {
    return res.json({ token: signTempToken(user, !!remember), user: publicUser(user), must_change_pin: true });
  }
  res.json({ token: signToken(user, !!remember), user: publicUser(user) });
}));

// Google sign-in: verify the Firebase ID token, then issue our own JWT.
router.post('/google', signInLimit, asyncHandler(async (req, res) => {
  const { idToken, remember, intent } = req.body || {};
  if (!idToken) throw httpError(400, 'Missing Google token.');
  const decoded = await verifyGoogleIdToken(idToken);
  const email = decoded.email ? decoded.email.toLowerCase() : null;

  let [user] = await query(`SELECT * FROM users WHERE google_id = $1`, [decoded.uid]);
  if (!user && email && decoded.email_verified) {
    [user] = await query(`SELECT * FROM users WHERE LOWER(email) = $1`, [email]);
    if (user) {
      [user] = await query(
        `UPDATE users SET google_id = $2, avatar_url = COALESCE(avatar_url, $3), full_name = COALESCE(full_name, $4), updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [user.id, decoded.uid, decoded.picture || null, decoded.name || null],
      );
    }
  }
  if (!user && intent === 'owner') throw httpError(403, 'This Google account is not linked to the shop owner.');
  if (!user) {
    [user] = await query(
      `INSERT INTO users (email, google_id, full_name, display_name, avatar_url, role)
       VALUES ($1, $2, $3, $4, $5, 'customer') RETURNING *`,
      [email, decoded.uid, decoded.name || null, (decoded.name || '').split(' ')[0]?.slice(0, 60) || null, decoded.picture || null],
    );
  }
  if (intent === 'owner' && user.role !== 'owner') throw httpError(403, 'This Google account is not the shop owner.');
  if (user.role === 'owner' && user.must_change_pin) {
    return res.json({ token: signTempToken(user, !!remember), user: publicUser(user), must_change_pin: true });
  }
  res.json({ token: signToken(user, !!remember), user: publicUser(user), needs_name: !user.display_name });
}));

// Change PIN (owner). A temporary-PIN token may call only this route.
router.post('/change-pin', requireAuth({ allowTemp: true }), asyncHandler(async (req, res) => {
  const { current_pin, new_pin } = req.body || {};
  const [user] = await query(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
  if (!user || user.role !== 'owner') throw httpError(403, 'Only the shop owner has a PIN.');

  const pin = String(new_pin || '');
  if (!/^\d{4}$/.test(pin)) throw httpError(400, 'Your new PIN must be exactly 4 digits.');
  if (isWeakPin(pin)) throw httpError(400, 'That PIN is too easy to guess. Avoid repeated digits (1111) and runs (1234, 9876).');

  const isTemp = req.user.scope === 'change-pin';
  if (!isTemp) {
    const ok = user.pin_hash && (await bcrypt.compare(String(current_pin || ''), user.pin_hash));
    if (!ok) throw httpError(400, 'Your current PIN is incorrect.');
  }
  if (user.pin_hash && (await bcrypt.compare(pin, user.pin_hash))) throw httpError(400, 'Choose a PIN different from the current one.');

  const hash = await bcrypt.hash(pin, 10);
  const [updated] = await query(
    `UPDATE users SET pin_hash = $2, must_change_pin = FALSE, failed_pin_attempts = 0, pin_locked_until = NULL, updated_at = NOW()
     WHERE id = $1 RETURNING ${USER_FIELDS}`,
    [user.id, hash],
  );
  res.json({ token: signToken(updated, !!req.user.remember), user: publicUser(updated) });
}));

router.get('/me', requireAuth(), asyncHandler(async (req, res) => {
  const [user] = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [req.user.id]);
  if (!user) throw httpError(401, 'Your account was not found. Please sign in again.');
  res.json({ user: publicUser(user) });
}));

router.put('/profile', requireAuth(), asyncHandler(async (req, res) => {
  const name = trimOrNull(req.body?.display_name, 60);
  if (!name || name.length < 2) throw httpError(400, 'Please enter a name of at least 2 characters.');
  const [user] = await query(
    `UPDATE users SET display_name = $2, full_name = COALESCE(full_name, $2), updated_at = NOW() WHERE id = $1 RETURNING ${USER_FIELDS}`,
    [req.user.id, name],
  );
  res.json({ user: publicUser(user) });
}));

export default router;
