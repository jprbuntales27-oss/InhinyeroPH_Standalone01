/* InhinyeroPH sign-in gate: visitors who are not signed in see only the login page (design "Blueprint Split").
 *
 * - Sign in: username or email + password through IPH_ACCOUNT.login; Google through the site's /google page.
 * - Register: first name, last name, email, username and password here, then the site's full registration form
 *   (#members-register, which also asks for school, graduation year and discipline) opens with them filled in.
 *   That one page is the only part of the site a signed-out visitor can reach.
 * - Signing in or registering lifts the gate on the page that was asked for; signing out brings it back.
 * Loaded in <head> of the main page only (not in frames), right after route.js and dialog.js.
 */
(function () {
  'use strict';
  if (window.IPH_GATE || window.top !== window) return;
  const OPEN_ROUTES = ['#members-register'];
  const LOGO = '/login-logo.png';
  const root = document.documentElement;
  // The account script remembers whether this browser was signed in: if not, cover the site before it paints.
  let hint = '';
  try { hint = localStorage.getItem('iph_member_session') || ''; } catch (_) {}
  const CSS = `html.iph-gated,html.iph-gated body{overflow:hidden!important}
html.iph-gate-pending body{visibility:hidden}
html.iph-gate-pending #iph-gate{visibility:visible}
#iph-gate{position:fixed!important;inset:0!important;z-index:2147483000!important;display:block!important;overflow:auto!important;margin:0!important;padding:0!important;border:0!important;background:#fff!important}
#iph-gate[hidden]{display:none!important}`;
  // Inside the shadow root: the site's own (layered, !important) styles cannot reach the login page.
  const SHADOW_CSS = `:host{all:initial;display:block;color:#0f172a;font:15px/1.55 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;min-height:100%}

*{box-sizing:border-box}
.g-wrap{display:grid;grid-template-columns:1.1fr 1fr;min-height:100vh}
.g-hero{position:relative;overflow:hidden;color:#e8eeff;background:radial-gradient(1200px 600px at 10% 0%,#1c3f99 0%,transparent 60%),linear-gradient(160deg,#0b1f4d 0%,#0a1840 100%);padding:44px 56px;display:flex;flex-direction:column}
.g-hero::before{content:"";position:absolute;inset:0;background-image:linear-gradient(rgba(147,177,255,.09) 1px,transparent 1px),linear-gradient(90deg,rgba(147,177,255,.09) 1px,transparent 1px),linear-gradient(rgba(147,177,255,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(147,177,255,.05) 1px,transparent 1px);background-size:120px 120px,120px 120px,24px 24px,24px 24px;pointer-events:none}
.g-hero>*{position:relative}
.g-drawing{position:absolute;right:-60px;bottom:-40px;width:520px;opacity:.35;pointer-events:none}
.g-brand{display:inline-flex;align-items:center;background:#fff;border-radius:14px;padding:10px 16px;box-shadow:0 10px 30px rgba(0,0,0,.25);align-self:flex-start}
.g-brand img{height:56px;display:block;margin:-6px -4px}
.g-eyebrow{margin:64px 0 14px;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#9fb7ff}
h1{margin:0;font-size:42px;line-height:1.12;letter-spacing:-.02em;color:#fff;max-width:560px;font-weight:800}
h1 span{color:#f5b301}
.g-lead{margin:18px 0 0;font-size:16.5px;color:#c6d3f5;max-width:520px}
.g-feats{list-style:none;margin:36px 0 0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:14px 22px;max-width:560px}
.g-feats li{display:flex;gap:12px;align-items:flex-start}
.g-feats svg{flex:none;width:36px;height:36px;padding:8px;border-radius:10px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.12);color:#cfe0ff}
.g-feats b{display:block;color:#fff;font-size:14.5px}
.g-feats small{color:#a9b9e2;font-size:13px}
.g-disc{margin-top:auto;padding-top:40px;font-size:12.5px;color:#9fb0dc}
.g-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.g-chips span{padding:5px 11px;border:1px solid rgba(255,255,255,.16);border-radius:999px;color:#dbe5ff;background:rgba(255,255,255,.04)}
.g-side{display:flex;flex-direction:column;justify-content:center;padding:40px 64px;background:#fff}
.g-card{width:100%;max-width:420px;margin:0 auto}
h2{margin:0;font-size:28px;letter-spacing:-.02em;color:#0f172a;font-weight:800}
.g-sub{margin:6px 0 24px;color:#5b6478}
.g-tabs{display:grid;grid-template-columns:1fr 1fr;background:#f5f7fb;border:1px solid #e3e7ef;border-radius:12px;padding:4px;margin-bottom:22px}
.g-tabs button{border:0;background:none;padding:10px;border-radius:9px;font:600 14px/1 inherit;font-family:inherit;color:#5b6478;cursor:pointer}
.g-tabs button[aria-selected=true]{background:#fff;color:#0f172a;box-shadow:0 1px 3px rgba(15,23,42,.12)}
.g-google{width:100%;display:flex;align-items:center;justify-content:center;gap:10px;height:46px;border:1px solid #dadce0;border-radius:10px;background:#fff;font:600 14.5px/1 inherit;font-family:inherit;color:#3c4043;cursor:pointer}
.g-google:hover{background:#f8f9fb}
.g-or{display:flex;align-items:center;gap:12px;margin:20px 0;color:#8a93a6;font-size:12.5px}
.g-or::before,.g-or::after{content:"";flex:1;height:1px;background:#e3e7ef}
label{display:block;font-size:13px;font-weight:600;margin:0 0 6px;color:#0f172a}
.g-field{margin-bottom:16px}
.g-row2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
input{width:100%;height:46px;padding:0 14px;border:1px solid #cfd6e3;border-radius:10px;font:inherit;color:inherit;background:#fff;margin:0;box-shadow:none}
input:focus{outline:none;border-color:#1d4ed8;box-shadow:0 0 0 4px rgba(29,78,216,.14)}
input[aria-invalid=true]{border-color:#dc2626}
.g-hint{margin:6px 0 0;font-size:12px;color:#8a93a6}
.g-pw{position:relative}
.g-pw input{padding-right:70px}
.g-pw button{position:absolute;right:8px;top:8px;height:30px;padding:0 10px;border:0;border-radius:7px;background:#f5f7fb;font:600 12px/1 inherit;font-family:inherit;color:#5b6478;cursor:pointer}
.g-primary{width:100%;height:48px;border:0;border-radius:10px;background:linear-gradient(180deg,#2457e6,#1d4ed8);color:#fff;font:700 15px/1 inherit;font-family:inherit;cursor:pointer;box-shadow:0 8px 20px rgba(29,78,216,.28);margin-top:6px}
.g-primary:hover{filter:brightness(1.05)}
.g-primary[disabled]{opacity:.7;cursor:progress}
.g-err{margin:0 0 14px;padding:10px 12px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:13.5px}
.g-fine{margin:16px 0 0;font-size:12.5px;color:#8a93a6;text-align:center}
.g-fine a,.g-switch a{color:#1d4ed8;font-weight:600;text-decoration:none}
.g-switch{margin:22px 0 0;text-align:center;font-size:14px;color:#5b6478}
.g-foot{margin-top:36px;text-align:center;font-size:12px;color:#9aa3b5}
.g-foot a{color:inherit;margin:0 8px;text-decoration:none}
.g-foot a:hover{text-decoration:underline}
[hidden]{display:none!important}
@media(max-width:980px){.g-wrap{grid-template-columns:1fr}.g-hero{padding:24px 22px 30px}.g-eyebrow{margin-top:24px}h1{font-size:26px}.g-feats,.g-lead,.g-disc,.g-drawing{display:none}.g-side{padding:28px 22px 36px;justify-content:flex-start}}
@media(max-width:420px){.g-row2{grid-template-columns:1fr;gap:0}}`;

  const G_ICON = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.8 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.8 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
  const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const HTML = `<div class="g-wrap">
  <div class="g-hero" role="complementary" aria-label="About InhinyeroPH">
    <span class="g-brand"><img src="${LOGO}" alt="InhinyeroPH"></span>
    <p class="g-eyebrow">For Filipino engineers worldwide</p>
    <h1>Connecting Filipino Engineers. <span>Advancing Engineering Excellence.</span></h1>
    <p class="g-lead">A professional community where licensed and aspiring engineers share knowledge, solve problems together and grow their careers, in the Philippines and abroad.</p>
    <ul class="g-feats">
      <li>${ic('<path d="M4 5h16v10H8l-4 4z"/>')}<div><b>Engineering forum</b><small>Ask, answer and discuss by discipline</small></div></li>
      <li>${ic('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 11h2M13 11h2M9 15h2M13 15h2"/>')}<div><b>Design tools</b><small>Calculators, estimating and tool kits</small></div></li>
      <li>${ic('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2"/>')}<div><b>Career Hub</b><small>Openings, CV and cover letter builders</small></div></li>
      <li>${ic('<path d="M12 3l9 5-9 5-9-5z"/><path d="M7 10.5V15c0 1.5 2.2 3 5 3s5-1.5 5-3v-4.5"/>')}<div><b>PRC board exam</b><small>Schedules, trends and review</small></div></li>
    </ul>
    <div class="g-disc">Engineering disciplines on InhinyeroPH
      <div class="g-chips"><span>Electrical</span><span>Mechanical</span><span>Civil &amp; Structural</span><span>HVAC</span><span>Plumbing &amp; Fire Protection</span><span>Instrumentation</span><span>Piping &amp; Process</span><span>Construction</span></div>
    </div>
    <svg class="g-drawing" viewBox="0 0 400 300" fill="none" stroke="#9fc0ff" stroke-width="1.2" aria-hidden="true">
      <circle cx="250" cy="150" r="90"/><circle cx="250" cy="150" r="58"/><circle cx="250" cy="150" r="14"/>
      <path d="M250 40v-20M250 280v-20M140 150h-20M380 150h-20M172 72l-14-14M342 242l-14-14M328 72l14-14M158 242l14-14"/>
      <path d="M60 260h140M60 254v12M200 254v12"/><text x="112" y="250" fill="#9fc0ff" stroke="none" font-size="11" font-family="monospace">Ø 180</text>
      <path d="M40 40l80 0 0 60-80 0z M40 70h80 M80 40v60" stroke-dasharray="4 4"/>
    </svg>
  </div>
  <div class="g-side" role="main">
    <div class="g-card">
      <h2 id="g-title">Welcome back</h2>
      <p class="g-sub" id="g-sub">Sign in to continue to your engineering community.</p>
      <div class="g-tabs" role="tablist" aria-label="Sign in or register"><button type="button" role="tab" id="g-tab-in" aria-controls="g-in" aria-selected="true" data-g-tab="in">Sign in</button><button type="button" role="tab" id="g-tab-up" aria-controls="g-up" aria-selected="false" data-g-tab="up">Register</button></div>
      <div data-g-google-wrap><button class="g-google" type="button" data-g-google>${G_ICON}<span data-g-glabel>Continue with Google</span></button>
      <div class="g-or" data-g-or-text>or use your InhinyeroPH account</div></div>

      <form id="g-in" role="tabpanel" aria-labelledby="g-tab-in" novalidate>
        <p class="g-err" role="alert" hidden></p>
        <div class="g-field"><label for="g-id">Email or username</label><input id="g-id" name="id" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
        <div class="g-field"><label for="g-pw">Password</label><div class="g-pw"><input id="g-pw" name="password" type="password" autocomplete="current-password" required><button type="button" data-g-show aria-pressed="false">Show</button></div></div>
        <button class="g-primary" type="submit">Sign in</button>
      </form>

      <form id="g-up" role="tabpanel" aria-labelledby="g-tab-up" novalidate hidden>
        <p class="g-err" role="alert" hidden></p>
        <div class="g-row2"><div class="g-field"><label for="g-fn">First name</label><input id="g-fn" autocomplete="given-name" maxlength="50" required></div><div class="g-field"><label for="g-ln">Last name</label><input id="g-ln" autocomplete="family-name" maxlength="50" required></div></div>
        <div class="g-field"><label for="g-em">Email</label><input id="g-em" type="email" autocomplete="email" maxlength="160" required></div>
        <div class="g-field"><label for="g-un">Username</label><input id="g-un" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="20" required><p class="g-hint">3–20 lowercase letters, numbers or underscore. Used for your profile link.</p></div>
        <div class="g-field"><label for="g-pw2">Password</label><div class="g-pw"><input id="g-pw2" type="password" autocomplete="new-password" minlength="8" required><button type="button" data-g-show aria-pressed="false">Show</button></div><p class="g-hint">At least 8 characters.</p></div>
        <button class="g-primary" type="submit">Continue</button>
        <p class="g-fine">Next, you will add your school, graduation year and discipline. By creating an account you agree to the <a href="/terms" target="_blank" rel="noopener">terms</a> and <a href="/privacy" target="_blank" rel="noopener">privacy policy</a>.</p>
      </form>

      <p class="g-switch" data-g-switch></p>
      <p class="g-foot">© InhinyeroPH · Engineering Hub for Filipino Engineers<br><a href="/terms" target="_blank" rel="noopener">Terms</a>·<a href="/privacy" target="_blank" rel="noopener">Privacy</a></p>
    </div>
  </div>
</div>`;

  const COPY = {
    in: { title: 'Welcome back', sub: 'Sign in to continue to your engineering community.', g: 'Continue with Google', sw: 'New to InhinyeroPH? <a href="#" data-g-go="up">Create an account</a>' },
    up: { title: 'Join InhinyeroPH', sub: 'Create your free professional account.', g: 'Sign up with Google', sw: 'Already a member? <a href="#" data-g-go="in">Sign in</a>' },
  };

  let el = null, sr = null, signedIn = hint === 'true', known = false, inertSet = [];
  const A = () => window.IPH_ACCOUNT || null;
  const route = () => (window.IPH_ROUTE ? window.IPH_ROUTE.hash : location.hash) || '';
  const open = () => !signedIn && !OPEN_ROUTES.includes(route().split('?')[0]);
  // Signed out, /plans opens the stand-alone pricing page (/pricing), which anyone can read, instead of the sign-in
  // page. Not while this browser still says it is signed in: pricing.html sends a member back to /plans, so that would
  // go round in circles (account.js turns the hint off once the server says the session has ended).
  function toPricing() {
    if (signedIn || route().split('?')[0] !== '#plans') return false;
    let h = ''; try { h = localStorage.getItem('iph_member_session') || ''; } catch (_) {}
    if (h === 'true') return false;
    location.replace('/pricing' + location.search);
    return true;
  }

  function style() {
    const s = document.createElement('style');
    s.id = 'iph-gate-css';
    s.textContent = CSS;
    (document.head || root).appendChild(s);
  }
  function build() {
    if (el || !document.body) return;
    el = document.createElement('div');
    el.id = 'iph-gate';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'g-title');
    el.hidden = true;
    sr = el.attachShadow({ mode: 'open' });
    sr.innerHTML = `<style>${SHADOW_CSS}</style>` + HTML;
    document.body.appendChild(el);
    sr.addEventListener('click', onClick);
    sr.querySelector('#g-in').addEventListener('submit', signIn);
    sr.querySelector('#g-up').addEventListener('submit', register);
    tab('in');
  }

  function tab(which) {
    sr.querySelectorAll('[data-g-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.gTab === which)));
    sr.querySelector('#g-in').hidden = which !== 'in';
    sr.querySelector('#g-up').hidden = which !== 'up';
    const c = COPY[which];
    sr.querySelector('#g-title').textContent = c.title;
    sr.querySelector('#g-sub').textContent = c.sub;
    sr.querySelector('[data-g-glabel]').textContent = c.g;
    sr.querySelector('[data-g-switch]').innerHTML = c.sw;
    sr.querySelector('[data-g-or-text]').textContent = which === 'in' ? 'or use your InhinyeroPH account' : 'or register with email';
  }
  function onClick(e) {
    const t = e.target.closest('[data-g-tab],[data-g-go],[data-g-show],[data-g-google]');
    if (!t) return;
    if (t.hasAttribute('data-g-show')) {
      const i = t.parentNode.querySelector('input'), show = i.type === 'password';
      i.type = show ? 'text' : 'password'; t.textContent = show ? 'Hide' : 'Show'; t.setAttribute('aria-pressed', String(show));
      return;
    }
    if (t.hasAttribute('data-g-google')) { location.href = '/google'; return; }
    e.preventDefault();
    tab(t.dataset.gTab || t.dataset.gGo);
    const first = sr.querySelector(t.dataset.gTab === 'up' || t.dataset.gGo === 'up' ? '#g-fn' : '#g-id');
    if (first) first.focus();
  }
  function error(form, msg, field) {
    const p = form.querySelector('.g-err');
    form.querySelectorAll('[aria-invalid]').forEach(i => i.removeAttribute('aria-invalid'));
    p.hidden = !msg; p.textContent = msg || '';
    if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
  }

  async function signIn(e) {
    e.preventDefault();
    const f = e.currentTarget, id = f.querySelector('#g-id'), pw = f.querySelector('#g-pw'), btn = f.querySelector('.g-primary');
    if (!id.value.trim()) return error(f, 'Enter your email or username.', id);
    if (!pw.value) return error(f, 'Enter your password.', pw);
    if (!A()) return error(f, 'The account service is not available. Please try again in a moment.');
    error(f, '');
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      await A().login(id.value.trim(), pw.value);
      pw.value = '';
    } catch (x) {
      error(f, x.message || 'Sign-in failed. Please try again.', pw);
    } finally { btn.disabled = false; btn.textContent = 'Sign in'; }
  }

  // Register, step 1 of 2: check the basics here, then open the full form with them filled in.
  function register(e) {
    e.preventDefault();
    const f = e.currentTarget, v = id => f.querySelector(id);
    const first = v('#g-fn'), last = v('#g-ln'), email = v('#g-em'), user = v('#g-un'), pw = v('#g-pw2');
    user.value = user.value.trim().toLowerCase();
    if (!first.value.trim()) return error(f, 'Enter your first name.', first);
    if (!last.value.trim()) return error(f, 'Enter your last name.', last);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) return error(f, 'Enter a valid email address.', email);
    if (!/^[a-z0-9_]{3,20}$/.test(user.value)) return error(f, 'Username must be 3–20 lowercase letters, numbers or underscores.', user);
    if (pw.value.length < 8) return error(f, 'Use a password of at least 8 characters.', pw);
    error(f, '');
    draft = { rFirst: first.value.trim(), rLast: last.value.trim(), rEmail: email.value.trim(), rUser: user.value, rPass: pw.value };
    pw.value = '';
    if (window.IPH_ROUTE) window.IPH_ROUTE.go('#members-register'); else location.hash = '#members-register';
    update();
    fillDraft();
  }
  let draft = null;
  // Fill the site's registration form (in the Members page frame) once it is on screen. The password stays in memory only.
  function fillDraft(tries = 0) {
    if (!draft) return;
    let form = null;
    document.querySelectorAll('iframe').forEach(fr => { try { const f = fr.contentDocument && fr.contentDocument.getElementById('regForm'); if (f && f.offsetParent !== null) form = f; } catch (_) {} });
    if (!form) { if (tries < 60) setTimeout(() => fillDraft(tries + 1), 200); else draft = null; return; }
    const w = form.ownerDocument.defaultView;
    Object.entries(draft).forEach(([id, value]) => {
      const i = form.querySelector('#' + id);
      if (!i || i.value) return;
      i.value = value;
      i.dispatchEvent(new w.Event('input', { bubbles: true }));
      i.dispatchEvent(new w.Event('change', { bubbles: true }));
    });
    draft = null;
    const next = [...form.querySelectorAll('input[required],select[required]')].find(i => !i.value);
    if (next) { try { next.focus({ preventScroll: false }); next.scrollIntoView({ block: 'center' }); } catch (_) {} }
  }

  // Parts of the page added while the gate is up (the Messages button, toasts) are covered too.
  const lateObserver = new MutationObserver(list => {
    if (!el || el.hidden) return;
    list.forEach(m => m.addedNodes.forEach(c => { if (c.nodeType === 1 && c !== el && c.tagName !== 'SCRIPT' && c.tagName !== 'STYLE' && !c.classList.contains('iph-dlg-back') && !c.inert) { c.inert = true; inertSet.push(c); } }));
  });
  function setInert(on) {
    if (on) lateObserver.observe(document.body, { childList: true }); else lateObserver.disconnect();
    if (on) {
      inertSet = [...document.body.children].filter(c => c !== el && c.tagName !== 'SCRIPT' && c.tagName !== 'STYLE' && !c.inert && !c.classList.contains('iph-dlg-back'));
      inertSet.forEach(c => { c.inert = true; });
    } else { inertSet.forEach(c => { c.inert = false; }); inertSet = []; }
  }
  function update() {
    if (toPricing() || !document.body) return;
    build();
    const show = open();
    const was = !el.hidden;
    el.hidden = !show;
    root.classList.toggle('iph-gated', show);
    if (known || !show) root.classList.remove('iph-gate-pending');
    if (show && !was) { setInert(true); el.scrollTop = 0; setTimeout(() => { const i = sr.querySelector('#g-in:not([hidden]) #g-id'); if (i && !i.value) i.focus({ preventScroll: true }); }, 50); }
    if (!show && was) setInert(false);
  }

  // ---------------------------------------------------------------- start
  if (toPricing()) return;
  style();
  if (!signedIn) root.classList.add('iph-gate-pending', 'iph-gated');
  if (document.body) update(); else document.addEventListener('DOMContentLoaded', update, { once: true });
  addEventListener('hashchange', update);
  addEventListener('popstate', update);
  // account.js loads after this script: wait for it, then follow sign-in and sign-out.
  (function hook(tries) {
    const acc = A();
    if (!acc) { if (tries < 200) setTimeout(() => hook(tries + 1), 25); else { known = true; update(); } return; }
    // Signing out (from any Sign out button) goes back to the landing page, the site's home.
    acc.onChange(u => {
      // Only a Sign out pressed just now goes home; a session that ended or a failed check leaves the page as it is.
      const out = signedIn && !u && Date.now() - (acc.lastLogout || 0) < 15000;
      signedIn = !!u; known = true;
      if (out) { if (window.IPH_ROUTE) window.IPH_ROUTE.go('#top'); else location.hash = '#top'; scrollTo(0, 0); }
      update();
    });
    Promise.resolve(acc.ready).then(() => {
      known = true;
      // Without the account service (a static preview) nobody could sign in: leave the site open.
      if (!acc.available) signedIn = true; else signedIn = !!acc.user;
      // Google sign-in only where it is set up.
      if (el && !acc.googleClientId) sr.querySelector('[data-g-google-wrap]').hidden = true;
      update();
    });
  })(0);

  window.IPH_GATE = { update, get shown() { return !!el && !el.hidden; } };
})();
