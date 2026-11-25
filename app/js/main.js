// main.js -- the app shell: sidebar from the module registry (modules.js),
// switching areas, theme toggle. Keep this file last in index.html.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = APP.esc;
  APP.views = APP.views || {};          // each screen registers here: { show(el, module) }
  APP.setTools = html => { $('pageTools').innerHTML = html || ''; };
  APP.go = id => { location.hash = id; };

  const visible = m => APP.can(m.need || 'viewer');
  const views = () => [...new Set(APP.modules.filter(m => m.view).map(m => m.view))];

  function buildNav() {
    $('navGroups').innerHTML = APP.groups.map(g => {
      const mods = APP.modules.filter(m => m.group === g.id && visible(m));
      if (!mods.length) return '';
      return '<div class="grp">' + esc(g.label) + '</div><div class="nav">' + mods.map(m =>
        '<button type="button" data-area="' + m.id + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="1.8" aria-hidden="true">' + m.icon + '</svg>' + esc(m.label) +
        (m.live ? '' : '<span class="soon">' + esc(m.badge || 'Soon') + '</span>') + '</button>').join('') + '</div>';
    }).join('');
    $('navGroups').addEventListener('click', e => {
      const b = e.target.closest('button[data-area]'); if (b) APP.go(b.getAttribute('data-area'));
    });
  }

  function show(id) {
    const m = APP.modules.find(x => x.id === id && visible(x)) || APP.modules.find(visible);
    const g = APP.groups.find(x => x.id === m.group);
    $('pageTitle').textContent = m.label; $('pageSub').textContent = ''; APP.setTools('');
    $('sysLbl').textContent = m.label + ' · ' + (g ? g.label : '');
    $('footScope').textContent = m.label; $('footStats').textContent = '';
    document.querySelectorAll('#navGroups button').forEach(b => b.setAttribute('aria-current', String(b.getAttribute('data-area') === m.id)));
    views().forEach(v => { const el = $('view-' + v); if (el) el.classList.add('hidden'); });
    $('soonArea').classList.add('hidden');
    if (!m.live || !$('view-' + m.view)) {
      $('soonArea').classList.remove('hidden');
      $('soonTitle').textContent = m.label; $('soonText').textContent = m.text || '';
      return;
    }
    $('view-' + m.view).classList.remove('hidden');
    if (APP.views[m.view]) APP.views[m.view].show($('view-' + m.view), m);
    window.scrollTo(0, 0);
  }

  function theme() {
    const tb = $('themeBtn'), dark = () => {
      const c = document.documentElement.getAttribute('data-theme');
      return c ? c === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
    const sync = () => { tb.setAttribute('aria-pressed', String(dark())); $('themeLbl').textContent = dark() ? 'Dark' : 'Light'; };
    try { const t = localStorage.getItem('app-theme'); if (t) document.documentElement.setAttribute('data-theme', t); } catch (_) {}
    tb.addEventListener('click', () => {
      const t = dark() ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', t);
      try { localStorage.setItem('app-theme', t); } catch (_) {}
      sync(); document.dispatchEvent(new Event('themechange'));
    });
    sync();
  }

  // The header mark: the tool's initials (from its name in the page title).
  const words = (document.title || '').split(/\s+/).filter(w => /^[A-Za-z0-9]/.test(w));
  $('logoMark').textContent = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '·').slice(0, 2)).toUpperCase();

  theme();
  APP.ready.then(me => {
    if (!me) return;
    const w = (me.name || me.who || '').split('@')[0].split(/[.\s_-]+/).filter(Boolean);
    $('userInitials').textContent = (w.map(p => p[0]).join('').slice(0, 2) || '·').toUpperCase();
    buildNav();
    window.addEventListener('hashchange', () => show(location.hash.slice(1)));
    show(location.hash.slice(1) || APP.modules[0].id);
  });
})();
