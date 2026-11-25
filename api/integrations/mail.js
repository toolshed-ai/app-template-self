/* mail.js -- sign-in links and invite notices, sent through Microsoft Graph
   from a no-reply mailbox (NOTIFY_FROM), using an app registration that
   Exchange only lets send as that mailbox (scripts/setup-microsoft.ps1 -From).
   Site settings: NOTIFY_FROM, NOTIFY_TENANT_ID, NOTIFY_CLIENT_ID,
   NOTIFY_CLIENT_SECRET. Optional: off until all four are set, and then
   people sign in with Microsoft only. */
const env = k => process.env["NOTIFY_" + k] || "";
const configured = () => !!(env("FROM") && env("TENANT_ID") && env("CLIENT_ID") && env("CLIENT_SECRET"));

let tok = null;
async function token() {
  if (tok && tok.exp > Date.now() + 60_000) return tok.v;
  const r = await fetch(`https://login.microsoftonline.com/${env("TENANT_ID")}/oauth2/v2.0/token`, { method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: env("CLIENT_ID"), client_secret: env("CLIENT_SECRET"),
                                scope: "https://graph.microsoft.com/.default" }) });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error(`mail sign-in: ${j.error || r.status}`);
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return tok.v;
}

async function send(to, subject, text) {
  if (!configured() || !to.length) return { sent: false, reason: configured() ? "no recipients" : "email not set up" };
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(env("FROM"))}/sendMail`, {
    method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ saveToSentItems: false, message: { subject,
      body: { contentType: "Text", content: text },
      toRecipients: to.map(a => ({ emailAddress: { address: a } })) } }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.message) || `mail said ${r.status}`); }
  return { sent: true };
}

module.exports = { configured, send };
