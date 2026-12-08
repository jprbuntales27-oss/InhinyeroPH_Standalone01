/* InhinyeroPH Messenger: private one-to-one messages between connected members, in a Messenger-style panel.
   Members can message each other once they are connected (connect.js / IPH_CONNECT); the server enforces it too.
   Replaces the old room-based Members Chat. Talks to /api/dm/* in the Worker (src/worker.js).
   Open it with window.IPH_MESSENGER.open() or .openWith('username'). */
(function () {
  'use strict';
  if (window.IPH_MESSENGER) return;
  const A = window.IPH_ACCOUNT || null;
  const me = () => (A && A.user) || null;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICONS = {
    // InhinyeroPH's own messages mark: a hexagonal (hex-nut) speech bubble with two lines of text.
    chat: '<path d="M12 2.5 19.8 7v9L12 20.5l-3.1-1.8L4.5 21.5l.9-4.8L4.2 16V7Z"/><path d="M8.6 10h6.8M8.6 13.4h4.4"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    send: '<path d="M4 12 20 4l-4 16-4-7-8-1Z" fill="currentColor" stroke="none"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
    more: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2"/><circle cx="9" cy="10" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1.1" fill="currentColor" stroke="none"/>',
  };
  // Emoji picker for the message box, in a few everyday groups.
  const EMOJI = [
    ['Smileys', '😀 😃 😄 😁 😆 😅 😂 🤣 🙂 😉 😊 😇 🥰 😍 😘 😋 😎 🤓 🤩 🥳 🤔 🤨 😐 😶 🙄 😏 😬 😌 😴 😮 😯 😲 🥺 😢 😭 😤 😡 🤯 😳 🥵 🥶 😱 🤗 🤭 🤫 😷 🤒 🤕'],
    ['Gestures', '👍 👎 👌 ✌️ 🤞 🤝 🙏 👏 🙌 👋 💪 👊 ✊ 🤙 👉 👈 👆 👇 ✋ 🫡 🫶 👀'],
    ['Hearts', '❤️ 🧡 💛 💚 💙 💜 🤍 🖤 💯 ✨ ⭐ 🌟 🔥 🎉 🎊 🏆 🥇 🎯 ✅ ❌ ⚠️ ❓ ❗ 💡'],
    ['Work', '👷 👷‍♀️ 👨‍💻 👩‍💻 🏗️ 🏢 🏭 🏠 🌉 🚧 🔧 🔩 ⚙️ 🛠️ ⚡ 🔌 💧 ❄️ 📐 📏 📊 📈 📉 📝 📄 📁 📅 ⏰ 💼 💻 📱 ☎️ 📧 🎓 📚 ☕ 🍔 🍜'],
  ];
  const ico = n => `<svg class="ims-i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

  async function api(method, path, body) {
    const r = await fetch(path, {
      method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
    });
    let d = {};
    try { d = await r.json(); } catch (_) {}
    if (!r.ok) { const e = new Error(d.error || (r.status === 404 ? 'Messages are not available here.' : 'Request failed (' + r.status + ').')); e.status = r.status; throw e; }
    return d;
  }

  // ---------------------------------------------------------------- formatting
  const HUES = [211, 262, 330, 24, 145, 188, 45, 290];
  function avatar(p, size = 40) {
    const name = (p && p.username) || '';
    const ini = p && p.name ? String(p.name).replace(/^Engr\.\s+/, '').split(/\s+/).filter(Boolean).map(w => [...w][0]).slice(0, 2).join('').toUpperCase() : name.slice(0, 2);
    const st = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px`;
    if (p && p.photo && /^data:image\/(jpeg|png|webp);base64,/.test(p.photo)) return `<span class="ims-av" style="${st}"><img src="${esc(p.photo)}" alt=""></span>`;
    let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const hue = HUES[h % HUES.length];
    return `<span class="ims-av" style="${st};background:hsl(${hue} 70% 92%);color:hsl(${hue} 55% 38%)" aria-hidden="true">${ini ? esc(ini) : ico('user')}</span>`;
  }
  // Members appear under their real name; the username is only a fallback for an old account without one.
  const nameOf = p => (p && !p.gone && p.username) ? p.name || '@' + p.username : 'Deleted member';
  function ago(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    if (s < 7 * 86400) return Math.floor(s / 86400) + 'd';
    return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric' }).format(new Date(ts));
  }
  const timeOf = ts => new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' }).format(new Date(ts));
  function dayLabel(ts) {
    const d = new Date(ts), now = new Date();
    const start = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((start(now) - start(d)) / 86400000);
    if (diff === 0) return 'Today ' + timeOf(ts);
    if (diff === 1) return 'Yesterday ' + timeOf(ts);
    if (diff < 7) return new Intl.DateTimeFormat('en-PH', { weekday: 'long' }).format(d) + ' ' + timeOf(ts);
    return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(d);
  }
  const fullTime = ts => new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts));
  // Message text: escaped, links made clickable, line breaks kept.
  const linkify = s => esc(s).replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer nofollow">${u}</a>`);

  // ---------------------------------------------------------------- frame
  const launcher = document.createElement('button');
  launcher.type = 'button'; launcher.id = 'imsLauncher'; launcher.className = 'ims-launcher';
  launcher.setAttribute('aria-label', 'Open messages'); launcher.setAttribute('aria-haspopup', 'dialog');
  launcher.innerHTML = `${ico('chat')}<span>Messages</span><b class="ims-badge" hidden></b>`;
  const panel = document.createElement('section');
  panel.id = 'imsPanel'; panel.className = 'ims-panel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Messages');
  document.body.append(panel, launcher);

  const S = {
    open: false, view: 'inbox', // inbox | new | thread
    threads: [], inboxSince: 0, inboxLoaded: false, inboxErr: '',
    query: '', people: [], peopleFor: null,
    thread: null, // { id, with, messages: Map, more, theirRead, since, draftTo }
    unread: 0, timer: null, sending: false, err: '',
  };

  function setUnread(n) {
    S.unread = n;
    const b = launcher.querySelector('.ims-badge');
    b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n);
    launcher.setAttribute('aria-label', n ? `Open messages, ${n} unread` : 'Open messages');
    document.dispatchEvent(new CustomEvent('iph:dm-unread', { detail: n }));
  }

  // ---------------------------------------------------------------- views
  function head(title, { back = false, actions = '' } = {}) {
    return `<header class="ims-head">${back ? `<button type="button" class="ims-icon" data-act="back" aria-label="Back">${ico('back')}</button>` : ''}
      <h2>${title}</h2><div class="ims-head-actions">${actions}<button type="button" class="ims-icon" data-act="close" aria-label="Close messages">${ico('close')}</button></div></header>`;
  }

  function render() {
    if (!S.open) return;
    if (!me()) { renderGuest(); return; }
    if (S.view === 'thread' && S.thread) renderThread();
    else if (S.view === 'new') renderNew();
    else renderInbox();
  }

  function renderGuest() {
    panel.innerHTML = head('Chats') + `<div class="ims-empty">${ico('chat')}<h3>Message other engineers</h3>
      <p>Sign in to send private messages to InhinyeroPH members and see your conversations.</p>
      <button type="button" class="ims-btn" data-act="signin">Sign in</button><a class="ims-link" href="#members-register" data-act="register">Create a free account</a></div>`;
  }

  function threadRow(t) {
    const last = t.last;
    const snippet = !last ? 'Start the conversation' : last.deleted ? (last.mine ? 'You removed a message' : 'Message removed') : (last.mine ? 'You: ' : '') + last.body.replace(/\s+/g, ' ');
    const unread = t.unread > 0;
    return `<button type="button" class="ims-row${unread ? ' unread' : ''}${S.thread && S.thread.id === t.id ? ' on' : ''}" data-thread="${esc(t.id)}">
      ${avatar(t.with, 48)}<span class="ims-row-main"><span class="ims-row-name">${esc(nameOf(t.with))}</span>
      <span class="ims-row-last"><span class="ims-snip">${esc(snippet)}</span><span class="ims-dotsep">·</span><span class="ims-when">${ago(t.updated)}</span></span></span>
      ${unread ? `<span class="ims-unread" aria-label="${t.unread} unread"></span>` : ''}</button>`;
  }
  const personRow = p => `<button type="button" class="ims-row" data-person="${esc(p.username)}">${avatar(p, 40)}
    <span class="ims-row-main"><span class="ims-row-name">${esc(nameOf(p))}</span><span class="ims-row-last"><span class="ims-snip">${esc([p.title, p.discipline].filter(Boolean).join(' · ') || 'InhinyeroPH member')}</span></span></span></button>`;

  function renderInbox() {
    const keep = panel.querySelector('.ims-search input');
    const hadFocus = keep && document.activeElement === keep, pos = keep ? keep.selectionStart : 0;
    const q = S.query.trim().toLowerCase();
    const list = q ? S.threads.filter(t => ((t.with.name || '') + ' ' + (t.with.username || '')).toLowerCase().includes(q.replace(/^engr\.?\s*/, ''))) : S.threads;
    let body;
    if (!S.inboxLoaded && !S.inboxErr) body = '<div class="ims-loading"><span></span><span></span><span></span></div>';
    else if (S.inboxErr) body = `<p class="ims-note">${esc(S.inboxErr)}</p>`;
    else if (!S.threads.length && !q) body = `<div class="ims-empty">${ico('chat')}<h3>No messages yet</h3><p>Start a private conversation with one of your connections.</p>
      <button type="button" class="ims-btn" data-act="new">New message</button></div>`;
    else {
      const known = new Set(S.threads.map(t => t.with.username));
      const people = q && S.peopleFor === q ? S.people.filter(p => !known.has(p.username)) : [];
      body = (list.length ? list.map(threadRow).join('') : (q ? '' : '')) +
        (people.length ? `<h3 class="ims-sub">More people</h3>${people.map(personRow).join('')}` : '') +
        (q && !list.length && !people.length ? `<p class="ims-note">No members match “${esc(S.query)}”.</p>` : '');
    }
    panel.innerHTML = head('Chats', { actions: `<button type="button" class="ims-icon" data-act="new" aria-label="New message" title="New message">${ico('edit')}</button>` }) +
      `<label class="ims-search">${ico('search')}<input type="search" placeholder="Search by name" aria-label="Search conversations and members" value="${esc(S.query)}" autocomplete="off"></label>
      <div class="ims-list" role="list">${body}</div>`;
    if (hadFocus) { const i = panel.querySelector('.ims-search input'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (_) {} }
  }

  function renderNew() {
    const keep = panel.querySelector('.ims-to input');
    const pos = keep ? keep.selectionStart : null;
    const q = S.query.trim().toLowerCase();
    const results = S.peopleFor === q ? S.people : null;
    panel.innerHTML = head('New message', { back: true }) +
      `<label class="ims-to"><span>To:</span><input type="search" placeholder="Type a name" aria-label="Find a member by name" value="${esc(S.query)}" autocomplete="off"></label>
      <div class="ims-list" role="list">${results === null ? '<div class="ims-loading"><span></span><span></span><span></span></div>'
        : results.length ? `<h3 class="ims-sub">${q ? 'Connections' : 'Your connections'}</h3>` + results.map(personRow).join('')
        : q ? `<p class="ims-note">None of your connections match “${esc(S.query)}”.</p>`
        : `<div class="ims-empty">${ico('chat')}<h3>No connections yet</h3><p>You can message members once you are connected. Find engineers on the Members page and send a connection request.</p><a class="ims-btn" href="#members" data-act="close">Find members</a></div>`}</div>`;
    const i = panel.querySelector('.ims-to input'); i.focus(); if (pos !== null) try { i.setSelectionRange(pos, pos); } catch (_) {}
  }

  function renderThread() {
    const t = S.thread;
    const subtitle = t.with.gone ? '' : [t.with.title, t.with.discipline].filter(Boolean).join(' · ') || 'InhinyeroPH member';
    const old = panel.querySelector('.ims-msgs');
    const atBottom = !old || old.scrollHeight - old.scrollTop - old.clientHeight < 60;
    const prevHeight = old ? old.scrollHeight : 0, prevTop = old ? old.scrollTop : 0;
    const draft = panel.querySelector('.ims-input');
    const draftText = draft ? draft.value : (t.draft || ''), hadFocus = draft && document.activeElement === draft;
    if (!panel.querySelector('.ims-thread') || panel.dataset.thread !== (t.id || 'new:' + t.with.username)) {
      panel.dataset.thread = t.id || 'new:' + t.with.username;
      panel.innerHTML = `<div class="ims-thread"><header class="ims-head ims-thead">
        <button type="button" class="ims-icon" data-act="back" aria-label="Back to chats">${ico('back')}</button>
        ${avatar(t.with, 36)}<div class="ims-who"><strong>${esc(nameOf(t.with))}</strong><span>${esc(subtitle)}</span></div>
        <div class="ims-head-actions"><button type="button" class="ims-icon" data-act="close" aria-label="Close messages">${ico('close')}</button></div></header>
        <div class="ims-msgs" role="log" aria-live="polite" aria-label="Conversation with ${esc(nameOf(t.with))}"></div>
        <p class="ims-err" hidden></p>
        <div class="ims-emoji" hidden role="dialog" aria-label="Choose an emoji">${EMOJI.map(([g, list]) => `<p>${g}</p><div>${list.split(' ').map(x => `<button type="button" data-emoji="${x}" aria-label="${x}">${x}</button>`).join('')}</div>`).join('')}</div>
        <form class="ims-compose"><button type="button" class="ims-icon ims-emoji-btn" data-act="emoji" aria-label="Add an emoji" aria-expanded="false">${ico('smile')}</button><textarea class="ims-input" rows="1" maxlength="2000" placeholder="Aa" aria-label="Write a message"></textarea>
        <button type="submit" class="ims-send" aria-label="Send" disabled>${ico('send')}</button></form></div>`;
      const ta = panel.querySelector('.ims-input'); ta.value = draftText; grow(ta); panel.querySelector('.ims-send').disabled = !ta.value.trim() || t.with.gone;
      if (t.with.gone) { ta.disabled = true; ta.placeholder = 'This member is no longer on InhinyeroPH'; }
      setTimeout(() => ta.focus(), 0);
    } else if (hadFocus) { /* keep focus and caret where they are */ }
    const box = panel.querySelector('.ims-msgs');
    box.innerHTML = messagesHtml(t);
    if (t.loadingOlder === 'done') { box.scrollTop = box.scrollHeight - prevHeight + prevTop; t.loadingOlder = false; }
    else if (atBottom || t.stick) { box.scrollTop = box.scrollHeight; t.stick = false; }
    else box.scrollTop = prevTop;
    const err = panel.querySelector('.ims-err'); err.hidden = !S.err; err.textContent = S.err;
    gate(t);
  }

  // Not connected (any more): the conversation stays readable, but sending waits for a connection.
  function gate(t) {
    const ta = panel.querySelector('.ims-input'), send = panel.querySelector('.ims-send'), compose = panel.querySelector('.ims-compose');
    if (!ta || !compose) return;
    let bar = panel.querySelector('.ims-gate');
    if (t.connected === false && !t.with.gone) {
      const st = window.IPH_CONNECT ? window.IPH_CONNECT.status(t.with.username) : 'none';
      const btn = st === 'out' ? '<button type="button" class="ims-btn ghost" disabled>Request sent</button>'
        : st === 'in' ? '<button type="button" class="ims-btn" data-act="conn-accept">Accept request</button>'
        : '<button type="button" class="ims-btn" data-act="conn-request">Connect</button>';
      if (!bar) { bar = document.createElement('div'); bar.className = 'ims-gate'; compose.before(bar); }
      bar.innerHTML = `<p>${st === 'out' ? 'Your connection request is waiting.' : st === 'in' ? `${esc(nameOf(t.with))} wants to connect.` : 'You are not connected.'} You can message ${esc(nameOf(t.with))} once you are connected.</p>${btn}`;
      ta.disabled = true; ta.placeholder = 'Connect to send messages'; send.disabled = true;
    } else {
      if (bar) bar.remove();
      if (ta.disabled && !t.with.gone) { ta.disabled = false; ta.placeholder = 'Aa'; send.disabled = !ta.value.trim(); }
    }
  }
  async function connectAct(kind) {
    const t = S.thread; if (!t || !window.IPH_CONNECT) return;
    try {
      await window.IPH_CONNECT[kind](t.with.username);
      if (kind === 'accept') t.connected = true;
      render();
    } catch (e) { S.err = e.message; render(); }
  }
  // Connections changed elsewhere (accepted from the bell, removed on Members): update the open conversation.
  document.addEventListener('iph:connections', () => {
    const t = S.thread;
    if (!t || !window.IPH_CONNECT || !window.IPH_CONNECT.loaded) return;
    const connected = window.IPH_CONNECT.status(t.with.username) === 'connected';
    if (connected !== t.connected) { t.connected = connected; if (S.open && S.view === 'thread') render(); }
    else if (S.open && S.view === 'thread') gate(t);
  });

  function messagesHtml(t) {
    const list = [...t.messages.values()].sort((a, b) => a.created - b.created);
    if (!list.length) {
      return t.loading ? '<div class="ims-loading"><span></span><span></span><span></span></div>'
        : `<div class="ims-intro">${avatar(t.with, 72)}<strong>${esc(nameOf(t.with))}</strong><span>${esc([t.with.title, t.with.discipline].filter(Boolean).join(' · ') || 'InhinyeroPH member')}</span><p>Say hello and start the conversation.</p></div>`;
    }
    let html = t.more ? `<button type="button" class="ims-older" data-act="older">${t.loadingOlder ? 'Loading…' : 'Load earlier messages'}</button>` : '';
    const lastMine = [...list].reverse().find(m => m.mine && !m.pending && !m.failed);
    for (let i = 0; i < list.length; i++) {
      const m = list[i], prev = list[i - 1], next = list[i + 1];
      if (!prev || m.created - prev.created > 60 * 60 * 1000) html += `<div class="ims-day">${esc(dayLabel(m.created))}</div>`;
      const joinPrev = prev && prev.mine === m.mine && m.created - prev.created < 5 * 60 * 1000 && !(m.created - prev.created > 3600000);
      const joinNext = next && next.mine === m.mine && next.created - m.created < 5 * 60 * 1000;
      const cls = ['ims-msg', m.mine ? 'mine' : 'theirs', joinPrev ? 'jp' : '', joinNext ? 'jn' : '', m.deleted ? 'removed' : '', m.pending ? 'pending' : '', m.failed ? 'failed' : ''].filter(Boolean).join(' ');
      const bubble = m.deleted ? `<span class="ims-bubble">${m.mine ? 'You removed a message' : 'Message removed'}</span>`
        : `<span class="ims-bubble" title="${esc(fullTime(m.created))}">${linkify(m.body)}</span>`;
      const tools = m.mine && !m.deleted && !m.pending && !m.failed ? `<button type="button" class="ims-unsend" data-unsend="${esc(m.id)}" aria-label="Remove message" title="Remove">${ico('more')}</button>` : '';
      const av = !m.mine ? (joinNext ? '<span class="ims-av-gap"></span>' : avatar(t.with, 28)) : '';
      html += `<div class="${cls}">${av}${tools}${bubble}</div>`;
      if (m.failed) html += `<div class="ims-status fail">Not sent. <button type="button" data-retry="${esc(m.id)}">Try again</button></div>`;
      if (lastMine && m.id === lastMine.id && (!next || !list.slice(i + 1).some(x => !x.mine))) {
        html += `<div class="ims-status">${t.theirRead >= m.created ? 'Seen' : 'Sent'}</div>`;
      }
    }
    return html;
  }

  function grow(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; }

  // ---------------------------------------------------------------- data
  async function loadInbox() {
    if (!me()) return;
    try {
      const d = await api('GET', '/api/dm/threads' + (S.inboxSince ? '?since=' + S.inboxSince : ''));
      const byId = new Map(S.threads.map(t => [t.id, t]));
      for (const t of d.threads) byId.set(t.id, t);
      S.threads = [...byId.values()].sort((a, b) => b.updated - a.updated);
      S.inboxSince = d.now; S.inboxLoaded = true; S.inboxErr = '';
      if (S.thread && S.thread.id) { const t = byId.get(S.thread.id); if (t) t.unread = 0; }
      setUnread(S.threads.reduce((n, t) => n + (S.thread && t.id === S.thread.id && S.view === 'thread' ? 0 : t.unread), 0));
      if (S.view === 'inbox') render();
    } catch (e) { S.inboxErr = e.status === 401 ? 'Please sign in again to see your messages.' : e.message; S.inboxLoaded = true; if (S.view === 'inbox') render(); }
  }

  async function loadUnread() {
    if (!me() || document.hidden) return;
    try { setUnread((await api('GET', '/api/dm/unread')).unread); } catch (_) {}
  }

  let peopleTimer, peopleSeq = 0;
  function findPeople() {
    clearTimeout(peopleTimer);
    const q = S.query.trim().toLowerCase();
    peopleTimer = setTimeout(async () => {
      const seq = ++peopleSeq;
      try {
        const d = await api('GET', '/api/dm/people?q=' + encodeURIComponent(q));
        if (seq !== peopleSeq) return;
        S.people = d.people; S.peopleFor = q;
      } catch (e) { if (seq !== peopleSeq) return; S.people = []; S.peopleFor = q; }
      if (S.view === 'new' || S.view === 'inbox') render();
    }, q ? 220 : 0);
  }

  function openThread(t) {
    S.thread = { id: t.id, with: t.with, messages: new Map(), more: false, theirRead: t.theirRead || 0, since: 0, loading: !!t.id, stick: true, connected: t.connected };
    S.view = 'thread'; S.err = ''; render();
    if (t.id) loadThread(true);
    const row = S.threads.find(x => x.id === t.id);
    if (row && row.unread) { row.unread = 0; setUnread(S.threads.reduce((n, x) => n + x.unread, 0)); }
    poll();
  }

  async function openWith(username) {
    S.open = true; show();
    if (!me()) { render(); return; }
    const known = S.threads.find(t => t.with.username === username);
    if (known) { openThread(known); return; }
    try {
      const d = await api('GET', '/api/dm/with/' + encodeURIComponent(username));
      openThread({ id: d.threadId, with: d.with, connected: d.connected });
    } catch (e) { S.view = 'inbox'; S.inboxErr = e.message; render(); }
  }

  async function loadThread(first) {
    const t = S.thread; if (!t || !t.id) return;
    try {
      const d = await api('GET', `/api/dm/threads/${encodeURIComponent(t.id)}${!first && t.since ? '?since=' + t.since : ''}`);
      if (S.thread !== t) return;
      let changed = first;
      for (const m of d.messages) {
        const cur = t.messages.get(m.id);
        if (!cur || cur.updated !== m.updated) { t.messages.set(m.id, m); changed = true; }
      }
      if (first) t.more = d.more;
      if (d.theirRead !== t.theirRead) { t.theirRead = d.theirRead; changed = true; }
      if (d.connected !== t.connected) { t.connected = d.connected; changed = true; }
      t.with = d.with; t.since = d.now; t.loading = false;
      if (changed) render();
    } catch (e) { if (S.thread !== t) return; t.loading = false; S.err = e.message; render(); }
  }

  async function loadOlder() {
    const t = S.thread; if (!t || !t.id || t.loadingOlder) return;
    const oldest = Math.min(...[...t.messages.values()].map(m => m.created));
    t.loadingOlder = true; render();
    try {
      const d = await api('GET', `/api/dm/threads/${encodeURIComponent(t.id)}?before=${oldest}`);
      if (S.thread !== t) return;
      for (const m of d.messages) if (!t.messages.has(m.id)) t.messages.set(m.id, m);
      t.more = d.more; t.loadingOlder = 'done'; render();
    } catch (e) { t.loadingOlder = false; S.err = e.message; render(); }
  }

  async function send(body, retryId) {
    const t = S.thread; if (!t || !body) return;
    const tempId = retryId || 'tmp' + Math.random().toString(36).slice(2);
    t.messages.set(tempId, { id: tempId, mine: true, body, created: Date.now(), updated: 0, pending: true });
    t.stick = true; S.err = ''; render();
    try {
      const d = await api('POST', '/api/dm/messages', t.id ? { threadId: t.id, body } : { to: t.with.username, body });
      if (S.thread !== t) return;
      t.messages.delete(tempId);
      t.messages.set(d.message.id, d.message);
      if (!t.id) { t.id = d.threadId; panel.dataset.thread = t.id; t.since = d.message.created; }
      t.stick = true; render();
      S.inboxSince = 0; loadInbox();
    } catch (e) {
      const m = t.messages.get(tempId); if (m) { m.pending = false; m.failed = true; }
      S.err = e.message; render();
    }
  }

  async function unsend(id) {
    const t = S.thread; if (!t) return;
    if (!confirm('Remove this message for both of you?')) return;
    try {
      await api('DELETE', '/api/dm/messages/' + encodeURIComponent(id));
      const m = t.messages.get(id); if (m) { m.deleted = true; m.body = ''; m.updated = Date.now(); }
      render(); S.inboxSince = 0; loadInbox();
    } catch (e) { S.err = e.message; render(); }
  }

  // ---------------------------------------------------------------- polling
  // While open: the conversation every 3 s, or the inbox every 6 s. While closed, the unread count comes from
  // connect.js's live check (every 5 s, 'iph:dm-count'); without it, every 30 s here.
  const LIVE = () => !!window.IPH_LIVE;
  function poll() {
    clearTimeout(S.timer);
    if (!me()) return;
    const tick = () => {
      if (!document.hidden) {
        if (S.open && S.view === 'thread' && S.thread && S.thread.id) loadThread(false);
        else if (S.open) loadInbox();
        else if (!LIVE()) loadUnread();
      }
      poll();
    };
    if (!S.open && LIVE()) return;
    S.timer = setTimeout(tick, S.open ? (S.view === 'thread' ? 3000 : 6000) : 30000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && me()) { if (S.open) (S.view === 'thread' ? loadThread(false) : loadInbox()); else if (!LIVE()) loadUnread(); } });
  // A new message arrived (live check): update the badges, or the open inbox / conversation right away.
  document.addEventListener('iph:dm-count', e => {
    if (!me()) return;
    const n = Number(e.detail) || 0;
    setUnread(n); // the server's count; reading a conversation lowers it on the next check
    if (!S.open) return;
    if (S.view === 'thread' && S.thread && S.thread.id) loadThread(false); else loadInbox();
  });

  // ---------------------------------------------------------------- open / close
  function show() {
    S.open = true; panel.hidden = false; launcher.setAttribute('aria-expanded', 'true');
    document.documentElement.classList.add('ims-open');
  }
  function open() {
    show();
    if (S.view !== 'thread') { S.view = 'inbox'; }
    render();
    if (me()) { if (S.view === 'thread' && S.thread) loadThread(false); else loadInbox(); }
    poll();
    if (S.view === 'inbox') setTimeout(() => panel.querySelector('.ims-search input, .ims-btn')?.focus(), 0);
  }
  function close() {
    if (S.thread) { const ta = panel.querySelector('.ims-input'); if (ta) S.thread.draft = ta.value; }
    S.open = false; panel.hidden = true; launcher.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('ims-open');
    poll(); launcher.focus();
  }
  launcher.addEventListener('click', () => (S.open ? close() : open()));

  // ---------------------------------------------------------------- events
  panel.addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'close') { close(); return; }
      if (a === 'back') { S.view = 'inbox'; S.thread = null; S.query = ''; S.err = ''; delete panel.dataset.thread; render(); loadInbox(); poll(); return; }
      if (a === 'new') { S.view = 'new'; S.query = ''; S.peopleFor = null; render(); findPeople(); return; }
      if (a === 'older') { loadOlder(); return; }
      if (a === 'signin') { close(); const b = document.getElementById('loginButton'); if (b) b.click(); else location.hash = '#members-login'; return; }
      if (a === 'register') { close(); return; }
      if (a === 'conn-request') { connectAct('request'); return; }
      if (a === 'conn-accept') { connectAct('accept'); return; }
      if (a === 'emoji') { const ta = panel.querySelector('.ims-input'); if (!ta || ta.disabled) return; toggleEmoji(); return; }
    }
    const em = e.target.closest('[data-emoji]');
    if (em) {
      const ta = panel.querySelector('.ims-input'); if (!ta || ta.disabled) return;
      const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
      if (ta.value.length + em.dataset.emoji.length > ta.maxLength) return;
      ta.setRangeText(em.dataset.emoji, a, b, 'end'); ta.focus();
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (!e.target.closest('.ims-emoji')) toggleEmoji(false);
    const tr = e.target.closest('.ims-row[data-thread]');
    if (tr) { const t = S.threads.find(x => x.id === tr.dataset.thread); if (t) { S.query = ''; openThread(t); } return; }
    const pr = e.target.closest('.ims-row[data-person]');
    if (pr) { const name = pr.dataset.person; S.query = ''; const known = S.threads.find(t => t.with.username === name); if (known) openThread(known); else openWith(name); return; }
    const un = e.target.closest('[data-unsend]');
    if (un) { unsend(un.dataset.unsend); return; }
    const rt = e.target.closest('[data-retry]');
    if (rt && S.thread) { const m = S.thread.messages.get(rt.dataset.retry); if (m) { S.thread.messages.delete(m.id); send(m.body); } }
  });
  function toggleEmoji(force) {
    const box = panel.querySelector('.ims-emoji'), btn = panel.querySelector('.ims-emoji-btn');
    if (!box) return;
    const show = force ?? box.hidden;
    box.hidden = !show; btn.setAttribute('aria-expanded', String(show));
  }
  panel.addEventListener('input', e => {
    if (e.target.matches('.ims-search input, .ims-to input')) {
      S.query = e.target.value;
      if (S.view === 'inbox') { render(); if (S.query.trim()) findPeople(); }
      else findPeople();
    }
    if (e.target.matches('.ims-input')) { grow(e.target); panel.querySelector('.ims-send').disabled = !e.target.value.trim(); }
  });
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape' && panel.querySelector('.ims-emoji:not([hidden])')) { e.stopPropagation(); toggleEmoji(false); panel.querySelector('.ims-input')?.focus(); return; }
    if (e.key === 'Escape') { e.stopPropagation(); if (S.view !== 'inbox' && me()) panel.querySelector('[data-act="back"]')?.click(); else close(); return; }
    if (e.target.matches('.ims-input') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); panel.querySelector('.ims-compose').requestSubmit(); }
  });
  panel.addEventListener('submit', e => {
    if (!e.target.matches('.ims-compose')) return;
    e.preventDefault();
    const ta = panel.querySelector('.ims-input'), body = ta.value.trim();
    if (!body || (S.thread && S.thread.with.gone)) return;
    ta.value = ''; grow(ta); panel.querySelector('.ims-send').disabled = true; ta.focus();
    toggleEmoji(false);
    send(body);
  });

  // The old Members Chat button now opens Messages (anything on the site that still clicks it lands here).
  document.addEventListener('click', e => {
    const old = e.target.closest && e.target.closest('#iphChatLauncher');
    if (!old) return;
    e.preventDefault(); e.stopImmediatePropagation(); open();
  }, true);

  // ---------------------------------------------------------------- account
  let lastUser;
  function onAccount() {
    const id = me() ? me().id : null;
    if (id === lastUser) return;
    lastUser = id;
    S.threads = []; S.inboxSince = 0; S.inboxLoaded = false; S.inboxErr = ''; S.thread = null; S.view = 'inbox';
    delete panel.dataset.thread;
    setUnread(0);
    if (id) { if (S.open) loadInbox(); else if (!LIVE()) loadUnread(); }
    render(); poll();
  }
  if (A) { A.onChange(onAccount); if (A.ready) A.ready.then(onAccount, onAccount); }

  window.IPH_MESSENGER = { open, close, openWith, get unread() { return S.unread; },
    // The member whose conversation is on screen now (connect.js doesn't pop up their messages).
    get activeWith() { return S.open && S.view === 'thread' && S.thread && !document.hidden ? S.thread.with.username : null; } };
})();
