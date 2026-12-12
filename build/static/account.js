/* InhinyeroPH account client.
   Talks to the /api account service and mirrors the signed-in profile into the shared storage keys
   (iph_member_profile, iph_member_session) that the Members, Forum and Contribution pages already read. */
(function () {
  'use strict';
  const KEY_PROFILE = 'iph_member_profile', KEY_SESSION = 'iph_member_session';
  const listeners = new Set();
  let user = null, profile = null, membersPromise = null;

  function storage() {
    return window.IPH_STORAGE || {
      set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
      remove(k) { try { localStorage.removeItem(k); } catch (_) {} },
    };
  }

  function apply(data) {
    user = (data && data.user) || null;
    profile = user ? data.profile : null;
    const s = storage();
    if (user) { s.set(KEY_PROFILE, JSON.stringify(profile)); s.set(KEY_SESSION, 'true'); }
    else { s.remove(KEY_PROFILE); s.set(KEY_SESSION, 'false'); }
    listeners.forEach(fn => { try { fn(user, profile); } catch (e) { console.error(e); } });
    return data;
  }

  async function api(method, path, body) {
    const res = await fetch(path, {
      method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const err = new Error(data.error || (res.status === 404 ? 'The account service is not available here.' : 'Request failed (' + res.status + ').'));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  const changed = data => { membersPromise = null; return apply(data); };

  const A = {
    get user() { return user; },
    get profile() { return profile; },
    googleClientId: '',
    available: false,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // The Plans page (pricing.html) tells the site when the member's plan changed, so the Me menu shows it.
    setPlan(plan) { if (user && plan) { user.plan = plan; listeners.forEach(fn => { try { fn(user, profile); } catch (e) { console.error(e); } }); } },
    register: data => api('POST', '/api/register', data).then(changed),
    login: (id, password) => api('POST', '/api/login', { id, password }).then(changed),
    google: credential => api('POST', '/api/auth/google', { credential }).then(changed),
    // lastLogout: when Sign out was pressed, so the sign-in screen (gate.js) can tell it from an expired session.
    logout: () => { A.lastLogout = Date.now(); return api('POST', '/api/logout').then(changed); },
    saveProfile: (p, username) => api('PUT', '/api/me/profile', username ? { profile: p, username } : { profile: p }).then(changed),
    changePassword: (current, next) => api('POST', '/api/me/password', { current, next }).then(apply),
    deleteAccount: data => api('DELETE', '/api/me', data).then(changed),
    members(force) {
      if (force || !membersPromise) membersPromise = api('GET', '/api/members').then(d => d.members || []).catch(e => { membersPromise = null; throw e; });
      return membersPromise;
    },
    refresh: () => api('GET', '/api/me').then(apply),
  };

  A.ready = Promise.all([
    api('GET', '/api/me').then(apply),
    api('GET', '/api/config').then(c => { A.googleClientId = c.googleClientId || ''; }),
  ]).then(() => { A.available = true; }, e => {
    // Static preview without the API (e.g. opening the HTML file directly): keep the local demo data.
    console.warn('InhinyeroPH account service unavailable:', e.message);
  });

  window.IPH_ACCOUNT = A;

  // ---------------------------------------------------------------- no "Register" for members
  // While someone is signed in, every sign-up link and button (header, footer, banners, Members and Forum pages) is
  // hidden, in this document and in every page frame, including ones rendered later. Signing out brings them back.
  // Inline !important, because the site's layered !important button styles beat any stylesheet rule.
  const REG_SEL = 'a[href="#members-register"],[data-top="members#register"],[data-top="#members-register"],' +
                  'button[data-act="register"]:not([type="submit"])';
  const watched = new WeakSet();
  function sweep(doc) {
    let list;
    try { list = doc.querySelectorAll(REG_SEL); } catch (_) { return; }
    list.forEach(el => {
      if (user) {
        if (el.hasAttribute('data-iph-reg')) return;
        // Some members' own links share the address (Profile settings opens #members-register): only sign-up wording goes.
        if (!/regist|join|sign\s*up|create (an )?account/i.test(el.textContent)) return;
        el.setAttribute('data-iph-reg', el.style.getPropertyValue('display') + '|' + el.style.getPropertyPriority('display'));
        el.style.setProperty('display', 'none', 'important');
      } else if (el.hasAttribute('data-iph-reg')) {
        const [v, p] = el.getAttribute('data-iph-reg').split('|');
        el.removeAttribute('data-iph-reg');
        if (v) el.style.setProperty('display', v, p); else el.style.removeProperty('display');
      }
    });
    doc.querySelectorAll('iframe').forEach(watchFrame);
  }
  function watchFrame(f) {
    if (!watched.has(f)) { watched.add(f); f.addEventListener('load', () => watchDoc(f.contentDocument)); }
    let d = null;
    try { d = f.contentDocument; } catch (_) {}
    if (d) watchDoc(d);
  }
  function watchDoc(doc) {
    if (!doc || !doc.documentElement) return;
    sweep(doc);
    if (watched.has(doc)) return;
    watched.add(doc);
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; sweep(doc); });
    }).observe(doc.documentElement, { childList: true, subtree: true });
  }
  const start = () => watchDoc(document);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  listeners.add(() => sweep(document));
})();
