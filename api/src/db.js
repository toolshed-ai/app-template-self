/* db.js -- this tool's own Postgres database (site setting PG_CONNECTION_STRING,
   made by tool-database.ps1 on the marketplace's Postgres server). One client, so no
   per-tenant rules: every query runs as the tool's own login, which can reach
   nothing else on the server.

   The schema (db/schema.sql, copied in at build) is applied automatically the
   first time the API touches the database after a deploy. */
const { Pool, types } = require("pg");
const fs = require("node:fs");
const path = require("node:path");
types.setTypeParser(1082, v => v);          // dates stay "YYYY-MM-DD"
types.setTypeParser(1700, v => Number(v));  // numeric -> number

let pool = null, ready = null;
function db() {
  if (pool) return pool;
  const cs = process.env.PG_CONNECTION_STRING;
  if (!cs) throw new Error("the database is not set up yet (PG_CONNECTION_STRING)");
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(cs);
  pool = new Pool({ connectionString: cs, ssl: local ? false : { rejectUnauthorized: true },
                    max: 6, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 8_000 });
  return pool;
}

function schemaFile() {
  for (const f of [path.join(__dirname, "..", "schema.sql"), path.join(__dirname, "..", "..", "db", "schema.sql")])
    if (fs.existsSync(f)) return f;
  return null;
}
function migrate() {
  if (!ready) ready = (async () => {
    const f = schemaFile(); if (!f) return;
    const c = await db().connect();
    try {
      await c.query("SELECT pg_advisory_lock(7152)");
      await c.query(fs.readFileSync(f, "utf8").replace(/^\s*SET ROLE .*$/m, ""));
    } finally {
      await c.query("SELECT pg_advisory_unlock(7152)").catch(() => {});
      c.release();
    }
  })().catch(e => { ready = null; throw e; });
  return ready;
}

async function q(text, params) { await migrate(); return db().query(text, params); }

/* Several statements that must all happen or none: tx(async c => { ... c.query(...) }) */
async function tx(fn) {
  await migrate();
  const c = await db().connect();
  try { await c.query("BEGIN"); const out = await fn(c); await c.query("COMMIT"); return out; }
  catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; }
  finally { c.release(); }
}

async function getSetting(key, fallback) {
  const r = await q("SELECT value FROM settings WHERE key = $1", [key]);
  return r.rows[0] ? r.rows[0].value : fallback;
}
async function setSetting(key, value, by) {
  await q(`INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
          [key, JSON.stringify(value), by || ""]);
}

module.exports = { q, tx, db, migrate, getSetting, setSetting };
