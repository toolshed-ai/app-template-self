/* People = who may sign in (admins only).
     GET  /api/people
     POST /api/people        { email, name, role }   -> invite (emails them)
     POST /api/people/update { email, role?, active?, name? } */
const { app } = require("@azure/functions");
const { q } = require("../db");
const { guard } = require("../guard");
const session = require("../session");
const { siteUrl, toolName } = require("../site");
const mail = require("../../integrations/mail");
const audit = require("../audit");
const ROLES = ["admin", "editor", "viewer"];
const okEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 200;

app.http("people_list", { methods: ["GET"], authLevel: "anonymous", route: "people", handler: async (req) => {
  const g = await guard(req, "admin"); if (g.res) return g.res;
  const r = await q("SELECT email, name, role, active, invited_by, created_at, last_seen, (ms_oid IS NOT NULL) AS microsoft FROM people ORDER BY active DESC, role, email");
  const ops = (process.env.OPERATOR_EMAILS || "").toLowerCase().split(/[,;\s]+/).filter(Boolean);
  return { status: 200, jsonBody: { people: r.rows.map(p => Object.assign(p, { operator: ops.includes(p.email) })), mail: mail.configured() } };
} });

app.http("people_invite", { methods: ["POST"], authLevel: "anonymous", route: "people", handler: async (req, ctx) => {
  const g = await guard(req, "admin"); if (g.res) return g.res;
  const b = await req.json().catch(() => ({}));
  const email = String(b.email || "").trim().toLowerCase(), role = ROLES.includes(b.role) ? b.role : "viewer";
  if (!okEmail(email)) return { status: 400, jsonBody: { error: "that email doesn't look right" } };
  await q(`INSERT INTO people (email, name, role, invited_by) VALUES ($1, $2, $3, $4)
           ON CONFLICT (email) DO UPDATE SET name = COALESCE(NULLIF(EXCLUDED.name, ''), people.name), role = EXCLUDED.role, active = true`,
          [email, String(b.name || "").trim().slice(0, 120), role, g.who.email]);
  session.forget();
  await audit.log(g.who.email, "invite", { email, role });
  let sent = false;
  if (b.notify !== false && mail.configured()) {
    try {
      await mail.send([email], `You've been given access to ${toolName()}`,
        `${g.who.name || g.who.email} added you to ${toolName()} (${role}).\n\nSign in here with your Microsoft work account (or get a one-time email link -- no password):\n${siteUrl(req)}/signin.html`);
      sent = true;
    } catch (e) { ctx.log(`invite mail: ${e.message}`); }
  }
  return { status: 200, jsonBody: { ok: true, sent } };
} });

app.http("people_update", { methods: ["POST"], authLevel: "anonymous", route: "people/update", handler: async (req) => {
  const g = await guard(req, "admin"); if (g.res) return g.res;
  const b = await req.json().catch(() => ({})), email = String(b.email || "").toLowerCase();
  if (email === g.who.email && (b.active === false || (b.role && b.role !== "admin")))
    return { status: 400, jsonBody: { error: "you can't remove your own admin access -- ask another admin" } };
  const r = await q(`UPDATE people SET role = COALESCE($2, role), active = COALESCE($3, active), name = COALESCE($4, name),
                            ms_oid = CASE WHEN $5 THEN NULL ELSE ms_oid END
                     WHERE email = $1 RETURNING email`,
                    [email, ROLES.includes(b.role) ? b.role : null, typeof b.active === "boolean" ? b.active : null,
                     typeof b.name === "string" ? b.name.trim().slice(0, 120) : null, b.resetMicrosoft === true]);
  if (!r.rows[0]) return { status: 404, jsonBody: { error: "no such person" } };
  session.forget();
  await audit.log(g.who.email, "person-update", { email, role: b.role, active: b.active });
  return { status: 200, jsonBody: { ok: true } };
} });
