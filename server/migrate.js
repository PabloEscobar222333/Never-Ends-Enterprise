// Runs schema.sql. Safe to run again (IF NOT EXISTS everywhere).
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execScript, query } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));

try {
  const schema = await readFile(path.join(here, 'schema.sql'), 'utf8');
  await execScript(schema);
  const tables = await query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`);
  console.log('Migration complete. Tables:', tables.map((t) => t.table_name).join(', '));
  process.exit(0);
} catch (err) {
  console.error('Migration failed:', err.message);
  process.exit(1);
}
