/* InhinyeroPH home news feed.
   A LinkedIn-style home page: members post, and other members mark posts Helpful, comment, share, save and report.
   Posts, comments and Helpful marks live on the server (/api/feed, src/worker.js); Save stays in this browser.
   "+ Connect" on a post sends a connection request (connect.js). "For you" shows trending posts first, then posts that are
   new or have new comments or replies, then the rest in a random order that favours your connections and popular posts. New forum discussions appear here too, as forum cards.
   The feed fills #iphFeed, which build/patches.py adds at the top of <main>. While Home is showing, body has the class
   iph-home and feed.css hides the old landing sections; any link to one of them shows the landing page again. */
(function () {
  'use strict';
  const root = document.getElementById('iphFeed');
  // The feed's event handlers also run in the post modal (openPostModal), so a post works the same there.
  const HANDLERS = [], on = (ev, fn, opt) => { HANDLERS.push([ev, fn, opt]); root.addEventListener(ev, fn, opt); };
  let modalEl = null;
  const modalOpen = () => !!(modalEl && modalEl.open);
  const scope = () => (modalOpen() ? modalEl : root);
  if (!root) return;

  // Keep in step with FEED_DISCIPLINES in dist/src/worker.js.
  const DISCIPLINES = [
    ['Electrical', 'bolt'], ['Mechanical', 'gear'], ['Civil & Structural', 'building'], ['HVAC', 'wind'],
    ['Plumbing & Fire Protection', 'drop'], ['Instrumentation & Controls', 'meter'], ['Piping & Process', 'pipe'],
    ['Construction & Project Management', 'helmet'], ['Careers & Licensure', 'cap'], ['General Engineering', 'globe'],
  ];
  const KINDS = {
    post: { label: 'Post', verb: 'Create a post', meta: 'Post' },
    question: { label: 'Question', verb: 'Ask an engineering question', meta: 'Question' },
    article: { label: 'Article', verb: 'Write an article', meta: 'Article' },
    calculation: { label: 'Calculation', verb: 'Share a calculation', meta: 'Calculation' },
  };
  // Categories for Ask, the same as the Forum page's (build/patches.py, _FORUM_CATEGORIES). Each entry is
  // [category, feed discipline, sub-categories]; a question is filed under its sub-category, or its category when it has none.
  // Student's sub-categories are the Forum's Student subforums (Ask a Question shows the same list).
  const ASK_CATEGORIES = [
    ['Student', 'Careers & Licensure', [
      ['Engineering Subjects', 'Careers & Licensure'], ['Board Exam Preparation', 'Careers & Licensure'],
      ['Thesis and Capstone Projects', 'Careers & Licensure'], ['Internships and OJT', 'Careers & Licensure'],
      ['Scholarships and Schools', 'Careers & Licensure'], ['Others', 'Careers & Licensure']]],
    ['Engineering Design', 'General Engineering', [
      ['Electrical Engineering', 'Electrical'], ['Electronics Engineering', 'Electrical'], ['Communications Engineering', 'Electrical'],
      ['Mechanical Engineering', 'Mechanical'], ['Plumbing Engineering', 'Plumbing & Fire Protection'],
      ['Fire Protection Engineering', 'Plumbing & Fire Protection'], ['Piping Engineering', 'Piping & Process'],
      ['Process Engineering', 'Piping & Process'], ['Instrumentation and Control', 'Instrumentation & Controls'],
      ['BMS and ELV', 'Instrumentation & Controls'], ['Civil and Structural', 'Civil & Structural'], ['Architectural', 'Civil & Structural'],
      ['Cathodic Protection', 'General Engineering']]],
    ['Construction and Installation', 'Construction & Project Management'],
    ['Testing and Commissioning', 'Construction & Project Management'],
    ['Project and Design Management', 'Construction & Project Management'],
    ['Engineering Codes and Standards', 'General Engineering'],
    ['Engineering Software', 'General Engineering'],
    ['Careers and Professional Development', 'Careers & Licensure'],
    ['Others', 'General Engineering'],
  ];
  const LIMITS = { post: [0, 3000], question: [10, 5000], article: [10, 20000], calculation: [10, 8000] };
  const MIN_BODY = { post: 1, question: 0, article: 100, calculation: 30 };
  const REPORT_REASONS = ['Incorrect or unsafe technical content', 'Confidential or proprietary information', 'Disrespectful behaviour', 'Spam or promotion', 'Not a real name or impersonation', 'Other'];
  const TABS = [['all', 'For you'], ['connections', 'Connections'], ['question', 'Questions'], ['unanswered', 'Unanswered'], ['saved', 'Saved']];
  const KEY_SAVED = 'iph_feed_saved';
  const FORUM_KIND = { label: 'Forum', meta: 'Forum discussion' };
  const TOOL_KIND = { label: 'New tool', meta: 'New engineering tool' };

  const ICONS = {
    bolt: '<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    building: '<path d="M3 21V8h8V3h10v18zM6 12h2m-2 4h2m6-8h4m-4 4h4m-4 4h4"/>',
    wind: '<path d="M2 8h14a3 3 0 1 0-3-3M2 12h18a2 2 0 1 1-2 2M2 16h10a3 3 0 1 1-3 3"/>',
    drop: '<path d="M12 2.7 6.3 9a7 7 0 1 0 11.4 0z"/>',
    meter: '<circle cx="12" cy="13" r="8"/><path d="m12 13 4-4M8 17h8"/>',
    pipe: '<path d="M3 7h10a4 4 0 0 1 4 4v10h4V11a8 8 0 0 0-8-8H3z"/>',
    helmet: '<path d="M3 17h18v3H3zM5 17v-3a7 7 0 0 1 14 0v3M10 6v6m4-6v6"/>',
    cap: '<path d="m2 9 10-5 10 5-10 5zM6 11v5c4 3 8 3 12 0v-5m4-2v6"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    calc: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8v4H8zM8 14h1m3 0h1m3 0h0M8 18h1m3 0h1m3 0h0"/>',
    tool: '<path d="m14.7 6.3 3-3a5 5 0 0 1-6.6 6.6l-7.4 7.4a2 2 0 0 0 2.8 2.8l7.4-7.4a5 5 0 0 1 6.6-6.6l-3 3-2.4-.4z"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v5m10-5v5M3 10h18"/>',
    chart: '<path d="M3 3v18h18M7 15l4-4 3 3 6-7"/>',
    forum: '<path d="M3 4h14v11H9l-6 4zM19 8h2v11h-3l-4 3v-4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
    save: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    like: '<path d="M7 10v11H3V10zM7 10l4-7c2 0 3 1.5 2.5 4L13 10h6a2 2 0 0 1 2 2.3l-1.3 7A2 2 0 0 1 17.7 21H7"/>',
    comment: '<path d="M21 12a8 8 0 0 1-11.8 7L3 21l2-5.6A8 8 0 1 1 21 12z"/>',
    send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
    repost: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
    ask: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 1 1 4.1 2.8c-.8.4-1.2 1-1.2 1.9V14M12 17.5h0"/>',
    article: '<path d="M5 3h14v18H5zM8 7h8M8 11h8M8 15h5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2m-9 0 1 15h8l1-15"/>',
    flag: '<path d="M4 22V4m0 0h13l-2 4 2 4H4"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    up: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
    trend: '<path d="m3 17 6-6 4 4 8-8m-5 0h5v5"/>',
    rss: '<path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14"/><circle cx="6" cy="18" r="1.6" fill="currentColor" stroke="none"/>',
    logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/>',
    photo: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
    video: '<rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 10 6-3v10l-6-3z"/>',
  };
  const ico = (n, cls = 'fi') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const linkify = s => esc(s).replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]]/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer nofollow ugc">${u}</a>`);
  // Text with @mentions (static/mention.js): links as before, and each mention a link to the member's profile.
  const M = () => window.IPH_MENTION;
  const richText = s => M() ? M().html(s, linkify) : linkify(s);
  const $ = (sel, el = root) => el.querySelector(sel);
  const discIcon = d => (DISCIPLINES.find(x => x[0] === d) || [0, 'globe'])[1];

  // ---------------------------------------------------------------- state
  const A = window.IPH_ACCOUNT || null;
  const S = {
    tab: 'all', discipline: '', tag: '', q: '',
    posts: [], authors: {}, hasMore: false, loading: false, error: '', live: true,
    sidebars: null, open: new Set(), comments: {}, reply: null, freplies: {}, expanded: new Set(), shared: null, newCount: 0, reqId: 0,
    page: 0, seed: 1,
  };
  const readList = k => { try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch (_) { return []; } };
  const writeList = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v.slice(-300))); } catch (_) {} };
  let saved = readList(KEY_SAVED);
  const CN = () => window.IPH_CONNECT || null;
  const connStatus = id => (CN() ? CN().status(id) : 'none');
  const me = () => (A && A.user) || null;
  const myProfile = () => (A && A.profile) || {};
  // The signed-in member's own name as others see it ("Engr." first for PRC-licensed engineers).
  const myName = () => { const p = myProfile(), u = me(); return p.name ? (p.licensed ? 'Engr. ' : '') + p.name : u ? '@' + u.username : ''; };
  const meCard = () => ({ username: me().username, name: myName(), photo: myProfile().photo });
  const isMod = () => !!me() && (me().role === 'admin' || me().role === 'moderator');

  async function api(method, path, body) {
    const r = await fetch(path, {
      method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
    });
    let d = {};
    try { d = await r.json(); } catch (_) {}
    if (!r.ok) { const e = new Error(d.error || (r.status === 404 ? 'The feed service is not available here.' : 'Request failed (' + r.status + ').')); e.status = r.status; throw e; }
    return d;
  }

  let toastTimer;
  function toast(msg) {
    let t = document.querySelector('.iphf-toast');
    if (!t) { t = document.createElement('div'); t.className = 'iphf-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
  }

  function ago(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'Just now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    if (s < 7 * 86400) return Math.floor(s / 86400) + 'd';
    return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: new Date(ts).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).format(new Date(ts));
  }
  const fullDate = ts => new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts));

  const initialsOf = n => String(n || '').replace(/^Engr\.\s+/, '').split(/\s+/).filter(Boolean).map(w => [...w][0]).slice(0, 2).join('').toUpperCase();
  function avatar(a, size = '') {
    const cls = 'iphf-av' + (size ? ' ' + size : '');
    if (a && a.system) return `<span class="${cls} iphf-av-sys"><img src="/badges/inhinyeroph-avatar.png" alt=""></span>`;
    if (a && a.photo && /^(data:image\/(jpeg|png|webp);base64,|\/api\/avatars\/)/.test(a.photo)) return `<span class="${cls}"><img src="${esc(a.photo)}" alt=""></span>`;
    const txt = a && a.name && !a.name.startsWith('@') ? initialsOf(a.name) : ((a && a.username) || '').slice(0, 2);
    return `<span class="${cls}" aria-hidden="true">${esc(txt) || ico('user')}</span>`;
  }
  const author = id => S.authors[id] || { id, username: '', former: true };
  // Members appear under their real name; the username is only a fallback for an old account without one.
  const handle = a => a.former || !a.username ? 'Former member' : a.name || '@' + a.username;
  const roleBadge = a => a.system ? '<span class="iphf-badge">Official</span>' : a.role === 'admin' ? '<span class="iphf-badge">Admin</span>' : a.role === 'moderator' ? '<span class="iphf-badge">Moderator</span>' : '';
  const headline = a => [a.discipline, a.title].filter(Boolean).join(' · ') || (a.former ? '' : 'InhinyeroPH member');

  // ---------------------------------------------------------------- page frame
  root.innerHTML = `<div class="iphf-wrap">
    <div class="iphf-layout">
      <aside class="iphf-col iphf-left iphf-side" aria-label="Your profile and top contributors">
        <section class="iphf-card" id="iphfProfile"></section>
        <!-- The Engineering disciplines card (filter the feed by discipline) was removed on 2026-12-12. -->
        <section class="iphf-card iphf-pad"><h2 class="iphf-h">Top contributors</h2><p class="iphf-sub" style="margin:-4px 0 6px">Most active members in the last 30 days</p><div id="iphfTop"></div>
          <a class="iphf-more" href="#members">Discover members →</a></section>
      </aside>
      <section class="iphf-col" aria-label="Community feed">
        <section class="iphf-card iphf-composer" id="iphfComposer"></section>
        <div class="iphf-filters" id="iphfFilters"></div>
        <div class="iphf-feed" id="iphfFeedList" aria-live="polite"></div>
      </section>
      <aside class="iphf-col iphf-right iphf-side" aria-label="Trending and news">
        <!-- The Engineering tools card is gone: the header's Tools menu has the same links. Top contributors is in the left column. -->
        <!-- Trending: shown only while some posts or Forum discussions are trending (worker: out.hot). -->
        <section class="iphf-card iphf-pad" id="iphfTrendCard" hidden><h2 class="iphf-h">Trending now <span style="color:#0071e3">${ico('trend')}</span></h2><p class="iphf-sub" style="margin:-4px 0 4px">Most discussed in the last 7 days</p><div id="iphfTrending"></div></section>
        <!-- Engineering news from Philippine news sites (worker: GET /api/news). Hidden until stories arrive. -->
        <section class="iphf-card iphf-pad" id="iphfNewsCard" hidden><h2 class="iphf-h">Engineering news <span style="color:#f26522">${ico('rss')}</span></h2><p class="iphf-sub" style="margin:-4px 0 4px">Latest from Philippine news sites</p><div id="iphfNews"></div><p class="iphf-newsfrom" id="iphfNewsFrom"></p></section>
        <div class="iphf-foot"><a href="#aboutUs">About</a> · <a href="#contactUs">Contact</a> · <a href="#privacy-policy">Privacy</a> · <a href="#terms-of-use">Terms</a><br>InhinyeroPH © ${new Date().getFullYear()} · Engineering knowledge, shared.</div>
      </aside>
    </div></div>`;

  function renderProfile() {
    const el = $('#iphfProfile'), u = me();
    if (!u) {
      el.innerHTML = `<div class="iphf-cover"></div><div class="iphf-prof iphf-guest">${avatar(null)}<h2>Welcome to InhinyeroPH</h2>
        <p>Sign in to post, comment and mark answers helpful. Reading is open to everyone.</p>
        <button class="iphf-btn primary block" type="button" data-signin>Sign in</button>
        <a class="iphf-btn outline block" href="#members-register">Register</a></div>`;
      return;
    }
    const p = myProfile(), st = (S.sidebars && S.sidebars.me) || { posts: 0, helpful: 0 };
    const cam = ''; // No camera button here: the photo is changed from the Me menu or the profile page.
    el.innerHTML = `<div class="iphf-cover"></div><div class="iphf-prof"><span class="iphf-avwrap">${avatar(meCard())}${cam}</span><h2>${esc(myName())}</h2>
      <p class="iphf-sub">${esc([p.discipline, p.title].filter(Boolean).join(' · ') || 'Complete your profile to introduce yourself')}</p>
      <div class="iphf-stats"><div><b>${st.posts}</b><span>Posts</span></div></div>
      <a class="iphf-link" href="#members-profile">${ico('user')}<span>My profile</span></a>
      <a class="iphf-link" href="#members-connections">${ico('user')}<span>My Connections</span><span class="n">${CN() ? CN().connections.length : 0}</span></a>
      ${CN() && CN().incoming.length ? `<a class="iphf-link" href="#members">${ico('like')}<span>Invitations</span><span class="n">${CN().incoming.length}</span></a>` : ''}
      <button class="iphf-link" type="button" data-signout>${ico('logout')}<span>Sign out</span></button></div>`;
  }

  function renderDisciplines() {
    if (!$('#iphfDisc')) return;   // the disciplines card was removed from the page
    $('#iphfDisc').innerHTML = DISCIPLINES.map(([n, i]) => `<button class="iphf-link${S.discipline === n ? ' on' : ''}" type="button" data-disc="${esc(n)}">${ico(i)}<span>${esc(n)}</span></button>`).join('');
  }

  function renderComposer() {
    const u = me();
    $('#iphfComposer').innerHTML = `<div class="iphf-compose-top">${avatar(u ? meCard() : null)}
      <button class="iphf-trigger" type="button" data-compose="post">${u ? 'Share your engineering knowledge…' : 'Sign in to share your engineering knowledge…'}</button></div>
      <div class="iphf-compose-opts">${[['photo', 'photo', 'Photo'], ['video', 'video', 'Video'], ['question', 'ask', 'Ask']]
        .map(([kind, icon, label]) => `<button type="button" data-compose="${kind}" aria-label="${label}" title="${label}">${ico(icon)}<span class="iphf-opt-label">${label}</span></button>`).join('')}</div>`;
  }

  function renderFilters() {
    const active = S.discipline || S.tag || S.q;
    $('#iphfFilters').innerHTML = `<div class="iphf-tabs" role="tablist" aria-label="Filter the feed">${TABS.map(([k, n]) =>
      `<button type="button" role="tab" aria-selected="${S.tab === k}" class="${S.tab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>
      ${active ? `<div class="iphf-active" style="flex-basis:100%;padding:0 0 10px">Showing
        ${S.discipline ? `<span class="iphf-chip">${esc(S.discipline)}<button type="button" data-clear="discipline" aria-label="Clear discipline">×</button></span>` : ''}
        ${S.tag ? `<span class="iphf-chip">#${esc(S.tag)}<button type="button" data-clear="tag" aria-label="Clear topic">×</button></span>` : ''}
        ${S.q ? `<span class="iphf-chip">“${esc(S.q)}”<button type="button" data-clear="q" aria-label="Clear search">×</button></span>` : ''}</div>` : ''}`;
  }

  function renderSidebars() {
    const sb = S.sidebars || {};
    const hot = sb.hot || [], card = $('#iphfTrendCard');
    if (card) card.hidden = !hot.length;
    const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
    $('#iphfTrending').innerHTML = hot.map(h => {
      const forum = h.kind === 'forum' && h.threadId;
      const stats = [h.comments ? plural(h.comments, forum ? 'reply' : 'comment').replace('replys', 'replies') : '', h.reactions ? plural(h.reactions, 'reaction') : '', h.shares ? plural(h.shares, 'share') : ''].filter(Boolean).join(' · ');
      return `<button class="iphf-trend" type="button" ${forum ? `data-hot-thread="${esc(h.threadId)}"` : `data-hot-post="${esc(h.id)}"`}><em>${forum ? 'Forum' : esc(h.discipline || 'Feed')}</em><b>${esc(h.title)}</b><span>${esc(stats)}</span></button>`;
    }).join('');
    const top = sb.top || [];
    $('#iphfTop').innerHTML = top.length ? top.map((t, i) => { const a = author(t.author);
      return `<div class="iphf-rank">${avatar(a, 'sm')}<span style="min-width:0"><b>${esc(handle(a))}</b><span class="iphf-sub">${esc(a.discipline || 'Member')}</span></span><span class="n">#${i + 1}</span></div>`; }).join('')
      : '<p class="iphf-sub">No activity yet this month. Post, comment and help others to appear here.</p>';
  }

  // A member's name or picture opens their profile page in Community.
  const profLink = (a, inner, pic) => a && a.username && !a.former && !a.system
    ? `<button type="button" class="iphf-plink${pic ? ' pic' : ''}" data-profile="${esc(a.username)}"${pic ? ` title="View profile" aria-label="View the profile of ${esc(handle(a))}"` : ''}>${inner}</button>` : inner;

  // ---------------------------------------------------------------- posts
  function postHtml(p, opts = {}) {
    const a = author(p.author), own = p.own, isSaved = saved.includes(p.id), isOpen = S.open.has(p.id);
    const st = own || a.former || a.system ? 'self' : connStatus(p.author);
    const long = p.body.length > 360 || (p.body.match(/\n/g) || []).length > 5;
    const clamp = long && !S.expanded.has(p.id);
    const kind = p.kind === 'forum' ? FORUM_KIND : p.kind === 'tool' ? TOOL_KIND : KINDS[p.kind] || KINDS.post, forum = p.kind === 'forum';
    return `<article class="iphf-card${opts.shared ? ' iphf-shared' : ''}" data-post="${esc(p.id)}">
      ${opts.shared ? '<div class="iphf-shared-label">Shared post</div>' : ''}
      <div class="iphf-post-head">${profLink(a, avatar(a), true)}<div class="iphf-meta"><strong>${profLink(a, esc(handle(a)))}</strong>${roleBadge(a)}
        <div class="iphf-sub">${esc(headline(a))}</div>
        <div class="iphf-sub" title="${esc(fullDate(p.created))}">${p.trending ? '<span class="iphf-trending">Trending</span> ' : ''}${p.repost ? 'Shared a post' : esc(kind.meta)} · ${esc(p.discipline)} · ${esc(ago(p.created))}${p.edited ? ' · Edited' : ''}</div></div>
        ${st === 'none' ? '<button class="iphf-conn" type="button" data-act="connect">+ Connect</button>'
          : st === 'out' ? '<button class="iphf-conn pending" type="button" disabled>Pending</button>'
          : st === 'in' ? '<button class="iphf-conn accept" type="button" data-act="accept">Accept</button>' : ''}
        <button class="iphf-menu-btn" type="button" data-act="menu" aria-label="More actions for this post" aria-haspopup="menu">${ico('dots')}</button></div>
      <div class="iphf-post-body">${p.tag ? `<button class="iphf-tag" type="button" data-topic="${esc(p.tag)}">#${esc(p.tag)}</button>` : ''}
        ${p.title ? `<h3>${esc(p.title)}</h3>` : ''}
        ${p.body ? `<div class="iphf-text${clamp ? ' clamp' : ''}">${richText(p.body)}</div>${long ? `<button class="iphf-seemore" type="button" data-act="more">${clamp ? '…see more' : 'See less'}</button>` : ''}` : ''}
        ${forum ? `<button class="iphf-attach" type="button" data-act="forum">${ico('forum')}<span><b>Open in the Forum</b><span>See the full discussion on the Forum page</span></span><span class="arrow">${ico('arrow')}</span></button>` : ''}
        ${p.kind === 'tool' ? (p.tool && p.tool !== '*'
          ? `<a class="iphf-attach" href="#sizecalc-tool-${esc(p.tool)}">${ico('calc')}<span><b>Open the tool</b><span>Use it now in Engineering Tools</span></span><span class="arrow">${ico('arrow')}</span></a>`
          : `<a class="iphf-attach" href="#calculators">${ico('calc')}<span><b>Engineering Tools</b><span>See the full list of tools</span></span><span class="arrow">${ico('arrow')}</span></a>`) : ''}
        ${p.repost ? repostHtml(p.repost) : ''}
        ${p.kind === 'calculation' ? `<a class="iphf-attach" href="#calculators">${ico('calc')}<span><b>Check it with Engineering Tools</b><span>Open the InhinyeroPH calculators</span></span><span class="arrow">${ico('arrow')}</span></a>` : ''}
      </div>
      ${p.photo ? `<button class="iphf-photo" type="button" data-act="photo" aria-label="View photo full size"><img src="${photoUrl(p.photo)}" width="${+p.photo.w || 1}" height="${+p.photo.h || 1}" alt="Photo shared by ${esc(handle(a))}" loading="lazy" decoding="async"></button>` : ''}
      ${p.video ? `<div class="iphf-video"><video controls playsinline preload="metadata" width="${+p.video.w || 16}" height="${+p.video.h || 9}"${p.video.poster ? ` poster="${photoUrl({ id: p.video.poster })}"` : ''} src="${videoUrl(p.video)}" aria-label="Video shared by ${esc(handle(a))}"></video></div>` : ''}
      <div class="iphf-counts">${reactSummary(p)}${forum ? `<button type="button" data-act="comments">${p.replies || 0} ${p.replies === 1 ? 'reply' : 'replies'}</button>` : `<button type="button" data-act="comments">${p.comments} ${p.comments === 1 ? 'comment' : 'comments'}</button>`}${p.shares ? `<span class="iphf-shares">${p.shares} ${p.shares === 1 ? 'share' : 'shares'}</span>` : ''}</div>
      <div class="iphf-actions">
        ${reactButton(p)}
        ${forum ? `<button type="button" class="${isOpen ? 'on' : ''}" data-act="comments" aria-expanded="${isOpen}">${ico('forum')}Reply</button>` : `<button type="button" class="${isOpen ? 'on' : ''}" data-act="comments" aria-expanded="${isOpen}">${ico('comment')}Comment</button>`}
        <button type="button" data-act="share" aria-haspopup="menu">${ico('share')}Share</button>
        <button type="button" class="${isSaved ? 'on' : ''}" data-act="save" aria-pressed="${isSaved}">${ico('save')}${isSaved ? 'Saved' : 'Save'}</button>
      </div>
      ${isOpen ? (forum ? forumRepliesHtml(p) : commentsHtml(p)) : ''}
    </article>`;
  }

  // A shared post inside a share: a compact copy of the original. Clicking it opens the original post.
  function repostHtml(o) {
    if (!o || o.gone) return '<div class="iphf-repost gone">This post is no longer available.</div>';
    const a = author(o.author), long = o.body.length > 280;
    return `<div class="iphf-repost" role="link" tabindex="0" data-orig="${esc(o.id)}" aria-label="Open the post shared from ${esc(handle(a))}">
      <div class="iphf-repost-head">${avatar(a, 'sm')}<span><b>${esc(handle(a))}</b>${roleBadge(a)}<span class="iphf-sub">${esc(o.discipline)} · ${esc(ago(o.created))}</span></span></div>
      ${o.title ? `<h4>${esc(o.title)}</h4>` : ''}
      ${o.body ? `<div class="iphf-text clamp">${richText(long ? o.body.slice(0, 280) + '…' : o.body)}</div>` : ''}
      ${o.photo ? `<img class="iphf-repost-media" src="${photoUrl(o.photo)}" width="${+o.photo.w || 1}" height="${+o.photo.h || 1}" alt="" loading="lazy" decoding="async">` : ''}
      ${o.video ? `<video class="iphf-repost-media" controls playsinline preload="metadata" src="${videoUrl(o.video)}"${o.video.poster ? ` poster="${photoUrl({ id: o.video.poster })}"` : ''}></video>` : ''}
      ${o.kind === 'forum' ? `<span class="iphf-sub">${ico('forum')} Forum discussion</span>` : ''}
    </div>`;
  }

  // ---------------------------------------------------------------- reactions
  // Keep in step with FEED_REACTIONS in src/worker.js.
  // Icons: build/static/badges/react-<k>.png (cut out by build/badges.py).
  const REACTIONS = [
    // The keys stay as saved before; only the names and pictures changed (celebrate = Appreciate, insightful = Brilliant, funny = Smile).
    { k: 'like', label: 'Like', tip: 'I agree with this.' },
    { k: 'celebrate', label: 'Appreciate', tip: 'Thank you for sharing.' },
    { k: 'support', label: 'Support', tip: 'I’m with this idea or effort.' },
    { k: 'love', label: 'Love', tip: 'I really like this.' },
    { k: 'insightful', label: 'Brilliant', tip: 'A smart and valuable idea.' },
    { k: 'eureka', label: 'Eureka!', tip: 'A breakthrough or new insight.' },
    { k: 'funny', label: 'Smile', tip: 'This made me happy.' },
  ];
  const rIcon = (r, cls) => `<img class="${cls}" src="/badges/react-${r.k}.png" alt="" width="64" height="64" decoding="async">`;
  const reactionOf = k => REACTIONS.find(r => r.k === k);
  function reactSummary(p) {
    const counts = p.reactions || {}, total = p.helpful || 0;
    if (!total) return '<span></span>';
    const top = REACTIONS.filter(r => counts[r.k]).sort((a, b) => counts[b.k] - counts[a.k]).slice(0, 3);
    const title = REACTIONS.filter(r => counts[r.k]).map(r => `${r.label} ${counts[r.k]}`).join(' · ');
    return `<button type="button" class="iphf-rsum" data-act="reactors" title="${esc(title)}" aria-label="See who reacted (${total})"><span class="iphf-remo">${top.map(r => rIcon(r, 'iphf-rsm')).join('')}</span><span class="iphf-rwho">${esc(reactorsText(p, total))}</span></button>`;
  }
  // "You, Ana Cruz and 3 others", as on Facebook: you first, then the latest members who reacted.
  function reactorsText(p, total) {
    const u = me(), names = [];
    if (p.my) names.push('You');
    for (const id of p.rby || []) {
      if (names.length >= 2) break;
      if (u && id === u.id) continue;
      const a = S.authors[id];
      if (a && !a.former && a.username) names.push(handle(a));
    }
    if (!names.length) return String(total);
    const rest = total - names.length;
    if (rest <= 0) return names.length === 2 ? names.join(' and ') : names[0];
    return `${names.join(', ')} and ${rest} ${rest === 1 ? 'other' : 'others'}`;
  }
  // Everyone who reacted, with tabs per reaction.
  async function openReactors(p) {
    const d = dialog('Reactions', '<div class="iphf-loading" role="status"><span class="iphf-spin"></span>Loading…</div>');
    d.classList.add('iphf-rxdlg');
    let data;
    try { data = await api('GET', '/api/feed/posts/' + encodeURIComponent(p.id) + '/reactions'); }
    catch (x) { d.querySelector('.iphf-dbody').innerHTML = `<p class="iphf-sub">${esc(x.message)}</p>`; return; }
    Object.assign(S.authors, data.authors || {});
    const list = data.list || [], kinds = REACTIONS.filter(r => list.some(x => x.kind === r.k));
    const draw = tab => {
      const rows = tab === 'all' ? list : list.filter(x => x.kind === tab);
      d.querySelector('.iphf-dbody').innerHTML = `<div class="iphf-rxtabs" role="tablist">
          <button type="button" role="tab" data-rxtab="all" aria-selected="${tab === 'all'}">All ${list.length}</button>
          ${kinds.map(r => `<button type="button" role="tab" data-rxtab="${r.k}" aria-selected="${tab === r.k}" title="${r.label}">${rIcon(r, 'iphf-rcsm')}${list.filter(x => x.kind === r.k).length}</button>`).join('')}</div>
        <ul class="iphf-rxlist">${rows.map(x => { const a = author(x.user), r = reactionOf(x.kind);
          return `<li><span class="iphf-rxav">${avatar(a, 'sm')}${r ? rIcon(r, 'iphf-rxbadge') : ''}</span><span class="iphf-rxname"><span class="iphf-rxtop"><b>${esc(handle(a))}</b>${roleBadge(a)}</span><span class="iphf-sub">${esc(headline(a))}</span></span>${a.username && !a.former && window.IPH_CONNECT ? `<button type="button" class="iphf-btn outline" data-rxprofile="${esc(a.username)}">Profile</button>` : ''}</li>`; }).join('') || '<li class="iphf-sub">No reactions yet.</li>'}</ul>`;
    };
    d.addEventListener('click', e => {
      const t = e.target.closest('[data-rxtab]'), pr = e.target.closest('[data-rxprofile]');
      if (t) draw(t.dataset.rxtab);
      if (pr) { d.close(); if (modalOpen()) modalEl.close(); window.IPH_CONNECT.openProfile(pr.dataset.rxprofile); }
    });
    draw('all');
  }
  function reactButton(p) {
    const cur = reactionOf(p.my);
    return `<div class="iphf-react${S.rquiet === p.id ? ' quiet' : ''}">
      <button type="button" class="iphf-react-btn${cur ? ' on r-' + cur.k : ''}" data-act="react" aria-pressed="${!!cur}" aria-label="${cur ? `Your reaction: ${cur.label}. Remove it` : 'Like. Hold for more reactions'}">${cur ? rIcon(cur, 'iphf-rbtn') : ico('like')}${cur ? esc(cur.label) : 'Like'}</button>
      <div class="iphf-rtray" role="group" aria-label="Reactions">${REACTIONS.map(r => `<button type="button" data-react="${r.k}" class="${p.my === r.k ? 'on' : ''}" aria-label="${r.label}" title="${r.label}: ${r.tip}">${rIcon(r, 'iphf-rpick')}<em>${r.label}</em></button>`).join('')}</div>
    </div>`;
  }
  async function setReaction(p, kind) {
    if (!needUser()) return;
    const before = { my: p.my || null, helpful: p.helpful, reactions: { ...(p.reactions || {}) } };
    updatePost(p.id, x => {
      const r = x.reactions = { ...(x.reactions || {}) };
      if (x.my) { r[x.my] = (r[x.my] || 1) - 1; if (!r[x.my]) delete r[x.my]; x.helpful--; }
      if (kind) { r[kind] = (r[kind] || 0) + 1; x.helpful++; }
      x.my = kind; x.mine = !!kind;
    });
    try {
      const d = await api('POST', '/api/feed/posts/' + encodeURIComponent(p.id) + '/react', { kind });
      Object.assign(S.authors, d.authors || {});
      updatePost(p.id, x => { x.my = d.my; x.mine = d.mine; x.helpful = d.helpful; x.reactions = d.reactions; if (d.rby) x.rby = d.rby; });
    } catch (x) { updatePost(p.id, y => Object.assign(y, before, { mine: !!before.my })); toast(x.message); }
  }

  // Reactions on comments: the same six as posts, in a small row under the comment.
  function commentReactHtml(x) {
    const counts = x.reactions || {}, total = Object.values(counts).reduce((a, b) => a + b, 0), cur = reactionOf(x.my);
    const top = REACTIONS.filter(r => counts[r.k]).sort((a, b) => counts[b.k] - counts[a.k]).slice(0, 3);
    const title = REACTIONS.filter(r => counts[r.k]).map(r => `${r.label} ${counts[r.k]}`).join(' · ');
    return `<div class="iphf-cact" data-comment="${esc(x.id)}"><span class="iphf-creact">
        <button type="button" class="iphf-creact-btn${cur ? ' on' : ''}" data-creact="${cur ? '' : 'like'}" aria-pressed="${!!cur}">${cur ? rIcon(cur, 'iphf-rcsm') + esc(cur.label) : 'Like'}</button>
        <span class="iphf-ctray" role="group" aria-label="React to this comment">${REACTIONS.map(r => `<button type="button" data-creact="${x.my === r.k ? '' : r.k}" class="${x.my === r.k ? 'on' : ''}" aria-label="${r.label}" title="${r.label}">${rIcon(r, 'iphf-rcpick')}</button>`).join('')}</span></span>
      <button type="button" class="iphf-creply" data-reply="${esc(x.id)}">Reply</button>
      ${total ? `<span class="iphf-csum" title="${esc(title)}">${top.map(r => rIcon(r, 'iphf-rcsm')).join('')}${total}</span>` : ''}</div>`;
  }
  async function setCommentReaction(pid, cid, kind) {
    if (!needUser()) return;
    const c = (S.comments[pid]?.list || []).find(x => x.id === cid);
    if (!c) return;
    const before = { my: c.my, reactions: { ...(c.reactions || {}) } };
    const r = c.reactions = { ...(c.reactions || {}) };
    if (c.my) { r[c.my] = (r[c.my] || 1) - 1; if (!r[c.my]) delete r[c.my]; }
    if (kind) r[kind] = (r[kind] || 0) + 1;
    c.my = kind; redrawPost(pid);
    try {
      const d = await api('POST', '/api/feed/comments/' + encodeURIComponent(cid) + '/react', { kind });
      c.my = d.my; c.reactions = d.reactions; redrawPost(pid);
    } catch (x) { Object.assign(c, before); redrawPost(pid); toast(x.message); }
  }

  // One comment bubble (a reply is the same, smaller and indented under its comment).
  function commentHtml(x) {
    const a = author(x.author);
    return `<div class="iphf-comment${x.parent ? ' iphf-reply' : ''}">${profLink(a, avatar(a, 'xs'), true)}<div class="iphf-cwrap"><div class="iphf-bubble"><div class="iphf-bubble-head"><strong>${profLink(a, esc(handle(a)))}</strong>${roleBadge(a)}<span class="iphf-sub" title="${esc(fullDate(x.created))}">${esc(ago(x.created))}</span>
      ${x.canDelete ? `<button type="button" data-delcomment="${esc(x.id)}">Delete</button>` : me() && !x.own ? `<button type="button" data-repcomment="${esc(x.id)}">Report</button>` : ''}</div>
      <div class="iphf-text">${richText(x.body)}</div></div>${commentReactHtml(x)}</div></div>`;
  }
  // The box under a comment's thread after "Reply" (like Facebook: replies stay one level deep).
  function replyFormHtml(p, top) {
    const r = S.reply;
    if (!r || r.pid !== p.id || r.top !== top.id || !me()) return '';
    const to = author((S.comments[p.id]?.list || []).find(x => x.id === r.cid)?.author || top.author);
    return `<form class="iphf-cform iphf-rform" data-rform="${esc(p.id)}" data-parent="${esc(r.cid)}">${avatar(meCard(), 'xs')}
      <div class="iphf-rbox"><div class="iphf-rto">Replying to <b>${esc(handle(to))}</b> · <button type="button" data-act="cancelreply">Cancel</button></div>
      <textarea name="body" required maxlength="2000" rows="1" placeholder="Write a reply…" aria-label="Your reply to ${esc(handle(to))}"></textarea></div>
      <button class="iphf-btn primary" type="submit">Reply</button></form>`;
  }
  function commentsHtml(p) {
    const c = S.comments[p.id];
    let list;
    if (!c) list = '<div class="iphf-loading"><span class="iphf-spin"></span>Loading comments…</div>';
    else if (c.error) list = `<p class="iphf-err" style="margin-top:12px">${esc(c.error)}</p>`;
    else {
      const tops = c.list.filter(x => !x.parent), kids = {};
      for (const x of c.list) if (x.parent) (kids[x.parent] ||= []).push(x);
      list = tops.map(t => {
        const sub = (kids[t.id] || []).map(commentHtml).join('') + replyFormHtml(p, t);
        return commentHtml(t) + (sub ? `<div class="iphf-replies">${sub}</div>` : '');
      }).join('');
    }
    const u = me();
    const form = u ? `<form class="iphf-cform" data-cform="${esc(p.id)}">${avatar(meCard(), 'xs')}
        <textarea name="body" required maxlength="2000" rows="1" placeholder="${p.kind === 'question' ? 'Write an answer…' : 'Add a comment…'}" aria-label="Your comment"></textarea>
        <button class="iphf-btn primary" type="submit">Post</button></form>`
      : `<p class="iphf-note" style="margin-top:12px"><button class="iphf-seemore" type="button" data-signin style="color:#0071e3">Sign in</button> to join the discussion.</p>`;
    return `<div class="iphf-comments">${form}${list}</div>`;
  }

  // Forum discussions in the feed: read and add replies here. They are the discussion's own replies, so the
  // Forum page shows them too (and replies made there show here).
  function forumRepliesHtml(p) {
    const c = S.freplies[p.id];
    let list;
    if (!c) list = '<div class="iphf-loading"><span class="iphf-spin"></span>Loading replies…</div>';
    else if (c.error) list = `<p class="iphf-err" style="margin-top:12px">${esc(c.error)}</p>`;
    else list = c.replies.map(x => { const a = author(x.author), ok = c.accepted === x.id;
      return `<div class="iphf-comment">${profLink(a, avatar(a, 'xs'), true)}<div class="iphf-cwrap"><div class="iphf-bubble${ok ? ' iphf-accepted' : ''}"><div class="iphf-bubble-head"><strong>${profLink(a, esc(handle(a)))}</strong>${roleBadge(a)}<span class="iphf-sub" title="${esc(fullDate(x.date))}">${esc(ago(x.date))}</span>${ok ? '<span class="iphf-okbadge">✓ Accepted solution</span>' : ''}</div>
        <div class="iphf-text">${richText(x.text)}</div></div>${x.helpful ? `<div class="iphf-cact"><span class="iphf-csum">${x.helpful} found this helpful</span></div>` : ''}</div></div>`; }).join('')
      || '<p class="iphf-sub" style="margin:12px 0 0">No replies yet. Be the first to answer.</p>';
    const form = !me() ? `<p class="iphf-note" style="margin-top:12px"><button class="iphf-seemore" type="button" data-signin style="color:#0071e3">Sign in</button> to reply.</p>`
      : c && !c.error && !c.canReply ? '<p class="iphf-note" style="margin-top:12px">This discussion is closed.</p>'
      : `<form class="iphf-cform" data-fform="${esc(p.id)}">${avatar(meCard(), 'xs')}
        <textarea name="body" required minlength="3" maxlength="8000" rows="1" placeholder="Write a reply…" aria-label="Your reply to this discussion"></textarea>
        <button class="iphf-btn primary" type="submit">Reply</button></form>`;
    return `<div class="iphf-comments">${list}${form}</div>`;
  }
  async function loadForumReplies(p) {
    try {
      const d = await api('GET', '/api/forum/threads/' + encodeURIComponent(p.thread) + '/replies');
      Object.assign(S.authors, d.authors || {});
      S.freplies[p.id] = d;
      updatePost(p.id, x => { x.replies = d.replies.length; });
    } catch (e) { S.freplies[p.id] = { error: e.message }; redrawPost(p.id); }
  }

  function emptyHtml() {
    const msg = {
      connections: ['No posts from your connections', CN() && CN().connections.length ? 'Your connections have not posted yet.' : 'Select “+ Connect” on a post, or find engineers on the Members page, to see their posts here.'],
      saved: ['No saved posts', 'Save helpful posts to build your own reference library.'],
      unanswered: ['No unanswered questions', 'Every question has at least one answer. Nice work, everyone.'],
      question: ['No questions yet', 'Ask the community about a design problem, a code requirement or the board exam.'],
    }[S.tab] || (S.discipline || S.tag || S.q ? ['No matching posts', 'Try another discipline, topic or search.'] : ['No posts yet', 'Be the first to share engineering knowledge with the community.']);
    const cta = S.tab === 'question' || (S.tab === 'all' && !S.discipline && !S.tag && !S.q)
      ? `<button class="iphf-btn primary" type="button" data-compose="${S.tab === 'question' ? 'question' : 'post'}">${S.tab === 'question' ? 'Ask a question' : 'Create a post'}</button>` : '';
    return `<div class="iphf-card iphf-empty"><h3>${esc(msg[0])}</h3><p>${esc(msg[1])}</p>${cta}</div>`;
  }

  function renderFeed() {
    const el = $('#iphfFeedList');
    if (!S.live) { el.innerHTML = '<div class="iphf-card iphf-empty"><h3>The news feed is offline here</h3><p>Posts load from the InhinyeroPH server. Open the live site to read and share posts.</p></div>'; return; }
    let html = S.newCount ? `<button class="iphf-btn primary iphf-newpill" type="button" data-act="fresh">${ico('up')}${S.newCount} new ${S.newCount === 1 ? 'post' : 'posts'}</button>` : '';
    if (S.shared && !S.posts.some(p => p.id === S.shared.id)) html += postHtml(S.shared, { shared: true });
    if (S.error && !S.posts.length) html += `<div class="iphf-card iphf-empty"><h3>The feed could not load</h3><p>${esc(S.error)}</p><button class="iphf-btn outline" type="button" data-act="retry">Try again</button></div>`;
    else if (!S.posts.length && S.loading) html += '<div class="iphf-card"><div class="iphf-loading" role="status"><span class="iphf-spin"></span>Loading posts…</div></div>';
    else if (!S.posts.length) html += emptyHtml();
    html += S.posts.map(p => postHtml(p, { shared: S.shared && S.shared.id === p.id })).join('');
    if (S.posts.length) html += S.hasMore ? `<button class="iphf-btn outline" type="button" data-act="loadmore" style="justify-self:center"${S.loading ? ' disabled' : ''}>${S.loading ? 'Loading…' : 'Show more posts'}</button>` : '<p class="iphf-end">You’re all caught up.</p>';
    el.innerHTML = html;
  }

  function renderAll() { renderProfile(); renderDisciplines(); renderComposer(); renderFilters(); renderSidebars(); renderFeed(); }
  function redrawPost(id) {
    const p = findPost(id), els = [root, modalOpen() ? modalEl : null].filter(Boolean).map(x => x.querySelector(`[data-post="${CSS.escape(id)}"]`)).filter(Boolean);
    if (!els.length || !p) return renderFeed();
    els.forEach(el => redrawOne(el, p, id));
  }
  function redrawOne(el, p, id) {
    // Keep a half-written comment, and its cursor, when the card is redrawn (comments loading, a Helpful count changing).
    const key = f => f.dataset.rform ? 'r:' + f.dataset.parent : f.dataset.fform ? 'f' : 'c';
    const drafts = [...el.querySelectorAll('.iphf-cform textarea')].map(t => ({ k: key(t.form), v: t.value, a: t.selectionStart, b: t.selectionEnd, typing: document.activeElement === t }));
    const tmp = document.createElement('div');
    tmp.innerHTML = postHtml(p, { shared: root.contains(el) && S.shared && S.shared.id === id });
    const fresh = tmp.firstElementChild;
    el.replaceWith(fresh);
    for (const t of fresh.querySelectorAll('.iphf-cform textarea')) {
      const d = drafts.find(x => x.k === key(t.form));
      if (d) { t.value = d.v; if (d.typing) { t.focus(); t.setSelectionRange(d.a, d.b); } }
    }
  }
  const findPost = id => S.posts.find(p => p.id === id) || (S.shared && S.shared.id === id ? S.shared : null) || (S.modal && S.modal.id === id ? S.modal : null);
  function updatePost(id, fn) {
    for (const p of [...new Set([...S.posts, S.shared, S.modal])].filter(Boolean)) if (p.id === id) fn(p);
    redrawPost(id);
  }

  // ---------------------------------------------------------------- loading
  function query(extra = {}) {
    const q = new URLSearchParams();
    if (S.tab === 'saved') q.set('ids', saved.slice(-100).join(','));
    if (S.tab === 'connections') q.set('scope', 'connections');
    if (S.tab === 'question') q.set('kind', 'question');
    if (S.tab === 'unanswered') q.set('unanswered', '1');
    if (S.discipline) q.set('discipline', S.discipline);
    if (S.tag) q.set('tag', S.tag);
    if (S.q) q.set('q', S.q);
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    return q.toString();
  }

  // "For you" with no filter: trending posts, then new or active ones, then the rest in a random order (this seed; worker feedMix).
  const mixed = () => S.tab === 'all' && !S.discipline && !S.tag && !S.q;
  async function load(more = false) {
    if (more && (S.loading || !S.hasMore)) return;
    const id = ++S.reqId;
    S.loading = true; S.error = '';
    if (!more) { S.posts = []; S.hasMore = false; S.newCount = 0; S.page = 0; S.seed = 1 + Math.floor(Math.random() * 2147483646); }
    renderFeed();
    try {
      const mix = mixed() ? { mix: '1', seed: S.seed, page: more ? S.page + 1 : 0 } : {};
      const extra = more ? (mix.mix ? mix : { before: S.posts[S.posts.length - 1].created }) : { sidebars: '1', ...mix };
      const d = await api('GET', '/api/feed?' + query(extra));
      if (id !== S.reqId) return;
      Object.assign(S.authors, d.authors || {});
      if (more && mix.mix) S.page++;
      S.posts = more ? S.posts.concat(d.posts.filter(x => !S.posts.some(y => y.id === x.id))) : d.posts;
      S.hasMore = !!d.hasMore;
      if (!more) { S.sidebars = { top: d.top, trending: d.trending, hot: d.hot || [], me: d.me }; renderSidebars(); renderProfile(); }
    } catch (e) {
      if (id !== S.reqId) return;
      if (e.status === 404) S.live = false;
      S.error = e.message;
      if (more) toast(e.message);
    } finally {
      if (id === S.reqId) { S.loading = false; renderFeed(); }
    }
  }

  // A post in a modal on top of the current page: links to posts in Messenger open here (window.IPH_FEED.openPost).
  // It is a full post card: reactions, comments, Share and the menu work as in the feed.
  async function openPostModal(id) {
    if (!modalEl) {
      modalEl = document.createElement('dialog');
      modalEl.className = 'iphf-dialog iphf-postmodal';
      modalEl.setAttribute('aria-label', 'Post');
      modalEl.innerHTML = '<div class="iphf-dhead"><h2>Post</h2><button type="button" aria-label="Close" data-pmclose>×</button></div><div class="iphf-pm-body"></div>';
      document.body.appendChild(modalEl);
      HANDLERS.forEach(([ev, fn, opt]) => modalEl.addEventListener(ev, fn, opt));
      modalEl.addEventListener('click', e => { if (e.target === modalEl || e.target.closest('[data-pmclose]')) modalEl.close(); });
      modalEl.addEventListener('close', () => { closeMenu(); S.modal = null; modalEl.querySelector('.iphf-pm-body').innerHTML = ''; });
    }
    const body = modalEl.querySelector('.iphf-pm-body');
    body.innerHTML = '<div class="iphf-loading" role="status"><span class="iphf-spin"></span>Loading post…</div>';
    if (!modalEl.open) modalEl.showModal();
    try {
      const d = await api('GET', '/api/feed/posts/' + encodeURIComponent(id));
      Object.assign(S.authors, d.authors || {});
      S.modal = S.posts.find(x => x.id === d.post.id) || (S.shared && S.shared.id === d.post.id ? S.shared : null) || d.post;
      if (S.modal !== d.post) Object.assign(S.modal, d.post);
      const p = S.modal;
      if (p.kind === 'forum') { S.open.add(p.id); if (p.thread && !S.freplies[p.id]) loadForumReplies(p); }
      else { S.open.add(p.id); loadComments(p.id); }
      body.innerHTML = postHtml(p);
      body.scrollTop = 0;
    } catch (e) {
      body.innerHTML = `<div class="iphf-empty" style="padding:28px 8px;text-align:center"><h3>${e.status === 404 ? 'This post is no longer available' : 'The post could not load'}</h3><p class="iphf-sub">${esc(e.status === 404 ? 'It may have been deleted by its author or a moderator.' : e.message)}</p></div>`;
    }
  }
  // search(q): show feed posts matching the words (the header search's "See all matching posts").
  window.IPH_FEED = Object.assign(window.IPH_FEED || {}, { openPost: openPostModal,
    search: q => { Object.assign(S, { q: String(q || '').trim().slice(0, 80), tab: 'all', tag: '', discipline: '' }); renderFilters(); renderDisciplines(); load(); window.scrollTo({ top: root.offsetTop - 80, behavior: 'smooth' }); } });

  // Deep links: /post-<id> (or the older /#post-<id>) opens that post at the top of the feed.
  async function openShared() {
    const m = /^#post-([\w-]{4,40})$/.exec(location.hash);
    if (!m) return;
    try {
      const d = await api('GET', '/api/feed/posts/' + encodeURIComponent(m[1]));
      Object.assign(S.authors, d.authors || {});
      S.shared = d.post;
      S.open.add(d.post.id); loadComments(d.post.id);
      renderFeed();
      requestAnimationFrame(() => root.querySelector(`[data-post="${CSS.escape(d.post.id)}"]`)?.scrollIntoView({ block: 'center' }));
    } catch (e) { toast(e.status === 404 ? 'That post is no longer available.' : e.message); }
  }

  async function loadComments(id) {
    try {
      const d = await api('GET', '/api/feed/posts/' + encodeURIComponent(id) + '/comments');
      Object.assign(S.authors, d.authors || {});
      S.comments[id] = { list: d.comments };
      updatePost(id, p => { p.comments = d.comments.length; });
    } catch (e) { S.comments[id] = { error: e.message }; redrawPost(id); }
  }

  // "N new posts" button: a light count check once a minute while Home is visible.
  setInterval(async () => {
    if (!S.live || document.hidden || !document.body.classList.contains('iph-home') || S.loading || S.tab === 'saved') return;
    const newest = S.posts.reduce((m, p) => Math.max(m, p.created), 0);
    if (!newest) return;
    try {
      const d = await api('GET', '/api/feed?' + query({ since: newest }));
      if (d.newCount && d.newCount !== S.newCount) { S.newCount = d.newCount; renderFeed(); }
    } catch (_) {}
  }, 60000);

  // ---------------------------------------------------------------- dialogs
  // ---------------------------------------------------------------- photos
  const photoUrl = ph => '/api/feed/photos/' + encodeURIComponent(ph.id);
  // Shrink a chosen photo in the browser (at most 1600 px on the long side, JPEG) so uploads stay small and fast.
  async function shrinkPhoto(file) {
    if (!file) throw new Error('Choose a photo.');
    if (file.type && !file.type.startsWith('image/')) throw new Error('Choose a photo (JPG, PNG or WebP).');
    if (file.size > 25e6) throw new Error('That photo is over 25 MB. Choose a smaller one.');
    const src = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This photo can’t be opened here. Try a JPG or PNG.')); i.src = src; });
      const w0 = img.naturalWidth, h0 = img.naturalHeight;
      if (!w0 || !h0) throw new Error('This photo can’t be opened here. Try a JPG or PNG.');
      if (Math.min(w0, h0) < 80) throw new Error('That photo is too small. Choose one at least 80 px wide and tall.');
      const k = Math.min(1, 1600 / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      let q = 0.86, blob;
      do { blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); q -= 0.12; } while (blob && blob.size > 1.4e6 && q > 0.4);
      if (!blob || blob.size > 1.45e6) throw new Error('That photo could not be prepared. Try another one.');
      return { blob, w, h, url: URL.createObjectURL(blob) };
    } finally { URL.revokeObjectURL(src); }
  }
  async function uploadPhoto(ph) {
    const r = await fetch(`/api/feed/photos?w=${ph.w}&h=${ph.h}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'image/jpeg' }, body: ph.blob });
    let d = {}; try { d = await r.json(); } catch (_) {}
    if (!r.ok) { const e = new Error(d.error || 'The photo could not be uploaded (' + r.status + ').'); e.status = r.status; throw e; }
    return d.id;
  }
  // ---------------------------------------------------------------- videos
  const videoUrl = v => '/api/feed/videos/' + encodeURIComponent(v.id);
  const VIDEO_MAX = 50 * 1024 * 1024, VIDEO_SECONDS = 10 * 60;
  // Check a chosen video plays in this browser, read its size and length, and grab a poster frame.
  async function prepareVideo(file) {
    if (!file) throw new Error('Choose a video.');
    const type = file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : /\.webm$/i.test(file.name) ? 'video/webm' : /\.mp4$/i.test(file.name) ? 'video/mp4' : '');
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(type)) throw new Error('Choose an MP4, WebM or MOV video.');
    if (file.size > VIDEO_MAX) throw new Error(`That video is ${(file.size / 1048576).toFixed(0)} MB. The limit is 50 MB: trim it or export it at a lower resolution.`);
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    try {
      await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('This video can’t be played in web browsers. Export it as MP4 (H.264) and try again.')); setTimeout(() => no(new Error('This video could not be read. Try an MP4 file.')), 15000); });
      if (!v.videoWidth || !v.videoHeight) throw new Error('This video can’t be played in web browsers. Export it as MP4 (H.264) and try again.');
      // Recorded WebM files often report an infinite length until the end is reached.
      if (!isFinite(v.duration)) {
        v.currentTime = 1e7;
        await new Promise(ok => { v.onseeked = v.ondurationchange = () => isFinite(v.duration) && ok(); setTimeout(ok, 4000); });
        v.onseeked = v.ondurationchange = null;
      }
      const dur = isFinite(v.duration) ? v.duration : 0;
      if (dur > VIDEO_SECONDS) throw new Error('Videos can be up to 10 minutes long.');
      let poster = null;
      try {
        v.currentTime = Math.min(1, dur / 3);
        await new Promise(ok => { v.onseeked = ok; setTimeout(ok, 4000); });
        const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
        const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(v, 0, 0, w, h);
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
        if (blob && blob.size < 1.4e6) poster = { blob, w, h };
      } catch (_) { poster = null; }
      return { file, type, url, w: v.videoWidth, h: v.videoHeight, d: dur, poster };
    } catch (x) { URL.revokeObjectURL(url); throw x; }
  }
  // Upload with progress (fetch cannot report upload progress).
  function uploadVideo(vid, onProgress) {
    return new Promise((ok, no) => {
      const x = new XMLHttpRequest();
      x.open('POST', `/api/feed/videos?w=${vid.w}&h=${vid.h}&d=${vid.d.toFixed(1)}`);
      x.withCredentials = true;
      x.setRequestHeader('Content-Type', vid.type);
      x.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      x.onload = () => {
        let d = {}; try { d = JSON.parse(x.responseText); } catch (_) {}
        if (x.status >= 200 && x.status < 300 && d.id) ok(d.id);
        else { const e = new Error(d.error || (x.status === 413 ? 'That video is too large.' : 'The video could not be uploaded (' + x.status + ').')); e.status = x.status; no(e); }
      };
      x.onerror = () => no(new Error('The upload was interrupted. Check your connection and try again.'));
      x.send(vid.file);
    });
  }

  function viewPhoto(p) {
    document.querySelector('dialog.iphf-lightbox')?.remove();
    const d = document.createElement('dialog');
    d.className = 'iphf-lightbox';
    d.setAttribute('aria-label', 'Photo');
    d.innerHTML = `<button type="button" class="iphf-lb-x" aria-label="Close" data-close>×</button><img src="${photoUrl(p.photo)}" alt="Photo shared by ${esc(handle(author(p.author)))}">`
      + (p.body || p.title ? `<p class="iphf-lb-cap">${esc((p.title ? p.title + ' — ' : '') + (M() ? M().plain(p.body) : p.body)).slice(0, 400)}</p>` : '');
    document.body.appendChild(d);
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
    d.addEventListener('close', () => d.remove());
    d.showModal();
  }

  function dialog(title, bodyHtml) {
    document.querySelector('dialog.iphf-dialog:not(.iphf-postmodal)')?.remove();
    const d = document.createElement('dialog');
    d.className = 'iphf-dialog';
    d.innerHTML = `<div class="iphf-dhead"><h2>${esc(title)}</h2><button type="button" aria-label="Close" data-close>×</button></div><div class="iphf-dbody">${bodyHtml}</div>`;
    document.body.appendChild(d);
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
    d.addEventListener('close', () => d.remove());
    d.showModal();
    return d;
  }

  function signIn() {
    const b = document.getElementById('loginButton');
    if (b) b.click(); else location.hash = '#members-login';
  }
  function needUser() {
    if (me()) return true;
    if (A && !A.available) { toast('Signing in needs the InhinyeroPH server.'); return false; }
    signIn(); return false;
  }

  // Map a profile discipline (Members page values, or free text) to a feed discipline.
  function discFromProfile(pd) {
    const v = String(pd || '').toLowerCase();
    if (!v) return '';
    const rules = [
      [/hvac|air.?cond|refriger/, 'HVAC'],
      [/instrument|control|automation|bms/, 'Instrumentation & Controls'],
      [/plumb|fire|sanitary/, 'Plumbing & Fire Protection'],
      [/pip|chemical|process|petro/, 'Piping & Process'],
      [/project|construct|manage/, 'Construction & Project Management'],
      [/civil|struct|architect|geotech/, 'Civil & Structural'],
      [/electronic|communication|electric/, 'Electrical'],
      [/mechanic/, 'Mechanical'],
    ];
    const hit = rules.find(([re]) => re.test(v));
    const name = hit ? hit[1] : 'General Engineering';
    return DISCIPLINES.some(([n]) => n === name) ? name : '';
  }

  function compose(kind = 'post', post = null, initialFile = null) {
    if (!needUser()) return;
    const pickNow = kind === 'photo' || kind === 'video' ? kind : '';
    if (pickNow) kind = 'post';
    const editing = !!post;
    let photo = null, video = null;
    let k = editing ? post.kind : kind;
    const pd = myProfile().discipline;
    const discDefault = post ? post.discipline : (DISCIPLINES.some(([n]) => n === pd) ? pd : discFromProfile(pd)) || 'General Engineering';
    // Ask picks a Forum category (and a sub-category under Engineering Design); a post, photo or video is just the
    // text and media. Editing keeps the post's discipline and topic as they are.
    const asking = !editing && k === 'question';
    const showTitle = asking || (editing && (k !== 'post' || !!post.title));
    const d = dialog(editing ? 'Edit post' : KINDS[k].verb, `<form id="iphfCompose" novalidate>
      <div class="iphf-dbody" style="padding:0">
        ${asking ? `<div class="iphf-row2"><label class="iphf-field">Categories<select name="category" required><option value="">Choose…</option>${ASK_CATEGORIES.map(([n], i) => `<option value="${i}">${String.fromCharCode(65 + i)}. ${esc(n)}</option>`).join('')}</select></label>
          <label class="iphf-field" id="iphfSubField" hidden>Sub-Category<select name="subcategory"><option value="">Choose…</option></select></label></div>` : ''}
        <label class="iphf-field" id="iphfTitleField"${showTitle ? '' : ' hidden'}><span id="iphfTitleLabel">Title</span><input name="title" maxlength="150" value="${esc(post ? post.title : '')}"></label>
        <label class="iphf-field"><span id="iphfBodyLabel">Content</span><textarea name="body" maxlength="20000">${esc(post ? (M() ? M().edit(post.body) : post.body) : '')}</textarea><span class="iphf-counter" id="iphfCount"></span></label>
        ${editing ? (post.photo ? `<div class="iphf-photo-prev"><img src="${photoUrl(post.photo)}" alt=""></div><p class="iphf-note" style="margin-top:-6px">The photo stays as posted. To change it, delete this post and post again.</p>`
            : post.video ? `<div class="iphf-photo-prev"><video src="${videoUrl(post.video)}" controls playsinline preload="metadata"></video></div><p class="iphf-note" style="margin-top:-6px">The video stays as posted. To change it, delete this post and post again.</p>` : '')
          : `<div id="iphfPhotoBox"></div><input type="file" id="iphfPhotoFile" accept="image/jpeg,image/png,image/webp,image/gif,image/*" hidden><input type="file" id="iphfVideoFile" accept="video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm" hidden>`}
        <p class="iphf-note">Posts are public. Share your own work, check figures before you post, and don’t include confidential project details.</p>
        ${!editing && me() && me().role === 'admin' ? `<div class="iphf-official"><label><input type="checkbox" name="official"> <span><b>Post as InhinyeroPH</b> (official announcement, instead of from your own account)</span></label>
          <label class="iphf-official-all" hidden><input type="checkbox" name="notifyAll"> <span>Also notify every member</span></label></div>` : ''}
        <p class="iphf-err" id="iphfErr" hidden></p>
        <div class="iphf-dactions"><button type="button" class="cancel" data-close>Cancel</button><button type="submit" class="go">${editing ? 'Save changes' : 'Post'}</button></div>
      </div></form>`);
    const f = d.querySelector('form'), fTitle = f.elements.namedItem('title'); // f.title would be the form's own title attribute
    const setKind = key => {
      k = key;
      d.querySelector('.iphf-dhead h2').textContent = editing ? 'Edit post' : KINDS[k].verb;
      d.querySelectorAll('[data-kind]').forEach(b => { const on = b.dataset.kind === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      d.querySelector('#iphfTitleLabel').innerHTML = k === 'post' ? 'Headline <small>(optional)</small>' : k === 'question' ? 'Your question' : 'Title';
      fTitle.placeholder = k === 'question' ? 'e.g. How do you size a transformer for motor loads?' : k === 'post' ? 'Add a short headline' : 'Enter a clear engineering topic';
      d.querySelector('#iphfBodyLabel').innerHTML = { post: 'What do you want to share?', question: 'Details <small>(optional)</small>', article: 'Article', calculation: 'Inputs, method and results' }[k];
      f.body.placeholder = { post: 'Share an insight, a project milestone or a lesson learned…', question: 'Give the context: loads, codes, constraints, what you have tried…', article: 'Write at least 100 characters. Use blank lines between paragraphs.', calculation: 'List the inputs, the method or code clause, and the results.' }[k];
      f.body.maxLength = LIMITS[k][1];
      count();
    };
    const count = () => { const n = f.body.value.length; d.querySelector('#iphfCount').textContent = `${n.toLocaleString()} / ${LIMITS[k][1].toLocaleString()}`; };
    const cat = f.elements.namedItem('category'), sub = f.elements.namedItem('subcategory');
    if (cat) cat.addEventListener('change', () => {
      const subs = (ASK_CATEGORIES[cat.value] || [])[2];
      d.querySelector('#iphfSubField').hidden = !subs;
      sub.required = !!subs;
      sub.innerHTML = '<option value="">Choose…</option>' + (subs || []).map(([n], i) => `<option value="${i}">${esc(n)}</option>`).join('');
    });
    f.body.addEventListener('input', count);
    const off = f.elements.namedItem('official');
    if (off) off.addEventListener('change', () => { const all = d.querySelector('.iphf-official-all'); all.hidden = !off.checked; if (!off.checked) f.elements.namedItem('notifyAll').checked = false; });
    const box = d.querySelector('#iphfPhotoBox'), file = d.querySelector('#iphfPhotoFile'), vfile = d.querySelector('#iphfVideoFile');
    const drawPhoto = (busy = '') => {
      if (!box) return;
      box.innerHTML = photo
        ? `<div class="iphf-photo-prev"><img src="${photo.url}" alt="Selected photo"><button type="button" class="iphf-photo-x" data-photo-remove aria-label="Remove photo">×</button></div>`
        : video
        ? `<div class="iphf-photo-prev"><video src="${video.url}" controls playsinline muted preload="metadata"></video><button type="button" class="iphf-photo-x" data-photo-remove aria-label="Remove video">×</button></div>
           <p class="iphf-note" style="margin:6px 0 0">${(video.file.size / 1048576).toFixed(1)} MB${video.d ? ` · ${Math.floor(video.d / 60)}:${String(Math.floor(video.d % 60)).padStart(2, '0')}` : ''}</p><div class="iphf-upbar" hidden><i></i></div>`
        : `<div class="iphf-media-add"><button type="button" class="iphf-photo-add" data-photo-add${busy ? ' disabled' : ''}>${ico('photo')}<span>${busy === 'photo' ? 'Preparing photo…' : 'Add a photo'}<small>JPG, PNG or WebP</small></span></button>
           <button type="button" class="iphf-photo-add" data-video-add${busy ? ' disabled' : ''}>${ico('video')}<span>${busy === 'video' ? 'Checking video…' : 'Add a video'}<small>MP4, WebM or MOV · up to 50 MB, 10 min</small></span></button></div>
           <p class="iphf-note" style="margin:6px 0 0">You can also paste or drop a photo or video here.</p>`;
    };
    const takeVideo = async fl => {
      const err = d.querySelector('#iphfErr');
      drawPhoto('video');
      try {
        const next = await prepareVideo(fl);
        if (photo) { URL.revokeObjectURL(photo.url); photo = null; }
        if (video) URL.revokeObjectURL(video.url);
        video = next; err.hidden = true;
      } catch (x) { err.textContent = x.message; err.hidden = false; }
      drawPhoto();
    };
    const takeFile = fl => fl && (fl.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(fl.name) ? takeVideo(fl) : fl.type.startsWith('image/') ? takePhoto(fl) : null);
    const takePhoto = async fl => {
      const err = d.querySelector('#iphfErr');
      drawPhoto('photo');
      try {
        const next = await shrinkPhoto(fl);
        if (photo) URL.revokeObjectURL(photo.url);
        if (video) { URL.revokeObjectURL(video.url); video = null; }
        photo = next; err.hidden = true;
      } catch (x) { err.textContent = x.message; err.hidden = false; }
      drawPhoto();
    };
    if (box) {
      drawPhoto();
      box.addEventListener('click', e => {
        if (e.target.closest('[data-photo-add]')) file.click();
        if (e.target.closest('[data-video-add]')) vfile.click();
        if (e.target.closest('[data-photo-remove]')) { const m = photo || video; if (m) URL.revokeObjectURL(m.url); photo = null; video = null; drawPhoto(); }
      });
      file.addEventListener('change', () => { if (file.files[0]) takePhoto(file.files[0]); file.value = ''; });
      vfile.addEventListener('change', () => { if (vfile.files[0]) takeVideo(vfile.files[0]); vfile.value = ''; });
      f.addEventListener('paste', e => { const it = [...(e.clipboardData?.files || [])].find(x => /^(image|video)\//.test(x.type)); if (it) { e.preventDefault(); takeFile(it); } });
      d.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); box.classList.add('drop'); } });
      d.addEventListener('dragleave', e => { if (e.target === d || !d.contains(e.relatedTarget)) box.classList.remove('drop'); });
      d.addEventListener('drop', e => { box.classList.remove('drop'); const it = [...(e.dataTransfer?.files || [])].find(x => /^(image|video)\//.test(x.type) || /\.(mp4|mov|webm)$/i.test(x.name)); if (it) { e.preventDefault(); takeFile(it); } });
      d.addEventListener('close', () => { if (photo) URL.revokeObjectURL(photo.url); if (video) URL.revokeObjectURL(video.url); });
    }
    setKind(k);
    (k === 'post' && !editing ? f.body : fTitle).focus();
    if (window.IPH_EMOJI) window.IPH_EMOJI.attach(f.body, f.body.closest('label'));
    if (M()) M().attach(f.body);
    if (initialFile && !editing) takeFile(initialFile);
    if (pickNow === 'photo' && file) file.click();
    if (pickNow === 'video' && vfile) vfile.click();
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const err = d.querySelector('#iphfErr'), btn = f.querySelector('.go');
      const v = { kind: k, discipline: discDefault, tag: editing ? post.tag : '', title: fTitle.value.trim(), body: f.body.value.trim() };
      const c = cat ? ASK_CATEGORIES[cat.value] : null, sc = c && c[2] ? c[2][sub.value] : null;
      if (c) { const [name, disc] = sc || c; v.discipline = disc; v.tag = name; }
      if (f.elements.namedItem('official')?.checked) { v.official = true; v.notifyAll = !!f.elements.namedItem('notifyAll')?.checked; }
      const problem = cat && !c ? 'Choose a category.' : c && c[2] && !sc ? 'Choose a sub-category.'
        : k !== 'post' && v.title.length < 10 ? (k === 'question' ? 'Write your question in at least 10 characters.' : 'Give it a title of at least 10 characters.')
        : v.body.length < (k === 'post' && (photo || video || (editing && (post.photo || post.video))) ? 0 : MIN_BODY[k]) ? (k === 'post' ? 'Write something, or add a photo or video, to post.' : k === 'article' ? 'An article needs at least 100 characters.' : 'Add the inputs, method and results (at least 30 characters).')
        : '';
      if (problem) { err.textContent = problem; err.hidden = false; return; }
      err.hidden = true; btn.disabled = true;
      try {
        if (photo && !editing) {
          btn.textContent = 'Uploading photo…';
          if (!photo.id) photo.id = await uploadPhoto(photo);
          v.photo = photo.id;
          btn.textContent = 'Posting…';
        }
        if (video && !editing) {
          if (video.poster && !video.posterId) { btn.textContent = 'Preparing video…'; try { video.posterId = await uploadPhoto(video.poster); } catch (_) { video.posterId = null; } }
          if (!video.id) {
            const bar = d.querySelector('.iphf-upbar'), fill = bar && bar.querySelector('i');
            if (bar) bar.hidden = false;
            video.id = await uploadVideo(video, r => { btn.textContent = `Uploading video… ${Math.round(r * 100)}%`; if (fill) fill.style.width = (r * 100).toFixed(1) + '%'; });
          }
          v.video = video.id; if (video.posterId) v.poster = video.posterId;
          btn.textContent = 'Posting…';
        }
        if (M()) v.body = M().encode(v.body);
        const r = editing ? await api('PUT', '/api/feed/posts/' + encodeURIComponent(post.id), v) : await api('POST', '/api/feed/posts', v);
        Object.assign(S.authors, r.authors || {});
        d.close();
        if (editing) { updatePost(post.id, p => Object.assign(p, r.post)); toast('Post updated.'); return; }
        if (S.tab !== 'all' || S.discipline || S.tag || S.q) { Object.assign(S, { tab: 'all', discipline: '', tag: '', q: '' }); renderFilters(); renderDisciplines(); }
        await load();
        window.scrollTo({ top: root.offsetTop - 80, behavior: 'smooth' });
        toast(v.official ? (r.notified ? `Posted as InhinyeroPH. ${r.notified} members were notified.` : 'Posted as InhinyeroPH.') : k === 'question' ? 'Question posted.' : 'Posted to the feed.');
      } catch (x) {
        btn.disabled = false; btn.textContent = editing ? 'Save changes' : 'Post';
        if (photo && /expired/i.test(x.message)) photo.id = null;
        if (video && /expired/i.test(x.message)) { video.id = null; video.posterId = null; }
        err.textContent = x.status === 401 ? 'Your session has ended. Please sign in again.' : x.message; err.hidden = false; }
    });
  }

  function report(type, id, label) {
    if (!needUser()) return;
    const d = dialog('Report ' + (type === 'post' ? 'post' : 'comment'), `<form novalidate><div class="iphf-dbody" style="padding:0">
      <label class="iphf-field">Reason<select name="reason">${REPORT_REASONS.map(r => `<option>${esc(r)}</option>`).join('')}</select></label>
      <label class="iphf-field"><span>Details <small>(optional)</small></span><textarea name="note" maxlength="800" style="min-height:90px"></textarea></label>
      <p class="iphf-note">Reports go to the site moderators. They see your username; the person you report does not.</p>
      <p class="iphf-err" hidden></p>
      <div class="iphf-dactions"><button type="button" class="cancel" data-close>Cancel</button><button type="submit" class="go">Send report</button></div></div></form>`);
    const f = d.querySelector('form');
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = f.querySelector('.go'); btn.disabled = true;
      try {
        await api('POST', '/api/forum/reports', { targetType: type, targetId: id, label, reason: f.reason.value, note: f.note.value.trim() });
        d.close(); toast('Report sent to the moderators. Thank you.');
      } catch (x) { btn.disabled = false; const er = f.querySelector('.iphf-err'); er.textContent = x.message; er.hidden = false; }
    });
  }

  function confirmBox(title, text, go, label = 'Delete') {
    const d = dialog(title, `<p style="margin:0">${esc(text)}</p><div class="iphf-dactions"><button type="button" class="cancel" data-close>Cancel</button><button type="button" class="go danger">${esc(label)}</button></div>`);
    const b = d.querySelector('.go');
    b.addEventListener('click', async () => { b.disabled = true; try { await go(); d.close(); } catch (x) { b.disabled = false; toast(x.message); } });
    b.focus();
  }

  let menuEl = null;
  // In the post modal a menu floats over the page (position: fixed), so the modal's edge does not cut it off.
  function floatMenu(r, align) {
    const w = menuEl.offsetWidth, h = menuEl.offsetHeight;
    menuEl.style.position = 'fixed';
    menuEl.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
    menuEl.style.left = Math.max(8, Math.min(align === 'right' ? r.right - w : r.left, innerWidth - w - 8)) + 'px';
  }
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  function openMenu(btn, p) {
    closeMenu();
    const own = p.own, items = [['link', 'Copy link to post', 'copy']];
    if (own && p.kind !== 'forum') items.push(['edit', 'Edit post', 'edit']);
    if (own || isMod()) items.push(['trash', 'Delete post', 'delete', 'danger']);
    if (!own) items.push(['flag', 'Report post', 'report']);
    menuEl = document.createElement('div');
    menuEl.className = 'iphf-menu'; menuEl.setAttribute('role', 'menu');
    menuEl.innerHTML = items.map(([i, n, a, c]) => `<button type="button" role="menuitem" data-menu="${a}" class="${c || ''}">${ico(i)}${esc(n)}</button>`).join('');
    scope().appendChild(menuEl);
    const r = btn.getBoundingClientRect(), base = scope().getBoundingClientRect();
    menuEl.style.top = (r.bottom - base.top + 4) + 'px';
    menuEl.style.left = Math.max(8, r.right - base.left - menuEl.offsetWidth) + 'px';
    if (!modalOpen()) root.style.position = 'relative';
    else floatMenu(r, 'right');
    menuEl.querySelector('button').focus();
    menuEl.addEventListener('click', e => {
      const a = e.target.closest('[data-menu]')?.dataset.menu;
      closeMenu();
      if (a === 'copy') share(p);
      if (a === 'edit') compose(p.kind, p);
      if (a === 'report') report('post', p.id, `feed post by ${handle(author(p.author))}${p.title ? ': ' + p.title : ''}`);
      if (a === 'delete') confirmBox(p.kind === 'forum' ? 'Delete discussion?' : 'Delete post?', p.kind === 'forum' ? 'This deletes the forum discussion and its replies for everyone, here and in the Forum.' : own ? 'This removes your post and its comments from the feed for everyone.' : 'Remove this post for everyone? As a moderator, your name is recorded with the removal.', async () => {
        await api('DELETE', '/api/feed/posts/' + encodeURIComponent(p.id));
        S.posts = S.posts.filter(x => x.id !== p.id);
        if (S.shared && S.shared.id === p.id) S.shared = null;
        if (S.modal && S.modal.id === p.id && modalOpen()) modalEl.close();
        if (own && S.sidebars && S.sidebars.me) { S.sidebars.me.posts = Math.max(0, S.sidebars.me.posts - 1); renderProfile(); }
        renderFeed(); toast('Post deleted.');
      });
    });
  }

  async function share(p) {
    const url = window.IPH_ROUTE ? window.IPH_ROUTE.url('#post-' + p.id) : location.origin + '/#post-' + p.id;
    try { await navigator.clipboard.writeText(url); toast('Link copied. Paste it anywhere to share this post.'); }
    catch (_) {
      const d = dialog('Share post', `<label class="iphf-field">Copy this link<input readonly value="${esc(url)}"></label><div class="iphf-dactions"><button type="button" class="cancel" data-close>Done</button></div>`);
      const i = d.querySelector('input'); i.focus(); i.select();
    }
  }

  // Share menu: Share now (repost as is), Share with a comment, Send in Messenger (one or more people or groups),
  // Copy link. Sharing a share shares the original post.
  const shareTarget = p => (p.repost && !p.repost.gone ? p.repost : p);
  function openShareMenu(btn, p) {
    closeMenu();
    const o = shareTarget(p), gone = p.repost && p.repost.gone;
    const items = gone ? [['link', 'Copy link', 'copy']] : [
      ['repost', 'Share now', 'now', 'Post it to the feed right away'],
      ['edit', 'Share with a comment', 'comment', 'Add your own insight on top'],
      ['send', 'Send in Messenger', 'send', 'To one or more connections or groups'],
      ['link', 'Copy link', 'copy', 'Paste it anywhere'],
    ];
    menuEl = document.createElement('div');
    menuEl.className = 'iphf-menu iphf-share-menu'; menuEl.setAttribute('role', 'menu');
    menuEl.innerHTML = items.map(([i, n, a, sub]) => `<button type="button" role="menuitem" data-smenu="${a}">${ico(i)}<span><b>${esc(n)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`).join('');
    scope().appendChild(menuEl);
    const r = btn.getBoundingClientRect(), base = scope().getBoundingClientRect();
    if (!modalOpen()) root.style.position = 'relative';
    const below = r.bottom - base.top + 4, h = menuEl.offsetHeight;
    menuEl.style.top = (r.bottom + h + 8 > window.innerHeight ? r.top - base.top - h - 4 : below) + 'px';
    menuEl.style.left = Math.max(8, Math.min(r.left - base.left, scope().clientWidth - menuEl.offsetWidth - 8)) + 'px';
    if (modalOpen()) floatMenu(r, 'left');
    menuEl.querySelector('button').focus();
    menuEl.addEventListener('click', e => {
      const a = e.target.closest('[data-smenu]')?.dataset.smenu;
      if (!a) return;
      closeMenu();
      if (a === 'copy') share(o);
      if (a === 'now') shareNow(o);
      if (a === 'comment') shareWithComment(o);
      if (a === 'send') sendInMessenger(o);
    });
  }
  async function postShare(o, body) {
    const r = await api('POST', '/api/feed/posts', { kind: 'post', repost: o.id, discipline: o.discipline, body: M() ? M().encode(body) : body });
    Object.assign(S.authors, r.authors || {});
    updatePost(o.id, x => { x.shares = (x.shares || 0) + 1; });
    if (S.tab === 'all' && !S.discipline && !S.tag && !S.q) { S.posts = [r.post, ...S.posts.filter(x => x.id !== r.post.id)]; renderFeed(); }
    if (S.sidebars && S.sidebars.me) { S.sidebars.me.posts++; renderProfile(); }
    return r.post;
  }
  async function shareNow(o) {
    if (!needUser()) return;
    try { await postShare(o, ''); toast('Shared to the feed.'); window.scrollTo({ top: root.offsetTop - 80, behavior: 'smooth' }); }
    catch (x) { toast(x.status === 401 ? 'Your session has ended. Please sign in again.' : x.message); }
  }
  function shareWithComment(o) {
    if (!needUser()) return;
    const d = dialog('Share with a comment', `<form id="iphfShareC" novalidate>
      <label class="iphf-field"><span>Your comment</span><textarea name="body" maxlength="3000" placeholder="What do you think? Add your insight, a tip or why it matters…"></textarea></label>
      <div class="iphf-share-prev">${repostHtml(o)}</div>
      <p class="iphf-err" hidden></p>
      <div class="iphf-dactions"><button type="button" class="cancel" data-close>Cancel</button><button type="submit" class="go">Share</button></div></form>`);
    const f = d.querySelector('form'), err = d.querySelector('.iphf-err'), btn = d.querySelector('.go');
    if (window.IPH_EMOJI) window.IPH_EMOJI.attach(f.body);
    if (M() && M().attach) M().attach(f.body);
    f.body.focus();
    f.addEventListener('submit', async e => {
      e.preventDefault();
      btn.disabled = true; btn.textContent = 'Sharing…'; err.hidden = true;
      try { await postShare(o, f.body.value.trim()); d.close(); toast('Shared to the feed.'); window.scrollTo({ top: root.offsetTop - 80, behavior: 'smooth' }); }
      catch (x) { btn.disabled = false; btn.textContent = 'Share'; err.textContent = x.status === 401 ? 'Your session has ended. Please sign in again.' : x.message; err.hidden = false; }
    });
  }
  async function sendInMessenger(o) {
    if (!needUser()) return;
    const url = window.IPH_ROUTE ? window.IPH_ROUTE.url('#post-' + o.id) : location.origin + '/#post-' + o.id;
    const d = dialog('Send in Messenger', `<form id="iphfSend" novalidate>
      <label class="iphf-send-q">${ico('search')}<input type="search" name="q" placeholder="Search your connections and groups" autocomplete="off" aria-label="Search your connections and groups"></label>
      <div class="iphf-send-chosen" aria-live="polite"></div>
      <div class="iphf-send-list" role="group" aria-label="Choose who to send it to"><div class="iphf-loading"><span class="iphf-spin"></span>Loading…</div></div>
      <label class="iphf-field"><span>Message <small>(optional)</small></span><textarea name="note" maxlength="1500" rows="2" placeholder="Add a message…"></textarea></label>
      <div class="iphf-share-prev">${repostHtml(o)}</div>
      <p class="iphf-err" hidden></p>
      <div class="iphf-dactions"><button type="button" class="cancel" data-close>Cancel</button><button type="submit" class="go" disabled>Send</button></div></form>`);
    const f = d.querySelector('form'), list = d.querySelector('.iphf-send-list'), chosenEl = d.querySelector('.iphf-send-chosen');
    const err = d.querySelector('.iphf-err'), btn = d.querySelector('.go');
    const chosen = new Map(); // key -> { key, name, photo, threadId | to }
    let convs = [], people = [], timer = 0;
    const keyOf = x => x.threadId ? 't:' + x.threadId : 'u:' + x.to;
    const row = x => `<label class="iphf-send-row"><input type="checkbox" value="${esc(x.key)}"${chosen.has(x.key) ? ' checked' : ''}>
      ${x.group ? `<span class="iphf-av sm iphf-av-group" aria-hidden="true">${ico('user')}</span>` : avatar(x.person, 'sm')}
      <span class="iphf-send-name"><b>${esc(x.name)}</b><small>${esc(x.sub || '')}</small></span></label>`;
    const draw = () => {
      const q = f.q.value.trim().toLowerCase();
      const seen = new Set(), all = [];
      for (const x of [...convs, ...people]) { if (seen.has(x.key) || (x.username && seen.has('u:' + x.username))) continue; seen.add(x.key); if (x.username) seen.add('u:' + x.username); all.push(x); }
      const shown = q ? all.filter(x => x.name.toLowerCase().includes(q) || (x.username || '').includes(q)) : all;
      list.innerHTML = shown.length ? shown.slice(0, 40).map(row).join('')
        : `<p class="iphf-sub" style="padding:10px 4px">${all.length || q ? 'No one matches.' : 'You can send posts to your connections. Connect with members to message them.'}</p>`;
      drawChosen();
    };
    const drawChosen = () => {
      list.querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = chosen.has(c.value); });
      chosenEl.innerHTML = [...chosen.values()].map(x => `<span class="iphf-chip">${esc(x.name)}<button type="button" data-unchoose="${esc(x.key)}" aria-label="Remove ${esc(x.name)}">×</button></span>`).join('');
      btn.disabled = !chosen.size; btn.textContent = chosen.size > 1 ? `Send to ${chosen.size}` : 'Send';
    };
    const byKey = k => [...convs, ...people].find(x => x.key === k);
    list.addEventListener('change', e => { const c = e.target.closest('input[type=checkbox]'); if (!c) return; const x = byKey(c.value); if (c.checked && x) chosen.set(x.key, x); else chosen.delete(c.value); drawChosen(); });
    chosenEl.addEventListener('click', e => { const b = e.target.closest('[data-unchoose]'); if (b) { chosen.delete(b.dataset.unchoose); drawChosen(); } });
    const fromPeople = arr => arr.map(pp => ({ to: pp.username, key: 'u:' + pp.username, username: pp.username, name: pp.name || '@' + pp.username, sub: pp.title || pp.discipline || '', person: pp }));
    f.q.addEventListener('input', () => {
      clearTimeout(timer); draw();
      const q = f.q.value.trim();
      if (q.length >= 2) timer = setTimeout(async () => { try { const r = await api('GET', '/api/dm/people?q=' + encodeURIComponent(q)); people = [...people, ...fromPeople(r.people || [])]; draw(); } catch (_) {} }, 250);
    });
    f.q.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
    try {
      const [t, pp] = await Promise.all([api('GET', '/api/dm/threads'), api('GET', '/api/dm/people')]);
      convs = (t.threads || []).filter(x => x.with && !x.with.gone).map(x => x.with.group
        ? { threadId: x.id, key: 't:' + x.id, group: true, name: x.with.name || 'Group chat', sub: x.with.title || 'Group' }
        : { to: x.with.username, key: 'u:' + x.with.username, username: x.with.username, name: x.with.name || '@' + x.with.username, sub: x.with.title || x.with.discipline || '', person: x.with });
      people = fromPeople(pp.people || []);
      draw();
    } catch (x) { list.innerHTML = `<p class="iphf-err">${esc(x.message)}</p>`; }
    f.addEventListener('submit', async e => {
      e.preventDefault();
      if (!chosen.size) return;
      const note = f.note.value.trim(), body = (note ? note + '\n' : '') + url;
      btn.disabled = true; err.hidden = true;
      const failed = [];
      let sent = 0;
      for (const x of chosen.values()) {
        btn.textContent = `Sending… ${sent + 1}/${chosen.size}`;
        try { await api('POST', '/api/dm/messages', x.threadId ? { threadId: x.threadId, body } : { to: x.to, body }); sent++; chosen.delete(x.key); }
        catch (y) { failed.push(`${x.name}: ${y.message}`); }
      }
      if (!failed.length) { d.close(); toast(sent === 1 ? 'Sent in Messenger.' : `Sent to ${sent} conversations in Messenger.`); return; }
      draw(); err.textContent = (sent ? `Sent to ${sent}. ` : '') + 'Not sent to ' + failed.join('; '); err.hidden = false;
    });
  }

  // ---------------------------------------------------------------- events
  // Touch: hold Like to pick a reaction. Mouse users get the picker on hover, keyboard users on Tab.
  let holdTimer = 0;
  const closeTrays = () => document.querySelectorAll('.iphf-react.open').forEach(x => x.classList.remove('open'));
  on('pointerdown', e => {
    const b = e.target.closest('.iphf-react-btn');
    if (!b || e.pointerType === 'mouse') return;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { b.dataset.held = '1'; closeTrays(); b.parentElement.classList.add('open'); }, 450);
  });
  ['pointerup', 'pointercancel'].forEach(ev => on(ev, () => clearTimeout(holdTimer)));
  on('contextmenu', e => { if (e.target.closest('.iphf-react-btn')) e.preventDefault(); });
  on('mouseleave', e => { if (e.target.classList && e.target.classList.contains('iphf-react')) { e.target.classList.remove('quiet'); S.rquiet = null; } }, true);
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.iphf-react')) closeTrays(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeTrays(); });

  on('keydown', e => { const o = e.key === 'Enter' && e.target.closest && e.target.closest('[data-orig]'); if (o && e.target === o) location.hash = '#post-' + o.dataset.orig; });
  on('click', async e => {
    const t = e.target;
    if (menuEl && !t.closest('.iphf-menu')) closeMenu();
    let el;
    if (modalOpen() && t.closest('[data-profile], a[href^="#"]')) modalEl.close();
    if ((el = t.closest('[data-profile]'))) { if (window.IPH_CONNECT) window.IPH_CONNECT.openProfile(el.dataset.profile); return; }
    // The shared post inside a share opens the original (not when using its video or a link in it).
    if ((el = t.closest('[data-orig]')) && !t.closest('a, video, button')) { if (modalOpen()) openPostModal(el.dataset.orig); else location.hash = '#post-' + el.dataset.orig; return; }
    if ((el = t.closest('[data-signin]'))) { signIn(); return; }
    if ((el = t.closest('[data-signout]'))) {
      el.disabled = true;
      A.logout().then(() => toast('You are signed out.'), x => { el.disabled = false; toast(x.message); });
      return;
    }
    if ((el = t.closest('[data-compose]'))) { compose(el.dataset.compose); return; }
    if ((el = t.closest('[data-tab]'))) {
      const tab = el.dataset.tab;
      S.tab = S.tab === tab && tab !== 'all' && el.classList.contains('iphf-link') ? 'all' : tab;
      renderFilters(); renderProfile(); load(); return;
    }
    if ((el = t.closest('[data-disc]'))) { S.discipline = S.discipline === el.dataset.disc ? '' : el.dataset.disc; renderDisciplines(); renderFilters(); load(); window.scrollTo({ top: root.offsetTop - 80, behavior: 'smooth' }); return; }
    if ((el = t.closest('[data-hot-thread]'))) { if (CN()) CN().openThread(el.dataset.hotThread); return; }
    if ((el = t.closest('[data-hot-post]'))) { openPostModal(el.dataset.hotPost); return; }
    if ((el = t.closest('[data-topic]'))) { S.tag = el.dataset.topic; S.tab = 'all'; renderFilters(); load(); window.scrollTo({ top: root.offsetTop - 80, behavior: 'smooth' }); return; }
    if ((el = t.closest('[data-clear]'))) { S[el.dataset.clear] = ''; renderFilters(); renderDisciplines(); load(); return; }
    if ((el = t.closest('[data-delcomment]'))) {
      const cid = el.dataset.delcomment, pid = el.closest('[data-post]').dataset.post;
      confirmBox('Delete comment?', 'This removes the comment for everyone.', async () => {
        await api('DELETE', '/api/feed/comments/' + encodeURIComponent(cid));
        const c = S.comments[pid]; if (c && c.list) c.list = c.list.filter(x => x.id !== cid && x.parent !== cid);
        if (S.reply && (S.reply.top === cid || S.reply.cid === cid)) S.reply = null;
        updatePost(pid, p => { p.comments = c && c.list ? c.list.length : Math.max(0, p.comments - 1); }); toast('Comment deleted.');
      });
      return;
    }
    if ((el = t.closest('[data-reply]'))) {
      if (!needUser()) return;
      const cid = el.dataset.reply, pid = el.closest('[data-post]').dataset.post;
      const x = (S.comments[pid]?.list || []).find(y => y.id === cid);
      if (!x) return;
      S.reply = { pid, cid, top: x.parent || x.id };
      redrawPost(pid);
      scope().querySelector(`[data-post="${CSS.escape(pid)}"] [data-rform] textarea`)?.focus();
      return;
    }
    if ((el = t.closest('[data-repcomment]'))) {
      const cid = el.dataset.repcomment, pid = el.closest('[data-post]').dataset.post;
      const c = (S.comments[pid]?.list || []).find(x => x.id === cid);
      report('comment', cid, 'feed comment by ' + handle(author(c ? c.author : '')));
      return;
    }
    if ((el = t.closest('[data-creact]'))) {
      const pid = el.closest('[data-post]')?.dataset.post, cid = el.closest('[data-comment]')?.dataset.comment;
      if (pid && cid) setCommentReaction(pid, cid, el.dataset.creact || null);
      return;
    }
    if ((el = t.closest('[data-react]'))) {
      const card = el.closest('[data-post]'), p = card && findPost(card.dataset.post);
      el.closest('.iphf-react')?.classList.remove('open');
      if (p) S.rquiet = p.id; // keep the picker closed until the pointer leaves it
      if (p) setReaction(p, p.my === el.dataset.react ? null : el.dataset.react);
      return;
    }
    if (!(el = t.closest('[data-act]'))) return;
    const act = el.dataset.act;
    if (act === 'retry' || act === 'fresh') { load(); return; }
    if (act === 'loadmore') { load(true); return; }
    const card = el.closest('[data-post]'), p = card && findPost(card.dataset.post);
    if (!p) return;
    if (act === 'menu') { openMenu(el, p); return; }
    if (act === 'more') { S.expanded.has(p.id) ? S.expanded.delete(p.id) : S.expanded.add(p.id); redrawPost(p.id); return; }
    if (act === 'share') { openShareMenu(el, p); return; }
    if (act === 'photo') { viewPhoto(p); return; }
    if (act === 'save') {
      saved = saved.includes(p.id) ? saved.filter(x => x !== p.id) : [...saved, p.id]; writeList(KEY_SAVED, saved);
      toast(saved.includes(p.id) ? 'Saved. Find it under Saved.' : 'Removed from Saved.');
      if (S.tab === 'saved' && !saved.includes(p.id)) { S.posts = S.posts.filter(x => x.id !== p.id); renderFeed(); } else redrawPost(p.id);
      renderProfile(); return;
    }
    if (act === 'forum') { if (p.thread && CN()) CN().openThread(p.thread); return; }
    if (act === 'cancelreply') { S.reply = null; redrawPost(p.id); return; }
    if (act === 'connect' || act === 'accept') {
      if (!needUser() || !CN()) return;
      const who = author(p.author);
      el.disabled = true;
      try {
        await (act === 'connect' ? CN().request(who.username) : CN().accept(who.username));
        toast(act === 'connect' ? (connStatus(p.author) === 'connected' ? `You are now connected with ${handle(who)}.` : `Connection request sent to ${handle(who)}.`) : `You are now connected with ${handle(who)}.`);
      } catch (x) { el.disabled = false; toast(x.message); }
      return;
    }
    if (act === 'comments') {
      if (S.open.has(p.id)) S.open.delete(p.id);
      else if (p.kind === 'forum') { S.open.add(p.id); if (p.thread && (!S.freplies[p.id] || S.freplies[p.id].error)) { delete S.freplies[p.id]; loadForumReplies(p); } }
      else { S.open.add(p.id); if (!S.comments[p.id] || S.comments[p.id].error) { delete S.comments[p.id]; loadComments(p.id); } }
      redrawPost(p.id);
      if (S.open.has(p.id) && me()) scope().querySelector(`[data-post="${CSS.escape(p.id)}"] :is([data-cform],[data-fform]) textarea`)?.focus();
      return;
    }
    if (act === 'reactors') { openReactors(p); return; }
    if (act === 'react') {
      if (el.dataset.held) { delete el.dataset.held; return; } // a long press opened the picker
      setReaction(p, p.my ? null : 'like');
    }
  });

  on('submit', async e => {
    const f = e.target;
    if (f.id === 'iphfSearch') {
      e.preventDefault();
      S.q = f.q.value.trim(); renderFilters(); load(); return;
    }
    if (f.dataset.rform || f.dataset.fform) {
      e.preventDefault();
      const id = f.dataset.rform || f.dataset.fform, body = f.body.value.trim(), btn = f.querySelector('button[type=submit]');
      if (!body || !needUser()) return;
      const p = findPost(id); if (!p) return;
      if (f.dataset.fform && body.length < 3) { toast('The reply is too short (at least 3 characters).'); return; }
      btn.disabled = true;
      try {
        const text = M() ? M().encode(body) : body;
        if (f.dataset.rform) {
          const d = await api('POST', '/api/feed/posts/' + encodeURIComponent(id) + '/comments', { body: text, parentId: f.dataset.parent });
          f.body.value = '';
          Object.assign(S.authors, d.authors || {});
          S.comments[id] = { list: d.comments }; S.reply = null;
          updatePost(id, x => { x.comments = d.comments.length; });
        } else {
          const d = await api('POST', '/api/forum/threads/' + encodeURIComponent(p.thread) + '/replies?view=thread', { text });
          f.body.value = '';
          Object.assign(S.authors, d.authors || {});
          S.freplies[id] = d;
          updatePost(id, x => { x.replies = d.replies.length; });
          toast('Reply posted. It shows in the Forum too.');
        }
      } catch (x) { btn.disabled = false; toast(x.message); }
      return;
    }
    if (f.dataset.cform) {
      e.preventDefault();
      const id = f.dataset.cform, body = f.body.value.trim(), btn = f.querySelector('button[type=submit]');
      if (!body || !needUser()) return;
      btn.disabled = true;
      try {
        const d = await api('POST', '/api/feed/posts/' + encodeURIComponent(id) + '/comments', { body: M() ? M().encode(body) : body });
        f.body.value = ''; // before the redraw below, which keeps whatever is left in the box
        Object.assign(S.authors, d.authors || {});
        S.comments[id] = { list: d.comments };
        updatePost(id, p => { p.comments = d.comments.length; });
        scope().querySelector(`[data-cform="${CSS.escape(id)}"] textarea`)?.focus();
      } catch (x) { btn.disabled = false; toast(x.message); }
    }
  });
  // @mentions in comments (the list's own Enter picks a member instead of posting).
  if (M()) M().watch('#iphFeed .iphf-cform textarea, .iphf-postmodal .iphf-cform textarea');
  // Emoji button inside every comment and reply box.
  if (window.IPH_EMOJI) window.IPH_EMOJI.watch('#iphFeed .iphf-cform textarea, .iphf-postmodal .iphf-cform textarea');
  else addEventListener('load', () => window.IPH_EMOJI && window.IPH_EMOJI.watch('#iphFeed .iphf-cform textarea, .iphf-postmodal .iphf-cform textarea'), { once: true });
  // Enter posts a comment; Shift+Enter adds a line.
  on('keydown', e => {
    if (e.key === 'Escape' && menuEl) { closeMenu(); return; }
    const ta = e.target.closest('.iphf-cform textarea');
    if (ta && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ta.form.requestSubmit(); }
  });
  on('input', e => {
    const ta = e.target.closest('.iphf-cform textarea');
    if (ta) { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight + 2) + 'px'; }
  });
  document.addEventListener('click', e => { if (menuEl && !root.contains(e.target) && !(modalEl && modalEl.contains(e.target))) closeMenu(); });
  // Drag a photo or video onto the home post box to start a post with it.
  {
    const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
    const card = () => root.querySelector('#iphfComposer');
    root.addEventListener('dragover', e => { const c = card(); if (!c || !hasFiles(e) || !c.contains(e.target)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; c.classList.add('iphf-drop'); });
    root.addEventListener('dragleave', e => { const c = card(); if (c && !c.contains(e.relatedTarget)) c.classList.remove('iphf-drop'); });
    root.addEventListener('drop', e => {
      const c = card(); if (!c || !c.contains(e.target)) return;
      c.classList.remove('iphf-drop');
      const fl = [...(e.dataTransfer?.files || [])].find(x => /^(image|video)\//.test(x.type) || /\.(mp4|mov|webm)$/i.test(x.name));
      if (!fl) return;
      e.preventDefault();
      compose('post', null, fl);
    });
  }
  // The header's Me menu → "Saved posts".
  document.addEventListener('iph:feed-tab', e => {
    const tab = e.detail;
    if (!TABS.some(([k]) => k === tab)) return;
    S.tab = tab; renderFilters(); renderProfile(); load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ---------------------------------------------------------------- Home vs. landing page
  // body.iph-home is set while no page view (body.view-*) is open and the landing page was not asked for.
  const main = document.getElementById('top');
  let landing = false;
  const landingTarget = hash => {
    if (!hash || hash === '#' || hash === '#top' || /^#post-/.test(hash)) return null;
    let el = null;
    try { el = document.getElementById(decodeURIComponent(hash.slice(1))); } catch (_) {}
    return el && main && main.contains(el) && !root.contains(el) && el !== main ? el : null;
  };
  function syncHome() {
    // A page opened in #pageHost (Forum, Members …) counts as a page view too.
    const host = document.getElementById('pageHost');
    const view = [...document.body.classList].some(c => c.startsWith('view-')) || !!(host && !host.hidden);
    const want = !view && !landing;
    if (document.body.classList.contains('iph-home') !== want) document.body.classList.toggle('iph-home', want);
  }
  function setLanding(on) { if (landing !== on) { landing = on; syncHome(); } }
  new MutationObserver(syncHome).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  const hostEl = document.getElementById('pageHost');
  if (hostEl) { new MutationObserver(syncHome).observe(hostEl, { attributes: true, attributeFilter: ['hidden'] }); syncHome(); }
  // Runs before the browser (or the site's router) follows the link, so the target section is visible
  // when it scrolls there. Capture on window: the router stops the click at document for its own links.
  window.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (href === '#top' || href === '#') setLanding(false);
    else if (landingTarget(href)) setLanding(true);
  }, true);
  window.addEventListener('hashchange', () => {
    if (landingTarget(location.hash)) setLanding(true);
    else if (!location.hash || location.hash === '#top') setLanding(false);
    if (/^#post-/.test(location.hash)) { setLanding(false); openShared(); }
  });
  if (landingTarget(location.hash)) landing = true;
  syncHome();
  // The site now shows the feed or the landing page: let route.js show the landing sections again.
  if (window.IPH_ROUTE && IPH_ROUTE.ready) IPH_ROUTE.ready();

  // Connection buttons and counts follow the member's connections (connect.js).
  document.addEventListener('iph:connections', () => { renderProfile(); if (S.posts.length || S.shared) renderFeed(); });

  // ---------------------------------------------------------------- engineering news (RSS)
  async function loadNews() {
    const card = $('#iphfNewsCard'); if (!card) return;
    let d;
    try { d = await api('GET', '/api/news'); } catch (_) { return; }
    const items = (d && d.items) || [], names = Object.fromEntries(((d && d.sources) || []).map(x => [x.id, x]));
    if (!items.length) return;
    const safe = u => /^https:\/\//.test(u) ? u : '#';
    $('#iphfNews').innerHTML = items.map(n => `<a class="iphf-trend iphf-news" href="${esc(safe(n.url))}" target="_blank" rel="noopener noreferrer"><em>${esc((names[n.src] || {}).name || 'News')}</em><b>${esc(n.t)}</b>${n.at ? `<span>${esc(ago(n.at))}</span>` : ''}</a>`).join('');
    $('#iphfNewsFrom').innerHTML = 'Sources: ' + Object.values(names).map(x => `<a href="${esc(safe(x.url))}" target="_blank" rel="noopener noreferrer">${esc(x.name)}</a>`).join(' · ');
    card.hidden = false;
  }

  // ---------------------------------------------------------------- start
  renderAll();
  loadNews();
  const start = () => { load(); openShared(); };
  if (A && A.ready) {
    A.ready.then(() => { if (!A.available) { S.live = false; renderAll(); return; } renderAll(); start(); });
    let last = A.user ? A.user.id : null;
    A.onChange(u => { const id = u ? u.id : null; if (id === last) { renderProfile(); renderComposer(); return; } last = id; S.comments = {}; renderAll(); if (A.available) load(); });
  } else start();
})();
