// access.js -- who is signed in. The app signs people in itself (Microsoft,
// or a one-time email link: api/src/functions/auth.js). Every page load asks /api/why:
// not signed in -> the sign-in page. Until it answers the shell stays hidden
// (body.checking). The real gate for DATA is the API (api/src/guard.js).
APP.ready = new Promise(function (done) {
  fetch("/api/why", { cache: "no-store" }).then(function (r) {
    if (r.status === 401) { location.replace("/signin.html"); return null; }
    return r.ok ? r.json() : Promise.reject(new Error("The app can't reach its server (" + r.status + ")"));
  }).then(function (j) {
    if (!j) return;
    APP.me = j;
    document.documentElement.setAttribute("data-role", j.role);
    var w = document.getElementById("who");
    if (w) w.innerHTML = (j.name || j.email || j.who).replace(/[&<>]/g, "") + '<br><span class="role">' +
      (j.operator ? "Operator" : j.role.charAt(0).toUpperCase() + j.role.slice(1)) + "</span>";
    document.body.classList.remove("checking");
    done(j);
  }).catch(function (e) {
    document.body.classList.remove("checking");
    document.body.insertAdjacentHTML("beforeend", '<div class="boot-error">' + String(e.message).replace(/</g, "&lt;") + ' -- refresh to try again.</div>');
  });
  fetch("/version.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (v) {
    var el = document.getElementById("ver"); if (el && v && v.rev) el.textContent = "Rev " + v.rev;
  }).catch(function () {});
});
