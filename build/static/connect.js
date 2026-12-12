/* InhinyeroPH connections and notifications.
   window.IPH_CONNECT: the signed-in member's connections and connection requests (/api/connections in src/worker.js),
   shared by the header, the feed, Messages and the framed Members page (which reaches it as parent.IPH_CONNECT).
   window.IPH_NOTIFY: the bell in the header. It opens a small floating list of notifications (/api/notifications):
   connection requests and acceptances, new posts and forum discussions from connections, messages from connections,
   and site announcements. Admins can send an announcement to every member from the same list. */
(function () {
  'use strict';
  if (window.IPH_CONNECT) return;
  const A = window.IPH_ACCOUNT || null;
  const me = () => (A && A.user) || null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function api(method, path, body) {
    const r = await fetch(path, {
      method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
    });
    let d = {};
    try { d = await r.json(); } catch (_) {}
    if (!r.ok) { const e = new Error(d.error || 'Request failed (' + r.status + ').'); e.status = r.status; throw e; }
    return d;
  }

  // ---------------------------------------------------------------- connections
  const C = { connections: [], incoming: [], outgoing: [], loaded: false, byUser: new Map(), byId: new Map() };
  const listeners = new Set();
  function setLists(d) {
    C.connections = d.connections || []; C.incoming = d.incoming || []; C.outgoing = d.outgoing || []; C.loaded = true;
    C.byUser = new Map(); C.byId = new Map();
    for (const [list, st] of [[C.connections, 'connected'], [C.incoming, 'in'], [C.outgoing, 'out']]) {
      for (const p of list) { C.byUser.set(p.username, st); C.byId.set(p.memberId || p.id, st); }
    }
    listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
    document.dispatchEvent(new CustomEvent('iph:connections'));
  }
  let loading = null;
  function refresh() {
    if (!me()) { setLists({}); C.loaded = false; return Promise.resolve(); }
    if (!loading) loading = api('GET', '/api/connections').then(setLists, () => {}).finally(() => { loading = null; });
    return loading;
  }
  // 'self' | 'connected' | 'in' (they asked you) | 'out' (you asked) | 'none'
  function status(key) {
    const u = me();
    if (!u || !key) return 'none';
    if (key === u.id || key === u.username) return 'self';
    return C.byUser.get(key) || C.byId.get(key) || 'none';
  }
  // The buttons change at once (Connect -> Pending · Withdraw, and so on); the server's answer then replaces the
  // guess, or a failed request puts the lists back as they were.
  function guess(kind, username) {
    const all = [...C.connections, ...C.incoming, ...C.outgoing];
    const person = all.find(p => p.username === username) || { username, name: '' };
    const drop = l => l.filter(p => p.username !== username);
    const d = { connections: drop(C.connections), incoming: drop(C.incoming), outgoing: drop(C.outgoing) };
    if (kind === 'accept' || (kind === 'request' && C.incoming.some(p => p.username === username))) d.connections.push(person);
    else if (kind === 'request') d.outgoing.push(person);
    setLists(d);
  }
  async function act(kind, username) {
    if (!me()) { signIn(); throw new Error('Please sign in first.'); }
    const before = { connections: C.connections, incoming: C.incoming, outgoing: C.outgoing };
    guess(kind, username);
    try {
      const d = await api('POST', '/api/connections/' + kind, { username });
      setLists(d);
      return d;
    } catch (e) { setLists(before); throw e; }
  }
  const CONNECT = {
    get loaded() { return C.loaded; },
    get connections() { return C.connections; },
    get incoming() { return C.incoming; },
    get outgoing() { return C.outgoing; },
    status, refresh,
    request: u => act('request', u), accept: u => act('accept', u), remove: u => act('remove', u),
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  window.IPH_CONNECT = CONNECT;

  function signIn() { const b = document.getElementById('loginButton'); if (b) b.click(); else location.hash = '#members-login'; }

  // Opening something on another page: the hash change is what the site's router listens to.
  function go(hash) {
    if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
    else location.hash = hash;
  }
  // The framed Forum and Members pages pick these up when they show (patches.py).
  function openThread(id) { try { sessionStorage.setItem('iph_open_thread', id); } catch (_) {} go('#forums'); }
  // Visitors cannot open Community, so they get the member's public page (/username) instead of the sign-in screen.
  function openProfile(username) {
    if (!(window.IPH_ACCOUNT && window.IPH_ACCOUNT.user) && /^[A-Za-z0-9_]{3,20}$/.test(username || '')) { location.href = '/' + username.toLowerCase(); return; }
    try { sessionStorage.setItem('iph_open_profile', username); } catch (_) {} go('#members');
  }
  CONNECT.openThread = openThread; CONNECT.openProfile = openProfile;

  // ---------------------------------------------------------------- notifications
  const HUES = [211, 262, 330, 24, 145, 188, 45, 290];
  function avatar(p, size = 44) {
    const st = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.36)}px`;
    if (!p) return `<span class="ntf-av ntf-av-site" style="${st}" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg></span>`;
    if (p.photo && /^(data:image\/(jpeg|png|webp);base64,|\/api\/avatars\/)/.test(p.photo)) return `<span class="ntf-av" style="${st}"><img src="${esc(p.photo)}" alt=""></span>`;
    const ini = p.name ? String(p.name).replace(/^Engr\.\s+/, '').split(/\s+/).filter(Boolean).map(w => [...w][0]).slice(0, 2).join('').toUpperCase() : (p.username || '').slice(0, 2);
    let h = 0; for (const c of p.username || '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const hue = HUES[h % HUES.length];
    return `<span class="ntf-av" style="${st};background:hsl(${hue} 70% 92%);color:hsl(${hue} 55% 38%)" aria-hidden="true">${esc(ini)}</span>`;
  }
  const TYPE_ICON = {
    rec_request: ['#8e44ad', '<path d="M20 11a8 8 0 0 1-8 8H5l2-4a8 8 0 1 1 13-4Z"/><path d="M12 8v4m0 3h.01"/>'],
    rec_received: ['#8e44ad', '<path d="M20 11a8 8 0 0 1-8 8H5l2-4a8 8 0 1 1 13-4Z"/><path d="m9 11 2 2 4-4"/>'],
    rec_approved: ['#1e8e3e', '<path d="M20 11a8 8 0 0 1-8 8H5l2-4a8 8 0 1 1 13-4Z"/><path d="m9 11 2 2 4-4"/>'],
    connect_request: ['#0071e3', '<path d="M15 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"/><circle cx="8.5" cy="7" r="3.5"/><path d="M19 8v6m3-3h-6"/>'],
    connect_accept: ['#1e8e3e', '<path d="M15 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"/><circle cx="8.5" cy="7" r="3.5"/><path d="m16 11 2 2 4-4"/>'],
    feed_post: ['#0071e3', '<path d="M4 4h16v16H4zM8 9h8M8 13h8M8 17h5"/>'],
    feed_share: ['#0b8f6a', '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>'],
    forum_post: ['#8e44ad', '<path d="M3 4h14v11H9l-6 4zM19 8h2v11h-3l-4 3v-4"/>'],
    announcement: ['#e8710a', '<path d="M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6"/>'],
    message: ['#0071e3', '<path d="M12 2.5 19.8 7v9L12 20.5l-3.1-1.8L4.5 21.5l.9-4.8L4.2 16V7Z"/>'],
    feed_comment: ['#0071e3', '<path d="M4 5h16v11H9l-5 4z"/>'],
    comment_reply: ['#0071e3', '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v4"/>'],
    forum_reply: ['#8e44ad', '<path d="M4 5h16v11H9l-5 4z"/>'],
    feed_reaction: ['#e0457b', '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'],
    comment_reaction: ['#e0457b', '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'],
    group_message: ['#0071e3', '<path d="M12 2.5 19.8 7v9L12 20.5l-3.1-1.8L4.5 21.5l.9-4.8L4.2 16V7Z"/>'],
    mention: ['#0a66c2', '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>'],
    forum_vote: ['#1e8e3e', '<path d="M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 3 2l-1 4h6a2 2 0 0 1 2 2l-2 6a2 2 0 0 1-2 2H7"/>'],
  };
  // Reaction notifications carry "Reaction|snippet" in their text.
  const splitReact = t => { const i = String(t || '').indexOf('|'); return i < 0 ? ['', String(t || '')] : [t.slice(0, i), t.slice(i + 1)]; };
  const nameOf = n => (n.actor && (n.actor.name || '@' + n.actor.username)) || 'A former member';
  function textOf(n) {
    const who = `<b>${esc(nameOf(n))}</b>`, q = n.text ? `“${esc(n.text)}”` : '';
    switch (n.type) {
      case 'connect_request': return `${who} wants to connect with you.`;
      case 'connect_accept': return `${who} accepted your connection request. You can now message each other.`;
      case 'feed_post': return `${who} shared a new post${q ? ': ' + q : '.'}`;
      case 'feed_share': return `${who} shared your post${q ? ': ' + q : '.'}`;
      case 'forum_post': return `${who} started a forum discussion${q ? ': ' + q : '.'}`;
      case 'message': return `${who} sent you a message${q ? ': ' + q : '.'}`;
      case 'group_message': { const [g, t] = splitReact(n.text); return `${who} sent a message in <b>${esc(g || 'a group chat')}</b>${t ? ': “' + esc(t) + '”' : '.'}`; }
      case 'feed_comment': return `${who} commented on your post${q ? ': ' + q : '.'}`;
      case 'comment_reply': return `${who} replied to your comment${q ? ': ' + q : '.'}`;
      case 'forum_reply': return `${who} replied to your forum discussion${q ? ': ' + q : '.'}`;
      case 'forum_vote': return `${who} found your forum reply helpful${q ? ': ' + q : '.'}`;
      case 'feed_reaction': case 'comment_reaction': {
        const [r, t] = splitReact(n.text);
        return `${who} reacted${r ? ' <b>' + esc(r) + '</b>' : ''} to your ${n.type === 'feed_reaction' ? 'post' : 'comment'}${t ? ': “' + esc(t) + '”' : '.'}`;
      }
      case 'mention': {
        // "where|snippet": where is post, comment, discussion, reply, g:<group name> or e:<group name> for @everyone
        // (see notifyMentions in the Worker).
        const [w, t] = splitReact(n.text);
        const place = /^[ge]:/.test(w) ? `<b>${esc(w.slice(2) || 'a group chat')}</b>`
          : esc({ post: 'a post', comment: 'a comment', discussion: 'a forum discussion', reply: 'a forum reply' }[w] || 'a post');
        return `${who} mentioned ${w.startsWith('e:') ? 'everyone' : 'you'} in ${place}${t ? ': “' + esc(t) + '”' : '.'}`;
      }
      case 'rec_request': return `${who} asked you for a recommendation${q ? ': ' + q : '.'}`;
      case 'rec_received': return `${who} wrote you a recommendation. Review it to show it on your profile.`;
      case 'rec_approved': return `${who} added your recommendation to their profile.`;
      case 'announcement': return `<b>Announcement</b>${n.actor ? ` from ${esc(nameOf(n))}` : ''}: ${esc(n.text)}`;
      default: return esc(n.text);
    }
  }
  function ago(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'Just now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    if (s < 7 * 86400) return Math.floor(s / 86400) + 'd';
    if (s < 30 * 86400) return Math.floor(s / (7 * 86400)) + 'w';
    return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric' }).format(new Date(ts));
  }

  const N = { open: false, items: [], loaded: false, error: '', filter: 'all', unseen: 0, timer: null, anchor: null };
  const panel = document.createElement('section');
  panel.className = 'ntf-panel'; panel.id = 'iphNotifications'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Notifications');
  const mount = () => document.body.appendChild(panel);
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  function setUnseen(n) {
    N.unseen = n;
    document.querySelectorAll('[data-top="notif"], [data-top="notif-m"]').forEach(b => {
      let badge = b.querySelector('.iphh-count');
      if (!badge) { badge = document.createElement('b'); badge.className = 'iphh-count'; b.append(badge); }
      badge.hidden = !n; badge.textContent = n > 99 ? '99+' : String(n);
      b.setAttribute('aria-label', n ? `Alerts, ${n} new` : 'Alerts');
    });
  }

  function itemHtml(n) {
    const [color, path] = TYPE_ICON[n.type] || TYPE_ICON.announcement;
    const actions = n.type === 'connect_request' && n.pending && n.actor
      ? `<span class="ntf-acts"><button type="button" class="ntf-btn primary" data-accept="${esc(n.actor.username)}">Accept</button><button type="button" class="ntf-btn" data-decline="${esc(n.actor.username)}">Decline</button></span>` : '';
    return `<div class="ntf-item${n.read ? '' : ' unread'}" role="listitem"><button type="button" class="ntf-open" data-open="${esc(n.id)}">
      <span class="ntf-pic">${avatar(n.type === 'announcement' ? null : n.actor)}<span class="ntf-type" style="background:${color}"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg></span></span>
      <span class="ntf-body"><span class="ntf-text">${textOf(n)}</span><span class="ntf-when${n.read ? '' : ' new'}">${esc(ago(n.created))}</span></span>
      ${n.read ? '' : '<span class="ntf-dot" aria-label="Unread"></span>'}</button>${actions}</div>`;
  }

  function render() {
    if (!N.open) return;
    const u = me();
    let body;
    if (!u) body = `<div class="ntf-empty"><h3>See what’s new for you</h3><p>Sign in to get notified about connection requests, messages, and posts from your connections.</p><button type="button" class="ntf-btn primary" data-signin>Sign in</button></div>`;
    else if (!N.loaded && !N.error) body = '<div class="ntf-loading" role="status"><span></span><span></span><span></span></div>';
    else if (N.error && !N.items.length) body = `<p class="ntf-note">${esc(N.error)}</p>`;
    else {
      const list = N.filter === 'unread' ? N.items.filter(n => !n.read) : N.items;
      const fresh = list.filter(n => Date.now() - n.created < 86400000), older = list.filter(n => Date.now() - n.created >= 86400000);
      body = list.length
        ? (fresh.length ? `<h3 class="ntf-sub">New</h3>${fresh.map(itemHtml).join('')}` : '') + (older.length ? `<h3 class="ntf-sub">Earlier</h3>${older.map(itemHtml).join('')}` : '')
        : `<div class="ntf-empty"><h3>${N.filter === 'unread' ? 'You’re all caught up' : 'No notifications yet'}</h3><p>${N.filter === 'unread' ? 'You have read every notification.' : 'Connect with other engineers to hear about their posts, forum discussions and messages.'}</p>${N.filter === 'unread' ? '' : '<a class="ntf-btn primary" href="#members" data-close>Find members</a>'}</div>`;
    }
    const admin = u && u.role === 'admin';
    panel.innerHTML = `<header class="ntf-head"><h2>Notifications</h2>${u ? `<button type="button" class="ntf-link" data-readall${N.items.some(n => !n.read) ? '' : ' disabled'}>Mark all as read</button>` : ''}</header>
      ${u ? `<div class="ntf-tabs" role="tablist"><button type="button" role="tab" aria-selected="${N.filter === 'all'}" data-filter="all">All</button><button type="button" role="tab" aria-selected="${N.filter === 'unread'}" data-filter="unread">Unread</button>
        ${admin ? '<button type="button" class="ntf-announce" data-announce>+ Announcement</button>' : ''}</div>` : ''}
      <div class="ntf-list" role="list">${body}</div>`;
  }

  function place() {
    const b = N.anchor && N.anchor.isConnected ? N.anchor.getBoundingClientRect() : null;
    const w = Math.min(380, window.innerWidth - 16);
    panel.style.width = w + 'px';
    const top = b ? b.bottom + 6 : 70;
    panel.style.top = top + 'px';
    panel.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, b ? b.right - w : window.innerWidth - w - 8)) + 'px';
    panel.style.maxHeight = Math.max(240, window.innerHeight - top - 12) + 'px';
  }

  async function load() {
    if (!me()) return;
    try {
      const d = await api('GET', '/api/notifications');
      N.items = d.items; N.loaded = true; N.error = '';
    } catch (e) { N.error = e.status === 401 ? 'Please sign in again to see your notifications.' : e.message; N.loaded = true; }
    render();
  }

  function open(anchor) {
    N.anchor = anchor || document.querySelector('[data-top="notif"]');
    N.open = true; panel.hidden = false;
    document.querySelectorAll('[data-top="notif"], [data-top="notif-m"]').forEach(b => b.setAttribute('aria-expanded', 'true'));
    place(); render();
    if (me()) {
      load().then(() => {
        if (N.unseen || N.items.some(n => !n.seen)) { setUnseen(0); setTitle(); N.items.forEach(n => { n.seen = true; }); api('POST', '/api/notifications/seen').catch(() => {}); }
      });
      refresh();
    }
    setTimeout(() => panel.querySelector('[data-filter], [data-signin], button')?.focus({ preventScroll: true }), 0);
  }
  function close(focusBack) {
    if (!N.open) return;
    N.open = false; panel.hidden = true;
    document.querySelectorAll('[data-top="notif"], [data-top="notif-m"]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    if (focusBack && N.anchor) N.anchor.focus();
  }
  const toggle = anchor => (N.open ? close() : open(anchor));

  function follow(n) {
    close();
    switch (n.type) {
      case 'feed_post': case 'feed_share': case 'feed_comment': case 'comment_reply': case 'feed_reaction': case 'comment_reaction': go('#post-' + n.target); break;
      case 'forum_reply': case 'forum_vote': openThread(n.target); break;
      case 'forum_post': openThread(n.target); break;
      case 'group_message': if (window.IPH_MESSENGER && window.IPH_MESSENGER.openThreadId) window.IPH_MESSENGER.openThreadId(n.target); break;
      case 'message': if (window.IPH_MESSENGER && n.actor) window.IPH_MESSENGER.openWith(n.actor.username); break;
      case 'connect_request': case 'connect_accept': if (n.actor) openProfile(n.actor.username); break;
      // target: the username of the member the recommendation is for.
      case 'rec_request': case 'rec_received': case 'rec_approved': if (/^[a-z0-9_]{3,20}$/.test(n.target)) openProfile(n.target); break;
      case 'mention': {
        // target: post:<feed post id> | thread:<forum thread id> | dm:<message thread id>
        const i = String(n.target).indexOf(':'), k = String(n.target).slice(0, i), v = String(n.target).slice(i + 1);
        if (k === 'post') go('#post-' + v);
        else if (k === 'thread') openThread(v);
        else if (k === 'dm' && window.IPH_MESSENGER && window.IPH_MESSENGER.openThreadId) window.IPH_MESSENGER.openThreadId(v);
        break;
      }
      case 'announcement':
        if (/^#[\w-]+$/.test(n.target)) go(n.target);
        else if (/^\/[\w./#?=&-]*$/.test(n.target)) location.href = n.target;
        else if (/^https:\/\//.test(n.target)) window.open(n.target, '_blank', 'noopener');
        break;
    }
  }

  panel.addEventListener('click', async e => {
    const t = e.target;
    let el;
    if ((el = t.closest('[data-signin]'))) { close(); signIn(); return; }
    if ((el = t.closest('[data-close]'))) { close(); return; }
    if ((el = t.closest('[data-filter]'))) { N.filter = el.dataset.filter; render(); panel.querySelector(`[data-filter="${N.filter}"]`)?.focus(); return; }
    if ((el = t.closest('[data-readall]'))) {
      N.items.forEach(n => { n.read = true; }); render();
      api('POST', '/api/notifications/read', { all: true }).catch(() => {});
      return;
    }
    if ((el = t.closest('[data-announce]'))) { close(); announce(); return; }
    if ((el = t.closest('[data-accept], [data-decline]'))) {
      const user = el.dataset.accept || el.dataset.decline, yes = !!el.dataset.accept;
      el.closest('.ntf-acts').querySelectorAll('button').forEach(b => { b.disabled = true; });
      try {
        await (yes ? CONNECT.accept(user) : CONNECT.remove(user));
        N.items.forEach(n => { if (n.type === 'connect_request' && n.actor && n.actor.username === user) { n.pending = false; n.read = true; } });
        if (!yes) N.items = N.items.filter(n => !(n.type === 'connect_request' && n.actor && n.actor.username === user));
        render();
      } catch (x) { alert(x.message); render(); }
      return;
    }
    if ((el = t.closest('[data-open]'))) {
      const n = N.items.find(x => x.id === el.dataset.open);
      if (!n) return;
      if (!n.read) { n.read = true; api('POST', '/api/notifications/read', { id: n.id }).catch(() => {}); }
      follow(n);
    }
  });
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(true); } });
  document.addEventListener('click', e => {
    // composedPath, not contains(): clicking All or Unread redraws the list, so the clicked button is no
    // longer in the panel by the time this runs, and the panel used to close itself.
    const path = e.composedPath();
    if (!N.open || path.includes(panel) || path.some(n => n.closest && n.closest('[data-top="notif"], [data-top="notif-m"]'))) return;
    close();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && N.open) close(true); });
  window.addEventListener('resize', () => { if (N.open) place(); });
  window.addEventListener('hashchange', () => close());

  // ---------------------------------------------------------------- announcements (admins)
  function announce() {
    document.querySelector('dialog.ntf-dialog')?.remove();
    const d = document.createElement('dialog');
    d.className = 'ntf-dialog';
    d.innerHTML = `<form method="dialog" novalidate><header class="ntf-head"><h2>New announcement</h2><button type="button" class="ntf-x" aria-label="Close" data-x>×</button></header>
      <p class="ntf-note" style="padding:0">Every member gets this in their notifications.</p>
      <label class="ntf-field">Message<textarea name="text" maxlength="300" required rows="4" placeholder="e.g. The November board exam results are out. See Exam Trends for the pass rates."></textarea></label>
      <label class="ntf-field"><span>Link <small>(optional)</small></span><input name="link" maxlength="300" placeholder="#prc-statistics, /privacy or https://…"></label>
      <p class="ntf-err" hidden></p>
      <div class="ntf-dacts"><button type="button" class="ntf-btn" data-x>Cancel</button><button type="submit" class="ntf-btn primary">Send to all members</button></div></form>`;
    document.body.appendChild(d);
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) d.close(); });
    d.addEventListener('close', () => d.remove());
    const f = d.querySelector('form');
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const er = f.querySelector('.ntf-err'), btn = f.querySelector('[type=submit]');
      const v = { text: f.text.value.trim(), link: f.link.value.trim() };
      if (v.text.length < 5) { er.textContent = 'Write at least 5 characters.'; er.hidden = false; return; }
      btn.disabled = true; er.hidden = true;
      try { const r = await api('POST', '/api/notifications/announce', v); d.close(); alert(`Announcement sent to ${r.sent} ${r.sent === 1 ? 'member' : 'members'}.`); poll(true); }
      catch (x) { er.textContent = x.message; er.hidden = false; btn.disabled = false; }
    });
    d.showModal();
    f.text.focus();
  }

  // ---------------------------------------------------------------- live updates
  // One small request (/api/live: new notifications + unread messages) every 5 s while the page is visible, every
  // 30 s after 5 minutes without any mouse or keyboard use. While the tab is hidden (another tab or app in front) it
  // still checks, every 20 s for the first 30 minutes and then every minute, so the message sound and the optional
  // computer alert still come; it checks at once when the tab is shown again. When the notification count goes up, the list is loaded and the newest one pops up as
  // an alert; the unread-message count goes to Messages (messenger.js) as the 'iph:dm-count' event.
  const L = { timer: null, input: Date.now(), dm: -1, first: true, newest: 0 };
  const markInput = () => { const idle = Date.now() - L.input > 300000; L.input = Date.now(); if (idle) live(); };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(t => window.addEventListener(t, markInput, { passive: true, capture: true }));
  const nextIn = () => document.hidden ? (Date.now() - (L.hiddenAt || Date.now()) > 1800000 ? 60000 : 20000)
    : (Date.now() - L.input > 300000 ? 30000 : 5000);

  function setTitle() {
    const n = N.unseen + Math.max(0, L.dm);
    const base = document.title.replace(/^\(\d+\+?\)\s*/, ''); // pages may change the title; keep theirs
    document.title = n ? `(${n > 99 ? '99+' : n}) ${base}` : base;
    // The installed app's icon shows the same count (Android, iPhone Home Screen app, desktop); sw.js sets a dot
    // when a push alert arrives while the app is closed.
    try { if ('setAppBadge' in navigator) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch (_) {}
  }

  async function live(now) {
    clearTimeout(L.timer);
    if (!me()) { setUnseen(0); L.dm = -1; setTitle(); return; }
    {
      try {
        const d = await api('GET', '/api/live');
        if (d.user) {
          // A new message from someone whose earlier message is still unread updates that notification in place,
          // so the notification count stays the same: a rise in unread messages counts as an arrival too.
          if (!L.first && (d.unseen > N.unseen || (L.dm >= 0 && d.dm > L.dm))) arrived();
          else if (d.unseen !== N.unseen && N.open) load();
          if (L.first) primeNewest();
          setUnseen(d.unseen);
          if (d.dm !== L.dm) { L.dm = d.dm; document.dispatchEvent(new CustomEvent('iph:dm-count', { detail: d.dm })); }
          L.first = false;
          setTitle();
        }
      } catch (_) {}
    }
    clearTimeout(L.timer);
    L.timer = setTimeout(live, nextIn());
  }
  const poll = live;
  document.addEventListener('visibilitychange', () => {
    if (!me()) return;
    if (!document.hidden) { L.hiddenAt = 0; live(true); }
    else { L.hiddenAt = Date.now(); clearTimeout(L.timer); L.timer = setTimeout(live, nextIn()); }
  });
  window.addEventListener('focus', () => { if (me()) live(true); });

  // Remember the newest notification already there when the page opened, so only later ones pop up.
  async function primeNewest() {
    try { const d = await api('GET', '/api/notifications'); N.items = d.items; N.loaded = true; L.newest = d.items.reduce((m, n) => Math.max(m, n.created), 0); } catch (_) {}
  }

  async function arrived() {
    let d;
    try { d = await api('GET', '/api/notifications'); } catch (_) { return; }
    N.items = d.items; N.loaded = true; N.error = '';
    if (N.open) render();
    const fresh = d.items.filter(n => n.created > L.newest && !n.seen);
    L.newest = d.items.reduce((m, n) => Math.max(m, n.created), L.newest);
    if (fresh.some(n => n.type.startsWith('connect_'))) refresh();
    // Don't pop up a message from the person whose conversation is open on screen.
    const showing = window.IPH_MESSENGER && window.IPH_MESSENGER.activeWith;
    const n = fresh.find(x => !(x.type === 'message' && x.actor && x.actor.username === showing));
    if (n && !N.open) alertCard(n, fresh.length);
    if (document.hidden) fresh.slice(0, 3).forEach(systemAlert);
  }

  // ---------------------------------------------------------------- computer alerts (optional)
  // When the tab is hidden, a new notification also shows as a system alert (bottom corner on Windows, top right on
  // Mac). Members switch this on with the bell button at the top of Connect; the browser asks for permission once.
  const ALERT_KEY = 'iph_desktop_alerts';
  // Inside the Android app (mobile/) alerts come from Firebase through @capacitor/push-notifications: see "app alerts" below.
  const NP = (() => { const C = window.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.PushNotifications || null; })();
  const alertsOn = () => { try { if (NP) return localStorage.getItem(ALERT_KEY) === 'on'; return 'Notification' in window && Notification.permission === 'granted' && localStorage.getItem(ALERT_KEY) === 'on'; } catch (_) { return false; } };
  function systemAlert(n) {
    if (!alertsOn() || P.active) return; // with web push on, the service worker shows the alert (with sound)
    try {
      const div = document.createElement('div'); div.innerHTML = textOf(n);
      const title = n.type === 'announcement' ? 'InhinyeroPH announcement' : nameOf(n);
      const body = div.textContent.replace(nameOf(n), '').replace(/^\s+/, '').replace(/^./, c => c.toUpperCase());
      // The tag keeps one alert per notification even when several InhinyeroPH tabs are open.
      const a = new Notification(title, { body: body || div.textContent, tag: 'iph-' + n.id, icon: (n.actor && n.actor.photo) || '/login-logo.png', silent: true });
      a.onclick = () => {
        window.focus(); a.close();
        const item = N.items.find(x => x.id === n.id); if (item) item.read = true;
        api('POST', '/api/notifications/read', { id: n.id }).catch(() => {});
        follow(n);
      };
    } catch (_) {}
  }

  // ---------------------------------------------------------------- web push (alerts when InhinyeroPH is closed)
  // Turning alerts on also registers the service worker (/sw.js) and a push subscription, saved on the server
  // (/api/push/subscribe in src/worker.js) for the signed-in member. Turning off, or logging out, removes it.
  // iPhone and iPad allow web push only for a site added to the Home Screen and opened from there.
  const P = { active: false, busy: null };
  const PUSH_SENT = 'iph_push_sent';
  const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const needsHomeScreen = () => isIOS && !standalone();
  const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = s => { const t = s.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(t + '='.repeat((4 - t.length % 4) % 4)), c => c.charCodeAt(0)); };
  async function currentSub() {
    if (!pushSupported()) return null;
    const reg = await navigator.serviceWorker.getRegistration('/');
    return reg ? reg.pushManager.getSubscription() : null;
  }
  // Make sure this browser has a subscription and that the server has it for the signed-in member.
  async function pushEnable() {
    if (NP) return appEnable();
    if (!pushSupported() || !me() || Notification.permission !== 'granted') return false;
    const { key } = await api('GET', '/api/push/key');
    if (!key) return false; // push not set up on this server: in-tab alerts still work
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && sub.options && sub.options.applicationServerKey && b64u(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
    // Saved once per member and device (again after a week), not on every page load.
    const mark = me().id + '|' + sub.endpoint;
    let sent = null; try { sent = JSON.parse(localStorage.getItem(PUSH_SENT) || 'null'); } catch (_) {}
    if (!sent || sent.mark !== mark || Date.now() - sent.at > 7 * 864e5) {
      await api('POST', '/api/push/subscribe', sub.toJSON());
      try { localStorage.setItem(PUSH_SENT, JSON.stringify({ mark, at: Date.now() })); } catch (_) {}
    }
    P.active = true;
    return true;
  }
  async function pushDisable() {
    P.active = false;
    try { localStorage.removeItem(PUSH_SENT); } catch (_) {}
    if (NP) return appDisable();
    const sub = await currentSub().catch(() => null);
    if (!sub) return;
    await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  const pushSync = () => (P.busy = (alertsOn() && me() ? pushEnable() : pushDisable()).catch(e => { console.warn('push', e); P.active = false; }).finally(() => { P.busy = null; }));

  // ---------------------------------------------------------------- app alerts (Android app)
  // The app's WebView has no web push, so the bell registers the phone with Firebase Cloud Messaging and saves its
  // token for the member (/api/push/app in src/worker.js), who then gets the same alerts as web push. Android shows
  // them while the app is closed; with the app open, the in-page card and chime come instead (presentationOptions []
  // in mobile/capacitor.config.json). Tapping one opens the item, like a web push click.
  const FCM_TOKEN = 'iph_fcm_token';
  let appToken = null;
  function registerApp() {
    if (appToken) return appToken;
    appToken = new Promise((resolve, reject) => {
      const done = [];
      const end = () => done.forEach(h => h && h.then ? h.then(x => x.remove()) : h && h.remove && h.remove());
      done.push(NP.addListener('registration', t => { end(); resolve(t.value); }));
      done.push(NP.addListener('registrationError', e => { end(); reject(new Error((e && e.error) || 'registration failed')); }));
      NP.register().catch(e => { end(); reject(e); });
    });
    appToken.catch(() => { appToken = null; });
    return appToken;
  }
  async function appEnable() {
    if (!me()) return false;
    const perm = await NP.checkPermissions();
    if (perm.receive !== 'granted') return false;
    const { app } = await api('GET', '/api/push/key');
    if (!app) return false; // app alerts not set up on this server: in-page alerts still work
    await NP.createChannel({ id: 'alerts', name: 'Messages and notifications', description: 'New messages, replies, mentions and connection requests', importance: 4, visibility: 0, vibration: true }).catch(() => {});
    const token = await registerApp();
    try { localStorage.setItem(FCM_TOKEN, token); } catch (_) {}
    const mark = me().id + '|' + token;
    let sent = null; try { sent = JSON.parse(localStorage.getItem(PUSH_SENT) || 'null'); } catch (_) {}
    if (!sent || sent.mark !== mark || Date.now() - sent.at > 7 * 864e5) {
      await api('POST', '/api/push/app', { token });
      try { localStorage.setItem(PUSH_SENT, JSON.stringify({ mark, at: Date.now() })); } catch (_) {}
    }
    P.active = true;
    return true;
  }
  async function appDisable() {
    let token = null; try { token = localStorage.getItem(FCM_TOKEN); localStorage.removeItem(FCM_TOKEN); } catch (_) {}
    if (!token) return;
    await api('POST', '/api/push/app-remove', { token }).catch(() => {});
    appToken = null;
    await NP.unregister().catch(() => {});
  }
  if (NP) {
    // Tapped an alert (also the one that started the app: the plugin keeps it until this listener is added).
    NP.addListener('pushNotificationActionPerformed', a => {
      const d = (a && a.notification && a.notification.data) || {};
      let actor = null; try { actor = d.actor ? JSON.parse(d.actor) : null; } catch (_) {}
      const item = { id: d.id || '', type: d.type || '', target: d.target || '', actor };
      const A0 = window.IPH_ACCOUNT, go = () => { if (me()) openPushed(item); };
      if (A0 && A0.ready) A0.ready.then(go, go); else go();
    });
    // Arrived with the app open: show the in-page card and chime now instead of at the next check.
    NP.addListener('pushNotificationReceived', () => live(true));
  }

  // Clicking a push alert: the service worker asks an open tab to open the item, or opens /?iph_open=<item>.
  function openPushed(item) {
    if (!item || !item.type) return;
    const n = { id: item.id || '', type: item.type, target: item.target || '', actor: item.actor || null };
    if (n.id) {
      const known = N.items.find(x => x.id === n.id); if (known) known.read = true;
      api('POST', '/api/notifications/read', { id: n.id }).catch(() => {});
    }
    // Messages open in the Connect panel, which may still be loading on a freshly opened tab.
    const needsMessenger = n.type === 'message' || n.type === 'group_message' || (n.type === 'mention' && /^dm:/.test(n.target));
    let tries = 0;
    (function go2() {
      if (needsMessenger && !window.IPH_MESSENGER && tries++ < 60) { setTimeout(go2, 250); return; }
      follow(n);
    })();
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', e => {
      const d = e.data || {};
      if (d.iphOpen) { window.focus(); openPushed(d.iphOpen); }
      else if (d.iphPush) live(true); // a tab in front: show the in-page card and chime now
    });
  }
  const pendingOpen = (() => {
    try {
      const q = new URLSearchParams(location.search), raw = q.get('iph_open');
      if (!raw) return null;
      q.delete('iph_open');
      const rest = q.toString();
      // An absolute URL, so route.js does not carry the old query string over.
      history.replaceState(history.state, '', location.origin + location.pathname + (rest ? '?' + rest : ''));
      return JSON.parse(raw);
    } catch (_) { return null; }
  })();

  window.IPH_ALERTS = {
    // On iPhone and iPad outside the Home Screen app the button still shows, to explain how to get alerts there.
    supported: () => !!NP || 'Notification' in window || needsHomeScreen(),
    on: alertsOn,
    push: () => P.active,
    pushSupported: () => !!NP || pushSupported(),
    needsHomeScreen: () => !NP && needsHomeScreen(),
    app: !!NP,
    // Switch on (asking the browser's permission the first time) or off. Resolves to the new state, 'denied', or
    // 'homescreen' (iPhone/iPad Safari: add the site to the Home Screen first).
    async toggle() {
      if (NP) {
        if (alertsOn()) { localStorage.setItem(ALERT_KEY, 'off'); await pushDisable(); return false; }
        let perm = (await NP.checkPermissions()).receive;
        if (perm === 'prompt' || perm === 'prompt-with-rationale') perm = (await NP.requestPermissions()).receive;
        if (perm !== 'granted') return 'denied';
        localStorage.setItem(ALERT_KEY, 'on');
        await pushSync();
        return true;
      }
      if (needsHomeScreen() && !alertsOn()) return 'homescreen';
      if (!('Notification' in window)) return false;
      if (alertsOn()) { localStorage.setItem(ALERT_KEY, 'off'); await pushDisable(); return false; }
      let perm = Notification.permission;
      if (perm === 'default') perm = await Notification.requestPermission();
      if (perm !== 'granted') return 'denied';
      localStorage.setItem(ALERT_KEY, 'on');
      await pushSync();
      return true;
    },
  };

  // ---------------------------------------------------------------- pop-up alert
  const card = document.createElement('div');
  card.className = 'ntf-toast'; card.hidden = true; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
  const mountCard = () => document.body.appendChild(card);
  if (document.body) mountCard(); else document.addEventListener('DOMContentLoaded', mountCard);
  let cardTimer, cardItem = null;
  function alertCard(n, count) {
    cardItem = n;
    const [color, path] = TYPE_ICON[n.type] || TYPE_ICON.announcement;
    card.innerHTML = `<button type="button" class="ntf-toast-open" data-toast-open>
        <span class="ntf-pic">${avatar(n.type === 'announcement' ? null : n.actor, 40)}<span class="ntf-type" style="background:${color}"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg></span></span>
        <span class="ntf-body"><span class="ntf-text">${textOf(n)}</span><span class="ntf-when new">${count > 1 ? `Just now · ${count - 1} more in Notifications` : 'Just now'}</span></span></button>
      <button type="button" class="ntf-toast-x" data-toast-close aria-label="Dismiss">×</button>`;
    card.hidden = false;
    card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
    clearTimeout(cardTimer); cardTimer = setTimeout(hideCard, 7000);
  }
  function hideCard() { card.hidden = true; cardItem = null; }
  card.addEventListener('mouseenter', () => clearTimeout(cardTimer));
  card.addEventListener('mouseleave', () => { cardTimer = setTimeout(hideCard, 3000); });
  card.addEventListener('click', e => {
    if (e.target.closest('[data-toast-close]')) { hideCard(); return; }
    if (e.target.closest('[data-toast-open]') && cardItem) {
      const n = cardItem; hideCard();
      const item = N.items.find(x => x.id === n.id);
      if (item) item.read = true;
      api('POST', '/api/notifications/read', { id: n.id }).catch(() => {});
      follow(n);
    }
  });

  let lastUser;
  function onAccount() {
    const id = me() ? me().id : null;
    if (id === lastUser) return;
    const prev = lastUser;
    lastUser = id;
    N.items = []; N.loaded = false; N.error = '';
    L.first = true; L.dm = -1; L.newest = 0; hideCard();
    setUnseen(0); refresh(); live(true); render();
    // Signed in: keep this device's push subscription saved for them. Logged out: remove it, so the next person on
    // this browser doesn't get their alerts. (Not on the first check of a visitor: there is nothing to remove.)
    if (id || prev) pushSync();
  }
  if (A) { A.onChange(onAccount); if (A.ready) A.ready.then(onAccount, onAccount); }
  if (pendingOpen) {
    const tryOpen = () => { if (me()) openPushed(pendingOpen); };
    if (A && A.ready) A.ready.then(tryOpen, tryOpen); else tryOpen();
  }

  window.IPH_LIVE = { check: () => live(true) };
  window.IPH_NOTIFY = { open, close, toggle, refresh: () => poll(true), get unseen() { return N.unseen; } };

  // ---------------------------------------------------------------- links from notification emails
  // ?thread=<id> opens a Forum discussion, ?profile=<username> a member's profile, ?chat=<username> (or empty, the inbox)
  // the messenger. The address is tidied at once; the request waits in sessionStorage until the member is signed in,
  // so it still opens after logging in from the visitor page.
  (function emailLinks() {
    const KEY = 'iph_email_open', q = new URLSearchParams(location.search);
    let job = null;
    for (const k of ['thread', 'profile', 'chat']) if (q.has(k)) { job = { k, v: q.get(k).slice(0, 80) }; q.delete(k); }
    if (job) {
      try { sessionStorage.setItem(KEY, JSON.stringify(job)); } catch (_) {}
      const rest = q.toString();
      // A full URL: route.js rewrites same-page addresses and would keep the old query.
      history.replaceState(history.state, '', location.origin + location.pathname + (rest ? '?' + rest : '') + location.hash);
    }
    const run = () => {
      let j; try { j = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (_) { return; }
      if (!j || !(window.IPH_ACCOUNT && window.IPH_ACCOUNT.user)) return;
      sessionStorage.removeItem(KEY);
      if (j.k === 'thread') openThread(j.v);
      else if (j.k === 'profile') openProfile(j.v);
      else if (window.IPH_MESSENGER) { if (j.v) window.IPH_MESSENGER.openWith(j.v); else window.IPH_MESSENGER.open(); }
    };
    const A = window.IPH_ACCOUNT;
    if (A) { A.onChange(() => setTimeout(run, 300)); if (A.ready) A.ready.then(() => setTimeout(run, 300)); }
  })();
})();
