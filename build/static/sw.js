/* InhinyeroPH service worker: the installed app's offline page and file cache, and web push alerts (phone and
   computer) when no InhinyeroPH tab is open.
   Registered on every page load by build/static/app.js, and again by build/static/connect.js (IPH_ALERTS) when a
   member turns alerts on with the bell in Connect (the same registration).
   The server sends a JSON payload (pushPayload in dist/src/worker.js): { id, type, target, title, body, icon, actor }.
   Clicking the alert focuses an open InhinyeroPH tab and asks it to open the item, or opens a new tab at
   /?iph_open=<item> which connect.js reads on load. Served from the site root so its scope is the whole site;
   build/split.py leaves it out of the location.hash rewrite. */
'use strict';

// Change SHELL when offline.html or the files it uses change: the new worker then stores them again.
const SHELL = 'iph-shell-v2', FILES = 'iph-files-v1';
const SHELL_URLS = ['/offline.html', '/icon-192.png'];
const FILES_MAX = 400; // cached asset and page files kept; the oldest go first

// Cloudflare answers /offline.html with a redirect to /offline, and a browser refuses to show a redirected response
// as a page: store a plain copy of each file instead.
async function storeShell() {
  const cache = await caches.open(SHELL);
  await Promise.all(SHELL_URLS.map(async u => {
    const res = await fetch(u, { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status + ' ' + u);
    await cache.put(u, new Response(await res.blob(), { status: 200, headers: res.headers }));
  }));
}
self.addEventListener('install', e => {
  e.waitUntil(storeShell().catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  const keep = new Set([SHELL, FILES]);
  for (const k of await caches.keys()) if (k.startsWith('iph-') && !keep.has(k)) await caches.delete(k);
  // Navigation preload: the page request starts while the worker is still waking up, so pages open no slower.
  if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {});
  await self.clients.claim();
})()));

// Content-addressed files (their name changes with their content, see build/split.py and _headers): once stored,
// they never need the network again, which makes the app open fast on slow mobile data.
const IMMUTABLE = /^\/(assets|pages|vendor)\//;

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Pages: always from the network (the site is live data); with no connection, the offline page.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const pre = await e.preloadResponse;
        return pre || await fetch(req);
      } catch (_) {
        return (await caches.match('/offline.html')) || Response.error();
      }
    })());
    return;
  }

  if (IMMUTABLE.test(url.pathname) && !req.headers.has('range')) {
    e.respondWith((async () => {
      const cache = await caches.open(FILES);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.status === 200 && res.type === 'basic') e.waitUntil(cache.put(req, res.clone()).then(() => trim(cache)).catch(() => {}));
      return res;
    })());
  }
  // The offline page's own files: from the network, or the stored copy with no connection.
  else if (SHELL_URLS.includes(url.pathname)) {
    e.respondWith(fetch(req).catch(async () => (await caches.match(url.pathname)) || Response.error()));
  }
  // Everything else (the API, sw.js, manifest, header and feed scripts with ?v=…) goes to the network as before.
});

let trimming = null;
function trim(cache) {
  return trimming ??= cache.keys().then(async keys => {
    for (let i = 0; i < keys.length - FILES_MAX; i++) await cache.delete(keys[i]);
  }).finally(() => { trimming = null; });
}

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    // A tab that is open and in front already shows its own alert card and chime: tell it, show nothing here.
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const front = wins.find(w => w.focused && w.visibilityState === 'visible');
    if (front) { front.postMessage({ iphPush: d }); return; }
    // A dot on the app icon (installed app): the page sets the real count when it opens (connect.js setTitle).
    if (self.navigator.setAppBadge) self.navigator.setAppBadge().catch(() => {});
    await self.registration.showNotification(d.title || 'InhinyeroPH', {
      body: d.body || 'You have a new notification.',
      icon: d.icon || '/icon-192.png',
      badge: '/icon-192.png',
      // One alert per notification; a new message in the same conversation replaces it and sounds again.
      tag: d.id ? 'iph-' + d.id : 'iph',
      renotify: !!d.id,
      data: { id: d.id || '', type: d.type || '', target: d.target || '', actor: d.actor || null },
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const item = e.notification.data || {};
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find(w => new URL(w.url).origin === self.location.origin);
    if (win) {
      try { await win.focus(); } catch (_) {}
      win.postMessage({ iphOpen: item });
      return;
    }
    const url = item.type ? '/?iph_open=' + encodeURIComponent(JSON.stringify(item)) : '/';
    await self.clients.openWindow(url);
  })());
});

// The browser replaced the subscription (keys rotated, say): save the new one for the same member.
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil((async () => {
    const old = e.oldSubscription;
    let sub = e.newSubscription;
    if (!sub && old && old.options) sub = await self.registration.pushManager.subscribe(old.options);
    if (!sub) return;
    await fetch('/api/push/subscribe', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub.toJSON()) });
    if (old && old.endpoint !== sub.endpoint) {
      await fetch('/api/push/unsubscribe', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: old.endpoint }) });
    }
  })().catch(() => {}));
});
