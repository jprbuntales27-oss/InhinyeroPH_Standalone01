/* InhinyeroPH Messenger: private one-to-one messages between connected members, in a Messenger-style panel.
   Group chats (Engineering Circles) hold up to 10, 25, 50 or 100 people, by the plan of the group's admin (PLAN_LIMITS in src/worker.js). Members can message each other once they are connected (connect.js / IPH_CONNECT); the server enforces it too.
   Replaces the old room-based Members Chat. Talks to /api/dm/* in the Worker (src/worker.js).
   Open it with window.IPH_MESSENGER.open() or .openWith('username'). */
(function () {
  'use strict';
  // The site's modal (dialog.js); the browser's own boxes if it is missing.
  const dlg = () => window.IPH_DIALOG || { alert: m => Promise.resolve(window.alert(m)), confirm: m => Promise.resolve(window.confirm(m)), choose: s => Promise.resolve(window.confirm(s.title) ? s.choices[0].value : null) };
  if (window.IPH_MESSENGER) return;
  const A = window.IPH_ACCOUNT || null;
  const me = () => (A && A.user) || null;
  // A camera button in the composer on phones and tablets (a touch screen), where the file input can open the camera.
  const CAN_SNAP = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICONS = {
    // Messages mark: a rounded speech bubble with two lines of text.
    chat: '<path d="M20 11.5c0 4.1-3.6 7.5-8 7.5-1.2 0-2.3-.2-3.3-.6L4 20l1.3-3.6C4.5 15 4 13.3 4 11.5 4 7.4 7.6 4 12 4s8 3.4 8 7.5Z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3-1-6Z"/><path d="M12 13v7"/>',
    buzz: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z"/>',   // Psst!: a lightning bolt
    forward: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.2"/><path d="M15.5 8.5V6.2a1.7 1.7 0 0 0-1.7-1.7H6.2a1.7 1.7 0 0 0-1.7 1.7v7.6a1.7 1.7 0 0 0 1.7 1.7h2.3"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    zoomin: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.4-4.4M11 8v6M8 11h6"/>',
    zoomout: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.4-4.4M8 11h6"/>',
    expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
    camera: '<path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.4"/>',
    send: '<path d="M4 12 20 4l-4 16-4-7-8-1Z" fill="currentColor" stroke="none"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
    more: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
    group: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 13.6c3 .2 5.5 2.1 5.5 5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    attach: '<path d="M20.5 11.5 12.3 19.7a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/>',
    addperson: '<circle cx="10" cy="8" r="3.6"/><path d="M3.5 20c0-3.6 2.9-6 6.5-6 1.4 0 2.6.3 3.6.9M18 13.5v6M15 16.5h6"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
    pause: '<path d="M8 6.5v11M16 6.5v11" stroke-width="3.2"/>',
    play: '<path d="M9 7.5v9l7.5-4.5z" fill="currentColor" stroke="none"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
    belloff: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0M4 4l16 16"/>',
    sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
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

  async function api(method, path, body, again) {
    // A read that meets a passing server or network hiccup is tried once more before it shows an error.
    // (Writes are not repeated: the first try may have gone through.)
    if (method === 'GET' && !again) {
      try { return await api(method, path, body, true); }
      catch (e) { if (e.status && e.status < 500) throw e; await new Promise(r => setTimeout(r, 700)); return api(method, path, body, true); }
    }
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
    if (p && p.photo && /^(data:image\/(jpeg|png|webp);base64,|\/api\/avatars\/)/.test(p.photo)) return `<span class="ims-av" style="${st}"><img src="${esc(p.photo)}" alt=""></span>`;
    let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const hue = HUES[h % HUES.length];
    return `<span class="ims-av" style="${st};background:hsl(${hue} 70% 92%);color:hsl(${hue} 55% 38%)" aria-hidden="true">${ini ? esc(ini) : ico('user')}</span>`;
  }
  function groupAvatar(g, size = 40) {
    const ms = (g.members || []).filter(m => !me() || m.username !== me().username).slice(0, 2);
    if (ms.length < 2) return `<span class="ims-av ims-gav" style="width:${size}px;height:${size}px">${ico('group')}</span>`;
    const s2 = Math.round(size * 0.68);
    return `<span class="ims-gstack" style="width:${size}px;height:${size}px">${avatar(ms[1], s2)}${avatar(ms[0], s2)}</span>`;
  }
  const faceOf = (w, size) => w && w.group ? groupAvatar(w, size) : avatar(w, size);
  const firstName = p => String((p && (p.name || p.username)) || '').replace(/^Engr\.\s+/, '').split(' ')[0];
  // Members appear under their real name; the username is only a fallback for an old account without one.
  // Your own notes chat: a one-to-one conversation whose other person is you (worker: no connection needed, no alerts).
  const isSelf = p => !!(p && !p.group && !p.gone && me() && p.username === me().username);
  const nameOf = p => p && p.group ? p.name || 'Group chat' : (p && !p.gone && p.username) ? (p.name || '@' + p.username) + (isSelf(p) ? ' (You)' : '') : 'Deleted member';
  // You, as a person row ("Message yourself" in New message), from the signed-in account.
  function selfPerson() {
    const u = me(); if (!u) return null;
    const pr = (A && A.profile) || {};
    const name = pr.name || [pr.first, pr.last, pr.suffix].filter(Boolean).join(' ');
    return { username: u.username, name, photo: pr.photo || '', discipline: pr.discipline || '', title: pr.title || '' };
  }
  function ago(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    if (s < 7 * 86400) return Math.floor(s / 86400) + 'd';
    return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric' }).format(new Date(ts));
  }
  const timeOf = ts => new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' }).format(new Date(ts));
  // Time lines between messages, like Messenger: "11:15 AM" today, "Yesterday 3:02 PM", "Mon 3:02 PM" this week,
  // "Dec 3, 9:00 AM" this year, "Dec 3, 2025, 9:00 AM" before that.
  function dayLabel(ts) {
    const d = new Date(ts), now = new Date();
    const start = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((start(now) - start(d)) / 86400000);
    if (diff === 0) return timeOf(ts);
    if (diff === 1) return 'Yesterday ' + timeOf(ts);
    if (diff > 1 && diff < 7) return new Intl.DateTimeFormat('en-PH', { weekday: 'short' }).format(d) + ' ' + timeOf(ts);
    return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) }).format(d) + ', ' + timeOf(ts);
  }
  const fullTime = ts => new Intl.DateTimeFormat('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(ts)) + ' at ' + timeOf(ts);
  const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  // Message text: escaped, links made clickable, line breaks kept.
  // @mentions (static/mention.js), shown with the names the conversation knows now.
  const M = () => window.IPH_MENTION;
  const people = t => !t ? [] : t.with.group ? (t.with.members || []) : t.with.gone ? [] : [t.with];
  const nameIn = t => u => { const p = people(t).find(x => x.username === u); return p && p.name; };
  const richText = (s, t) => !M() ? linkify(s)
    : M().html(s, t && t.with.group && M().everyone ? x => M().everyone(linkify(x)) : linkify, nameIn(t));
  const plainText = (s, t) => M() ? M().plain(s, nameIn(t)) : s;
  const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^engr\.\s+/, '');
  // The mention list in a conversation offers its other members, and @everyone in a group chat.
  function mentionPeople(q) {
    const mine = me() && me().username, fq = fold(q), t = S.thread;
    const others = people(t).filter(p => p.username && p.username !== mine).length;
    const all = t && t.with.group && others > 0 && (!fq || 'everyone'.startsWith(fq) || 'all'.startsWith(fq))
      ? [{ insert: 'everyone', name: 'everyone', note: `Notify all ${others} other member${others === 1 ? '' : 's'}` }] : [];
    const list = people(t).filter(p => p.username && p.username !== mine && (!fq || fold(p.name).split(/\s+/).some(w => w.startsWith(fq)) || fold(p.name).startsWith(fq) || p.username.startsWith(fq)))
      .map(p => ({ username: p.username, name: p.name || p.username, photo: p.photo || '', discipline: p.discipline || '' }));
    // Typing "@ev…" puts @everyone first; with nothing typed yet it comes after the members.
    return fq ? [...all, ...list] : [...list.slice(0, 7), ...all];
  }
  // A link to a post on this site (/post-<id> or /#post-<id>) opens the post in a modal on this page (feed.js);
  // other links open in a new tab.
  const postIdOf = u => { try { const x = new URL(u); if (x.origin !== location.origin) return ''; const m = /^\/post-([\w-]{4,40})$/.exec(x.pathname) || /^#post-([\w-]{4,40})$/.exec(x.hash); return m ? m[1] : ''; } catch (_) { return ''; } };
  const linkify = s => esc(s).replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, u => {
    const pid = postIdOf(u.replace(/&amp;/g, '&'));
    return pid ? `<a href="${u}" data-iph-post="${pid}" class="ims-postlink">${u}</a>` : `<a href="${u}" target="_blank" rel="noopener noreferrer nofollow">${u}</a>`;
  });

  // ---------------------------------------------------------------- frame
  const launcher = document.createElement('button');
  launcher.type = 'button'; launcher.id = 'imsLauncher'; launcher.className = 'ims-launcher';
  launcher.setAttribute('aria-label', 'Open messages'); launcher.setAttribute('aria-haspopup', 'dialog');
  launcher.innerHTML = `<img class="ims-launch-ico" src="/badges/nav-chat.png" alt="" width="26" height="26" decoding="async"><span>Messages</span><b class="ims-badge" hidden></b>`;
  const panel = document.createElement('section');
  panel.id = 'imsPanel'; panel.className = 'ims-panel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Messages');
  document.body.append(panel, launcher);
  if (M()) M().watch('.ims-input', { people: mentionPeople });

  const S = {
    open: false, view: 'inbox', // inbox | new | group (create) | thread | ginfo (group details)
    pick: new Set(), gname: '', ginfoAdd: false,
    threads: [], inboxSince: 0, inboxLoaded: false, inboxErr: '',
    query: '', people: [], peopleFor: null,
    thread: null, // { id, with, messages: Map, more, theirRead, since, draftTo }
    unread: 0, timer: null, sending: false, err: '',
  };

  // ---------------------------------------------------------------- new-message sound
  // A soft two-note chime made in the browser (no sound file). Browsers only allow sound after the person has
  // clicked or typed on the page, so the audio is switched on at the first click or key press.
  // Off switch: the speaker button at the top of Connect; the choice is kept in this browser.
  const SOUND_KEY = 'iph_msg_sound';
  let audio = null, lastDing = 0;
  const soundOn = () => { try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch (_) { return true; } };
  function unlockAudio() {
    try {
      if (!audio) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audio = new AC(); }
      if (audio && audio.state === 'suspended') audio.resume();
    } catch (_) {}
  }
  ['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, unlockAudio, { capture: true, passive: true }));
  // count: the unread total that caused the chime. With several InhinyeroPH tabs open, the first tab to see a new
  // total chimes and the others stay quiet (shared through localStorage).
  function ding(count) {
    if (!soundOn() || !audio || audio.state !== 'running') return;
    const now = Date.now();
    if (now - lastDing < 1500) return; // one chime for a burst of messages
    if (count != null) {
      try {
        const prev = JSON.parse(localStorage.getItem('iph_msg_dinged') || 'null');
        if (prev && prev.n >= count && now - prev.at < 60000) return;
        localStorage.setItem('iph_msg_dinged', JSON.stringify({ n: count, at: now }));
      } catch (_) {}
    }
    lastDing = now;
    const t0 = audio.currentTime + 0.01;
    [[784, 0], [1175, 0.12]].forEach(([f, d]) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + d);
      g.gain.linearRampToValueAtTime(0.16, t0 + d + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.38);
      o.connect(g); g.connect(audio.destination);
      o.start(t0 + d); o.stop(t0 + d + 0.4);
    });
  }
  // ---------------------------------------------------------------- Psst!
  // A nudge to get someone's attention (like Yahoo Messenger's BUZZ): the chat shakes, a whispered "Psst!" plays (made in
  // the browser, no sound file) and a phone vibrates. The sender gets a smaller shake. Each one plays once, even with
  // several tabs open. Older ones were sent as "BUZZ!" and still count. (Inside the code it is still called buzz.)
  const BUZZ_BODIES = ['sent a Psst!', 'sent a BUZZ!'];
  const isBuzz = m => !!m && m.notice && !m.deleted && BUZZ_BODIES.includes(m.body);
  // The "Psst!" sound, whispered: a soft "p" pop, a hissing "sss" and a crisp "t", all shaped from white noise (no
  // sound file). The sender hears the same "Psst!" when they click, and their chat gives a small shake.
  let noiseBuf = null;
  function buzzSound(mine) {
    if (!soundOn() || !audio || audio.state !== 'running') return;
    lastDing = Date.now();   // no message chime on top of it
    if (!noiseBuf) {
      noiseBuf = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = audio.currentTime + 0.01, out = audio.createGain();
    out.gain.value = 0.24; out.connect(audio.destination);
    const sss = 0.16;   // how long the hiss lasts
    // [start, length, filter, frequency, Q, loudness, attack, release]
    const parts = [
      [0, 0.03, 'lowpass', 1200, 0.7, 0.9, 0.002, 0.025],             // p
      [0.035, sss, 'bandpass', 6200, 1.4, 1, 0.05, 0.07],              // sss
      [0.035, sss, 'highpass', 9000, 0.7, 0.35, 0.05, 0.07],           // the airy edge of the sss
      [0.06 + sss, 0.025, 'highpass', 2500, 0.7, 0.8, 0.001, 0.02],   // t
    ];
    parts.forEach(([d, len, type, f, q, g, atk, rel]) => {
      const src = audio.createBufferSource(), flt = audio.createBiquadFilter(), env = audio.createGain(), at = t0 + d;
      src.buffer = noiseBuf; flt.type = type; flt.frequency.value = f; flt.Q.value = q;
      env.gain.setValueAtTime(0, at); env.gain.linearRampToValueAtTime(g, at + atk);
      env.gain.setValueAtTime(g, at + Math.max(atk, len - rel)); env.gain.linearRampToValueAtTime(0, at + len);
      src.connect(flt); flt.connect(env); env.connect(out);
      src.start(at, Math.random() * 0.5); src.stop(at + len + 0.01);
    });
  }



  function buzzFx(id, mine) {
    if (id) { try { if (localStorage.getItem('iph_buzzed') === id) return; localStorage.setItem('iph_buzzed', id); } catch (_) {} }
    buzzSound(mine);
    if (!mine && navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) try { navigator.vibrate([140, 70, 140]); } catch (_) {}
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const els = S.open && !panel.hidden ? [panel] : [launcher, ...document.querySelectorAll('[data-top="chat"]')];
    els.forEach(el => { el.classList.remove('ims-shake', 'ims-shake-sm'); void el.offsetWidth; el.classList.add(mine ? 'ims-shake-sm' : 'ims-shake');
      setTimeout(() => el.classList.remove('ims-shake', 'ims-shake-sm'), 800); });
  }
  // A Psst! that just arrived in one of the chats (the chat list's latest messages; d.now is the server's clock).
  function buzzFromInbox(threads, now) {
    for (const t of threads) if (isBuzz(t.last) && !t.last.mine && now - t.last.created < 60000 && !(S.thread && S.view === 'thread' && S.open && S.thread.id === t.id)) { buzzFx(t.last.id); break; }
  }
  async function sendBuzz() {
    const t = S.thread; if (!t || t.with.gone) return;
    if (!t.id) { S.err = 'Send a message first, then you can send a Psst!'; render(); return; }
    const btn = panel.querySelector('.ims-buzz'); if (btn) btn.disabled = true;
    try {
      const d = await api('POST', '/api/dm/buzz', { threadId: t.id });
      if (S.thread !== t) return;
      t.messages.set(d.message.id, d.message); t.stick = true; S.err = '';
      try { localStorage.setItem('iph_buzzed', d.message.id); } catch (_) {}
      render(); buzzFx(null, true); loadInbox();
    } catch (e) { S.err = e.message; render(); }
    finally { setTimeout(() => { const b = panel.querySelector('.ims-buzz'); if (b) b.disabled = false; }, 1500); }
  }

  function soundBtn() {
    const on = soundOn(), A = window.IPH_ALERTS;
    // With web push (A.pushSupported) alerts also arrive when InhinyeroPH is closed or the phone is locked.
    const alertsBtn = A && A.supported() ? (() => {
      const a = A.on(), push = A.pushSupported && (A.pushSupported() || A.needsHomeScreen());
      const tip = a ? (A.push() ? 'Alerts on, also when InhinyeroPH is closed (click to turn off)' : 'Alerts on when this tab is in the background (click to turn off)')
        : (push ? 'Get alerts for messages and notifications, even when InhinyeroPH is closed' : 'Get an alert when this tab is in the background');
      return `<button type="button" class="ims-icon" data-act="alerts" aria-pressed="${a}" aria-label="${a ? 'Alerts on' : 'Alerts off'}" title="${tip}">${ico(a ? 'bell' : 'belloff')}</button>`;
    })() : '';
    return alertsBtn + `<button type="button" class="ims-icon" data-act="sound" aria-pressed="${on}" aria-label="${on ? 'Message sound on' : 'Message sound off'}" title="${on ? 'Message sound on (click to mute)' : 'Message sound off (click to turn on)'}">${ico(on ? 'sound' : 'mute')}</button>`;
  }

  function setUnread(n, fromInbox) {
    // More unread than before (not the first count after loading the page): a new message arrived. The chat list
    // is fetched first, in case the new message is a Psst! (which shakes and whispers instead of the chime).
    if (S.unreadKnown && n > S.unread) { if (!fromInbox) loadInbox().then(() => ding(n)); else ding(n); }
    S.unreadKnown = true;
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
    if (L && (S.view !== 'thread' || !S.open)) { L = null; lpEl.remove(); }
    // Leaving the conversation (or closing Messages) while recording discards the recording.
    if (rec && (!S.open || S.view !== 'thread' || S.thread !== rec.t)) stopRecording(false);
    if (!S.open) return;
    if (!me()) { renderGuest(); return; }
    if (S.view === 'thread' && S.thread) renderThread();
    else if (S.view === 'ginfo' && S.thread) renderGroupInfo();
    else if (S.view === 'group') renderGroupNew();
    else if (S.view === 'invite' && S.thread) renderInvite();
    else if (S.view === 'new') renderNew();
    else renderInbox();
  }

  function renderGuest() {
    panel.innerHTML = head('Connect') + `<div class="ims-empty">${ico('chat')}<h3>Message other engineers</h3>
      <p>Sign in to send private messages to InhinyeroPH members and see your conversations.</p>
      <button type="button" class="ims-btn" data-act="signin">Sign in</button><a class="ims-link" href="#members-register" data-act="register">Create a free account</a></div>`;
  }

  // The people typing in a chat right now (ids from the server), and how to say it in a short line.
  const typists = (t, ids) => (ids || []).map(id => t.with.group ? (t.with.members || []).find(x => x.id === id) : t.with).filter(p => p && !p.gone);
  const typingLine = (t, ids) => { const p = typists(t, ids); if (!p.length) return '';
    if (!t.with.group) return 'typing…';
    const n = p.map(firstName); return n.length > 2 ? n.length + ' people are typing…' : n.join(' and ') + (n.length > 1 ? ' are' : ' is') + ' typing…'; };
  function threadRow(t) {
    const last = t.last;
    const who = last && !last.mine && t.with.group ? firstName((t.with.members || []).find(m => m.id === last.sender)) : '';
    const snippet = !last ? (t.with.group ? 'Group created. Say hello!' : 'Start the conversation') : last.deleted ? (last.mine ? 'You removed a message' : 'Message removed') : last.notice ? (last.mine ? 'You' : who || 'Someone') + ' ' + last.body : (last.mine ? 'You: ' : who ? who + ': ' : '') + (last.body ? plainText(last.body, t).replace(/\s+/g, ' ') : last.media ? (last.media.kind === 'video' ? '🎥 Video' : last.media.kind === 'voice' ? '🎤 Voice message' : last.media.kind === 'file' ? '📎 ' + (last.media.name || 'File') : '📷 Photo') : '');
    const unread = t.unread > 0;
    const seenRow = last && last.mine && !last.deleted && t.theirRead >= last.created;
    return `<div class="ims-rowwrap"><button type="button" class="ims-row${unread ? ' unread' : ''}${S.thread && S.thread.id === t.id ? ' on' : ''}" data-thread="${esc(t.id)}">
      ${faceOf(t.with, 48)}<span class="ims-row-main"><span class="ims-row-name">${t.pinned ? `<span class="ims-row-pin" title="Pinned" aria-label="Pinned">${ico('pin')}</span>` : ''}${esc(nameOf(t.with))}</span>
      <span class="ims-row-last">${typingLine(t, (S.typingIn || {})[t.id]) ? `<span class="ims-snip ims-typing-snip">${esc(typingLine(t, S.typingIn[t.id]))}</span>` : `<span class="ims-snip">${esc(snippet)}</span><span class="ims-dotsep">·</span><span class="ims-when">${ago(t.updated)}</span>`}</span></span>
      ${unread ? `<span class="ims-unread" aria-label="${t.unread} unread"></span>` : seenRow ? `<span class="ims-row-seen" title="Seen" aria-label="Seen">${t.with.group ? 'Seen' : avatar(t.with, 16)}</span>` : ''}</button><button type="button" class="ims-rowdel ims-rowpinbtn${t.pinned ? ' on' : ''}" data-pinthread="${esc(t.id)}" data-on="${t.pinned ? '0' : '1'}" aria-pressed="${!!t.pinned}" aria-label="${esc((t.pinned ? 'Unpin ' : 'Pin ') + nameOf(t.with))}" title="${t.pinned ? 'Unpin chat' : 'Pin chat to the top'}">${ico('pin')}</button><button type="button" class="ims-rowdel" data-delthread="${esc(t.id)}" aria-label="${esc('Delete conversation with ' + nameOf(t.with))}" title="Delete conversation">${ico('trash')}</button></div>`;
  }
  const personRow = p => `<button type="button" class="ims-row" data-person="${esc(p.username)}">${avatar(p, 40)}
    <span class="ims-row-main"><span class="ims-row-name">${esc(nameOf(p))}</span><span class="ims-row-last"><span class="ims-snip">${esc([p.discipline, p.title].filter(Boolean).join(' · ') || 'InhinyeroPH member')}</span></span></span></button>`;

  function renderInbox() {
    const keep = panel.querySelector('.ims-search input');
    const hadFocus = keep && document.activeElement === keep, pos = keep ? keep.selectionStart : 0;
    const q = S.query.trim().toLowerCase();
    const list = q ? S.threads.filter(t => ((t.with.name || '') + ' ' + (t.with.username || '')).toLowerCase().includes(q.replace(/^engr\.?\s*/, ''))) : S.threads;
    let body;
    if (!S.inboxLoaded && !S.inboxErr) body = '<div class="ims-loading"><span></span><span></span><span></span></div>';
    else if (S.inboxErr) body = `<p class="ims-note">${esc(S.inboxErr)}</p>`;
    else if (!S.threads.length && !q) body = `<div class="ims-empty">${ico('chat')}<h3>No messages yet</h3><p>Start a private conversation with one of your connections, or keep notes in a chat with yourself.</p>
      <button type="button" class="ims-btn" data-act="new">New message</button>${me() ? ` <button type="button" class="ims-btn" data-person="${esc(me().username)}">Message yourself</button>` : ''}</div>`;
    else {
      const known = new Set(S.threads.map(t => t.with.username));
      const people = q && S.peopleFor === q ? S.people.filter(p => !known.has(p.username)) : [];
      body = (list.length ? list.map(threadRow).join('') : (q ? '' : '')) +
        (people.length ? `<h3 class="ims-sub">More people</h3>${people.map(personRow).join('')}` : '') +
        (q && !list.length && !people.length ? `<p class="ims-note">No members match “${esc(S.query)}”.</p>` : '');
    }
    panel.innerHTML = head('Connect', { actions: soundBtn() + `<button type="button" class="ims-icon" data-act="newgroup" aria-label="New group chat" title="New group chat (Engineering Circle)">${ico('group')}</button><button type="button" class="ims-icon" data-act="new" aria-label="New message" title="New message">${ico('edit')}</button>` }) +
      `<label class="ims-search">${ico('search')}<input type="search" placeholder="Search by name" aria-label="Search conversations and members" value="${esc(S.query)}" autocomplete="off"></label>
      <div class="ims-list" role="list">${body}</div>`;
    if (hadFocus) { const i = panel.querySelector('.ims-search input'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (_) {} }
  }

  function renderNew() {
    const keep = panel.querySelector('.ims-to input');
    const pos = keep ? keep.selectionStart : null;
    const q = S.query.trim().toLowerCase();
    const results = S.peopleFor === q ? S.people : null;
    const you = selfPerson();
    // Nothing typed: a "Message yourself" shortcut. Typing your name: the search finds you like anyone else.
    const youRow = you && !q
      ? `<button type="button" class="ims-row" data-person="${esc(you.username)}">${avatar(you, 40)}<span class="ims-row-main"><span class="ims-row-name">Message yourself</span><span class="ims-row-last"><span class="ims-snip">Notes, links and files only you can see</span></span></span></button>` : '';
    panel.innerHTML = head('New message', { back: true }) +
      `<label class="ims-to"><span>To:</span><input type="search" placeholder="Type a name" aria-label="Find a member by name" value="${esc(S.query)}" autocomplete="off"></label>
      <div class="ims-list" role="list">${results === null ? '<div class="ims-loading"><span></span><span></span><span></span></div>'
        : youRow + (results.length ? (q ? '' : `<h3 class="ims-sub">Professional Connections</h3>`) + results.map(personRow).join('')
          : q ? `<p class="ims-note">No one matches “${esc(S.query)}”. You can message your connections and yourself.</p>`
          : `<div class="ims-empty">${ico('chat')}<h3>No connections yet</h3><p>To message other members, connect with them first. Find engineers on the Members page and send a connection request.</p><a class="ims-btn" href="#members" data-act="close">Find members</a></div>`)}</div>`;
    const i = panel.querySelector('.ims-to input'); i.focus(); if (pos !== null) try { i.setSelectionRange(pos, pos); } catch (_) {}
  }

  // ---------------------------------------------------------------- group chats
  // Create: a name (optional) and two or more connections. Group details: members, rename, add people, leave.
  const pickRow = p => `<label class="ims-row ims-pick"><input type="checkbox" data-pick="${esc(p.username)}"${S.pick.has(p.username) ? ' checked' : ''}>${avatar(p, 36)}
    <span class="ims-row-main"><span class="ims-row-name">${esc(nameOf(p))}</span><span class="ims-row-last"><span class="ims-snip">${esc([p.discipline, p.title].filter(Boolean).join(' · ') || 'InhinyeroPH member')}</span></span></span></label>`;
  function peopleList(exclude) {
    const q = S.query.trim().toLowerCase(), results = S.peopleFor === q ? S.people.filter(p => !isSelf(p) && (!exclude || !exclude.has(p.username))) : null;
    return results === null ? '<div class="ims-loading"><span></span><span></span><span></span></div>'
      : results.length ? results.map(pickRow).join('')
      : `<p class="ims-note">${q ? `None of your connections match “${esc(S.query)}”.` : 'No connections to add. Connect with engineers in Community first.'}</p>`;
  }
  function keepInput(sel) {
    const i = panel.querySelector(sel);
    return i ? { has: document.activeElement === i, pos: i.selectionStart } : { has: false, pos: null };
  }
  function restoreInput(sel, k) { const i = panel.querySelector(sel); if (i && k.has) { i.focus(); try { i.setSelectionRange(k.pos, k.pos); } catch (_) {} } }
  function renderGroupNew() {
    const kq = keepInput('.ims-to input'), kn = keepInput('.ims-gname');
    panel.innerHTML = head('New group chat', { back: true }) +
      `<div class="ims-gform"><input class="ims-gname" maxlength="60" placeholder="Group name (optional), e.g. Riyadh Electrical Engineers" aria-label="Group name" value="${esc(S.gname)}">
        <p class="ims-note" style="margin:6px 0 0">Choose two or more of your connections. Groups on your plan hold up to ${planLimits().groupSize} people, you included. ${S.pick.size ? `<b>${S.pick.size} selected</b>` : ''}</p></div>
      <label class="ims-to"><span>Add:</span><input type="search" placeholder="Search your connections" aria-label="Search your connections" value="${esc(S.query)}" autocomplete="off"></label>
      <div class="ims-list" role="list">${peopleList()}</div>
      <p class="ims-err"${S.err ? '' : ' hidden'}>${esc(S.err)}</p>
      <div class="ims-gfoot"><button type="button" class="ims-btn" data-act="gcreate"${S.pick.size >= 2 && !S.sending ? '' : ' disabled'}>${S.sending ? 'Creating…' : 'Create group'}</button></div>`;
    restoreInput('.ims-to input', kq); restoreInput('.ims-gname', kn);
  }
  // Who can add people to a group: its admin (the creator, or the longest-standing member if the creator left), or every
  // member when the admin allows it. Each person adds from their own connections.
  const canAdd = g => !!(g && g.group && me() && (g.admin === me().id || g.membersCanAdd));
  const canInvite = t => t.with.group ? canAdd(t.with) : !t.with.gone && !isSelf(t.with) && t.connected !== false && !!t.id;
  function addSetting(g) {
    const admin = (g.members || []).find(m => m.id === g.admin);
    if (me() && g.admin === me().id) return `<label class="ims-setting"><input type="checkbox" data-act="gallow"${g.membersCanAdd ? ' checked' : ''}><span><b>Let all members add people</b><small>Members can add people from their own connections. When this is off, only you can add people.</small></span></label>`;
    return `<p class="ims-note ims-setting-note">${g.membersCanAdd ? 'All members can add people from their connections.' : `Only ${esc(admin ? nameOf(admin) : 'the group admin')} can add people to this group.`}</p>`;
  }
  // From a one-to-one chat: start a new group with that person and the people chosen (the one-to-one chat stays).
  function renderInvite() {
    const t = S.thread, kq = keepInput('.ims-to input'), kn = keepInput('.ims-gname');
    const other = nameOf(t.with);
    panel.innerHTML = head('Add people', { back: true }) +
      `<div class="ims-gform"><p class="ims-note" style="margin:0 0 8px">This starts a new group chat with <b>${esc(other)}</b> and the people you choose. Your chat with ${esc(firstName(t.with))} stays as it is.</p>
        <input class="ims-gname" maxlength="60" placeholder="Group name (optional)" aria-label="Group name" value="${esc(S.gname)}">
        ${S.pick.size ? `<p class="ims-note" style="margin:6px 0 0"><b>${S.pick.size} selected</b></p>` : ''}</div>
      <label class="ims-to"><span>Add:</span><input type="search" placeholder="Search your connections" aria-label="Search your connections" value="${esc(S.query)}" autocomplete="off"></label>
      <div class="ims-list" role="list">${peopleList(new Set([t.with.username]))}</div>
      <p class="ims-err"${S.err ? '' : ' hidden'}>${esc(S.err)}</p>
      <div class="ims-gfoot"><button type="button" class="ims-btn" data-act="icreate"${S.pick.size >= 1 && !S.sending ? '' : ' disabled'}>${S.sending ? 'Creating…' : 'Create group'}</button></div>`;
    restoreInput('.ims-to input', kq); restoreInput('.ims-gname', kn);
  }
  async function createFromChat() {
    const t = S.thread; if (!t || !S.pick.size || S.sending) return;
    S.sending = true; S.err = ''; render();
    try {
      const d = await api('POST', '/api/dm/groups', { name: S.gname.trim(), members: [t.with.username, ...S.pick] });
      S.sending = false; S.pick = new Set(); S.gname = ''; S.query = '';
      S.inboxSince = 0; loadInbox();
      openThread({ id: d.threadId, with: d.with, connected: true });
    } catch (e) { S.sending = false; S.err = e.message; render(); }
  }
  function renderGroupInfo() {
    const t = S.thread, g = t.with, mine = me() ? me().username : '';
    const kq = keepInput('.ims-to input'), kn = keepInput('.ims-gname');
    const members = (g.members || []).map(m => `<div class="ims-row ims-static">${avatar(m, 36)}<span class="ims-row-main"><span class="ims-row-name">${esc(nameOf(m))}${m.username === mine ? ' <small>(you)</small>' : ''}</span>
      <span class="ims-row-last"><span class="ims-snip">${esc([m.discipline, m.title].filter(Boolean).join(' · ') || 'InhinyeroPH member')}</span></span></span>${m.id === g.admin ? '<span class="ims-badge-admin">Admin</span>' : ''}</div>`).join('');
    const inGroup = new Set((g.members || []).map(m => m.username));
    panel.innerHTML = head('Group details', { back: true }) +
      `<div class="ims-gform"><label class="ims-glabel">Group name<span class="ims-grow"><input class="ims-gname" maxlength="60" value="${esc(S.gname)}" placeholder="${esc(g.name)}"><button type="button" class="ims-btn ghost" data-act="grename">Save</button></span></label></div>
      <p class="ims-err"${S.err ? '' : ' hidden'}>${esc(S.err)}</p>
      ${S.ginfoAdd ? `<label class="ims-to"><span>Add:</span><input type="search" placeholder="Search your connections" aria-label="Search your connections" value="${esc(S.query)}" autocomplete="off"></label>
        <div class="ims-list ims-addlist" role="list">${peopleList(inGroup)}</div>
        <div class="ims-gfoot"><button type="button" class="ims-btn ghost" data-act="gaddcancel">Cancel</button><button type="button" class="ims-btn" data-act="gaddsave"${S.pick.size ? '' : ' disabled'}>Add ${S.pick.size || ''}</button></div>`
      : `<div class="ims-list" role="list"><h3 class="ims-sub">${(g.members || []).length} members</h3>${members}</div>
        ${addSetting(g)}
        <div class="ims-gfoot"><button type="button" class="ims-btn ghost danger" data-act="gleave">Leave group</button>${canAdd(g) ? '<button type="button" class="ims-btn" data-act="gadd">Add people</button>' : ''}</div>`}`;
    restoreInput('.ims-to input', kq); restoreInput('.ims-gname', kn);
  }
  async function createGroup() {
    if (S.pick.size < 2 || S.sending) return;
    S.sending = true; S.err = ''; render();
    try {
      const d = await api('POST', '/api/dm/groups', { name: S.gname.trim(), members: [...S.pick] });
      S.sending = false; S.pick = new Set(); S.gname = ''; S.query = '';
      S.inboxSince = 0; loadInbox();
      openThread({ id: d.threadId, with: d.with, connected: true });
    } catch (e) { S.sending = false; S.err = e.message; render(); }
  }
  async function groupAct(kind) {
    const t = S.thread; if (!t || !t.id) return;
    S.err = '';
    try {
      if (kind === 'rename') { const d = await api('PUT', '/api/dm/groups/' + encodeURIComponent(t.id), { name: S.gname.trim() }); t.with = d.with; S.gname = d.with.name; }
      if (kind === 'add') {
        const d = await api('POST', '/api/dm/groups/' + encodeURIComponent(t.id) + '/members', { members: [...S.pick] });
        t.with = d.with; S.pick = new Set(); S.ginfoAdd = false; S.query = '';
        if (S.inviteBack) { S.inviteBack = false; S.view = 'thread'; delete panel.dataset.thread; loadThread(false); }
      }
      if (kind === 'allow') { const d = await api('PUT', '/api/dm/groups/' + encodeURIComponent(t.id), { membersCanAdd: !t.with.membersCanAdd }); t.with = d.with; }
      if (kind === 'leave') {
        if (!(await dlg().confirm('You will stop getting its messages.', { title: 'Leave this group chat?', ok: 'Leave', tone: 'danger' }))) return;
        await api('POST', '/api/dm/groups/' + encodeURIComponent(t.id) + '/leave');
        S.threads = S.threads.filter(x => x.id !== t.id); S.thread = null; S.view = 'inbox'; delete panel.dataset.thread;
        S.inboxSince = 0; render(); loadInbox(); return;
      }
      S.inboxSince = 0; loadInbox(); render();
    } catch (e) { S.err = e.message; render(); }
  }
  async function openThreadId(id) {
    S.open = true; show();
    if (!me()) { render(); return; }
    let t = S.threads.find(x => x.id === id);
    if (!t) { await loadInbox(); t = S.threads.find(x => x.id === id); }
    if (t) openThread(t); else { S.view = 'inbox'; render(); }
    poll();
  }

  function renderThread() {
    const t = S.thread;
    const subtitle = t.with.group ? (t.with.members || []).filter(m => !me() || m.username !== me().username).map(firstName).join(', ') + ' and you' : t.with.gone ? ''
      : isSelf(t.with) ? 'Notes to yourself · only you can see this chat' : [t.with.discipline, t.with.title].filter(Boolean).join(' · ') || 'InhinyeroPH member';
    const old = panel.querySelector('.ims-msgs');
    const atBottom = !old || old.scrollHeight - old.scrollTop - old.clientHeight < 60;
    const prevHeight = old ? old.scrollHeight : 0, prevTop = old ? old.scrollTop : 0;
    const draft = panel.querySelector('.ims-input');
    const draftText = draft ? draft.value : (t.draft || ''), hadFocus = draft && document.activeElement === draft;
    const sig = (t.with.group ? `${t.with.name}|${(t.with.members || []).length}` : '') + '|' + canInvite(t) + (isPinned(t) ? ':pin' : '');
    if (!panel.querySelector('.ims-thread') || panel.dataset.thread !== (t.id || 'new:' + t.with.username) || panel.dataset.sig !== sig) {
      panel.dataset.sig = sig;
      panel.dataset.thread = t.id || 'new:' + t.with.username;
      panel.innerHTML = `<div class="ims-thread"><header class="ims-head ims-thead">
        <button type="button" class="ims-icon" data-act="back" aria-label="Back to chats">${ico('back')}</button>
        ${faceOf(t.with, 36)}<div class="ims-who"><strong>${esc(nameOf(t.with))}</strong><span>${esc(subtitle)}</span></div>
        <div class="ims-head-actions">${canInvite(t) ? `<button type="button" class="ims-icon" data-act="invite" aria-label="Add people" title="${t.with.group ? 'Add people to this group' : 'Add people (starts a group chat)'}">${ico('addperson')}</button>` : ''}${t.with.group ? `<button type="button" class="ims-icon" data-act="ginfo" aria-label="Group details" title="Group details">${ico('info')}</button>` : ''}${t.id ? `<button type="button" class="ims-icon ims-headpin${isPinned(t) ? ' on' : ''}" data-pinthread="${esc(t.id)}" data-on="${isPinned(t) ? '0' : '1'}" aria-pressed="${isPinned(t)}" aria-label="${isPinned(t) ? 'Unpin chat' : 'Pin chat'}" title="${isPinned(t) ? 'Unpin chat' : 'Pin chat to the top of your list'}">${ico('pin')}</button>` : ''}${t.id ? `<button type="button" class="ims-icon" data-act="delthread" aria-label="Delete conversation" title="Delete conversation">${ico('trash')}</button>` : ''}<button type="button" class="ims-icon" data-act="close" aria-label="Close messages">${ico('close')}</button></div></header>
        <div class="ims-pinbar" hidden></div>
        <div class="ims-msgs" role="log" aria-live="polite" aria-label="Conversation with ${esc(nameOf(t.with))}"></div>
        <p class="ims-err" hidden></p>
        <div class="ims-emoji" hidden role="dialog" aria-label="Choose an emoji">${EMOJI.map(([g, list]) => `<p>${g}</p><div>${list.split(' ').map(x => `<button type="button" data-emoji="${x}" aria-label="${x}">${x}</button>`).join('')}</div>`).join('')}</div>
        <div class="ims-editbar" hidden><span>${ico('edit')} Editing message. Saving sends it again.</span><button type="button" data-act="editcancel">Cancel</button></div>
        <div class="ims-replybar" hidden></div>
        <div class="ims-tray" hidden></div>
        <form class="ims-compose"><button type="button" class="ims-icon ims-attach-btn" data-act="attach" aria-label="Send a photo, video or file" title="Photo, video or file">${ico('attach')}</button><input type="file" class="ims-file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/webm,video/quicktime,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.dwg,.dxf,.apk" hidden>${CAN_SNAP ? `<button type="button" class="ims-icon ims-cam-btn" data-act="camera" aria-label="Take a photo" title="Take a photo">${ico('camera')}</button><input type="file" class="ims-file ims-cam" accept="image/*" capture="environment" hidden>` : ''}<button type="button" class="ims-icon ims-emoji-btn" data-act="emoji" aria-label="Add an emoji" aria-expanded="false">${ico('smile')}</button><button type="button" class="ims-icon ims-mic-btn" data-act="record" aria-label="Record a voice message" title="Voice message">${ico('mic')}</button><textarea class="ims-input" rows="1" maxlength="2000" placeholder="Aa" aria-label="Write a message"></textarea>
        <button type="submit" class="ims-send" aria-label="Send" disabled>${ico('send')}</button>${isSelf(t.with) ? '' : `<button type="button" class="ims-icon ims-buzz" data-act="buzz" aria-label="Send a Psst!" title="Psst! Get their attention">${ico('buzz')}</button>`}</form></div>`;
      const ta = panel.querySelector('.ims-input'); ta.value = draftText; grow(ta); panel.querySelector('.ims-send').disabled = !canSend(t, ta);
      if (t.with.gone) { ta.disabled = true; ta.placeholder = 'This member is no longer on InhinyeroPH'; }
      setTimeout(() => ta.focus(), 0);
    } else if (hadFocus) { /* keep focus and caret where they are */ }
    const box = panel.querySelector('.ims-msgs');
    // Keep the photos and videos already on screen, so a video that is playing does not restart when the list redraws.
    const KEEP = '.ims-media video, .ims-media img, .ims-voice';
    const keyOf = el => el.dataset.src || el.getAttribute('src');
    const keep = new Map([...box.querySelectorAll(KEEP)].map(el => [keyOf(el), el]));
    box.innerHTML = messagesHtml(t);
    if (keep.size) box.querySelectorAll(KEEP).forEach(el => { const old = keep.get(keyOf(el)); if (old && old.className === el.className) el.replaceWith(old); });
    if (t.loadingOlder === 'done') { box.scrollTop = box.scrollHeight - prevHeight + prevTop; t.loadingOlder = false; }
    else if (atBottom || t.stick) { box.scrollTop = box.scrollHeight; t.stick = false; }
    else box.scrollTop = prevTop;
    const err = panel.querySelector('.ims-err'); err.hidden = !S.err; err.textContent = S.err;
    const pb = panel.querySelector('.ims-pinbar'); if (pb) { const h = pinbarHtml(t); pb.hidden = !h; pb.innerHTML = h; }
    const sub = panel.querySelector('.ims-who span'), tl = typingLine(t, t.typing);
    if (sub) { sub.textContent = tl || subtitle; sub.classList.toggle('ims-typing-snip', !!tl); }
    if (F && !fwdEl.isConnected) panel.appendChild(fwdEl);
    if (L && !t.messages.has(L.id)) { L = null; lpEl.remove(); }
    if (L && !lpEl.isConnected) panel.appendChild(lpEl);
    trayRender(t);
    gate(t);
  }

  // Not connected (any more): the conversation stays readable, but sending waits for a connection.
  function gate(t) {
    const ta = panel.querySelector('.ims-input'), send = panel.querySelector('.ims-send'), compose = panel.querySelector('.ims-compose');
    if (!ta || !compose) return;
    let bar = panel.querySelector('.ims-gate');
    if (t.connected === false && !t.with.gone && !t.with.group) {
      const st = window.IPH_CONNECT ? window.IPH_CONNECT.status(t.with.username) : 'none';
      const btn = st === 'out' ? '<button type="button" class="ims-btn ghost" disabled>Request sent</button>'
        : st === 'in' ? '<button type="button" class="ims-btn" data-act="conn-accept">Accept request</button>'
        : '<button type="button" class="ims-btn" data-act="conn-request">Connect</button>';
      if (!bar) { bar = document.createElement('div'); bar.className = 'ims-gate'; compose.before(bar); }
      bar.innerHTML = `<p>${st === 'out' ? 'Your connection request is waiting.' : st === 'in' ? `${esc(nameOf(t.with))} wants to connect.` : 'You are not connected.'} You can message ${esc(nameOf(t.with))} once you are connected.</p>${btn}`;
      ta.disabled = true; ta.placeholder = 'Connect to send messages'; send.disabled = true;
    } else {
      if (bar) bar.remove();
      if (ta.disabled && !t.with.gone) { ta.disabled = false; ta.placeholder = 'Aa'; send.disabled = !canSend(t, ta); }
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

  function noticeText(t, m) {
    const who = m.mine ? 'You' : t.with.group ? nameOf((t.with.members || []).find(x => x.id === m.sender) || { username: 'A member' }) : nameOf(t.with);
    return who + ' ' + m.body;
  }
  function messagesHtml(t) {
    const list = [...t.messages.values()].sort((a, b) => a.created - b.created);
    if (!list.length) {
      if (t.with.group && !t.loading) return `<div class="ims-intro">${groupAvatar(t.with, 72)}<strong>${esc(nameOf(t.with))}</strong><span>${esc((t.with.members || []).length + ' members')}</span><p>Say hello to the group.</p></div>`;
      return t.loading ? '<div class="ims-loading"><span></span><span></span><span></span></div>'
        : `<div class="ims-intro">${avatar(t.with, 72)}<strong>${esc(nameOf(t.with))}</strong><span>${esc([t.with.discipline, t.with.title].filter(Boolean).join(' · ') || 'InhinyeroPH member')}</span><p>${isSelf(t.with) ? 'Keep notes, links and files here. Only you can see this chat.' : 'Say hello and start the conversation.'}</p></div>`;
    }
    let html = t.more ? `<button type="button" class="ims-older" data-act="older">${t.loadingOlder ? 'Loading…' : 'Load earlier messages'}</button>` : '';
    const lastMine = [...list].reverse().find(m => m.mine && !m.notice && !m.pending && !m.failed);
    // Seen marks (like Messenger): each other person's small photo sits under the latest message they have read.
    // Nothing is shown for a message the reader sent themselves (they replied, so they have obviously seen it).
    const readers = t.with.group
      ? (t.reads || []).map(r => ({ p: (t.with.members || []).find(x => x.id === r.id), at: r.at })).filter(r => r.p)
      : (t.theirRead ? [{ p: t.with, at: t.theirRead }] : []);
    const seenOn = new Map();
    const sent = list.filter(m => !m.notice && !m.pending && !m.failed && !String(m.id).startsWith('tmp'));
    for (const r of readers) {
      let hit = null;
      for (const m of sent) if (m.created <= r.at) hit = m;
      if (!hit || (!hit.mine && (!t.with.group || hit.sender === r.p.id))) continue;
      if (!seenOn.has(hit.id)) seenOn.set(hit.id, []);
      seenOn.get(hit.id).push(r.p);
    }
    for (let i = 0; i < list.length; i++) {
      const m = list[i], prev = list[i - 1], next = list[i + 1];
      if (!prev || m.created - prev.created > 15 * 60 * 1000 || !sameDay(m.created, prev.created)) html += `<div class="ims-day">${esc(dayLabel(m.created))}</div>`;
      if (m.notice) { html += isBuzz(m) ? `<div class="ims-notice ims-buzzline" title="${esc(fullTime(m.created))}">${ico('buzz')}<span>${esc(noticeText(t, m))}</span></div>`
        : `<div class="ims-notice" title="${esc(fullTime(m.created))}">${esc(noticeText(t, m))}</div>`; continue; }
      const same = (a, b) => a.mine === b.mine && (!t.with.group || a.sender === b.sender);
      const joinPrev = prev && same(prev, m) && m.created - prev.created < 5 * 60 * 1000 && !(m.created - prev.created > 3600000);
      const joinNext = next && same(next, m) && next.created - m.created < 5 * 60 * 1000;
      const from = t.with.group && !m.mine ? (t.with.members || []).find(x => x.id === m.sender) || { username: '', gone: true } : t.with;
      if (t.with.group && !m.mine && !joinPrev) html += `<div class="ims-from">${esc(from.gone ? 'Former member' : nameOf(from))}</div>`;
      const cls = ['ims-msg', m.mine ? 'mine' : 'theirs', m.media && !m.deleted ? 'has-media' : '', joinPrev ? 'jp' : '', joinNext ? 'jn' : '', m.deleted ? 'removed' : '', m.pending ? 'pending' : '', m.failed ? 'failed' : ''].filter(Boolean).join(' ');
      const bubble = m.deleted ? `<span class="ims-bubble">${m.mine ? 'You removed a message' : 'Message removed'}</span>`
        : m.media ? `<span class="ims-stack">${mediaHtml(m)}${m.body ? `<span class="ims-bubble">${richText(m.body, t)}</span>` : ''}</span>`
        : `<span class="ims-bubble">${richText(m.body, t)}</span>`;
      const real = !m.pending && !m.failed && !String(m.id).startsWith('tmp');
      if (m.reply && !m.deleted) html += replyQuote(t, m, from);
      if (m.forwarded && !m.deleted) html += `<div class="ims-fwdlabel ${m.mine ? 'mine' : 'theirs'}">${ico('forward')}${esc(m.mine ? 'You' : firstName(from))} forwarded a message</div>`;
      // React stays in view; everything else is in the "More" menu: Reply, Forward, Pin, Edit, Delete.
      const menu = real && S.menuFor === m.id ? `<div class="ims-mmenu" role="menu">`
          + (!m.deleted && !t.with.gone ? `<button type="button" role="menuitem" data-reply="${esc(m.id)}">${ico('reply')}<span>Reply</span></button>` : '')
          + (!m.deleted ? `<button type="button" role="menuitem" data-forward="${esc(m.id)}">${ico('forward')}<span>Forward</span></button>` : '')
          + (!m.deleted && !t.with.gone ? `<button type="button" role="menuitem" data-pin="${esc(m.id)}" data-on="${m.pinned ? '0' : '1'}">${ico('pin')}<span>${m.pinned ? 'Unpin' : 'Pin'}</span></button>` : '')
          + (m.mine && !m.deleted && !m.media ? `<button type="button" role="menuitem" data-edit="${esc(m.id)}">${ico('edit')}<span>Edit</span></button>` : '')
          + `<button type="button" role="menuitem" data-unsend="${esc(m.id)}">${ico('trash')}<span>Delete</span></button></div>` : '';
      const tools = real
        ? `<span class="ims-morewrap"><button type="button" class="ims-unsend ims-morebtn" data-mmore="${esc(m.id)}" aria-label="More" title="More" aria-haspopup="menu" aria-expanded="${S.menuFor === m.id}">${ico('more')}</button>${menu}</span>` : '';
      const av = !m.mine ? (joinNext ? '<span class="ims-av-gap"></span>' : avatar(from, 28)) : '';
      const canReact = !m.deleted && !m.pending && !m.failed && !String(m.id).startsWith('tmp');
      const rbtn = canReact ? `<button type="button" class="ims-reactbtn" data-reactbtn="${esc(m.id)}" aria-label="React to message" title="React" aria-expanded="${S.reactFor === m.id}">${ico('smile')}</button>` : '';
      const rbar = canReact && S.reactFor === m.id ? `<div class="ims-rbar" role="dialog" aria-label="Choose a reaction">${QUICK_REACT.map(x => `<button type="button" data-rx-pick="${x}" aria-label="React with ${x}"${(m.reactions || []).some(r => r.mine && r.e === x) ? ' class="on"' : ''}>${x}</button>`).join('')}<button type="button" class="ims-rmore" data-act="reactmore" aria-label="More emoji" title="More emoji">+</button></div>` : '';
      html += `<div class="${cls}${S.menuFor === m.id ? ' menu-open' : ''}" data-mid="${esc(m.id)}"${L && L.id === m.id ? ' data-lp="1"' : ''} data-when="${esc(fullTime(m.created))}">${av}${m.mine ? rbtn + tools + bubble : bubble + rbtn + tools}${rbar}</div>`;
      if (S.timeFor === m.id) html += `<div class="ims-edited ims-when ${m.mine ? 'mine' : 'theirs'}">${esc(fullTime(m.created))}</div>`;
      if (m.pinned) html += `<div class="ims-edited ims-pinned ${m.mine ? 'mine' : 'theirs'}">${ico('pin')}Pinned</div>`;
      if (!m.deleted && (m.reactions || []).length) {
        html += `<div class="ims-rx ${m.mine ? 'mine' : 'theirs'}">${m.reactions.map(r => `<button type="button" class="${r.mine ? 'on' : ''}" data-rx="${esc(m.id)}" data-e="${esc(r.e)}" title="${esc(reactWho(t, r))}" aria-label="${esc(r.e + ' ' + r.n + (r.mine ? ', including you. Select to remove yours' : ''))}">${esc(r.e)}${r.n > 1 ? `<span>${r.n}</span>` : ''}</button>`).join('')}</div>`;
      }
      if (m.edited) html += `<div class="ims-edited ${m.mine ? 'mine' : 'theirs'}">Edited</div>`;
      if (m.failed) html += `<div class="ims-status fail">Not sent. <button type="button" data-retry="${esc(m.id)}">Try again</button></div>`;
      const seen = seenOn.get(m.id);
      if (seen) {
        const who = seen.map(p => nameOf(p)).join(', '), extra = seen.length > 6 ? seen.length - 5 : 0;
        html += `<div class="ims-seen" role="img" aria-label="${esc('Seen by ' + who)}" title="${esc('Seen by ' + who)}">${(extra ? seen.slice(0, 5) : seen).map(p => avatar(p, 16)).join('')}${extra ? `<span class="ims-seen-more">+${extra}</span>` : ''}</div>`;
      } else if (lastMine && m.id === lastMine.id && !list.slice(i + 1).some(x => !x.mine)) {
        html += `<div class="ims-status">Sent</div>`;
      }
    }
    // "Typing…": three moving dots in a bubble from whoever is typing (their photo beside it, their name in a group).
    const typing = typists(t, t.typing);
    if (typing.length) {
      const names = typing.map(firstName);
      html += `<div class="ims-typing-row">${t.with.group ? `<div class="ims-from">${esc(names.length > 2 ? names.length + ' people are typing' : names.join(' and ') + (names.length > 1 ? ' are' : ' is') + ' typing')}</div>` : ''}
        <div class="ims-msg theirs ims-typing" aria-label="${esc(names.join(', ') + ' typing')}">${avatar(typing[0], 28)}<span class="ims-bubble ims-dots"><i></i><i></i><i></i></span></div></div>`;
    }
    return html;
  }

  // ---------------------------------------------------------------- pinned messages
  // A bar under the conversation's header shows the latest pin; selecting it shows that message. With more than one,
  // "N pinned" lists them all, each with Unpin.
  function pinbarHtml(t) {
    const pins = t.pins || [];
    if (!pins.length) return '';
    const p = pins[0], who = personById(t, p.sender), name = who ? nameOf(who) : 'You';
    const list = S.pinsOpen ? `<div class="ims-pinlist" role="list">${pins.map(x => { const w = personById(t, x.sender);
      return `<div class="ims-pinrow" role="listitem"><button type="button" class="ims-pinjump" data-jump="${esc(x.id)}"><b>${esc(w ? nameOf(w) : 'You')}</b><span>${esc(quoteText({ body: x.body, media: x.media }).slice(0, 120))}</span></button>
        <button type="button" class="ims-icon" data-pin="${esc(x.id)}" data-on="0" aria-label="Unpin" title="Unpin">${ico('close')}</button></div>`; }).join('')}</div>` : '';
    return `<div class="ims-pinmain">${ico('pin')}<button type="button" class="ims-pinjump" data-jump="${esc(p.id)}"><b>Pinned · ${esc(name)}</b><span>${esc(quoteText({ body: p.body, media: p.media }).slice(0, 120))}</span></button>
      ${pins.length > 1 ? `<button type="button" class="ims-pincount" data-act="pins" aria-expanded="${!!S.pinsOpen}">${pins.length} pinned</button>` : `<button type="button" class="ims-icon" data-pin="${esc(p.id)}" data-on="0" aria-label="Unpin" title="Unpin">${ico('close')}</button>`}</div>${list}`;
  }
  async function pinMessage(id, on) {
    const t = S.thread; if (!t) return;
    S.menuFor = null;
    try {
      const d = await api('POST', `/api/dm/messages/${encodeURIComponent(id)}/pin`, { pin: on });
      if (S.thread !== t) return;
      t.pins = d.pins || []; const m = t.messages.get(id); if (m) m.pinned = on;
      if (!t.pins.length) S.pinsOpen = false;
      render(); loadThread(false);
    } catch (e) { S.err = e.message; render(); }
  }

  // ---------------------------------------------------------------- long press on a message (like Messenger)
  // Holding a message (or right-clicking it) opens a sheet: the quick reactions on top, then Reply, Forward, Copy,
  // Pin and Delete. Anything more (Edit, the date and time) is under "More", so the row never gets too long.
  let L = null, lpTimer = 0, lpStart = null, lpSuppress = 0;
  const LP_SHOWN = 5;
  const lpEl = document.createElement('div'); lpEl.className = 'ims-lp'; lpEl.setAttribute('role', 'dialog'); lpEl.setAttribute('aria-label', 'Message actions');
  function lpActions(t, m) {
    const main = [
      !m.deleted && !t.with.gone && { k: 'reply', icon: 'reply', label: 'Reply' },
      !m.deleted && { k: 'forward', icon: 'forward', label: 'Forward' },
      !m.deleted && m.body && { k: 'copy', icon: 'copy', label: 'Copy' },
      !m.deleted && !t.with.gone && { k: 'pin', icon: 'pin', label: m.pinned ? 'Unpin' : 'Pin' },
      { k: 'delete', icon: 'trash', label: 'Delete', danger: true },
    ].filter(Boolean);
    const extra = [
      m.mine && !m.deleted && !m.media && { k: 'edit', icon: 'edit', label: 'Edit' },
      { k: 'time', icon: 'info', label: S.timeFor === m.id ? 'Hide time' : 'Date and time' },
    ].filter(Boolean);
    // The main actions stay in the row (at most five); the rest are under "More".
    return { row: main.slice(0, LP_SHOWN), more: [...main.slice(LP_SHOWN), ...extra] };
  }
  function openLongPress(id) {
    const t = S.thread, m = t && t.messages.get(id);
    if (!m || m.notice || m.pending || m.failed || String(m.id).startsWith('tmp')) return;
    if (L && L.id === id) return;
    S.menuFor = null; S.reactFor = null; toggleEmoji(false);
    L = { id, more: false, at: Date.now() };
    try { navigator.vibrate && navigator.vibrate(12); } catch (_) {}
    lpRender(); panel.appendChild(lpEl); render();
    setTimeout(() => lpEl.querySelector('button')?.focus({ preventScroll: true }), 0);
  }
  function closeLongPress() { if (!L) return; L = null; lpEl.remove(); render(); }
  function lpRender() {
    const t = S.thread, m = L && t && t.messages.get(L.id);
    if (!m) { closeLongPress(); return; }
    const { row, more } = lpActions(t, m);
    const btn = a => `<button type="button" data-lp-act="${a.k}" class="${a.danger ? 'danger' : ''}">${ico(a.icon)}<span>${esc(a.label)}</span></button>`;
    const canReact = !m.deleted;
    const what = m.deleted ? (m.mine ? 'You removed a message' : 'Message removed') : !m.body && m.media && m.media.name ? m.media.name : quoteText({ body: m.body, media: m.media && m.media.kind });
    lpEl.innerHTML = `<div class="ims-lp-box">
      <p class="ims-lp-what">${esc(String(what).slice(0, 140))}</p>
      ${canReact ? `<div class="ims-lp-rx" role="group" aria-label="React">${QUICK_REACT.map(x => `<button type="button" data-lp-rx="${x}" aria-label="React with ${x}"${(m.reactions || []).some(r => r.mine && r.e === x) ? ' class="on"' : ''}>${x}</button>`).join('')}<button type="button" class="ims-lp-plus" data-lp-act="emoji" aria-label="More emoji" title="More emoji">+</button></div>` : ''}
      ${L.more
        ? `<div class="ims-lp-list" role="menu">${more.map(btn).join('')}<button type="button" data-lp-act="less">${ico('back')}<span>Back</span></button></div>`
        : `<div class="ims-lp-acts" role="menu">${row.map(btn).join('')}${more.length ? `<button type="button" data-lp-act="more">${ico('more')}<span>More</span></button>` : ''}</div>`}
    </div>`;
  }
  async function copyMessage(m) {
    const text = String(m.body || '');
    try { await navigator.clipboard.writeText(text); }
    catch (_) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (__) {} ta.remove();
    }
    flashNote('Copied');
  }
  function flashNote(text) {
    const n = document.createElement('div'); n.className = 'ims-toastnote'; n.setAttribute('role', 'status'); n.textContent = text;
    panel.appendChild(n); setTimeout(() => n.remove(), 1400);
  }
  lpEl.addEventListener('click', e => {
    e.stopPropagation();
    if (e.target === lpEl) { if (L && Date.now() - L.at > 500) closeLongPress(); return; }
    const t = S.thread, id = L && L.id, m = t && id && t.messages.get(id);
    if (!m) { closeLongPress(); return; }
    const rx = e.target.closest('[data-lp-rx]');
    if (rx) { L = null; lpEl.remove(); react(id, rx.dataset.lpRx); return; }
    const a = e.target.closest('[data-lp-act]'); if (!a) return;
    const k = a.dataset.lpAct;
    if (k === 'more' || k === 'less') { L.more = k === 'more'; lpRender(); lpEl.querySelector('button[data-lp-act]')?.focus(); return; }
    L = null; lpEl.remove();
    if (k === 'emoji') { S.reactFor = id; S.reactPick = true; render(); toggleEmoji(true); panel.querySelector('.ims-emoji button')?.focus(); return; }
    if (k === 'reply') { render(); startReply(id); return; }
    if (k === 'forward') { render(); openForward(id); return; }
    if (k === 'copy') { render(); copyMessage(m); return; }
    if (k === 'pin') { render(); pinMessage(id, !m.pinned); return; }
    if (k === 'delete') { render(); if (S.editing === id) stopEdit(true); unsend(id); return; }
    if (k === 'edit') { render(); startEdit(id); return; }
    if (k === 'time') { S.timeFor = S.timeFor === id ? null : id; render(); return; }
  });
  lpEl.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closeLongPress(); });
  // Holding a message for half a second opens the sheet; moving the finger or letting go first does not.
  // Phones differ in what they report during a hold, so:
  // - touch events and pointer events both start the hold (whichever comes first), and only real movement
  //   (more than 12 px) or lifting the finger stops it;
  // - "pointercancel" is ignored: a phone sends it when it sees a long press itself, which is just what we want;
  // - the chat's own refresh (every 2 s, which can scroll the list) does not stop it;
  // - the phone's own long-press menu ("contextmenu") opens the sheet too.
  const lpTarget = e => e.target && e.target.closest && e.target.closest('.ims-msg[data-mid]:not(.ims-typing) :is(.ims-bubble, .ims-stack)');
  const lpCancel = () => { clearTimeout(lpTimer); lpTimer = 0; lpStart = null; };
  const lpPoint = e => (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
  function lpBegin(e) {
    const b = lpTarget(e); if (!b) return;
    if (e.touches && e.touches.length > 1) { lpCancel(); return; }
    // A phone sends the rest of this touch to the element it started on, even once the messages are redrawn and that
    // element is no longer in the page: listen there too. (Phones send pointerdown and touchstart in either order.)
    if (e.type === 'touchstart' && e.target && e.target.addEventListener) {
      const el = e.target, off = () => { el.removeEventListener('touchmove', lpMove); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
      const end = ev => { off(); if (!el.isConnected) lpEnd(ev); };
      el.addEventListener('touchmove', lpMove, { passive: true });
      el.addEventListener('touchend', end, { passive: true });
      el.addEventListener('touchcancel', end, { passive: true });
    }
    if (lpTimer) return;   // touchstart and pointerdown for the same finger
    const id = b.closest('.ims-msg').dataset.mid, pt = lpPoint(e);
    lpStart = { x: pt.clientX, y: pt.clientY, id, opened: false };
    lpTimer = setTimeout(() => { lpTimer = 0; if (!lpStart) return; lpStart.opened = true; lpSuppress = Date.now() + 2500; openLongPress(id); }, 480);   // until the finger lifts (lpEnd), at most 2.5 s
  }
  function lpMove(e) {
    if (!lpStart || lpStart.opened) return;
    const pt = lpPoint(e);
    if (Math.hypot(pt.clientX - lpStart.x, pt.clientY - lpStart.y) > 12) lpCancel();
  }
  function lpEnd() {
    // Lifting the finger after the sheet opened: the tap that follows must not close it or act on the message.
    if (lpStart && lpStart.opened) lpSuppress = Date.now() + 450;
    lpCancel();
  }
  panel.addEventListener('touchstart', lpBegin, { passive: true });
  // Moving and lifting are heard on the whole page: opening the sheet redraws the messages, and a phone keeps sending
  // the rest of a touch to the bubble it started on even after that bubble is replaced (so it no longer reaches panel).
  document.addEventListener('touchmove', lpMove, { passive: true, capture: true });
  document.addEventListener('touchend', lpEnd, { passive: true, capture: true });
  document.addEventListener('touchcancel', () => { if (lpStart && lpStart.opened) lpEnd(); }, { passive: true, capture: true });
  panel.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; lpBegin(e); });
  document.addEventListener('pointermove', lpMove, true);
  document.addEventListener('pointerup', lpEnd, true);
  // Right-click on a computer, or the phone's own long press, opens the same sheet (and keeps the phone's menu away).
  panel.addEventListener('contextmenu', e => {
    const b = lpTarget(e); if (!b) return;
    const touch = e.pointerType === 'touch' || (lpStart && !lpStart.opened) || matchMedia('(hover: none), (pointer: coarse)').matches;
    if (!touch && window.getSelection && String(window.getSelection())) return; // keep the browser's Copy for a selection
    e.preventDefault();
    const id = b.closest('.ims-msg').dataset.mid;
    // A finger still down: block taps until it lifts (lpEnd). A right-click: only the click that may follow it.
    if (lpStart) lpStart.opened = true;
    clearTimeout(lpTimer); lpTimer = 0;
    lpSuppress = Date.now() + (lpStart ? 2500 : 300);
    openLongPress(id);
  });
  // The tap that ends a long press does not also count as a tap: not on the message, and not on the sheet's background.
  panel.addEventListener('click', e => { if (Date.now() < lpSuppress) { e.stopPropagation(); e.preventDefault(); } }, true);

  // ---------------------------------------------------------------- forward (like Messenger)
  // A dialog over the conversation lists your chats and connections, with a search; each has its own Send button that
  // turns to "Sent". The copy is marked "Forwarded" (worker: POST /api/dm/messages with forward).
  let F = null;
  const fwdEl = document.createElement('div'); fwdEl.className = 'ims-fwd'; fwdEl.setAttribute('role', 'dialog'); fwdEl.setAttribute('aria-label', 'Forward message');
  function openForward(id) {
    const t = S.thread, m = t && t.messages.get(id); if (!m || m.deleted) return;
    F = { id, q: '', people: [], sent: new Map(), seq: 0 };
    const what = quoteText({ body: m.body, media: m.media && m.media.kind });
    fwdEl.innerHTML = `<div class="ims-fwd-box"><header><h3>Forward</h3><button type="button" class="ims-icon" data-fwd-close aria-label="Close">${ico('close')}</button></header>
      <p class="ims-fwd-what">${ico('forward')}<span>${esc(what.slice(0, 120))}</span></p>
      <label class="ims-fwd-search">${ico('search')}<input class="ims-fwd-q" type="text" placeholder="Find a person or group" aria-label="Find a person or group" autocomplete="off"></label>
      <div class="ims-fwd-list" role="list"></div></div>`;
    panel.appendChild(fwdEl);
    if (!S.inboxLoaded) loadInbox().then(fwdRender);
    fwdFind(); fwdRender();
    setTimeout(() => fwdEl.querySelector('.ims-fwd-q').focus(), 0);
  }
  function closeForward() { F = null; fwdEl.remove(); const ta = panel.querySelector('.ims-input'); if (ta) ta.focus(); }
  async function fwdFind() {
    if (!F) return;
    const seq = ++F.seq, q = F.q.trim();
    try { const d = await api('GET', '/api/dm/people' + (q ? '?q=' + encodeURIComponent(q) : '')); if (F && seq === F.seq) { F.people = d.people || []; fwdRender(); } } catch (_) {}
  }
  function fwdRender() {
    if (!F) return;
    const q = F.q.trim().toLowerCase(), match = w => !q || nameOf(w).toLowerCase().includes(q) || String(w.username || '').includes(q);
    const chats = S.threads.filter(t => t.with && !t.with.gone && match(t.with)).slice(0, 12);
    const inChats = new Set(chats.filter(t => !t.with.group).map(t => t.with.username));
    const people = F.people.filter(p => !inChats.has(p.username) && !S.threads.some(t => !t.with.group && t.with.username === p.username && !match(t.with)));
    const row = (key, w, sub) => { const st = F.sent.get(key);
      return `<div class="ims-fwd-row" role="listitem">${faceOf(w, 36)}<span class="ims-fwd-name"><b>${esc(nameOf(w))}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
        <button type="button" class="ims-btn${st === 'sent' ? ' ghost' : ''}" data-fwd-send="${esc(key)}"${st ? ' disabled' : ''}>${st === 'sent' ? 'Sent' : st === 'sending' ? 'Sending…' : 'Send'}</button></div>`
        + (st && st !== 'sent' && st !== 'sending' ? `<p class="ims-fwd-err">${esc(st)}</p>` : ''); };
    const html = (chats.length ? '<p class="ims-fwd-h">Chats</p>' + chats.map(t => row('t:' + t.id, t.with, t.with.group ? (t.with.members || []).length + ' members' : '')).join('') : '')
      + (people.length ? '<p class="ims-fwd-h">Connections</p>' + people.map(p => row('u:' + p.username, p, p.discipline || '')).join('') : '');
    fwdEl.querySelector('.ims-fwd-list').innerHTML = html || `<p class="ims-fwd-empty">${q ? 'No chats or connections match.' : 'No chats or connections yet.'}</p>`;
  }
  async function fwdSend(key) {
    if (!F || F.sent.get(key)) return;
    const f = F; f.sent.set(key, 'sending'); fwdRender();
    const target = key.startsWith('t:') ? { threadId: key.slice(2) } : { to: key.slice(2) };
    try {
      const d = await api('POST', '/api/dm/messages', { ...target, forward: f.id });
      f.sent.set(key, 'sent');
      if (S.thread && S.thread.id && d.threadId === S.thread.id) loadThread(false);
      loadInbox();
    } catch (e) { f.sent.set(key, e.message || 'Could not send.'); setTimeout(() => { if (f.sent.get(key) !== 'sent') { f.sent.delete(key); if (F === f) fwdRender(); } }, 4000); }
    if (F === f) fwdRender();
  }
  fwdEl.addEventListener('click', e => {
    e.stopPropagation();
    if (e.target === fwdEl || e.target.closest('[data-fwd-close]')) { closeForward(); return; }
    const b = e.target.closest('[data-fwd-send]'); if (b) fwdSend(b.dataset.fwdSend);
  });
  let fwdTimer = 0;
  fwdEl.addEventListener('input', e => { e.stopPropagation(); if (!F || !e.target.matches('.ims-fwd-q')) return; F.q = e.target.value; fwdRender(); clearTimeout(fwdTimer); fwdTimer = setTimeout(fwdFind, 250); });
  fwdEl.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closeForward(); });

  // ---------------------------------------------------------------- typing
  // While the member types, the server hears about it at most every 2 s; clearing the box or sending stops it.
  let typingAt = 0, typingThread = '';
  function typingPing(ta) {
    const t = S.thread; if (!t || !t.id || t.with.gone) return;
    const has = !!ta.value.trim(), now = Date.now();
    if (has && (now - typingAt > 2000 || typingThread !== t.id)) { typingAt = now; typingThread = t.id; api('POST', '/api/dm/typing', { threadId: t.id }).catch(() => {}); }
    else if (!has && typingAt) typingStop();
  }
  function typingStop(sent) {
    if (!typingAt || !typingThread) return;
    const id = typingThread; typingAt = 0; typingThread = '';
    if (!sent) api('POST', '/api/dm/typing', { threadId: id, stop: true }).catch(() => {});
  }

  // ---------------------------------------------------------------- message time
  // Pointing at a message shows its full date and time beside it (like Messenger); tapping it shows the time under it.
  const tip = document.createElement('div'); tip.className = 'ims-tip'; tip.hidden = true; panel.appendChild(tip);
  let tipTimer = 0;
  panel.addEventListener('mouseover', e => {
    const b = e.target.closest && e.target.closest('.ims-msg[data-when] .ims-bubble, .ims-msg[data-when] .ims-media');
    if (!b) return;
    const row = b.closest('.ims-msg');
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => {
      if (!row.isConnected) return;
      if (!tip.isConnected) panel.appendChild(tip);   // the panel redraws its contents; put the tooltip back
      tip.textContent = row.dataset.when; tip.hidden = false;
      const r = b.getBoundingClientRect(), pr = panel.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      let x = row.classList.contains('mine') ? r.left - pr.left - w - 8 : r.right - pr.left + 8;
      if (x < 6 || x + w > pr.width - 6) x = Math.min(Math.max(6, r.left - pr.left + (r.width - w) / 2), pr.width - w - 6);
      const y = (x === r.left - pr.left - w - 8 || x === r.right - pr.left + 8) ? r.top - pr.top + (r.height - h) / 2 : r.top - pr.top - h - 6;
      tip.style.left = x + 'px'; tip.style.top = Math.max(4, y) + 'px';
    }, 350);
  });
  panel.addEventListener('mouseout', e => {
    const b = e.target.closest && e.target.closest('.ims-bubble, .ims-media');
    if (!b || (e.relatedTarget && b.contains(e.relatedTarget))) return;
    clearTimeout(tipTimer); tip.hidden = true;
  });
  panel.addEventListener('scroll', () => { clearTimeout(tipTimer); tip.hidden = true; }, true);

  // ---------------------------------------------------------------- replies (like Messenger)
  // A reply shows "You replied to Berto" and a faded copy of the start of the original above it; selecting the copy
  // scrolls to the original. The composer shows "Replying to …" while a reply is being written.
  const quotePlain = v => String(v || '').replace(/@\[([^\]]+)\]\([^)]*\)/g, '@$1').replace(/\s+/g, ' ').trim();
  const mediaWord = k => ({ photo: 'Photo', image: 'Photo', video: 'Video', voice: 'Voice message', file: 'File' })[k] || (k ? 'Attachment' : '');
  // ---------------------------------------------------------------- files (documents and drawings)
  // The largest file or video the member's plan allows (PLAN_LIMITS in src/worker.js; the server checks again).
  const planLimits = () => { const p = A && A.user && A.user.plan; return (p && p.limits) || { attachMB: 10, groupSize: 10 }; };
  const attachMax = () => planLimits().attachMB * 1048576;
  const tooBigMsg = (what, size) => `That ${what} is ${(size / 1048576).toFixed(0)} MB. The limit on your ${(A && A.user && A.user.plan && A.user.plan.name) || 'Free'} plan is ${planLimits().attachMB} MB`
    + (planLimits().attachMB >= 100 ? '.' : ': upgrade your plan to send larger files.');
  const FILE_EXT = /\.(pdf|docx?|xlsx?|pptx?|txt|csv|zip|dwg|dxf|apk)$/i;
  const fileSize = n => n >= 1048576 ? (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : (n || 0) + ' bytes';
  const fileExt = name => ((String(name || '').match(/\.([a-z0-9]{2,5})$/i) || [])[1] || 'file').toUpperCase();
  function readFile(file) {
    if (!FILE_EXT.test(file.name || '')) throw new Error('You can send photos, videos, and PDF, Word, Excel, PowerPoint, text, CSV, ZIP, DWG, DXF or APK files.');
    if (!file.size) throw new Error('That file is empty.');
    if (file.size > attachMax()) throw new Error(tooBigMsg('file', file.size));
    return { kind: 'file', body: file, type: 'application/octet-stream', name: file.name, size: file.size, w: 1, h: 1, url: 'file:' + file.name + ':' + file.size + ':' + file.lastModified };
  }
  function fileHtml(m) {
    const md = m.media, up = m.pending ? `<span class="ims-up"><span data-up="${esc(m.id)}" style="width:${Math.round((md.progress || 0) * 100)}%"></span></span>` : '';
    // An Android app file: a reminder that installing one runs someone else's software on the phone.
    const apk = fileExt(md.name) === 'APK' ? '<span class="ims-file-warn">Install apps only from people you trust.</span>' : '';
    const inner = `<span class="ims-file-ico">${esc(fileExt(md.name))}</span><span class="ims-file-main"><span class="ims-file-name">${esc(md.name || 'File')}</span><span class="ims-file-size">${esc(fileSize(md.size))}${m.pending ? ' · Sending…' : ' · Download'}</span>${apk}</span>${up}`;
    return m.pending || !md.id ? `<span class="ims-filecard" title="${esc(md.name || '')}">${inner}</span>`
      : `<a class="ims-filecard" href="/api/dm/media/${encodeURIComponent(md.id)}" download="${esc(md.name || 'file')}" title="${esc('Download ' + (md.name || 'file') + ' · ' + fullTime(m.created))}">${inner}</a>`;
  }
  function personById(t, id) {
    if (me() && id === me().id) return null;
    return t.with.group ? (t.with.members || []).find(x => x.id === id) || { username: '', gone: true } : t.with;
  }
  function quoteText(r) {
    if (!r || r.gone) return 'Original message';
    if (r.deleted) return 'Message removed';
    return quotePlain(r.body) || mediaWord(r.media) || 'Message';
  }
  function replyQuote(t, m, from) {
    const r = m.reply, who = m.mine ? 'You' : nameOf(from).replace(/^Engr\.\s+/, '').split(' ')[0];
    const target = r.gone ? 'a message' : (() => { const p = personById(t, r.sender); if (!p) return m.mine ? 'yourself' : 'you'; if (!m.mine && p === from) return 'themself'; return nameOf(p).replace(/^Engr\.\s+/, '').split(' ')[0]; })();
    return `<div class="ims-rq ${m.mine ? 'mine' : 'theirs'}"><span class="ims-rq-who">${ico('reply')}${esc(who)} replied to ${esc(target)}</span>
      <button type="button" class="ims-rq-q${r.deleted || r.gone ? ' gone' : ''}" ${r.gone ? '' : `data-jump="${esc(r.id)}"`} title="${r.gone ? '' : 'Show the original message'}">${esc(quoteText(r).slice(0, 140))}</button></div>`;
  }
  function startReply(id) {
    const t = S.thread, m = t && t.messages.get(id), bar = panel.querySelector('.ims-replybar'), ta = panel.querySelector('.ims-input');
    if (!m || !bar || m.deleted) return;
    if (S.editing) stopEdit(true);
    S.replyTo = id;
    const p = personById(t, m.sender);
    bar.innerHTML = `<span class="ims-rb-text"><b>Replying to ${esc(m.mine || !p ? 'yourself' : nameOf(p))}</b><span>${esc(quoteText({ body: m.body, media: m.media && m.media.kind }).slice(0, 120))}</span></span>
      <button type="button" class="ims-icon" data-act="replycancel" aria-label="Cancel reply" title="Cancel reply">${ico('close')}</button>`;
    bar.hidden = false;
    if (ta) ta.focus();
  }
  function stopReply() {
    S.replyTo = null;
    const bar = panel.querySelector('.ims-replybar'); if (bar) { bar.hidden = true; bar.innerHTML = ''; }
  }
  function jumpTo(id) {
    const row = panel.querySelector(`.ims-msg[data-mid="${CSS.escape(id)}"]`);
    if (!row) { S.err = 'The original message is further up. Select "Load earlier messages" to see it.'; render(); return; }
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    row.classList.remove('ims-flash'); void row.offsetWidth; row.classList.add('ims-flash');
  }

  // ---------------------------------------------------------------- photos and videos
  const mediaUrl = m => m.local || '/api/dm/media/' + encodeURIComponent(m.id);
  const clock = sec => { sec = Math.max(0, Math.round(sec || 0)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
  const canSend = (t, ta) => !!t && !t.with.gone && (!!ta.value.trim() || !!(t.attach && t.attach.ready && !S.editing));
  function mediaBox(md) {
    // Shown at most 240 x 300 px, keeping the shape of the photo or video.
    const w = md.w || 4, h = md.h || 3, k = Math.min(240 / w, 300 / h);
    return `width:${Math.max(120, Math.round(w * k))}px;aspect-ratio:${w} / ${h}`;
  }
  function mediaHtml(m) {
    const md = m.media, up = m.pending && md.local ? `<span class="ims-up"><span data-up="${esc(m.id)}" style="width:${Math.round((md.progress || 0) * 100)}%"></span></span>` : '';
    if (md.kind === 'voice') return voiceHtml(m);
    if (md.kind === 'file') return fileHtml(m);
    if (md.kind === 'video') return `<span class="ims-media" style="${mediaBox(md)}"><video src="${esc(mediaUrl(md))}" controls playsinline preload="metadata" aria-label="Video"></video>${md.local ? '' : `<button type="button" class="ims-media-full" data-media-open="${esc(md.id)}" aria-label="Open video full screen" title="Full screen and download">${ico('expand')}</button>`}${up}</span>`;
    return `<button type="button" class="ims-media" style="${mediaBox(md)}" ${md.local ? '' : `data-media-open="${esc(md.id)}"`} aria-label="Open photo" title="${esc(fullTime(m.created))}"><img src="${esc(mediaUrl(md))}" alt="Photo" loading="lazy">${up}</button>`;
  }
  // The photo and video viewer: every photo and video of the open conversation, oldest first, side by side. Swipe (or
  // scroll) left and right, or use the arrows and the arrow keys; the counter shows where you are. Download saves the one
  // shown. Tap beside it or press Esc to close.
  function viewMedia(id) {
    document.querySelector('dialog.ims-lightbox')?.remove();
    const t = S.thread;
    const all = t ? [...t.messages.values()].filter(m => m.media && (m.media.kind === 'photo' || m.media.kind === 'video') && !m.media.local && !m.deleted)
      .sort((a, b) => a.created - b.created).map(m => m.media) : [];
    const items = all.some(x => x.id === id) ? all : [{ id, kind: 'photo' }];
    let at = items.findIndex(x => x.id === id);
    const src = x => '/api/dm/media/' + encodeURIComponent(x.id);
    const d = document.createElement('dialog');
    d.className = 'ims-lightbox';
    d.setAttribute('aria-label', 'Photos and videos');
    const many = items.length > 1;
    d.innerHTML = `<div class="ims-lb-track">${items.map((x, i) => `<div class="ims-lb-slide">${x.kind === 'video'
        ? `<video src="${src(x)}" controls playsinline preload="${i === at ? 'auto' : 'none'}" aria-label="Video ${i + 1} of ${items.length}"></video>`
        : `<img src="${src(x)}" alt="Photo ${i + 1} of ${items.length}" ${Math.abs(i - at) > 1 ? 'loading="lazy"' : ''} draggable="false">`}</div>`).join('')}</div>
      <div class="ims-lb-top"><button type="button" class="ims-lb-btn ims-lb-zoom" data-lb="zoomout" aria-label="Zoom out" title="Zoom out">${ico('zoomout')}</button><button type="button" class="ims-lb-btn ims-lb-zoom" data-lb="zoomin" aria-label="Zoom in" title="Zoom in">${ico('zoomin')}</button><a class="ims-lb-btn" data-lb="download" href="#" aria-label="Download" title="Download">${ico('download')}</a><button type="button" class="ims-lb-btn" data-lb="close" aria-label="Close">${ico('close')}</button></div>
      ${many ? `<button type="button" class="ims-lb-btn ims-lb-nav ims-lb-prev" data-lb="prev" aria-label="Previous">${ico('back')}</button>
      <button type="button" class="ims-lb-btn ims-lb-nav ims-lb-next" data-lb="next" aria-label="Next">${ico('next')}</button><span class="ims-lb-count" aria-live="polite"></span>` : ''}`;
    const track = d.querySelector('.ims-lb-track'), dl = d.querySelector('[data-lb="download"]');
    // Zoom (photos): pinch with two fingers, double-tap or double-click, the mouse wheel, the + and − buttons or keys.
    // Zoomed in, one finger or the mouse drags the photo around and swiping to the next photo pauses until you zoom out.
    const MAXZ = 5, Z = { s: 1, x: 0, y: 0, img: null };
    const zimg = () => track.children[at] && track.children[at].querySelector('img');
    const clampZ = () => {
      const im = Z.img; if (!im) return;
      const w = im.offsetWidth, h = im.offsetHeight, vw = track.clientWidth, vh = track.clientHeight;
      const mx = Math.max(0, (w * Z.s - vw) / 2), my = Math.max(0, (h * Z.s - vh) / 2);
      Z.x = Math.max(-mx, Math.min(mx, Z.x)); Z.y = Math.max(-my, Math.min(my, Z.y));
    };
    const applyZ = (anim) => {
      const im = Z.img; if (!im) return;
      if (Z.s <= 1.01) { Z.s = 1; Z.x = 0; Z.y = 0; }
      clampZ();
      im.style.transition = anim ? 'transform .2s ease' : 'none';
      im.style.transform = Z.s === 1 ? '' : `translate(${Z.x}px, ${Z.y}px) scale(${Z.s})`;
      const zoomed = Z.s > 1;
      d.classList.toggle('ims-lb-zoomed', zoomed);
      track.style.overflowX = zoomed ? 'hidden' : '';
      const zo = d.querySelector('[data-lb="zoomout"]'), zi = d.querySelector('[data-lb="zoomin"]');
      zo.disabled = !zoomed; zi.disabled = Z.s >= MAXZ;
    };
    // Zoom to scale s, keeping the screen point (cx, cy) where it is.
    const zoomTo = (s, cx, cy, anim) => {
      const im = Z.img = zimg(); if (!im) return;
      s = Math.max(1, Math.min(MAXZ, s));
      const r = track.getBoundingClientRect();
      const px = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2), py = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
      const k = s / Z.s;
      Z.x = px - (px - Z.x) * k; Z.y = py - (py - Z.y) * k; Z.s = s;
      applyZ(anim);
    };
    const resetZ = () => { if (Z.img) { Z.img.style.transform = ''; Z.img.style.transition = ''; } Z.s = 1; Z.x = 0; Z.y = 0; Z.img = zimg(); applyZ(false); };
    const pts = new Map(); let pinch = null, drag = null, lastTap = 0, moved = false, lastKind = 'mouse';
    track.addEventListener('pointerdown', e => {
      lastKind = e.pointerType;
      if (!e.target.closest('img')) return;
      Z.img = zimg();
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = false;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: Z.s, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, x: Z.x, y: Z.y };
        drag = null;
      } else if (Z.s > 1) { drag = { x: e.clientX, y: e.clientY, ox: Z.x, oy: Z.y }; e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); }
    });
    track.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size >= 2) {
        e.preventDefault();
        const [a, b] = [...pts.values()];
        const s = Math.max(1, Math.min(MAXZ, pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.dist));
        const r = track.getBoundingClientRect(), ox = r.left + r.width / 2, oy = r.top + r.height / 2;
        const k = s / pinch.s, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        // Scale about where the fingers started, and follow the fingers as they move.
        Z.x = (pinch.cx - ox) - ((pinch.cx - ox) - pinch.x) * k + (mx - pinch.cx);
        Z.y = (pinch.cy - oy) - ((pinch.cy - oy) - pinch.y) * k + (my - pinch.cy);
        Z.s = s; moved = true; applyZ(false);
      } else if (drag) {
        e.preventDefault();
        Z.x = drag.ox + e.clientX - drag.x; Z.y = drag.oy + e.clientY - drag.y;
        if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) moved = true;
        applyZ(false);
      }
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!pts.size) {
        drag = null;
        // Double-tap: zoom in to 2.5x where tapped, or back out.
        if (e.type === 'pointerup' && e.pointerType !== 'mouse' && !moved && e.target.closest('img')) {
          const now = Date.now();
          if (now - lastTap < 300) { lastTap = 0; zoomTo(Z.s > 1 ? 1 : 2.5, e.clientX, e.clientY, true); }
          else lastTap = now;
        }
      } else if (Z.s > 1) { const [a] = [...pts.values()]; drag = { x: a.x, y: a.y, ox: Z.x, oy: Z.y }; }
    };
    track.addEventListener('pointerup', up); track.addEventListener('pointercancel', up);
    track.addEventListener('dblclick', e => { if (lastKind === 'mouse' && e.target.closest('img')) zoomTo(Z.s > 1 ? 1 : 2.5, e.clientX, e.clientY, true); });
    track.addEventListener('wheel', e => {
      if (!e.target.closest('img') || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey)) return;   // sideways: next photo
      e.preventDefault();
      zoomTo(Z.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX, e.clientY, false);
    }, { passive: false });
    const show = () => {
      resetZ();
      const x = items[at];
      d.querySelectorAll('.ims-lb-zoom').forEach(b => { b.hidden = x.kind !== 'photo'; });
      dl.href = src(x) + '?download=1';
      dl.setAttribute('aria-label', x.kind === 'video' ? 'Download video' : 'Download photo'); dl.title = dl.getAttribute('aria-label');
      // Only the video on screen plays.
      d.querySelectorAll('video').forEach((v, i) => { if (v.closest('.ims-lb-slide') !== track.children[at]) v.pause(); });
      if (!many) return;
      d.querySelector('.ims-lb-count').textContent = `${at + 1} / ${items.length}`;
      d.querySelector('.ims-lb-prev').hidden = at === 0;
      d.querySelector('.ims-lb-next').hidden = at === items.length - 1;
    };
    const go = (i, smooth = true) => { at = Math.max(0, Math.min(items.length - 1, i)); track.scrollTo({ left: at * track.clientWidth, behavior: smooth ? 'smooth' : 'auto' }); show(); };
    track.addEventListener('scroll', () => { const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth)); if (i !== at) { at = i; show(); } }, { passive: true });
    const fit = () => { resetZ(); go(at, false); };
    const shut = () => { d.querySelectorAll('video').forEach(v => v.pause()); if (d.open) d.close(); d.remove(); removeEventListener('resize', fit); };
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-lb]');
      if (b) {
        if (b.dataset.lb === 'download') return;
        e.preventDefault();
        if (b.dataset.lb === 'close') shut();
        else if (b.dataset.lb === 'zoomin') zoomTo(Z.s * 1.6, null, null, true);
        else if (b.dataset.lb === 'zoomout') zoomTo(Z.s / 1.6, null, null, true);
        else go(at + (b.dataset.lb === 'next' ? 1 : -1));
        return;
      }
      if (!e.target.closest('img, video') && Z.s === 1) shut();
    });
    d.addEventListener('keydown', e => {
      if (e.target.closest('video')) return;
      if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomTo(Z.s * 1.6, null, null, true); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomTo(Z.s / 1.6, null, null, true); }
      else if (e.key === '0') { e.preventDefault(); zoomTo(1, null, null, true); }
      else if (Z.s > 1 && e.key.startsWith('Arrow')) { e.preventDefault(); const k = 60; Z.x += e.key === 'ArrowLeft' ? k : e.key === 'ArrowRight' ? -k : 0; Z.y += e.key === 'ArrowUp' ? k : e.key === 'ArrowDown' ? -k : 0; applyZ(true); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); }
    });
    d.addEventListener('cancel', e => { e.preventDefault(); shut(); });
    addEventListener('resize', fit);
    document.body.appendChild(d); d.showModal();
    go(at, false);
  }
  async function shrinkPhoto(file) {
    if (file.size > 25e6) throw new Error('That photo is over 25 MB. Choose a smaller one.');
    const src = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This photo can’t be opened here. Try a JPG or PNG.')); i.src = src; });
      const w0 = img.naturalWidth, h0 = img.naturalHeight;
      if (!w0 || !h0) throw new Error('This photo can’t be opened here. Try a JPG or PNG.');
      const k = Math.min(1, 1600 / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      let q = 0.86, blob;
      do { blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); q -= 0.12; } while (blob && blob.size > 1.4e6 && q > 0.4);
      if (!blob || blob.size > 1.45e6) throw new Error('That photo could not be prepared. Try another one.');
      return { kind: 'photo', body: blob, type: 'image/jpeg', w, h, url: URL.createObjectURL(blob) };
    } finally { URL.revokeObjectURL(src); }
  }
  async function readVideo(file) {
    const type = file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : /\.webm$/i.test(file.name) ? 'video/webm' : 'video/mp4');
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(type)) throw new Error('Choose an MP4, WebM or MOV video.');
    if (file.size > attachMax()) throw new Error(tooBigMsg('video', file.size));
    const url = URL.createObjectURL(file), v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'metadata'; v.src = url;
    try {
      await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('This video can’t be played in web browsers. Export it as MP4 (H.264) and try again.')); setTimeout(() => no(new Error('This video could not be read. Try an MP4 file.')), 15000); });
      if (!v.videoWidth || !v.videoHeight) throw new Error('This video can’t be played in web browsers. Export it as MP4 (H.264) and try again.');
      return { kind: 'video', body: file, type, w: v.videoWidth, h: v.videoHeight, d: isFinite(v.duration) ? v.duration : 0, url };
    } catch (x) { URL.revokeObjectURL(url); throw x; }
  }
  async function pickMedia(t, file) {
    dropAttach(t, true);
    const isVideo = (file.type || '').startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name);
    const isPhoto = !isVideo && ((file.type || '').startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name));
    const att = t.attach = { kind: isVideo ? 'video' : isPhoto ? 'photo' : 'file', ready: false, name: file.name };
    S.err = ''; trayRender(t);
    try {
      Object.assign(att, await (isVideo ? readVideo(file) : isPhoto ? shrinkPhoto(file) : readFile(file)), { ready: true });
    } catch (e) { if (t.attach === att) t.attach = null; S.err = e.message; }
    if (S.thread === t) { render(); const ta = panel.querySelector('.ims-input'); if (ta) { panel.querySelector('.ims-send').disabled = !canSend(t, ta); ta.focus(); } }
  }
  function dropAttach(t, quiet) {
    if (!t || !t.attach) return;
    t.attach = null;
    if (!quiet) { trayRender(t); const ta = panel.querySelector('.ims-input'); if (ta) panel.querySelector('.ims-send').disabled = !canSend(t, ta); }
  }
  function trayRender(t) {
    const tray = panel.querySelector('.ims-tray'); if (!tray) return;
    const a = t && t.attach;
    tray.hidden = !a;
    if (!a) { tray.innerHTML = ''; delete tray.dataset.url; return; }
    if (tray.dataset.url === (a.url || 'wait')) return;
    tray.dataset.url = a.url || 'wait';
    const thumb = !a.ready ? '<span class="ims-tray-wait"><span></span><span></span><span></span></span>'
      : a.kind === 'file' ? `<span class="ims-file-ico">${esc(fileExt(a.name))}</span>`
      : a.kind === 'video' ? `<video src="${esc(a.url)}" muted playsinline preload="metadata"></video><span class="ims-tray-play">${ico('play')}</span>` : `<img src="${esc(a.url)}" alt="">`;
    tray.innerHTML = `<span class="ims-tray-thumb">${thumb}<button type="button" data-act="unattach" aria-label="Remove ${a.kind}" title="Remove">${ico('close')}</button></span><span class="ims-tray-note">${a.ready ? (a.kind === 'file' ? esc(a.name) + ' (' + fileSize(a.size) + ') ready to send' : a.kind === 'video' ? 'Video ready to send' : 'Photo ready to send') + '. Add a message or press Send.' : 'Preparing…'}</span>`;
  }
  // ---------------------------------------------------------------- voice messages
  const VOICE_SECONDS = 5 * 60;
  function voiceHtml(m) {
    const md = m.media, src = mediaUrl(md);
    const up = m.pending && md.local ? `<span class="ims-up"><span data-up="${esc(m.id)}" style="width:${Math.round((md.progress || 0) * 100)}%"></span></span>` : '';
    return `<span class="ims-voice" data-src="${esc(src)}" data-d="${md.d || 0}" title="${esc(fullTime(m.created))}">
      <button type="button" class="ims-voice-play" aria-label="Play voice message">${ico('play')}</button>
      <span class="ims-voice-track" role="slider" aria-label="Position" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="ims-voice-fill"></span></span>
      <span class="ims-voice-time">${clock(md.d)}</span>${up}<audio src="${esc(src)}" preload="metadata"></audio></span>`;
  }
  const voiceLen = (box, a) => (isFinite(a.duration) && a.duration > 0 ? a.duration : Number(box.dataset.d) || 0);
  function voiceUpdate(box) {
    const a = box.querySelector('audio'), len = voiceLen(box, a), pct = len ? Math.min(100, a.currentTime / len * 100) : 0;
    box.querySelector('.ims-voice-fill').style.width = pct + '%';
    box.querySelector('.ims-voice-track').setAttribute('aria-valuenow', String(Math.round(pct)));
    box.querySelector('.ims-voice-time').textContent = clock(a.paused && !a.currentTime ? len : a.paused ? a.currentTime : len - a.currentTime);
    const btn = box.querySelector('.ims-voice-play');
    btn.innerHTML = ico(a.paused ? 'play' : 'pause');
    btn.setAttribute('aria-label', a.paused ? 'Play voice message' : 'Pause voice message');
    box.classList.toggle('playing', !a.paused);
  }
  function toggleVoice(box) {
    const a = box.querySelector('audio');
    if (a.paused) {
      document.querySelectorAll('.ims-voice audio').forEach(x => { if (x !== a && !x.paused) x.pause(); }); // one at a time
      a.play().catch(() => { S.err = 'This voice message could not be played.'; render(); });
    } else a.pause();
  }
  function seekVoice(box, e) {
    const a = box.querySelector('audio'), len = voiceLen(box, a), r = e.target.closest('.ims-voice-track').getBoundingClientRect();
    if (!len) return;
    a.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * len;
    voiceUpdate(box);
  }
  // Audio events do not bubble, so listen in the capture phase for every player in the panel.
  ['play', 'pause', 'timeupdate', 'ended', 'loadedmetadata'].forEach(type => panel.addEventListener(type, e => {
    const box = e.target.closest && e.target.closest('.ims-voice');
    if (!box) return;
    if (type === 'ended') e.target.currentTime = 0;
    voiceUpdate(box);
  }, true));

  // Recording: the message box turns into a recording bar (red dot, timer, cancel, send).
  var rec = null; // var: render() may run before this line during start-up
  function recMime() {
    for (const m of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']) if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) return m;
    return '';
  }
  async function startRecording() {
    const t = S.thread;
    if (!t || rec || S.editing || t.with.gone || t.connected === false) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { S.err = 'Voice messages are not supported in this browser.'; render(); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { S.err = e && e.name === 'NotAllowedError' ? 'Allow microphone access in your browser to record a voice message.' : 'No microphone was found.'; render(); return; }
    if (S.thread !== t) { stream.getTracks().forEach(x => x.stop()); return; }
    const mime = recMime(), mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), parts = [];
    rec = { t, mr, stream, parts, start: Date.now(), send: false };
    mr.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
    mr.onstop = () => finishRecording(rec);
    mr.start(250);
    S.err = ''; render();
    const form = panel.querySelector('.ims-compose');
    form.classList.add('recording');
    const bar = document.createElement('div');
    bar.className = 'ims-rec';
    bar.innerHTML = `<button type="button" class="ims-icon" data-act="rec-cancel" aria-label="Cancel recording" title="Cancel">${ico('trash')}</button>
      <span class="ims-rec-dot" aria-hidden="true"></span><span class="ims-rec-time" role="timer" aria-live="off">0:00</span><span class="ims-rec-note">Recording…</span>
      <button type="button" class="ims-send ims-rec-send" data-act="rec-send" aria-label="Send voice message">${ico('send')}</button>`;
    form.appendChild(bar);
    rec.timer = setInterval(() => {
      const sec = (Date.now() - rec.start) / 1000, el = panel.querySelector('.ims-rec-time');
      if (el) el.textContent = clock(sec);
      if (sec >= VOICE_SECONDS) stopRecording(true); // 5-minute limit: send what was recorded
    }, 250);
  }
  function stopRecording(send) {
    if (!rec) return;
    rec.send = send;
    clearInterval(rec.timer);
    if (rec.mr.state !== 'inactive') rec.mr.stop(); else finishRecording(rec);
  }
  function finishRecording(r) {
    if (!r || r !== rec) return;
    rec = null;
    r.stream.getTracks().forEach(x => x.stop());
    const form = panel.querySelector('.ims-compose');
    if (form) { form.classList.remove('recording'); form.querySelector('.ims-rec')?.remove(); }
    const d = (Date.now() - r.start) / 1000;
    if (!r.send) return;
    if (d < 1 || !r.parts.length) { S.err = 'That recording was too short.'; render(); return; }
    const type = (r.mr.mimeType || r.parts[0].type || 'audio/webm').split(';')[0];
    const blob = new Blob(r.parts, { type });
    if (S.thread !== r.t) return;
    send('', null, { kind: 'voice', body: blob, type, d: Math.min(d, VOICE_SECONDS), w: 1, h: 1, url: URL.createObjectURL(blob), ready: true });
  }

  // Upload with progress (fetch cannot report upload progress).
  function uploadMedia(att, onProgress) {
    return new Promise((ok, no) => {
      const x = new XMLHttpRequest();
      x.open('POST', att.kind === 'file' ? `/api/dm/media?kind=file&name=${encodeURIComponent(att.name)}`
        : `/api/dm/media?kind=${att.kind}&w=${att.w || 1}&h=${att.h || 1}${att.kind !== 'photo' ? '&d=' + (att.d || 0).toFixed(1) : ''}`);
      x.withCredentials = true;
      x.setRequestHeader('Content-Type', att.type);
      x.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      x.onload = () => {
        let d = {}; try { d = JSON.parse(x.responseText); } catch (_) {}
        if (x.status >= 200 && x.status < 300 && d.id) ok(d.id);
        else no(new Error(d.error || (x.status === 413 ? 'That file is too large.' : 'The file could not be sent (' + x.status + ').')));
      };
      x.onerror = () => no(new Error('The upload was interrupted. Check your connection and try again.'));
      x.send(att.body);
    });
  }

  function grow(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; }

  // ---------------------------------------------------------------- data
  async function loadInbox() {
    if (!me()) return;
    try {
      const d = await api('GET', '/api/dm/threads' + (S.inboxSince ? '?since=' + S.inboxSince : ''));
      const byId = new Map(S.threads.map(t => [t.id, t]));
      for (const t of d.threads) byId.set(t.id, t);
      S.threads = sortThreads([...byId.values()]);
      S.typingIn = d.typing || {};
      S.inboxSince = d.now; S.inboxLoaded = true; S.inboxErr = '';
      if (S.thread && S.thread.id) { const t = byId.get(S.thread.id); if (t) t.unread = 0; }
      buzzFromInbox(d.threads, d.now);
      setUnread(S.threads.reduce((n, t) => n + (S.thread && t.id === S.thread.id && S.view === 'thread' ? 0 : t.unread), 0), true);
      if (S.view === 'inbox') render();
    } catch (e) { S.inboxErr = e.status === 401 ? 'Please sign in again to see your messages.' : e.message; S.inboxLoaded = true; if (S.view === 'inbox') render(); }
  }

  // Pinned chats first (the most recently pinned on top), then the rest by their latest message.
  function sortThreads(list) { return list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (a.pinned && b.pinned ? b.pinned - a.pinned : 0) || b.updated - a.updated); }
  function isPinned(t) { const x = t && t.id && S.threads.find(y => y.id === t.id); return !!((x && x.pinned) || (t && t.pinned)); }
  // Pin or unpin a chat (only in your own list).
  async function pinThread(id, on) {
    if (!id || S.pinning) return;
    S.pinning = true;
    try {
      const d = await api('POST', '/api/dm/threads/' + encodeURIComponent(id) + '/pin', { pin: on });
      for (const t of [S.threads.find(x => x.id === id), S.thread && S.thread.id === id ? S.thread : null]) if (t) t.pinned = d.pinned || 0;
      S.threads = sortThreads(S.threads);
      render();
    } catch (e) { dlg().alert(e.message, { title: on ? 'Could not pin this chat' : 'Could not unpin this chat' }); }
    finally { S.pinning = false; }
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
      if (S.view === 'new' || S.view === 'inbox' || S.view === 'group' || S.view === 'ginfo' || S.view === 'invite') render();
    }, q ? 220 : 0);
  }

  function openThread(t) {
    typingStop(); S.menuFor = null; S.timeFor = null; S.pinsOpen = false; if (F) { F = null; fwdEl.remove(); }
    S.editing = null; S.replyTo = null;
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
      let changed = first, fresh = false, buzz = null;
      for (const m of d.messages) {
        const cur = t.messages.get(m.id);
        if (!first && !cur && !m.mine && !m.deleted) fresh = true;
        if (!first && !cur && !m.mine && isBuzz(m)) buzz = m;
        if (!cur || cur.updated !== m.updated) { t.messages.set(m.id, m); changed = true; }
      }
      if (first) t.more = d.more;
      if (d.theirRead !== t.theirRead) { t.theirRead = d.theirRead; changed = true; }
      const reads = JSON.stringify(d.reads || []);
      if (reads !== JSON.stringify(t.reads || [])) { t.reads = d.reads || []; changed = true; }
      if (d.connected !== t.connected) { t.connected = d.connected; changed = true; }
      const pins = JSON.stringify(d.pins || []), typing = JSON.stringify(d.typing || []);
      if (pins !== JSON.stringify(t.pins || [])) { t.pins = d.pins || []; for (const m of t.messages.values()) m.pinned = t.pins.some(p => p.id === m.id); changed = true; }
      if (typing !== JSON.stringify(t.typing || [])) { t.typing = d.typing || []; changed = true; }
      t.with = d.with; t.since = d.now; t.loading = false;
      if (changed) render();
      // A new message from the other person in the open conversation (it is read at once, so the count does not rise).
      if (buzz) buzzFx(buzz.id); else if (fresh) ding();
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

  async function send(body, retryId, att, replyId) {
    const t = S.thread; if (!t || (!body && !att)) return;
    const tempId = retryId || 'tmp' + Math.random().toString(36).slice(2);
    const orig = replyId && t.messages.get(replyId);
    const reply = orig ? { id: orig.id, sender: orig.sender || (orig.mine ? (me() || {}).id : ''), body: orig.body, media: orig.media ? orig.media.kind : '', deleted: false } : null;
    const temp = { id: tempId, mine: true, body, created: Date.now(), updated: 0, pending: true, att, reply, replyId,
      media: att ? { kind: att.kind, w: att.w, h: att.h, d: att.d || 0, local: att.kind === 'file' ? '' : att.url, progress: 0, name: att.name, size: att.size } : null };
    t.messages.set(tempId, temp);
    t.stick = true; S.err = ''; render();
    try {
      let mediaId = null;
      if (att) {
        mediaId = att.uploaded || (att.uploaded = await uploadMedia(att, p => {
          temp.media.progress = p;
          const bar = panel.querySelector(`[data-up="${tempId}"]`); if (bar) bar.style.width = Math.round(p * 100) + '%';
        }));
      }
      const msg = { body, ...(mediaId ? { media: mediaId } : {}), ...(replyId ? { replyTo: replyId } : {}) };
      const d = await api('POST', '/api/dm/messages', t.id ? { threadId: t.id, ...msg } : { to: t.with.username, ...msg });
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

  // ---------------------------------------------------------------- reactions (one per person, like Messenger)
  const QUICK_REACT = ['👍', '❤️', '😂', '😮', '😢', '😡'];
  function reactWho(t, r) {
    const names = (r.who || []).map(id => id === (me() || {}).id ? 'You' : t.with.group ? nameOf((t.with.members || []).find(x => x.id === id) || { username: 'member' }) : nameOf(t.with));
    return names.join(', ') || r.e;
  }
  async function react(id, emoji) {
    const t = S.thread; if (!t) return;
    const m = t.messages.get(id); if (!m) return;
    const mine = (m.reactions || []).find(r => r.mine);
    const next = mine && mine.e === emoji ? '' : emoji;
    // Show it at once; the server's answer replaces it.
    const uid = (me() || {}).id;
    let list = (m.reactions || []).map(r => r.mine ? { ...r, n: r.n - 1, mine: false, who: (r.who || []).filter(x => x !== uid) } : r).filter(r => r.n > 0);
    if (next) { const g = list.find(r => r.e === next); if (g) { g.n++; g.mine = true; g.who = [...(g.who || []), uid]; } else list.push({ e: next, n: 1, mine: true, who: [uid] }); }
    m.reactions = list; S.reactFor = null; S.reactPick = false; toggleEmoji(false); render();
    try {
      const d = await api('POST', '/api/dm/messages/' + encodeURIComponent(id) + '/react', { emoji: next || null });
      if (d.message) { t.messages.set(id, { ...m, ...d.message }); render(); }
    } catch (e) { S.err = e.message; render(); }
  }

  // Edit: the composer holds the message; saving sends it again (it moves to the end, marked "Edited").
  function startEdit(id) {
    const t = S.thread, m = t && t.messages.get(id), ta = panel.querySelector('.ims-input');
    if (!m || !ta) return;
    stopReply();
    S.editing = id; ta.value = M() ? M().edit(m.body) : m.body; grow(ta);
    panel.querySelector('.ims-send').disabled = false;
    panel.querySelector('.ims-editbar').hidden = false;
    ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  function stopEdit(clear) {
    if (!S.editing) return;
    S.editing = null;
    const bar = panel.querySelector('.ims-editbar'); if (bar) bar.hidden = true;
    const ta = panel.querySelector('.ims-input');
    if (ta && clear) { ta.value = ''; grow(ta); panel.querySelector('.ims-send').disabled = true; }
  }
  async function editMsg(id, body) {
    const t = S.thread; if (!t) return;
    const m = t.messages.get(id); if (!m || m.body === body) return;
    const old = { ...m };
    t.messages.set(id, { ...m, body, edited: true, created: Date.now(), pending: true }); t.stick = true; S.err = ''; render();
    try {
      const d = await api('PUT', '/api/dm/messages/' + encodeURIComponent(id), { body });
      if (S.thread !== t) return;
      t.messages.set(id, d.message); t.stick = true; render();
      S.inboxSince = 0; loadInbox();
    } catch (e) { t.messages.set(id, old); S.err = e.message; render(); }
  }
  // Delete conversation: only for you (the server hides its messages so far from you).
  async function clearThread(id) {
    const t = S.threads.find(x => x.id === id) || (S.thread && S.thread.id === id ? S.thread : null);
    const who = t ? nameOf(t.with) : 'this person';
    const others = t && t.with.group ? 'the other members still have it' : `${who} still has it`;
    if (!(await dlg().confirm(`It is removed only for you; ${others}.`, { title: `Delete your conversation with ${who}?`, ok: 'Delete', tone: 'danger' }))) return;
    try {
      await api('POST', '/api/dm/threads/' + encodeURIComponent(id) + '/clear');
      S.threads = S.threads.filter(x => x.id !== id);
      setUnread(S.threads.reduce((n, x) => n + x.unread, 0));
      if (S.thread && S.thread.id === id) { S.thread = null; S.view = 'inbox'; delete panel.dataset.thread; }
      render(); poll();
    } catch (e) { if (S.view === 'thread') S.err = e.message; else S.inboxErr = e.message; render(); }
  }

  // Delete a message: for everyone (your own messages only: it shows as removed to all) or just for you.
  async function unsend(id) {
    const t = S.thread; if (!t) return;
    const m0 = t.messages.get(id); if (!m0) return;
    const everyone = m0.mine && !m0.deleted;
    const choice = await dlg().choose({
      title: 'Delete this message?', tone: 'danger',
      message: everyone ? 'Delete for everyone removes it for all people in this chat. Delete for you removes it only from your view.'
        : 'It is removed only from your view; the others still see it.',
      choices: [everyone && { value: 'all', label: 'Delete for everyone', danger: true }, { value: 'me', label: 'Delete for you', danger: !everyone, soft: everyone }].filter(Boolean),
    });
    if (!choice || S.thread !== t) return;
    try {
      if (choice === 'all') {
        await api('DELETE', '/api/dm/messages/' + encodeURIComponent(id));
        const m = t.messages.get(id); if (m) { m.deleted = true; m.body = ''; m.updated = Date.now(); }
      } else {
        await api('DELETE', '/api/dm/messages/' + encodeURIComponent(id) + '?for=me');
        t.messages.delete(id);
      }
      render(); S.inboxSince = 0; loadInbox();
    } catch (e) { S.err = e.message; render(); }
  }

  // ---------------------------------------------------------------- polling
  // While open: the conversation every 2 s, or the inbox every 3 s (every 1 s while someone is typing). While closed, the unread count comes from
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
    // Quicker while a chat is open, so "typing…" shows before a short message is sent; quicker still while someone types.
    const someoneTyping = S.view === 'thread' ? S.thread && (S.thread.typing || []).length : Object.keys(S.typingIn || {}).length;
    S.timer = setTimeout(tick, S.open ? (someoneTyping ? 1000 : S.view === 'thread' ? 2000 : 3000) : 30000);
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
    typingStop(); S.menuFor = null; if (F) { F = null; fwdEl.remove(); }
    if (S.thread) { const ta = panel.querySelector('.ims-input'); if (ta) S.thread.draft = ta.value; }
    if (rec) stopRecording(false);
    S.open = false; panel.hidden = true; launcher.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('ims-open');
    poll(); launcher.focus();
  }
  launcher.addEventListener('click', () => (S.open ? close() : open()));

  // ---------------------------------------------------------------- events
  panel.addEventListener('click', e => {
    const pl = e.target.closest && e.target.closest('a[data-iph-post]');
    if (pl && window.IPH_FEED && window.IPH_FEED.openPost && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); window.IPH_FEED.openPost(pl.dataset.iphPost); return; }
    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'close') { close(); return; }
      if (a === 'back' && S.view === 'invite' && S.thread) { S.view = 'thread'; S.err = ''; S.pick = new Set(); delete panel.dataset.thread; render(); return; }
      if (a === 'invite' && S.thread) {
        S.query = ''; S.peopleFor = null; S.pick = new Set(); S.err = ''; S.gname = '';
        if (S.thread.with.group) { S.view = 'ginfo'; S.gname = S.thread.with.name || ''; S.ginfoAdd = true; S.inviteBack = true; }
        else S.view = 'invite';
        render(); findPeople(); return;
      }
      if (a === 'icreate') { createFromChat(); return; }
      if (a === 'gallow') { e.preventDefault(); groupAct('allow'); return; }
      if (a === 'back' && S.view === 'ginfo' && S.thread) { S.inviteBack = false; S.view = 'thread'; S.err = ''; delete panel.dataset.thread; render(); return; }
      if (a === 'editcancel') { stopEdit(true); panel.querySelector('.ims-input')?.focus(); return; }
      if (a === 'replycancel') { stopReply(); panel.querySelector('.ims-input')?.focus(); return; }
      if (a === 'delthread') { if (S.thread && S.thread.id) clearThread(S.thread.id); return; }
      if (a === 'pins') { S.pinsOpen = !S.pinsOpen; render(); return; }
      if (a === 'back') { if (F) { F = null; fwdEl.remove(); } typingStop(); stopEdit(false); stopReply(); S.view = 'inbox'; S.thread = null; S.query = ''; S.err = ''; delete panel.dataset.thread; render(); loadInbox(); poll(); return; }
      if (a === 'new') { S.view = 'new'; S.query = ''; S.peopleFor = null; render(); findPeople(); return; }
      if (a === 'alerts') {
        window.IPH_ALERTS.toggle().then(r => {
          if (r === 'denied' && window.IPH_ALERTS.app) dlg().alert('Notifications for the InhinyeroPH app are turned off. Open your phone\'s Settings, then Apps, InhinyeroPH, Notifications, turn them on, and tap this bell again.', { title: 'Alerts are blocked' });
          else if (r === 'denied') dlg().alert('Your browser is blocking alerts from InhinyeroPH. Allow notifications for this site in the browser settings (the icon at the left of the address bar), then try again.', { title: 'Alerts are blocked' });
          if (r === 'homescreen') dlg().alert('On iPhone and iPad, alerts work in the InhinyeroPH Home Screen app. In Safari, tap the Share button, then "Add to Home Screen". Open InhinyeroPH from your Home Screen, sign in, and tap this bell again.', { title: 'Add InhinyeroPH to your Home Screen' });
          render();
        });
        return;
      }
      if (a === 'sound') { try { localStorage.setItem(SOUND_KEY, soundOn() ? 'off' : 'on'); } catch (_) {} unlockAudio(); if (soundOn()) { lastDing = 0; ding(); } render(); return; }
      if (a === 'newgroup') { S.view = 'group'; S.query = ''; S.peopleFor = null; S.pick = new Set(); S.gname = ''; S.err = ''; render(); findPeople(); return; }
      if (a === 'gcreate') { createGroup(); return; }
      if (a === 'ginfo') { S.view = 'ginfo'; S.gname = S.thread.with.name || ''; S.ginfoAdd = false; S.pick = new Set(); S.err = ''; render(); return; }
      if (a === 'grename') { groupAct('rename'); return; }
      if (a === 'gadd') { S.ginfoAdd = true; S.query = ''; S.peopleFor = null; S.pick = new Set(); render(); findPeople(); return; }
      if (a === 'gaddcancel') { S.ginfoAdd = false; S.pick = new Set(); if (S.inviteBack) { S.inviteBack = false; S.view = 'thread'; delete panel.dataset.thread; } render(); return; }
      if (a === 'gaddsave') { groupAct('add'); return; }
      if (a === 'gleave') { groupAct('leave'); return; }
      if (a === 'older') { loadOlder(); return; }
      if (a === 'signin') { close(); const b = document.getElementById('loginButton'); if (b) b.click(); else location.hash = '#members-login'; return; }
      if (a === 'register') { close(); return; }
      if (a === 'conn-request') { connectAct('request'); return; }
      if (a === 'conn-accept') { connectAct('accept'); return; }
      if (a === 'buzz') { sendBuzz(); return; }
      if (a === 'emoji') { const ta = panel.querySelector('.ims-input'); if (!ta || ta.disabled) return; S.reactPick = false; toggleEmoji(); return; }
      if (a === 'reactmore') { S.reactPick = true; toggleEmoji(true); panel.querySelector('.ims-emoji button')?.focus(); return; }
    }
    const rb = e.target.closest('[data-reactbtn]');
    if (rb) { S.reactFor = S.reactFor === rb.dataset.reactbtn ? null : rb.dataset.reactbtn; S.reactPick = false; toggleEmoji(false); render(); return; }
    const rp = e.target.closest('[data-rx-pick]');
    if (rp && S.reactFor) { react(S.reactFor, rp.dataset.rxPick); return; }
    const rx = e.target.closest('[data-rx]');
    if (rx) { react(rx.dataset.rx, rx.dataset.e); return; }
    const em = e.target.closest('[data-emoji]');
    if (em && S.reactPick && S.reactFor) { react(S.reactFor, em.dataset.emoji); return; }
    if (em) {
      const ta = panel.querySelector('.ims-input'); if (!ta || ta.disabled) return;
      const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
      if (ta.value.length + em.dataset.emoji.length > ta.maxLength) return;
      ta.setRangeText(em.dataset.emoji, a, b, 'end'); ta.focus();
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (!e.target.closest('.ims-emoji')) { toggleEmoji(false); S.reactPick = false; }
    if (S.reactFor && !e.target.closest('.ims-rbar')) { S.reactFor = null; render(); }
    if (S.menuFor && !e.target.closest('.ims-mmenu, [data-mmore]')) { S.menuFor = null; render(); }
    // Tapping a message shows its date and time under it (tap again to hide).
    const tb = e.target.closest('.ims-msg[data-when] .ims-bubble');
    if (tb && !e.target.closest('a, button') && !(window.getSelection && String(window.getSelection()))) { const id = tb.closest('.ims-msg').dataset.mid; S.timeFor = S.timeFor === id ? null : id; render(); }
    const tr = e.target.closest('.ims-row[data-thread]');
    if (tr) { const t = S.threads.find(x => x.id === tr.dataset.thread); if (t) { S.query = ''; openThread(t); } return; }
    const pr = e.target.closest('[data-person]');
    if (pr) { const name = pr.dataset.person; S.query = ''; const known = S.threads.find(t => t.with.username === name); if (known) openThread(known); else openWith(name); return; }
    if (e.target.closest('.ims-mmenu')) { S.menuFor = null; render(); }   // choosing from a message's menu closes it
    const ed = e.target.closest('[data-edit]');
    if (ed) { startEdit(ed.dataset.edit); return; }
    const mm = e.target.closest('[data-mmore]');
    if (mm) {
      S.menuFor = S.menuFor === mm.dataset.mmore ? null : mm.dataset.mmore; render();
      // Near the top of the conversation the menu opens downward, so it is never cut off.
      const menu = S.menuFor && panel.querySelector('.ims-mmenu'), box = panel.querySelector('.ims-msgs');
      if (menu && box && menu.getBoundingClientRect().top < box.getBoundingClientRect().top + 4) menu.classList.add('down');
      return;
    }
    const fw = e.target.closest('[data-forward]');
    if (fw) { openForward(fw.dataset.forward); return; }
    const pn = e.target.closest('[data-pin]');
    if (pn) { pinMessage(pn.dataset.pin, pn.dataset.on === '1'); return; }
    const rpl = e.target.closest('[data-reply]');
    if (rpl) { startReply(rpl.dataset.reply); return; }
    const jmp = e.target.closest('[data-jump]');
    if (jmp) { jumpTo(jmp.dataset.jump); return; }
    const un = e.target.closest('[data-unsend]');
    if (un) { if (S.editing === un.dataset.unsend) stopEdit(true); unsend(un.dataset.unsend); return; }
    const pt = e.target.closest('[data-pinthread]');
    if (pt) { pinThread(pt.dataset.pinthread, pt.dataset.on === '1'); return; }
    const dt = e.target.closest('[data-delthread]');
    if (dt) { clearThread(dt.dataset.delthread); return; }
    if (e.target.closest('[data-act="record"]')) { startRecording(); return; }
    if (e.target.closest('[data-act="rec-cancel"]')) { stopRecording(false); return; }
    if (e.target.closest('[data-act="rec-send"]')) { stopRecording(true); return; }
    const vp = e.target.closest('.ims-voice-play');
    if (vp) { toggleVoice(vp.closest('.ims-voice')); return; }
    const vt = e.target.closest('.ims-voice-track');
    if (vt) { seekVoice(vt.closest('.ims-voice'), e); return; }
    if (e.target.closest('[data-act="attach"]')) { if (!S.editing) panel.querySelector('.ims-file:not(.ims-cam)')?.click(); return; }
    if (e.target.closest('[data-act="camera"]')) { if (!S.editing) panel.querySelector('.ims-cam')?.click(); return; }
    if (e.target.closest('[data-act="unattach"]')) { dropAttach(S.thread); return; }
    const mo = e.target.closest('[data-media-open]');
    if (mo) { viewMedia(mo.dataset.mediaOpen); return; }
    const rt = e.target.closest('[data-retry]');
    if (rt && S.thread) { const m = S.thread.messages.get(rt.dataset.retry); if (m) { S.thread.messages.delete(m.id); send(m.body, null, m.att, m.replyId); } }
  });
  function toggleEmoji(force) {
    const box = panel.querySelector('.ims-emoji'), btn = panel.querySelector('.ims-emoji-btn');
    if (!box) return;
    const show = force ?? box.hidden;
    box.hidden = !show; btn.setAttribute('aria-expanded', String(show));
  }
  panel.addEventListener('input', e => {
    if (e.target.matches('.ims-gname')) { S.gname = e.target.value; return; }
    if (e.target.matches('[data-pick]')) return;
    if (e.target.matches('.ims-search input, .ims-to input')) {
      S.query = e.target.value;
      if (S.view === 'inbox') { render(); if (S.query.trim()) findPeople(); }
      else { if (S.view === 'group' || S.view === 'ginfo' || S.view === 'invite') render(); findPeople(); }
    }
    if (e.target.matches('.ims-input')) { grow(e.target); panel.querySelector('.ims-send').disabled = !canSend(S.thread, e.target); if (!S.editing) typingPing(e.target); }
  });
  // ---------------------------------------------------------------- pasting and dropping photos and videos
  // A picture pasted into the message box (a screenshot, a copied image) or a photo or video dropped on the open
  // conversation is attached the same way as one chosen with the Photo or video button.
  const canAttach = () => {
    const btn = panel.querySelector('.ims-attach-btn'), ta = panel.querySelector('.ims-input');
    // Only while a message can be written here (not before you are connected, or in a conversation that is closed).
    if (!ta || ta.disabled || ta.readOnly) return false;
    return S.open && S.view === 'thread' && !!S.thread && !S.thread.with.gone && !S.editing && !!btn && !btn.disabled && !btn.closest('[hidden]');
  };
  const mediaFiles = list => [...(list || [])].filter(f => /^(image|video)\//.test(f.type || '') || /\.(jpe?g|png|webp|gif|heic|mp4|mov|webm)$/i.test(f.name || '') || FILE_EXT.test(f.name || ''));
  function attachFrom(files) {
    const media = mediaFiles(files);
    if (!media.length) { S.err = 'You can send photos, videos, and PDF, Word, Excel, PowerPoint, text, CSV, ZIP, DWG, DXF or APK files.'; render(); return; }
    pickMedia(S.thread, media[0]).then(() => {
      if (media.length > 1) { S.err = 'One photo or video at a time: the first one was attached.'; render(); }
    });
  }
  panel.addEventListener('paste', e => {
    if (!e.target.matches || !e.target.matches('.ims-input') || !canAttach()) return;
    const files = [...(e.clipboardData && e.clipboardData.files || [])];
    if (!mediaFiles(files).length) return;   // plain text pastes as usual
    e.preventDefault();
    attachFrom(files);
  });
  let dragDepth = 0;
  const hasFiles = e => [...(e.dataTransfer && e.dataTransfer.types || [])].includes('Files');
  const dragOff = () => { dragDepth = 0; panel.classList.remove('ims-dragging'); };
  panel.addEventListener('dragenter', e => { if (!hasFiles(e) || !canAttach()) return; e.preventDefault(); dragDepth++; panel.classList.add('ims-dragging'); });
  panel.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = canAttach() ? 'copy' : 'none'; });
  panel.addEventListener('dragleave', e => { if (!hasFiles(e)) return; if (--dragDepth <= 0) dragOff(); });
  panel.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); dragOff();
    if (canAttach()) attachFrom(e.dataTransfer.files);
  });
  addEventListener('dragend', dragOff); addEventListener('drop', dragOff);

  panel.addEventListener('change', e => {
    if (e.target.matches('.ims-file')) { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f && S.thread) pickMedia(S.thread, f); return; }
    const c = e.target.closest('[data-pick]');
    if (!c) return;
    if (c.checked) S.pick.add(c.dataset.pick); else S.pick.delete(c.dataset.pick);
    render();
  });
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape' && S.editing) { e.stopPropagation(); stopEdit(true); return; }
    if (e.key === 'Escape' && S.replyTo) { e.stopPropagation(); stopReply(); return; }
    if (e.key === 'Escape' && S.reactFor) { e.stopPropagation(); S.reactFor = null; S.reactPick = false; toggleEmoji(false); render(); return; }
    if (e.key === 'Escape' && panel.querySelector('.ims-emoji:not([hidden])')) { e.stopPropagation(); toggleEmoji(false); panel.querySelector('.ims-input')?.focus(); return; }
    if (e.key === 'Escape') { e.stopPropagation(); if (S.view !== 'inbox' && me()) panel.querySelector('[data-act="back"]')?.click(); else close(); return; }
    if (e.target.matches('.ims-input') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); panel.querySelector('.ims-compose').requestSubmit(); }
  });
  panel.addEventListener('submit', e => {
    if (!e.target.matches('.ims-compose')) return;
    e.preventDefault();
    const ta = panel.querySelector('.ims-input'), t = S.thread, body = M() ? M().encode(ta.value.trim()) : ta.value.trim();
    if (!t || t.with.gone) return;
    if (S.editing) { if (!body) return; ta.value = ''; grow(ta); panel.querySelector('.ims-send').disabled = true; toggleEmoji(false); const id = S.editing; stopEdit(false); editMsg(id, body); return; }
    const att = t.attach && t.attach.ready ? t.attach : null;
    if (!body && !att) return;
    ta.value = ''; grow(ta); ta.focus(); toggleEmoji(false);
    t.attach = null; trayRender(t);
    panel.querySelector('.ims-send').disabled = true;
    const replyId = S.replyTo; stopReply(); typingStop(true);
    send(body, null, att, replyId);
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

  window.IPH_MESSENGER = { open, close, openWith, openThreadId, get unread() { return S.unread; },
    // The member whose conversation is on screen now (connect.js doesn't pop up their messages).
    get activeWith() { return S.open && S.view === 'thread' && S.thread && !document.hidden ? S.thread.with.username || S.thread.id : null; } };
})();
