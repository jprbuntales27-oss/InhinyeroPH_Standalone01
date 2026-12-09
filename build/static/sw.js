/* InhinyeroPH service worker: web push alerts (phone and computer) when no InhinyeroPH tab is open.
   Registered by build/static/connect.js (IPH_ALERTS) when a member turns alerts on with the bell in Connect.
   The server sends a JSON payload (pushPayload in dist/src/worker.js): { id, type, target, title, body, icon, actor }.
   Clicking the alert focuses an open InhinyeroPH tab and asks it to open the item, or opens a new tab at
   /?iph_open=<item> which connect.js reads on load. Served from the site root so its scope is the whole site;
   build/split.py leaves it out of the location.hash rewrite. */
'use strict';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    // A tab that is open and in front already shows its own alert card and chime: tell it, show nothing here.
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const front = wins.find(w => w.focused && w.visibilityState === 'visible');
    if (front) { front.postMessage({ iphPush: d }); return; }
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
