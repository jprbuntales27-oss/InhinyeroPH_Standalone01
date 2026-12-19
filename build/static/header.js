/* InhinyeroPH minimalist header: logo and search on the left, icon navigation on the right (Home, My Network, Tools,
   Learn, Jobs, Messaging, PRC, Notifications, Me, More). Notifications opens the floating list from connect.js. build/patches.py loads this script at the end of the site's
   <header class="site-header">, so it runs while the page is still loading and the old header never shows.
   Links use the site's own #routes, so the site's router opens every page as before. The old header stays in the
   page, hidden (header.css): its buttons still do the work for search, sign-in and the resources drawer. */
(function () {
  'use strict';
  const site = document.querySelector('header.site-header');
  const box = document.getElementById('iphHeader');
  if (!site || !box) return;

  const I = {
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/><circle cx="10" cy="7" r="4"/>',
    calc: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 10h1m3 0h1m3 0h.1M8 14h1m3 0h1m3 0h.1M8 18h1m3 0h1m3 0h.1"/>',
    learn: '<path d="m2 10 10-5 10 5-10 5-10-5zm4 2v5c4 3 8 3 12 0v-5m4-2v7"/>',
    jobs: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 13h18m-11 0v2h4v-2"/>',
    // Messaging: a hexagonal speech bubble, shaped like a hex nut, with two lines of text. Our own mark, unlike the
    // round bubbles other sites use.
    chat: '<path d="M20 11.5c0 4.1-3.6 7.5-8 7.5-1.2 0-2.3-.2-3.3-.6L4 20l1.3-3.6C4.5 15 4 13.3 4 11.5 4 7.4 7.6 4 12 4s8 3.4 8 7.5Z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/>',
    chart: '<path d="M3 3v18h18M7 16l4-5 4 2 5-7"/><path d="M16 6h4v4"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    app: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7v7M9 11l3 3 3-3M10.5 18.5h3"/>',   // Install the app (app.js)   // the "Menu" button: three lines
    grid: '<rect x="3" y="3" width="4" height="4" rx=".5"/><rect x="10" y="3" width="4" height="4" rx=".5"/><rect x="17" y="3" width="4" height="4" rx=".5"/><rect x="3" y="10" width="4" height="4" rx=".5"/><rect x="10" y="10" width="4" height="4" rx=".5"/><rect x="17" y="10" width="4" height="4" rx=".5"/><rect x="3" y="17" width="4" height="4" rx=".5"/><rect x="10" y="17" width="4" height="4" rx=".5"/><rect x="17" y="17" width="4" height="4" rx=".5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    wrench: '<path d="M14 6a5 5 0 0 0-6 6l-5 5a2 2 0 0 0 3 3l5-5a5 5 0 0 0 7-6l-4 3-3-3z"/>',
    book: '<path d="M12 6c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v15"/>',
    folder: '<path d="M3 5h7l2 3h9v12H3z"/>',
    file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
    spark: '<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/>',
    ruler: '<path d="m3 17 14-14 4 4L7 21zM7 13l2 2m1-5 2 2m1-5 2 2"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6m10-6v6M3 10h18"/>',
    forum: '<path d="M3 4h14v11H9l-6 4zM19 8h2v11h-3l-4 3v-4"/>',
    award: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 8 5-3 5 3-1.5-8"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-9h.1"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    save: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/>',
    in: '<path d="M15 4h4v16h-4M11 8l4 4-4 4M3 12h12"/>',
    plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8m-4-4h8"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1"/>',
  };
  const ico = (n, cls = 'hi') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[n] || I.file}</svg>`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // [label, #route or action:name, icon]. Every route is one the site already has.
  const MENUS = {
    tools: { title: 'Engineering tools', grid: true, items: [
      ['Engineering Tools', '#calculators', 'calc'], ['Tool Kit', '#engineeringkit', 'wrench'], ['Cost & Estimate', '#cost-estimate', 'file'],
      // Quantity Takeoff and Simulations searched the first Engineering Tools, retired for the upgraded tools.
      // Design Software (#skills-training) hidden 2026-12-19; Skills Training under Academy still opens that page.
      ['Plans', '#plans', 'award']] },
    learn: { title: 'Academy', items: [
      ['Learning Paths', '#learning-paths', 'learn'], ['Resources', '#learning-resources', 'folder'], ['Skills Training', '#skills-training', 'spark'], ['Tutorials', '#blog', 'book']] },
    jobs: { title: 'Career Hub', items: [
      ['Job Openings', '#jobs', 'jobs'], ['CV / Resume Builder', '#cv-builder', 'file'], ['Cover Letter Builder', '#cv-cover-letter-builder', 'file']] },
    prc: { title: 'PRC licensure', items: [['Board Exam', '#exams', 'cal'], ['Exam Trends', '#prc-statistics', 'chart']] },
    more: { title: 'More from InhinyeroPH', grid: true, items: [
      ['Forum', '#forums', 'forum'], ['Connect', 'action:chat', 'chat'], ['Learning Paths', '#learning-paths', 'learn'], ['Tutorials', '#blog', 'book'],
      ['Board Exam', '#exams', 'cal'], ['Exam Trends', '#prc-statistics', 'chart'], ['Contributors', '#contributors', 'users'], ['Arcana Badges', '#members-badges', 'award'],
      ['Share Your Knowledge', '#contribution', 'plus'], ['CV Builder', '#cv-builder', 'file'], ['Cover Letter Builder', '#cv-cover-letter-builder', 'file'], ['Downloads', '#downloads', 'folder'],
      ['Archives', '#archives', 'book'], ['Media', '#media', 'spark'], ['Browse all resources', 'action:browse', 'list'], ["What's New", '#whats-new', 'bell'],
      ['About Us', '#aboutUs', 'info'], ['Contact Us', '#contactUs', 'mail']] },
  };
  // Top-level buttons. extra: hidden on narrow screens, where More carries the same links.
  const NAV = [
    { id: 'home', label: 'Feed', icon: 'home', href: '#top' },
    { id: 'network', label: 'Community', icon: 'users', href: '#members' },
    { id: 'tools', label: 'Tools', icon: 'calc', menu: 'tools' },
    { id: 'learn', label: 'Academy', icon: 'learn', menu: 'learn', extra: true },
    { id: 'jobs', label: 'Career Hub', icon: 'jobs', menu: 'jobs' },
    { id: 'chat', label: 'Connect', icon: 'chat', action: 'chat', extra: true },
    { id: 'prc', label: 'Exam', icon: 'chart', menu: 'prc', extra: true },
    { id: 'notif', label: 'Alerts', icon: 'bell', action: 'notifications', extra: true },
    { id: 'me', label: 'Me', menu: 'me' },
    { id: 'more', label: 'Menu', icon: 'menu', menu: 'more' },
  ];
  // Which top-level button lights up for a route.
  const OWNER = { '#top': 'home', '': 'home', '#members': 'network', '#jobs': 'jobs', '#cv-builder': 'jobs', '#cv-cover-letter-builder': 'jobs', '#whats-new': 'more' };
  for (const [id, m] of Object.entries(MENUS)) for (const [, href] of m.items) if (href[0] === '#' && !(href in OWNER) && id !== 'more') OWNER[href] = id;
  const OWNER_PREFIX = [['#members', 'network']];
  const VIEW_OWNER = { 'view-sizecalc': 'tools', 'view-estimate': 'tools', 'view-skills': 'learn', 'view-blog': 'learn', 'view-exams': 'prc', 'view-jobs': 'jobs', 'view-news': 'more', 'view-media': 'more', 'view-about': 'more' };

  const link = ([label, href, icon]) => href.startsWith('action:')
    ? `<button type="button" data-hact="${href.slice(7)}">${ico(icon)}<span>${esc(label)}</span></button>`
    : `<a href="${href}">${ico(icon)}<span>${esc(label)}</span></a>`;
  const menuHtml = (id, m) => `<div class="iphh-menu${m.grid ? ' iphh-wide' : ''}" id="iphh-menu-${id}" role="menu" hidden><h2>${esc(m.title)}</h2><div class="${m.grid ? 'iphh-grid' : ''}">${m.items.map(link).join('')}</div></div>`;

  // Top-level menu icons: colour PNGs in /badges/nav-<name>.png (cut out by build/header_icons.py).
  const NAV_ICON = { home: 'home', network: 'network', tools: 'tools', learn: 'learn', jobs: 'jobs', chat: 'chat', prc: 'prc', notif: 'bell', 'notif-m': 'bell', me: 'me', more: 'menu' };   // "Menu": three lines (nav-menu.png)
  const navIcon = id => `<img class="hi-img" src="/badges/nav-${NAV_ICON[id]}.png" alt="" width="26" height="26" decoding="async">`;
  function itemHtml(d, cls = '') {
    const visual = d.id === 'me' ? '<span class="iphh-av iphh-av-nav" data-me-av>' + navIcon('me') + '</span>' : NAV_ICON[d.id] ? navIcon(d.id) : ico(d.icon);
    const label = `<span class="iphh-label">${esc(d.label)}${d.menu ? ico('chev') : ''}</span>`;
    const attrs = d.menu ? `aria-haspopup="menu" aria-expanded="false" aria-controls="iphh-menu-${d.id}"` : '';
    const inner = `${visual}${label}`;
    const button = d.href ? `<a class="iphh-btn" href="${d.href}" data-top="${d.id}" title="${esc(d.label)}">${inner}</a>`
      : `<button type="button" class="iphh-btn" data-top="${d.id}" ${d.action ? `data-hact="${d.action}"` : ''} ${attrs} title="${esc(d.label)}">${inner}</button>`;
    const menu = d.menu === 'me' ? `<div class="iphh-menu" id="iphh-menu-me" role="menu" hidden></div>` : d.menu ? menuHtml(d.id, MENUS[d.menu]) : '';
    return `<div class="iphh-item${d.extra ? ' iphh-extra' : ''}${d.id === 'me' ? ' iphh-me' : ''}${cls}">${button}${menu}</div>`;
  }

  // The site's own logo image, already in the (hidden) old header.
  const logo = site.querySelector('.site-nav-bar .brand img, a.brand img');
  box.innerHTML = `<div class="iphh-inner">
    <div class="iphh-left">
      <a class="iphh-brand" href="#top" aria-label="InhinyeroPH home" title="InhinyeroPH">${logo ? `<img src="${esc(logo.getAttribute('src'))}" alt="InhinyeroPH">` : '<b>InhinyeroPH</b>'}</a>
      <div class="iphh-search"><form class="iphh-field" role="search" id="iphhSearchForm">${ico('search')}
        <input id="iphhSearch" type="search" placeholder="Search engineers, forum, posts…" autocomplete="off" aria-label="Search InhinyeroPH" aria-controls="iphhSearchMenu" aria-expanded="false"></form>
        <div class="iphh-menu iphh-searchmenu" id="iphhSearchMenu" hidden></div></div>
      ${itemHtml({ id: 'notif-m', label: 'Alerts', icon: 'bell', action: 'notifications' }, ' iphh-mobile')}
    </div>
    <nav class="iphh-nav" aria-label="Main navigation">${NAV.map(d => itemHtml(d)).join('')}</nav>
  </div>`;
  const $ = s => box.querySelector(s);
  // The site's shared form styles give every input a border and rounded corners with layered !important rules,
  // which beat header.css. Inline !important wins, so the search text box stays borderless inside its pill.
  { const st = $('#iphhSearch').style;
    for (const [k, v] of [['border', '0'], ['border-radius', '0'], ['background', 'transparent'], ['box-shadow', 'none'], ['outline', 'none'], ['padding', '0'], ['height', '100%'], ['min-height', '0'], ['margin', '0']]) st.setProperty(k, v, 'important'); }

  // The site measures this header for --header-h (pages open below it). Keep it right as the header changes size.
  const syncHeight = () => document.documentElement.style.setProperty('--header-h', site.offsetHeight + 'px');
  syncHeight();
  if (window.ResizeObserver) new ResizeObserver(syncHeight).observe(site);

  // ---------------------------------------------------------------- account (Me)
  const A = window.IPH_ACCOUNT || null;
  function avatarHtml(u, p) {
    if (!u) return ico('user');
    if (p && p.photo && /^(data:image\/(jpeg|png|webp);base64,|\/api\/avatars\/)/.test(p.photo)) return `<img src="${esc(p.photo)}" alt="">`;
    if (p && p.first && p.last) return esc(([...p.first][0] + [...p.last][0]).toUpperCase());
    return esc(u.username.slice(0, 2));
  }
  const shownName = (u, p) => p && p.name && p.first ? (p.licensed ? 'Engr. ' : '') + p.name : '@' + u.username;
  function renderMe() {
    const u = A && A.user, p = (A && A.profile) || {};
    // The Me button shows the member's photo if they have one, otherwise the Me icon.
    const photo = u && p && p.photo && /^(data:image\/(jpeg|png|webp);base64,|\/api\/avatars\/)/.test(p.photo);
    box.querySelectorAll('[data-me-av]').forEach(el => { el.innerHTML = photo ? avatarHtml(u, p) : navIcon('me'); el.classList.toggle('iphh-av-nav', !photo); });
    const m = $('#iphh-menu-me');
    m.innerHTML = u
      ? `<div class="who"><span class="iphh-av">${avatarHtml(u, p)}</span><span><b>${esc(shownName(u, p))}</b><span>${esc([p.discipline, p.title].filter(Boolean).join(' · ') || 'InhinyeroPH member')}</span></span></div>
         <a href="#members-profile">${ico('user')}<span>My profile</span></a>
         <button type="button" data-iph-photo>${ico('camera')}<span>${p.photo ? 'Change profile photo' : 'Add profile photo'}</span></button>
         <a href="#plans">${ico('award')}<span>My plan${u.plan && u.plan.key !== 'free' ? ' · ' + esc(u.plan.name) : ''}</span></a>
         <a href="#email-notifications">${ico('bell')}<span>Email notifications</span></a>
         <button type="button" data-hact="saved">${ico('save')}<span>Saved posts</span></button>
         ${u.role === 'admin' || u.role === 'moderator' ? `<a href="#moderation">${ico('wrench')}<span>${u.role === 'admin' ? 'Admin and moderation' : 'Moderation'}</span></a>` : ''}
         ${window.IPH_APP && window.IPH_APP.canInstall() ? `<button type="button" data-hact="install">${ico('app')}<span>Install the app</span></button>` : ''}
         <div class="sep"></div><button type="button" data-hact="signout">${ico('out')}<span>Sign out</span></button>`
      : `<h2>Your account</h2><button type="button" data-hact="signin">${ico('in')}<span>Sign in</span></button>
         <a href="#members-register">${ico('plus')}<span>Register</span></a>`;
  }
  renderMe();
  if (A) { A.onChange(renderMe); if (A.ready) A.ready.then(renderMe, renderMe); }
  document.addEventListener('iph:app', renderMe); // app.js: whether "Install the app" can be offered changed

  // ---------------------------------------------------------------- menus
  function closeMenus(except) {
    box.querySelectorAll('[aria-expanded="true"]').forEach(b => {
      if (b === except) return;
      b.setAttribute('aria-expanded', 'false');
      const m = document.getElementById(b.getAttribute('aria-controls'));
      if (m) m.hidden = true;
    });
  }
  function toggleMenu(b) {
    const open = b.getAttribute('aria-expanded') === 'true';
    closeMenus(b);
    b.setAttribute('aria-expanded', String(!open));
    const m = document.getElementById(b.getAttribute('aria-controls'));
    m.hidden = open;
    if (!open) m.querySelector('a, button')?.focus({ preventScroll: true });
  }

  const ACTIONS = {
    chat: () => window.IPH_MESSENGER ? window.IPH_MESSENGER.open() : document.getElementById('iphChatLauncher')?.click(),
    browse: () => document.getElementById('browseTab')?.click(),
    signin: () => { const b = document.getElementById('loginButton'); if (b) b.click(); else location.hash = '#members-login'; },
    signout: () => A && A.logout().catch(e => alert(e.message)),
    install: () => window.IPH_APP && window.IPH_APP.install(),
    saved: () => {
      if (location.hash && location.hash !== '#top') document.querySelector('.iphh-brand').click();
      document.dispatchEvent(new CustomEvent('iph:feed-tab', { detail: 'saved' }));
    },
    search: q => allPosts(q),
    person: u => { const C = window.IPH_CONNECT || window.CONNECT; if (A && A.user && C && C.openProfile) C.openProfile(u); else location.href = '/' + encodeURIComponent(u); },
    thread: id => { const C = window.IPH_CONNECT || window.CONNECT; if (C && C.openThread) C.openThread(id); else location.href = '/?thread=' + encodeURIComponent(id); },
    post: id => { const F = window.IPH_FEED; if (F && F.openPost) F.openPost(id); else location.href = '/post-' + encodeURIComponent(id); },
    notifications: (q, el) => window.IPH_NOTIFY && window.IPH_NOTIFY.toggle(el),
  };

  // Page links go through the site's own router (data-site-link): it closes whatever is open first —
  // Tool Kit, Forum and the other framed pages, or an open calculator — before showing the new page.
  // This runs in the capture phase on window, ahead of the router's own listener on document.
  window.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || !box.contains(a) || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    a.setAttribute('data-site-link', '');
    closeMenus(); searchMenu.hidden = true; search.setAttribute('aria-expanded', 'false');
    const href = a.getAttribute('href');
    setTimeout(() => { markActive(); toolView(href); }, 0);
  }, true);

  box.addEventListener('click', e => {
    const b = e.target.closest('[aria-haspopup]');
    if (b && box.contains(b)) { e.preventDefault(); toggleMenu(b); return; }
    const act = e.target.closest('[data-hact]');
    if (act) { e.preventDefault(); closeMenus(); search.blur(); if (searchMenu.contains(act)) { searchMenu.hidden = true; search.setAttribute('aria-expanded', 'false'); search.value = ''; } ACTIONS[act.dataset.hact]?.(act.dataset.q, act); return; }
    if (e.target.closest('a[href]')) { closeMenus(); searchMenu.hidden = true; search.setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('click', e => { if (!e.composedPath().includes(box)) { closeMenus(); searchMenu.hidden = true; search.setAttribute('aria-expanded', 'false'); } });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const open = box.querySelector('[aria-expanded="true"]');
    if (open && open !== search) { closeMenus(); open.focus(); }
    else if (!searchMenu.hidden) { searchMenu.hidden = true; search.setAttribute('aria-expanded', 'false'); search.blur(); }
  });

  // ---------------------------------------------------------------- search
  // Typing shows matching pages; Enter (or the first row) runs the site's full search with the same words.
  const search = $('#iphhSearch'), searchMenu = $('#iphhSearchMenu');
  const PAGES = [...new Map([
    ['Feed', '#top', 'home'], ['Community', '#members', 'users'], ['Career Hub', '#jobs', 'jobs'], ["What's New", '#whats-new', 'bell'],
    ...Object.values(MENUS).flatMap(m => m.items), ['My profile', '#members-profile', 'user'], ['Register', '#members-register', 'plus'],
  ].map(i => [i[0], i])).values()];
  // Typing searches the whole site (worker /api/search): members, Forum discussions and feed posts, plus the site's
  // pages by name. Enter opens the first result; "See all matching posts" filters the feed by the same words.
  let searchSeq = 0, searchTimer = 0, lastRes = null;
  const pickName = n => esc(n).replace(/^Engr\.\s+/, 'Engr. ');
  function personRow(p) {
    const ini = String(p.name || p.username).replace(/^Engr\.\s+/, '').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
    const pic = p.photo ? `<img src="${esc(p.photo)}" alt="">` : esc(ini);
    return `<button type="button" class="iphh-sr" data-hact="person" data-q="${esc(p.username)}"><span class="iphh-sr-av">${pic}</span><span class="iphh-sr-t"><b>${pickName(p.name)}</b><small>${esc([p.title, p.discipline].filter(Boolean).join(' · ') || '@' + p.username)}</small></span></button>`;
  }
  const threadRow = t => `<button type="button" class="iphh-sr" data-hact="thread" data-q="${esc(t.id)}">${ico('forum')}<span class="iphh-sr-t"><b>${esc(t.title)}</b><small>Forum · ${esc(t.sub || t.forum || '')}${t.replies ? ' · ' + t.replies + (t.replies === 1 ? ' reply' : ' replies') : ''}</small></span></button>`;
  const postRow = p => `<button type="button" class="iphh-sr" data-hact="post" data-q="${esc(p.id)}">${ico('file')}<span class="iphh-sr-t"><b>${esc(p.title)}</b><small>${esc([p.kind === 'question' ? 'Question' : p.kind === 'article' ? 'Article' : 'Post', p.author, p.discipline].filter(Boolean).join(' · '))}</small></span></button>`;
  function drawSearch(q, res, loading) {
    const ql = q.toLowerCase();
    const pages = q ? PAGES.filter(i => i[0].toLowerCase().includes(ql)).slice(0, 4) : PAGES.slice(0, 6);
    if (!q) { searchMenu.innerHTML = ''; return; }
    let html = '';
    if (res && res.people.length) html += `<h2>Members</h2>` + res.people.map(personRow).join('');
    if (res && res.threads.length) html += `<h2>Forum</h2>` + res.threads.map(threadRow).join('');
    if (res && res.posts.length) html += `<h2>Posts</h2>` + res.posts.map(postRow).join('');
    if (pages.length) html += `<h2>Pages</h2>` + pages.map(link).join('');
    if (!html) html = `<p>${loading ? 'Searching…' : q.length < 2 ? 'Type at least 2 letters.' : `No results for <span class="q">“${esc(q)}”</span>.`}</p>`;
    else if (loading) html = `<p>Searching…</p>` + html;
    if (q.length >= 2) html += `<div class="sep"></div><button type="button" data-hact="search" data-q="${esc(q)}">${ico('search')}<span>See all posts matching <span class="q">“${esc(q)}”</span></span></button>`;
    searchMenu.innerHTML = html;
  }
  // The menu opens only once something is typed (no "quick access" list on an empty box).
  let pending = null;
  async function fetchSearch(q, seq) {
    let res;
    try {
      const r = await fetch('/api/search?q=' + encodeURIComponent(q), { credentials: 'same-origin' });
      const j = await r.json();
      res = r.ok ? { q, people: j.people || [], threads: j.threads || [], posts: j.posts || [] } : { q, people: [], threads: [], posts: [] };
    } catch (_) { res = { q, people: [], threads: [], posts: [] }; }
    if (seq === searchSeq) { lastRes = res; if (search.value.trim() === q) { searchMenu.hidden = false; search.setAttribute('aria-expanded', 'true'); drawSearch(q, res, false); } }
    return res;
  }
  function updateSearch() {
    closeMenus(search);
    const q = search.value.trim();
    clearTimeout(searchTimer); pending = null;
    if (!q) { lastRes = null; searchMenu.hidden = true; search.setAttribute('aria-expanded', 'false'); drawSearch('', null, false); return; }
    searchMenu.hidden = false; search.setAttribute('aria-expanded', 'true');
    if (q.length < 2) { lastRes = null; drawSearch(q, null, false); return; }
    if (lastRes && lastRes.q === q) { drawSearch(q, lastRes, false); return; }
    drawSearch(q, null, true);
    const seq = ++searchSeq;
    searchTimer = setTimeout(() => { pending = fetchSearch(q, seq); }, 220);
  }
  function allPosts(q) {
    searchMenu.hidden = true; search.setAttribute('aria-expanded', 'false');
    const run = () => window.IPH_FEED && window.IPH_FEED.search && window.IPH_FEED.search(q);
    if (location.pathname !== '/' || (location.hash && location.hash !== '#top')) { document.querySelector('.iphh-brand').click(); setTimeout(run, 400); } else run();
    search.value = '';
  }
  // Arrow keys move through the results; Enter opens the highlighted (or first) one.
  search.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...searchMenu.querySelectorAll('a, button')]; if (!rows.length) return;
    e.preventDefault(); rows[e.key === 'ArrowDown' ? 0 : rows.length - 1].focus();
  });
  searchMenu.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...searchMenu.querySelectorAll('a, button')], i = rows.indexOf(document.activeElement);
    if (i < 0) return; e.preventDefault();
    const n = i + (e.key === 'ArrowDown' ? 1 : -1);
    if (n < 0) search.focus(); else rows[Math.min(n, rows.length - 1)].focus();
  });
  search.addEventListener('focus', updateSearch);
  search.addEventListener('input', updateSearch);
  // Enter opens the first result. If the results are still on their way, it waits for them; with no results it
  // leaves the "No results" message showing rather than jumping somewhere else.
  $('#iphhSearchForm').addEventListener('submit', async e => {
    e.preventDefault(); const q = search.value.trim(); if (q.length < 2) return;
    if (!(lastRes && lastRes.q === q)) { clearTimeout(searchTimer); const seq = ++searchSeq; await (pending || fetchSearch(q, seq)); pending = null; }
    if (search.value.trim() !== q) return;
    const first = searchMenu.querySelector('.iphh-sr, a[href]');
    if (first) first.click();
  });

  // Unread direct messages (messenger.js) as a red count on the Messaging icon.
  document.addEventListener('iph:dm-unread', e => {
    const b = box.querySelector('.iphh-btn[data-top="chat"]'); if (!b) return;
    let badge = b.querySelector('.iphh-count');
    if (!badge) { badge = document.createElement('b'); badge.className = 'iphh-count'; b.append(badge); }
    const n = e.detail || 0;
    badge.hidden = !n; badge.textContent = n > 99 ? '99+' : String(n);
    b.setAttribute('aria-label', n ? `Connect, ${n} unread` : 'Connect');
  });

  // ---------------------------------------------------------------- Engineering Tools entry points
  // Simulations and Quantity Takeoff have no page of their own: they open Engineering Tools with a
  // ready search, so each shows its own set of calculators. Engineering Tools itself starts clean.
  const TOOL_SEARCH = { '#simulations': ['simulator', 'Simulations'], '#quantity-takeoff': ['material takeoff', 'Quantity takeoff'] };
  function toolView(href, tries = 0) {
    if (!(href in TOOL_SEARCH) && href !== '#calculators') return;
    const s = document.getElementById('sc35Search');
    if (!s || !document.body.classList.contains('view-sizecalc')) { if (tries < 30) setTimeout(() => toolView(href, tries + 1), 100); return; }
    const set = q => { if (s.value !== q) { s.value = q; s.dispatchEvent(new Event('input', { bubbles: true })); } };
    const preset = TOOL_SEARCH[href];
    if (preset) {
      set(preset[0]);
      const title = document.getElementById('sc35ContentTitle');
      if (title) title.textContent = preset[1];
    } else {
      set('');
      const back = document.getElementById('sc35BackCategories');
      if (back && !back.hidden) back.click();
    }
  }
  // Opened from a link, a bookmark or the Back button.
  const toolFromHash = () => { if (location.hash in TOOL_SEARCH) toolView(location.hash); };
  window.addEventListener('popstate', () => setTimeout(toolFromHash, 0));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(toolFromHash, 0)); else setTimeout(toolFromHash, 0);

  // ---------------------------------------------------------------- current page
  function current() {
    if (location.hash === '#archives') return 'more'; // shares the Blog view, but is listed under More
    const view = [...document.body.classList].find(c => c in VIEW_OWNER);
    if (view) return VIEW_OWNER[view];
    const h = location.hash;
    if (h in OWNER) return OWNER[h];
    for (const [p, id] of OWNER_PREFIX) if (h.startsWith(p)) return id;
    const host = document.getElementById('pageHost');
    if (host && !host.hidden) return 'more'; // a page in #pageHost that no menu above owns
    if (document.body.classList.contains('iph-home') || /^#post-/.test(h)) return 'home';
    return h ? 'more' : 'home';
  }
  function markActive() {
    const on = current();
    box.querySelectorAll('.iphh-nav [data-top]').forEach(b => {
      const yes = b.dataset.top === on;
      b.classList.toggle('on', yes);
      if (yes) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }
  markActive();
  window.addEventListener('hashchange', markActive);
  window.addEventListener('popstate', markActive);
  new MutationObserver(markActive).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  // #pageHost comes later in the document than this header script.
  const watchHost = () => { const h = document.getElementById('pageHost'); if (h) { new MutationObserver(markActive).observe(h, { attributes: true, attributeFilter: ['hidden'] }); markActive(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchHost); else watchHost();
})();
