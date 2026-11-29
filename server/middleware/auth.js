import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';

const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';

if (!process.env.JWT_SECRET && isProduction) {
  // Refuse to start in production without a signing secret.
  throw new Error('JWT_SECRET is required in production. Set it in the Vercel project environment variables.');
}

const SECRET = process.env.JWT_SECRET || (() => {
  console.warn('[auth] JWT_SECRET is not set: using a random development secret (tokens reset on restart).');
  return randomBytes(32).toString('hex');
})();

/** Full login token: 7 days, or 30 days with "Keep me logged in". */
export function signToken(user, remember = false) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, full_name: user.full_name },
    SECRET,
    { expiresIn: remember ? '30d' : '7d' },
  );
}

/** Short-lived token after a temporary PIN: it can only call change-pin. */
export function signTempToken(user, remember = false) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, full_name: user.full_name, scope: 'change-pin', remember },
    SECRET,
    { expiresIn: '1h' },
  );
}

function readToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return undefined; // present but invalid/expired
  }
}

/** Valid Bearer token required. Change-pin tokens are refused unless allowTemp is set. */
export const requireAuth = (options = {}) => (req, res, next) => {
  const payload = readToken(req);
  if (!payload) return res.status(401).json({ error: 'Please sign in to continue.' });
  if (payload.scope === 'change-pin' && !options.allowTemp) {
    return res.status(403).json({ error: 'Please choose a new PIN first.', code: 'MUST_CHANGE_PIN' });
  }
  req.user = payload;
  next();
};

/** Attach the user when a valid token is present. Never blocks. */
export function optionalAuth(req, _res, next) {
  const payload = readToken(req);
  if (payload && payload.scope !== 'change-pin') req.user = payload;
  next();
}

/** Owner role required (checked on the server for every owner route). */
export function requireOwner(req, res, next) {
  requireAuth()(req, res, () => {
    if (req.user.role !== 'owner') return res.status(403).json({ error: 'Only the shop owner can do this.' });
    next();
  });
}
