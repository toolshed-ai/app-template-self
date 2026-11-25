// settings.js -- Settings (admins): who can sign in, connection tests, and the
// change log. Secrets (keys, passwords) are never typed here -- they live in the
// site's settings in Azure. Add a tab: an entry in TABS and a function below.
(function () {
  'use strict';
  const esc = APP.esc;
  let root = null, tab = 'people';
  const TABS = [['people', 'People'], ['connections', 'Connections'], ['log', 'Change log']];

  APP.views.settings = {
    show(el) {
      root = el;
      APP.setTools('<div class="seg mini" id="setTabs">' + TABS.map(t => '<button data-t="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>');
      document.querySelectorAll('#setTabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; draw(); });
      draw();
    }
  };

  function draw() {
    document.querySelectorAll('#setTabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === tab)));
    root.innerHTML = '<div class="card set-card" id="setBody"><p class="hint">Loading…</p></div>';
    ({ people, connections, log })[tab]().catch(e => { root.querySelector('#setBody').innerHTML = '<p class="hint">' + esc(e.message) + '</p>'; });
  }
  const body = () => root.querySelector('#setBody');

  async function people() {
    const j = await APP.call('/people');
    body().innerHTML = '<div class="cardhead"><div><h3>People</h3><p class="hint">Who can sign in. Admins manage people and settings; editors change the tool\u2019s data; viewers look.' +
      (j.mail ? '' : ' Invites aren\u2019t emailed (no NOTIFY_* settings) \u2014 tell people the address; they sign in with Microsoft.') + '</p></div></div>' +
      '<div class="row invite"><input type="text" id="pEmail" placeholder="work email"><input type="text" id="pName" placeholder="name">' +
      '<select id="pRole"><option value="viewer">Viewer</option><option value="editor">Editor</option><option value="admin">Admin</option></select>' +
      '<button class="btn primary" id="pAdd">Invite</button></div>' +
      '<div class="tablewrap scroll"><table><thead><tr><th class="nosort">Email</th><th class="nosort">Name</th><th class="nosort">Role</th>' +
      '<th class="nosort">Last signed in</th><th class="nosort">Invited by</th><th class="nosort"></th></tr></thead><tbody>' +
      j.people.map(p => '<tr class="' + (p.active ? '' : 'muted') + '"><td>' + esc(p.email) + (p.operator ? ' <span class="tag n" title="In OPERATOR_EMAILS: always an admin">Operator</span>' : '') + '</td><td>' + esc(p.name) + '</td>' +
        '<td><select data-role="' + esc(p.email) + '"' + (p.email === APP.me.who ? ' disabled' : '') + '>' + ['viewer', 'editor', 'admin'].map(r =>
          '<option' + (r === p.role ? ' selected' : '') + '>' + r + '</option>').join('') + '</select></td>' +
        '<td>' + APP.when(p.last_seen) + (p.microsoft ? ' <span class="tag n" title="Signed in with Microsoft; later sign-ins must use the same account">MS</span>' : '') + '</td><td>' + esc((p.invited_by || '').split('@')[0]) + '</td>' +
        '<td>' + (p.email === APP.me.who ? '' : '<button class="btn mini" data-act="' + esc(p.email) + '" data-on="' + (!p.active) + '">' + (p.active ? 'Remove access' : 'Restore access') + '</button>') +
          (p.microsoft && p.email !== APP.me.who ? ' <button class="btn mini" data-ms="' + esc(p.email) + '" title="Let them sign in with a different Microsoft account next time">Reset Microsoft</button>' : '') + '</td></tr>').join('') +
      '</tbody></table></div>';
    body().querySelector('#pAdd').onclick = async () => {
      try {
        const r = await APP.call('/people', { email: body().querySelector('#pEmail').value, name: body().querySelector('#pName').value, role: body().querySelector('#pRole').value });
        APP.toast(r.sent ? 'Invited — they’ve been emailed how to sign in' : 'Added to the list'); people();
      } catch (e) { APP.toast(e.message, true); }
    };
    body().querySelectorAll('[data-role]').forEach(s => s.onchange = () => APP.call('/people/update', { email: s.dataset.role, role: s.value }).then(() => APP.toast('Role changed')).catch(e => APP.toast(e.message, true)));
    body().querySelectorAll('[data-ms]').forEach(b => b.onclick = () => APP.call('/people/update', { email: b.dataset.ms, resetMicrosoft: true }).then(() => { APP.toast('Reset'); people(); }).catch(e => APP.toast(e.message, true)));
    body().querySelectorAll('[data-act]').forEach(b => b.onclick = () => APP.call('/people/update', { email: b.dataset.act, active: b.dataset.on === 'true' }).then(people).catch(e => APP.toast(e.message, true)));
  }

  async function connections() {
    const j = await APP.call('/settings'), c = j.connections;
    const rows = [['database', 'Database', 'This tool\u2019s own Postgres database (people, settings, its data)', true],
                  ['microsoft', 'Sign in with Microsoft', 'This tool\u2019s own Microsoft app (MS_CLIENT_ID)', c.microsoft],
                  ['email', 'Sign-in email (optional)', 'One-time sign-in links and invite emails (NOTIFY_*)', c.email]];
    body().innerHTML = '<div class="cardhead"><div><h3>Connections</h3><p class="hint">Keys and passwords live in the site’s settings in Azure, never on this page.</p></div></div>' +
      rows.map(r => '<div class="conn"><div><b>' + r[1] + '</b><span>' + r[2] + '</span></div><span class="tag ' + (r[3] ? 'up' : 'n') + '">' + (r[3] ? 'Set up' : 'Not set up') + '</span>' +
        '<button class="btn mini" data-t="' + r[0] + '">Test</button><span class="res" id="res-' + r[0] + '"></span></div>').join('');
    body().querySelectorAll('[data-t]').forEach(b => b.onclick = async () => {
      const out = body().querySelector('#res-' + b.dataset.t); out.textContent = 'Testing…';
      try { const r = await APP.call('/settings/test', { what: b.dataset.t }); out.textContent = (r.ok ? '✓ ' : '✗ ') + r.msg + ' (' + r.ms + ' ms)'; out.className = 'res ' + (r.ok ? 'ok' : 'bad'); }
      catch (e) { out.textContent = '✗ ' + e.message; out.className = 'res bad'; }
    });
  }

  async function log() {
    const j = await APP.call('/audit');
    // Plain words for each action the API logs (api/src/audit.js); add the tool's own here.
    const what = a => ({ 'sign-in': 'Signed in', invite: 'Invited', 'person-update': 'Changed access', setting: 'Changed a setting' }[a] || a);
    const detail = d => esc(d.email || d.name || d.key || d.how || '');
    body().innerHTML = '<div class="cardhead"><div><h3>Change log</h3><p class="hint">The last 300 changes</p></div></div>' +
      '<div class="tablewrap scroll"><table><thead><tr><th class="nosort">When</th><th class="nosort">Who</th><th class="nosort">What</th><th class="nosort">Detail</th></tr></thead><tbody>' +
      j.audit.map(a => '<tr><td>' + APP.when(a.at) + '</td><td>' + esc(a.email.split('@')[0]) + '</td><td>' + what(a.action) + '</td><td class="name">' + detail(a.detail || {}) + '</td></tr>').join('') +
      '</tbody></table></div>';
  }
})();
