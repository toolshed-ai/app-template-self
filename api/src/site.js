/* site.js -- this site's public address. Sign-in links must use it. Inside
   Static Web Apps the API sees its own backend host, so the address comes from
   APP_URL when set, else the address the browser used (x-ms-original-url). */
function siteUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const orig = req.headers.get("x-ms-original-url");
  if (orig) { try { return new URL(orig).origin; } catch (_) {} }
  const host = req.headers.get("x-forwarded-host") || new URL(req.url).host;
  return `https://${host}`;
}
/* The tool's name, for emails and pages the API writes. Built in at deploy
   (build-tool.mjs writes src/toolinfo.json); TOOL_NAME on the site overrides. */
let info = {};
try { info = require("./toolinfo.json"); } catch (_) { info = {}; }
const toolName = () => process.env.TOOL_NAME || info.name || "this app";
module.exports = { siteUrl, toolName };
