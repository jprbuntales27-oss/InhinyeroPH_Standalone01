/* InhinyeroPH as an installed app (Phase 1 of the mobile plan): no app store, the site itself installs.
 *
 *  - Registers the service worker (/sw.js) on every visit: offline page, cached files, push alerts.
 *  - "Get the app" card for signed-in members, from their second visit on, until they install it or say Not now
 *    (then not again for 14 days):
 *      Android / Chrome / Edge: the browser's own install prompt (beforeinstallprompt).
 *      iPhone / iPad: step-by-step "Share → Add to Home Screen" guide (Safari has no install prompt).
 *      Facebook, Messenger, Instagram and other in-app browsers: how to open the page in the phone's browser
 *      first, since those cannot install anything. Many members arrive from Facebook links.
 *  - window.IPH_APP for the header's Me menu ("Install the app"); it raises 'iph:app' on document when that changes.
 *  - Home-screen shortcuts (manifest.webmanifest): /?app=messages opens Messages.
 *  - Inside the Android app (mobile/, Capacitor; its WebView adds "InhinyeroPHApp/" to the user agent): no install
 *    offers, and the phone's Back button closes what is open (a window, Messages, Alerts, a header menu) before it
 *    goes back a page; on the first page it puts the app in the background, as Android apps do.
 * Loaded in <head> with defer (build/patches.py). The app icon badge count is set in connect.js (setTitle). */
(function () {
  'use strict';
  if (window.IPH_APP) return;

  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const nativeApp = /InhinyeroPHApp\//.test(ua);

  // iPhone and iPad: Safari zooms the page in when a text box with text under 16 px is tapped, and leaves it zoomed, so
  // the page ends up wider than the screen. maximum-scale=1 stops that automatic zoom; on iOS people can still pinch to
  // zoom. (Android does not auto-zoom, and there maximum-scale would block pinch zoom, so it is left alone.)
  if (isIOS) {
    const vp = document.querySelector('meta[name="viewport"]');
    if (vp && !/maximum-scale/.test(vp.content)) vp.content = vp.content + ', maximum-scale=1';
  }
  const inApp = /FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Line\/|MicroMessenger|TikTok|musical_ly|Snapchat|Twitter/i.test(ua);
  const standalone = () => nativeApp || (window.matchMedia && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches))
    || navigator.standalone === true;
  const KEY = 'iph_app_install';   // { visits, until, installed }
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } };
  const write = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {} };
  const changed = () => document.dispatchEvent(new CustomEvent('iph:app'));
  const signedIn = () => { const A = window.IPH_ACCOUNT; return !!(A && A.user); };

  // ---------------------------------------------------------------- service worker
  if ('serviceWorker' in navigator && window.isSecureContext) {
    const reg = () => navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(e => console.warn('sw', e));
    if (document.readyState === 'complete') reg(); else addEventListener('load', reg, { once: true });
  }

  // ---------------------------------------------------------------- visits (once per browser session)
  (function countVisit() {
    try { if (sessionStorage.getItem('iph_app_seen')) return; sessionStorage.setItem('iph_app_seen', '1'); } catch (_) { return; }
    const s = read(); s.visits = (s.visits || 0) + 1;
    if (standalone()) s.installed = true; // opened from the Home Screen: it is installed
    write(s);
  })();

  // ---------------------------------------------------------------- install prompt
  let deferred = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; changed(); schedule(); });
  addEventListener('appinstalled', () => { deferred = null; const s = read(); s.installed = true; write(s); hideCard(); changed(); });

  // How this browser can install: 'prompt' (Android/Chrome/Edge), 'ios' (Share → Add to Home Screen),
  // 'browser' (in-app browser: open in the phone's browser first), or '' (installed, or no way to).
  function how() {
    if (standalone()) return '';
    if (inApp && (isIOS || isAndroid)) return 'browser';
    if (deferred) return 'prompt';
    if (isIOS) return 'ios';
    return '';
  }

  async function install() {
    hideCard();
    const h = how();
    if (h === 'prompt') {
      const e = deferred; deferred = null; changed();
      try {
        await e.prompt();
        const r = await e.userChoice;
        if (r && r.outcome === 'accepted') { const s = read(); s.installed = true; write(s); return true; }
      } catch (_) {}
      snooze();
      return false;
    }
    if (h === 'ios' || h === 'browser') { guide(h); return false; }
    return false;
  }

  function snooze() { const s = read(); s.until = Date.now() + 14 * 864e5; write(s); }

  // ---------------------------------------------------------------- styles
  const css = `
.iapp-card { position: fixed; z-index: 1350; left: 50%; bottom: 24px; transform: translateX(-50%); box-sizing: border-box;
  width: min(420px, calc(100vw - 24px)); display: flex; align-items: center; gap: 12px; padding: 12px 12px 12px 14px;
  background: #fff; color: #1d1d1f; border: 1px solid #e8e8ed; border-radius: 16px; box-shadow: 0 12px 36px rgba(29, 29, 31, .18);
  font: 14px/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; animation: iapp-in .25s ease-out; }
@keyframes iapp-in { from { opacity: 0; transform: translate(-50%, 12px); } }
@media (max-width: 640px) { .iapp-card { bottom: calc(88px + env(safe-area-inset-bottom, 0px)); } }
.iapp-card img { width: 44px; height: 44px; border-radius: 10px; flex: none; }
.iapp-card .iapp-txt { flex: 1; min-width: 0; }
.iapp-card b { display: block; font-size: 14px; }
.iapp-card span { display: block; color: #6e6e73; font-size: 12.5px; }
.iapp-btns { display: flex; flex-direction: column; gap: 4px; flex: none; }
.iapp-card button, .iapp-sheet button { font: inherit; font-weight: 600; border: 0; border-radius: 999px; cursor: pointer; }
.iapp-card .iapp-go, .iapp-sheet .iapp-go { color: #fff; background: #0071e3; padding: 7px 16px; }
.iapp-card .iapp-no { color: #6e6e73; background: none; padding: 4px 10px; font-weight: 500; font-size: 12.5px; }
.iapp-card button:focus-visible, .iapp-sheet button:focus-visible { outline: 2px solid #0071e3; outline-offset: 2px; }
dialog.iapp-sheet { box-sizing: border-box; width: min(420px, calc(100vw - 24px)); max-height: calc(100vh - 24px); margin: auto auto 12px; padding: 22px 20px 18px;
  border: 0; border-radius: 18px; color: #1d1d1f; background: #fff; box-shadow: 0 20px 50px rgba(29, 29, 31, .3);
  font: 15px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
@media (min-width: 641px) { dialog.iapp-sheet { margin: auto; } }
dialog.iapp-sheet::backdrop { background: rgba(29, 29, 31, .45); }
.iapp-sheet h2 { margin: 0 0 4px; font-size: 18px; }
.iapp-sheet p { margin: 0 0 14px; color: #6e6e73; font-size: 14px; }
.iapp-sheet ol { margin: 0 0 18px; padding: 0; list-style: none; counter-reset: s; }
.iapp-sheet li { counter-increment: s; display: flex; align-items: center; gap: 12px; padding: 9px 0; border-top: 1px solid #e8e8ed; }
.iapp-sheet li::before { content: counter(s); flex: none; width: 26px; height: 26px; border-radius: 50%; background: #f5f5f7; display: grid; place-items: center; font-weight: 700; font-size: 13px; }
.iapp-sheet li svg { width: 22px; height: 22px; flex: none; fill: none; stroke: #0071e3; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; vertical-align: -5px; }
.iapp-sheet .iapp-go { width: 100%; padding: 10px; }
`;
  let styled = false;
  function style() {
    if (styled) return; styled = true;
    const el = document.createElement('style'); el.textContent = css; document.head.appendChild(el);
  }

  // ---------------------------------------------------------------- card
  let card = null, timer = null;
  function hideCard() { clearTimeout(timer); if (card) { card.remove(); card = null; } }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(maybeShow, 6000);
  }
  function maybeShow() {
    if (card || !signedIn() || !how()) return;
    const s = read();
    if (s.installed || (s.visits || 0) < 2 || (s.until && s.until > Date.now())) return;
    if (document.querySelector('dialog[open]')) { schedule(); return; } // not on top of another window
    style();
    const h = how();
    card = document.createElement('div');
    card.className = 'iapp-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Get the InhinyeroPH app');
    card.innerHTML = `<img src="/icon-192.png" alt="">
      <div class="iapp-txt"><b>Get the InhinyeroPH app</b><span>${h === 'browser'
        ? 'Open InhinyeroPH in your phone’s browser to add the app.'
        : 'Opens full screen from your home screen, with alerts for messages and replies.'}</span></div>
      <div class="iapp-btns"><button type="button" class="iapp-go">${h === 'prompt' ? 'Install' : 'Show me'}</button>
      <button type="button" class="iapp-no">Not now</button></div>`;
    card.querySelector('.iapp-go').onclick = () => install();
    card.querySelector('.iapp-no').onclick = () => { snooze(); hideCard(); };
    document.body.appendChild(card);
  }

  // ---------------------------------------------------------------- guides (iPhone, in-app browsers)
  const SHARE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  const ADD_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>';
  const DOTS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>';
  function guide(kind) {
    style();
    const d = document.createElement('dialog');
    d.className = 'iapp-sheet';
    d.setAttribute('aria-labelledby', 'iappTitle');
    if (kind === 'browser') {
      const browser = isIOS ? 'Safari' : 'Chrome';
      d.innerHTML = `<h2 id="iappTitle">Open in ${browser} first</h2>
        <p>This page is open inside another app, which can’t add InhinyeroPH to your home screen.</p>
        <ol><li><span>Tap the menu ${DOTS_ICON} at the top or bottom of this screen.</span></li>
        <li><span>Choose <b>Open in ${isIOS ? 'external browser' : 'Chrome'}</b> (or <b>Open in browser</b>).</span></li>
        <li><span>In ${browser}, sign in and tap <b>Get the app</b>.</span></li></ol>
        <button type="button" class="iapp-go">OK</button>`;
    } else {
      d.innerHTML = `<h2 id="iappTitle">Add InhinyeroPH to your Home Screen</h2>
        <p>It opens full screen like any app, and can alert you about messages and replies.</p>
        <ol><li><span>Tap the Share button ${SHARE_ICON} in ${/CriOS|EdgiOS|FxiOS/.test(ua) ? 'the address bar' : 'Safari’s toolbar'}.</span></li>
        <li><span>Scroll down and tap <b>Add to Home Screen</b> ${ADD_ICON}</span></li>
        <li><span>Tap <b>Add</b>, then open InhinyeroPH from your Home Screen.</span></li></ol>
        <button type="button" class="iapp-go">Got it</button>`;
    }
    d.querySelector('.iapp-go').onclick = () => d.close();
    d.addEventListener('close', () => { snooze(); d.remove(); });
    d.addEventListener('click', e => { if (e.target === d) d.close(); }); // tap outside
    document.body.appendChild(d);
    d.showModal();
  }

  // ---------------------------------------------------------------- shortcuts (/?app=messages)
  (function shortcut() {
    let what = '';
    try {
      const q = new URLSearchParams(location.search); what = q.get('app') || '';
      if (!what) return;
      q.delete('app');
      const rest = q.toString();
      history.replaceState(history.state, '', location.origin + location.pathname + (rest ? '?' + rest : ''));
    } catch (_) { return; }
    if (what !== 'messages') return;
    let tries = 0;
    (function open() {
      if (window.IPH_MESSENGER && signedIn()) { window.IPH_MESSENGER.open(); return; }
      if (tries++ < 80) setTimeout(open, 250);
    })();
  })();

  // ---------------------------------------------------------------- Android app: Back button and opened links
  (function backButton() {
    const C = window.Capacitor, App = C && C.Plugins && C.Plugins.App;
    if (!nativeApp || !App || !App.addListener) return;
    const shown = el => !!el && !el.hidden && el.getClientRects().length > 0;
    const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    App.addListener('backButton', ({ canGoBack }) => {
      const dialogs = [...document.querySelectorAll('dialog[open]')];
      const top = dialogs[dialogs.length - 1];
      if (top) { top.requestClose ? top.requestClose() : top.close(); return; }
      if (shown(document.getElementById('imsPanel')) && window.IPH_MESSENGER) { window.IPH_MESSENGER.close(); return; }
      const ntf = document.querySelector('[role="dialog"][aria-label="Notifications"]');
      const menu = document.querySelector('#iphHeader [aria-expanded="true"]');
      if (shown(ntf) || menu) { escape(); return; }
      if (canGoBack) { history.back(); return; }
      App.minimizeApp();
    });
    // A tapped inhinyeroph.com link (email, Facebook, chat) opened the app: show that page. The browser's hand-back
    // after Continue with Google (com.inhinyeroph.app://google?code=…) goes to /google, which finishes the sign-in.
    function opened(url) {
      try {
        const u = new URL(url);
        if (u.protocol === 'com.inhinyeroph.app:') {
          const code = new URLSearchParams(u.search).get('code');
          if (code) location.href = '/google?code=' + encodeURIComponent(code);
          return;
        }
        if (!/^(www\.)?inhinyeroph\.com$/i.test(u.hostname)) return;
        const here = location.pathname + location.search + location.hash, there = u.pathname + u.search + u.hash;
        if (there !== here) location.href = there;
      } catch (_) {}
    }
    App.addListener('appUrlOpen', ({ url }) => opened(url));
    // The app was closed: the link started it, and it opened on the home page.
    if (App.getLaunchUrl) App.getLaunchUrl().then(r => {
      if (!r || !r.url) return;
      try { if (sessionStorage.getItem('iph_launch_url') === r.url) return; sessionStorage.setItem('iph_launch_url', r.url); } catch (_) { return; }
      opened(r.url);
    }).catch(() => {});
  })();

  window.IPH_APP = {
    // 'prompt', 'ios', 'browser' or '': whether the Me menu offers "Install the app".
    canInstall: () => !!how(),
    nativeApp,
    installed: standalone,
    install,
  };

  // First check once the page and account are ready (the install prompt itself may come later: see above).
  const A = window.IPH_ACCOUNT;
  const start = () => { changed(); schedule(); if (A && A.onChange) A.onChange(() => { changed(); if (!signedIn()) hideCard(); else schedule(); }); };
  if (A && A.ready) A.ready.then(start, start); else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
