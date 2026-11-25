/* Settings (admins).
     GET  /api/settings                 what the Settings screen shows
     POST /api/settings { key, value }  save one area (add areas to KEYS)
     POST /api/settings/test { what }   database | microsoft | email
     GET  /api/audit                    the change log (last 300)
   Secrets (keys, passwords) never live here -- they are site settings in Azure. */
const { app } = require("@azure/functions");
const { q, getSetting, setSetting } = require("../db");
const { guard } = require("../guard");
const mail = require("../../integrations/mail");
const audit = require("../audit");

// One entry per settings area: a function that cleans what the page sent.
// Example: general: v => ({ note: String(v.note || "").slice(0, 300) })
const KEYS = {
  general: v => ({ note: String((v && v.note) || "").slice(0, 300) })
};

app.http("settings_get", { methods: ["GET"], authLevel: "anonymous", route: "settings", handler: async (req) => {
  const g = await guard(req, "viewer"); if (g.res) return g.res;
  const out = {};
  for (const k of Object.keys(KEYS)) out[k] = KEYS[k](await getSetting(k, {}));
  return { status: 200, jsonBody: Object.assign(out, { connections: {
    microsoft: !!(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET), email: mail.configured() } }) };
} });

app.http("settings_set", { methods: ["POST"], authLevel: "anonymous", route: "settings", handler: async (req) => {
  const g = await guard(req, "admin"); if (g.res) return g.res;
  const b = await req.json().catch(() => ({}));
  if (!KEYS[b.key]) return { status: 400, jsonBody: { error: "unknown setting" } };
  const v = KEYS[b.key](b.value || {});
  await setSetting(b.key, v, g.who.email);
  await audit.log(g.who.email, "setting", { key: b.key });
  return { status: 200, jsonBody: { ok: true, value: v } };
} });

app.http("settings_test", { methods: ["POST"], authLevel: "anonymous", route: "settings/test", handler: async (req) => {
  const g = await guard(req, "admin"); if (g.res) return g.res;
  const what = ((await req.json().catch(() => ({}))).what) || "";
  const t0 = Date.now(), done = (ok, msg) => ({ status: 200, jsonBody: { ok, msg, ms: Date.now() - t0 } });
  try {
    if (what === "database") { await q("SELECT 1"); return done(true, "Connected"); }
    if (what === "microsoft") return done(!!(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET),
      process.env.MS_CLIENT_ID ? "Set up -- signing in with Microsoft is the real test" : "Not set up (MS_CLIENT_ID / MS_CLIENT_SECRET)");
    if (what === "email") { if (!mail.configured()) return done(false, "Not set up (NOTIFY_*) -- optional"); return done(true, "Settings present -- a sign-in link is the real test"); }
    return { status: 400, jsonBody: { error: "unknown test" } };
  } catch (e) { return done(false, e.message); }
} });

app.http("audit_list", { methods: ["GET"], authLevel: "anonymous", route: "audit", handler: async (req) => {
  const g = await guard(req, "admin"); if (g.res) return g.res;
  const r = await q("SELECT at, email, action, detail FROM audit ORDER BY at DESC LIMIT 300");
  return { status: 200, jsonBody: { audit: r.rows } };
} });
