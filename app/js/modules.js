// modules.js -- the module registry. Every area of the app is one entry here;
// the sidebar and page titles read it. "Add a module" = an entry here, a
// <div id="view-<view>"> in index.html, and js/<view>.js that registers
// APP.views.<view> = { show(el) }. Nothing else changes.
//   group : sidebar heading        live : false shows the "coming soon" panel
//   view  : which panel shows it   need : lowest role that sees it (viewer | editor | admin)
'use strict';

APP.groups = [
  { id: 'main',   label: 'Main' },
  { id: 'manage', label: 'Manage' }
];

APP.modules = [
  { id: 'home', group: 'main', label: 'Home', live: true, view: 'home',
    icon: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>' },
  { id: 'next', group: 'main', label: 'Next area', live: false,
    icon: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/>',
    text: 'An example of an area that isn’t switched on yet. Set live: true and give it a view.' },

  { id: 'settings', group: 'manage', label: 'Settings', live: true, view: 'settings', need: 'admin',
    icon: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    text: 'Who can sign in, connection tests and the change log.' }
];
