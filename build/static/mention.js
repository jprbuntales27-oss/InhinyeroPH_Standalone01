/* InhinyeroPH @mentions in Messenger, the Forum and the Feed.
   Typing "@" and part of a name opens a list of matching members (your connections first, from GET /api/mentions,
   or a list the page gives, such as the members of a group chat). Picking one puts "@Full Name" in the box; when the
   text is sent, encode() turns each picked "@Full Name" into the token @[Full Name](username), which the Worker
   (dist/src/worker.js, "mentions") checks, notifies and gives back with the member's current name.
   window.IPH_MENTION:
     watch(selector[, opts]) / attach(textarea[, opts])  the picker on matching boxes, now and whenever they appear;
                              opts.people(query) may return the members to offer instead of asking the server;
                              an entry { insert: 'everyone', name, note } puts "@everyone" in the box (group chats)
     encode(text)             picked "@Name" -> tokens, before sending
     edit(text)               a saved text for a box being edited: tokens -> "@Name", remembered for encode()
     html(text[, fmt[, nameFor]])  safe HTML: fmt (default: escape) for the text between mentions, profile links for
                              the mentions; nameFor(username) may give a newer name than the one saved
     plain(text[, nameFor])   "@Name" text for previews and snippets
     protect(text)            { text, restore(html) }: for a formatter (the Forum's md) that must not see the tokens
   Plain spans are used for the list: the forum page styles every button. */
(() => {
  'use strict';
  if (window.IPH_MENTION) return;
  const RE = /@\[([^\[\]\n]{1,120})\]\(([a-z0-9_]{3,20})\)/g;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clean = n => String(n || '').replace(/^Engr\.\s+/, '').replace(/[\[\]\n]/g, '').trim();

  // ---------------------------------------------------------------- showing saved text
  const nameOf = (u, saved, nameFor) => clean((nameFor && nameFor(u)) || saved) || saved;
  const link = (u, name) => `<a class="iph-mention" href="#members" data-mention="${esc(u)}">@${esc(name)}</a>`;
  function html(text, fmt = esc, nameFor) {
    const s = String(text ?? '');
    let out = '', i = 0;
    for (const m of s.matchAll(RE)) {
      out += fmt(s.slice(i, m.index)) + link(m[2], nameOf(m[2], m[1], nameFor));
      i = m.index + m[0].length;
    }
    return out + fmt(s.slice(i));
  }
  const plain = (text, nameFor) => String(text ?? '').replace(RE, (m, n, u) => '@' + nameOf(u, n, nameFor));
  function protect(text) {
    const found = [];
    const out = String(text ?? '').replace(RE, (m, n, u) => { found.push([u, n]); return '\u0001' + (found.length - 1) + '\u0001'; });
    return { text: out, restore: h => String(h).replace(/\u0001(\d+)\u0001/g, (m, i) => found[+i] ? link(found[+i][0], found[+i][1]) : '') };
  }
  // A mention opens the member's profile (from a framed page such as the Forum, through the main page).
  function openProfile(u) {
    let C = window.IPH_CONNECT;
    try { if (!C && window.parent !== window) C = window.parent.IPH_CONNECT; } catch (_) {}
    if (C && C.openProfile) C.openProfile(u);
    else { try { sessionStorage.setItem('iph_open_profile', u); } catch (_) {} location.hash = '#members'; }
  }
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a.iph-mention[data-mention]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); e.stopPropagation();
    openProfile(a.dataset.mention);
  }, true);

  // ---------------------------------------------------------------- sending
  const picked = new Map();   // "Full Name" -> username
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function encode(text) {
    let s = String(text ?? '');
    for (const [name, u] of [...picked].sort((a, b) => b[0].length - a[0].length)) {
      s = s.replace(new RegExp('@' + reEsc(name) + '(?![\\p{L}\\p{M}\\p{N}_])', 'gu'), `@[${name}](${u})`);
    }
    return s;
  }
  function edit(text) {
    return String(text ?? '').replace(RE, (m, n, u) => { const name = clean(n) || n; picked.set(name, u); return '@' + name; });
  }

  // ---------------------------------------------------------------- the list
  const CSS = `
.iphm-pop{position:fixed;z-index:2147483000;min-width:240px;max-width:min(340px,calc(100vw - 16px));max-height:280px;overflow-y:auto;padding:6px;border:1px solid #e3e3e8;border-radius:14px;background:#fff;box-shadow:0 10px 30px rgba(0,0,0,.14);font:14px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d1d1f}
.iphm-pop[hidden]{display:none}
.iphm-opt{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:10px;cursor:pointer;user-select:none}
.iphm-opt[aria-selected="true"],.iphm-opt:hover{background:#f0f4ff}
.iphm-av{flex:0 0 auto;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;overflow:hidden;font-size:12px;font-weight:600;background:#e8eefc;color:#1d4fa8}
.iphm-av img{width:100%;height:100%;object-fit:cover}
.iphm-main{min-width:0;display:flex;flex-direction:column}
.iphm-main b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iphm-main small{color:#6e6e73;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iphm-note{padding:8px 10px;color:#6e6e73;font-size:13px}
a.iph-mention{color:#0a66c2;font-weight:600;text-decoration:none;border-radius:4px}
a.iph-mention:hover{text-decoration:underline}
a.iph-mention:focus-visible{outline:2px solid #0a66c2;outline-offset:1px}
.iph-everyone{color:#0a66c2;font-weight:600;background:#e8f0fe;border-radius:4px;padding:0 2px}
.iphm-av.iphm-all{background:#0a66c2;color:#fff;font-size:15px}`;
  const style = doc => {
    if (doc.getElementById('iph-mention-css')) return;
    const s = doc.createElement('style'); s.id = 'iph-mention-css'; s.textContent = CSS; (doc.head || doc.documentElement).append(s);
  };
  style(document);

  const QUERY = /(?:^|[\s(\[{"'“])@([\p{L}\p{M}\p{N}_.'’-]{0,30}(?: [\p{L}\p{M}\p{N}_.'’-]{1,30}){0,3})$/u;
  const cache = new Map();
  async function serverPeople(q) {
    const k = q.toLowerCase();
    if (cache.has(k)) return cache.get(k);
    const r = await fetch('/api/mentions?q=' + encodeURIComponent(q), { credentials: 'same-origin' });
    if (!r.ok) return [];
    const d = await r.json();
    const list = (d.people || []).map(p => ({ ...p, name: clean(p.name) }));
    cache.set(k, list);
    return list;
  }
  const HUES = [211, 262, 330, 24, 145, 188, 45, 290];
  function face(p) {
    if (p.insert) return '<span class="iphm-av iphm-all" aria-hidden="true">@</span>';
    if (p.photo && /^(data:image\/(jpeg|png|webp);base64,|\/api\/avatars\/)/.test(p.photo)) return `<span class="iphm-av"><img src="${esc(p.photo)}" alt=""></span>`;
    let h = 0; for (const c of p.username || '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const hue = HUES[h % HUES.length], ini = clean(p.name).split(/\s+/).filter(Boolean).map(w => [...w][0]).slice(0, 2).join('').toUpperCase();
    return `<span class="iphm-av" style="background:hsl(${hue} 70% 92%);color:hsl(${hue} 55% 38%)" aria-hidden="true">${esc(ini || '?')}</span>`;
  }

  let uid = 0;
  function attach(ta, opts = {}) {
    if (!ta || ta.dataset.iphMention) return;
    ta.dataset.iphMention = '1';
    const doc = ta.ownerDocument, id = 'iphm' + (++uid);
    style(doc);
    const pop = doc.createElement('div');
    pop.className = 'iphm-pop'; pop.id = id; pop.hidden = true; pop.setAttribute('role', 'listbox'); pop.setAttribute('aria-label', 'Mention a member');
    // Inside a modal <dialog> (the top layer) the list must be in the dialog, or it would show behind it.
    const host = () => ta.closest('dialog[open]') || doc.body;
    host().append(pop);
    ta.setAttribute('aria-autocomplete', 'list');
    let items = [], sel = 0, q = null, start = 0, seq = 0, timer = 0;

    const close = () => {
      if (pop.hidden && q === null) return;
      pop.hidden = true; q = null; items = [];
      ta.removeAttribute('aria-controls'); ta.removeAttribute('aria-activedescendant');
    };
    function place() {
      const r = ta.getBoundingClientRect(), vh = doc.defaultView.innerHeight, vw = doc.defaultView.innerWidth;
      const h = Math.min(pop.offsetHeight || 200, 280);
      const below = vh - r.bottom >= h + 8 || r.top < h + 8;
      pop.style.top = (below ? Math.min(r.bottom + 4, vh - h - 4) : r.top - h - 4) + 'px';
      pop.style.left = Math.max(8, Math.min(r.left, vw - pop.offsetWidth - 8)) + 'px';
    }
    function show() {
      if (!items.length) {
        if (q && q.includes(' ')) { close(); return; }
        pop.innerHTML = `<div class="iphm-note">${q ? 'No members match “' + esc(q) + '”' : 'Type a name to mention someone'}</div>`;
      } else {
        sel = Math.min(sel, items.length - 1);
        pop.innerHTML = items.map((p, i) => `<span class="iphm-opt" role="option" id="${id}-${i}" data-i="${i}" aria-selected="${i === sel}">${face(p)}
          <span class="iphm-main"><b>${esc(p.insert ? '@' + p.insert : p.name)}</b><small>${esc(p.note || [p.connected ? 'Connection' : '', p.discipline].filter(Boolean).join(' · ') || '@' + p.username)}</small></span></span>`).join('');
        ta.setAttribute('aria-activedescendant', `${id}-${sel}`);
      }
      ta.setAttribute('aria-controls', id);
      if (pop.parentNode !== host()) host().append(pop);
      pop.hidden = false; place();
    }
    async function lookup() {
      const mine = ++seq, query = q;
      let list = [];
      try { list = opts.people ? await opts.people(query) : await serverPeople(query); } catch (_) { list = []; }
      if (mine !== seq || q === null) return;
      items = (list || []).slice(0, 8); sel = 0; show();
    }
    function check() {
      if (ta.selectionStart !== ta.selectionEnd) { close(); return; }
      const before = ta.value.slice(0, ta.selectionStart), m = before.match(QUERY);
      if (!m) { close(); return; }
      const nq = m[1];
      start = ta.selectionStart - nq.length - 1;
      if (nq === q) return;
      q = nq;
      clearTimeout(timer);
      timer = setTimeout(lookup, opts.people ? 0 : 150);
    }
    function pick(i) {
      const p = items[i]; if (!p) return;
      const name = clean(p.name) || p.username, text = '@' + (p.insert || name) + ' ';
      if (!p.insert) picked.set(name, p.username);
      const end = ta.selectionStart;
      close();
      ta.focus();
      ta.setRangeText(text, start, end, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    ta.addEventListener('input', check);
    ta.addEventListener('click', check);
    ta.addEventListener('keyup', e => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) check(); });
    ta.addEventListener('keydown', e => {
      if (pop.hidden || e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (!items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        sel = (sel + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; show();
      } else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault(); e.stopPropagation(); pick(sel);
      }
    });
    ta.addEventListener('blur', () => setTimeout(() => { if (doc.activeElement !== ta) close(); }, 150));
    pop.addEventListener('mousedown', e => e.preventDefault());
    pop.addEventListener('click', e => { const o = e.target.closest('[data-i]'); if (o) pick(+o.dataset.i); });
    doc.defaultView.addEventListener('scroll', () => { if (!pop.hidden) place(); }, true);
    doc.defaultView.addEventListener('resize', () => { if (!pop.hidden) place(); });
    boxes.add([ta, pop]);
  }
  // A box that leaves the page takes its list with it.
  const boxes = new Set();
  const prune = () => boxes.forEach(b => { if (!b[0].isConnected) { b[1].remove(); boxes.delete(b); } });

  function watch(selector, opts) {
    const run = () => { prune(); document.querySelectorAll(selector).forEach(ta => attach(ta, opts)); };
    run();
    let pending = 0;
    new MutationObserver(() => { if (!pending) { pending = 1; requestAnimationFrame(() => { pending = 0; run(); }); } })
      .observe(document.documentElement, { childList: true, subtree: true });
  }

  // @everyone in already escaped HTML (group chats): highlighted, not a link. Not inside URLs or addresses.
  const everyone = h => String(h).replace(/(^|[\s(>])@everyone(?![\w-])/gi, '$1<span class="iph-everyone">@everyone</span>');

  // For editors that are not text boxes (static/editor.js, the Forum's formatted editor): the same search, faces and
  // remembered names, with the editor drawing its own list.
  const remember = (name, username) => { if (name && username) picked.set(clean(name), username); };
  window.IPH_MENTION = { attach, watch, encode, edit, html, plain, protect, openProfile, everyone, QUERY, people: serverPeople, face, clean, remember };
})();
