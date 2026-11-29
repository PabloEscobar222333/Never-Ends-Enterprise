// Create the owner account or reset its PIN.
//   npm run set-pin -- owner@example.com
//   npm run set-pin -- 0241234567
// Prints a temporary PIN. The owner must choose a new PIN at first sign-in.
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { query } from './db.js';
import { isEmail, normalizePhone, phoneDigits, isWeakPin } from './utils.js';

const identifier = (process.argv[2] || '').trim();
if (!identifier) {
  console.error('Usage: npm run set-pin -- <email or phone>');
  process.exit(1);
}

function tempPin() {
  let pin;
  do pin = String(randomInt(0, 10000)).padStart(4, '0');
  while (isWeakPin(pin));
  return pin;
}

try {
  const email = isEmail(identifier) ? identifier.toLowerCase() : null;
  const phone = email ? null : normalizePhone(identifier);
  if (!email && !phone) throw new Error('Enter a valid email address or phone number.');

  const [existing] = email
    ? await query(`SELECT id FROM users WHERE LOWER(email) = $1`, [email])
    : await query(`SELECT id FROM users WHERE regexp_replace(phone, '\\D', '', 'g') = $1`, [phoneDigits(phone)]);

  const pin = tempPin();
  const hash = await bcrypt.hash(pin, 10);

  if (existing) {
    await query(
      `UPDATE users SET role = 'owner', pin_hash = $2, must_change_pin = TRUE, failed_pin_attempts = 0, pin_locked_until = NULL, updated_at = NOW() WHERE id = $1`,
      [existing.id, hash],
    );
    console.log(`Owner PIN reset for ${identifier}.`);
  } else {
    await query(
      `INSERT INTO users (email, phone, role, pin_hash, must_change_pin, full_name, display_name)
       VALUES ($1, $2, 'owner', $3, TRUE, 'Never Ends Enterprise', 'Never Ends Enterprise')`,
      [email, phone, hash],
    );
    console.log(`Owner account created for ${identifier}.`);
  }
  console.log(`Temporary PIN: ${pin}`);
  console.log('Sign in at /dashboard/login. You will be asked to choose a new PIN straight away.');
  process.exit(0);
} catch (err) {
  console.error('set-pin failed:', err.message);
  process.exit(1);
}
