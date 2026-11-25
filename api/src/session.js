/* session.js -- the app's own sign-in (no marketplace gate; Free plan).
   After an email link is used, the browser holds one cookie, app_s: the
   person's email and an expiry, signed with SECRET_KEY (HMAC, a site setting
   the builder or tool-database.ps1 made). HttpOnly, so page scripts can't read it.
   Nothing else from the browser is trusted.

   Who gets in: an active row in `people` (the invite list), or an email in
   OPERATOR_EMAILS (whoever asked for the tool, and support), who always gets in as admin. */
const crypto = require("node:crypto");
const { q } = require("./db");

const COOKIE = "app_s", DAYS = 30;
const key = () => {
  const k = Buffer.from(process.env.SECRET_KEY || "", "base64");
  if (k.length !== 32) throw new Error("SECRET_KEY is missing or not 32 bytes (base64)");
  return crypto.createHmac("sha256", k).update("app-session").digest();
};
const sign = s => crypto.createHmac("sha256", key()).update(s).digest("base64url");

function makeCookie(email) {
  const v = Buffer.from(JSON.stringify({ e: email, exp: Date.now() + DAYS * 864e5 })).toString("base64url");
  return { name: COOKIE, value: `${v}.${sign(v)}`, path: "/", httpOnly: true, secure: true, sameSite: "Lax", maxAge: DAYS * 86400 };
}
const clearCookie = () => ({ name: COOKIE, value: "", path: "/", httpOnly: true, secure: true, sameSite: "Lax", maxAge: 0 });

function readCookie(req) {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const [v, sig] = m[1].split(".");
  if (!v || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(v));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const j = JSON.parse(Buffer.from(v, "base64url").toString("utf8")); return j.exp > Date.now() ? String(j.e || "") : null; }
  catch (_) { return null; }
}

const operators = () => (process.env.OPERATOR_EMAILS || "").toLowerCase().split(/[,;\s]+/).filter(Boolean);
const isOperator = email => operators().includes(String(email || "").toLowerCase());

/* May this email sign in at all? (used before sending a link) */
async function allowed(email) {
  email = String(email || "").toLowerCase();
  if (isOperator(email)) return true;
  const r = await q("SELECT 1 FROM people WHERE email = $1 AND active", [email]);
  return !!r.rows[0];
}

/* The signed-in person, re-read from the invite list (cached 30s), or null.
   -> { email, name, role, operator } */
const cache = new Map();
async function who(req) {
  const email = readCookie(req); if (!email) return null;
  const c = cache.get(email);
  if (c && Date.now() - c.at < 30_000) return c.v;
  let v = null;
  const r = (await q("SELECT email, name, role, active FROM people WHERE email = $1", [email])).rows[0];
  if (isOperator(email)) v = { email, name: (r && r.name) || email.split("@")[0], role: "admin", operator: true };
  else if (r && r.active) v = { email, name: r.name, role: r.role, operator: false };
  if (v) q("UPDATE people SET last_seen = now() WHERE email = $1 AND (last_seen IS NULL OR last_seen < now() - interval '10 minutes')", [email]).catch(() => {});
  cache.set(email, { at: Date.now(), v });
  if (cache.size > 500) cache.clear();
  return v;
}
const forget = () => cache.clear();

module.exports = { makeCookie, clearCookie, readCookie, allowed, who, forget, isOperator };
