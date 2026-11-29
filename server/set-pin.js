// Create the owner account or reset its PIN. The owner signs in with this phone number + PIN.
//   npm run set-pin -- 0241234567
// If an owner account already exists without this phone (e.g. one made with an email), the phone is added to it.
// Prints a temporary PIN. The owner must choose a new PIN at first sign-in.
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { query } from './db.js';
import { isEmail, normalizePhone, phoneDigits, isWeakPin } from './utils.js';

const identifier = (process.argv[2] || '').trim();
if (!identifier) {
  console.error('Usage: npm run set-pin -- <owner phone number>');
  process.exit(1);
}

function tempPin() {
  let pin;
  do pin = String(randomInt(0, 10000)).padStart(4, '0');
  while (isWeakPin(pin));
  return pin;
}

try {
  const phone = isEmail(identifier) ? null : normalizePhone(identifier);
  if (!phone) throw new Error('Enter the owner phone number (the owner signs in with phone + PIN).');

  let [existing] = await query(`SELECT id FROM users WHERE regexp_replace(phone, '\\D', '', 'g') = $1`, [phoneDigits(phone)]);
  if (!existing) {
    const owners = await query(`SELECT id FROM users WHERE role = 'owner' ORDER BY id`);
    if (owners.length === 1) {
      [existing] = await query(`UPDATE users SET phone = $2 WHERE id = $1 RETURNING id`, [owners[0].id, phone]);
      console.log(`Phone ${phone} added to the existing owner account.`);
    }
  }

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
      [null, phone, hash],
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
