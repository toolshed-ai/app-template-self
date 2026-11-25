// home.js -- the example view: replace it with the tool's first real screen.
// Shows the pattern: ask this tool's own API (which checks the person again),
// then draw. Nothing private is ever written into the page files themselves.
(function () {
  'use strict';
  const esc = APP.esc;
  APP.views.home = {
    async show(el) {
      el.innerHTML = '<p class="hint">Loading…</p>';
      try {
        const j = await APP.call('/example');
        $sub('Signed in as ' + j.hello);
        const kpi = (l, v, s) => '<div class="card kpi"><div class="label">' + l + '</div><div class="value">' + v + '</div><div class="meta">' + s + '</div></div>';
        el.innerHTML = '<div class="home-kpis">' + kpi('Your role', esc(j.role), 'admins manage people on Settings') +
          kpi('People with access', APP.fmtN(j.people), 'on the invite list') + kpi('Changes this week', APP.fmtN(j.changes), 'from the change log') + '</div>' +
          '<div class="card home-next"><div class="cardhead"><div><h3>Build from here</h3><p class="hint">This screen is the template’s example.</p></div></div>' +
          '<ol><li>Describe the tool in <code>CLAUDE.md</code> and <code>docs/</code>.</li>' +
          '<li>Add its tables at the end of <code>db/schema.sql</code>.</li>' +
          '<li>Add API functions under <code>api/src/functions/</code> — each starts with <code>guard()</code>, like <code>example.js</code>.</li>' +
          '<li>Add screens: an entry in <code>js/modules.js</code>, a panel in <code>index.html</code>, a file in <code>js/</code>.</li></ol></div>';
      } catch (e) { el.innerHTML = '<p class="hint">' + esc(e.message) + '</p>'; }
    }
  };
  function $sub(t) { document.getElementById('pageSub').textContent = t; }
})();
