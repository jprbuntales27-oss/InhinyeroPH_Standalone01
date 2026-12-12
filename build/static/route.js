/* Clean addresses: the address bar shows inhinyeroph.com/jobs instead of inhinyeroph.com/#jobs.
 *
 * The site still routes with "#name" inside: build/split.py points the code's reads and writes of
 * location.hash at IPH_ROUTE.hash, and this file maps that to the path. It loads first in <head>.
 *   IPH_ROUTE.hash            '#jobs' while the address is /jobs ('' on the home page)
 *   IPH_ROUTE.hash = '#jobs'  goes there (a new history entry), like assigning location.hash did
 * history.pushState/replaceState with a '#name' URL are turned into the matching path, links to "#name"
 * are handled here, and Back/Forward raise 'hashchange' as before. Old links (/#jobs) still work: they are
 * rewritten to /jobs on load. Cloudflare serves index.html for these paths (wrangler.jsonc, assets).
 */
(function () {
  'use strict';
  if (window.IPH_ROUTE) return;
  // Names that are real files or folders on the server stay as "/#name".
  const RESERVED = /^(api|assets|pages|vendor|badges|admin|google|privacy|pricing|terms|index|account|connect|editor|emoji|feed|header|messenger|photo|route|institutions|tools-manifest|app|offline|sw|manifest)(\.|$)/i;
  const PLAIN = /^[\w.~-]+$/;
  const push = history.pushState.bind(history), replace = history.replaceState.bind(history);

  function norm(v) { v = String(v == null ? '' : v); if (v && v[0] !== '#') v = '#' + v; return v === '#' ? '' : v; }
  function pathFor(hash) {
    const h = norm(hash).slice(1);
    if (!h || h === 'top') return '/';
    return PLAIN.test(h) && !RESERVED.test(h) ? '/' + h : '/#' + h;
  }
  function current() {
    if (location.hash && location.hash !== '#') return location.hash;
    let p = location.pathname.slice(1);
    try { p = decodeURIComponent(p); } catch (_) {}
    return p && PLAIN.test(p) && !/\.html?$/i.test(p) ? '#' + p : '';
  }
  // A URL the site's code passes to pushState/replaceState: '#name', '/path#name', or the page itself (no hash = home).
  function fix(u) {
    if (typeof u !== 'string' || !u) return u;
    const i = u.indexOf('#'), base = i < 0 ? u : u.slice(0, i), hash = i < 0 ? '' : u.slice(i);
    const here = base === '' || base === '/' || base === location.pathname || base === location.pathname + location.search;
    return here ? pathFor(hash) + location.search : u;
  }

  let last = null;
  const fire = (oldURL) => {
    last = current();
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: location.href })), 0);
  };
  function scrollTo(hash) {
    const id = norm(hash).slice(1);
    const el = id && document.getElementById(id);
    if (el && el.getClientRects().length) el.scrollIntoView();
  }
  function go(v, opts) {
    const hash = norm(v), url = pathFor(hash) + location.search;
    if (current() === hash && location.pathname + location.search + location.hash === url) return; // same place: no event, as before
    const oldURL = location.href;
    (opts && opts.replace ? replace : push)(null, '', url);
    scrollTo(hash);
    fire(oldURL);
  }

  history.pushState = function (state, title, url) { push(state, title, url === undefined ? url : fix(url)); last = current(); };
  history.replaceState = function (state, title, url) { replace(state, title, url === undefined ? url : fix(url)); last = current(); };

  // Back / Forward between paths: the browser raises popstate only, so 'hashchange' follows as it used to.
  window.addEventListener('popstate', () => {
    const now = current();
    if (now === last) return;
    const oldURL = location.href;
    last = now;
    setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: location.href })), 0);
  });
  // A real "#name" in the address (an old link, or a link the code below did not catch) becomes the path.
  window.addEventListener('hashchange', () => {
    const h = location.hash;
    if (h && h !== '#' && pathFor(h)[1] !== '#') { replace(history.state, '', pathFor(h) + location.search); last = current(); }
  });
  // Links to "#name" in the main page.
  window.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const href = a.getAttribute('href');
    if (!href || href === '#') return;
    e.preventDefault();
    go(href);
  });

  window.IPH_ROUTE = {
    get hash() { return current(); },
    set hash(v) { go(v); },
    go, pathFor,
    // Share links for posts and pages: https://inhinyeroph.com/post-abc
    url: hash => location.origin + pathFor(hash),
  };

  // On load: /#jobs -> /jobs.
  if (location.hash && location.hash !== '#') {
    const p = pathFor(location.hash);
    if (p[1] !== '#') replace(history.state, '', p + location.search);
  }
  last = current();

  // Until the site has decided what to show for this address, the old landing sections stay invisible, so a link
  // to /forums, /post-… or the home feed does not flash the landing page first. feed.js ends this once it has chosen
  // between the feed and the landing page (body.iph-home); the page load, or 5 seconds, ends it in any case.
  const root = document.documentElement;
  root.classList.add('iph-boot');
  const css = document.createElement('style');
  css.textContent = 'html.iph-boot main#top>:not(#iphFeed),html.iph-boot #sectionDock{visibility:hidden!important}';
  (document.head || root).appendChild(css);
  const done = () => root.classList.remove('iph-boot');
  window.IPH_ROUTE.ready = done;
  window.addEventListener('load', () => setTimeout(done, 0), { once: true });
  setTimeout(done, 5000);
})();
