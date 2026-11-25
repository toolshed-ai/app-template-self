// core.js -- shared helpers. The page only ever calls this tool's own /api.
APP.views = APP.views || {};   // each screen (home.js, settings.js, ...) registers { show(el) } here
APP.call = async function (path, body) {
  const r = await fetch(APP.api + path, body === undefined ? { cache: "no-store" } : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (r.status === 401) { location.replace("/signin.html"); throw new Error("signed out"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || ("That did not work (" + r.status + ")")); e.status = r.status; e.body = j; throw e; }
  return j;
};
APP.esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
APP.can = need => ({ viewer: 1, editor: 2, admin: 3 }[(APP.me || {}).role] || 0) >= ({ viewer: 1, editor: 2, admin: 3 }[need] || 1);
APP.fmtN = n => n == null || isNaN(n) ? "—" : Math.round(n).toLocaleString("en-US");
APP.when = t => t ? new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
APP.toast = function (msg, bad) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.textContent = msg; t.className = "toast on" + (bad ? " bad" : "");
  clearTimeout(APP._tt); APP._tt = setTimeout(() => { t.className = "toast"; }, bad ? 6000 : 3000);
};
APP.loadScript = src => new Promise((ok, no) => {
  const s = document.createElement("script"); s.src = src; s.async = false; s.onload = ok; s.onerror = () => no(new Error("couldn't load " + src));
  document.body.appendChild(s);
});
