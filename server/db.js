// Database access. The client is created lazily on first use, so a missing
// DATABASE_URL gives a clear error on the first query instead of crashing at import.
//
// Production: Neon Postgres over HTTP (@neondatabase/serverless).
// Local only: DATABASE_URL=pglite://.data/dev runs an in-process Postgres (PGlite,
// a dev dependency) so the site can be tried without a Neon account.

let clientPromise = null;

async function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not set. Add it to .env (see .env.example).');
  }

  if (url.startsWith('pglite:')) {
    const dir = url.replace(/^pglite:(\/\/)?/, '') || '.data/dev';
    const { PGlite } = await import('@electric-sql/pglite');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(dir, { recursive: true });
    const db = new PGlite(dir);
    await db.waitReady;
    return {
      query: async (text, params = []) => (await db.query(text, params)).rows,
      transaction: (list) =>
        db.transaction(async (tx) => {
          const out = [];
          for (const [text, params] of list) out.push((await tx.query(text, params || [])).rows);
          return out;
        }),
      exec: (text) => db.exec(text),
    };
  }

  const { neon } = await import('@neondatabase/serverless');
  const sqlFn = neon(url);
  return {
    query: (text, params = []) => sqlFn.query(text, params),
    transaction: (list) => sqlFn.transaction(list.map(([text, params]) => sqlFn.query(text, params || []))),
    exec: async (text) => {
      for (const statement of splitStatements(text)) await sqlFn.query(statement);
    },
  };
}

function getClient() {
  if (!clientPromise) {
    clientPromise = createClient().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

/** Run one parameterised query. Returns the rows. */
export async function query(text, params = []) {
  const client = await getClient();
  return client.query(text, params);
}

/** Run several parameterised queries in one transaction: [[text, params], ...]. */
export async function transaction(list) {
  const client = await getClient();
  return client.transaction(list);
}

/** Run a multi-statement script (used by migrate.js). */
export async function execScript(text) {
  const client = await getClient();
  return client.exec(text);
}

/**
 * Tagged template: sql`SELECT * FROM products WHERE id = ${id}`.
 * Values always become $1, $2... parameters, never SQL text.
 */
export function sql(strings, ...values) {
  let text = strings[0];
  for (let i = 0; i < values.length; i++) text += `$${i + 1}${strings[i + 1]}`;
  return query(text, values);
}

/** Small helper for dynamic WHERE clauses. add(value) returns "$n". */
export function paramBuilder() {
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };
  return { params, add };
}

function splitStatements(text) {
  return text
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}
