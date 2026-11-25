// .github/build-tool.mjs -- builds this tool for its site, the same way the
// marketplace's deploy-tool.ps1 does, so a push to main can deploy it
// (.github/workflows/deploy.yml). No packages; Node 22.
//
// Reads the repo variables deploy-tool.ps1 (or the marketplace's New Tool
// builder) set on GitHub:
//   TOOL_SLUG, TOOL_NAME, AAD_TENANT_ID, TOOL_URL, MARKETPLACE_URL
//   TOOL_PLAN (free | standard; empty = standard), AAD_CLIENT_ID (Free only)
// FREE plan: Static Web Apps' Free plan has no custom sign-in, so the page
// signs people in itself (app/js/signin.js) and the API checks every data
// request (api/src/guard.js + marketplace.js person()). The config then has
// no auth block, and the page shell is public -- never put private text in it.
// Writes dist/app (the page, its staticwebapp.config.json, version.json,
// toolshed.json) and dist/api (the functions, without node_modules).
// Refuses to build a tool that would not be gated by its marketplace.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const env = k => (process.env[k] || "").trim();
const need = ["TOOL_SLUG", "TOOL_NAME", "AAD_TENANT_ID", "TOOL_URL"];
for (const k of need) if (!env(k)) { console.error(`missing repo variable ${k} -- run deploy-tool.ps1 once for this tool`); process.exit(1); }

const out = "dist", appOut = path.join(out, "app"), apiOut = path.join(out, "api");
fs.rmSync(out, { recursive: true, force: true });
const skip = new Set(["node_modules", "test", "local.settings.json"]);
const copy = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    e.isDirectory() ? copy(a, b) : fs.copyFileSync(a, b);
  }
};
copy("app", appOut);
copy("api", apiOut);

// The page: the tool's name and marketplace address filled in.
const htmlName = env("TOOL_NAME").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
for (const f of walk(appOut).filter(f => f.endsWith(".html"))) {
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").replaceAll("__TOOL_NAME__", htmlName).replaceAll("__MARKETPLACE_URL__", env("MARKETPLACE_URL")));
}

// Sign-in. App mode (repo variable AUTH_MODE=app, or a staticwebapp.config.app.json
// in the repo): the app signs people in itself with its own invite list
// (api/src/session.js) and every API call checks it -- no marketplace gate, Free
// plan. Otherwise: the marketplace gate (Standard), or Free with marketplace sign-in.
const appAuth = env("AUTH_MODE") === "app" || fs.existsSync("staticwebapp.config.app.json");
// The schema rides along with the API, which applies it by itself (api/src/db.js).
if (fs.existsSync("db/schema.sql")) fs.copyFileSync("db/schema.sql", path.join(apiOut, "schema.sql"));
const free = env("TOOL_PLAN") === "free";
const cfg = fs.readFileSync("staticwebapp.config.template.json", "utf8").replaceAll("__AAD_TENANT_ID__", env("AAD_TENANT_ID").toLowerCase());
const c = JSON.parse(cfg);
if (/__[A-Z_]+__/.test(cfg)) throw new Error("staticwebapp.config still has a placeholder");
if (appAuth) {
  if (!fs.existsSync(path.join(apiOut, "src", "session.js"))) throw new Error("app sign-in mode but the app has no sign-in of its own (api/src/session.js). Refusing to deploy.");
  const a = fs.readFileSync("staticwebapp.config.app.json", "utf8");
  JSON.parse(a);
  fs.writeFileSync(path.join(appOut, "staticwebapp.config.json"), a);
  fs.writeFileSync(path.join(appOut, "js", "plan.js"), `window.TOOL_AUTH = { plan: "app" };\n`);
  // The tool's name for the API's emails and pages (api/src/site.js toolName()).
  fs.writeFileSync(path.join(apiOut, "src", "toolinfo.json"), JSON.stringify({ name: env("TOOL_NAME"), slug: env("TOOL_SLUG") }));
} else if (!free) {
  if (!c.auth || !c.auth.rolesSource) throw new Error("no rolesSource: nothing would enforce the marketplace's grants. Refusing to deploy.");
  fs.writeFileSync(path.join(appOut, "staticwebapp.config.json"), cfg);
  fs.writeFileSync(path.join(appOut, "js", "plan.js"), `window.TOOL_AUTH = { plan: "standard" };\n`);
} else {
  if (!env("AAD_CLIENT_ID")) throw new Error("Free plan needs the repo variable AAD_CLIENT_ID (the marketplace's app id)");
  if (!fs.existsSync(path.join(apiOut, "src", "guard.js"))) throw new Error("Free plan: api/src/guard.js is what checks people -- refusing to deploy without it");
  delete c.auth;
  delete c.responseOverrides;
  c.routes = [{ route: "/.auth/*", statusCode: 404 }, { route: "/api/roles", statusCode: 404 },
              { route: "/version.json", headers: { "cache-control": "no-store" } },
              { route: "/toolshed.json", headers: { "cache-control": "no-store" } }];
  fs.writeFileSync(path.join(appOut, "staticwebapp.config.json"), JSON.stringify(c, null, 2));
  fs.writeFileSync(path.join(appOut, "js", "plan.js"),
    `window.TOOL_AUTH = ${JSON.stringify({ plan: "free", tenant: env("AAD_TENANT_ID").toLowerCase(), client: env("AAD_CLIENT_ID") })};\n`);
}

// Version: <commit date>.<short commit>, like deploy-tool.
const sha = env("GITHUB_SHA").slice(0, 7) || "local";
const rev = `${env("COMMIT_DATE") || new Date().toISOString().slice(0, 10)}.${sha}`;
const built = new Date().toISOString();
fs.writeFileSync(path.join(appOut, "version.json"), JSON.stringify({ rev, tool: env("TOOL_SLUG"), built_at: built }, null, 2));

// toolshed.json: the tool's own fields plus the live facts. Without a
// tool_id, the same id deploy-tool derives from the short name.
let src = {};
try { src = JSON.parse(fs.readFileSync("toolshed.json", "utf8")); } catch (_) {}
const derivedId = () => {
  const b = crypto.createHash("md5").update(`toolshed-tool:${env("TOOL_SLUG")}`, "utf8").digest();
  const h = i => b[i].toString(16).padStart(2, "0");   // .NET Guid(byte[]) byte order
  return [3, 2, 1, 0].map(h).join("") + "-" + [5, 4].map(h).join("") + "-" + [7, 6].map(h).join("") + "-" +
         [8, 9].map(h).join("") + "-" + [10, 11, 12, 13, 14, 15].map(h).join("");
};
const pick = (k, d) => (src[k] !== undefined && src[k] !== null && src[k] !== "") ? src[k] : d;
const m = {
  schema: "toolshed.tool/1",
  tool_id: /^[0-9a-f-]{36}$/i.test(String(src.tool_id || "")) ? String(src.tool_id).toLowerCase() : derivedId(),
  slug: env("TOOL_SLUG"), name: env("TOOL_NAME"),
  description: pick("description", ""), access: pick("access", "internal-grant"), visibility: pick("visibility", "public"),
  uses: pick("uses", { ai: false, embeddings: false, database: false }),
  publisher: pick("publisher", { name: "", contact: "" }), repo: pick("repo", ""),
  url: env("TOOL_URL"), hosted_by: env("HOSTED_BY"), hosting: "swa", version: rev, built_at: built
};
// A hosted copy is for use inside the client's company: never suggest
// External-Grant or Public (sharing outside is a separate plan).
if (env("HOSTED_BY") && ["external-grant", "external"].includes(m.access)) m.access = "internal-grant";
fs.writeFileSync(path.join(appOut, "toolshed.json"), JSON.stringify(m, null, 2));
console.log(`built ${m.name} ${rev} for ${m.url}`);
