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
    register: data => api('POST', '/api/register', data).then(changed),
    login: (id, password) => api('POST', '/api/login', { id, password }).then(changed),
    google: credential => api('POST', '/api/auth/google', { credential }).then(changed),
    logout: () => api('POST', '/api/logout').then(changed),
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
})();
