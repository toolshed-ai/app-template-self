/* The app's own sign-in. Two ways in, both checked against the invite list (people):
   Microsoft (any company's work account; the first account a person signs in
   with is remembered, and later sign-ins must be that same account):
     GET  /api/auth/microsoft           -> Microsoft's sign-in page
     GET  /api/auth/microsoft/callback  -> session cookie -> the app
   One-time email link (fallback when Microsoft isn't set up, or a company blocks it):
     POST /api/auth/link { email }  -> a link by email, if that email is invited
     GET  /api/auth/go?t=...        -> a "Continue" page (mail scanners that open
                                       links can't use it up -- only the POST signs in)
     POST /api/auth/go?t=...        -> session cookie -> the app
     GET  /api/auth/logout          -> signed out
     GET  /api/why                  -> who is signed in, and their role */
const { app } = require("@azure/functions");
const { q } = require("../db");
const session = require("../session");
const { siteUrl, toolName } = require("../site");
const { token, hash } = require("../secret");
const mail = require("../../integrations/mail");
const audit = require("../audit");

const okEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 200;
const SAME = { ok: true, msg: "If that email is on the list, a sign-in link is on its way (it works once, for 15 minutes -- check spam too)." };
const go = (to, cookies = []) => ({ status: 302, headers: { Location: to, "Cache-Control": "no-store" }, cookies });
const crypto = require("node:crypto");
// Microsoft sign-in: this tool's own app registration (multi-tenant), made by the
// marketplace's New Tool builder or scripts/setup-microsoft.ps1. Off until
// MS_CLIENT_ID and MS_CLIENT_SECRET are set.
const MS = { id: () => process.env.MS_CLIENT_ID || "", secret: () => process.env.MS_CLIENT_SECRET || "",
             on: () => !!(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET),
             base: "https://login.microsoftonline.com/organizations/oauth2/v2.0" };
const providers = () => ({ microsoft: MS.on(), email: mail.configured() });
const stCookie = (v, age) => ({ name: "app_st", value: v, path: "/", httpOnly: true, secure: true, sameSite: "Lax", maxAge: age });
const fail = (req, msg) => go(`${siteUrl(req)}/signin.html?error=${encodeURIComponent(msg)}`);

app.http("auth_link", { methods: ["POST"], authLevel: "anonymous", route: "auth/link", handler: async (req, ctx) => {
  if (!mail.configured()) return { status: 503, jsonBody: { error: "email sign-in isn't set up on this site yet" } };
  const b = await req.json().catch(() => ({})), email = String(b.email || "").trim().toLowerCase();
  if (!okEmail(email)) return { status: 400, jsonBody: { error: "that email doesn't look right" } };
  try {
    const recent = (await q("SELECT count(*)::int AS n FROM login_links WHERE email = $1 AND created_at > now() - interval '15 minutes'", [email])).rows[0].n;
    if (recent >= 3 || !(await session.allowed(email))) return { status: 200, jsonBody: SAME };
    const t = token();
    await q("INSERT INTO login_links (token_hash, email, expires_at) VALUES ($1, $2, now() + interval '15 minutes')", [hash(t), email]);
    await q("DELETE FROM login_links WHERE expires_at < now() - interval '1 day'");
    const r = await mail.send([email], `Your ${toolName()} sign-in link`,
      `Open this link to sign in to ${toolName()} (it works once, for 15 minutes):\n\n${siteUrl(req)}/api/auth/go?t=${t}\n\nDidn't ask for this? You can ignore this email.`);
    if (!r.sent) { ctx.log(`sign-in link not sent: ${r.reason || ""}`); return { status: 503, jsonBody: { error: "the email could not be sent -- try again in a minute" } }; }
    return { status: 200, jsonBody: SAME };
  } catch (e) { ctx.log(`auth_link: ${e.message}`); return { status: 503, jsonBody: { error: "sign-in is unavailable right now -- try again in a minute" } }; }
} });

app.http("auth_go", { methods: ["GET", "POST"], authLevel: "anonymous", route: "auth/go", handler: async (req, ctx) => {
  const t = new URL(req.url).searchParams.get("t") || "";
  if (req.method === "GET") {
    const safe = t.replace(/[^A-Za-z0-9_-]/g, ""), nm = toolName().replace(/[&<>"']/g, "");
    return { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
      body: `<!DOCTYPE html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Sign in · ${nm}</title>
<body style="font-family:Archivo,system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;background:#F4F2ED;color:#16150F">
<form method="post" action="/api/auth/go?t=${safe}" style="text-align:center;background:#fff;border:1px solid #DED9CF;padding:36px 44px">
<div style="font:600 11px 'IBM Plex Mono',monospace;letter-spacing:.14em;text-transform:uppercase;color:#B4531D">${nm}</div>
<h2 style="margin:10px 0 20px;font-weight:600">Continue to sign in</h2>
<button style="font:600 15px system-ui;padding:11px 26px;border:0;background:#16150F;color:#fff;cursor:pointer">Sign in</button></form></body>` };
  }
  try {
    const row = (await q("UPDATE login_links SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING email", [hash(t)])).rows[0];
    if (!row) return fail(req, "that sign-in link has expired or was already used -- ask for a new one");
    if (!(await session.allowed(row.email))) return fail(req, "this email isn't on the access list -- ask your admin");
    if (session.isOperator(row.email))
      await q("INSERT INTO people (email, role, invited_by) VALUES ($1, 'admin', 'operator') ON CONFLICT (email) DO NOTHING", [row.email]);
    session.forget();
    await audit.log(row.email, "sign-in", { how: "email link" });
    return go(`${siteUrl(req)}/`, [session.makeCookie(row.email)]);
  } catch (e) { ctx.log(`auth_go: ${e.message}`); return fail(req, "sign-in could not finish -- try again in a minute"); }
} });

app.http("auth_ms_start", { methods: ["GET"], authLevel: "anonymous", route: "auth/microsoft", handler: async (req) => {
  if (!MS.on()) return fail(req, "Microsoft sign-in isn't set up on this site yet -- use the email link");
  const state = crypto.randomBytes(18).toString("base64url");
  const url = `${MS.base}/authorize?` + new URLSearchParams({ client_id: MS.id(), response_type: "code", response_mode: "query",
    redirect_uri: `${siteUrl(req)}/api/auth/microsoft/callback`, scope: "openid email profile", state, prompt: "select_account" });
  return go(url, [stCookie(state, 600)]);
} });

app.http("auth_ms_callback", { methods: ["GET"], authLevel: "anonymous", route: "auth/microsoft/callback", handler: async (req, ctx) => {
  const u = new URL(req.url);
  if (u.searchParams.get("error")) return fail(req, (u.searchParams.get("error_description") || u.searchParams.get("error")).split("\r\n")[0]);
  const want = ((req.headers.get("cookie") || "").match(/(?:^|;\s*)app_st=([^;]+)/) || [])[1];
  if (!want || want !== u.searchParams.get("state")) return fail(req, "that sign-in took too long -- try again");
  try {
    const r = await fetch(`${MS.base}/token`, { method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: MS.id(), client_secret: MS.secret(), grant_type: "authorization_code",
        code: u.searchParams.get("code") || "", redirect_uri: `${siteUrl(req)}/api/auth/microsoft/callback`, scope: "openid email profile" }) });
    const j = await r.json().catch(() => ({}));
    // The id_token came straight from Microsoft over TLS in exchange for our secret, so it isn't re-verified.
    let c = null; try { c = JSON.parse(Buffer.from(String(j.id_token).split(".")[1], "base64url").toString("utf8")); } catch (_) {}
    if (!r.ok || !c) return fail(req, j.error_description ? String(j.error_description).split("\r\n")[0] : "the Microsoft sign-in didn't finish -- try again");
    // A work account's sign-in name is on a domain its company proved it owns, so that's the email we trust.
    const email = String(c.preferred_username || "").trim().toLowerCase(), oid = String(c.oid || "");
    if (!/@/.test(email) || !oid) return fail(req, "that Microsoft account has no email address we can match -- use the email link");
    if (!(await session.allowed(email))) return fail(req, `${email} isn't on the access list -- ask your admin to add you`);
    if (session.isOperator(email))
      await q("INSERT INTO people (email, role, invited_by) VALUES ($1, 'admin', 'operator') ON CONFLICT (email) DO NOTHING", [email]);
    const bound = (await q("UPDATE people SET ms_oid = COALESCE(ms_oid, $2) WHERE email = $1 RETURNING ms_oid", [email, oid])).rows[0];
    if (bound && bound.ms_oid !== oid) return fail(req, "this email signed in before with a different Microsoft account -- ask your admin to reset it");
    session.forget();
    await audit.log(email, "sign-in", { how: "microsoft" });
    return go(`${siteUrl(req)}/`, [session.makeCookie(email), stCookie("", 0)]);
  } catch (e) { ctx.log(`ms sign-in: ${e.message}`); return fail(req, "sign-in could not finish -- try again in a minute"); }
} });

app.http("auth_logout", { methods: ["GET"], authLevel: "anonymous", route: "auth/logout", handler: async (req) =>
  go(`${siteUrl(req)}/signin.html?bye=1`, [session.clearCookie()]) });

app.http("why", { methods: ["GET"], authLevel: "anonymous", route: "why", handler: async (req) => {
  let w = null;
  try { w = await session.who(req); } catch (e) { return { status: 503, jsonBody: { error: "the app can't reach its database right now" } }; }
  if (!w) return { status: 401, headers: { "cache-control": "no-store" }, jsonBody: { error: "not signed in", providers: providers() } };
  return { status: 200, headers: { "cache-control": "no-store" },
           jsonBody: { granted: true, who: w.email, name: w.name, role: w.role, operator: w.operator } };
} });
