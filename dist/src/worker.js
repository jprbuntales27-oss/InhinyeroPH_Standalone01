// InhinyeroPH account API (Cloudflare Worker + D1).
// Everything outside /api/ is served from ./public as static files.

// Tool ID -> the lowest plan that opens it, made from design/engineering-tools.xlsx by build/tool_plans.py.
import TOOL_PLANS from './tool-plans.json';

const SESSION_COOKIE = '__Host-iph_sess';
const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 100000; // the Workers runtime maximum for PBKDF2
const MAX_BODY = 120000;
const DAY = 86400000;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/tp/')) return serveToolPage(request, env, url);
    if (url.pathname === '/.well-known/assetlinks.json') return assetLinks(env);
    if (!url.pathname.startsWith('/api/')) return servePage(request, env, url);
    // env.waitUntil lets deep code (web push after a notification) finish its work after the response is sent.
    env = Object.create(env, { waitUntil: { value: p => ctx.waitUntil(p) } });
    try {
      return await route(request, env, ctx, url);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Something went wrong on the server. Please try again.' }, 500);
    }
  },
  // Cron (wrangler.jsonc "triggers"): notification emails for what is still unread (see "email" below).
  async scheduled(event, env, ctx) {
    ctx.waitUntil(emailSweep(env).catch(e => console.error('email sweep', e)));
  },
};

// An Engineering Tools page (/tp/<Tool ID>-<hash>.html, written by build/split.py): only for a member whose plan opens
// the tool (canUseTool, plans from src/tool-plans.json), and only once an admin has made the tool live (admins may open
// every tool, to try it). Not stored by shared caches, and checked again by the browser on every download, so a plan
// that ends closes the tool.
const TOOL_PAGE = /^\/tp\/([A-Z]+-\d{3})-[0-9a-f]{16}\.html$/;
async function serveToolPage(request, env, url) {
  const m = TOOL_PAGE.exec(url.pathname);
  if (!m || !['GET', 'HEAD'].includes(request.method)) return new Response('Not found', { status: 404 });
  const id = m[1];
  let user = null, live = false;
  try {
    user = await currentUser(request, env);
    live = !!(await env.DB.prepare('SELECT 1 FROM tool_status WHERE tool_id = ? AND live = 1').bind(id).first());
  } catch (e) {
    console.error('tool page', e);
    return new Response('Please try again.', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  const admin = !!user && user.role === 'admin';
  if (!toolNeed(id)) return new Response('Not found', { status: 404 });
  if ((!live && !admin) || !canUseTool(user, id)) {
    return new Response('Your plan does not include this tool.', { status: 403, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  // Asked for without ".html": the assets answer "x.html" with a redirect to "x" (their default HTML handling).
  const res = await env.ASSETS.fetch(new Request(new URL(url.pathname.slice(0, -5), url), request));
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'private, no-cache');
  return new Response(res.body, { status: res.status, headers });
}

// Android App Links: lists the Android app's signing certificates, so inhinyeroph.com links open in the app without
// asking (intent filter with autoVerify in mobile/android/app/src/main/AndroidManifest.xml). ANDROID_CERT_SHA256 in
// wrangler.jsonc: the SHA-256 fingerprints (AB:CD:…) from Play Console > Test and release > App integrity, comma-separated
// (the app signing key, plus the upload key so test builds verify too). Without it the file lists no app.
function assetLinks(env) {
  const prints = String(env.ANDROID_CERT_SHA256 || '').split(',').map(s => s.trim().toUpperCase()).filter(s => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body = prints.length ? [{ relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: 'com.inhinyeroph.app', sha256_cert_fingerprints: prints } }] : [];
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
}

// Files come straight from the assets; the Worker only sees addresses that are not a file. A page address such
// as /jobs or /post-abc (clean addresses, build/static/route.js) gets the site's index.html; anything else that is
// missing (an old /assets/... file during a deploy, say) stays a 404, which the page loader relies on.
const PAGE_PATH = /^\/[\w.~-]+$/;
async function servePage(request, env, url) {
  if (url.pathname === '/email-settings' && request.method === 'GET') return emailSettingsPage();
  if (url.pathname === '/sitemap.xml' && request.method === 'GET') return sitemap(env, url);
  if (url.pathname === '/robots.txt' && request.method === 'GET') return robots(url);
  const res = await env.ASSETS.fetch(request);
  if (res.status !== 404 || !['GET', 'HEAD'].includes(request.method) || !PAGE_PATH.test(url.pathname)
    || /\.[a-z0-9]{1,5}$/i.test(url.pathname)) return res;
  // inhinyeroph.com/<username>: the member's public profile page (site page names win, see PROFILE_RESERVED).
  const pm = PROFILE_PATH.exec(url.pathname);
  if (pm && !PROFILE_RESERVED.has(pm[1].toLowerCase())) {
    try { const r = await publicProfile(request, env, url, pm[1]); if (r) return r; }
    catch (e) { console.error('public profile', e); }
  }
  // A plain request: the browser's cache headers (If-None-Match) belong to /jobs, and a 304 here would serve an empty page.
  const page = await env.ASSETS.fetch(new Request(new URL('/', url), { method: request.method }));
  const headers = new Headers(page.headers);
  headers.delete('ETag');
  headers.set('Cache-Control', 'no-cache');
  return new Response(page.body, { status: 200, headers });
}


// ---------------------------------------------------------------- public profile pages
// inhinyeroph.com/<username> is a member's own page to share and to be found by search engines. It shows only what the
// public member list (/api/members) already shows: name, photo, job title, discipline, location, About, expertise,
// licences and school. Experience, projects and recommendations stay for signed-in members (the full profile in the
// site). Signed-in visitors can connect from the page itself. Hidden members and unfinished profiles have no page.
const PROFILE_PATH = /^\/([A-Za-z0-9_]{3,20})$/;
// Site page names (build/static/route.js turns /jobs into the #jobs page) and common words: never a profile address,
// and not available as usernames.
const PROFILE_RESERVED = new Set(('about aboutus academy account accounts admin administrator api app archives assets badge badges billing blog '
  + 'calculators calcs careers chat community connect connections contact contribution contributors cta cv downloads editor '
  + 'email emoji engineeringkit exams explore feed forum forums google header help home inbox index inhinyeroph institutions '
  + 'jobs learning login logout mail media me members messages messenger method moderation news notifications null pages payment payments photo '
  + 'plan plans post posts prc pricing privacy profile register subscribe subscription route search settings sheet signin signup sitemap static support terms tools top '
  + 'toast undefined user users vendor www').split(' '));
const PROFILE_SELECT = "SELECT id, username, role, profile, created_at, google_sub, last_seen_at, hidden_at FROM users WHERE username = ? AND status = 'active'";
const profileShown = (row, p) => row && !row.hidden_at && hasName(p) && !!p.discipline;
const countryName = c => { try { return /^[A-Z]{2}$/.test(c || '') ? new Intl.DisplayNames(['en'], { type: 'region' }).of(c) : (c || ''); } catch { return c || ''; } };
const certName = c => typeof c === 'string' ? c : (c && (c.name || c.title)) || '';

async function publicProfile(req, env, url, name) {
  const username = name.toLowerCase();
  const row = await env.DB.prepare(PROFILE_SELECT).bind(username).first();
  if (!row) return null;                                   // no such member: the site, as for any unknown address
  if (name !== username) return Response.redirect(`${url.origin}/${username}${url.search}`, 301);
  const viewer = await currentUser(req, env);
  // Signed-in members see the profile inside the site (Community, with the site header, connect and message buttons):
  // connect.js opens ?profile= once the app has loaded. The page below is for visitors and search engines.
  if (viewer) return new Response(null, { status: 302, headers: { Location: `/?profile=${encodeURIComponent(username)}`, 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  const p = parseProfile(row.profile), own = false;
  if (!profileShown(row, p) && !own) return profileMissing(env);
  let state = viewer ? 'none' : 'guest';
  if (own) state = 'own';
  else if (viewer) {
    const [a, b] = dmPair(viewer.id, row.id);
    const c = await env.DB.prepare('SELECT status, requester_id FROM connections WHERE user_a = ? AND user_b = ?').bind(a, b).first();
    if (c) state = c.status === 'accepted' ? 'connected' : c.requester_id === viewer.id ? 'sent' : 'received';
  }
  const conns = (await env.DB.prepare("SELECT COUNT(*) AS n FROM connections WHERE (user_a = ?1 OR user_b = ?1) AND status = 'accepted'").bind(row.id).first('n')) || 0;
  const html = profileHtml(env, publicMember(row), p, { state, own, shown: profileShown(row, p), conns, viewerHasName: !!viewer && hasName(parseProfile(viewer.profile)) });
  return new Response(req.method === 'HEAD' ? null : html, { headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  } });
}

function profileMissing(env) {
  const site = siteUrl(env);
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Profile not available — InhinyeroPH</title><style>${PROFILE_CSS}</style></head><body>
${profileHeader(false)}<main class="pp-main"><section class="pp-card pp-empty"><h1>This profile isn't available</h1>
<p>The member may have changed their username, or their profile isn't public yet.</p>
<p><a class="pp-btn pp-primary" href="/members">Find engineers on InhinyeroPH</a></p></section></main>${profileFoot(site)}</body></html>`,
    { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
}

const profileHeader = (signedIn, back = '') => `<header class="pp-top"><a class="pp-brand" href="/" aria-label="InhinyeroPH home"><img src="/login-logo.png" alt="InhinyeroPH" width="1159" height="392"></a>
<nav class="pp-nav">${signedIn ? '<a class="pp-link" href="/">← Back to InhinyeroPH</a>' : `<a class="pp-link" href="/members-login${back}">Sign in</a><a class="pp-btn pp-primary pp-sm" href="/members-register">Join now</a>`}</nav></header>`;
const profileFoot = site => `<footer class="pp-foot">InhinyeroPH · The community for Filipino engineers in the Philippines and worldwide · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></footer>`;

function profileHtml(env, m, p, o) {
  const site = siteUrl(env), link = `${site}/${m.username}`;
  const ini = String(fullName(p) || m.username).split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const photo = /^\/api\/avatars\//.test(m.photo || '') ? m.photo : '';
  const headline = m.title || m.jobRole || p.userType || '';
  const field = [m.discipline, m.industry].filter(Boolean).join(' · ');
  const place = [m.city, m.region, countryName(m.country)].filter(Boolean).join(', ');
  const certs = (m.certs || []).map(certName).filter(Boolean).slice(0, 20);
  const skills = (Array.isArray(m.expertise) ? m.expertise : []).filter(s => typeof s === 'string' && s).slice(0, 30);
  const since = new Date(m.joined).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'Asia/Manila' });
  const desc = clip([headline, field, place].filter(Boolean).join(' · ') + (m.bio ? '. ' + m.bio : ''), 300) || `${m.name} on InhinyeroPH, the community for Filipino engineers.`;
  const title = `${m.name}${headline ? ' – ' + headline : ''} | InhinyeroPH`;
  const img = photo ? site + photo : `${site}/email-logo.png`;
  const first = escHtml((validName(p.first) && p.first.trim()) || m.name);
  const u = escHtml(m.username);
  const btn = {
    guest: `<a class="pp-btn pp-primary" href="/members-login?profile=${u}">${PP_ICON.plus}Connect</a><a class="pp-btn" href="/members-login?chat=${u}">${PP_ICON.chat}Message</a>`,
    none: o.viewerHasName ? `<button class="pp-btn pp-primary" type="button" data-pp-connect="${u}">${PP_ICON.plus}Connect</button>` : `<a class="pp-btn pp-primary" href="/members-profile">${PP_ICON.plus}Add your name to connect</a>`,
    sent: `<button class="pp-btn" type="button" disabled>${PP_ICON.clock}Request sent</button>`,
    received: `<button class="pp-btn pp-primary" type="button" data-pp-accept="${u}">${PP_ICON.check}Accept request</button>`,
    connected: `<a class="pp-btn pp-primary" href="/?chat=${u}">${PP_ICON.chat}Message</a><span class="pp-tag">${PP_ICON.check}Connected</span>`,
    own: `<a class="pp-btn pp-primary" href="/members-profile">${PP_ICON.edit}Edit profile</a>`,
  }[o.state];
  const ld = { '@context': 'https://schema.org', '@type': 'ProfilePage', url: link, mainEntity: { '@type': 'Person', name: fullName(p) || m.name,
    ...(headline ? { jobTitle: headline } : {}), ...(m.discipline ? { knowsAbout: [m.discipline, ...skills].slice(0, 10) } : {}),
    ...(photo ? { image: img } : {}), ...(m.school ? { alumniOf: { '@type': 'EducationalOrganization', name: m.school } } : {}),
    ...(place ? { homeLocation: { '@type': 'Place', name: place } } : {}), url: link } };
  const card = (h, inner) => `<section class="pp-card"><h2>${h}</h2>${inner}</section>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)}</title>
<meta name="description" content="${escHtml(desc)}">
<link rel="canonical" href="${escHtml(link)}">
${o.shown ? '<meta name="robots" content="index,follow">' : '<meta name="robots" content="noindex">'}
<meta property="og:type" content="profile"><meta property="og:site_name" content="InhinyeroPH">
<meta property="og:title" content="${escHtml(m.name + (headline ? ' – ' + headline : ''))}"><meta property="og:description" content="${escHtml(desc)}">
<meta property="og:url" content="${escHtml(link)}"><meta property="og:image" content="${escHtml(img)}">
<meta property="profile:username" content="${u}"><meta name="twitter:card" content="summary">
<link rel="icon" href="/favicon.ico">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>${PROFILE_CSS}</style></head><body>
${profileHeader(o.state !== 'guest', '?profile=' + u)}
<main class="pp-main">
${o.own && !o.shown ? `<p class="pp-note">Only you can see this page for now. Add your first and last name and your discipline to make it public.</p>` : ''}
<section class="pp-card pp-hero"><div class="pp-cover"></div>
  <div class="pp-id"><div class="pp-av">${photo ? `<img src="${escHtml(photo)}" alt="${escHtml(m.name)}">` : escHtml(ini)}</div>
  <div class="pp-who"><h1>${escHtml(m.name)}${m.engr ? `<span class="pp-lic" title="Licensed engineer">${PP_ICON.badge}Licensed</span>` : ''}</h1>
  ${headline ? `<p class="pp-head">${escHtml(headline)}${m.company ? ' · ' + escHtml(m.company) : ''}</p>` : ''}
  ${field ? `<p class="pp-sub">${escHtml(field)}</p>` : ''}
  <p class="pp-meta">${place ? `<span>${PP_ICON.pin}${escHtml(place)}</span>` : ''}<span>${PP_ICON.users}${o.conns} connection${o.conns === 1 ? '' : 's'}</span><span>Member since ${escHtml(since)}</span></p>
  <p class="pp-url">${escHtml(link.replace(/^https?:\/\//, ''))}</p></div></div>
  <div class="pp-acts">${btn}<button class="pp-btn" type="button" data-pp-share>${PP_ICON.share}Share profile</button></div>
  <p class="pp-msg" role="status" hidden></p>
</section>
<div class="pp-grid"><div class="pp-col">
${m.bio ? card('About', `<p class="pp-bio">${escHtml(m.bio)}</p>`) : ''}
${skills.length ? card('Expertise', `<ul class="pp-chips">${skills.map(s => `<li>${escHtml(s)}</li>`).join('')}</ul>`) : ''}
${certs.length ? card('Licenses and certifications', `<ul class="pp-list">${certs.map(c => `<li>${escHtml(c)}</li>`).join('')}</ul>`) : ''}
${m.school ? card('Education', `<p class="pp-edu"><b>${escHtml(m.school)}</b>${m.gradYear ? `<span>Class of ${escHtml(m.gradYear)}</span>` : ''}</p>`) : ''}
${o.state === 'guest' ? `<section class="pp-card pp-more"><h2>See ${first}'s full profile</h2><p>Experience, projects, training and recommendations are shown to InhinyeroPH members.</p><p><a class="pp-btn pp-primary" href="/members-login?profile=${u}">Sign in to view</a> <a class="pp-btn" href="/members-register">Join InhinyeroPH — it's free</a></p></section>`
    : `<section class="pp-card pp-more"><h2>Full profile</h2><p>Experience, projects, training and recommendations.</p><p><a class="pp-btn" href="/?profile=${u}">View ${o.own ? 'your' : first + "'s"} full profile</a></p></section>`}
</div><aside class="pp-side"><section class="pp-card"><h2>About InhinyeroPH</h2><p>The community for Filipino engineers in the Philippines and worldwide: forums, tools, jobs and a network of engineers across every discipline.</p>${o.state === 'guest' ? '<p><a class="pp-btn pp-primary pp-wide" href="/members-register">Join now</a></p>' : ''}</section></aside></div>
</main>${profileFoot(site)}
<script>${PROFILE_JS}</script></body></html>`;
}

const PP_SVG = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const PP_ICON = {
  plus: PP_SVG('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>'),
  chat: PP_SVG('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12Z"/>'),
  check: PP_SVG('<path d="m5 12 5 5 9-10"/>'), clock: PP_SVG('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  edit: PP_SVG('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  share: PP_SVG('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>'),
  pin: PP_SVG('<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>'),
  users: PP_SVG('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>'),
  badge: PP_SVG('<path d="M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5Z"/><path d="m9 12 2 2 4-4"/>'),
};

const PROFILE_CSS = `:root{--ink:#2d2a3e;--muted:#7d7892;--line:#e6e8ef;--blue:#5d6bc9;--blue2:#5563c0;--bg:#f3f0fb;--shadow:0 1px 2px rgba(15,23,42,.04),0 6px 18px rgba(15,23,42,.05)}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg)}body{font:15px/1.6 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink)}a{color:var(--blue2)}
.pp-top{display:flex;align-items:center;gap:16px;padding:10px 24px;background:#fff;border-bottom:1px solid var(--line)}.pp-brand img{height:44px;width:auto;display:block}
.pp-nav{margin-left:auto;display:flex;align-items:center;gap:14px}.pp-link{font-size:14px;font-weight:600;text-decoration:none}
.pp-main{max-width:1080px;margin:0 auto;padding:18px 24px 40px}
.pp-card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 24px;box-shadow:var(--shadow);margin:0 0 16px}
.pp-card h2{margin:0 0 10px;font-size:17px;font-weight:680;letter-spacing:-.01em}.pp-card p{margin:0 0 10px}.pp-card p:last-child{margin-bottom:0}
.pp-hero{padding:0;overflow:hidden}.pp-cover{height:150px;background:linear-gradient(120deg,#1e3a8a,#2563eb 60%,#5d6bc9);background-size:cover}
.pp-id{display:flex;gap:22px;align-items:flex-end;padding:0 28px;margin-top:-62px}
.pp-av{flex:none;width:136px;height:136px;border-radius:50%;border:4px solid #fff;background:#c9584f;color:#fff;display:grid;place-items:center;font-size:44px;font-weight:700;overflow:hidden;box-shadow:var(--shadow)}
.pp-av img{width:100%;height:100%;object-fit:cover}
.pp-who{padding-top:70px;min-width:0}.pp-who h1{margin:0;font-size:28px;font-weight:700;letter-spacing:-.025em;line-height:1.2;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.pp-lic{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:600;color:#1d7d3a;background:#e8f5ec;border-radius:999px;padding:3px 9px;letter-spacing:0}
.pp-head{margin:4px 0 0!important;font-size:16px}.pp-sub{margin:2px 0 0!important;color:#4a4660}
.pp-meta{display:flex;flex-wrap:wrap;gap:6px 16px;margin:8px 0 0!important;font-size:13.5px;color:var(--muted)}.pp-meta span{display:inline-flex;align-items:center;gap:5px}
.pp-url{margin:4px 0 0!important;font-size:13px;color:var(--blue2);font-weight:600}
.pp-acts{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:18px 28px 22px}
.pp-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:40px;padding:0 18px;border-radius:999px;border:1px solid #d6d3e4;background:#fff;color:var(--ink);font-family:inherit;font-weight:600;font-size:14px;line-height:1;text-decoration:none;cursor:pointer}
.pp-btn:hover{background:#f6f4fc}.pp-btn:disabled{opacity:.65;cursor:default}
.pp-primary{background:var(--blue);border-color:var(--blue);color:#fff}.pp-primary:hover{background:var(--blue2)}
.pp-sm{height:34px;padding:0 14px}.pp-wide{width:100%}
.pp-tag{display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:600;color:#1d7d3a}
.pp-msg{margin:-8px 28px 18px!important;font-size:13.5px;color:#1d7d3a}.pp-copy{width:min(360px,100%);margin-left:6px;padding:6px 10px;border:1px solid #d6d3e4;border-radius:8px;font:inherit;color:var(--ink)}.pp-msg.err{color:#b42318}
.pp-grid{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:start}
.pp-bio{white-space:pre-line}
.pp-chips{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px}.pp-chips li{background:#f1effa;color:#4f4a7a;border-radius:999px;padding:5px 12px;font-size:13.5px;font-weight:550}
.pp-list{margin:0;padding-left:18px}.pp-list li{margin:4px 0}.pp-list li::marker{color:var(--blue)}
.pp-edu b{display:block}.pp-edu span{color:var(--muted);font-size:14px}
.pp-more{background:linear-gradient(180deg,#fff,#f8f7fd)}.pp-more p:last-child{display:flex;flex-wrap:wrap;gap:10px}
.pp-side .pp-card p{font-size:14px;color:#4a4660}
.pp-note{background:#fff7e6;border:1px solid #f5d9a8;color:#7a4a00;border-radius:12px;padding:10px 14px;font-size:14px;margin:0 0 14px}
.pp-empty{text-align:center;padding:48px 24px}.pp-empty h1{margin:0 0 8px;font-size:24px}
.pp-foot{text-align:center;color:var(--muted);font-size:13px;margin:0 0 28px;padding:0 16px}.pp-foot a{color:var(--muted)}
@media(max-width:860px){.pp-grid{grid-template-columns:1fr}}
@media(max-width:600px){.pp-main{padding:12px 12px 32px}.pp-top{padding:8px 12px}.pp-brand img{height:36px}.pp-id{flex-direction:column;align-items:flex-start;gap:8px;padding:0 18px;margin-top:-56px}
.pp-av{width:112px;height:112px;font-size:36px}.pp-who{padding-top:0}.pp-who h1{font-size:23px}.pp-acts{padding:14px 18px 18px}.pp-msg{margin:-4px 18px 14px!important}.pp-card{padding:16px 18px}}`;

// Share, and Connect / Accept for signed-in visitors (the same API the site uses).
const PROFILE_JS = `(function(){
var msg=document.querySelector('.pp-msg');
function say(t,err){if(!msg)return;msg.textContent=t;msg.className='pp-msg'+(err?' err':'');msg.hidden=false}
document.addEventListener('click',function(e){
  var s=e.target.closest('[data-pp-share]');
  if(s){var url=document.querySelector('link[rel=canonical]').href,t=document.title;
    if(navigator.share&&/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)){navigator.share({title:t,url:url}).catch(function(){});return}
    (navigator.clipboard?navigator.clipboard.writeText(url):Promise.reject()).then(function(){say('Profile link copied: '+url.replace(/^https?:\\/\\//,''))},function(){if(!msg)return;msg.className='pp-msg';msg.hidden=false;msg.innerHTML='Copy this link: <input class="pp-copy" readonly>';var i=msg.querySelector('input');i.value=url;i.focus();i.select()});return}
  var c=e.target.closest('[data-pp-connect],[data-pp-accept]');
  if(c){var acc=c.hasAttribute('data-pp-accept'),u=c.getAttribute(acc?'data-pp-accept':'data-pp-connect');c.disabled=true;
    fetch('/api/connections/'+(acc?'accept':'request'),{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({username:u})})
    .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Something went wrong.');return j})})
    .then(function(){if(acc){c.outerHTML='<span class="pp-tag">${PP_ICON.check.replace(/"/g, '\\"')}Connected</span>';say('You are now connected.')}
      else{c.innerHTML='${PP_ICON.clock.replace(/"/g, '\\"')}Request sent';say('Connection request sent. You will be notified when they accept.')}})
    .catch(function(x){c.disabled=false;say(x.message,true)});return}
});
})();`;

async function sitemap(env, url) {
  const site = siteUrl(env);
  const rows = (await env.DB.prepare("SELECT username, profile, updated_at, created_at FROM users WHERE status = 'active' AND hidden_at = 0 ORDER BY created_at LIMIT 45000").all()).results;
  const day = t => new Date(t || Date.now()).toISOString().slice(0, 10);
  const urls = [`<url><loc>${site}/</loc><changefreq>daily</changefreq></url>`]
    .concat(['forums', 'members', 'jobs', 'calculators'].map(x => `<url><loc>${site}/${x}</loc><changefreq>daily</changefreq></url>`))
    // Forum category pages: /forums-electrical (see forumPath in build/patches.py).
    .concat((await forumTree(env)).flatMap(c => c.forums).map(f => f.id).map(x => `<url><loc>${site}/forums-${x}</loc><changefreq>daily</changefreq></url>`))
    .concat(rows.filter(r => !PROFILE_RESERVED.has(r.username) && profileShown({ hidden_at: 0 }, parseProfile(r.profile)))
      .map(r => `<url><loc>${site}/${r.username}</loc><lastmod>${day(r.updated_at || r.created_at)}</lastmod></url>`));
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
function robots(url) {
  return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${url.origin}/sitemap.xml\n`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });
}

// ---------------------------------------------------------------- routing

async function route(req, env, ctx, url) {
  const method = req.method, path = url.pathname;
  let m0;
  // Opened from email apps (and one-click unsubscribe POSTs from mail servers): the link's token is the proof, not the Origin.
  if (path === '/api/email/unsubscribe' && (method === 'GET' || method === 'POST')) return emailUnsubscribe(req, env, url);
  // Subscriptions (PayMongo's webhook has no Origin; billingRoute checks its signature instead).
  if (path.startsWith('/api/billing/')) {
    if (path !== '/api/billing/webhook' && method !== 'GET' && method !== 'HEAD') checkOrigin(req, url);
    return billingRoute(req, env, url, path, method);
  }
  if (method !== 'GET' && method !== 'HEAD') checkOrigin(req, url);
  if (path === '/api/email/prefs' && (method === 'GET' || method === 'POST')) return emailPrefsRoute(req, env, url);

  if (path === '/api/config' && method === 'GET') return json({ googleClientId: env.GOOGLE_CLIENT_ID || '' });
  if (path === '/api/me' && method === 'GET') {
    const user = await currentUser(req, env);
    if (user) await touchSeen(env, user);
    return json(user ? accountView(user) : { user: null });
  }
  if (path === '/api/register' && method === 'POST') return register(req, env, ctx);
  if (path === '/api/login' && method === 'POST') return login(req, env, ctx);
  if (path === '/api/logout' && method === 'POST') return logout(req, env);
  if (path === '/api/auth/google' && method === 'POST') return googleSignIn(req, env);
  if (path === '/api/auth/google/app' && method === 'POST') return googleAppExchange(req, env);
  if (path === '/api/me/profile' && method === 'PUT') return saveProfile(req, env);
  if (path === '/api/me/password' && method === 'POST') return changePassword(req, env);
  if (path === '/api/me' && method === 'DELETE') return deleteMe(req, env);
  if (path === '/api/me/photo' && method === 'POST') return savePhoto(req, env);
  if (path === '/api/me/photo' && method === 'DELETE') return removePhoto(req, env);
  if (path === '/api/me/sections' && method === 'GET') return mySections(req, env);
  if (path === '/api/me/sections' && method === 'PUT') return saveSections(req, env);
  if ((m0 = path.match(/^\/api\/members\/([a-z0-9_]{3,20})\/sections$/)) && method === 'GET') return memberSections(req, env, m0[1]);
  if ((m0 = path.match(/^\/api\/members\/([a-z0-9_]{3,20})\/recommendations$/))) return recRoute(req, env, method, m0[1]);
  if (path === '/api/recommendations/request' && method === 'POST') return recAsk(req, env);
  if (path === '/api/recommendations/request' && method === 'DELETE') return recCancel(req, env);
  if (path === '/api/recommendations/request/decline' && method === 'POST') return recDecline(req, env);
  if ((m0 = path.match(/^\/api\/recommendations\/(r[0-9a-f]{20})$/)) && method === 'POST') return recDecide(req, env, m0[1]);
  if ((m0 = path.match(AVATAR_PATH)) && method === 'GET') return serveAvatar(req, env, m0);
  if (path === '/api/members' && method === 'GET') return url.searchParams.has('page') ? membersPage(req, env, url) : members(req, env);
  if (path === '/api/members/summary' && method === 'GET') return membersSummary(req, env);
  if (path.startsWith('/api/members/') && method === 'GET') return memberOne(req, env, decodeURIComponent(path.slice(13)));
  if (path === '/api/search' && method === 'GET') return siteSearch(req, env, url);
  if (path === '/api/news' && method === 'GET') return engineeringNews(env);
  if (path === '/api/admin/users' && method === 'GET') return adminUsers(req, env);
  if (path === '/api/admin/stats' && method === 'GET') return adminStats(req, env);
  if (path === '/api/admin/content' && method === 'GET') return adminContent(req, env, url);
  if (path === '/api/admin/content' && method === 'POST') return adminContentAction(req, env);
  if (path === '/api/tools/live' && method === 'GET') return toolsLive(req, env);
  if (path === '/api/admin/tools' && method === 'GET') return adminTools(req, env);
  if (path === '/api/admin/tools' && method === 'POST') return adminToolsAction(req, env);
  const m = path.match(/^\/api\/admin\/users\/([0-9a-f-]{36})$/);
  if (m && method === 'POST') return adminAction(req, env, m[1]);
  if (path.startsWith('/api/forum')) return forumRoute(req, env, path, method);
  if (path.startsWith('/api/chat')) return chatRoute(req, env, path, method);
  if (path.startsWith('/api/dm')) return dmRoute(req, env, url, path, method);
  if (path.startsWith('/api/feed')) return feedRoute(req, env, url, path, method);
  if (path.startsWith('/api/connections')) return connRoute(req, env, url, path, method);
  if (path.startsWith('/api/notifications')) return notifRoute(req, env, url, path, method);
  if (path === '/api/mentions' && method === 'GET') return mentionSearch(req, env, url);
  if (path === '/api/live' && method === 'GET') return liveCounts(req, env);
  if (path.startsWith('/api/push/')) return pushRoute(req, env, path, method);
  fail(404, 'Not found.');
}

// Browsers send Origin on cross-site and same-site POSTs; refuse writes from other sites.
function checkOrigin(req, url) {
  const origin = req.headers.get('Origin');
  if (!origin || origin !== url.origin) fail(403, 'Request refused: wrong origin.');
}

// ---------------------------------------------------------------- handlers

async function register(req, env, ctx) {
  const ip = clientIp(req);
  await throttle(env, [[`register-ip:${ip}`, 5, 3600000]]);
  const body = await readJson(req);
  const username = String(body.username || '').trim().toLowerCase();
  const email = normEmail(body.email);
  const password = String(body.password || '');
  if (!/^[a-z0-9_]{3,20}$/.test(username)) fail(400, 'Username must be 3–20 lowercase letters, numbers or underscores.');
  if (PROFILE_RESERVED.has(username)) fail(400, 'That username is reserved. Please choose another.');
  if (!email) fail(400, 'Enter a valid email address.');
  checkPasswordRules(password);
  await note(env, `register-ip:${ip}`);

  const taken = await env.DB.prepare('SELECT username, email FROM users WHERE username = ? OR email = ?').bind(username, email).all();
  for (const row of taken.results) {
    if (row.username === username) fail(409, 'That username is already taken.');
    if (row.email === email) fail(409, 'An account with that email already exists. Log in instead.');
  }

  const id = crypto.randomUUID(), now = Date.now();
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first('n');
  const role = count === 0 ? 'admin' : 'member'; // the first account becomes the site admin
  const profile = cleanProfile(body.profile);
  checkName(profile, body.profile);
  if (!profile.school) fail(400, 'Choose your institution (school). If it is not listed, choose Others and type its name.');
  if (!profile.gradYear) fail(400, 'Choose the year you graduated.');
  await env.DB.prepare(
    'INSERT INTO users (id, username, email, password_hash, role, profile, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(id, username, email, await hashPassword(password), role, JSON.stringify(profile), now, now).run();
  ctx.waitUntil(prune(env));

  const user = await userById(env, id);
  queueWelcome(env, user);
  return withSession(env, user, accountView(user));
}

async function login(req, env, ctx) {
  const ip = clientIp(req);
  const body = await readJson(req);
  const id = String(body.id || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!id || !password) fail(400, 'Enter your username or email and your password.');
  await throttle(env, [[`login-ip:${ip}`, 20, 900000], [`login-id:${id}`, 8, 900000]]);

  const user = await env.DB.prepare('SELECT * FROM users WHERE username = ? OR email = ?').bind(id, id).first();
  // Hash even when the account does not exist, so response time does not reveal which usernames exist.
  const ok = await verifyPassword(password, user?.password_hash);
  if (!user || !ok) {
    await note(env, `login-ip:${ip}`);
    await note(env, `login-id:${id}`);
    if (user && !user.password_hash) fail(401, 'This account uses Google sign-in. Use "Continue with Google".');
    fail(401, 'Wrong username, email or password.');
  }
  if (user.status !== 'active') fail(403, 'This account is disabled. Contact the site admin.');
  await env.DB.prepare('DELETE FROM auth_attempts WHERE bucket = ?').bind(`login-id:${id}`).run();
  ctx.waitUntil(prune(env));
  return withSession(env, user, accountView(user));
}

async function logout(req, env) {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
  return json({ user: null }, 200, { 'Set-Cookie': clearCookie() });
}

async function googleSignIn(req, env) {
  if (!env.GOOGLE_CLIENT_ID) fail(400, 'Google sign-in is not set up on this site yet.');
  const { credential, app } = await readJson(req);
  // Android app sign-in (see migrations/0036_app_login_codes.sql): app is the app's challenge, sha256(verifier).
  const challenge = app === undefined || app === null || app === '' ? '' : String(app);
  if (challenge && !APP_CHALLENGE.test(challenge)) fail(400, 'This sign-in link is not valid. Start again from the app.');
  const claims = await verifyGoogleToken(String(credential || ''), env.GOOGLE_CLIENT_ID);
  const email = normEmail(claims.email);
  if (!email || claims.email_verified !== true) fail(400, 'Your Google account email is not verified.');

  let user = await env.DB.prepare('SELECT * FROM users WHERE google_sub = ?').bind(claims.sub).first();
  let created = false, linked = false;
  if (!user) {
    user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
    if (user) {
      // Emails typed at registration are not verified, so whoever set that password may not own the address.
      // Google has proven ownership: hand the account to the Google user and drop the old password and sessions.
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET google_sub = ?, password_hash = NULL, updated_at = ? WHERE id = ?').bind(claims.sub, Date.now(), user.id),
        env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
      ]);
      linked = !!user.password_hash;
      user = await userById(env, user.id);
    } else {
      const id = crypto.randomUUID(), now = Date.now();
      const username = await freeUsername(env, email.split('@')[0]);
      const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first('n');
      const profile = cleanProfile({ first: claims.given_name || '', last: claims.family_name || '' });
      if (!hasName(profile)) { delete profile.first; delete profile.last; profile.name = ''; }
      await env.DB.prepare(
        'INSERT INTO users (id, username, email, google_sub, role, profile, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(id, username, email, claims.sub, count === 0 ? 'admin' : 'member', JSON.stringify(profile), now, now).run();
      user = await userById(env, id);
      created = true;
      queueWelcome(env, user);
    }
  }
  if (user.status !== 'active') fail(403, 'This account is disabled. Contact the site admin.');
  if (challenge) {
    // No session in the browser: a one-time code for the app instead.
    const code = b64url(crypto.getRandomValues(new Uint8Array(32))), now = Date.now();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM app_login_codes WHERE expires_at < ?').bind(now),
      env.DB.prepare('INSERT INTO app_login_codes (code_hash, challenge, user_id, created, expires_at) VALUES (?, ?, ?, ?, ?)')
        .bind(await sha256Hex(code), challenge, user.id, created ? 1 : 0, now + APP_CODE_MS),
    ]);
    return json({ appCode: code, created, linked, username: user.username });
  }
  return withSession(env, user, { ...accountView(user), created, linked });
}

// The Android app trades the one-time code from the browser for its own session (its WebView keeps the cookie).
const APP_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;   // base64url SHA-256
const APP_CODE_MS = 3 * 60 * 1000;
async function googleAppExchange(req, env) {
  const ip = clientIp(req);
  await throttle(env, [[`app-code-ip:${ip}`, 20, 900000]]);
  const { code, verifier } = await readJson(req);
  const c = String(code || ''), v = String(verifier || '');
  const bad = 'This sign-in has expired or was already used. Tap Continue with Google again.';
  if (!/^[A-Za-z0-9_-]{43}$/.test(c) || !/^[A-Za-z0-9_-]{43,128}$/.test(v)) { await note(env, `app-code-ip:${ip}`); fail(400, bad); }
  const hash = await sha256Hex(c);
  // Delete as it is read: a code works once, even if two requests race.
  const row = await env.DB.prepare('DELETE FROM app_login_codes WHERE code_hash = ? RETURNING challenge, user_id, created, expires_at').bind(hash).first();
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  if (!row || row.expires_at < Date.now() || row.challenge !== challenge) { await note(env, `app-code-ip:${ip}`); fail(400, bad); }
  const user = await userById(env, row.user_id);
  if (!user || user.status !== 'active') fail(403, 'This account is disabled. Contact the site admin.');
  return withSession(env, user, { ...accountView(user), created: !!row.created });
}

// ---------------------------------------------------------------- profile photos
// The browser crops and resizes the photo (square JPEG, up to 512 px) and sends the bytes; they are kept in R2
// under avatars/<user id>/<time>.jpg and the profile stores the path, so the member list stays small.
const AVATAR_PATH = /^\/api\/avatars\/([a-z0-9-]{8,40})\/(\d{10,15})\.jpg$/;
const AVATAR_MAX = 600 * 1024;
const avatarKey = photo => { const m = AVATAR_PATH.exec(photo || ''); return m ? `avatars/${m[1]}/${m[2]}.jpg` : ''; };
async function savePhoto(req, env) {
  const user = await requireUser(req, env);
  if (!env.MEDIA) fail(503, 'Photo uploads are not available right now.');
  const mime = String(req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (mime !== 'image/jpeg') fail(415, 'Send the photo as a JPEG.');
  if (Number(req.headers.get('Content-Length') || 0) > AVATAR_MAX) fail(413, 'That photo is too large.');
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length < 100 || bytes.length > AVATAR_MAX) fail(413, 'That photo is too large or empty.');
  if (!FEED_PHOTO_TYPES['image/jpeg'](bytes)) fail(415, 'That file is not a JPEG photo.');
  const limited = 'You have changed your photo many times recently. Please wait a while and try again.';
  await throttle(env, [[`avatar:${user.id}`, 15, 3600000, limited]]);
  await note(env, `avatar:${user.id}`);
  const now = Date.now(), photo = `/api/avatars/${user.id}/${now}.jpg`;
  await env.MEDIA.put(avatarKey(photo), bytes, { httpMetadata: { contentType: 'image/jpeg' } });
  const old = parseProfile(user.profile), oldKey = avatarKey(old.photo);
  await env.DB.prepare('UPDATE users SET profile = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify({ ...old, photo }), now, user.id).run();
  if (oldKey) await env.MEDIA.delete(oldKey).catch(() => {});
  return json(accountView(await userById(env, user.id)));
}
async function removePhoto(req, env) {
  const user = await requireUser(req, env);
  const old = parseProfile(user.profile), oldKey = avatarKey(old.photo);
  const { photo, ...rest } = old;
  await env.DB.prepare('UPDATE users SET profile = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(rest), Date.now(), user.id).run();
  if (oldKey && env.MEDIA) await env.MEDIA.delete(oldKey).catch(() => {});
  return json(accountView(await userById(env, user.id)));
}
async function serveAvatar(req, env, m) {
  if (!env.MEDIA) fail(404, 'Not found.');
  const obj = await env.MEDIA.get(`avatars/${m[1]}/${m[2]}.jpg`);
  if (!obj) return new Response('Not found', { status: 404 });
  // Each upload gets a new path, so the file never changes and can be cached for a year.
  return new Response(obj.body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
}

async function saveProfile(req, env) {
  const user = await requireUser(req, env);
  const body = await readJson(req);
  const profile = cleanProfile(body.profile);
  checkName(profile, body.profile);
  const old = parseProfile(user.profile), now0 = Date.now();
  // An uploaded photo can only be kept, never pointed at someone else's.
  if (AVATAR_PATH.test(profile.photo || '') && profile.photo !== old.photo) { if (old.photo) profile.photo = old.photo; else delete profile.photo; }
  if (old.nameChangedAt) profile.nameChangedAt = old.nameChangedAt;
  if (old.engrRemovedAt) {
    profile.engrRemovedAt = old.engrRemovedAt;
    if (profile.licensed && !old.licensed) fail(403, 'A site admin removed the "Engr." title from your account. Please contact the admins to have it restored.');
  }
  if (hasName(old) && fullName(old) !== fullName(profile)) {
    const next = (old.nameChangedAt || 0) + NAME_CHANGE_GAP;
    if (next > now0) fail(429, `You can change your name once every 30 days. You can change it again on ${new Date(next).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' })}.`);
    profile.nameChangedAt = now0;
  }
  const email = body.profile && body.profile.email !== undefined ? normEmail(body.profile.email) : user.email;
  if (!email) fail(400, 'Enter a valid email address.');
  if (email !== user.email) {
    if (user.google_sub) fail(400, 'Your email comes from your Google account and cannot be changed here.');
    const other = await env.DB.prepare('SELECT id FROM users WHERE email = ? AND id != ?').bind(email, user.id).first();
    if (other) fail(409, 'Another account already uses that email.');
  }
  // Members may change their username at any time (posts and chat follow automatically: they store the account id).
  let username = user.username;
  if (body.username !== undefined && String(body.username).trim().toLowerCase() !== user.username) {
    username = String(body.username).trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) fail(400, 'Username must be 3–20 lowercase letters, numbers or underscores.');
    if (PROFILE_RESERVED.has(username)) fail(400, 'That username is reserved. Please choose another.');
    const taken = await env.DB.prepare('SELECT id FROM users WHERE username = ? AND id != ?').bind(username, user.id).first();
    if (taken) fail(409, 'That username is already taken.');
    await throttle(env, [[`rename:${user.id}`, 5, DAY]]);
    await note(env, `rename:${user.id}`);
  }
  await env.DB.prepare('UPDATE users SET profile = ?, email = ?, username = ?, updated_at = ? WHERE id = ?')
    .bind(JSON.stringify(profile), email, username, Date.now(), user.id).run();
  if (avatarKey(old.photo) && profile.photo !== old.photo && env.MEDIA) await env.MEDIA.delete(avatarKey(old.photo)).catch(() => {});
  return json(accountView(await userById(env, user.id)));
}

async function changePassword(req, env) {
  const user = await requireUser(req, env);
  const { current, next } = await readJson(req);
  if (user.password_hash && !(await verifyPassword(String(current || ''), user.password_hash))) fail(401, 'Your current password is wrong.');
  checkPasswordRules(String(next || ''));
  const token = readCookie(req, SESSION_COOKIE);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?').bind(await hashPassword(String(next)), Date.now(), user.id),
    // Sign out every other device.
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, await sha256Hex(token)),
  ]);
  return json(accountView(await userById(env, user.id)));
}

async function deleteMe(req, env) {
  const user = await requireUser(req, env);
  const { password, confirm } = await readJson(req);
  if (user.password_hash) {
    if (!(await verifyPassword(String(password || ''), user.password_hash))) fail(401, 'Your password is wrong.');
  } else if (confirm !== user.username) fail(400, 'Type your username to confirm.');
  if (user.role === 'admin') {
    const admins = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active'").first('n');
    if (admins <= 1) fail(400, 'You are the only admin. Make another member admin before deleting your account.');
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
    ...forgetUser(env, user.id),
  ]);
  await forgetAvatars(env, user.id);
  return json({ user: null }, 200, { 'Set-Cookie': clearCookie() });
}

// The header search (build/static/header.js): members, Forum discussions and feed posts matching the words, a few of
// each. Open to visitors, like the member list, the Forum and the feed. Members match on what others can see of them
// (name, username, job title, discipline), never on private profile fields.
// The words are looked up in the search index (migration 0028: people_fts, thread_fts, post_fts, kept up to date by
// triggers), so a search reads only the rows that match, however large the site grows. Every word must match the start of
// a word in the result ("libu" finds Libunao); accents are ignored; "Engr." and punctuation are dropped.
const foldText = v => String(v || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
async function siteSearch(req, env, url) {
  const term = String(url.searchParams.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const words = foldText(term).split(/[^\p{L}\p{N}]+/u).filter(w => w && w !== 'engr').slice(0, 6);
  if (term.length < 2 || !words.length) return json({ people: [], threads: [], posts: [] });
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  await throttle(env, [[`search:${ip}`, 120, 60000, 'Too many searches. Please wait a moment.']]);
  await note(env, `search:${ip}`);
  const match = words.map(w => `"${w}"*`).join(' ');
  const [people, threads, posts] = await env.DB.batch([
    env.DB.prepare(`SELECT u.id, u.username, u.role, u.profile, u.created_at, u.google_sub
      FROM people_fts f JOIN search_keys k ON k.id = f.rowid AND k.kind = 'u' JOIN users u ON u.id = k.ref
      WHERE people_fts MATCH ? AND u.status = 'active' AND u.hidden_at = 0 ORDER BY bm25(people_fts, 10.0, 2.0) LIMIT 40`).bind(match),
    env.DB.prepare(`SELECT t.id, t.title, t.forum, t.sub, t.created_at, (SELECT COUNT(*) FROM forum_replies r WHERE r.thread_id = t.id AND r.deleted = 0) AS replies
      FROM thread_fts f JOIN search_keys k ON k.id = f.rowid AND k.kind = 't' JOIN forum_threads t ON t.id = k.ref
      WHERE thread_fts MATCH ? AND t.deleted = 0 ORDER BY bm25(thread_fts, 5.0, 1.0) LIMIT 5`).bind(match),
    env.DB.prepare(`SELECT p.id, p.kind, p.title, p.body, p.discipline, p.created_at, p.author_id
      FROM post_fts f JOIN search_keys k ON k.id = f.rowid AND k.kind = 'p' JOIN feed_posts p ON p.id = k.ref
      WHERE post_fts MATCH ? AND p.deleted = 0 ORDER BY bm25(post_fts, 5.0, 1.0) LIMIT 5`).bind(match),
  ]);
  // Members appear only as others would see them: completed, shown profiles, and only when every word is in what is
  // shown (a job title someone keeps private never matches).
  const found = people.results.map(r => ({ r, p: parseProfile(r.profile) })).filter(({ p }) => profileShown({ hidden_at: 0 }, p)).map(({ r }) => publicMember(r))
    .filter(m => { const h = foldText([m.name, m.username, m.title, m.jobRole, m.discipline, m.industry, (m.expertise || []).join(' ')].join(' ')).split(/[^\p{L}\p{N}]+/u); return words.every(w => h.some(x => x.startsWith(w))); })
    .slice(0, 6).map(m => ({ username: m.username, name: m.name, title: m.title || m.jobRole || '', discipline: m.discipline, photo: /^\/api\/avatars\//.test(m.photo || '') ? m.photo : '' }));
  const names = await feedAuthors(env, posts.results.map(r => r.author_id));
  return json({
    people: found,
    threads: threads.results.map(r => ({ id: r.id, title: r.title, forum: r.forum, sub: r.sub, replies: r.replies, created: r.created_at })),
    posts: posts.results.map(r => ({ id: r.id, kind: r.kind, title: clip(r.title || r.body, 110), discipline: r.discipline, created: r.created_at, author: (names[r.author_id] || {}).name || '' })),
  }, 200, { 'Cache-Control': 'no-store' });
}

// ---------------------------------------------------------------- Members page, in pages
// The directory asks for one page of members at a time (filters, search and sort done here), the side panels and the
// world map for a small summary, and a profile opened from elsewhere for that one member. Nothing sends the whole
// member list any more, so the page stays quick however many members there are.
const MEMBERS_PAGE = 48;
const PJ = k => `(CASE WHEN json_valid(u.profile) THEN json_extract(u.profile, '$.${k}') END)`;
const DIR_BASE = `u.status = 'active' AND COALESCE(${PJ('discipline')}, '') <> ''`;
const dirRows = `SELECT u.id, u.username, u.role, u.profile, u.created_at, u.google_sub, u.last_seen_at, u.badges FROM users u`;
const seedOf = v => { let h = 2166136261; for (const c of String(v)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h % 1000003; };

async function membersPage(req, env, url) {
  const me = await currentUser(req, env), sp = url.searchParams;
  const str = (k, n = 80) => String(sp.get(k) || '').trim().slice(0, n);
  const q = str('q', 60), disc = str('disc'), country = str('country'), region = str('region'), sort = str('sort', 20) || 'suggested';
  const offset = Math.max(0, Math.min(5000, parseInt(sp.get('offset'), 10) || 0)), limit = MEMBERS_PAGE;
  const where = [DIR_BASE, me ? '(u.hidden_at = 0 OR u.id = ?)' : 'u.hidden_at = 0'], args = me ? [me.id] : [];
  if (disc) { where.push(`${PJ('discipline')} = ?`); args.push(disc); }
  if (country) { where.push(`${PJ('country')} = ?`); args.push(country); }
  if (region) { where.push(`${PJ('region')} = ? AND COALESCE(${PJ('privacy.region')}, 1) <> 0`); args.push(region); }
  const words = foldText(q).split(/[^\p{L}\p{N}]+/u).filter(w => w && w !== 'engr').slice(0, 6);
  if (words.length) {
    where.push(`u.id IN (SELECT k.ref FROM people_fts f JOIN search_keys k ON k.id = f.rowid AND k.kind = 'u' WHERE people_fts MATCH ?)`);
    args.push(words.map(w => `"${w}"*`).join(' '));
  }
  const day = Math.floor(Date.now() / DAY), seed = seedOf((me ? me.id : req.headers.get('CF-Connecting-IP') || '') + ':' + day);
  const order = sort === 'name' ? `lower(COALESCE(${PJ('first')}, '') || ' ' || COALESCE(${PJ('last')}, '')), u.username`
    : sort === 'newest' ? 'u.created_at DESC'
    : sort === 'active' ? 'COALESCE(u.last_seen_at, 0) DESC'
    : `((u.rowid * 7919 + ${seed}) % 1000003), u.id`;
  const W = where.join(' AND ');
  const [count, rows] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM users u WHERE ${W}`).bind(...args),
    env.DB.prepare(`${dirRows} WHERE ${W} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...args, limit, offset),
  ]);
  const total = count.results[0].n;
  // A word that only matched a field this member keeps private (job title) does not count.
  const visible = m => !words.length || (h => words.every(w => h.some(x => x.startsWith(w))))(foldText([m.name, m.username, m.title, m.jobRole, m.discipline, m.industry, (m.expertise || []).join(' ')].join(' ')).split(/[^\p{L}\p{N}]+/u));
  const list = (await withBadges(env, rows.results)).filter(visible);
  const next = offset + rows.results.length;
  const out = { members: list, total, offset, next, more: rows.results.length === limit && next < total };
  if (me && !offset && sort === 'suggested' && !q && !disc && !country && !region) out.suggest = await memberSuggestions(env, me);
  return json(out, 200, { 'Cache-Control': 'no-store' });
}

// "Members you may know": same school, discipline, company, region, country or industry, not yet connected. Scored on
// what each member shows publicly (a private company or region never counts).
async function memberSuggestions(env, me) {
  const p = parseProfile(me.profile);
  const keys = [['school', p.school], ['discipline', p.discipline], ['company', p.company], ['industry', p.industry], ['region', p.region]].filter(([, v]) => v);
  if (!keys.length) return [];
  const [cand, conns] = await env.DB.batch([
    env.DB.prepare(`${dirRows} WHERE ${DIR_BASE} AND u.hidden_at = 0 AND u.id <> ? AND (${keys.map(([k]) => `lower(${PJ(k)}) = ?`).join(' OR ')})
      ORDER BY COALESCE(u.last_seen_at, 0) DESC LIMIT 300`).bind(me.id, ...keys.map(([, v]) => String(v).trim().toLowerCase())),
    env.DB.prepare("SELECT user_a, user_b FROM connections WHERE (user_a = ?1 OR user_b = ?1) AND status = 'accepted'").bind(me.id),
  ]);
  const linked = new Set(conns.results.map(c => c.user_a === me.id ? c.user_b : c.user_a));
  const same = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  return cand.results.filter(r => !linked.has(r.id)).map(publicMember).map(m => {
    const r = [];
    if (same(p.school, m.school)) r.push([3, Math.abs((+p.gradYear || 0) - (+m.gradYear || 0)) <= 1 && +p.gradYear ? 'Batchmate at ' + m.school : 'Studied at ' + m.school]);
    if (same(p.discipline, m.discipline)) r.push([3, 'Also in ' + m.discipline]);
    if (same(p.company, m.company)) r.push([2, 'Works at ' + m.company]);
    if (same(p.region, m.region)) r.push([1, 'From ' + m.region]);
    if (same(p.country, m.country)) r.push([1, 'Also in ' + countryName(m.country)]);
    if (same(p.industry, m.industry)) r.push([1, 'Same industry']);
    r.sort((a, b) => b[0] - a[0]);
    return { ...m, score: r.reduce((n, x) => n + x[0], 0), why: r.slice(0, 2).map(x => x[1]).join(' · ') };
  }).filter(m => m.score > 0).sort((a, b) => b.score - a.score || (b.online - a.online)).slice(0, 8);
}

// ---- Engineering news (the RSS card on the Feed's right panel, under Trending now).
// Power Philippines has an RSS feed. Daily Tribune has no feed for a topic, so its Engineering page is read: the page
// lists its stories (title and link) in its schema.org data. Manila Bulletin's tag page is behind a bot check and every
// /rss/... address there gives its general news feed, so that feed is read and only engineering stories are kept.
// Each source is kept for 30 minutes; if a source fails or has no engineering story now, its last good list (up to a
// week old) is used.
const NEWS_SOURCES = [
  { id: 'power', name: 'Power Philippines', home: 'https://powerphilippines.com/', url: 'https://powerphilippines.com/feed/', kind: 'rss' },
  { id: 'tribune', name: 'Daily Tribune', home: 'https://tribune.net.ph/topic/engineering', url: 'https://tribune.net.ph/topic/engineering', kind: 'ldjson' },
  { id: 'mb', name: 'Manila Bulletin', home: 'https://mb.com.ph/tag/-engineering', url: 'https://mb.com.ph/rss/tag/-engineering', kind: 'rss',
    only: /\bengineer(s|ed|ing)?\b|\bDPWH\b|infrastructure|\bbridges?\b|flood control|power (plant|supply|rates?|grid)|\bgrid\b|\bNGCP\b|Meralco|\benergy\b|renewable|\bsolar\b|\bconstruction\b|\brailway\b|\bexpressway\b|\bdam\b|board exam|\bPRC\b/i },
];
const NEWS_PER_SOURCE = 5, NEWS_SHOWN = 10;
function newsText(x) {
  return String(x || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(quot|apos|lt|gt|nbsp|amp);/g, (_, e) => ({ quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', amp: '&' })[e])
    .replace(/\uFFFD/g, '’').replace(/\s+/g, ' ').trim();
}
const newsLink = (u, host) => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname.endsWith(host) ? x.href : ''; } catch (_) { return ''; } };
function newsParse(src, body) {
  const host = new URL(src.home).hostname.replace(/^www\./, '');
  const out = [];
  if (src.kind === 'rss') {
    for (const m of body.matchAll(/<item\b[\s\S]*?<\/item>/g)) {
      const tag = n => { const t = m[0].match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`)); return t ? t[1] : ''; };
      const title = newsText(tag('title')).slice(0, 200), url = newsLink(newsText(tag('link')), host), at = Date.parse(newsText(tag('pubDate'))) || 0;
      if (!title || !url || (src.only && !src.only.test(title + ' ' + newsText(tag('category'))))) continue;
      out.push({ t: title, url, at });
    }
  } else {
    for (const m of body.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      let d; try { d = JSON.parse(m[1]); } catch (_) { continue; }
      for (const x of [].concat(d)) {
        const list = x && x['@type'] === 'CollectionPage' && x.mainEntity && x.mainEntity.itemListElement;
        if (!Array.isArray(list)) continue;
        for (const it of list) {
          const url = newsLink(it.url, host), title = newsText(it.name).slice(0, 200);
          const d8 = url.match(/\/(20\d\d)\/(\d\d)\/(\d\d)\//);
          if (title && url) out.push({ t: title, url, at: d8 ? Date.UTC(+d8[1], +d8[2] - 1, +d8[3]) - 8 * 3600000 : 0 });
        }
      }
    }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, NEWS_PER_SOURCE).map(x => ({ ...x, src: src.id }));
}
async function newsSource(src, cache) {
  const fresh = new Request(`https://news.internal/v1/${src.id}`), stale = new Request(`https://news.internal/v1/${src.id}/stale`);
  const hit = cache && await cache.match(fresh);
  if (hit) return hit.json();
  let items = null;
  try {
    const r = await fetch(src.url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; InhinyeroPH news reader)', Accept: 'application/rss+xml, application/xml, text/html' }, signal: AbortSignal.timeout(8000) });
    if (r.ok) items = newsParse(src, (await r.text()).slice(0, 2_000_000));
    else console.warn(`news: ${src.id} answered ${r.status}`);
  } catch (e) { console.warn(`news: ${src.id} failed: ${e && e.message}`); }
  if (!items || !items.length) {
    const old = cache && await cache.match(stale);
    if (old) return old.json();
    items = items || [];
  }
  if (cache) {
    const body = JSON.stringify(items);
    await cache.put(fresh, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1800' } }));
    if (items.length) await cache.put(stale, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' } }));
  }
  return items;
}
async function engineeringNews(env) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const lists = await Promise.all(NEWS_SOURCES.map(s => newsSource(s, cache).catch(() => [])));
  // Newest first, but every source that has stories keeps at least its newest one in view.
  const all = lists.flat().sort((a, b) => b.at - a.at);
  const firsts = lists.map(l => l[0]).filter(Boolean);
  const shown = [...firsts, ...all.filter(x => !firsts.includes(x))].slice(0, NEWS_SHOWN).sort((a, b) => b.at - a.at);
  return json({ items: shown, sources: NEWS_SOURCES.map(s => ({ id: s.id, name: s.name, url: s.home })) }, 200, { 'Cache-Control': 'public, max-age=600' });
}

// Totals for the side panels, the country filter and the world map. The same for everyone, so it is kept for a minute.
async function membersSummary(req, env) {
  const key = new Request('https://members-summary.internal/v1');
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const hit = cache && await cache.match(key);
  if (hit) return new Response(hit.body, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  const B = `${DIR_BASE} AND u.hidden_at = 0`;
  const [tot, disc, ctry, newest, online] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM users u WHERE ${B}`),
    env.DB.prepare(`SELECT ${PJ('discipline')} AS d, COUNT(*) AS n FROM users u WHERE ${B} GROUP BY d`),
    env.DB.prepare(`SELECT ${PJ('country')} AS c, COUNT(*) AS n FROM users u WHERE ${B} AND COALESCE(${PJ('country')}, '') <> '' GROUP BY c`),
    env.DB.prepare(`${dirRows} WHERE ${B} ORDER BY u.created_at DESC LIMIT 5`),
    env.DB.prepare(`${dirRows} WHERE ${B} AND u.last_seen_at > ? ORDER BY u.last_seen_at DESC LIMIT 300`).bind(Date.now() - ONLINE_MS),
  ]);
  const body = JSON.stringify({
    total: tot.results[0].n,
    disciplines: Object.fromEntries(disc.results.map(r => [r.d, r.n])),
    countries: Object.fromEntries(ctry.results.map(r => [r.c, r.n])),
    newest: await withBadges(env, newest.results),
    online: online.results.map(publicMember),
  });
  if (cache) await cache.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' } }));
  return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

// One member, for a profile opened from a notification, a mention, a connection list or the search.
async function memberOne(req, env, name) {
  if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) fail(404, 'Member not found.');
  const me = await currentUser(req, env);
  const row = await env.DB.prepare(`${dirRows} WHERE u.username = ? AND ${DIR_BASE} AND (u.hidden_at = 0 OR u.id = ?)`).bind(name.toLowerCase(), me ? me.id : '').first();
  if (!row) fail(404, 'Member not found.');
  return json({ member: (await withBadges(env, [row]))[0] }, 200, { 'Cache-Control': 'no-store' });
}

async function members(req, env) {
  // Hidden members are left out for everyone but themselves (their own profile card still works).
  const me = await currentUser(req, env);
  const rows = await env.DB.prepare("SELECT id, username, role, profile, created_at, google_sub, last_seen_at, badges FROM users WHERE status = 'active' AND (hidden_at = 0 OR id = ?) ORDER BY created_at").bind(me ? me.id : '').all();
  const list = (await withBadges(env, rows.results)).filter(m => m.discipline); // only completed profiles appear
  return json({ members: list }, 200, { 'Cache-Control': 'no-store' });
}

async function adminUsers(req, env) {
  // Admins manage accounts; moderators see the list too, without emails, to hide or unhide members.
  const staff = await requireStaff(req, env), admin = staff.role === 'admin';
  const rows = await env.DB.prepare('SELECT id, username, email, role, status, must_change_password, google_sub, password_hash IS NOT NULL AS has_password, created_at, profile, last_seen_at, badges, hidden_at FROM users ORDER BY created_at DESC').all();
  return json({
    users: rows.results.map(r => ({
      id: r.id, username: r.username, email: admin ? r.email : '', role: r.role, status: r.status, hidden: !!r.hidden_at, hiddenAt: r.hidden_at || 0,
      name: shownName(parseProfile(r.profile), ''), licensed: !!parseProfile(r.profile).licensed, license: parseProfile(r.profile).license || '', engrRemoved: !!parseProfile(r.profile).engrRemovedAt,
      google: !!r.google_sub, hasPassword: !!r.has_password,
      mustChangePassword: !!r.must_change_password, created: r.created_at, lastSeen: r.last_seen_at || 0, badges: parseBadges(r.badges),
      profile: (pp => Object.fromEntries(ADMIN_FIELDS.map(k => [k, pp[k] ?? ''])))(parseProfile(r.profile)),
    })),
  });
}

// Community badges (keep in step with BADGES in the Members page, BADGE_NAME in build/static/admin.html and the
// pictures from build/badges32.py). Admins can always show (add) or hide (remove) one. The ones in BADGE_AUTO are earned
// from activity (memberBadges); the rest are awarded by an admin after review, or are reserved.
const BADGE_IDS = ['founder', 'founding', 'builder', 'first', 'active', 'solution', 'solver', 'resource',
  'field', 'mentor', 'champion', 'expert', 'verified', 'moderator', 'licensed', 'safety',
  'questioner', 'consistent', 'veteran', 'campus', 'boardmentor', 'betatester', 'templates', 'sleuth',
  'rubberduck', 'ducttape', 'overengineer', 'offon', 'caffeine', 'worksonmine', 'bugfeature', 'meeting'];
// Opening day of the community (Philippine time) for Founding Member: joined within the first 100 days.
const COMMUNITY_START = Date.UTC(2026, 10, 20, 16);
// Forums whose accepted answers count as licensure (board exam) review help.
const BOARD_FORUMS = ['student', 'careers'];
// The rule for each automatic badge, from the member's numbers (see memberBadges).
const BADGE_AUTO = {
  founding: (s, r) => r.created_at >= COMMUNITY_START && r.created_at < COMMUNITY_START + 100 * DAY,
  first: s => s.total >= 1,
  active: s => s.recent90 >= 5,
  solution: s => s.accepted >= 3,
  solver: s => s.accepted >= 10,
  mentor: s => s.replies >= 10 && s.helpful >= 5,
  expert: s => s.points >= 200 && s.accepted >= 10,
  moderator: (s, r) => r.role === 'moderator' || r.role === 'admin',
  questioner: s => s.goodQuestions >= 5,
  consistent: s => s.monthStreak >= 6,
  veteran: (s, r) => Date.now() - r.created_at >= 365 * DAY && s.total >= 10,
  boardmentor: s => s.boardAccepted >= 5,
};
// The longest run of consecutive calendar months ("2026-11", ...) in a list.
function monthStreak(months) {
  const n = [...new Set(months)].map(m => { const [y, mo] = m.split('-').map(Number); return y * 12 + mo; }).filter(Number.isFinite).sort((a, b) => a - b);
  let best = 0, run = 0;
  n.forEach((v, i) => { run = i && v === n[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); });
  return best;
}
// Each member's numbers from the database, and the badges they show: { userId: [badge ids] }. Contributions are forum
// discussions and replies, feed posts (not forum cards or plain shares) and feed comments that are not deleted. Accepted
// answers on one's own discussion and reactions on one's own posts do not count. Points: discussion 2, reply 3,
// accepted answer 10, each helpful vote 1 (as on the Members page).
async function memberBadges(env, rows) {
  rows = (rows || []).filter(r => r && r.id);
  if (!rows.length) return {};
  const ids = JSON.stringify([...new Set(rows.map(r => r.id))]), IN = 'IN (SELECT value FROM json_each(?1))', now = Date.now();
  const [contrib, acc, rep, help, qs] = await env.DB.batch([
    env.DB.prepare(`SELECT a, COUNT(*) AS n, SUM(t > ?2) AS r90, SUM(k = 'd') AS threads,
        GROUP_CONCAT(DISTINCT strftime('%Y-%m', t / 1000 + 28800, 'unixepoch')) AS months FROM (
      SELECT author_id AS a, created_at AS t, 'd' AS k FROM forum_threads WHERE deleted = 0 AND author_id ${IN}
      UNION ALL SELECT author_id, created_at, 'r' FROM forum_replies WHERE deleted = 0 AND author_id ${IN}
      UNION ALL SELECT author_id, created_at, 'p' FROM feed_posts WHERE deleted = 0 AND kind <> 'forum' AND (repost_id IS NULL OR body <> '') AND author_id ${IN}
      UNION ALL SELECT author_id, created_at, 'c' FROM feed_comments WHERE deleted = 0 AND author_id ${IN}) GROUP BY a`).bind(ids, now - 90 * DAY),
    env.DB.prepare(`SELECT r.author_id AS a, COUNT(*) AS n, SUM(t.forum IN (${BOARD_FORUMS.map(f => `'${f}'`).join(', ')})) AS board
      FROM forum_threads t JOIN forum_replies r ON r.id = t.accepted_reply_id
      WHERE t.deleted = 0 AND r.deleted = 0 AND r.author_id <> t.author_id AND r.author_id ${IN} GROUP BY r.author_id`).bind(ids),
    env.DB.prepare(`SELECT author_id AS a, COUNT(*) AS n FROM forum_replies WHERE deleted = 0 AND author_id ${IN} GROUP BY author_id`).bind(ids),
    env.DB.prepare(`SELECT r.author_id AS a, COUNT(*) AS n FROM forum_votes v JOIN forum_replies r ON r.id = v.reply_id
      WHERE r.deleted = 0 AND v.user_id <> r.author_id AND r.author_id ${IN} GROUP BY r.author_id`).bind(ids),
    env.DB.prepare(`SELECT p.author_id AS a, COUNT(*) AS n FROM feed_posts p WHERE p.deleted = 0 AND p.kind IN ('question', 'forum') AND p.author_id ${IN}
      AND (SELECT COUNT(*) FROM feed_reactions x WHERE x.post_id = p.id AND x.user_id <> p.author_id) >= 3 GROUP BY p.author_id`).bind(ids),
  ]);
  const by = res => Object.fromEntries(res.results.map(r => [r.a, r]));
  const C = by(contrib), A = by(acc), R = by(rep), H = by(help), Q = by(qs);
  const out = {};
  for (const row of rows) {
    const c = C[row.id] || {}, accepted = (A[row.id] || {}).n || 0, replies = (R[row.id] || {}).n || 0, helpful = (H[row.id] || {}).n || 0;
    const s = {
      total: c.n || 0, recent90: c.r90 || 0, accepted, boardAccepted: (A[row.id] || {}).board || 0, replies, helpful,
      points: (c.threads || 0) * 2 + Math.max(0, replies - accepted) * 3 + accepted * 10 + helpful,
      goodQuestions: (Q[row.id] || {}).n || 0, monthStreak: monthStreak(String(c.months || '').split(',').filter(Boolean)),
    };
    const set = parseBadges(row.badges);
    out[row.id] = BADGE_IDS.filter(id => set.add.includes(id) || (!set.remove.includes(id) && BADGE_AUTO[id] && BADGE_AUTO[id](s, row)));
  }
  return out;
}
// Members with the badges they show (earned and assigned), for the directory and profiles.
async function withBadges(env, rows) {
  const got = await memberBadges(env, rows);
  return rows.map(r => ({ ...publicMember(r), earned: got[r.id] || [] }));
}
function parseBadges(text) {
  let b = {}; try { b = JSON.parse(text || '{}') || {}; } catch (_) {}
  const list = v => [...new Set((Array.isArray(v) ? v : []).filter(x => BADGE_IDS.includes(x)))];
  const add = list(b.add);
  return { add, remove: list(b.remove).filter(x => !add.includes(x)) };
}
const ADMIN_FIELDS = ['first', 'last', 'suffix', 'userType', 'jobRole', 'discipline', 'industry', 'company', 'country', 'title', 'school', 'gradYear'];

async function adminAction(req, env, targetId) {
  const body = await readJson(req);
  const { action } = body;
  // Hide and unhide are open to moderators too; every other action is admins only.
  const hideAct = action === 'hide' || action === 'unhide';
  const admin = hideAct ? await requireStaff(req, env) : await requireAdmin(req, env);
  const target = await userById(env, targetId);
  if (!target) fail(404, 'No such user.');
  if (target.id === admin.id && ['disable', 'make-member', 'delete', 'hide'].includes(action)) fail(400, 'You cannot do that to your own account.');
  if (hideAct && admin.role !== 'admin' && target.role !== 'member') fail(403, 'Only admins can hide or unhide admins and moderators.');
  const now = Date.now(), db = env.DB;
  const dropSessions = db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(target.id);
  switch (action) {
    case 'reset-password': {
      const temp = tempPassword();
      await db.batch([
        db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?').bind(await hashPassword(temp), now, target.id),
        dropSessions,
      ]);
      return json({ ok: true, tempPassword: temp });
    }
    case 'disable': await db.batch([db.prepare("UPDATE users SET status = 'disabled', updated_at = ? WHERE id = ?").bind(now, target.id), dropSessions]); break;
    case 'enable': await db.prepare("UPDATE users SET status = 'active', updated_at = ? WHERE id = ?").bind(now, target.id).run(); break;
    case 'hide': await db.prepare('UPDATE users SET hidden_at = ?, updated_at = ? WHERE id = ? AND hidden_at = 0').bind(now, now, target.id).run(); break;
    case 'unhide': await db.prepare('UPDATE users SET hidden_at = 0, updated_at = ? WHERE id = ?').bind(now, target.id).run(); break;
    case 'make-admin': await db.prepare("UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?").bind(now, target.id).run(); break;
    case 'make-moderator': await db.prepare("UPDATE users SET role = 'moderator', updated_at = ? WHERE id = ?").bind(now, target.id).run(); break;
    case 'make-member': await db.prepare("UPDATE users SET role = 'member', updated_at = ? WHERE id = ?").bind(now, target.id).run(); break;
    case 'delete': await db.batch([dropSessions, db.prepare('DELETE FROM users WHERE id = ?').bind(target.id), ...forgetUser(env, target.id)]); await forgetAvatars(env, target.id); break;
    case 'badges': {
      const next = parseBadges(JSON.stringify({ add: body.add, remove: body.remove }));
      await db.prepare('UPDATE users SET badges = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(next), now, target.id).run();
      break;
    }
    case 'update': {
      // Admin edits a member's account details: username, email and the main profile fields.
      const old = parseProfile(target.profile), inP = body.profile && typeof body.profile === 'object' ? body.profile : {};
      const pick = Object.fromEntries(ADMIN_FIELDS.filter(k => inP[k] !== undefined).map(k => [k, inP[k]]));
      const clean = cleanProfile({ ...old, ...pick });
      const merged = { ...old };
      for (const k of ADMIN_FIELDS) if (k in pick) { if (clean[k] === undefined || clean[k] === '') delete merged[k]; else merged[k] = clean[k]; }
      merged.name = fullName(merged) || merged.name || '';
      checkName(merged);
      const username = body.username === undefined ? target.username : String(body.username).trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(username)) fail(400, 'Username must be 3–20 lowercase letters, numbers or underscores.');
      const email = body.email === undefined ? target.email : normEmail(body.email);
      if (!email) fail(400, 'Enter a valid email address.');
      const clash = await db.prepare('SELECT username, email FROM users WHERE (username = ? OR email = ?) AND id != ?').bind(username, email, target.id).first();
      if (clash) fail(409, clash.username === username ? 'That username is already taken.' : 'Another account already uses that email.');
      await db.prepare('UPDATE users SET username = ?, email = ?, profile = ?, updated_at = ? WHERE id = ?').bind(username, email, JSON.stringify(merged), now, target.id).run();
      break;
    }
    case 'allow-engr': {
      const tp = parseProfile(target.profile);
      delete tp.engrRemovedAt;
      await db.prepare('UPDATE users SET profile = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(tp), now, target.id).run();
      break;
    }
    case 'remove-engr': {
      const tp = parseProfile(target.profile);
      tp.licensed = false; tp.license = ''; tp.engrRemovedAt = now;
      await db.prepare('UPDATE users SET profile = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(tp), now, target.id).run();
      break;
    }
    default: fail(400, 'Unknown action.');
  }
  return json({ ok: true });
}

// ---------------------------------------------------------------- admin and moderation page (/admin)
// Admins and moderators review feed posts, comments, forum discussions, replies and reports: remove, restore,
// close or reopen. Only admins manage accounts (adminUsers / adminAction above).
const ADMIN_CONTENT = {
  feed_posts: { table: 'feed_posts', sql: "SELECT id, author_id, kind, discipline, title, body, '' AS parent, 0 AS closed, deleted, created_at FROM feed_posts", text: ['title', 'body'] },
  feed_comments: { table: 'feed_comments', sql: "SELECT id, author_id, 'comment' AS kind, '' AS discipline, '' AS title, body, post_id AS parent, 0 AS closed, deleted, created_at FROM feed_comments", text: ['body'] },
  forum_threads: { table: 'forum_threads', sql: "SELECT id, author_id, 'discussion' AS kind, forum AS discipline, title, body, '' AS parent, closed, deleted, created_at FROM forum_threads", text: ['title', 'body'] },
  forum_replies: { table: 'forum_replies', sql: "SELECT id, author_id, 'reply' AS kind, '' AS discipline, '' AS title, text AS body, thread_id AS parent, 0 AS closed, deleted, created_at FROM forum_replies", text: ['text'] },
};

async function adminStats(req, env) {
  await requireStaff(req, env);
  const db = env.DB, since = Date.now() - ONLINE_MS;
  const [u, on, fp, fc, ft, fr, rep] = await db.batch([
    db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'active'"),
    db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'active' AND last_seen_at > ?").bind(since),
    db.prepare('SELECT COUNT(*) AS n FROM feed_posts WHERE deleted = 0'),
    db.prepare('SELECT COUNT(*) AS n FROM feed_comments WHERE deleted = 0'),
    db.prepare('SELECT COUNT(*) AS n FROM forum_threads WHERE deleted = 0'),
    db.prepare('SELECT COUNT(*) AS n FROM forum_replies WHERE deleted = 0'),
    db.prepare("SELECT COUNT(*) AS n FROM forum_reports WHERE status = 'open'"),
  ]);
  const n = r => r.results[0].n;
  return json({ members: n(u), online: n(on), feedPosts: n(fp), feedComments: n(fc), forumThreads: n(ft), forumReplies: n(fr), openReports: n(rep) });
}

async function adminNames(env, ids) {
  const list = [...new Set(ids)].filter(Boolean).slice(0, 90);
  if (!list.length) return {};
  const rows = await env.DB.prepare(`SELECT id, username, profile FROM users WHERE id IN (${list.map(() => '?').join(',')})`).bind(...list).all();
  const out = Object.fromEntries(rows.results.map(r => [r.id, { username: r.username, name: shownName(parseProfile(r.profile), r.username) }]));
  if (list.includes(FEED_SYSTEM)) out[FEED_SYSTEM] = { username: 'inhinyeroph', name: 'InhinyeroPH (system)' };
  return out;
}

async function adminContent(req, env, url) {
  await requireStaff(req, env);
  const q = url.searchParams, type = q.get('type') || 'feed_posts', db = env.DB;
  const before = Number(q.get('before')) || 0, term = String(q.get('q') || '').trim().slice(0, 80);
  const like = '%' + term.replace(/[\\%_]/g, c => '\\' + c) + '%';
  if (type === 'reports') {
    const status = ['open', 'dismissed', 'removed'].includes(q.get('show')) ? q.get('show') : 'open';
    const rows = await db.prepare(`SELECT * FROM forum_reports WHERE status = ? ${before ? 'AND created_at < ?' : ''} ORDER BY created_at DESC LIMIT 51`)
      .bind(...(before ? [status, before] : [status])).all();
    const list = rows.results.slice(0, 50);
    const names = await adminNames(env, list.flatMap(r => [r.reporter_id, r.resolved_by]));
    return json({ items: list.map(r => ({ id: r.id, kind: 'report', targetType: r.target_type, targetId: r.target_id, label: r.label, reason: r.reason, note: r.note, status: r.status,
      reporter: names[r.reporter_id] || null, resolvedBy: names[r.resolved_by] || null, created: r.created_at })), hasMore: rows.results.length > 50 });
  }
  const def = ADMIN_CONTENT[type] || fail(400, 'Unknown content type.');
  const where = [], binds = [];
  const show = q.get('show') || 'live';
  if (show === 'live') where.push('deleted = 0'); else if (show === 'removed') where.push('deleted = 1');
  if (term) { where.push('(' + def.text.map(c => `${c} LIKE ? ESCAPE '\\'`).join(' OR ') + ')'); binds.push(...def.text.map(() => like)); }
  if (before) { where.push('created_at < ?'); binds.push(before); }
  const rows = await db.prepare(`${def.sql} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC LIMIT 51`).bind(...binds).all();
  const list = rows.results.slice(0, 50);
  const names = await adminNames(env, list.map(r => r.author_id));
  return json({ items: list.map(r => ({ id: r.id, kind: r.kind, discipline: r.discipline, title: r.title, body: mentionPlain(r.body).slice(0, 600), parent: r.parent,
    closed: !!r.closed, deleted: !!r.deleted, created: r.created_at, author: names[r.author_id] || { username: '', name: 'Former member' } })), hasMore: rows.results.length > 50 });
}

async function adminContentAction(req, env) {
  const user = await requireStaff(req, env);
  const b = await readJson(req), type = String(b.type || ''), id = String(b.id || ''), action = String(b.action || ''), now = Date.now(), db = env.DB;
  if (!/^[\w-]{4,40}$/.test(id)) fail(400, 'Unknown item.');
  if (type === 'reports') {
    if (!['dismiss', 'reopen'].includes(action)) fail(400, 'Unknown action.');
    await db.prepare('UPDATE forum_reports SET status = ?, resolved_by = ?, resolved_at = ? WHERE id = ?')
      .bind(action === 'dismiss' ? 'dismissed' : 'open', action === 'dismiss' ? user.id : null, action === 'dismiss' ? now : null, id).run();
    return json({ ok: true });
  }
  const def = ADMIN_CONTENT[type] || fail(400, 'Unknown content type.');
  const stmts = [];
  if (action === 'delete' || action === 'restore') {
    const del = action === 'delete';
    stmts.push(db.prepare(`UPDATE ${def.table} SET deleted = ?, deleted_by = ?, updated_at = ? WHERE id = ?`).bind(del ? 1 : 0, del ? user.id : null, now, id));
    // A forum discussion is mirrored in the feed; keep the two in step.
    if (type === 'forum_threads') stmts.push(db.prepare("UPDATE feed_posts SET deleted = ?, deleted_by = ?, updated_at = ? WHERE kind = 'forum' AND thread_id = ?").bind(del ? 1 : 0, del ? user.id : null, now, id));
    if (del && (type === 'forum_threads' || type === 'forum_replies')) stmts.push(db.prepare("UPDATE forum_reports SET status = 'removed', resolved_by = ?, resolved_at = ? WHERE target_id = ? AND status = 'open'").bind(user.id, now, id));
  } else if ((action === 'close' || action === 'reopen') && type === 'forum_threads') {
    stmts.push(db.prepare('UPDATE forum_threads SET closed = ?, updated_at = ? WHERE id = ?').bind(action === 'close' ? 1 : 0, now, id));
  } else fail(400, 'Unknown action.');
  await db.batch(stmts);
  return json({ ok: true });
}

// ---------------------------------------------------------------- users and sessions

async function currentUser(req, env) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  return env.DB.prepare(
    // The member's plan comes along in the same query (planOf).
    `SELECT u.*, sb.plan AS sub_plan, sb.expires_at AS sub_expires FROM sessions s JOIN users u ON u.id = s.user_id
      LEFT JOIN subscriptions sb ON sb.user_id = u.id WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'active'`
  ).bind(await sha256Hex(token), Date.now()).first();
}
async function requireUser(req, env) {
  return (await currentUser(req, env)) || fail(401, 'Please log in first.');
}
async function requireStaff(req, env) {
  const user = await requireUser(req, env);
  if (!isMod(user)) fail(403, 'Admins and moderators only.');
  return user;
}
async function requireAdmin(req, env) {
  const user = await requireUser(req, env);
  if (user.role !== 'admin') fail(403, 'Admins only.');
  return user;
}
const userById = (env, id) => env.DB.prepare(`SELECT u.*, sb.plan AS sub_plan, sb.expires_at AS sub_expires FROM users u
  LEFT JOIN subscriptions sb ON sb.user_id = u.id WHERE u.id = ?`).bind(id).first();

async function withSession(env, user, payload) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(token), user.id, now, now + SESSION_DAYS * DAY).run();
  const cookie = `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
  return json(payload, 200, { 'Set-Cookie': cookie });
}
const clearCookie = () => `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

// What the signed-in user sees about themself.
function accountView(user) {
  const profile = parseProfile(user.profile);
  return {
    user: {
      id: user.id, username: user.username, email: user.email, role: user.role,
      google: !!user.google_sub, hasPassword: !!user.password_hash, mustChangePassword: !!user.must_change_password,
      // Only when the plan was read with the member (currentUser, userById); the Plans page asks /api/billing/me anyway.
      ...(user.sub_plan !== undefined ? { plan: planView(user) } : {}),
    },
    profile: { ...profile, memberId: user.id, username: user.username, email: user.email, joined: user.created_at, google: !!user.google_sub },
  };
}

// "Online now": the site was open in the last few minutes (the live check runs every few seconds while it is).
const ONLINE_MS = 5 * 60 * 1000;
async function touchSeen(env, user) {
  const now = Date.now();
  if (user.last_seen_at && now - user.last_seen_at < 60000) return;
  await env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now, user.id).run();
}

// What everyone sees in the directory: private fields are removed here, not just hidden in the page.
function publicMember(row) {
  const p = parseProfile(row.profile), pv = p.privacy || {};
  return {
    memberId: row.id, username: row.username, name: shownName(p, row.username), fullName: fullName(p), engr: !!p.licensed && hasName(p), role: row.role,
    userType: p.userType || '', jobRole: p.jobRole || '', discipline: p.discipline || '', industry: p.industry || '',
    country: p.country || '', expertise: p.expertise || [], certs: p.certs || [], years: p.years ?? '',
    photo: p.photo || '', joined: row.created_at, google: !!row.google_sub, privacy: pv,
    school: p.school || '', gradYear: p.gradYear || '',
    ...(row.badges !== undefined ? (b => ({ badgesAdd: b.add, badgesRemove: b.remove }))(parseBadges(row.badges)) : {}),
    online: !!row.last_seen_at && Date.now() - row.last_seen_at < ONLINE_MS,
    title: pv.title !== false ? p.title || '' : '',
    region: pv.region !== false ? p.region || '' : '',
    bio: pv.bio !== false ? p.bio || '' : '',
    company: pv.company === true ? p.company || '' : '',
    city: pv.city === true ? p.city || '' : '',
  };
}

async function freeUsername(env, base) {
  let name = String(base).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16);
  if (name.length < 3) name = (name + '_ph').slice(0, 16);
  for (let i = 0; i < 50; i++) {
    const candidate = i ? `${name}${Math.floor(Math.random() * 9000) + 1000}` : name;
    if (PROFILE_RESERVED.has(candidate)) continue;
    if (!(await env.DB.prepare('SELECT 1 FROM users WHERE username = ?').bind(candidate).first())) return candidate;
  }
  fail(500, 'Could not pick a username. Please try again.');
}

// ---------------------------------------------------------------- profile validation

const STR = { school: 150, name: 101, first: 50, last: 50, userType: 60, jobRole: 80, discipline: 80, industry: 80, company: 80, zip: 12, country: 80, city: 60, region: 80, title: 80, bio: 600 };
const LISTS = { expertise: [8, 60], certs: [8, 100] };
const PRIVACY = ['title', 'region', 'bio', 'company', 'city'];

function cleanProfile(input) {
  const p = input && typeof input === 'object' ? input : {}, out = {};
  for (const [k, max] of Object.entries(STR)) if (typeof p[k] === 'string') out[k] = p[k].trim().slice(0, max);
  for (const [k, [n, max]] of Object.entries(LISTS)) {
    if (Array.isArray(p[k])) out[k] = p[k].filter(x => typeof x === 'string').map(x => x.trim().slice(0, max)).filter(Boolean).slice(0, n);
  }
  if (p.years !== undefined && p.years !== '') {
    const y = Number(p.years);
    if (Number.isFinite(y) && y >= 0 && y <= 60) out.years = Math.round(y);
  }
  if (typeof p.newsletter === 'boolean') out.newsletter = p.newsletter;
  if (p.gradYear === 'studying') out.gradYear = 'studying';
  else if (p.gradYear !== undefined && p.gradYear !== '') {
    const g = Number(p.gradYear);
    if (Number.isInteger(g) && g >= 1940 && g <= new Date().getFullYear() + 1) out.gradYear = g;
  }
  if (typeof p.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.photo) && p.photo.length <= 60000) out.photo = p.photo;
  // A photo uploaded with POST /api/me/photo (kept only when it is already the member's own; see saveProfile).
  else if (typeof p.photo === 'string' && AVATAR_PATH.test(p.photo)) out.photo = p.photo;
  if (p.privacy && typeof p.privacy === 'object') {
    out.privacy = {};
    for (const k of PRIVACY) if (typeof p.privacy[k] === 'boolean') out.privacy[k] = p.privacy[k];
  }
  for (const k of ['first', 'last']) if (out[k] !== undefined) out[k] = tidyName(out[k]);
  out.suffix = NAME_SUFFIXES.includes(p.suffix) ? p.suffix : '';
  out.licensed = p.licensed === true;
  const lic = String(p.license ?? '').replace(/\D/g, '');
  out.license = out.licensed && /^\d{5,10}$/.test(lic) ? lic : '';
  if (out.licensed && !out.license) out.licensed = false;
  out.name = fullName(out) || out.name || `${out.first || ''} ${out.last || ''}`.trim();
  return out;
}
function parseProfile(text) { try { return JSON.parse(text) || {}; } catch { return {}; } }

// ---------------------------------------------------------------- real names
// Members appear under their real name ("Engr." first when they say they hold a PRC license). The username stays the
// account's unique id for profile links, log-in and member search, but is not shown as the person's name.
const NAME_SUFFIXES = ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'];
const NAME_RE = /^[\p{L}\p{M}](?:[\p{L}\p{M}.'’ -]*[\p{L}\p{M}.])?$/u;
const NAME_CHANGE_GAP = 30 * DAY;
// Tidy one name part: single spaces, no leading "Engr.", and Title Case when typed all upper or all lower case.
function tidyName(v) {
  let n = String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().replace(/^(engr\.?|engineer)\s+/i, '').slice(0, 50);
  if (n && (n === n.toUpperCase() || n === n.toLowerCase())) {
    n = n.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  }
  return n;
}
const validName = n => !!n && NAME_RE.test(n) && !/(.)\1\1/iu.test(n.replace(/[.\s'’-]/g, ''));
const hasName = p => validName(p.first) && validName(p.last);
const fullName = p => hasName(p) ? [p.first, p.last, NAME_SUFFIXES.includes(p.suffix) ? p.suffix : ''].filter(Boolean).join(' ') : '';
// The name others see: "Engr. Juan Dela Cruz", or the username for an old account with no name yet.
const shownName = (p, username) => fullName(p) ? (p.licensed ? 'Engr. ' : '') + fullName(p) : username;
function checkName(p, raw) {
  if (!p.first || !p.last) fail(400, 'Enter your first and last name. Your full name is shown on your posts and profile.');
  for (const [k, label] of [['first', 'First name'], ['last', 'Last name']]) {
    if (!validName(p[k])) fail(400, `${label}: use letters only (spaces, hyphens, periods and apostrophes are fine). Please use your real name.`);
  }
  if (raw && raw.licensed === true && !p.license) fail(400, 'Enter your PRC license number (5 to 10 digits) to show "Engr." before your name, or untick the PRC license box.');
}
function needName(user) {
  if (!hasName(parseProfile(user.profile))) fail(403, 'Please add your first and last name to your profile first (Members → Edit profile).');
}

// ---------------------------------------------------------------- passwords

function checkPasswordRules(pw) {
  if (pw.length < 8) fail(400, 'Use a password of at least 8 characters.');
  if (pw.length > 200) fail(400, 'That password is too long.');
}

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${b64(salt)}$${b64(hash)}`;
}
const DUMMY_SALT = new Uint8Array(16);
async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') {
    await derive(password, DUMMY_SALT, PBKDF2_ITERATIONS);
    return false;
  }
  const expected = unb64(parts[3]);
  const actual = await derive(password, unb64(parts[2]), Number(parts[1]));
  return actual.length === expected.length && crypto.subtle.timingSafeEqual(actual, expected);
}
function tempPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
}

// ---------------------------------------------------------------- Google ID tokens

let googleKeyCache = { keys: null, expires: 0 };
async function googleKeys(force) {
  if (!force && googleKeyCache.keys && Date.now() < googleKeyCache.expires) return googleKeyCache.keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) fail(502, 'Could not reach Google. Please try again.');
  const maxAge = /max-age=(\d+)/.exec(r.headers.get('Cache-Control') || '');
  googleKeyCache = { keys: (await r.json()).keys, expires: Date.now() + (maxAge ? Number(maxAge[1]) * 1000 : 3600000) };
  return googleKeyCache.keys;
}
async function verifyGoogleToken(token, clientId) {
  const parts = token.split('.');
  if (parts.length !== 3) fail(400, 'Google sign-in returned an invalid token.');
  let header, claims;
  try { header = JSON.parse(new TextDecoder().decode(unb64(parts[0]))); claims = JSON.parse(new TextDecoder().decode(unb64(parts[1]))); }
  catch { fail(400, 'Google sign-in returned an invalid token.'); }
  if (header.alg !== 'RS256') fail(400, 'Google sign-in returned an invalid token.');
  let jwk = (await googleKeys()).find(k => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(true)).find(k => k.kid === header.kid);
  if (!jwk) fail(400, 'Google sign-in returned an invalid token.');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  const now = Date.now() / 1000;
  if (!valid || claims.aud !== clientId || !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) ||
      !(claims.exp > now) || !claims.sub) fail(400, 'Google sign-in could not be verified. Please try again.');
  return claims;
}

// ---------------------------------------------------------------- throttling

// All the rules are counted in one query (one database round trip); throttleCheck then fails on the first one over.
const throttleQuery = (env, rules) => env.DB.prepare('SELECT ' + rules.map((r, i) => `(SELECT COUNT(*) FROM auth_attempts WHERE bucket = ? AND ts > ?) AS n${i}`).join(', '))
  .bind(...rules.flatMap(([bucket, , windowMs]) => [bucket, Date.now() - windowMs])).first();
function throttleCheck(rules, counts) {
  rules.forEach(([, limit, , message], i) => { if ((counts || {})['n' + i] >= limit) fail(429, message || 'Too many attempts. Please wait 15 minutes and try again.'); });
}
async function throttle(env, rules) {
  throttleCheck(rules, await throttleQuery(env, rules));
}
const noteStmt = (env, bucket) => env.DB.prepare('INSERT INTO auth_attempts (bucket, ts) VALUES (?, ?)').bind(bucket, Date.now());
const note = (env, bucket) => noteStmt(env, bucket).run();
async function prune(env) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM auth_attempts WHERE ts < ?').bind(now - DAY),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
  ]);
}

// ---------------------------------------------------------------- helpers

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}
async function readJson(req) {
  if (!(req.headers.get('Content-Type') || '').includes('application/json')) fail(415, 'Send JSON.');
  const text = await req.text();
  if (text.length > MAX_BODY) fail(413, 'That is too much data. Try a smaller profile picture.');
  try { const v = JSON.parse(text); return v && typeof v === 'object' ? v : {}; } catch { fail(400, 'Invalid JSON.'); }
}
function readCookie(req, name) {
  for (const part of (req.headers.get('Cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}
const clientIp = req => req.headers.get('CF-Connecting-IP') || 'local';
function normEmail(v) {
  const e = String(v || '').trim().toLowerCase();
  return e.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : '';
}
async function sha256Hex(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(d, b => b.toString(16).padStart(2, '0')).join('');
}
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const b64url = bytes => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function unb64(s) {
  const t = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

// ---------------------------------------------------------------- forum

// Forum categories: every discussion sits in one forum (its category, the `forum` column) and one of that forum's
// sub-categories (the `sub` column). Forums are grouped under lettered headings (A. Student, B. Engineering Design...).
// This list is the source of truth: /api/forum sends it to the Forum page, which redraws its own copy from it.
// Every forum also has an "Others" sub-category (added below). Changing a name here moves nothing in the database:
// rename a sub-category with an UPDATE of forum_threads.sub (see migrations/0033_forum_categories.sql).
// Keep in step with the Forum page's built-in copy (build/patches.py, _FORUM_CATEGORIES), which is shown before
// /api/forum answers, and with ASK_CATEGORIES in build/static/feed.js.
const FORUM_TREE = [
  { id: 'student', name: 'Student', forums: [
    { id: 'student', name: 'Student', subs: ['Engineering Subjects', 'Board Exam Preparation', 'Thesis and Capstone Projects', 'Internships and OJT', 'Scholarships and Schools'] },
  ] },
  { id: 'design', name: 'Engineering Design', forums: [
    { id: 'electrical', name: 'Electrical Engineering', subs: ['LV, MV, and HV Power Distribution', 'Electrical Load Lists', 'Transformers and Generators', 'UPS and Battery Systems', 'Cable and Cable Tray Sizing', 'Short Circuit Studies', 'Protection and Coordination', 'Earthing and Lightning Protection', 'Substations and Transmission Lines', 'Electrical Design Software'] },
    { id: 'electronics', name: 'Electronics Engineering', subs: ['Electronic Circuits', 'Power Electronics', 'Embedded Systems and Microcontrollers', 'PCB Design', 'Electronic Testing and Repair'] },
    { id: 'communications', name: 'Communications Engineering', subs: ['Telecommunication Systems', 'Fiber Optic Networks', 'Wireless and RF Systems', 'Radio and Microwave Links', 'Network Infrastructure'] },
    { id: 'mechanical', name: 'Mechanical Engineering', subs: ['HVAC Systems', 'Rotating Equipment', 'Pumps and Compressors', 'Mechanical Equipment Sizing', 'Equipment Installation'] },
    { id: 'plumbing', name: 'Plumbing Engineering', subs: ['Domestic Water Supply', 'Drainage and Sanitary Systems', 'Water Pumps', 'Plumbing Calculations'] },
    { id: 'fire', name: 'Fire Protection Engineering', subs: ['Fire Fighting Systems', 'Sprinkler Systems', 'Fire Pumps', 'Fire Water Networks', 'Fire Suppression Systems', 'Fire Detection and Alarm'] },
    { id: 'piping', name: 'Piping Engineering', subs: ['Piping Design', 'Pipe Stress Analysis', 'Pipe Supports', 'Pipeline Engineering', 'Piping Materials'] },
    { id: 'process', name: 'Process Engineering', subs: ['Process Design', 'PFD and P&ID', 'Process Equipment', 'Hydraulic Calculations', 'Process Safety'] },
    { id: 'ic', name: 'Instrumentation and Control', subs: ['Instrumentation', 'PLC and SCADA', 'Distributed Control Systems', 'Control Philosophy', 'Instrument Sizing'] },
    { id: 'bms', name: 'BMS and ELV', subs: ['Building Management Systems', 'Communication Systems', 'Fire Alarm Systems', 'CCTV and Access Control', 'Structured Cabling'] },
    { id: 'civil', name: 'Civil and Structural', subs: ['Site Development', 'Foundations', 'Reinforced Concrete', 'Steel Structures', 'Architectural Coordination', 'BIM and Clash Detection'] },
    { id: 'architectural', name: 'Architectural', subs: ['Architectural Design', 'Building Codes and Permits', 'Space Planning', 'Interiors and Finishes', 'Architectural Coordination'] },
    { id: 'cp', name: 'Cathodic Protection', subs: ['Corrosion Engineering', 'Impressed Current Systems', 'Sacrificial Anodes', 'Cathodic Protection Design'] },
  ] },
  { id: 'construction', name: 'Construction and Installation', forums: [
    { id: 'construction', name: 'Construction and Installation', subs: ['Civil Works', 'Equipment Installation', 'Electrical Installation', 'Mechanical Installation', 'Piping Installation', 'Inspection', 'Quality Assurance', 'Field Engineering', 'Constructability'] },
  ] },
  { id: 'tc', name: 'Testing and Commissioning', forums: [
    { id: 'tc', name: 'Testing and Commissioning', subs: ['FAT and SAT', 'Electrical Testing', 'Mechanical Testing', 'Pre-commissioning', 'Commissioning', 'System Energization', 'Troubleshooting', 'Performance Testing', 'Project Handover'] },
  ] },
  { id: 'pm', name: 'Project and Design Management', forums: [
    { id: 'pm', name: 'Project and Design Management', subs: ['PMP and PMI Methodologies', 'Engineering Project Planning', 'Primavera P6', 'Microsoft Project', 'Engineering Deliverable Registers', 'Design Reviews', 'Design Change Management', 'Document Control', 'IFC and As-Built Documentation', 'Procurement and Vendor Coordination', 'Risk Management', 'Engineering Cost Estimation', 'Construction Management'] },
  ] },
  { id: 'codes', name: 'Engineering Codes and Standards', notice: 'Interpretations offered by community members must be verified against the officially published, applicable standards and the specific project requirements.', forums: [
    { id: 'codes', name: 'Engineering Codes and Standards', subs: ['IEC', 'IEEE', 'NEC / NFPA', 'ASME', 'API', 'ASTM', 'ACI', 'AISC', 'Philippine Electrical Code', 'National Building Code of the Philippines', 'Saudi Aramco Engineering Standards', 'Saudi Electricity Company Requirements', 'Other International Standards'] },
  ] },
  { id: 'software', name: 'Engineering Software', forums: [
    { id: 'software', name: 'Engineering Software', subs: ['ETAP', 'AutoCAD', 'Revit', 'EPLAN', 'ANSYS', 'MATLAB', 'STAAD.Pro', 'ETABS', 'Primavera P6', 'Other Engineering Applications'] },
  ] },
  { id: 'careers', name: 'Careers and Professional Development', forums: [
    { id: 'careers', name: 'Engineering Careers and Professional Development', subs: ['Engineering Careers in the Philippines', 'Overseas Engineering Careers', 'Engineering Licensure', 'Professional Development', 'Technical Interview Preparation', 'Engineering Mentorship', 'Lessons Learned', 'Engineering Leadership'] },
  ] },
  { id: 'others', name: 'Others', forums: [
    { id: 'others', name: 'Others', subs: ['General Discussion'] },
  ] },
];
// Short descriptions shown on the board index under each category (moderators can change them).
const FORUM_DESC = {
  electrical: 'Power distribution, load lists, sizing, studies, protection and earthing.',
  electronics: 'Circuits, power electronics, embedded systems, PCB design and repair.',
  communications: 'Telecom, fiber optics, wireless and RF, microwave links and networks.',
  mechanical: 'HVAC, rotating equipment, pumps and compressors, sizing and installation.',
  plumbing: 'Domestic water, drainage and sanitary systems, pumps and calculations.',
  fire: 'Fire fighting, sprinklers, fire pumps and water networks, suppression and detection.',
  piping: 'Piping design, stress analysis, supports, pipelines and materials.',
  process: 'Process design, PFDs and P&IDs, equipment, hydraulics and process safety.',
  ic: 'Instruments, PLC and SCADA, DCS, control philosophy and instrument sizing.',
  bms: 'Building management, ELV communication, fire alarm, CCTV, access control and cabling.',
  civil: 'Site works, foundations, concrete and steel structures, BIM and coordination.',
  architectural: 'Architectural design, building codes and permits, space planning and finishes.',
  cp: 'Corrosion, impressed current and sacrificial anode systems, CP design.',
};
// The board admins and moderators edit (Forum › Moderation › Board) is stored in forum_board; FORUM_TREE above is
// only the starting point until the first change. Every category keeps an "Others" sub-category, last.
function normalTree(tree) {
  return tree.map((c, i) => ({
    id: c.id, name: c.name, notice: c.notice || '', letter: String.fromCharCode(65 + i),
    forums: c.forums.map(f => ({ id: f.id, name: f.name, desc: 'desc' in f ? f.desc : FORUM_DESC[f.id] || '', locked: !!f.locked,
      subs: [...f.subs.filter(x => x !== 'Others'), 'Others'] })),
  }));
}
let BOARD_CACHE = null; // { tree, at }: a few seconds per Worker instance
async function forumTree(env, fresh = false) {
  if (!fresh && BOARD_CACHE && Date.now() - BOARD_CACHE.at < 10000) return BOARD_CACHE.tree;
  let saved = null;
  try { const row = await env.DB.prepare('SELECT tree FROM forum_board WHERE id = 1').first(); saved = row && JSON.parse(row.tree); } catch { /* table not yet migrated */ }
  const tree = normalTree(Array.isArray(saved) && saved.length ? saved : FORUM_TREE);
  BOARD_CACHE = { tree, at: Date.now() };
  return tree;
}
const treeForum = (tree, id) => tree.flatMap(c => c.forums).find(f => f.id === id) || null;
// A forum and sub-category from a request; a sub-category is matched without regard to case.
function forumPlace(tree, forum, sub) {
  const f = treeForum(tree, String(forum || '')) || fail(400, 'Choose a category.');
  const want = String(sub ?? '').trim().toLowerCase();
  const s = f.subs.find(x => x.toLowerCase() === want) || fail(400, `Choose a sub-category of ${f.name}.`);
  return { forum: f.id, sub: s };
}
// Older discussions may name a sub-category that is no longer listed: they show under "Others".
const shownSub = (tree, forum, sub) => { const f = treeForum(tree, forum); return !f || f.subs.includes(sub) ? sub : 'Others'; };
// Forum discussions also show in the home feed; this maps each forum to a feed discipline (FEED_DISCIPLINES).
const FORUM_FEED_DISCIPLINE = { electrical: 'Electrical', electronics: 'Electrical', communications: 'Electrical',
  mechanical: 'Mechanical', civil: 'Civil & Structural', architectural: 'Civil & Structural', student: 'Careers & Licensure',
  plumbing: 'Plumbing & Fire Protection', fire: 'Plumbing & Fire Protection', piping: 'Piping & Process', process: 'Piping & Process',
  ic: 'Instrumentation & Controls', bms: 'Instrumentation & Controls', construction: 'Construction & Project Management',
  tc: 'Construction & Project Management', pm: 'Construction & Project Management', careers: 'Careers & Licensure' };
const REPORT_REASONS = ['Incorrect or unsafe technical content', 'Confidential or proprietary information', 'Disrespectful behaviour', 'Spam or promotion', 'Not a real name or impersonation', 'Other'];
const isMod = user => user && (user.role === 'admin' || user.role === 'moderator');
// Reportable content: forum threads and replies, and home-feed posts and comments. Reports share one moderator queue.
const REPORT_TABLES = { thread: 'forum_threads', reply: 'forum_replies', post: 'feed_posts', comment: 'feed_comments' };
const newId = prefix => prefix + crypto.randomUUID().replace(/-/g, '').slice(0, 20);

async function forumRoute(req, env, path, method) {
  let m;
  if (path === '/api/forum' && method === 'GET') return json(await forumPayload(env, await currentUser(req, env)));
  if (path === '/api/forum/threads' && method === 'POST') return createThread(req, env);
  if ((m = path.match(/^\/api\/forum\/threads\/([\w-]{4,40})\/replies$/)) && method === 'POST') return createReply(req, env, m[1]);
  if ((m = path.match(/^\/api\/forum\/threads\/([\w-]{4,40})\/replies$/)) && method === 'GET') return json(await threadReplies(env, m[1], await currentUser(req, env)));
  if ((m = path.match(/^\/api\/forum\/threads\/([\w-]{4,40})\/accept$/)) && method === 'POST') return acceptReply(req, env, m[1]);
  if ((m = path.match(/^\/api\/forum\/threads\/([\w-]{4,40})\/close$/)) && method === 'POST') return closeThread(req, env, m[1]);
  if ((m = path.match(/^\/api\/forum\/threads\/([\w-]{4,40})\/move$/)) && method === 'POST') return moveThread(req, env, m[1]);
  if ((m = path.match(/^\/api\/forum\/threads\/([\w-]{4,40})\/pin$/)) && method === 'POST') return pinThread(req, env, m[1]);
  if ((m = path.match(/^\/api\/forum\/threads\/([\w-]{4,40})\/edit$/)) && method === 'POST') return retitleThread(req, env, m[1]);
  if (path === '/api/forum/bulk' && method === 'POST') return bulkThreads(req, env);
  if (path === '/api/forum/board' && method === 'POST') return boardOp(req, env);
  if (path === '/api/forum/modlog' && method === 'GET') return modLogList(req, env);
  if ((m = path.match(/^\/api\/forum\/threads\/([\w-]{4,40})\/view$/)) && method === 'POST') {
    await env.DB.prepare('UPDATE forum_threads SET views = views + 1 WHERE id = ? AND deleted = 0').bind(m[1]).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/forum\/threads\/([\w-]{4,40})$/)) && method === 'DELETE') return deletePost(req, env, 'thread', m[1]);
  if ((m = path.match(/^\/api\/forum\/replies\/([\w-]{4,40})$/)) && method === 'DELETE') return deletePost(req, env, 'reply', m[1]);
  if ((m = path.match(/^\/api\/forum\/replies\/([\w-]{4,40})\/vote$/)) && method === 'POST') return voteReply(req, env, m[1]);
  if (path === '/api/forum/reports' && method === 'POST') return createReport(req, env);
  if (path === '/api/forum/reports' && method === 'GET') return listReports(req, env);
  if ((m = path.match(/^\/api\/forum\/reports\/([\w-]{4,40})$/)) && method === 'POST') return resolveReport(req, env, m[1]);
  fail(404, 'Not found.');
}

function authorView(row, prefix = 'a_') {
  const id = row[prefix + 'id'];
  if (!row[prefix + 'username']) return { id, username: '', name: 'Former member', discipline: '', country: '', spec: '', years: '' };
  const p = parseProfile(row[prefix + 'profile']);
  return {
    id, username: row[prefix + 'username'], name: shownName(p, row[prefix + 'username']), discipline: p.discipline || '',
    country: p.country || '', spec: (p.expertise || []).join(', '), years: p.years ?? '', role: row[prefix + 'role'] || 'member',
  };
}

// The whole forum in one response. Fine while the community is small; paginate once it grows.
async function forumPayload(env, user) {
  const db = env.DB;
  const since = Date.now() - 2 * DAY;
  const [threads, replies, counts, mine] = await db.batch([
    // buzz: replies and Helpful votes from others in the last 48 hours; the Forum page lists high-buzz threads first.
    db.prepare(`SELECT t.*, u.id AS a_id, u.username AS a_username, u.profile AS a_profile, u.role AS a_role,
        (SELECT COUNT(*) FROM forum_replies r WHERE r.thread_id = t.id AND r.deleted = 0 AND r.created_at > ?1 AND r.author_id != t.author_id)
        + (SELECT COUNT(*) FROM forum_votes v JOIN forum_replies r ON r.id = v.reply_id
            WHERE r.thread_id = t.id AND r.deleted = 0 AND v.created_at > ?1 AND v.user_id != r.author_id) AS buzz
      FROM forum_threads t LEFT JOIN users u ON u.id = t.author_id WHERE t.deleted = 0 ORDER BY t.created_at DESC`).bind(since),
    db.prepare(`SELECT r.*, u.id AS a_id, u.username AS a_username, u.profile AS a_profile, u.role AS a_role
      FROM forum_replies r JOIN forum_threads t ON t.id = r.thread_id LEFT JOIN users u ON u.id = r.author_id
      WHERE r.deleted = 0 AND t.deleted = 0 ORDER BY r.created_at`),
    db.prepare('SELECT v.reply_id, COUNT(*) AS n FROM forum_votes v JOIN forum_replies r ON r.id = v.reply_id WHERE r.deleted = 0 GROUP BY v.reply_id'),
    db.prepare('SELECT v.reply_id FROM forum_votes v JOIN forum_replies r ON r.id = v.reply_id JOIN forum_threads t ON t.id = r.thread_id WHERE v.user_id = ? AND r.deleted = 0 AND t.deleted = 0').bind(user ? user.id : ''),
  ]);
  await freshMentions(env, [...threads.results, ...replies.results], ['body', 'text']);
  const tree = await forumTree(env);
  const helpful = Object.fromEntries(counts.results.map(r => [r.reply_id, r.n]));
  const byThread = {};
  for (const r of replies.results) {
    (byThread[r.thread_id] ||= []).push({ id: r.id, author: authorView({ ...r, a_id: r.author_id }), date: r.created_at, text: r.text, helpful: helpful[r.id] || 0 });
  }
  return {
    threads: threads.results.map(t => ({
      id: t.id, author: authorView({ ...t, a_id: t.author_id }), forum: t.forum, sub: shownSub(tree, t.forum, t.sub), title: t.title, body: t.body,
      standard: t.standard, tags: safeJsonArray(t.tags), stage: t.stage, jurisdiction: t.jurisdiction, params: t.params,
      closed: !!t.closed, accepted: t.accepted_reply_id || null, views: t.views, created: t.created_at, buzz: t.buzz || 0,
      pinned: t.pinned_at || 0,
    })),
    replies: byThread,
    myVotes: mine.results.map(r => r.reply_id),
    role: user ? user.role : 'guest',
    categories: tree,
    moderator: isMod(user),
  };
}
// One discussion's replies, for the forum cards in the feed.
async function threadReplies(env, threadId, user) {
  const db = env.DB, thread = await liveThread(env, threadId);
  const [rows, counts, mine] = await db.batch([
    db.prepare('SELECT id, author_id, text, created_at FROM forum_replies WHERE thread_id = ? AND deleted = 0 ORDER BY created_at LIMIT 300').bind(threadId),
    db.prepare('SELECT v.reply_id, COUNT(*) AS n FROM forum_votes v JOIN forum_replies r ON r.id = v.reply_id WHERE r.thread_id = ? AND r.deleted = 0 GROUP BY v.reply_id').bind(threadId),
    db.prepare('SELECT v.reply_id FROM forum_votes v JOIN forum_replies r ON r.id = v.reply_id WHERE r.thread_id = ? AND v.user_id = ?').bind(threadId, user ? user.id : ''),
  ]);
  await freshMentions(env, rows.results, ['text']);
  const helpful = Object.fromEntries(counts.results.map(r => [r.reply_id, r.n])), voted = new Set(mine.results.map(r => r.reply_id));
  return {
    closed: !!thread.closed, accepted: thread.accepted_reply_id || null, canReply: !!user && (!thread.closed || isMod(user)),
    replies: rows.results.map(r => ({ id: r.id, author: r.author_id, date: r.created_at, text: r.text,
      helpful: helpful[r.id] || 0, voted: voted.has(r.id), own: !!user && r.author_id === user.id })),
    authors: await feedAuthors(env, rows.results.map(r => r.author_id)),
  };
}
function safeJsonArray(text) { try { const v = JSON.parse(text); return Array.isArray(v) ? v : []; } catch { return []; } }

function text(v, min, max, label) {
  const s = String(v ?? '').trim();
  if (s.length < min) fail(400, `${label} is too short (at least ${min} characters).`);
  if (s.length > max) fail(400, `${label} is too long (at most ${max} characters).`);
  return s;
}

async function createThread(req, env) {
  const user = await requireUser(req, env);
  needName(user);
  const b = await readJson(req);
  // Same limits as a question asked on the home feed: details are optional.
  const title = text(b.title, 10, 150, 'The question');
  const { text: body, ids: mentioned } = await saveMentions(env, text(b.body, 0, 8000, 'The details'));
  const standard = text(b.standard, 0, 160, 'The code or standard'); // optional
  const tree = await forumTree(env);
  const { forum, sub } = forumPlace(tree, b.forum, b.sub);
  if (treeForum(tree, forum).locked && !isMod(user)) fail(403, 'Only moderators can start discussions in this category.');
  const tags = (Array.isArray(b.tags) ? b.tags : []).filter(t => typeof t === 'string').map(t => t.trim().toLowerCase().slice(0, 30)).filter(Boolean).slice(0, 5);
  await throttle(env, [[`thread:${user.id}`, 10, 3600000]]);
  await note(env, `thread:${user.id}`);
  const id = newId('t'), now = Date.now();
  await env.DB.prepare(`INSERT INTO forum_threads (id, author_id, forum, sub, title, body, standard, tags, stage, jurisdiction, params, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, user.id, forum, sub, title, body, standard, JSON.stringify(tags),
    String(b.stage || '').slice(0, 40), String(b.jurisdiction || '').trim().slice(0, 60), String(b.params || '').trim().slice(0, 300), now, now).run();
  // The discussion also appears in the home feed, and the author's connections are notified.
  await env.DB.prepare(`INSERT INTO feed_posts (id, author_id, kind, discipline, title, body, tag, thread_id, created_at, updated_at)
    VALUES (?, ?, 'forum', ?, ?, ?, '', ?, ?, ?)`).bind('f' + id, user.id, FORUM_FEED_DISCIPLINE[forum] || 'General Engineering', title, body.slice(0, 3000), id, now, now).run();
  await notifyConnections(env, user.id, 'forum_post', id, title);
  await notifyMentions(env, mentioned, user.id, 'discussion', 'thread:' + id, title);
  return json({ ...(await forumPayload(env, user)), created: id });
}

async function liveThread(env, id) {
  return (await env.DB.prepare('SELECT * FROM forum_threads WHERE id = ? AND deleted = 0').bind(id).first()) || fail(404, 'That discussion no longer exists.');
}

async function createReply(req, env, threadId) {
  const user = await requireUser(req, env);
  needName(user);
  const thread = await liveThread(env, threadId);
  if (thread.closed && !isMod(user)) fail(403, 'This discussion is closed.');
  const { text: body, ids: mentioned } = await saveMentions(env, text((await readJson(req)).text, 3, 8000, 'The response'));
  await throttle(env, [[`reply:${user.id}`, 30, 3600000]]);
  await note(env, `reply:${user.id}`);
  const id = newId('r'), now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO forum_replies (id, thread_id, author_id, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, threadId, user.id, body, now, now),
    env.DB.prepare('UPDATE forum_threads SET updated_at = ? WHERE id = ?').bind(now, threadId),
  ]);
  await notifyOwner(env, thread.author_id, 'forum_reply', user.id, threadId, body);
  await notifyMentions(env, mentioned, user.id, 'reply', 'thread:' + threadId, body, [thread.author_id]);
  // The feed's forum cards ask for just this discussion's replies (?view=thread); the Forum page gets the whole forum.
  if (new URL(req.url).searchParams.get('view') === 'thread') return json({ ...(await threadReplies(env, threadId, user)), created: id });
  return json({ ...(await forumPayload(env, user)), created: id });
}

async function voteReply(req, env, replyId) {
  const user = await requireUser(req, env);
  const reply = await env.DB.prepare('SELECT r.author_id, r.thread_id, r.text FROM forum_replies r JOIN forum_threads t ON t.id = r.thread_id WHERE r.id = ? AND r.deleted = 0 AND t.deleted = 0').bind(replyId).first();
  if (!reply) fail(404, 'That response no longer exists.');
  if (reply.author_id === user.id) fail(400, 'You cannot vote for your own response.');
  const { on } = await readJson(req);
  if (on) await env.DB.prepare('INSERT OR IGNORE INTO forum_votes (reply_id, user_id, created_at) VALUES (?, ?, ?)').bind(replyId, user.id, Date.now()).run();
  else await env.DB.prepare('DELETE FROM forum_votes WHERE reply_id = ? AND user_id = ?').bind(replyId, user.id).run();
  if (on) await notifyReaction(env, reply.author_id, 'forum_vote', user.id, reply.thread_id, reply.text);
  else await unnotify(env, reply.author_id, 'forum_vote', user.id, reply.thread_id);
  return json(await forumPayload(env, user));
}

async function acceptReply(req, env, threadId) {
  const user = await requireUser(req, env);
  const thread = await liveThread(env, threadId);
  if (thread.author_id !== user.id && !isMod(user)) fail(403, 'Only the person who asked, or a moderator, can choose the accepted solution.');
  const { replyId } = await readJson(req);
  if (replyId) {
    const ok = await env.DB.prepare('SELECT 1 FROM forum_replies WHERE id = ? AND thread_id = ? AND deleted = 0').bind(replyId, threadId).first();
    if (!ok) fail(400, 'That response is not part of this discussion.');
  }
  await env.DB.prepare('UPDATE forum_threads SET accepted_reply_id = ?, updated_at = ? WHERE id = ?').bind(replyId || null, Date.now(), threadId).run();
  return json(await forumPayload(env, user));
}

// ---------------------------------------------------------------- forum moderation
// Admins and moderators maintain the board: categories and sub-categories (boardOp), and discussions: close, pin,
// move, rename, delete, one at a time or in bulk. Every action is written to forum_modlog (Moderation › Log).
async function requireMod(req, env) {
  const user = await requireUser(req, env);
  if (!isMod(user)) fail(403, 'Admins and moderators only.');
  return user;
}
const modLog = (env, user, action, target, detail = '') => env.DB.prepare(
  'INSERT INTO forum_modlog (id, actor_id, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
  .bind(newId('m'), user.id, action, String(target || '').slice(0, 200), String(detail || '').slice(0, 300), Date.now());
const placeName = (tree, forum, sub) => `${treeForum(tree, forum)?.name || forum} › ${sub}`;

async function closeThread(req, env, threadId) {
  const user = await requireMod(req, env);
  const thread = await liveThread(env, threadId);
  const { closed } = await readJson(req);
  await env.DB.batch([
    env.DB.prepare('UPDATE forum_threads SET closed = ?, updated_at = ? WHERE id = ?').bind(closed ? 1 : 0, Date.now(), threadId),
    modLog(env, user, closed ? 'Closed' : 'Reopened', thread.title),
  ]);
  return json(await forumPayload(env, user));
}

async function pinThread(req, env, threadId) {
  const user = await requireMod(req, env);
  const thread = await liveThread(env, threadId);
  const { pinned } = await readJson(req);
  await env.DB.batch([
    env.DB.prepare('UPDATE forum_threads SET pinned_at = ? WHERE id = ?').bind(pinned ? Date.now() : null, threadId),
    modLog(env, user, pinned ? 'Pinned' : 'Unpinned', thread.title),
  ]);
  return json(await forumPayload(env, user));
}

// Moderators correct a discussion's title; its home-feed card follows.
async function retitleThread(req, env, threadId) {
  const user = await requireMod(req, env);
  const thread = await liveThread(env, threadId);
  const title = text((await readJson(req)).title, 10, 150, 'The title');
  if (title === thread.title) fail(400, 'The title is unchanged.');
  await env.DB.batch([
    env.DB.prepare('UPDATE forum_threads SET title = ?, updated_at = ? WHERE id = ?').bind(title, Date.now(), threadId),
    env.DB.prepare('UPDATE feed_posts SET title = ? WHERE thread_id = ?').bind(title, threadId),
    modLog(env, user, 'Renamed', title, 'was: ' + thread.title),
  ]);
  return json(await forumPayload(env, user));
}

// Moderators move a discussion to another category or sub-category. Its card in the home feed follows it
// (the feed discipline comes from the forum, FORUM_FEED_DISCIPLINE).
async function moveThread(req, env, threadId) {
  const user = await requireMod(req, env);
  const thread = await liveThread(env, threadId);
  const b = await readJson(req), tree = await forumTree(env);
  const { forum, sub } = forumPlace(tree, b.forum, b.sub);
  if (forum === thread.forum && sub === thread.sub) fail(400, 'The discussion is already there.');
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('UPDATE forum_threads SET forum = ?, sub = ?, updated_at = ? WHERE id = ?').bind(forum, sub, now, threadId),
    env.DB.prepare('UPDATE feed_posts SET discipline = ? WHERE thread_id = ?').bind(FORUM_FEED_DISCIPLINE[forum] || 'General Engineering', threadId),
    modLog(env, user, 'Moved', thread.title, 'to ' + placeName(tree, forum, sub)),
  ]);
  return json(await forumPayload(env, user));
}

// Several discussions at once (Select on a discussion list): close, reopen, pin, unpin, move or delete.
async function bulkThreads(req, env) {
  const user = await requireMod(req, env);
  const b = await readJson(req);
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).filter(x => typeof x === 'string' && /^[\w-]{4,40}$/.test(x)))].slice(0, 200);
  if (!ids.length) fail(400, 'Select at least one discussion.');
  const db = env.DB, list = JSON.stringify(ids), now = Date.now(), live = 'id IN (SELECT value FROM json_each(?1)) AND deleted = 0';
  const found = (await db.prepare(`SELECT COUNT(*) AS n FROM forum_threads WHERE ${live}`).bind(list).first()).n;
  if (!found) fail(404, 'Those discussions no longer exist.');
  const n = `${found} ${found === 1 ? 'discussion' : 'discussions'}`, stmts = [];
  switch (b.action) {
    case 'close': case 'reopen':
      stmts.push(db.prepare(`UPDATE forum_threads SET closed = ?2, updated_at = ?3 WHERE ${live}`).bind(list, b.action === 'close' ? 1 : 0, now));
      stmts.push(modLog(env, user, b.action === 'close' ? 'Closed' : 'Reopened', n)); break;
    case 'pin': case 'unpin':
      stmts.push(db.prepare(`UPDATE forum_threads SET pinned_at = ?2 WHERE ${live}`).bind(list, b.action === 'pin' ? now : null));
      stmts.push(modLog(env, user, b.action === 'pin' ? 'Pinned' : 'Unpinned', n)); break;
    case 'move': {
      const tree = await forumTree(env), { forum, sub } = forumPlace(tree, b.forum, b.sub);
      stmts.push(db.prepare(`UPDATE forum_threads SET forum = ?2, sub = ?3, updated_at = ?4 WHERE ${live}`).bind(list, forum, sub, now));
      stmts.push(db.prepare('UPDATE feed_posts SET discipline = ?2 WHERE thread_id IN (SELECT value FROM json_each(?1))').bind(list, FORUM_FEED_DISCIPLINE[forum] || 'General Engineering'));
      stmts.push(modLog(env, user, 'Moved', n, 'to ' + placeName(tree, forum, sub))); break;
    }
    case 'delete':
      stmts.push(db.prepare('UPDATE feed_posts SET deleted = 1, deleted_by = ?2, updated_at = ?3 WHERE thread_id IN (SELECT value FROM json_each(?1)) AND deleted = 0').bind(list, user.id, now));
      stmts.push(db.prepare("UPDATE forum_reports SET status = 'removed', resolved_by = ?2, resolved_at = ?3 WHERE target_type = 'thread' AND target_id IN (SELECT value FROM json_each(?1)) AND status = 'open'").bind(list, user.id, now));
      stmts.push(db.prepare(`UPDATE forum_threads SET deleted = 1, deleted_by = ?2, updated_at = ?3 WHERE ${live}`).bind(list, user.id, now));
      stmts.push(modLog(env, user, 'Deleted', n)); break;
    default: fail(400, 'Unknown action.');
  }
  await db.batch(stmts);
  return json(await forumPayload(env, user));
}

// The board: groups (A. Student...), their categories and each category's sub-categories. One change per request.
// Renaming or removing a sub-category, or removing a category, moves its discussions in the same batch.
const BOARD_LIMITS = { groups: 26, forums: 40, subs: 40 };
async function boardOp(req, env) {
  const user = await requireMod(req, env);
  const b = await readJson(req), db = env.DB;
  const tree = structuredClone(await forumTree(env, true)), stmts = [];
  const group = id => tree.find(c => c.id === id) || fail(404, 'That group no longer exists. Reload the page.');
  const forum = id => treeForum(tree, id) || fail(404, 'That category no longer exists. Reload the page.');
  const groupOf = id => tree.find(c => c.forums.some(f => f.id === id));
  const name = (v, label, max = 80) => text(v, 2, max, label).replace(/\s+/g, ' ');
  const shift = (arr, i, dir) => { const j = i + (Number(dir) < 0 ? -1 : 1); if (i < 0 || j < 0 || j >= arr.length) fail(400, 'It cannot move further.'); [arr[i], arr[j]] = [arr[j], arr[i]]; };
  // Ids are lowercase letters only: they become addresses (/forums-<id>-<sub-category>).
  const newKey = n => {
    const used = new Set(tree.flatMap(c => [c.id, ...c.forums.map(f => f.id)]).concat(['all', 'categories']));
    const base = n.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '').slice(0, 20) || 'forum';
    let k = base, i = 0;
    while (used.has(k)) { i++; k = base + String.fromCharCode(97 + ((i - 1) % 26)).repeat(Math.ceil(i / 26)); }
    return k;
  };
  const subName = (f, v, except = '') => {
    const n = name(v, 'The sub-category name', 60);
    if (n.toLowerCase() === 'others' || f.subs.some(x => x !== except && x.toLowerCase() === n.toLowerCase())) fail(400, `${f.name} already has “${n}”.`);
    return n;
  };
  const realSub = (f, s) => f.subs.includes(s) && s !== 'Others' ? s : fail(400, s === 'Others' ? '“Others” is always kept.' : 'That sub-category no longer exists.');
  const threadsTo = (fromForum, fromSub, toForum, toSub) => {
    const where = fromSub == null ? 'forum = ?1' : 'forum = ?1 AND sub = ?2';
    if (toForum !== fromForum) stmts.push(db.prepare(`UPDATE feed_posts SET discipline = ?3 WHERE thread_id IN (SELECT id FROM forum_threads WHERE ${where})`)
      .bind(fromForum, fromSub ?? '', FORUM_FEED_DISCIPLINE[toForum] || 'General Engineering'));
    stmts.push(db.prepare(`UPDATE forum_threads SET forum = ?3, sub = ?4 WHERE ${where}`).bind(fromForum, fromSub ?? '', toForum, toSub));
  };
  let action, target, detail = '';
  switch (b.op) {
    case 'group.add': {
      if (tree.length >= BOARD_LIMITS.groups) fail(400, `The board has at most ${BOARD_LIMITS.groups} groups.`);
      const n = name(b.name, 'The group name');
      tree.push({ id: newKey(n), name: n, notice: '', forums: [] });
      [action, target] = ['Added group', n]; break;
    }
    case 'group.edit': {
      const g = group(b.group), n = name(b.name, 'The group name');
      g.notice = text(b.notice, 0, 300, 'The notice');
      [action, target, detail] = ['Edited group', n, g.name !== n ? 'was: ' + g.name : ''];
      g.name = n; break;
    }
    case 'group.move': { const i = tree.findIndex(c => c.id === b.group); shift(tree, i, b.dir); [action, target] = ['Reordered groups', tree[i + (b.dir < 0 ? -1 : 1)].name]; break; }
    case 'group.delete': {
      const g = group(b.group);
      if (g.forums.length) fail(400, 'Move or delete its categories first.');
      tree.splice(tree.indexOf(g), 1);
      [action, target] = ['Deleted group', g.name]; break;
    }
    case 'forum.add': {
      const g = group(b.group), n = name(b.name, 'The category name');
      if (tree.flatMap(c => c.forums).length >= BOARD_LIMITS.forums) fail(400, `The board has at most ${BOARD_LIMITS.forums} categories.`);
      g.forums.push({ id: newKey(n), name: n, desc: text(b.desc, 0, 200, 'The description'), locked: false, subs: ['Others'] });
      [action, target, detail] = ['Added category', n, 'in ' + g.name]; break;
    }
    case 'forum.edit': {
      const f = forum(b.forum), n = name(b.name, 'The category name'), from = groupOf(f.id), to = b.group ? group(b.group) : from;
      [action, target, detail] = ['Edited category', n, [f.name !== n && 'was: ' + f.name, !!b.locked !== f.locked && (b.locked ? 'locked' : 'unlocked'), to !== from && 'moved to ' + to.name].filter(Boolean).join(', ')];
      Object.assign(f, { name: n, desc: text(b.desc, 0, 200, 'The description'), locked: !!b.locked });
      if (to !== from) { from.forums.splice(from.forums.indexOf(f), 1); to.forums.push(f); }
      break;
    }
    case 'forum.move': { const g = groupOf(b.forum) || forum(b.forum); const i = g.forums.findIndex(f => f.id === b.forum); shift(g.forums, i, b.dir); [action, target] = ['Reordered categories', g.forums[i + (b.dir < 0 ? -1 : 1)].name]; break; }
    case 'forum.delete': {
      const f = forum(b.forum), g = groupOf(f.id);
      if (tree.flatMap(c => c.forums).length === 1) fail(400, 'The board needs at least one category.');
      if (b.to === f.id) fail(400, 'Choose another category for its discussions.');
      const to = forumPlace(tree, b.to, b.toSub);
      threadsTo(f.id, null, to.forum, to.sub);
      g.forums.splice(g.forums.indexOf(f), 1);
      [action, target, detail] = ['Deleted category', f.name, 'discussions moved to ' + placeName(tree, to.forum, to.sub)]; break;
    }
    case 'sub.add': {
      const f = forum(b.forum), n = subName(f, b.name);
      if (f.subs.length >= BOARD_LIMITS.subs) fail(400, `A category has at most ${BOARD_LIMITS.subs} sub-categories.`);
      f.subs.splice(f.subs.length - 1, 0, n);
      [action, target] = ['Added sub-category', placeName(tree, f.id, n)]; break;
    }
    case 'sub.rename': {
      const f = forum(b.forum), old = realSub(f, b.sub), n = subName(f, b.name, old);
      f.subs[f.subs.indexOf(old)] = n;
      threadsTo(f.id, old, f.id, n);
      [action, target, detail] = ['Renamed sub-category', placeName(tree, f.id, n), 'was: ' + old]; break;
    }
    case 'sub.move': {
      const f = forum(b.forum), list = f.subs.slice(0, -1), i = list.indexOf(realSub(f, b.sub));
      shift(list, i, b.dir); f.subs = [...list, 'Others'];
      [action, target] = ['Reordered sub-categories', f.name]; break;
    }
    case 'sub.delete': {
      const f = forum(b.forum), old = realSub(f, b.sub), to = f.subs.includes(b.to) && b.to !== old ? b.to : 'Others';
      f.subs.splice(f.subs.indexOf(old), 1);
      threadsTo(f.id, old, f.id, to);
      [action, target, detail] = ['Deleted sub-category', placeName(tree, f.id, old), 'discussions moved to ' + to]; break;
    }
    default: fail(400, 'Unknown change.');
  }
  const saved = tree.map(({ letter, ...c }) => c);
  stmts.push(db.prepare(`INSERT INTO forum_board (id, tree, updated_at, updated_by) VALUES (1, ?1, ?2, ?3)
    ON CONFLICT(id) DO UPDATE SET tree = ?1, updated_at = ?2, updated_by = ?3`).bind(JSON.stringify(saved), Date.now(), user.id));
  stmts.push(modLog(env, user, action, target, detail));
  await db.batch(stmts);
  BOARD_CACHE = null;
  return json(await forumPayload(env, user));
}

async function modLogList(req, env) {
  await requireMod(req, env);
  const rows = await env.DB.prepare(`SELECT l.*, u.username FROM forum_modlog l LEFT JOIN users u ON u.id = l.actor_id
    ORDER BY l.created_at DESC LIMIT 200`).all();
  return json({ log: rows.results.map(r => ({ id: r.id, by: r.username || 'former member', action: r.action, target: r.target, detail: r.detail, date: r.created_at })) });
}

async function deletePost(req, env, type, id) {
  const user = await requireUser(req, env);
  const table = type === 'thread' ? 'forum_threads' : 'forum_replies';
  const row = await env.DB.prepare(`SELECT author_id, ${type === 'thread' ? 'title' : 'text'} AS label FROM ${table} WHERE id = ? AND deleted = 0`).bind(id).first();
  if (!row) fail(404, 'That post no longer exists.');
  if (row.author_id !== user.id && !isMod(user)) fail(403, 'You can only delete your own posts.');
  const now = Date.now(), stmts = [env.DB.prepare(`UPDATE ${table} SET deleted = 1, deleted_by = ?, updated_at = ? WHERE id = ?`).bind(user.id, now, id)];
  if (type === 'reply') stmts.push(env.DB.prepare('UPDATE forum_threads SET accepted_reply_id = NULL WHERE accepted_reply_id = ?').bind(id));
  else stmts.push(env.DB.prepare('UPDATE feed_posts SET deleted = 1, deleted_by = ?, updated_at = ? WHERE thread_id = ? AND deleted = 0').bind(user.id, now, id));
  // Reports about removed content are settled automatically.
  stmts.push(env.DB.prepare("UPDATE forum_reports SET status = 'removed', resolved_by = ?, resolved_at = ? WHERE target_type = ? AND target_id = ? AND status = 'open'").bind(user.id, now, type, id));
  if (row.author_id !== user.id) stmts.push(modLog(env, user, type === 'thread' ? 'Deleted' : 'Deleted reply', String(row.label || '').slice(0, 120)));
  await env.DB.batch(stmts);
  return json(await forumPayload(env, user));
}

async function createReport(req, env) {
  const user = await requireUser(req, env);
  const b = await readJson(req);
  const type = Object.hasOwn(REPORT_TABLES, b.targetType) ? b.targetType : fail(400, 'Unknown content.');
  const targetId = String(b.targetId || '');
  const table = REPORT_TABLES[type];
  if (!/^[\w-]{4,40}$/.test(targetId) || !(await env.DB.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND deleted = 0`).bind(targetId).first())) fail(404, 'That post no longer exists.');
  const reason = REPORT_REASONS.includes(b.reason) ? b.reason : 'Other';
  await throttle(env, [[`report:${user.id}`, 20, DAY]]);
  await note(env, `report:${user.id}`);
  await env.DB.prepare('INSERT INTO forum_reports (id, reporter_id, target_type, target_id, label, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(newId('p'), user.id, type, targetId, String(b.label || '').slice(0, 200), reason, String(b.note || '').trim().slice(0, 800), Date.now()).run();
  return json({ ok: true });
}

async function listReports(req, env) {
  const user = await requireUser(req, env);
  if (!isMod(user)) fail(403, 'Moderators only.');
  const rows = await env.DB.prepare(`SELECT p.*, u.username AS reporter,
      COALESCE(t.title, rt.title, fp.title) AS thread_title, COALESCE(t.id, rr.thread_id) AS thread_id,
      COALESCE(t.body, rr.text, fp.body, fc.body) AS excerpt
    FROM forum_reports p LEFT JOIN users u ON u.id = p.reporter_id
    LEFT JOIN forum_threads t ON p.target_type = 'thread' AND t.id = p.target_id
    LEFT JOIN forum_replies rr ON p.target_type = 'reply' AND rr.id = p.target_id
    LEFT JOIN forum_threads rt ON rt.id = rr.thread_id
    LEFT JOIN feed_posts fp ON p.target_type = 'post' AND fp.id = p.target_id
    LEFT JOIN feed_comments fc ON p.target_type = 'comment' AND fc.id = p.target_id
    WHERE p.status = 'open' ORDER BY p.created_at DESC LIMIT 200`).all();
  return json({
    reports: rows.results.map(r => ({
      id: r.id, targetType: r.target_type, targetId: r.target_id, label: r.label, reason: r.reason, note: r.note,
      reporter: r.reporter || 'former member', created: r.created_at, threadId: r.thread_id, threadTitle: r.thread_title || '',
      excerpt: String(r.excerpt || '').slice(0, 300),
    })),
  });
}

async function resolveReport(req, env, reportId) {
  const user = await requireUser(req, env);
  if (!isMod(user)) fail(403, 'Moderators only.');
  const report = await env.DB.prepare("SELECT * FROM forum_reports WHERE id = ? AND status = 'open'").bind(reportId).first();
  if (!report) fail(404, 'That report was already handled.');
  const { action } = await readJson(req);
  const now = Date.now();
  if (action === 'remove') {
    const table = REPORT_TABLES[report.target_type] || fail(400, 'Unknown content.');
    const stmts = [
      env.DB.prepare(`UPDATE ${table} SET deleted = 1, deleted_by = ?, updated_at = ? WHERE id = ?`).bind(user.id, now, report.target_id),
      env.DB.prepare("UPDATE forum_reports SET status = 'removed', resolved_by = ?, resolved_at = ? WHERE target_type = ? AND target_id = ? AND status = 'open'").bind(user.id, now, report.target_type, report.target_id),
    ];
    if (report.target_type === 'reply') stmts.push(env.DB.prepare('UPDATE forum_threads SET accepted_reply_id = NULL WHERE accepted_reply_id = ?').bind(report.target_id));
    if (report.target_type === 'thread') stmts.push(env.DB.prepare('UPDATE feed_posts SET deleted = 1, deleted_by = ?, updated_at = ? WHERE thread_id = ? AND deleted = 0').bind(user.id, now, report.target_id));
    if (report.target_type === 'post') stmts.push(env.DB.prepare(`UPDATE forum_threads SET deleted = 1, deleted_by = ?, updated_at = ?
      WHERE id = (SELECT thread_id FROM feed_posts WHERE id = ?) AND deleted = 0`).bind(user.id, now, report.target_id));
    stmts.push(modLog(env, user, 'Removed reported ' + report.target_type, report.label || report.target_id, report.reason));
    await env.DB.batch(stmts);
  } else if (action === 'dismiss') {
    await env.DB.batch([
      env.DB.prepare("UPDATE forum_reports SET status = 'dismissed', resolved_by = ?, resolved_at = ? WHERE id = ?").bind(user.id, now, reportId),
      modLog(env, user, 'Dismissed report', report.label || report.target_id, report.reason),
    ]);
  } else fail(400, 'Unknown action.');
  return json({ ok: true });
}

// ---------------------------------------------------------------- members chat
// Members only, for reading and writing. Clients poll GET /api/chat?room=..&since=.. while the panel is open:
// the first call returns the latest 100 messages, later calls only rows created or deleted after `since`.

const CHAT_ROOMS = new Set(['general', 'electrical', 'mechanical', 'civil', 'plumbing', 'fire', 'exams']);

function chatView(row, me) {
  const a = authorView(row);
  return {
    id: row.id, room: row.room, body: row.deleted ? '' : row.body, deleted: !!row.deleted, created: row.created_at, updated: row.updated_at,
    author: { username: a.username, name: a.name, role: a.role || 'member' }, own: row.author_id === me.id,
  };
}

const CHAT_SELECT = `SELECT c.*, u.id AS a_id, u.username AS a_username, u.profile AS a_profile, u.role AS a_role
  FROM chat_messages c LEFT JOIN users u ON u.id = c.author_id`;

async function chatRoute(req, env, path, method) {
  const user = await currentUser(req, env);
  if (!user) fail(401, 'Log in to use Members Chat.');
  let m;
  if (path === '/api/chat' && method === 'GET') {
    const url = new URL(req.url), room = url.searchParams.get('room') || 'general';
    if (!CHAT_ROOMS.has(room)) fail(400, 'Unknown chat room.');
    const since = Number(url.searchParams.get('since')) || 0;
    const now = Date.now(); // taken before the query, so nothing written meanwhile is skipped by the next poll
    const rows = since > 0
      ? await env.DB.prepare(`${CHAT_SELECT} WHERE c.room = ? AND c.updated_at >= ? ORDER BY c.created_at LIMIT 200`).bind(room, since).all()
      : await env.DB.prepare(`SELECT * FROM (${CHAT_SELECT} WHERE c.room = ? AND c.deleted = 0 ORDER BY c.created_at DESC LIMIT 100) ORDER BY created_at`).bind(room).all();
    return json({ room, messages: rows.results.map(r => chatView(r, user)), role: user.role, now });
  }
  if (path === '/api/chat' && method === 'POST') {
    const b = await readJson(req);
    const room = String(b.room || '');
    if (!CHAT_ROOMS.has(room)) fail(400, 'Unknown chat room.');
    const body = text(b.body, 1, 1000, 'The message');
    await throttle(env, [[`chat-min:${user.id}`, 10, 60000], [`chat-day:${user.id}`, 500, 86400000]]);
    await note(env, `chat-min:${user.id}`);
    await note(env, `chat-day:${user.id}`);
    const id = newId('m'), now = Date.now();
    await env.DB.prepare('INSERT INTO chat_messages (id, room, author_id, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, room, user.id, body, now, now).run();
    const row = await env.DB.prepare(`${CHAT_SELECT} WHERE c.id = ?`).bind(id).first();
    return json({ message: chatView(row, user) });
  }
  if ((m = path.match(/^\/api\/chat\/([\w-]{4,40})$/)) && method === 'DELETE') {
    const msg = await env.DB.prepare('SELECT * FROM chat_messages WHERE id = ? AND deleted = 0').bind(m[1]).first();
    if (!msg) fail(404, 'That message was already deleted.');
    if (msg.author_id !== user.id && !isMod(user)) fail(403, 'You can only delete your own messages.');
    await env.DB.prepare('UPDATE chat_messages SET deleted = 1, deleted_by = ?, updated_at = ? WHERE id = ?').bind(user.id, Date.now(), msg.id).run();
    return json({ ok: true });
  }
  fail(404, 'Not found.');
}

// ---------------------------------------------------------------- direct messages
// Private one-to-one conversations (the Messenger-style chat). Members only. Only the two people in a thread
// can read it. Clients poll while the panel is open: GET /api/dm/threads?since=.. for the inbox and
// GET /api/dm/threads/:id?since=.. for an open conversation; both return only what changed after `since`.

const DM_PAGE = 40;
// The member is in thread t: one of the pair, or a member of the group. Bind the member's id as ?1.
const DM_MINE = '(t.user_a = ?1 OR t.user_b = ?1 OR t.id IN (SELECT thread_id FROM dm_members WHERE user_id = ?1))';
const DM_GROUP_MAX = 100;   // the most for any plan; each group's own limit: groupMax
const DM_PIN_MAX = 10; // pinned chats per member
const DM_MEMBER = 'id, username, role, profile, created_at, google_sub';

function dmPerson(row) {
  if (!row) return { id: '', username: 'deleted member', title: '', photo: '', gone: true };
  const p = publicMember(row);
  return { id: row.id, username: row.username, name: p.name, role: row.role, title: p.title || p.jobRole || '', discipline: p.discipline, photo: p.photo };
}
const dmMessage = (r, me, rx, rp) => ({
  id: r.id, threadId: r.thread_id, mine: r.sender_id === me.id, sender: r.sender_id, body: r.deleted ? '' : r.body,
  deleted: !!r.deleted, edited: !r.deleted && !!r.edited_at, created: r.created_at, updated: r.updated_at, reactions: r.deleted ? [] : (rx && rx[r.id]) || [],
  notice: r.media_kind === 'notice',
  pinned: !r.deleted && !!r.pinned_at,
  forwarded: !r.deleted && !!r.forwarded,
  media: r.deleted || !r.media_id ? null : { id: r.media_id, kind: r.media_kind, w: r.media_w || 0, h: r.media_h || 0, d: r.media_d || 0,
    ...(r.media_kind === 'file' ? { name: r.media_name || 'file', size: r.media_size || 0 } : {}) },
  reply: r.deleted || !r.reply_to ? null : (rp && rp[r.reply_to]) || { id: r.reply_to, gone: true },
});
// The messages that some of these rows reply to, as a short quote: who wrote it, the start of the text, or the kind of
// attachment. A removed original shows as "Message removed".
async function dmRepliesFor(env, rows) {
  const ids = [...new Set(rows.filter(r => r.reply_to && !r.deleted).map(r => r.reply_to))].slice(0, 100);
  if (!ids.length) return {};
  const got = (await env.DB.prepare(`SELECT id, sender_id, body, deleted, media_kind FROM dm_messages WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results;
  const out = {};
  for (const r of got) out[r.id] = dmReplyOf(r);
  return out;
}
const dmReplyOf = r => ({ id: r.id, sender: r.sender_id, deleted: !!r.deleted, body: r.deleted ? '' : clip(r.body, 140), media: r.deleted ? '' : r.media_kind || '' });
// Reactions on the listed messages of one thread: { messageId: [{ e, n, mine, who: [ids] }] }.
async function dmReactionsFor(env, threadId, list, me) {
  if (!list.length) return {};
  const from = Math.min(...list.map(r => r.created_at));
  const rows = await env.DB.prepare(`SELECT x.message_id, x.emoji, x.user_id FROM dm_reactions x
    WHERE x.message_id IN (SELECT id FROM dm_messages WHERE thread_id = ? AND created_at >= ?) ORDER BY x.created_at`).bind(threadId, from).all();
  const out = {};
  for (const r of rows.results) {
    const arr = out[r.message_id] || (out[r.message_id] = []);
    let g = arr.find(x => x.e === r.emoji);
    if (!g) arr.push(g = { e: r.emoji, n: 0, mine: false, who: [] });
    g.n++; g.who.push(r.user_id); if (r.user_id === me.id) g.mine = true;
  }
  return out;
}
const dmPair = (x, y) => (x < y ? [x, y] : [y, x]);

// Pinned messages of a conversation (newest pin first) and who else is typing in it right now.
const DM_PINS_MAX = 20, DM_TYPING_MS = 6000;
const dmPinsTypingStmts = (env, t, user) => [
  env.DB.prepare(`SELECT id, sender_id, body, media_kind, pinned_at, pinned_by FROM dm_messages
    WHERE thread_id = ? AND pinned_at > 0 AND deleted = 0 ORDER BY pinned_at DESC LIMIT ${DM_PINS_MAX}`).bind(t.id),
  env.DB.prepare('SELECT user_id FROM dm_typing WHERE thread_id = ? AND user_id <> ? AND at > ?').bind(t.id, user.id, Date.now() - DM_TYPING_MS),
];
async function dmPinsTyping(env, t, user) {
  return dmPinsTypingView(...(await env.DB.batch(dmPinsTypingStmts(env, t, user))));
}
function dmPinsTypingView(pins, typing) {
  return {
    pins: pins.results.map(r => ({ id: r.id, sender: r.sender_id, body: clip(r.body, 160), media: r.media_kind || '', at: r.pinned_at, by: r.pinned_by })),
    typing: typing.results.map(r => r.user_id),
  };
}

async function dmThreadFor(env, user, id) {
  const t = await env.DB.prepare('SELECT * FROM dm_threads WHERE id = ?').bind(id).first();
  if (t && t.is_group) {
    if (!(await env.DB.prepare('SELECT 1 FROM dm_members WHERE thread_id = ? AND user_id = ?').bind(t.id, user.id).first())) fail(404, 'Conversation not found.');
    return t;
  }
  if (!t || (t.user_a !== user.id && t.user_b !== user.id)) fail(404, 'Conversation not found.');
  return t;
}
// The group's admin: its creator while they are a member, otherwise the longest-standing member (members are listed in
// the order they joined). The admin decides whether everyone can add people.
const dmGroupAdmin = (t, members) => (members.some(p => p.id === t.created_by) ? t.created_by : (members[0] || {}).id || '');
// A group as the client sees it in place of the other person: its name and its members.
function dmGroupWith(t, members) {
  const first = members.map(p => String(p.name || p.username).replace(/^Engr\.\s+/, '').split(' ')[0]);
  return { group: true, id: t.id, username: '', name: t.name || first.slice(0, 3).join(', ') + (first.length > 3 ? ` +${first.length - 3}` : ''),
    title: `${members.length} members`, discipline: '', photo: '', members, createdBy: t.created_by || '',
    admin: dmGroupAdmin(t, members), membersCanAdd: !!t.members_can_add };
}
const dmGroupMembersStmt = (env, ids) => env.DB.prepare(`SELECT m.thread_id, ${DM_MEMBER.split(', ').map(c => 'u.' + c).join(', ')} FROM dm_members m JOIN users u ON u.id = m.user_id
    WHERE u.status = 'active' AND m.thread_id IN (${ids.map(() => '?').join(',')}) ORDER BY m.joined_at`).bind(...ids);
function dmGroupMembersOf(rows) {
  const out = {};
  for (const r of rows) (out[r.thread_id] = out[r.thread_id] || []).push(dmPerson(r));
  return out;
}
async function dmGroupMembers(env, ids) {
  if (!ids.length) return {};
  return dmGroupMembersOf((await dmGroupMembersStmt(env, ids).all()).results);
}
async function dmGroupView(env, t) {
  return dmGroupWith(t, (await dmGroupMembers(env, [t.id]))[t.id] || []);
}
// Usernames among the member's connections (only connections can be added to a group).
async function dmConnectionsByName(env, user, names) {
  if (!names.length) return [];
  const rows = await env.DB.prepare(`SELECT ${DM_MEMBER} FROM users WHERE status = 'active' AND username IN (${names.map(() => '?').join(',')})
    AND id IN (SELECT CASE WHEN user_a = ? THEN user_b ELSE user_a END FROM connections WHERE (user_a = ? OR user_b = ?) AND status = 'accepted')`)
    .bind(...names, user.id, user.id, user.id).all();
  return rows.results;
}
const dmNames = list => [...new Set((Array.isArray(list) ? list : []).map(x => String(x).trim().toLowerCase()).filter(x => /^[a-z0-9_]{3,20}$/.test(x)))].slice(0, DM_GROUP_MAX);
const dmMarkReadStmt = (env, threadId, userId, at) => env.DB.prepare(`INSERT INTO dm_reads (thread_id, user_id, last_read_at) VALUES (?, ?, ?)
    ON CONFLICT (thread_id, user_id) DO UPDATE SET last_read_at = MAX(last_read_at, excluded.last_read_at)`).bind(threadId, userId, at);
async function dmMarkRead(env, threadId, userId, at) {
  await dmMarkReadStmt(env, threadId, userId, at).run();
}

// The inbox: every conversation with the other member, the last message, and how many are unread.
async function dmInbox(env, user, since) {
  const rows = await env.DB.prepare(`
    SELECT t.id, t.last_message_at, t.created_at, t.is_group, t.name, t.created_by, t.members_can_add,
      CASE WHEN t.user_a = ?1 THEN t.user_b ELSE t.user_a END AS other_id,
      (SELECT last_read_at FROM dm_reads r WHERE r.thread_id = t.id AND r.user_id = ?1) AS my_read,
      (SELECT MAX(last_read_at) FROM dm_reads r WHERE r.thread_id = t.id AND r.user_id <> ?1) AS their_read,
      (SELECT pinned_at FROM dm_thread_pins p WHERE p.thread_id = t.id AND p.user_id = ?1) AS pinned_at,
      (SELECT COUNT(*) FROM dm_messages m WHERE m.thread_id = t.id AND m.sender_id <> ?1 AND m.deleted = 0
         AND m.created_at > COALESCE((SELECT last_read_at FROM dm_reads r WHERE r.thread_id = t.id AND r.user_id = ?1), 0)) AS unread
    FROM dm_threads t
    WHERE ${DM_MINE} AND t.last_message_at >= ?2
      AND (NOT EXISTS (SELECT 1 FROM dm_cleared c WHERE c.thread_id = t.id AND c.user_id = ?1)
        OR EXISTS (SELECT 1 FROM dm_messages mm WHERE mm.thread_id = t.id
          AND mm.created_at > (SELECT cleared_at FROM dm_cleared c WHERE c.thread_id = t.id AND c.user_id = ?1)))
    ORDER BY pinned_at IS NULL, t.last_message_at DESC LIMIT 100`).bind(user.id, since).all();
  const list = rows.results;
  if (!list.length) return [];
  const ids = list.map(r => r.id), others = [...new Set(list.filter(r => !r.is_group).map(r => r.other_id))];
  const [people, lasts, groups] = await Promise.all([
    others.length ? env.DB.prepare(`SELECT ${DM_MEMBER} FROM users WHERE status = 'active' AND id IN (${others.map(() => '?').join(',')})`).bind(...others).all() : { results: [] },
    env.DB.prepare(`SELECT m.* FROM dm_messages m JOIN (SELECT thread_id, MAX(created_at) AS at FROM dm_messages
        WHERE thread_id IN (${ids.map(() => '?').join(',')}) AND id NOT IN (SELECT message_id FROM dm_hidden WHERE user_id = ?) GROUP BY thread_id) x ON x.thread_id = m.thread_id AND x.at = m.created_at`).bind(...ids, user.id).all(),
    dmGroupMembers(env, list.filter(r => r.is_group).map(r => r.id)),
  ]);
  const byId = Object.fromEntries(people.results.map(r => [r.id, r]));
  const last = Object.fromEntries(lasts.results.map(r => [r.thread_id, r]));
  return list.map(r => ({
    id: r.id, with: r.is_group ? dmGroupWith(r, groups[r.id] || []) : dmPerson(byId[r.other_id]), updated: r.last_message_at, unread: r.unread,
    myRead: r.my_read || 0, theirRead: r.their_read || 0, pinned: r.pinned_at || 0, last: last[r.id] ? dmMessage(last[r.id], user) : null,
  }));
}

async function dmRoute(req, env, url, path, method) {
  const user = await currentUser(req, env);
  if (!user) fail(401, 'Log in to send and read messages.');
  const q = url.searchParams;
  let m;

  // Unread total for the header badge. Cheap enough to poll.
  if (path === '/api/dm/unread' && method === 'GET') {
    const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM dm_messages m JOIN dm_threads t ON t.id = m.thread_id
      WHERE ${DM_MINE} AND m.sender_id <> ?1 AND m.deleted = 0
        AND m.created_at > COALESCE((SELECT last_read_at FROM dm_reads r WHERE r.thread_id = t.id AND r.user_id = ?1), 0)`).bind(user.id).first();
    return json({ unread: r.n });
  }

  // Attach a photo or video: the raw bytes (photos are shrunk to JPEG in the browser; videos MP4, WebM or MOV, up to 50 MB).
  if (path === '/api/dm/media' && method === 'POST') return dmMediaUpload(req, env, url, user);
  // A sent photo or video: only for members of that conversation, and only while the message is not removed.
  if ((m = path.match(/^\/api\/dm\/media\/([\w-]{4,40})$/)) && (method === 'GET' || method === 'HEAD')) {
    const row = await env.DB.prepare(`SELECT f.*, x.thread_id FROM dm_media f JOIN dm_messages x ON x.id = f.message_id
      WHERE f.id = ? AND x.deleted = 0 AND x.media_id = f.id`).bind(m[1]).first();
    if (!row) fail(404, 'That photo or video is no longer available.');
    await dmThreadFor(env, user, row.thread_id);
    // Files always download; a photo or video downloads (instead of opening) with ?download=1, from the viewer's Download.
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' }[row.mime] || 'bin';
    const fname = row.kind === 'file' ? row.name || 'file' : q.get('download') ? `InhinyeroPH-${row.kind}-${new Date(row.created_at || Date.now()).toISOString().slice(0, 10)}-${row.id.slice(-6)}.${ext}` : '';
    const dl = fname ? { 'Content-Disposition': `attachment; filename="${String(fname).replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(fname)}` } : {};
    return serveR2(req, env, `dm/${row.id}`, row.mime, row.bytes, 'private, max-age=86400', dl);
  }

  if (path === '/api/dm/threads' && method === 'GET') {
    const now = Date.now(); // taken before the query, so nothing written meanwhile is skipped by the next poll
    // Who is typing in which of your chats right now, so the chat list can say "typing…" (it changes without new messages).
    const [ty, threads] = await Promise.all([
      env.DB.prepare(`SELECT y.thread_id, y.user_id FROM dm_typing y JOIN dm_threads t ON t.id = y.thread_id
        WHERE ${DM_MINE} AND y.user_id <> ?1 AND y.at > ?2`).bind(user.id, now - DM_TYPING_MS).all(),
      dmInbox(env, user, Number(q.get('since')) || 0),
    ]);
    const typing = {};
    for (const r of ty.results) (typing[r.thread_id] ||= []).push(r.user_id);
    return json({ threads, now, typing });
  }

  // Members to start a conversation with.
  if (path === '/api/dm/people' && method === 'GET') {
    const term = String(q.get('q') || '').trim().replace(/^engr\.?\s*/i, '').toLowerCase().slice(0, 40).replace(/[!%_]/g, (c) => '!' + c);
    // Only connections can be messaged, so only they are offered; a search by name also finds yourself (your notes chat).
    const mine = `id IN (SELECT CASE WHEN user_a = ?1 THEN user_b ELSE user_a END FROM connections WHERE (user_a = ?1 OR user_b = ?1) AND status = 'accepted')`;
    const rows = term
      ? await env.DB.prepare(`SELECT ${DM_MEMBER} FROM users WHERE status = 'active' AND (id = ?1 OR (hidden_at = 0 AND ${mine}))
          AND (username LIKE ?2 ESCAPE '!' OR lower(coalesce(json_extract(profile, '$.name'), '')) LIKE ?2 ESCAPE '!')
          ORDER BY id = ?1 DESC, lower(coalesce(json_extract(profile, '$.last'), username)) LIMIT 12`).bind(user.id, `%${term}%`).all()
      : await env.DB.prepare(`SELECT ${DM_MEMBER} FROM users WHERE status = 'active' AND hidden_at = 0 AND ${mine} ORDER BY lower(coalesce(json_extract(profile, '$.last'), username)) LIMIT 30`).bind(user.id).all();
    return json({ people: rows.results.map(dmPerson) });
  }

  // Open (or prepare) the conversation with one member, by username. No thread is created until the first message.
  if ((m = path.match(/^\/api\/dm\/with\/([a-z0-9_]{3,20})$/)) && method === 'GET') {
    const other = await env.DB.prepare(`SELECT ${DM_MEMBER} FROM users WHERE username = ? AND status = 'active'`).bind(m[1]).first();
    if (!other) fail(404, 'That member was not found.');
    // Yourself: a private notes chat (no connection needed; nobody else sees it, nothing notifies).
    const self = other.id === user.id;
    const [a, b] = dmPair(user.id, other.id);
    const t = await env.DB.prepare('SELECT id FROM dm_threads WHERE user_a = ? AND user_b = ?').bind(a, b).first();
    return json({ threadId: t ? t.id : null, with: dmPerson(other), connected: self || await areConnected(env, user.id, other.id) });
  }

  // One conversation: the latest messages (or older ones with ?before=, or changes with ?since=). Reading marks it read.
  // The open conversation asks every 2 seconds, so its database work is sent in as few round trips as possible: one for
  // the conversation itself, one for everything else, and one more only when there are messages to add reactions and
  // quoted replies to.
  if ((m = path.match(/^\/api\/dm\/threads\/([\w-]{4,40})$/)) && method === 'GET') {
    const since = Number(q.get('since')) || 0, before = Number(q.get('before')) || 0, now = Date.now();
    const [tr, memr, clr] = await env.DB.batch([
      env.DB.prepare('SELECT * FROM dm_threads WHERE id = ?').bind(m[1]),
      env.DB.prepare('SELECT 1 AS ok FROM dm_members WHERE thread_id = ? AND user_id = ?').bind(m[1], user.id),
      env.DB.prepare('SELECT cleared_at FROM dm_cleared WHERE thread_id = ? AND user_id = ?').bind(m[1], user.id),
    ]);
    const t = tr.results[0];
    if (!t || (t.is_group ? !memr.results.length : t.user_a !== user.id && t.user_b !== user.id)) fail(404, 'Conversation not found.');
    const cleared = (clr.results[0] && clr.results[0].cleared_at) || 0;
    const otherId = t.is_group ? '' : t.user_a === user.id ? t.user_b : t.user_a;
    const st = [since
      ? env.DB.prepare('SELECT * FROM dm_messages WHERE thread_id = ? AND updated_at >= ? AND created_at > ? AND id NOT IN (SELECT message_id FROM dm_hidden WHERE user_id = ?) ORDER BY created_at LIMIT 200').bind(t.id, since, cleared, user.id)
      : env.DB.prepare(`SELECT * FROM (SELECT * FROM dm_messages WHERE thread_id = ? AND created_at > ? ${before ? 'AND created_at < ?' : ''} AND id NOT IN (SELECT message_id FROM dm_hidden WHERE user_id = ?)
          ORDER BY created_at DESC LIMIT ${DM_PAGE + 1}) ORDER BY created_at`).bind(...(before ? [t.id, cleared, before, user.id] : [t.id, cleared, user.id]))];
    if (!before) {
      // Reading the conversation marks it read and clears its message notification.
      st.push(env.DB.prepare(`INSERT INTO dm_reads (thread_id, user_id, last_read_at) VALUES (?, ?, ?)
        ON CONFLICT (thread_id, user_id) DO UPDATE SET last_read_at = MAX(last_read_at, excluded.last_read_at)`).bind(t.id, user.id, now));
      st.push(t.is_group
        ? env.DB.prepare("UPDATE notifications SET read_at = ?, seen_at = COALESCE(seen_at, ?) WHERE user_id = ? AND type = 'group_message' AND target = ? AND read_at IS NULL").bind(now, now, user.id, t.id)
        : env.DB.prepare("UPDATE notifications SET read_at = ?, seen_at = COALESCE(seen_at, ?) WHERE user_id = ? AND type = 'message' AND actor_id = ? AND read_at IS NULL").bind(now, now, user.id, otherId));
    }
    const k = st.length;
    st.push(...dmPinsTypingStmts(env, t, user));
    if (t.is_group) st.push(dmGroupMembersStmt(env, [t.id]), env.DB.prepare('SELECT user_id, last_read_at FROM dm_reads WHERE thread_id = ? AND user_id <> ?').bind(t.id, user.id));
    else {
      const [a, b] = dmPair(user.id, otherId);
      st.push(env.DB.prepare(`SELECT ${DM_MEMBER} FROM users WHERE id = ? AND status = 'active'`).bind(otherId),
        env.DB.prepare('SELECT last_read_at FROM dm_reads WHERE thread_id = ? AND user_id = ?').bind(t.id, otherId),
        env.DB.prepare("SELECT 1 AS ok FROM connections WHERE user_a = ? AND user_b = ? AND status = 'accepted'").bind(a, b));
    }
    const res = await env.DB.batch(st);
    let list = res[0].results, more = false;
    if (!since && list.length > DM_PAGE) { list = list.slice(1); more = true; }
    const pt = dmPinsTypingView(res[k], res[k + 1]);
    // Reactions and quoted replies only when there are messages to send (most polls bring none).
    const [rx, rp] = list.length ? await Promise.all([dmReactionsFor(env, t.id, list, user), dmRepliesFor(env, list)]) : [{}, {}];
    const messages = list.map(r => dmMessage(r, user, rx, rp));
    if (t.is_group) {
      // Seen marks: how far each other member has read (shown as their small photo under that message).
      const reads = res[k + 3].results.map(r => ({ id: r.user_id, at: r.last_read_at }));
      return json({ id: t.id, with: dmGroupWith(t, dmGroupMembersOf(res[k + 2].results)[t.id] || []), messages, more, theirRead: 0, reads, connected: true, now, ...pt });
    }
    const read = res[k + 3].results[0], self = otherId === user.id;
    return json({ id: t.id, with: dmPerson(res[k + 2].results[0]), messages, more, theirRead: read && !self ? read.last_read_at : 0,
      connected: self || !!res[k + 4].results.length, now, ...pt });
  }

  // Send: to an existing thread, or to a member by username (starts the thread).
  if (path === '/api/dm/messages' && method === 'POST') {
    needName(user);
    const b = await readJson(req);
    // Forward: a copy of a message from a conversation this member is in (text, photo, video or voice message), marked
    // "Forwarded". Mentions become plain names; a photo or video gets its own copy, so removing either message leaves
    // the other intact.
    const fwd = b.forward ? await env.DB.prepare("SELECT * FROM dm_messages WHERE id = ? AND deleted = 0 AND COALESCE(media_kind, '') <> 'notice'").bind(String(b.forward).slice(0, 40)).first() : null;
    if (b.forward) { if (!fwd) fail(404, 'That message was removed.'); await dmThreadFor(env, user, fwd.thread_id); }
    const fwdMedia = fwd && fwd.media_id ? await env.DB.prepare('SELECT * FROM dm_media WHERE id = ?').bind(fwd.media_id).first() : null;
    if (fwd && fwd.media_id && (!fwdMedia || !env.MEDIA)) fail(400, 'That photo or video is no longer available.');
    // Sending must feel instant, and every database query is a round trip to D1: the checks below run at the same
    // time, all the writes go in one batch, and pushes and mention notifications are sent after the response.
    const tid = b.threadId ? String(b.threadId) : '';
    const dmLimits = [[`dm-min:${user.id}`, 30, 60000, 'You are sending messages too fast. Please wait a moment.'],
      [`dm-day:${user.id}`, 1000, 86400000, "You have reached today's message limit. Please try again tomorrow."]];
    const replyQuery = threadId => env.DB.prepare("SELECT * FROM dm_messages WHERE id = ? AND thread_id = ? AND deleted = 0 AND COALESCE(media_kind, '') <> 'notice'").bind(String(b.replyTo).slice(0, 40), threadId).first();
    const [media, mention, access, counts, replyFound] = await Promise.all([
      !fwd && b.media ? env.DB.prepare('SELECT * FROM dm_media WHERE id = ? AND owner_id = ? AND message_id IS NULL').bind(String(b.media), user.id).first() : null,
      fwd ? null : saveMentions(env, String(b.body ?? '').trim()),
      // The conversation, whether this member is in it, and (one-to-one) whether the two are still connected.
      tid ? env.DB.prepare(`SELECT t.*, (SELECT 1 FROM dm_members m WHERE m.thread_id = t.id AND m.user_id = ?2) AS in_group,
          (SELECT 1 FROM connections c WHERE c.user_a = t.user_a AND c.user_b = t.user_b AND c.status = 'accepted') AS connected
        FROM dm_threads t WHERE t.id = ?1`).bind(tid, user.id).first() : null,
      throttleQuery(env, dmLimits),
      tid && b.replyTo && !fwd ? replyQuery(tid) : null,
    ]);
    if (!fwd && b.media && !media) fail(400, 'That photo or video is no longer available. Attach it again.');
    if (!fwd) text(b.body, media ? 0 : 1, 2000, 'The message');
    const { text: body, ids: mentioned } = fwd ? { text: String(fwd.body || '').replace(MENTION_RE, (x, name) => '@' + name), ids: [] } : mention;
    let thread;
    if (tid) {
      if (!access || (access.is_group ? !access.in_group : access.user_a !== user.id && access.user_b !== user.id)) fail(404, 'Conversation not found.');
      thread = access;
    } else {
      const other = await env.DB.prepare("SELECT id FROM users WHERE username = ? AND status = 'active'").bind(String(b.to || '').toLowerCase()).first();
      if (!other) fail(404, 'That member was not found.');
      const [a, c] = dmPair(user.id, other.id);
      if (other.id !== user.id && !(await areConnected(env, user.id, other.id))) fail(403, 'You can message members once you are connected. Send a connection request first.');
      thread = await env.DB.prepare('SELECT * FROM dm_threads WHERE user_a = ? AND user_b = ?').bind(a, c).first();
      if (!thread) {
        await throttle(env, [[`dm-new:${user.id}`, 20, 86400000, 'You have started many new conversations today. Please try again tomorrow.']]);
        await note(env, `dm-new:${user.id}`);
        const id = newId('d'), now = Date.now();
        await env.DB.prepare('INSERT OR IGNORE INTO dm_threads (id, user_a, user_b, last_message_at, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, a, c, now, now).run();
        thread = await env.DB.prepare('SELECT * FROM dm_threads WHERE user_a = ? AND user_b = ?').bind(a, c).first();
      }
    }
    const otherId = thread.is_group ? null : thread.user_a === user.id ? thread.user_b : thread.user_a;
    const toSelf = otherId === user.id;   // your own notes chat: no connection needed, nobody to notify
    if (!thread.is_group && tid && !thread.connected && !toSelf) fail(403, 'You can message members once you are connected. Send a connection request first.');
    throttleCheck(dmLimits, counts);
    // A reply: to a message of this conversation that is still there (not a "joined the group" notice).
    const replyTo = b.replyTo && !fwd ? (tid ? replyFound : await replyQuery(thread.id)) : null;
    if (b.replyTo && !replyTo) fail(400, 'The message you are replying to was removed.');
    const id = newId('n'), now = Date.now();
    let att = media;
    if (fwdMedia) {
      const obj = await env.MEDIA.get(`dm/${fwdMedia.id}`);
      if (!obj) fail(400, 'That photo or video is no longer available.');
      att = { ...fwdMedia, id: newId('a') };
      await env.MEDIA.put(`dm/${att.id}`, obj.body, { httpMetadata: { contentType: fwdMedia.mime } });
      await env.DB.prepare('INSERT INTO dm_media (id, owner_id, message_id, kind, mime, width, height, duration, bytes, created_at, name) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(att.id, user.id, att.kind, att.mime, att.width, att.height, att.duration || 0, att.bytes, now, att.name || null).run();
    }
    const preview = (fwd ? 'Forwarded: ' : '') + (body || (att ? (att.kind === 'video' ? 'Sent a video' : att.kind === 'voice' ? 'Sent a voice message' : att.kind === 'file' ? 'Sent a file: ' + (att.name || 'file') : 'Sent a photo') : ''));
    // One batch (one round trip, all or nothing): the message, the conversation's order, the sender's read mark, the
    // notification, the rate-limit notes, and the saved row back for the answer.
    const stmts = [
      env.DB.prepare('INSERT INTO dm_messages (id, thread_id, sender_id, body, created_at, updated_at, media_id, media_kind, media_w, media_h, media_d, reply_to, forwarded, media_name, media_size) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, thread.id, user.id, body, now, now, att ? att.id : null, att ? att.kind : null, att ? att.width : null, att ? att.height : null, att ? att.duration : null, replyTo ? replyTo.id : null, fwd ? 1 : 0,
          att && att.kind === 'file' ? att.name || 'file' : null, att && att.kind === 'file' ? att.bytes : null),
      env.DB.prepare('UPDATE dm_threads SET last_message_at = ? WHERE id = ?').bind(now, thread.id),
      env.DB.prepare('DELETE FROM dm_typing WHERE thread_id = ? AND user_id = ?').bind(thread.id, user.id),   // sent: no longer typing
      ...(att ? [env.DB.prepare('UPDATE dm_media SET message_id = ? WHERE id = ?').bind(id, att.id)] : []),
      dmMarkReadStmt(env, thread.id, user.id, now),
      ...(thread.is_group ? notifyGroupStmts(env, thread, user.id, preview) : toSelf ? [] : notifyMessageStmts(env, otherId, user, preview)),
      ...dmLimits.map(([bucket]) => noteStmt(env, bucket)),
      env.DB.prepare('SELECT * FROM dm_messages WHERE id = ?').bind(id),
    ];
    const done = await env.DB.batch(stmts);
    const row = done[done.length - 1].results[0];
    // After the response: web pushes and notifications for @mentions.
    const later = (async () => {
      if (thread.is_group) await pushGroup(env, thread, user.id);
      else if (!toSelf) queuePush(env, [otherId], 'message', user.id, user.username);
      if (!toSelf) await notifyDmMentions(env, thread, mentioned, user.id, body, hasEveryone(body));
    })().catch(e => console.error('dm send: notifications', e));
    if (env.waitUntil) env.waitUntil(later); else await later;
    return json({ threadId: thread.id, message: dmMessage(row, user, null, replyTo ? { [replyTo.id]: dmReplyOf(replyTo) } : {}) });
  }

  // Group chats: create with two or more connections, rename, add connections, leave.
  if (path === '/api/dm/groups' && method === 'POST') {
    needName(user);
    const b = await readJson(req);
    const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const max = limitsFor(user).groupSize, all = dmNames(b.members).filter(n => n !== user.username);
    if (all.length > max - 1) fail(403, `Your ${PLANS[planOf(user).key].name} plan allows groups of up to ${max} people. Choose fewer people, or upgrade your plan for larger groups.`);
    const names = all.slice(0, max - 1);
    if (names.length < 2) fail(400, 'Choose at least two of your connections for a group chat.');
    const people = await dmConnectionsByName(env, user, names);
    if (people.length < 2) fail(400, 'You can add only your connections to a group chat.');
    await throttle(env, [[`dm-group:${user.id}`, 10, 86400000, 'You have created many group chats today. Please try again tomorrow.']]);
    await note(env, `dm-group:${user.id}`);
    const id = newId('g'), now = Date.now();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO dm_threads (id, user_a, user_b, last_message_at, created_at, is_group, name, created_by) VALUES (?, ?, ?, ?, ?, 1, ?, ?)').bind(id, id, 'group', now, now, name, user.id),
      ...[user.id, ...people.map(p => p.id)].map(uid => env.DB.prepare('INSERT OR IGNORE INTO dm_members (thread_id, user_id, joined_at) VALUES (?, ?, ?)').bind(id, uid, now)),
    ]);
    const t = await env.DB.prepare('SELECT * FROM dm_threads WHERE id = ?').bind(id).first();
    return json({ threadId: id, with: await dmGroupView(env, t) });
  }
  if ((m = path.match(/^\/api\/dm\/groups\/([\w-]{4,40})$/)) && method === 'PUT') {
    const t = await dmThreadFor(env, user, m[1]);
    if (!t.is_group) fail(400, 'Only group chats have a name.');
    const b = await readJson(req), next = { ...t };
    if (b.name !== undefined) {
      next.name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      await env.DB.prepare('UPDATE dm_threads SET name = ? WHERE id = ?').bind(next.name, t.id).run();
    }
    if (b.membersCanAdd !== undefined) {
      if ((await dmGroupView(env, t)).admin !== user.id) fail(403, 'Only the group admin can change who can add people.');
      next.members_can_add = b.membersCanAdd ? 1 : 0;
      await env.DB.prepare('UPDATE dm_threads SET members_can_add = ? WHERE id = ?').bind(next.members_can_add, t.id).run();
    }
    return json({ with: await dmGroupView(env, next) });
  }
  if ((m = path.match(/^\/api\/dm\/groups\/([\w-]{4,40})\/members$/)) && method === 'POST') {
    needName(user);
    const t = await dmThreadFor(env, user, m[1]);
    if (!t.is_group) fail(400, 'That is not a group chat.');
    const before = await dmGroupView(env, t);
    if (before.admin !== user.id && !t.members_can_add) fail(403, 'Only the group admin can add people to this group.');
    const inGroup = new Set(before.members.map(p => p.username));
    // The group's size limit comes from its admin's plan.
    const owner = before.admin === user.id ? user : await userById(env, before.admin);
    const max = limitsFor(owner).groupSize, room = Math.max(0, max - before.members.length);
    const wanted = dmNames((await readJson(req)).members).filter(n => !inGroup.has(n));
    if (wanted.length > room) fail(403, room ? `This group can take ${room} more ${room === 1 ? 'person' : 'people'} (up to ${max} on the group admin’s plan).`
      : `This group is full (${max} people on the group admin’s plan).`);
    const names = wanted;
    // Each member adds from their own connections.
    const people = await dmConnectionsByName(env, user, names);
    if (!people.length) fail(400, 'Choose people from your connections to add.');
    const now = Date.now(), id = newId('n');
    const who = people.map(p => publicMember(p).name || '@' + p.username);
    const body = clip('added ' + (who.length <= 3 ? who.join(', ').replace(/, ([^,]*)$/, ' and $1') : `${who.slice(0, 2).join(', ')} and ${who.length - 2} others`), 300);
    await env.DB.batch([
      ...people.map(p => env.DB.prepare('INSERT OR IGNORE INTO dm_members (thread_id, user_id, joined_at) VALUES (?, ?, ?)').bind(t.id, p.id, now)),
      // A notice in the conversation ("Alma added Carla"), shown centred like a date line.
      env.DB.prepare("INSERT INTO dm_messages (id, thread_id, sender_id, body, created_at, updated_at, media_kind) VALUES (?, ?, ?, ?, ?, ?, 'notice')").bind(id, t.id, user.id, body, now, now),
      env.DB.prepare('UPDATE dm_threads SET last_message_at = ? WHERE id = ?').bind(now, t.id),
    ]);
    await dmMarkRead(env, t.id, user.id, now);
    await notifyGroup(env, t, user.id, body.replace(/^added/, 'Added') + ' to the group');
    return json({ with: await dmGroupView(env, t) });
  }
  if ((m = path.match(/^\/api\/dm\/groups\/([\w-]{4,40})\/leave$/)) && method === 'POST') {
    const t = await dmThreadFor(env, user, m[1]);
    if (!t.is_group) fail(400, 'That is not a group chat.');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM dm_members WHERE thread_id = ? AND user_id = ?').bind(t.id, user.id),
      env.DB.prepare('DELETE FROM dm_reads WHERE thread_id = ? AND user_id = ?').bind(t.id, user.id),
      env.DB.prepare('DELETE FROM dm_thread_pins WHERE thread_id = ? AND user_id = ?').bind(t.id, user.id),
      env.DB.prepare("DELETE FROM notifications WHERE user_id = ? AND type = 'group_message' AND target = ?").bind(user.id, t.id),
    ]);
    return json({ ok: true });
  }

  // React to a message (one emoji per person; the same emoji again, or none, removes it).
  // Pin or unpin a message for everyone in the conversation. Pinning adds a notice ("Alma pinned a message").
  if ((m = path.match(/^\/api\/dm\/messages\/([\w-]{4,40})\/pin$/)) && method === 'POST') {
    const msg = await env.DB.prepare('SELECT * FROM dm_messages WHERE id = ? AND deleted = 0').bind(m[1]).first();
    if (!msg || msg.media_kind === 'notice') fail(404, 'That message was removed.');
    const t = await dmThreadFor(env, user, msg.thread_id);
    const pin = (await readJson(req)).pin !== false;
    await throttle(env, [[`dm-pin:${user.id}`, 30, 60000, 'You are pinning too fast. Please wait a moment.']]);
    await note(env, `dm-pin:${user.id}`);
    const now = Date.now();
    if (pin && !msg.pinned_at) {
      const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM dm_messages WHERE thread_id = ? AND pinned_at > 0 AND deleted = 0').bind(t.id).first()).n;
      if (n >= DM_PINS_MAX) fail(400, `A conversation can have up to ${DM_PINS_MAX} pinned messages. Unpin one first.`);
      await env.DB.batch([
        env.DB.prepare('UPDATE dm_messages SET pinned_at = ?, pinned_by = ?, updated_at = ? WHERE id = ?').bind(now, user.id, now, msg.id),
        env.DB.prepare("INSERT INTO dm_messages (id, thread_id, sender_id, body, created_at, updated_at, media_kind) VALUES (?, ?, ?, 'pinned a message.', ?, ?, 'notice')").bind(newId('n'), t.id, user.id, now, now),
        env.DB.prepare('UPDATE dm_threads SET last_message_at = ? WHERE id = ?').bind(now, t.id),
      ]);
      await dmMarkRead(env, t.id, user.id, now);
    } else if (!pin && msg.pinned_at) {
      await env.DB.prepare('UPDATE dm_messages SET pinned_at = 0, pinned_by = NULL, updated_at = ? WHERE id = ?').bind(now, msg.id).run();
    }
    return json({ ok: true, ...(await dmPinsTyping(env, t, user)) });
  }

  // Psst! (like the old Yahoo Messenger BUZZ): a "sent a Psst!" line in the conversation that makes the other person's chat
  // shake with a buzz sound. Same rules as a message (connections or group members), and limited so it can't be spammed:
  // one every 10 s in a conversation, 30 an hour.
  if (path === '/api/dm/buzz' && method === 'POST') {
    needName(user);
    const b = await readJson(req);
    const t = await dmThreadFor(env, user, String(b.threadId || '').slice(0, 40));
    const otherId = t.is_group ? null : t.user_a === user.id ? t.user_b : t.user_a;
    if (otherId === user.id) fail(400, 'Psst! is for getting someone else’s attention.');
    if (!t.is_group && !(await areConnected(env, user.id, otherId))) fail(403, 'You can message members once you are connected. Send a connection request first.');
    await throttle(env, [[`dm-buzz:${user.id}:${t.id}`, 1, 10000, 'You just sent a Psst! Wait a few seconds before sending another.'],
      [`dm-buzz-hr:${user.id}`, 30, 3600000, 'You have sent a lot of Psst!s. Please try again later.']]);
    await note(env, `dm-buzz:${user.id}:${t.id}`);
    await note(env, `dm-buzz-hr:${user.id}`);
    const id = newId('n'), now = Date.now();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO dm_messages (id, thread_id, sender_id, body, created_at, updated_at, media_kind) VALUES (?, ?, ?, 'sent a Psst!', ?, ?, 'notice')").bind(id, t.id, user.id, now, now),
      env.DB.prepare('UPDATE dm_threads SET last_message_at = ? WHERE id = ?').bind(now, t.id),
      env.DB.prepare('DELETE FROM dm_typing WHERE thread_id = ? AND user_id = ?').bind(t.id, user.id),
    ]);
    await dmMarkRead(env, t.id, user.id, now);
    if (t.is_group) await notifyGroup(env, t, user.id, 'Psst!');
    else await notifyMessage(env, otherId, user.id, 'Psst!');
    const row = await env.DB.prepare('SELECT * FROM dm_messages WHERE id = ?').bind(id).first();
    return json({ threadId: t.id, message: dmMessage(row, user) });
  }

  // "Typing…": the client calls this every few seconds while the member types, and with stop when they send or clear.
  if (path === '/api/dm/typing' && method === 'POST') {
    const b = await readJson(req);
    const t = await dmThreadFor(env, user, String(b.threadId || '').slice(0, 40));
    if (b.stop) await env.DB.prepare('DELETE FROM dm_typing WHERE thread_id = ? AND user_id = ?').bind(t.id, user.id).run();
    else await env.DB.prepare('INSERT INTO dm_typing (thread_id, user_id, at) VALUES (?, ?, ?) ON CONFLICT (thread_id, user_id) DO UPDATE SET at = excluded.at')
      .bind(t.id, user.id, Date.now()).run();
    return json({ ok: true });
  }

  if ((m = path.match(/^\/api\/dm\/messages\/([\w-]{4,40})\/react$/)) && method === 'POST') {
    const msg = await env.DB.prepare('SELECT * FROM dm_messages WHERE id = ? AND deleted = 0').bind(m[1]).first();
    if (!msg) fail(404, 'That message was removed.');
    await dmThreadFor(env, user, msg.thread_id);
    const emoji = String((await readJson(req)).emoji || '').trim();
    if (emoji && (emoji.length > 16 || /[\s<>]/.test(emoji))) fail(400, 'Choose an emoji.');
    await throttle(env, [[`dm-react:${user.id}`, 120, 60000, 'You are reacting too fast. Please wait a moment.']]);
    await note(env, `dm-react:${user.id}`);
    const now = Date.now();
    await env.DB.batch([
      emoji ? env.DB.prepare(`INSERT INTO dm_reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = excluded.emoji, created_at = excluded.created_at`).bind(msg.id, user.id, emoji, now)
        : env.DB.prepare('DELETE FROM dm_reactions WHERE message_id = ? AND user_id = ?').bind(msg.id, user.id),
      // The open conversation polls for messages changed since its last check, so the change reaches the others too.
      env.DB.prepare('UPDATE dm_messages SET updated_at = ? WHERE id = ?').bind(now, msg.id),
    ]);
    const row = await env.DB.prepare('SELECT * FROM dm_messages WHERE id = ?').bind(msg.id).first();
    return json({ message: dmMessage(row, user, await dmReactionsFor(env, msg.thread_id, [row], user), await dmRepliesFor(env, [row])) });
  }

  // Edit: only your own message. The edit is sent again: the message moves to the end of the conversation,
  // marked "Edited", counts as unread for the others and notifies them like a new message.
  if ((m = path.match(/^\/api\/dm\/messages\/([\w-]{4,40})$/)) && method === 'PUT') {
    needName(user);
    const { text: body, ids: mentioned } = await saveMentions(env, text((await readJson(req)).body, 1, 2000, 'The message'));
    const msg = await env.DB.prepare('SELECT * FROM dm_messages WHERE id = ?').bind(m[1]).first();
    if (!msg || msg.deleted) fail(404, 'That message was removed.');
    if (msg.sender_id !== user.id) fail(403, 'You can only edit your own messages.');
    if (msg.media_id || msg.media_kind) fail(400, 'This message cannot be edited.');
    const thread = await dmThreadFor(env, user, msg.thread_id);
    const otherId = thread.is_group ? null : thread.user_a === user.id ? thread.user_b : thread.user_a;
    const toSelf = otherId === user.id;   // your own notes chat
    if (!thread.is_group && !toSelf && !(await areConnected(env, user.id, otherId))) fail(403, 'You can message members once you are connected. Send a connection request first.');
    await throttle(env, [[`dm-min:${user.id}`, 30, 60000, 'You are sending messages too fast. Please wait a moment.']]);
    await note(env, `dm-min:${user.id}`);
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare('UPDATE dm_messages SET body = ?, edited_at = ?, created_at = ?, updated_at = ? WHERE id = ?').bind(body, now, now, now, msg.id),
      env.DB.prepare('UPDATE dm_threads SET last_message_at = ? WHERE id = ?').bind(now, thread.id),
    ]);
    await dmMarkRead(env, thread.id, user.id, now);
    if (thread.is_group) await notifyGroup(env, thread, user.id, body, false);
    else if (!toSelf) await notifyMessage(env, otherId, user.id, body, false);
    await notifyDmMentions(env, thread, await newMentionIds(env, mentioned, msg.body), user.id, body, hasEveryone(body) && !hasEveryone(msg.body));
    const row = await env.DB.prepare('SELECT * FROM dm_messages WHERE id = ?').bind(msg.id).first();
    return json({ message: dmMessage(row, user, await dmReactionsFor(env, thread.id, [row], user), await dmRepliesFor(env, [row])) });
  }

  // Pin a chat (for you only): it stays at the top of your chat list. { pin: true | false }. Up to DM_PIN_MAX at a time.
  if ((m = path.match(/^\/api\/dm\/threads\/([\w-]{4,40})\/pin$/)) && method === 'POST') {
    const t = await dmThreadFor(env, user, m[1]);
    const body = await readJson(req);
    if (body.pin) {
      const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM dm_thread_pins WHERE user_id = ? AND thread_id <> ?').bind(user.id, t.id).first('n')) || 0;
      if (n >= DM_PIN_MAX) fail(400, `You can pin up to ${DM_PIN_MAX} chats. Unpin one first.`);
      const now = Date.now();
      await env.DB.prepare('INSERT OR IGNORE INTO dm_thread_pins (thread_id, user_id, pinned_at) VALUES (?, ?, ?)').bind(t.id, user.id, now).run();
    } else await env.DB.prepare('DELETE FROM dm_thread_pins WHERE thread_id = ? AND user_id = ?').bind(t.id, user.id).run();
    const at = await env.DB.prepare('SELECT pinned_at FROM dm_thread_pins WHERE thread_id = ? AND user_id = ?').bind(t.id, user.id).first('pinned_at');
    return json({ pinned: at || 0 });
  }

  // Delete conversation (for you only): it leaves your list and its messages so far are hidden from you.
  if ((m = path.match(/^\/api\/dm\/threads\/([\w-]{4,40})\/clear$/)) && method === 'POST') {
    const t = await dmThreadFor(env, user, m[1]);
    const now = Date.now();
    await env.DB.prepare(`INSERT INTO dm_cleared (thread_id, user_id, cleared_at) VALUES (?, ?, ?)
      ON CONFLICT (thread_id, user_id) DO UPDATE SET cleared_at = excluded.cleared_at`).bind(t.id, user.id, now).run();
    await env.DB.prepare('DELETE FROM dm_thread_pins WHERE thread_id = ? AND user_id = ?').bind(t.id, user.id).run();
    await dmMarkRead(env, t.id, user.id, now);
    await env.DB.prepare("UPDATE notifications SET read_at = COALESCE(read_at, ?), seen_at = COALESCE(seen_at, ?) WHERE user_id = ? AND read_at IS NULL AND ((type = 'group_message' AND target = ?) OR (type = 'message' AND actor_id = ?))")
      .bind(now, now, user.id, t.id, t.is_group ? '' : (t.user_a === user.id ? t.user_b : t.user_a)).run();
    return json({ ok: true });
  }

  // Delete for you: any message in a conversation you are in; only you stop seeing it.
  if ((m = path.match(/^\/api\/dm\/messages\/([\w-]{4,40})$/)) && method === 'DELETE' && q.get('for') === 'me') {
    const msg = await env.DB.prepare('SELECT id, thread_id FROM dm_messages WHERE id = ?').bind(m[1]).first();
    if (!msg) fail(404, 'That message was not found.');
    await dmThreadFor(env, user, msg.thread_id);
    await env.DB.prepare('INSERT OR IGNORE INTO dm_hidden (message_id, user_id, hidden_at) VALUES (?, ?, ?)').bind(msg.id, user.id, Date.now()).run();
    return json({ ok: true });
  }
  // Delete for everyone (unsend): only your own message. It shows as "Message removed" to both people.
  if ((m = path.match(/^\/api\/dm\/messages\/([\w-]{4,40})$/)) && method === 'DELETE') {
    const msg = await env.DB.prepare('SELECT * FROM dm_messages WHERE id = ?').bind(m[1]).first();
    if (!msg || msg.deleted) fail(404, 'That message was already removed.');
    if (msg.sender_id !== user.id) fail(403, 'You can only remove your own messages.');
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare('UPDATE dm_messages SET deleted = 1, updated_at = ? WHERE id = ?').bind(now, msg.id),
      env.DB.prepare('UPDATE dm_threads SET last_message_at = MAX(last_message_at, ?) WHERE id = ?').bind(now, msg.thread_id),
      ...(msg.media_id ? [env.DB.prepare('DELETE FROM dm_media WHERE id = ?').bind(msg.media_id)] : []),
    ]);
    if (msg.media_id && env.MEDIA) await env.MEDIA.delete(`dm/${msg.media_id}`).catch(() => {});
    return json({ ok: true });
  }
  fail(404, 'Not found.');
}

// ---------------------------------------------------------------- home feed
// The LinkedIn-style feed on the home page. Anyone can read it; members post, comment, mark posts Helpful and
// report them (reports join the forum's moderator queue). Save and Follow stay in each visitor's browser.

const FEED_KINDS = {
  post: { title: [0, 150], body: [1, 3000] },
  question: { title: [10, 150], body: [0, 5000] },
  article: { title: [10, 150], body: [100, 20000] },
  calculation: { title: [10, 150], body: [30, 8000] },
};
// Keep in step with DISCIPLINES in build/static/feed.js.
const FEED_DISCIPLINES = ['Electrical', 'Mechanical', 'Civil & Structural', 'HVAC', 'Plumbing & Fire Protection',
  'Instrumentation & Controls', 'Piping & Process', 'Construction & Project Management', 'Careers & Licensure', 'General Engineering'];
const FEED_PAGE = 15;
const FEED_ID = /^[\w-]{4,40}$/;
// Reactions a member can give a post, in the order the picker shows them. Keep in step with REACTIONS in build/static/feed.js.
const FEED_REACTIONS = ['like', 'celebrate', 'support', 'love', 'insightful', 'eureka', 'funny'];
const FEED_SELECT = `SELECT p.*,
    (SELECT COUNT(*) FROM feed_reactions x WHERE x.post_id = p.id) AS helpful,
    (SELECT COUNT(*) FROM feed_comments c WHERE c.post_id = p.id AND c.deleted = 0) AS ncomments,
    (SELECT COUNT(*) FROM forum_replies fr WHERE p.thread_id IS NOT NULL AND fr.thread_id = p.thread_id AND fr.deleted = 0) AS nreplies,
    (SELECT COUNT(*) FROM feed_posts s WHERE s.repost_id = p.id AND s.deleted = 0) AS nshares,
    (SELECT x.kind FROM feed_reactions x WHERE x.post_id = p.id AND x.user_id = ?) AS my_kind,
    (SELECT json_object(${FEED_REACTIONS.map(k => `'${k}', SUM(x.kind = '${k}')`).join(', ')}) FROM feed_reactions x WHERE x.post_id = p.id) AS rkinds,
    (SELECT json_group_array(u) FROM (SELECT x.user_id AS u FROM feed_reactions x WHERE x.post_id = p.id ORDER BY x.created_at DESC LIMIT 3)) AS rby
  FROM feed_posts p`;

// ---- Engineering Tools: Upcoming until an admin enables them.
// The build writes /tools-manifest.json from the Engineering Tools list. tool_status holds the tools an admin has
// enabled (/admin → Engineering Tools); every other tool, including one added in a new build, is Upcoming.
// Enabling can post to the feed as "InhinyeroPH" (author 'system'), one post for the tools enabled together.
const FEED_SYSTEM = 'system';
function toolDiscipline(t) {
  const v = `${t.discipline || ''} ${t.disciplineName || ''}`.toLowerCase();
  const rules = [[/hvac|refriger/, 'HVAC'], [/instrument|control/, 'Instrumentation & Controls'], [/plumb|fire/, 'Plumbing & Fire Protection'],
    [/pip|process|chemical|cathodic|tank|pump/, 'Piping & Process'], [/project|construct/, 'Construction & Project Management'],
    [/civil|struct|masonry|concrete/, 'Civil & Structural'], [/electr/, 'Electrical'], [/mechanic/, 'Mechanical']];
  const hit = rules.find(([re]) => re.test(v));
  return hit ? hit[1] : 'General Engineering';
}
async function toolsManifest(req, env) {
  const res = await env.ASSETS.fetch(new Request(new URL('/tools-manifest.json', req.url)));
  if (!res.ok) fail(503, 'The Engineering Tools list is not available.');
  const man = await res.json();
  return (man.tools || []).filter(t => t && typeof t.id === 'string' && t.id && t.name);
}
// Which tools are open, for the Engineering Tools page. Admins may also open Upcoming tools to try them.
async function toolsLive(req, env) {
  const user = await currentUser(req, env);
  const rows = await env.DB.prepare('SELECT tool_id FROM tool_status WHERE live = 1').all();
  return json({ live: rows.results.map(r => r.tool_id), preview: !!user && user.role === 'admin' });
}
async function adminTools(req, env) {
  await requireAdmin(req, env);
  const tools = await toolsManifest(req, env);
  const rows = (await env.DB.prepare(`SELECT s.*, u.username AS by_username, p.deleted AS post_deleted FROM tool_status s
    LEFT JOIN users u ON u.id = s.changed_by LEFT JOIN feed_posts p ON p.id = s.post_id`).all()).results;
  const st = Object.fromEntries(rows.map(r => [r.tool_id, r]));
  return json({
    tools: tools.map(t => {
      const r = st[t.id];
      return { id: t.id, name: t.name, desc: t.desc || '', discipline: t.discipline || '', disciplineName: t.disciplineName || '',
        category: t.categoryName || '', feedDiscipline: toolDiscipline(t), live: !!(r && r.live), enabledAt: r ? r.enabled_at : null,
        changedAt: r ? r.changed_at : null, by: r ? r.by_username || '' : '', post: r && r.post_id && r.post_deleted === 0 ? r.post_id : null };
    }),
  });
}
async function adminToolsAction(req, env) {
  const user = await requireAdmin(req, env);
  const b = await readJson(req);
  const tools = await toolsManifest(req, env), byId = new Map(tools.map(t => [t.id, t]));
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String))].filter(id => byId.has(id)).slice(0, 400);
  if (!ids.length) fail(400, 'Choose at least one tool.');
  const db = env.DB, now = Date.now(), marks = ids.map(() => '?').join(',');
  const before = Object.fromEntries((await db.prepare(`SELECT * FROM tool_status WHERE tool_id IN (${marks})`).bind(...ids).all()).results.map(r => [r.tool_id, r]));
  const stmts = [];
  let postId = null;
  if (b.action === 'enable') {
    const fresh = ids.filter(id => !(before[id] && before[id].live));
    if (!fresh.length) fail(400, 'Those tools are already live.');
    if (b.post) {
      const list = fresh.map(id => byId.get(id)), one = list.length === 1 ? list[0] : null;
      const discs = [...new Set(list.map(toolDiscipline))];
      const title = text(b.title || (one ? `New engineering tool: ${one.name}` : `${list.length} new engineering tools`), 3, 150, 'The title');
      const body = text(b.body || (one ? [one.desc, [one.disciplineName, one.categoryName].filter(Boolean).join(' · '), 'Open it now in Engineering Tools.'].filter(Boolean).join('\n\n')
        : list.map(t => `• ${t.name}${t.disciplineName ? ` (${t.disciplineName})` : ''}`).join('\n') + '\n\nOpen them now in Engineering Tools.'), 3, 3000, 'The post');
      postId = newId('p');
      stmts.push(db.prepare(`INSERT INTO feed_posts (id, author_id, kind, discipline, title, body, tag, tool_ref, created_at, updated_at)
        VALUES (?, ?, 'tool', ?, ?, ?, 'Engineering Tools', ?, ?, ?)`).bind(postId, FEED_SYSTEM, discs.length === 1 ? discs[0] : 'General Engineering',
        title, body, one ? one.id : '*', now, now));
    }
    for (const id of fresh) stmts.push(db.prepare(`INSERT INTO tool_status (tool_id, live, enabled_at, changed_at, changed_by, post_id) VALUES (?, 1, ?, ?, ?, ?)
      ON CONFLICT (tool_id) DO UPDATE SET live = 1, enabled_at = excluded.enabled_at, changed_at = excluded.changed_at, changed_by = excluded.changed_by,
      post_id = COALESCE(excluded.post_id, tool_status.post_id)`).bind(id, now, now, user.id, postId));
  } else if (b.action === 'disable') {
    const live = ids.filter(id => before[id] && before[id].live);
    if (!live.length) fail(400, 'Those tools are already Upcoming.');
    for (const id of live) stmts.push(db.prepare('UPDATE tool_status SET live = 0, changed_at = ?, changed_by = ? WHERE tool_id = ?').bind(now, user.id, id));
    if (b.removePost) {
      // A post that announced several tools goes only when none of them is still live.
      const posts = [...new Set(live.map(id => before[id].post_id).filter(Boolean))];
      for (const pid of posts) {
        const others = await db.prepare(`SELECT COUNT(*) AS n FROM tool_status WHERE post_id = ? AND live = 1 AND tool_id NOT IN (${live.map(() => '?').join(',')})`).bind(pid, ...live).first();
        if (!others.n) stmts.push(db.prepare('UPDATE feed_posts SET deleted = 1, deleted_by = ?, updated_at = ? WHERE id = ? AND deleted = 0').bind(user.id, now, pid));
      }
    }
  } else fail(400, 'Unknown action.');
  for (let i = 0; i < stmts.length; i += 90) await db.batch(stmts.slice(i, i + 90));
  return json({ ok: true, post: postId });
}

async function feedRoute(req, env, url, path, method) {
  let m;
  if (path === '/api/feed' && method === 'GET') return feedList(req, env, url);
  if (path === '/api/feed/posts' && method === 'POST') return feedCreate(req, env);
  if (path === '/api/feed/photos' && method === 'POST') return feedPhotoUpload(req, env, url);
  if ((m = path.match(/^\/api\/feed\/photos\/([\w-]{4,40})$/)) && method === 'GET') return feedPhotoGet(env, m[1]);
  if (path === '/api/feed/videos' && method === 'POST') return feedVideoUpload(req, env, url);
  if ((m = path.match(/^\/api\/feed\/videos\/([\w-]{4,40})$/)) && (method === 'GET' || method === 'HEAD')) return feedVideoGet(req, env, m[1]);
  if ((m = path.match(/^\/api\/feed\/posts\/([\w-]{4,40})$/))) {
    if (method === 'GET') return json(await feedOne(env, m[1], await currentUser(req, env)));
    if (method === 'PUT') return feedEdit(req, env, m[1]);
    if (method === 'DELETE') return feedDelete(req, env, 'post', m[1]);
  }
  if ((m = path.match(/^\/api\/feed\/posts\/([\w-]{4,40})\/(react|helpful)$/)) && method === 'POST') return feedReact(req, env, m[1], m[2]);
  if ((m = path.match(/^\/api\/feed\/posts\/([\w-]{4,40})\/reactions$/)) && method === 'GET') return feedReactorList(env, m[1]);
  if ((m = path.match(/^\/api\/feed\/posts\/([\w-]{4,40})\/comments$/))) {
    if (method === 'GET') return json(await feedComments(env, m[1], await currentUser(req, env)));
    if (method === 'POST') return feedComment(req, env, m[1]);
  }
  if ((m = path.match(/^\/api\/feed\/comments\/([\w-]{4,40})$/)) && method === 'DELETE') return feedDelete(req, env, 'comment', m[1]);
  if ((m = path.match(/^\/api\/feed\/comments\/([\w-]{4,40})\/react$/)) && method === 'POST') return feedCommentReact(req, env, m[1]);
  fail(404, 'Not found.');
}

// Public card details for each author, keyed by account id. Respects the member's privacy choices (publicMember).
async function feedAuthors(env, ids) {
  const list = [...new Set(ids)].filter(Boolean).slice(0, 90);
  if (!list.length) return {};
  const rows = await env.DB.prepare(`SELECT id, username, role, profile, created_at, google_sub FROM users
    WHERE status = 'active' AND id IN (${list.map(() => '?').join(',')})`).bind(...list).all();
  const out = {};
  if (list.includes(FEED_SYSTEM)) out[FEED_SYSTEM] = { id: FEED_SYSTEM, username: 'inhinyeroph', name: 'InhinyeroPH', role: 'system', system: true, title: 'Official announcement' };
  for (const r of rows.results) {
    const p = publicMember(r);
    out[r.id] = { id: r.id, username: r.username, name: p.name, engr: p.engr, role: r.role, title: p.title, discipline: p.discipline, country: p.country, photo: p.photo };
  }
  return out;
}

function feedReactionCounts(raw) {
  let o = {}; try { o = JSON.parse(raw || '{}') || {}; } catch (_) {}
  const out = {};
  for (const k of FEED_REACTIONS) if (o[k] > 0) out[k] = o[k];
  return out;
}

// The latest few members who reacted (ids), for "You, Ana Cruz and 3 others" under a post.
function feedReactors(raw) {
  try { const a = JSON.parse(raw || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, 3) : []; } catch (_) { return []; }
}

function feedPostView(r, user) {
  return {
    id: r.id, author: r.author_id, kind: r.kind, discipline: r.discipline, title: r.title, body: r.body, tag: r.tag,
    created: r.created_at, edited: r.edited_at || null, helpful: r.helpful, comments: r.ncomments, mine: !!r.my_kind, my: r.my_kind || null, reactions: feedReactionCounts(r.rkinds), rby: feedReactors(r.rby),
    own: !!user && r.author_id === user.id,
    photo: r.photo_id ? { id: r.photo_id, w: r.photo_w, h: r.photo_h } : null,
    video: r.video_id ? { id: r.video_id, w: r.video_w, h: r.video_h, poster: r.video_poster || null } : null,
    tool: r.tool_ref || null, thread: r.thread_id || null, replies: r.thread_id ? (r.nreplies || 0) : 0,
    shares: r.nshares || 0, repost: r.repost_id || null,
  };
}

// Shares: put the shared post (or { id, gone: true } once it is deleted) in each share's `repost`. Returns its authors.
async function withReposts(env, posts, user) {
  const ids = [...new Set(posts.map(p => p.repost).filter(Boolean))];
  if (!ids.length) return [];
  const rows = await env.DB.prepare(`${FEED_SELECT} WHERE p.id IN (${ids.map(() => '?').join(',')}) AND p.deleted = 0`).bind(user ? user.id : '', ...ids).all();
  const map = Object.fromEntries(rows.results.map(r => [r.id, feedPostView(r, user)]));
  await freshMentions(env, Object.values(map), ['body']);
  for (const p of posts) if (p.repost) p.repost = map[p.repost] || { id: p.repost, gone: true };
  return Object.values(map).map(o => o.author);
}

async function feedList(req, env, url) {
  const user = await currentUser(req, env), q = url.searchParams, db = env.DB;
  const where = ['p.deleted = 0'], binds = [];
  const idList = name => String(q.get(name) || '').split(',').map(s => s.trim()).filter(s => FEED_ID.test(s)).slice(0, 100);
  const inList = (column, ids) => { where.push(`${column} IN (${ids.map(() => '?').join(',')})`); binds.push(...ids); };
  for (const [param, column] of [['ids', 'p.id'], ['authors', 'p.author_id']]) {
    if (!q.has(param)) continue;
    const ids = idList(param);
    if (!ids.length) return json({ posts: [], authors: {}, hasMore: false, newCount: 0 });
    inList(column, ids);
  }
  if (q.get('discipline')) { where.push('p.discipline = ?'); binds.push(String(q.get('discipline')).slice(0, 80)); }
  // Questions include forum discussions, which are questions too.
  if (q.get('kind') === 'question') where.push("p.kind IN ('question', 'forum')");
  else if (Object.hasOwn(FEED_KINDS, q.get('kind') || '')) { where.push('p.kind = ?'); binds.push(q.get('kind')); }
  if (q.get('scope') === 'connections') {
    if (!user) return json({ posts: [], authors: {}, hasMore: false, newCount: 0 });
    where.push(`p.author_id IN (${CONNECTED_IDS})`); binds.push(user.id, user.id, user.id);
  }
  if (q.get('unanswered') === '1') where.push("p.kind = 'question' AND NOT EXISTS (SELECT 1 FROM feed_comments c WHERE c.post_id = p.id AND c.deleted = 0)");
  if (q.get('tag')) { where.push('lower(p.tag) = lower(?)'); binds.push(String(q.get('tag')).slice(0, 60)); }
  const term = String(q.get('q') || '').trim().slice(0, 80);
  if (term) {
    const like = '%' + term.replace(/[\\%_]/g, c => '\\' + c) + '%';
    where.push("(p.title LIKE ? ESCAPE '\\' OR p.body LIKE ? ESCAPE '\\' OR p.tag LIKE ? ESCAPE '\\')");
    binds.push(like, like, like);
  }

  // "since" only counts newer posts, for the "new posts" button; it returns no rows.
  const since = Number(q.get('since')) || 0;
  if (since) {
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM feed_posts p WHERE ${where.join(' AND ')} AND p.created_at > ?`).bind(...binds, since).first('n');
    return json({ newCount: n });
  }
  const before = Number(q.get('before')) || 0;
  if (before) { where.push('p.created_at < ?'); binds.push(before); }
  let posts, hasMore;
  if (q.get('mix') === '1' && where.length === 1) {
    // "For you" with no filter: trending, then new or active posts, then the rest in a fresh random order (feedMix).
    ({ posts, hasMore } = await feedMix(env, user, Number(q.get('seed')) >>> 0, Math.max(0, Math.min(40, Number(q.get('page')) || 0))));
  } else {
    const rows = await db.prepare(`${FEED_SELECT} WHERE ${where.join(' AND ')} ORDER BY p.created_at DESC LIMIT ?`)
      .bind(user ? user.id : '', ...binds, FEED_PAGE + 1).all();
    posts = rows.results.slice(0, FEED_PAGE).map(r => feedPostView(r, user));
    hasMore = rows.results.length > FEED_PAGE;
  }
  await freshMentions(env, posts, ['body']);
  const out = { posts, hasMore, role: user ? user.role : 'guest' };
  let authorIds = posts.map(p => p.author).concat(await withReposts(env, posts, user), posts.flatMap(p => p.rby || []));

  if (q.get('sidebars') === '1') {
    const monthAgo = Date.now() - 30 * DAY;
    const stmts = [
      // Contributors this month: 3 points a post, 1 per Helpful from someone else, 1 per comment.
      db.prepare(`SELECT author_id, SUM(s) AS score FROM (
          SELECT author_id, 3 AS s FROM feed_posts WHERE deleted = 0 AND created_at > ?1
          UNION ALL SELECT p.author_id, 1 FROM feed_reactions r JOIN feed_posts p ON p.id = r.post_id
            WHERE p.deleted = 0 AND r.created_at > ?1 AND r.user_id != p.author_id
          UNION ALL SELECT author_id, 1 FROM feed_comments WHERE deleted = 0 AND created_at > ?1
        ) GROUP BY author_id ORDER BY score DESC LIMIT 8`).bind(monthAgo),
      db.prepare(`SELECT MIN(tag) AS tag, COUNT(*) AS n FROM feed_posts WHERE deleted = 0 AND tag != '' AND created_at > ?
        GROUP BY lower(tag) ORDER BY n DESC, MAX(created_at) DESC LIMIT 5`).bind(monthAgo),
      // Trending: feed posts and Forum discussions with the most activity from others in the last 7 days.
      db.prepare(`SELECT * FROM (SELECT p.id, p.kind, p.title, p.body, p.thread_id, p.discipline,
          (SELECT COUNT(*) FROM feed_reactions x WHERE x.post_id = p.id AND x.created_at > ?1 AND x.user_id != p.author_id) AS rx,
          (SELECT COUNT(*) FROM feed_comments c WHERE c.post_id = p.id AND c.deleted = 0 AND c.created_at > ?1 AND c.author_id != p.author_id)
            + (SELECT COUNT(*) FROM forum_replies fr WHERE p.thread_id IS NOT NULL AND fr.thread_id = p.thread_id AND fr.deleted = 0 AND fr.created_at > ?1 AND fr.author_id != p.author_id) AS talk,
          (SELECT COUNT(*) FROM feed_posts s WHERE s.repost_id = p.id AND s.deleted = 0 AND s.created_at > ?1) AS shares
        FROM feed_posts p WHERE p.deleted = 0 AND p.repost_id IS NULL AND p.created_at > ?2)
        WHERE rx + 2 * talk + 2 * shares >= ${FEED_HOT_MIN} ORDER BY rx + 2 * talk + 2 * shares DESC LIMIT 5`).bind(Date.now() - 7 * DAY, monthAgo),
    ];
    if (user) stmts.push(
      db.prepare('SELECT COUNT(*) AS n FROM feed_posts WHERE author_id = ? AND deleted = 0').bind(user.id),
      db.prepare('SELECT COUNT(*) AS n FROM feed_reactions r JOIN feed_posts p ON p.id = r.post_id WHERE p.author_id = ? AND p.deleted = 0').bind(user.id),
    );
    const [top, trending, hot, myPosts, myHelpful] = await db.batch(stmts);
    out.hot = hot.results.map(r => ({ id: r.id, kind: r.kind, threadId: r.thread_id || '', title: clip(r.title || r.body, 100), discipline: r.discipline, reactions: r.rx, comments: r.talk, shares: r.shares }));
    out.top = top.results.map(r => ({ author: r.author_id, score: r.score }));
    out.trending = trending.results.map(r => ({ tag: r.tag, n: r.n }));
    if (user) out.me = { posts: myPosts.results[0].n, helpful: myHelpful.results[0].n };
    authorIds = authorIds.concat(out.top.map(t => t.author));
  }
  out.authors = await feedAuthors(env, authorIds);
  if (out.top) out.top = out.top.filter(t => t.author !== FEED_SYSTEM && out.authors[t.author]).slice(0, 5);
  return json(out);
}

// The mixed "For you" order. The newest 300 posts are split into the member's connections' posts, shuffled, and
// everyone else's, newest first; they are dealt out as one connection post, then one or two others, and so on.
// The shuffle is seeded by the page load, so "Show more" continues the same order.
// "For you" with no filter: the order is fresh each visit (seed), but never stale.
//  1. Trending: up to 3 posts with many reactions, comments or forum replies from others in the last 48 hours.
//  2. New or active: posts created, edited, commented on or replied to in the last 24 hours, newest activity first.
//  3. Everything else in a random order, weighted towards popular posts and posts from your connections.
const FEED_TRENDING_MIN = 5, FEED_TRENDING_MAX = 3, FEED_FRESH = DAY, FEED_POOL = 300;
const FEED_HOT_MIN = 3;   // the Trending card: reactions + 2 x comments/replies + 2 x shares from others in 7 days
async function feedMix(env, user, seed, page) {
  const since = Date.now() - 2 * DAY, uid = user ? user.id : '';
  const sql = `SELECT * FROM (SELECT p.*,
      (SELECT COUNT(*) FROM feed_reactions x WHERE x.post_id = p.id) AS helpful,
      (SELECT COUNT(*) FROM feed_comments c WHERE c.post_id = p.id AND c.deleted = 0) AS ncomments,
      (SELECT COUNT(*) FROM forum_replies fr WHERE p.thread_id IS NOT NULL AND fr.thread_id = p.thread_id AND fr.deleted = 0) AS nreplies,
      (SELECT COUNT(*) FROM feed_posts s WHERE s.repost_id = p.id AND s.deleted = 0) AS nshares,
      (SELECT x.kind FROM feed_reactions x WHERE x.post_id = p.id AND x.user_id = ?1) AS my_kind,
      (SELECT json_object(${FEED_REACTIONS.map(k => `'${k}', SUM(x.kind = '${k}')`).join(', ')}) FROM feed_reactions x WHERE x.post_id = p.id) AS rkinds,
      (SELECT json_group_array(u) FROM (SELECT x.user_id AS u FROM feed_reactions x WHERE x.post_id = p.id ORDER BY x.created_at DESC LIMIT 3)) AS rby,
      max(p.created_at, COALESCE(p.edited_at, 0),
        COALESCE((SELECT MAX(c.created_at) FROM feed_comments c WHERE c.post_id = p.id AND c.deleted = 0), 0),
        COALESCE((SELECT MAX(fr.created_at) FROM forum_replies fr WHERE p.thread_id IS NOT NULL AND fr.thread_id = p.thread_id AND fr.deleted = 0), 0)) AS act,
      (SELECT COUNT(*) FROM feed_reactions x WHERE x.post_id = p.id AND x.created_at > ?2 AND x.user_id != p.author_id)
        + (SELECT COUNT(*) FROM feed_comments c WHERE c.post_id = p.id AND c.deleted = 0 AND c.created_at > ?2 AND c.author_id != p.author_id)
        + (SELECT COUNT(*) FROM forum_replies fr WHERE p.thread_id IS NOT NULL AND fr.thread_id = p.thread_id AND fr.deleted = 0 AND fr.created_at > ?2 AND fr.author_id != p.author_id) AS buzz
    FROM feed_posts p WHERE p.deleted = 0) ORDER BY act DESC LIMIT ${FEED_POOL}`;
  const [rows, conn] = await Promise.all([
    env.DB.prepare(sql).bind(uid, since).all(),
    user ? env.DB.prepare(CONNECTED_IDS).bind(user.id, user.id, user.id).all() : { results: [] },
  ]);
  const ids = new Set(conn.results.map(r => r.id));
  let a = (seed || 1) >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const all = rows.results, now = Date.now();
  const trending = all.filter(r => r.buzz >= FEED_TRENDING_MIN).sort((x, y) => y.buzz - x.buzz || y.act - x.act).slice(0, FEED_TRENDING_MAX);
  const top = new Set(trending.map(r => r.id));
  const fresh = all.filter(r => !top.has(r.id) && now - r.act < FEED_FRESH).sort((x, y) => y.act - x.act);
  const used = new Set([...top, ...fresh.map(r => r.id)]);
  // Weighted shuffle (Efraimidis–Spirakis): a higher weight is more likely to come early.
  const rest = all.filter(r => !used.has(r.id)).map(r => {
    const w = 1 + Math.min(10, (r.helpful + r.ncomments + r.nreplies) * 0.25) + (ids.has(r.author_id) ? 2 : 0);
    return { r, k: Math.pow(rnd() || 1e-9, 1 / w) };
  }).sort((x, y) => y.k - x.k).map(x => x.r);
  const seq = [...trending, ...fresh, ...rest];
  const start = page * FEED_PAGE;
  return {
    posts: seq.slice(start, start + FEED_PAGE).map(r => ({ ...feedPostView(r, user), trending: top.has(r.id) })),
    hasMore: seq.length > start + FEED_PAGE,
  };
}

async function feedOne(env, id, user) {
  const r = await env.DB.prepare(`${FEED_SELECT} WHERE p.id = ? AND p.deleted = 0`).bind(user ? user.id : '', id).first();
  if (!r) fail(404, 'That post no longer exists.');
  const post = feedPostView(r, user);
  await freshMentions(env, [post], ['body']);
  const more = await withReposts(env, [post], user);
  return { post, authors: await feedAuthors(env, [post.author, ...more, ...post.rby]) };
}

function feedFields(b, kind, hasPhoto = false) {
  const lim = FEED_KINDS[kind];
  const title = text(b.title, lim.title[0], lim.title[1], 'The title');
  if (kind === 'post' && !hasPhoto && !String(b.body ?? '').trim()) fail(400, 'Write something or add a photo to post.');
  if (kind === 'post' && hasPhoto && !String(b.body ?? '').trim()) b = { ...b, body: '' };
  const body = kind === 'post' && hasPhoto && !b.body ? ''
    : text(b.body, lim.body[0], lim.body[1], kind === 'question' ? 'The details' : kind === 'article' ? 'The article' : 'The post');
  if (!FEED_DISCIPLINES.includes(b.discipline)) fail(400, 'Choose an engineering discipline.');
  const tag = String(b.tag || '').trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 40);
  return { title, body, discipline: b.discipline, tag };
}

async function feedCreate(req, env) {
  const user = await requireUser(req, env);
  needName(user);
  let b = await readJson(req);
  const kind = Object.hasOwn(FEED_KINDS, b.kind) ? b.kind : 'post';
  let photo = null;
  if (b.photo != null && b.photo !== '') {
    if (typeof b.photo !== 'string' || !FEED_ID.test(b.photo)) fail(400, 'That photo is not valid.');
    photo = await env.DB.prepare('SELECT id, width, height FROM feed_photos WHERE id = ? AND owner_id = ? AND post_id IS NULL').bind(b.photo, user.id).first();
    if (!photo) fail(400, 'That photo has expired. Please add it again.');
  }
  let video = null, poster = null;
  if (b.video != null && b.video !== '') {
    if (photo) fail(400, 'A post can have a photo or a video, not both.');
    if (typeof b.video !== 'string' || !FEED_ID.test(b.video)) fail(400, 'That video is not valid.');
    video = await env.DB.prepare('SELECT id, width, height FROM feed_videos WHERE id = ? AND owner_id = ? AND post_id IS NULL').bind(b.video, user.id).first();
    if (!video) fail(400, 'That video has expired. Please add it again.');
    if (typeof b.poster === 'string' && FEED_ID.test(b.poster)) {
      poster = await env.DB.prepare('SELECT id FROM feed_photos WHERE id = ? AND owner_id = ? AND post_id IS NULL').bind(b.poster, user.id).first();
    }
  }
  // Sharing a post: Share now (no text) or Share with a comment. A share of a share shares the original.
  let repost = null;
  if (b.repost != null && b.repost !== '') {
    if (photo || video || kind !== 'post') fail(400, 'A shared post cannot have its own photo or video.');
    if (typeof b.repost !== 'string' || !FEED_ID.test(b.repost)) fail(400, 'That post is not valid.');
    repost = await env.DB.prepare('SELECT id, author_id, discipline, tag, title, body, repost_id FROM feed_posts WHERE id = ? AND deleted = 0').bind(b.repost).first();
    if (repost && repost.repost_id) repost = await env.DB.prepare('SELECT id, author_id, discipline, tag, title, body, repost_id FROM feed_posts WHERE id = ? AND deleted = 0').bind(repost.repost_id).first();
    if (!repost) fail(404, 'That post no longer exists.');
    b = { ...b, title: '', discipline: FEED_DISCIPLINES.includes(b.discipline) ? b.discipline : repost.discipline, tag: b.tag || repost.tag };
  }
  const f = feedFields(b, kind, !!(photo || video || repost));
  // Admins can post as InhinyeroPH (the official account), e.g. a welcome or an announcement.
  const official = !!b.official && user.role === 'admin', authorId = official ? FEED_SYSTEM : user.id;
  const { text: fbody, ids: mentioned } = await saveMentions(env, f.body);
  f.body = fbody;
  const limited = 'You have posted a lot recently. Please wait a while before posting again.';
  await throttle(env, [[`feed-post:${user.id}`, 10, 3600000, limited], [`feed-post-day:${user.id}`, 40, DAY, limited]]);
  await note(env, `feed-post:${user.id}`);
  await note(env, `feed-post-day:${user.id}`);
  const id = newId('f'), now = Date.now();
  const insert = env.DB.prepare(`INSERT INTO feed_posts (id, author_id, kind, discipline, title, body, tag, photo_id, photo_w, photo_h,
      video_id, video_w, video_h, video_poster, created_at, updated_at, repost_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, authorId, kind, f.discipline, f.title, f.body, f.tag, photo ? photo.id : null, photo ? photo.width : null, photo ? photo.height : null,
      video ? video.id : null, video ? video.width : null, video ? video.height : null, poster ? poster.id : null, now, now, repost ? repost.id : null);
  const stmts = [insert];
  if (photo) stmts.push(env.DB.prepare('UPDATE feed_photos SET post_id = ? WHERE id = ?').bind(id, photo.id));
  if (video) stmts.push(env.DB.prepare('UPDATE feed_videos SET post_id = ? WHERE id = ?').bind(id, video.id));
  if (poster) stmts.push(env.DB.prepare('UPDATE feed_photos SET post_id = ? WHERE id = ?').bind(id, poster.id));
  await env.DB.batch(stmts);
  let notified = 0;
  if (repost) await notifyOwner(env, repost.author_id, 'feed_share', official ? FEED_SYSTEM : user.id, id, repost.title || repost.body);
  if (!official) await notifyConnections(env, user.id, 'feed_post', id, f.title || f.body || (repost && (repost.title || repost.body)));
  else if (b.notifyAll) {
    // The same as an admin announcement: every active member gets a notification that opens the post.
    const say = String(f.title || f.body || 'New post from InhinyeroPH').replace(/\s+/g, ' ').trim().slice(0, 300);
    await env.DB.prepare(`INSERT INTO notifications (id, user_id, type, actor_id, target, text, created_at)
      SELECT ${NOTIF_ID}, id, 'announcement', ?, ?, ?, ? FROM users WHERE status = 'active'`).bind(user.id, '#post-' + id, say, now).run();
    notified = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'active'").first('n');
  }
  await notifyMentions(env, mentioned, user.id, 'post', 'post:' + id, f.title || f.body);
  return json({ ...(await feedOne(env, id, user)), notified });
}

// Photo upload: the raw image bytes, already shrunk by the browser. Returns an id to send with the new post.
const FEED_PHOTO_MAX = 1500000;
const FEED_PHOTO_TYPES = {
  'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': b => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
};
async function feedPhotoUpload(req, env, url) {
  const user = await requireUser(req, env);
  const mime = String(req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (!Object.hasOwn(FEED_PHOTO_TYPES, mime)) fail(415, 'Photos must be JPG, PNG or WebP.');
  if (Number(req.headers.get('Content-Length') || 0) > FEED_PHOTO_MAX) fail(413, 'That photo is too large.');
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) fail(400, 'The photo is empty.');
  if (bytes.length > FEED_PHOTO_MAX) fail(413, 'That photo is too large.');
  if (!FEED_PHOTO_TYPES[mime](bytes)) fail(415, 'That file is not a JPG, PNG or WebP photo.');
  const dim = v => Math.min(10000, Math.max(1, Math.round(Number(v) || 0)));
  const w = dim(url.searchParams.get('w')), h = dim(url.searchParams.get('h'));
  const limited = 'You have uploaded a lot of photos recently. Please wait a while before adding another.';
  await throttle(env, [[`feed-photo:${user.id}`, 20, 3600000, limited], [`feed-photo-day:${user.id}`, 60, DAY, limited]]);
  await note(env, `feed-photo:${user.id}`);
  await note(env, `feed-photo-day:${user.id}`);
  const id = newId('p'), now = Date.now();
  // Photos that were uploaded but never posted are cleared after a day.
  await env.DB.batch([
    env.DB.prepare('DELETE FROM feed_photos WHERE owner_id = ? AND post_id IS NULL AND created_at < ?').bind(user.id, now - DAY),
    env.DB.prepare('INSERT INTO feed_photos (id, owner_id, post_id, mime, width, height, bytes, data, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)')
      .bind(id, user.id, mime, w, h, bytes.length, bytes, now),
  ]);
  return json({ id, w, h });
}

// Video upload: the raw video bytes (MP4, WebM or MOV, up to 50 MB), stored in R2. Returns an id for the new post.
const FEED_VIDEO_MAX = 50 * 1024 * 1024;
const FEED_VIDEO_TYPES = {
  'video/mp4': b => b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70,       // ....ftyp
  'video/quicktime': b => b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70,
  'video/webm': b => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
};
async function feedVideoUpload(req, env, url) {
  const user = await requireUser(req, env);
  needName(user);
  if (!env.MEDIA) fail(503, 'Video uploads are not available right now.');
  const mime = String(req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (!Object.hasOwn(FEED_VIDEO_TYPES, mime)) fail(415, 'Videos must be MP4, WebM or MOV.');
  const size = Number(req.headers.get('Content-Length') || 0);
  if (size > FEED_VIDEO_MAX) fail(413, 'That video is larger than 50 MB.');
  const limited = 'You have uploaded a lot of videos recently. Please wait a while before adding another.';
  await throttle(env, [[`feed-video:${user.id}`, 6, 3600000, limited], [`feed-video-day:${user.id}`, 15, DAY, limited]]);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length < 16) fail(400, 'The video is empty.');
  if (bytes.length > FEED_VIDEO_MAX) fail(413, 'That video is larger than 50 MB.');
  if (!FEED_VIDEO_TYPES[mime](bytes)) fail(415, 'That file is not an MP4, WebM or MOV video.');
  await note(env, `feed-video:${user.id}`);
  await note(env, `feed-video-day:${user.id}`);
  const q = url.searchParams, dim = v => Math.min(10000, Math.max(1, Math.round(Number(v) || 0)));
  const w = dim(q.get('w')), h = dim(q.get('h')), duration = Math.max(0, Math.min(36000, Number(q.get('d')) || 0));
  const id = newId('v'), now = Date.now();
  await env.MEDIA.put(`videos/${id}`, bytes, { httpMetadata: { contentType: mime } });
  // Videos that were uploaded but never posted are removed after a day (file and row).
  const stale = await env.DB.prepare('SELECT id FROM feed_videos WHERE owner_id = ? AND post_id IS NULL AND created_at < ?').bind(user.id, now - DAY).all();
  if (stale.results.length) {
    await env.MEDIA.delete(stale.results.map(r => `videos/${r.id}`));
    await env.DB.prepare(`DELETE FROM feed_videos WHERE id IN (${stale.results.map(() => '?').join(',')})`).bind(...stale.results.map(r => r.id)).run();
  }
  await env.DB.prepare('INSERT INTO feed_videos (id, owner_id, post_id, mime, width, height, duration, bytes, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, mime, w, h, duration, bytes.length, now).run();
  return json({ id, w, h });
}

// Voice messages recorded in the browser: WebM/Opus (Chrome, Edge, Firefox), MP4/AAC (Safari) or Ogg. Up to 5 minutes.
const DM_VOICE_MAX = 10 * 1024 * 1024;
const DM_VOICE_TYPES = {
  'audio/webm': b => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
  'audio/mp4': b => b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70,
  'audio/ogg': b => b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53,
};
// Reads the first bytes of an upload (to check its type) and passes the whole body on to R2 as a stream, so a large
// file (up to 100 MB on Professional Plus) is never held in the Worker's memory. Browsers send Content-Length for files.
async function uploadStream(req, max, tooBig) {
  const size = Number(req.headers.get('Content-Length') || 0);
  if (!size || !req.body) fail(411, 'The upload has no length. Please try again.');
  if (size > max) fail(413, tooBig);
  const reader = req.body.getReader(), parts = [];
  let got = 0;
  while (got < 8192) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; }
  const head = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { head.set(p, at); at += p.length; }
  const { readable, writable } = new FixedLengthStream(size);
  const put = async (bucket, key, opts) => {
    const w = writable.getWriter();
    const pump = (async () => {
      try { await w.write(head); for (;;) { const { done, value } = await reader.read(); if (done) break; await w.write(value); } await w.close(); }
      catch (e) { await w.abort(e).catch(() => {}); throw e; }
    })();
    try { await Promise.all([bucket.put(key, readable, opts), pump]); }
    catch (e) { await bucket.delete(key).catch(() => {}); fail(400, 'The upload did not finish. Please try again.'); }
  };
  return { head, size, put };
}
const mbText = n => Math.round(n / 1048576) + ' MB';
const tooBigText = (what, user) => `That ${what} is larger than ${mbText(attachMax(user))}, the limit on your ${PLANS[planOf(user).key].name} plan.`
  + (planOf(user).key === 'professional_plus' || (user && user.role === 'admin') ? '' : ' Upgrade your plan to send larger files.');

async function dmMediaUpload(req, env, url, user) {
  needName(user);
  if (!env.MEDIA) fail(503, 'Photo and video sending is not available right now.');
  const k = url.searchParams.get('kind'), kind = k === 'video' || k === 'voice' || k === 'file' ? k : 'photo';
  if (kind === 'file') return dmFileUpload(req, env, url, user);
  const mime = String(req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const types = kind === 'video' ? FEED_VIDEO_TYPES : kind === 'voice' ? DM_VOICE_TYPES : FEED_PHOTO_TYPES;
  // Videos follow the plan's attachment limit (Messages only; Feed videos stay at FEED_VIDEO_MAX).
  const max = kind === 'video' ? attachMax(user) : kind === 'voice' ? DM_VOICE_MAX : FEED_PHOTO_MAX;
  const tooBig = kind === 'video' ? tooBigText('video', user) : kind === 'voice' ? 'That voice message is too long.' : 'That photo is too large.';
  const wrongType = kind === 'video' ? 'Videos must be MP4, WebM or MOV.' : kind === 'voice' ? 'That recording format is not supported.' : 'Photos must be JPG, PNG or WebP.';
  if (!Object.hasOwn(types, mime)) fail(415, wrongType);
  if (Number(req.headers.get('Content-Length') || 0) > max) fail(413, tooBig);
  const limited = 'You have sent a lot of photos and videos recently. Please wait a while before sending another.';
  await throttle(env, [[`dm-media:${user.id}`, 40, 3600000, limited], [`dm-media-day:${user.id}`, 150, DAY, limited]]);
  const up = await uploadStream(req, max, tooBig), bytes = up.head;
  if (up.size < 16 || bytes.length < 16) fail(400, 'The file is empty.');
  if (!types[mime](bytes)) fail(415, kind === 'video' ? 'That file is not an MP4, WebM or MOV video.' : kind === 'voice' ? 'That file is not a voice recording.' : 'That file is not a JPG, PNG or WebP photo.');
  await note(env, `dm-media:${user.id}`);
  await note(env, `dm-media-day:${user.id}`);
  const q = url.searchParams, dim = v => Math.min(10000, Math.max(1, Math.round(Number(v) || 0)));
  const w = dim(q.get('w')), h = dim(q.get('h')), duration = kind === 'photo' ? 0 : Math.max(0, Math.min(36000, Number(q.get('d')) || 0));
  const id = newId('a'), now = Date.now();
  await up.put(env.MEDIA, `dm/${id}`, { httpMetadata: { contentType: mime } });
  // Files attached but never sent are removed after a day (file and row).
  const stale = await env.DB.prepare('SELECT id FROM dm_media WHERE owner_id = ? AND message_id IS NULL AND created_at < ?').bind(user.id, now - DAY).all();
  if (stale.results.length) {
    await env.MEDIA.delete(stale.results.map(r => `dm/${r.id}`)).catch(() => {});
    await env.DB.prepare(`DELETE FROM dm_media WHERE id IN (${stale.results.map(() => '?').join(',')})`).bind(...stale.results.map(r => r.id)).run();
  }
  await env.DB.prepare('INSERT INTO dm_media (id, owner_id, message_id, kind, mime, width, height, duration, bytes, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, kind, mime, w, h, duration, up.size, now).run();
  return json({ id, kind, w, h });
}

// Files sent in Messages: documents and drawings engineers share. The type comes from the file's extension (never from
// the browser), and the first bytes must match it. Files are always served as downloads, with no script allowed.
const isZip = b => b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5 || b[2] === 7);
const isOle = b => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
const isPlain = b => !b.subarray(0, 8192).includes(0);
const DM_FILE_TYPES = {
  pdf: ['application/pdf', b => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46],
  doc: ['application/msword', isOle], xls: ['application/vnd.ms-excel', isOle], ppt: ['application/vnd.ms-powerpoint', isOle],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', isZip],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', isZip],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', isZip],
  zip: ['application/zip', isZip],
  // Android apps (e.g. a test build of the InhinyeroPH app). Served as a download like every file; the chat card
  // warns to install only apps from people you trust.
  apk: ['application/vnd.android.package-archive', isZip],
  txt: ['text/plain', isPlain], csv: ['text/csv', isPlain], dxf: ['application/dxf', isPlain],
  dwg: ['application/acad', b => b[0] === 0x41 && b[1] === 0x43 && b[2] === 0x31],   // AC1xxx
};
async function dmFileUpload(req, env, url, user) {
  const name = String(url.searchParams.get('name') || '').replace(/[\x00-\x1f\x7f\/\\]/g, '').trim().slice(-120);
  const ext = (name.match(/\.([a-z0-9]{2,5})$/i) || [])[1];
  const type = ext && DM_FILE_TYPES[ext.toLowerCase()];
  if (!type) fail(415, 'You can send PDF, Word, Excel, PowerPoint, text, CSV, ZIP, DWG, DXF or APK files.');
  // The plan's attachment limit (PLAN_LIMITS).
  const max = attachMax(user), tooBig = tooBigText('file', user);
  if (Number(req.headers.get('Content-Length') || 0) > max) fail(413, tooBig);
  const limited = 'You have sent a lot of files recently. Please wait a while before sending another.';
  await throttle(env, [[`dm-media:${user.id}`, 40, 3600000, limited], [`dm-media-day:${user.id}`, 150, DAY, limited]]);
  const up = await uploadStream(req, max, tooBig), bytes = up.head;
  if (!bytes.length) fail(400, 'The file is empty.');
  if (!type[1](bytes)) fail(415, `That file is not a real .${ext.toLowerCase()} file.`);
  await note(env, `dm-media:${user.id}`);
  await note(env, `dm-media-day:${user.id}`);
  const id = newId('a'), now = Date.now();
  await up.put(env.MEDIA, `dm/${id}`, { httpMetadata: { contentType: type[0] } });
  await env.DB.prepare("INSERT INTO dm_media (id, owner_id, message_id, kind, mime, width, height, duration, bytes, created_at, name) VALUES (?, ?, NULL, 'file', ?, 0, 0, 0, ?, ?, ?)")
    .bind(id, user.id, type[0], up.size, now, name).run();
  return json({ id, kind: 'file', name, size: up.size });
}

// Streams a file from R2, with byte ranges so video players can seek.
async function serveR2(req, env, key, mime, total, cache, extra = {}) {
  const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (!env.MEDIA) return notFound();
  const headers = {
    'Content-Type': mime, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': cache, ...extra,
  };
  let start = 0, end = total - 1, partial = false;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || '');
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(total - 1, Number(m[2])); }
    else { start = Math.max(0, total - Number(m[2])); }
    if (start > end || start >= total) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${total}` } });
    partial = true;
  }
  const length = end - start + 1;
  const range = partial ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {};
  if (req.method === 'HEAD') return new Response(null, { status: partial ? 206 : 200, headers: { ...headers, 'Content-Length': String(length), ...range } });
  const obj = await env.MEDIA.get(key, partial ? { range: { offset: start, length } } : undefined);
  if (!obj) return notFound();
  return new Response(obj.body, { status: partial ? 206 : 200, headers: { ...headers, 'Content-Length': String(length), ...range } });
}

// Streams a posted video from R2, with byte ranges so players can seek.
async function feedVideoGet(req, env, id) {
  const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (!env.MEDIA) return notFound();
  const row = await env.DB.prepare(`SELECT v.mime, v.bytes FROM feed_videos v JOIN feed_posts p ON p.id = v.post_id
    WHERE v.id = ? AND p.deleted = 0 AND p.video_id = v.id`).bind(id).first();
  if (!row) return notFound();
  const total = row.bytes;
  const headers = {
    'Content-Type': row.mime, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'public, max-age=86400, s-maxage=600',
  };
  let start = 0, end = total - 1, partial = false;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || '');
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(total - 1, Number(m[2])); }
    else { start = Math.max(0, total - Number(m[2])); }
    if (start > end || start >= total) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${total}` } });
    partial = true;
  }
  const length = end - start + 1;
  if (req.method === 'HEAD') return new Response(null, { status: partial ? 206 : 200, headers: { ...headers, 'Content-Length': String(length), ...(partial ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}) } });
  const obj = await env.MEDIA.get(`videos/${id}`, partial ? { range: { offset: start, length } } : undefined);
  if (!obj) return notFound();
  return new Response(obj.body, {
    status: partial ? 206 : 200,
    headers: { ...headers, 'Content-Length': String(length), ...(partial ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}) },
  });
}

async function feedPhotoGet(env, id) {
  const r = await env.DB.prepare(`SELECT f.mime, f.data FROM feed_photos f JOIN feed_posts p ON p.id = f.post_id
    WHERE f.id = ? AND p.deleted = 0 AND (p.photo_id = f.id OR p.video_poster = f.id)`).bind(id).first();
  if (!r) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  return new Response(r.data instanceof ArrayBuffer ? r.data : new Uint8Array(r.data), {
    headers: {
      'Content-Type': r.mime, 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      // Short shared cache so a deleted post's photo stops showing soon; browsers keep it for a day.
      'Cache-Control': 'public, max-age=86400, s-maxage=600',
    },
  });
}

async function feedEdit(req, env, id) {
  const user = await requireUser(req, env);
  const row = (await env.DB.prepare('SELECT author_id, kind, body, photo_id, video_id, repost_id FROM feed_posts WHERE id = ? AND deleted = 0').bind(id).first()) || fail(404, 'That post no longer exists.');
  if (row.author_id !== user.id) fail(403, 'You can only edit your own posts.');
  if (row.kind === 'forum') fail(400, 'This post is a forum discussion. Open it in the Forum to change it.');
  const f = feedFields(await readJson(req), row.kind, !!(row.photo_id || row.video_id || row.repost_id));
  const { text: fbody, ids: mentioned } = await saveMentions(env, f.body);
  f.body = fbody;
  const now = Date.now();
  await env.DB.prepare('UPDATE feed_posts SET discipline = ?, title = ?, body = ?, tag = ?, edited_at = ?, updated_at = ? WHERE id = ?')
    .bind(f.discipline, f.title, f.body, f.tag, now, now, id).run();
  await notifyMentions(env, await newMentionIds(env, mentioned, row.body), user.id, 'post', 'post:' + id, f.title || f.body);
  return json(await feedOne(env, id, user));
}

// Soft delete, like the forum. Authors delete their own posts and comments, post authors may remove comments on
// their posts, and moderators may remove anything. Open reports about the content are settled automatically.
async function feedDelete(req, env, type, id) {
  const user = await requireUser(req, env);
  let thread = null;
  if (type === 'post') {
    const row = (await env.DB.prepare('SELECT author_id, thread_id FROM feed_posts WHERE id = ? AND deleted = 0').bind(id).first()) || fail(404, 'That post no longer exists.');
    if (row.author_id !== user.id && !isMod(user)) fail(403, 'You can only delete your own posts.');
    thread = row.thread_id;
  } else {
    const row = (await env.DB.prepare(`SELECT c.author_id, p.author_id AS post_author FROM feed_comments c JOIN feed_posts p ON p.id = c.post_id
      WHERE c.id = ? AND c.deleted = 0`).bind(id).first()) || fail(404, 'That comment no longer exists.');
    if (row.author_id !== user.id && row.post_author !== user.id && !isMod(user)) fail(403, 'You can only delete your own comments, or comments on your posts.');
  }
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(`UPDATE ${REPORT_TABLES[type]} SET deleted = 1, deleted_by = ?, updated_at = ? WHERE id = ?`).bind(user.id, now, id),
    env.DB.prepare("UPDATE forum_reports SET status = 'removed', resolved_by = ?, resolved_at = ? WHERE target_type = ? AND target_id = ? AND status = 'open'").bind(user.id, now, type, id),
    // A forum discussion's feed card: deleting it deletes the discussion too.
    ...(thread ? [
      env.DB.prepare('UPDATE forum_threads SET deleted = 1, deleted_by = ?, updated_at = ? WHERE id = ? AND deleted = 0').bind(user.id, now, thread),
      env.DB.prepare("UPDATE forum_reports SET status = 'removed', resolved_by = ?, resolved_at = ? WHERE target_type = 'thread' AND target_id = ? AND status = 'open'").bind(user.id, now, thread),
    ] : []),
  ]);
  return json({ ok: true });
}

// Set, change or remove the member's reaction to a post. The old /helpful route ({ on }) still works and means Like.
async function feedReact(req, env, id, route) {
  const user = await requireUser(req, env);
  const post = (await env.DB.prepare('SELECT author_id, title, body FROM feed_posts WHERE id = ? AND deleted = 0').bind(id).first()) || fail(404, 'That post no longer exists.');
  const b = await readJson(req);
  const kind = route === 'helpful' ? (b.on ? 'like' : null) : b.kind ? String(b.kind) : null;
  if (kind && !FEED_REACTIONS.includes(kind)) fail(400, 'Unknown reaction.');
  if (kind) await env.DB.prepare(`INSERT INTO feed_reactions (post_id, user_id, created_at, kind) VALUES (?, ?, ?, ?)
    ON CONFLICT (post_id, user_id) DO UPDATE SET kind = excluded.kind`).bind(id, user.id, Date.now(), kind).run();
  else await env.DB.prepare('DELETE FROM feed_reactions WHERE post_id = ? AND user_id = ?').bind(id, user.id).run();
  if (kind) await notifyReaction(env, post.author_id, 'feed_reaction', user.id, id, `${REACT_LABEL[kind]}|${post.title || post.body}`);
  else await unnotify(env, post.author_id, 'feed_reaction', user.id, id);
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n, json_object(${FEED_REACTIONS.map(k => `'${k}', SUM(kind = '${k}')`).join(', ')}) AS rkinds,
    (SELECT json_group_array(u) FROM (SELECT user_id AS u FROM feed_reactions WHERE post_id = ?1 ORDER BY created_at DESC LIMIT 3)) AS rby
    FROM feed_reactions WHERE post_id = ?1`).bind(id).first();
  const rby = feedReactors(r.rby);
  return json({ helpful: r.n, reactions: feedReactionCounts(r.rkinds), my: kind, mine: !!kind, rby, authors: await feedAuthors(env, rby) });
}

// Everyone who reacted to a post, newest first, for the "who reacted" list (like Facebook's).
async function feedReactorList(env, id) {
  const post = await env.DB.prepare('SELECT 1 FROM feed_posts WHERE id = ? AND deleted = 0').bind(id).first();
  if (!post) fail(404, 'That post no longer exists.');
  const rows = await env.DB.prepare(`SELECT x.user_id, x.kind, x.created_at FROM feed_reactions x JOIN users u ON u.id = x.user_id
    WHERE x.post_id = ? AND u.status = 'active' ORDER BY x.created_at DESC LIMIT 300`).bind(id).all();
  const authors = {};
  for (let i = 0; i < rows.results.length; i += 90) Object.assign(authors, await feedAuthors(env, rows.results.slice(i, i + 90).map(r => r.user_id)));
  return json({ list: rows.results.map(r => ({ user: r.user_id, kind: r.kind, at: r.created_at })), authors });
}

async function feedComments(env, postId, user) {
  const post = (await env.DB.prepare('SELECT author_id FROM feed_posts WHERE id = ? AND deleted = 0').bind(postId).first()) || fail(404, 'That post no longer exists.');
  const [rows, rx] = await env.DB.batch([
    env.DB.prepare(`SELECT c.id, c.author_id, c.body, c.created_at, c.parent_id FROM feed_comments c WHERE c.post_id = ? AND c.deleted = 0
      AND (c.parent_id IS NULL OR EXISTS (SELECT 1 FROM feed_comments q WHERE q.id = c.parent_id AND q.deleted = 0)) ORDER BY c.created_at LIMIT 500`).bind(postId),
    env.DB.prepare(`SELECT comment_id, kind, COUNT(*) AS n, SUM(user_id = ?) AS mine FROM feed_comment_reactions
      WHERE comment_id IN (SELECT id FROM feed_comments WHERE post_id = ? AND deleted = 0) GROUP BY comment_id, kind`).bind(user ? user.id : '', postId),
  ]);
  const react = {};
  for (const r of rx.results) { const o = react[r.comment_id] || (react[r.comment_id] = { reactions: {}, my: null }); o.reactions[r.kind] = r.n; if (r.mine) o.my = r.kind; }
  const comments = rows.results.map(r => {
    const own = !!user && r.author_id === user.id, x = react[r.id] || { reactions: {}, my: null };
    return { id: r.id, author: r.author_id, parent: r.parent_id || null, body: r.body, created: r.created_at, own, canDelete: own || (!!user && (post.author_id === user.id || isMod(user))), reactions: x.reactions, my: x.my };
  });
  await freshMentions(env, comments, ['body']);
  return { comments, authors: await feedAuthors(env, comments.map(c => c.author)) };
}

async function feedCommentReact(req, env, commentId) {
  const user = await requireUser(req, env);
  const c = (await env.DB.prepare(`SELECT c.id, c.post_id, c.author_id, c.body FROM feed_comments c JOIN feed_posts p ON p.id = c.post_id
    WHERE c.id = ? AND c.deleted = 0 AND p.deleted = 0`).bind(commentId).first()) || fail(404, 'That comment no longer exists.');
  const b = await readJson(req);
  const kind = b.kind ? String(b.kind) : null;
  if (kind && !FEED_REACTIONS.includes(kind)) fail(400, 'Unknown reaction.');
  if (kind) await env.DB.prepare(`INSERT INTO feed_comment_reactions (comment_id, user_id, kind, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (comment_id, user_id) DO UPDATE SET kind = excluded.kind`).bind(c.id, user.id, kind, Date.now()).run();
  else await env.DB.prepare('DELETE FROM feed_comment_reactions WHERE comment_id = ? AND user_id = ?').bind(c.id, user.id).run();
  if (kind) await notifyReaction(env, c.author_id, 'comment_reaction', user.id, c.post_id, `${REACT_LABEL[kind]}|${c.body}`);
  else await unnotify(env, c.author_id, 'comment_reaction', user.id, c.post_id);
  const rows = await env.DB.prepare('SELECT kind, COUNT(*) AS n FROM feed_comment_reactions WHERE comment_id = ? GROUP BY kind').bind(c.id).all();
  return json({ reactions: Object.fromEntries(rows.results.map(r => [r.kind, r.n])), my: kind });
}

async function feedComment(req, env, postId) {
  const user = await requireUser(req, env);
  needName(user);
  const b = await readJson(req);
  const { text: body, ids: mentioned } = await saveMentions(env, text(b.body, 1, 2000, 'The comment'));
  const post = await env.DB.prepare('SELECT author_id FROM feed_posts WHERE id = ? AND deleted = 0').bind(postId).first();
  if (!post) fail(404, 'That post no longer exists.');
  // A reply goes under a top-level comment of the same post (a reply to a reply joins that comment's thread).
  let parent = null;
  if (b.parentId != null && b.parentId !== '') {
    if (!FEED_ID.test(String(b.parentId))) fail(400, 'That comment no longer exists.');
    const row = await env.DB.prepare('SELECT id, author_id, parent_id FROM feed_comments WHERE id = ? AND post_id = ? AND deleted = 0').bind(String(b.parentId), postId).first();
    if (!row) fail(404, 'That comment no longer exists.');
    parent = row.parent_id ? await env.DB.prepare('SELECT id, author_id FROM feed_comments WHERE id = ? AND deleted = 0').bind(row.parent_id).first() : row;
    if (!parent) fail(404, 'That comment no longer exists.');
    parent.replyTo = row.author_id;
  }
  await throttle(env, [[`feed-comment:${user.id}`, 60, 3600000, 'You have commented a lot recently. Please wait a while before commenting again.']]);
  await note(env, `feed-comment:${user.id}`);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO feed_comments (id, post_id, author_id, body, created_at, updated_at, parent_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(newId('k'), postId, user.id, body, now, now, parent ? parent.id : null).run();
  const told = [post.author_id];
  if (parent) {
    for (const who of new Set([parent.author_id, parent.replyTo])) {
      if (who && who !== post.author_id) { await notifyOwner(env, who, 'comment_reply', user.id, postId, body); told.push(who); }
    }
  }
  await notifyOwner(env, post.author_id, 'feed_comment', user.id, postId, body);
  await notifyMentions(env, mentioned, user.id, 'comment', 'post:' + postId, body, told);
  return json(await feedComments(env, postId, user));
}

// ---------------------------------------------------------------- connections
// Members connect like on LinkedIn: one asks, the other accepts. Connected members can message each other, and each
// sees the other's new feed posts and forum discussions in their notifications and in "For you".

// Account ids of a member's accepted connections. Bind the member's id three times.
const CONNECTED_IDS = `SELECT CASE WHEN user_a = ? THEN user_b ELSE user_a END AS id FROM connections
  WHERE (user_a = ? OR user_b = ?) AND status = 'accepted'`;

async function areConnected(env, x, y) {
  const [a, b] = dmPair(x, y);
  return !!(await env.DB.prepare("SELECT 1 FROM connections WHERE user_a = ? AND user_b = ? AND status = 'accepted'").bind(a, b).first());
}

// Statements that remove a deleted account's connections and notifications (added to the delete batch).
async function forgetAvatars(env, id) {
  if (!env.MEDIA) return;
  try { const l = await env.MEDIA.list({ prefix: `avatars/${id}/` }); if (l.objects.length) await env.MEDIA.delete(l.objects.map(o => o.key)); } catch (_) {}
}
// ---------------------------------------------------------------- profile sections
// The member's professional profile (build/static/sections.js): one JSON object, a list of entries per section.
// Each field is [key, max length, kind]; kind 'm' = YYYY-MM, 'd' = YYYY-MM-DD, 'n' = number, 'u' = http(s) link,
// 'p' = private (kept for the member's own CV, never shown to others).
const SEC_TEXT = 4000;
const SEC_FIELDS = {
  experience: [['title', 120], ['company', 120], ['employment', 40], ['location', 120], ['start', 7, 'm'], ['end', 7, 'm'], ['discipline', 80], ['description', SEC_TEXT]],
  education: [['school', 160], ['degree', 160], ['field', 120], ['location', 120], ['start', 7, 'm'], ['end', 7, 'm'], ['honors', 200], ['description', SEC_TEXT]],
  projects: [['title', 160], ['role', 120], ['company', 120], ['sector', 60], ['location', 120], ['start', 7, 'm'], ['end', 7, 'm'], ['description', SEC_TEXT], ['url', 500, 'u']],
  about: [['headline', 160], ['description', SEC_TEXT], ['specialization', 300]],
  skills: [['name', 100], ['category', 60], ['level', 30], ['years', 4, 'n'], ['description', 1000]],
  licenses: [['name', 160], ['issuer', 160], ['number', 60, 'p'], ['issued', 7, 'm'], ['expires', 7, 'm'], ['url', 500, 'u'], ['description', 1000]],
  training: [['title', 200], ['provider', 160], ['type', 40], ['start', 10, 'd'], ['end', 10, 'd'], ['hours', 6, 'n'], ['cpd', 6, 'n'], ['mode', 20], ['certificate', 80, 'p'], ['url', 500, 'u'], ['description', 2000]],
  publications: [['title', 250], ['publisher', 160], ['authors', 300], ['date', 10, 'd'], ['doi', 120], ['url', 500, 'u'], ['description', SEC_TEXT]],
  organizations: [['name', 160], ['role', 120], ['chapter', 120], ['start', 7, 'm'], ['end', 7, 'm'], ['url', 500, 'u'], ['description', 2000]],
};
const SEC_REQUIRED = {
  experience: ['title', 'company'], education: ['school', 'degree'], projects: ['title'], about: ['headline', 'description'],
  skills: ['name'], licenses: ['name', 'issuer'], training: ['title', 'provider'],
  publications: ['title'], organizations: ['name', 'role'],
};
const SEC_MAX = 40, SEC_BYTES = 110000;

function cleanSections(input) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {}, out = {};
  for (const [id, fields] of Object.entries(SEC_FIELDS)) {
    const list = Array.isArray(src[id]) ? src[id] : [];
    const rows = [];
    for (const raw of list.slice(0, id === 'about' ? 1 : SEC_MAX)) {
      if (!raw || typeof raw !== 'object') continue;
      const e = {};
      for (const [k, max, kind] of fields) {
        let v = raw[k];
        if (v === undefined || v === null) continue;
        v = String(v).replace(/\r\n?/g, '\n').trim().slice(0, max);
        if (!v) continue;
        if (kind === 'm' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) continue;
        if (kind === 'd' && !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) continue;
        if (kind === 'n') { const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > 9999) continue; v = String(Math.round(n * 10) / 10); }
        if (kind === 'u') { try { const u = new URL(v); if (u.protocol !== 'https:' && u.protocol !== 'http:') continue; v = u.href; } catch { continue; } }
        e[k] = v;
      }
      if (SEC_REQUIRED[id].every(k => e[k])) rows.push(e);
    }
    out[id] = rows;
  }
  return out;
}
// What other members see: the private fields are left out.
function publicSections(data) {
  const out = {};
  for (const [id, fields] of Object.entries(SEC_FIELDS)) {
    const priv = fields.filter(f => f[2] === 'p').map(f => f[0]);
    out[id] = (data[id] || []).map(e => { const c = { ...e }; for (const k of priv) delete c[k]; return c; });
  }
  return out;
}
async function loadSections(env, userId) {
  const row = await env.DB.prepare('SELECT data, updated_at FROM profile_sections WHERE user_id = ?').bind(userId).first();
  let data = {};
  try { data = row ? JSON.parse(row.data) : {}; } catch { data = {}; }
  return { sections: cleanSections(data), updated: row ? row.updated_at : 0 };
}
async function mySections(req, env) {
  const user = await requireUser(req, env);
  return json(await loadSections(env, user.id), 200, { 'Cache-Control': 'no-store' });
}
async function saveSections(req, env) {
  const user = await requireUser(req, env);
  const body = await readJson(req);
  const sections = cleanSections(body.sections);
  const text = JSON.stringify(sections);
  if (text.length > SEC_BYTES) fail(413, 'Your profile sections are too long. Shorten some descriptions and try again.');
  await throttle(env, [[`sections:${user.id}`, 300, DAY, 'You have saved your profile many times today. Please try again tomorrow.']]);
  await note(env, `sections:${user.id}`);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO profile_sections (user_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at')
    .bind(user.id, text, now).run();
  return json({ sections, updated: now });
}
// Signed-in members can read another member's sections (the private fields are left out).
async function memberSections(req, env, username) {
  const viewer = await requireUser(req, env);
  const row = await env.DB.prepare("SELECT id FROM users WHERE username = ? AND status = 'active'").bind(username).first();
  if (!row) fail(404, 'Member not found.');
  const { sections, updated } = await loadSections(env, row.id);
  return json({ sections: row.id === viewer.id ? sections : publicSections(sections), updated }, 200, { 'Cache-Control': 'no-store' });
}

// ---------------------------------------------------------------- recommendations
// Written by a connection; shown on the recommended member's profile after that member approves it (status 'shown').
// The member can hide or delete it but never change its words; the writer can edit it (it goes back to pending) or
// withdraw it. Removing the connection keeps approved recommendations; only connections can write new ones.
const REC_RELATIONS = ['Manager', 'Colleague', 'Client', 'Mentor', 'Direct report', 'Classmate', 'Other'];
const REC_MAX = 3000, REC_MIN = 20;
const REC_ID = "'r' || lower(hex(randomblob(10)))";
async function recSubject(env, username) {
  const row = await env.DB.prepare("SELECT id, username, role, profile, created_at, google_sub FROM users WHERE username = ? AND status = 'active'").bind(username).first();
  if (!row) fail(404, 'Member not found.');
  return row;
}
const recView = (r, author) => ({ id: r.id, relationship: r.relationship, body: r.body, status: r.status, created: r.created_at, updated: r.updated_at, approved: r.approved_at || 0, author });
async function recRoute(req, env, method, username) {
  const user = await requireUser(req, env);
  const subject = await recSubject(env, username);
  const own = subject.id === user.id;
  if (method === 'GET') {
    const rows = (await env.DB.prepare(`SELECT r.*, u.id AS uid, u.username, u.role, u.profile, u.created_at AS ucreated, u.google_sub
      FROM recommendations r JOIN users u ON u.id = r.author_id AND u.status = 'active'
      WHERE r.subject_id = ? ${own ? '' : "AND (r.status = 'shown' OR r.author_id = ?)"} ORDER BY COALESCE(r.approved_at, r.updated_at) DESC LIMIT 200`)
      .bind(...(own ? [subject.id] : [subject.id, user.id])).all()).results;
    const person = r => dmPerson({ id: r.uid, username: r.username, role: r.role, profile: r.profile, created_at: r.ucreated, google_sub: r.google_sub });
    const items = rows.map(r => recView(r, person(r)));
    const out = { items: own ? items : items.filter(i => i.status === 'shown' && i.author.id !== user.id), own };
    if (own) {
      // Connections who asked you to write for them.
      out.asked = (await env.DB.prepare(`SELECT q.note, q.created_at AS asked_at, u.id, u.username, u.role, u.profile, u.created_at, u.google_sub
        FROM recommendation_requests q JOIN users u ON u.id = q.subject_id AND u.status = 'active' WHERE q.author_id = ? AND q.declined_at = 0 ORDER BY q.created_at DESC LIMIT 50`)
        .bind(user.id).all()).results.map(r => ({ ...dmPerson(r), note: r.note, asked: r.asked_at }));
      // Your own requests still waiting for a reply (those who have written one are removed when they write it).
      out.waiting = (await env.DB.prepare(`SELECT q.note, q.created_at AS asked_at, u.id, u.username, u.role, u.profile, u.created_at, u.google_sub
        FROM recommendation_requests q JOIN users u ON u.id = q.author_id AND u.status = 'active' WHERE q.subject_id = ? AND q.declined_at = 0 ORDER BY q.created_at DESC LIMIT 50`)
        .bind(user.id).all()).results.map(r => ({ ...dmPerson(r), note: r.note, asked: r.asked_at }));
      out.sent = out.waiting.map(p => p.id);
    } else {
      const mine = items.find(i => i.author.id === user.id) || null;
      out.mine = mine;
      out.canWrite = await areConnected(env, user.id, subject.id);
      const q = await env.DB.prepare('SELECT note, created_at FROM recommendation_requests WHERE subject_id = ? AND author_id = ? AND declined_at = 0').bind(subject.id, user.id).first();
      out.asked = q ? { note: q.note, at: q.created_at } : null;
    }
    return json(out, 200, { 'Cache-Control': 'no-store' });
  }
  if (own) fail(400, 'You cannot write a recommendation for yourself.');
  if (method === 'POST') {
    if (!(await areConnected(env, user.id, subject.id))) fail(403, 'Only your connections can receive a recommendation from you. Connect first.');
    const body = await readJson(req);
    const text = String(body.body || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const relationship = REC_RELATIONS.includes(body.relationship) ? body.relationship : '';
    if (!relationship) fail(400, 'Choose how you know this member.');
    if (text.length < REC_MIN) fail(400, `Write at least ${REC_MIN} characters.`);
    if (text.length > REC_MAX) fail(400, `Keep it under ${REC_MAX} characters.`);
    await throttle(env, [[`rec-write:${user.id}`, 30, DAY, 'You have written many recommendations today. Please try again tomorrow.']]);
    await note(env, `rec-write:${user.id}`);
    const now = Date.now();
    const old = await env.DB.prepare('SELECT id, body, relationship FROM recommendations WHERE subject_id = ? AND author_id = ?').bind(subject.id, user.id).first();
    if (old && old.body === text && old.relationship === relationship) return recRoute(new Request(req.url, { headers: req.headers }), env, 'GET', username);
    await env.DB.batch([
      // A new or changed recommendation waits for the member's approval again.
      env.DB.prepare(`INSERT INTO recommendations (id, subject_id, author_id, relationship, body, status, created_at, updated_at)
        VALUES (${REC_ID}, ?, ?, ?, ?, 'pending', ?, ?)
        ON CONFLICT(subject_id, author_id) DO UPDATE SET relationship = excluded.relationship, body = excluded.body, status = 'pending', updated_at = excluded.updated_at`)
        .bind(subject.id, user.id, relationship, text, now, now),
      env.DB.prepare('DELETE FROM recommendation_requests WHERE subject_id = ? AND author_id = ?').bind(subject.id, user.id),
      env.DB.prepare("DELETE FROM notifications WHERE user_id = ? AND actor_id = ? AND type = 'rec_received' AND read_at IS NULL").bind(subject.id, user.id),
      env.DB.prepare("UPDATE notifications SET read_at = COALESCE(read_at, ?), seen_at = COALESCE(seen_at, ?) WHERE user_id = ? AND actor_id = ? AND type = 'rec_request'").bind(now, now, user.id, subject.id),
    ]);
    await notify(env, subject.id, 'rec_received', user.id, subject.username, '');
    return recRoute(new Request(req.url, { headers: req.headers }), env, 'GET', username);
  }
  if (method === 'DELETE') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM recommendations WHERE subject_id = ? AND author_id = ?').bind(subject.id, user.id),
      env.DB.prepare("DELETE FROM notifications WHERE user_id = ? AND actor_id = ? AND type = 'rec_received' AND read_at IS NULL").bind(subject.id, user.id),
    ]);
    return recRoute(new Request(req.url, { headers: req.headers }), env, 'GET', username);
  }
  fail(405, 'Method not allowed.');
}
// The recommended member shows, hides or deletes a recommendation written for them.
async function recDecide(req, env, id) {
  const user = await requireUser(req, env);
  const { action } = await readJson(req);
  const r = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ? AND subject_id = ?').bind(id, user.id).first();
  if (!r) fail(404, 'That recommendation is no longer there.');
  const now = Date.now();
  if (action === 'show') {
    await env.DB.prepare("UPDATE recommendations SET status = 'shown', approved_at = COALESCE(approved_at, ?) WHERE id = ?").bind(now, id).run();
    await env.DB.prepare("UPDATE notifications SET read_at = COALESCE(read_at, ?), seen_at = COALESCE(seen_at, ?) WHERE user_id = ? AND actor_id = ? AND type = 'rec_received'").bind(now, now, user.id, r.author_id).run();
    // The writer hears about the first approval only (not again after an edit is approved).
    if (r.status === 'pending' && !r.approved_at) await notify(env, r.author_id, 'rec_approved', user.id, user.username, '');
  } else if (action === 'hide') {
    await env.DB.prepare("UPDATE recommendations SET status = 'hidden' WHERE id = ?").bind(id).run();
  } else if (action === 'delete') {
    await env.DB.prepare('DELETE FROM recommendations WHERE id = ?').bind(id).run();
  } else fail(400, 'Unknown action.');
  return recRoute(new Request(req.url, { headers: req.headers }), env, 'GET', user.username);
}
// "Ask for a recommendation" from one of your connections.
async function recAsk(req, env) {
  const user = await requireUser(req, env);
  const body = await readJson(req);
  const other = await recSubject(env, String(body.username || '').toLowerCase());
  if (other.id === user.id) fail(400, 'Ask one of your connections.');
  if (!(await areConnected(env, user.id, other.id))) fail(403, 'You can ask only your connections.');
  const done = await env.DB.prepare('SELECT status FROM recommendations WHERE subject_id = ? AND author_id = ?').bind(user.id, other.id).first();
  if (done) fail(409, 'This connection has already written you a recommendation.');
  const noteText = String(body.note || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const prev = await env.DB.prepare('SELECT created_at, declined_at FROM recommendation_requests WHERE subject_id = ? AND author_id = ?').bind(user.id, other.id).first();
  if (prev && prev.declined_at && Date.now() - prev.declined_at < 30 * DAY) fail(429, 'This connection declined your last request. You can ask them again 30 days after that.');
  if (prev && !prev.declined_at && Date.now() - prev.created_at < 7 * DAY) fail(429, 'You asked this connection in the last 7 days. Give them some time.');
  await throttle(env, [[`rec-ask:${user.id}`, 10, DAY, 'You have sent many requests today. Please try again tomorrow.']]);
  await note(env, `rec-ask:${user.id}`);
  await env.DB.prepare(`INSERT INTO recommendation_requests (subject_id, author_id, note, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(subject_id, author_id) DO UPDATE SET note = excluded.note, created_at = excluded.created_at, declined_at = 0`).bind(user.id, other.id, noteText, Date.now()).run();
  await notify(env, other.id, 'rec_request', user.id, user.username, noteText);
  return json({ ok: true });
}

// Take back a request you sent: it leaves their list, and their notification goes if they have not opened it.
async function recCancel(req, env) {
  const user = await requireUser(req, env);
  const body = await readJson(req);
  const other = await recSubject(env, String(body.username || '').toLowerCase());
  await env.DB.batch([
    env.DB.prepare('DELETE FROM recommendation_requests WHERE subject_id = ? AND author_id = ?').bind(user.id, other.id),
    env.DB.prepare("DELETE FROM notifications WHERE user_id = ? AND actor_id = ? AND type = 'rec_request' AND read_at IS NULL").bind(other.id, user.id),
  ]);
  return recRoute(new Request(req.url, { headers: req.headers }), env, 'GET', user.username);
}

// Decline a request someone sent you. They are not told; it leaves both lists, and they can ask again after 30 days.
async function recDecline(req, env) {
  const user = await requireUser(req, env);
  const body = await readJson(req);
  const other = await recSubject(env, String(body.username || '').toLowerCase());
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('UPDATE recommendation_requests SET declined_at = ? WHERE subject_id = ? AND author_id = ? AND declined_at = 0').bind(now, other.id, user.id),
    env.DB.prepare("UPDATE notifications SET read_at = COALESCE(read_at, ?), seen_at = COALESCE(seen_at, ?) WHERE user_id = ? AND actor_id = ? AND type = 'rec_request'").bind(now, now, user.id, other.id),
  ]);
  return recRoute(new Request(req.url, { headers: req.headers }), env, 'GET', String(body.view || user.username).toLowerCase());
}

const forgetUser = (env, id) => [
  env.DB.prepare('DELETE FROM connections WHERE user_a = ? OR user_b = ?').bind(id, id),
  env.DB.prepare('DELETE FROM notifications WHERE user_id = ? OR actor_id = ?').bind(id, id),
  env.DB.prepare('DELETE FROM feed_comment_reactions WHERE user_id = ?').bind(id),
  env.DB.prepare('DELETE FROM dm_members WHERE user_id = ?').bind(id),
  env.DB.prepare('DELETE FROM dm_thread_pins WHERE user_id = ?').bind(id),
  env.DB.prepare('DELETE FROM dm_reactions WHERE user_id = ?').bind(id),
  env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(id),
  env.DB.prepare('DELETE FROM fcm_tokens WHERE user_id = ?').bind(id),
  env.DB.prepare('DELETE FROM profile_sections WHERE user_id = ?').bind(id),
  env.DB.prepare('DELETE FROM recommendations WHERE subject_id = ? OR author_id = ?').bind(id, id),
  env.DB.prepare('DELETE FROM recommendation_requests WHERE subject_id = ? OR author_id = ?').bind(id, id),
];

async function connRoute(req, env, url, path, method) {
  const user = await currentUser(req, env);
  if (!user) fail(401, 'Log in to connect with other members.');
  if (path === '/api/connections' && method === 'GET') return json(await connList(env, user));
  const m = path.match(/^\/api\/connections\/(request|accept|remove)$/);
  if (!m || method !== 'POST') fail(404, 'Not found.');
  const username = String((await readJson(req)).username || '').trim().toLowerCase();
  const other = /^[a-z0-9_]{3,20}$/.test(username)
    ? await env.DB.prepare("SELECT id, username, profile FROM users WHERE username = ? AND status = 'active'").bind(username).first() : null;
  if (!other) fail(404, 'That member was not found.');
  if (other.id === user.id) fail(400, 'You cannot connect with yourself.');
  const [a, b] = dmPair(user.id, other.id), now = Date.now();
  const row = await env.DB.prepare('SELECT * FROM connections WHERE user_a = ? AND user_b = ?').bind(a, b).first();
  const db = env.DB;

  if (m[1] === 'request') {
    needName(user);
    if (row && row.status === 'accepted') return json(await connList(env, user));
    if (row && row.requester_id === user.id) return json(await connList(env, user)); // already asked
    if (row) { // they already asked you: asking back accepts
      await db.prepare("UPDATE connections SET status = 'accepted', updated_at = ? WHERE user_a = ? AND user_b = ?").bind(now, a, b).run();
      await notify(env, other.id, 'connect_accept', user.id, user.username, '');
      await clearRequestNotice(env, user.id, other.id, now);
      return json(await connList(env, user));
    }
    await throttle(env, [[`connect:${user.id}`, 50, DAY, 'You have sent many connection requests today. Please try again tomorrow.']]);
    await note(env, `connect:${user.id}`);
    await db.prepare("INSERT OR IGNORE INTO connections (user_a, user_b, requester_id, status, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?)")
      .bind(a, b, user.id, now, now).run();
    await notify(env, other.id, 'connect_request', user.id, user.username, '');
    return json(await connList(env, user));
  }
  if (m[1] === 'accept') {
    if (!row || row.status !== 'pending' || row.requester_id === user.id) fail(400, 'There is no connection request from that member.');
    await db.prepare("UPDATE connections SET status = 'accepted', updated_at = ? WHERE user_a = ? AND user_b = ?").bind(now, a, b).run();
    await notify(env, other.id, 'connect_accept', user.id, user.username, '');
    await clearRequestNotice(env, user.id, other.id, now);
    return json(await connList(env, user));
  }
  // remove: withdraw your request, decline theirs, or end a connection.
  if (row) {
    await db.batch([
      db.prepare('DELETE FROM connections WHERE user_a = ? AND user_b = ?').bind(a, b),
      // A request that was withdrawn or declined no longer waits in anyone's notifications.
      db.prepare("DELETE FROM notifications WHERE type = 'connect_request' AND ((user_id = ? AND actor_id = ?) OR (user_id = ? AND actor_id = ?))").bind(user.id, other.id, other.id, user.id),
    ]);
  }
  return json(await connList(env, user));
}

// The request notification stays in the list, read, once it has been answered.
const clearRequestNotice = (env, userId, actorId, now) => env.DB.prepare(
  "UPDATE notifications SET read_at = COALESCE(read_at, ?), seen_at = COALESCE(seen_at, ?) WHERE user_id = ? AND actor_id = ? AND type = 'connect_request'"
).bind(now, now, userId, actorId).run();

// Everyone the member is connected with, plus requests waiting either way.
async function connList(env, user) {
  const rows = await env.DB.prepare(`SELECT c.requester_id, c.status, c.updated_at, u.id, u.username, u.role, u.profile, u.created_at, u.google_sub
    FROM connections c JOIN users u ON u.id = CASE WHEN c.user_a = ?1 THEN c.user_b ELSE c.user_a END
    WHERE (c.user_a = ?1 OR c.user_b = ?1) AND u.status = 'active' ORDER BY c.updated_at DESC LIMIT 1000`).bind(user.id).all();
  const out = { connections: [], incoming: [], outgoing: [] };
  for (const r of rows.results) {
    const person = { ...dmPerson(r), memberId: r.id, since: r.updated_at };
    if (r.status === 'accepted') out.connections.push(person);
    else (r.requester_id === user.id ? out.outgoing : out.incoming).push(person);
  }
  return out;
}

// ---------------------------------------------------------------- mentions
// "@Name" picked from the mention list in Messenger, the Forum and the Feed (build/static/mention.js) is saved in the
// text as the token @[Name](username). The username is what counts: on saving, the name in each token is replaced by
// the member's current name (or the token becomes plain "@Name" when no active member has that username), and texts
// sent back to the page get current names again, so a renamed member shows their new name. Pages escape the name
// and the username when they turn a token into a profile link. Notification texts, pushes and emails show "@Name".
const MENTION_RE = /@\[([^\[\]\n]{1,120})\]\(([a-z0-9_]{3,20})\)/g;
const MENTION_MAX = 20;   // mentions that count per text; more stay plain text
// @everyone in a group chat: plain text (it names no member), so it is matched as a word, not a token.
const EVERYONE_RE = /(^|[^\w@\/.])@everyone(?![\w-])/i;
const hasEveryone = text => EVERYONE_RE.test(String(text ?? ''));
const mentionUsers = text => [...String(text ?? '').matchAll(MENTION_RE)].map(m => m[2]);
// The name in a mention: the full name without "Engr.", or the username for an old account with no name yet.
const mentionName = (p, username) => fullName(p) || username;
const mentionPlain = text => String(text ?? '').replace(MENTION_RE, (m, name) => '@' + name);

// username -> { id, name } for the active members named in the texts.
async function mentionNames(env, texts) {
  const names = [...new Set(texts.flatMap(mentionUsers))].slice(0, 450), map = new Map();
  for (let i = 0; i < names.length; i += 90) {
    const part = names.slice(i, i + 90);
    const rows = (await env.DB.prepare(`SELECT id, username, profile FROM users WHERE status = 'active' AND username IN (${part.map(() => '?').join(',')})`)
      .bind(...part).all()).results;
    for (const r of rows) map.set(r.username, { id: r.id, name: mentionName(parseProfile(r.profile), r.username) });
  }
  return map;
}
const withMentionNames = (text, map) => String(text ?? '').replace(MENTION_RE, (m, name, u) => {
  const p = map.get(u);
  return p ? `@[${p.name}](${u})` : '@' + name;
});
// Before saving: tokens get current names, unknown ones become plain text. Returns the text and the mentioned ids.
async function saveMentions(env, text) {
  if (!String(text ?? '').includes('@[')) return { text, ids: [] };
  const map = await mentionNames(env, [text]), ids = new Set();
  let n = 0;
  const out = String(text).replace(MENTION_RE, (m, name, u) => {
    const p = map.get(u);
    if (!p || n >= MENTION_MAX) return '@' + name;
    n++; ids.add(p.id);
    return `@[${p.name}](${u})`;
  });
  return { text: out, ids: [...ids] };
}
// Before sending texts to the page: current names in the given fields of each item (changed in place).
async function freshMentions(env, items, fields) {
  const has = v => typeof v === 'string' && v.includes('@[');
  const texts = items.flatMap(o => fields.map(f => o && o[f]).filter(has));
  if (!texts.length) return;
  const map = await mentionNames(env, texts);
  for (const o of items) for (const f of fields) if (o && has(o[f])) o[f] = withMentionNames(o[f], map);
}
// Ids mentioned in the new text but not in the old one (an edit notifies only people it adds).
async function newMentionIds(env, ids, oldText) {
  if (!ids.length) return ids;
  const before = await mentionNames(env, [oldText || '']);
  const old = new Set([...before.values()].map(p => p.id));
  return ids.filter(id => !old.has(id));
}

// The mention notification. where: post | comment | discussion | reply | g:<group name>.
// target: post:<feed post id> | thread:<forum thread id> | dm:<message thread id>, for follow() in connect.js.
async function notifyMentions(env, ids, actorId, where, target, body, skip = []) {
  const to = ids.filter(id => id && id !== actorId && !skip.includes(id));
  if (!to.length) return;
  const now = Date.now(), text = clip(`${where.replace(/\|/g, '/')}|${body}`, 160);
  await env.DB.batch(to.map(id => env.DB.prepare(
    `INSERT INTO notifications (id, user_id, type, actor_id, target, text, created_at) VALUES (${NOTIF_ID}, ?, 'mention', ?, ?, ?, ?)`
  ).bind(id, actorId, target, text, now)));
  queuePush(env, to, 'mention', actorId, target);
}

// The mention list: members whose name or username matches what follows the "@", connections first.
async function mentionSearch(req, env, url) {
  const user = await requireUser(req, env);
  const q = String(url.searchParams.get('q') || '').normalize('NFC').toLowerCase().replace(/^@/, '').trim().slice(0, 40);
  const [rows, conn] = await env.DB.batch([
    env.DB.prepare("SELECT id, username, role, profile, created_at, google_sub FROM users WHERE status = 'active' AND hidden_at = 0 AND id <> ?").bind(user.id),
    env.DB.prepare(CONNECTED_IDS).bind(user.id, user.id, user.id),
  ]);
  const mine = new Set(conn.results.map(r => r.id));
  const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const fq = fold(q);
  const list = [];
  for (const r of rows.results) {
    const p = parseProfile(r.profile);
    if (!hasName(p)) continue;   // members appear under their real name only
    const name = mentionName(p, r.username), plain = fold(name);
    const at = !fq ? 0 : plain.startsWith(fq) ? 0 : plain.split(/[\s'’-]+/).some(w => w.startsWith(fq)) ? 1
      : r.username.startsWith(fq) ? 2 : plain.includes(fq) ? 3 : -1;
    if (at < 0 || (!fq && !mine.has(r.id))) continue;
    list.push({ r, p, name, at, conn: mine.has(r.id) });
  }
  list.sort((a, b) => (b.conn - a.conn) || (a.at - b.at) || a.name.localeCompare(b.name));
  const people = list.slice(0, 8).map(({ r, p, name, conn }) => ({
    username: r.username, name, connected: conn, discipline: p.discipline || '',
    photo: typeof p.photo === 'string' && /^(data:image\/(jpeg|png|webp);base64,|\/api\/avatars\/)/.test(p.photo) ? p.photo : '',
  }));
  return json({ people }, 200, { 'Cache-Control': 'no-store' });
}

// ---------------------------------------------------------------- notifications
// The bell in the header. Clients poll GET /api/notifications/count; opening the bell lists the latest 40 and marks
// them seen (the red count clears); opening one marks it read.

const NOTIF_TYPES = ['connect_request', 'connect_accept', 'feed_post', 'forum_post', 'announcement', 'message',
  'feed_comment', 'feed_reaction', 'comment_reaction', 'forum_reply', 'forum_vote', 'group_message', 'mention',
  'rec_request', 'rec_received', 'rec_approved', 'comment_reply', 'feed_share'];
const REACT_LABEL = { like: 'Like', celebrate: 'Appreciate', support: 'Support', love: 'Love', insightful: 'Brilliant', eureka: 'Eureka!', funny: 'Smile' };
const NOTIF_ID = "'o' || lower(hex(randomblob(10)))";
const clip = (v, n) => mentionPlain(v || '').replace(/\s+/g, ' ').trim().slice(0, n);

const addNotice = (env, userId, type, actorId, target, text) => env.DB.prepare(
  `INSERT INTO notifications (id, user_id, type, actor_id, target, text, created_at) VALUES (${NOTIF_ID}, ?, ?, ?, ?, ?, ?)`
).bind(userId, type, actorId, target, clip(text, 160), Date.now()).run();
// A notification for one member, also sent as a web push to their devices that turned alerts on.
async function notify(env, userId, type, actorId, target, text) {
  await addNotice(env, userId, type, actorId, target, text);
  queuePush(env, [userId], type, actorId, target);
}

// Someone replied to or reacted on a member's own post, comment or forum reply. Never for yourself or the system.
async function notifyOwner(env, ownerId, type, actorId, target, text) {
  if (!ownerId || ownerId === actorId || ownerId === FEED_SYSTEM) return;
  await notify(env, ownerId, type, actorId, target, text);
}
// Reactions: one notification per person and item, updated when they change their reaction.
async function notifyReaction(env, ownerId, type, actorId, target, text) {
  if (!ownerId || ownerId === actorId || ownerId === FEED_SYSTEM) return;
  const r = await env.DB.prepare(`UPDATE notifications SET text = ?, created_at = ?, seen_at = NULL
    WHERE user_id = ? AND type = ? AND actor_id = ? AND target = ? AND read_at IS NULL`).bind(clip(text, 160), Date.now(), ownerId, type, actorId, target).run();
  if (!r.meta || !r.meta.changes) await notify(env, ownerId, type, actorId, target, text);
}
const unnotify = (env, ownerId, type, actorId, target) => env.DB.prepare(
  'DELETE FROM notifications WHERE user_id = ? AND type = ? AND actor_id = ? AND target = ? AND read_at IS NULL').bind(ownerId, type, actorId, target).run();

// A new group message: one unread notification per member and group, kept up to date.
async function notifyGroup(env, thread, actorId, body, push = true) {
  await env.DB.batch(notifyGroupStmts(env, thread, actorId, body));
  if (push) await pushGroup(env, thread, actorId);
}
async function pushGroup(env, thread, actorId) {
  const ids = (await env.DB.prepare('SELECT user_id FROM dm_members WHERE thread_id = ? AND user_id <> ?').bind(thread.id, actorId).all()).results.map(r => r.user_id);
  queuePush(env, ids, 'group_message', actorId, thread.id);
}
function notifyGroupStmts(env, thread, actorId, body) {
  const now = Date.now(), text = clip(`${thread.name || 'Group chat'}|${body}`, 160);
  return [
    env.DB.prepare(`UPDATE notifications SET text = ?, actor_id = ?, created_at = ?, seen_at = NULL
      WHERE type = 'group_message' AND target = ? AND read_at IS NULL AND user_id IN (SELECT user_id FROM dm_members WHERE thread_id = ? AND user_id <> ?)`)
      .bind(text, actorId, now, thread.id, thread.id, actorId),
    env.DB.prepare(`INSERT INTO notifications (id, user_id, type, actor_id, target, text, created_at)
      SELECT ${NOTIF_ID}, m.user_id, 'group_message', ?, ?, ?, ? FROM dm_members m WHERE m.thread_id = ? AND m.user_id <> ?
        AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = m.user_id AND n.type = 'group_message' AND n.target = ? AND n.read_at IS NULL)`)
      .bind(actorId, thread.id, text, now, thread.id, actorId, thread.id),
  ];
}

// Mentions in a group chat notify only members of that group; in a one-to-one chat the message notification is enough.
// @everyone (everyone = true) notifies every other member once; people also mentioned by name get only that one.
async function notifyDmMentions(env, thread, ids, actorId, body, everyone = false) {
  if (!thread.is_group || (!ids.length && !everyone)) return;
  const members = (await env.DB.prepare('SELECT user_id FROM dm_members WHERE thread_id = ?').bind(thread.id).all()).results.map(r => r.user_id);
  const named = ids.filter(id => members.includes(id)), name = thread.name || 'Group chat';
  await notifyMentions(env, named, actorId, 'g:' + name, 'dm:' + thread.id, body);
  if (everyone) await notifyMentions(env, members.filter(id => !named.includes(id)), actorId, 'e:' + name, 'dm:' + thread.id, body);
}

// A new post or discussion: one notification for each of the author's connections.
const notifyConnections = (env, actorId, type, target, text) => env.DB.prepare(
  `INSERT INTO notifications (id, user_id, type, actor_id, target, text, created_at)
   SELECT ${NOTIF_ID}, id, ?, ?, ?, ?, ? FROM (${CONNECTED_IDS})`
).bind(type, actorId, target, clip(text, 160), Date.now(), actorId, actorId, actorId).run();

// A new message: one notification per conversation, kept up to date until it is read.
// An edited message updates the notification without a new push (push = false).
// The same as statements for a batch, for a sender whose username is known (sending a message).
function notifyMessageStmts(env, userId, actor, body) {
  const now = Date.now(), text = clip(body, 160);
  return [
    env.DB.prepare(`UPDATE notifications SET text = ?, created_at = ?, seen_at = NULL, target = ?
      WHERE user_id = ? AND type = 'message' AND actor_id = ? AND read_at IS NULL`).bind(text, now, actor.username, userId, actor.id),
    env.DB.prepare(`INSERT INTO notifications (id, user_id, type, actor_id, target, text, created_at)
      SELECT ${NOTIF_ID}, ?, 'message', ?, ?, ?, ? WHERE NOT EXISTS
        (SELECT 1 FROM notifications WHERE user_id = ? AND type = 'message' AND actor_id = ? AND read_at IS NULL)`)
      .bind(userId, actor.id, actor.username, text, now, userId, actor.id),
  ];
}
async function notifyMessage(env, userId, actorId, body, push = true) {
  const actor = await env.DB.prepare('SELECT username FROM users WHERE id = ?').bind(actorId).first();
  const now = Date.now(), target = actor ? actor.username : '';
  const r = await env.DB.prepare(`UPDATE notifications SET text = ?, created_at = ?, seen_at = NULL, target = ?
    WHERE user_id = ? AND type = 'message' AND actor_id = ? AND read_at IS NULL`).bind(clip(body, 160), now, target, userId, actorId).run();
  if (!r.meta || !r.meta.changes) await addNotice(env, userId, 'message', actorId, target, body);
  if (push) queuePush(env, [userId], 'message', actorId, target);
}

async function notifRoute(req, env, url, path, method) {
  const user = await currentUser(req, env);
  if (!user) fail(401, 'Log in to see your notifications.');
  const db = env.DB, now = Date.now();
  if (path === '/api/notifications/count' && method === 'GET') {
    const n = await db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND seen_at IS NULL').bind(user.id).first('n');
    return json({ unseen: n });
  }
  if (path === '/api/notifications' && method === 'GET') {
    const rows = await db.prepare(`SELECT n.*, u.id AS a_id, u.username AS a_username, u.role AS a_role, u.profile AS a_profile, u.created_at AS a_created, u.google_sub AS a_google
      FROM notifications n LEFT JOIN users u ON u.id = n.actor_id AND u.status = 'active'
      WHERE n.user_id = ? ORDER BY n.created_at DESC LIMIT 40`).bind(user.id).all();
    const pending = new Set((await db.prepare("SELECT requester_id FROM connections WHERE (user_a = ?1 OR user_b = ?1) AND status = 'pending' AND requester_id <> ?1").bind(user.id).all()).results.map(r => r.requester_id));
    const items = rows.results.filter(r => NOTIF_TYPES.includes(r.type)).map(r => ({
      id: r.id, type: r.type, target: r.target, text: r.text, created: r.created_at, read: !!r.read_at, seen: !!r.seen_at,
      actor: r.a_username ? dmPerson({ id: r.a_id, username: r.a_username, role: r.a_role, profile: r.a_profile, created_at: r.a_created, google_sub: r.a_google }) : null,
      pending: r.type === 'connect_request' && pending.has(r.actor_id),
    }));
    return json({ items, now });
  }
  if (path === '/api/notifications/seen' && method === 'POST') {
    await db.prepare('UPDATE notifications SET seen_at = ? WHERE user_id = ? AND seen_at IS NULL').bind(now, user.id).run();
    return json({ ok: true });
  }
  if (path === '/api/notifications/read' && method === 'POST') {
    const b = await readJson(req);
    if (b.all) await db.prepare('UPDATE notifications SET read_at = ?, seen_at = COALESCE(seen_at, ?) WHERE user_id = ? AND read_at IS NULL').bind(now, now, user.id).run();
    else {
      const id = String(b.id || '');
      if (!/^o[0-9a-f]{20}$/.test(id)) fail(400, 'Unknown notification.');
      await db.prepare('UPDATE notifications SET read_at = COALESCE(read_at, ?), seen_at = COALESCE(seen_at, ?) WHERE id = ? AND user_id = ?').bind(now, now, id, user.id).run();
    }
    return json({ ok: true });
  }
  // Site and admin announcements: sent to every active member.
  if (path === '/api/notifications/announce' && method === 'POST') {
    if (user.role !== 'admin') fail(403, 'Admins only.');
    const b = await readJson(req);
    const body = text(b.text, 5, 300, 'The announcement');
    let link = String(b.link || '').trim().slice(0, 300);
    if (link && !/^(#[\w-]+|\/[\w./#?=&-]*|https:\/\/\S+)$/.test(link)) fail(400, 'The link must start with #, / or https://.');
    await throttle(env, [[`announce:${user.id}`, 10, DAY, 'You have sent many announcements today. Please try again tomorrow.']]);
    await note(env, `announce:${user.id}`);
    await db.prepare(`INSERT INTO notifications (id, user_id, type, actor_id, target, text, created_at)
      SELECT ${NOTIF_ID}, id, 'announcement', ?, ?, ?, ? FROM users WHERE status = 'active'`).bind(user.id, link, body, now).run();
    const n = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'active'").first('n');
    return json({ ok: true, sent: n });
  }
  fail(404, 'Not found.');
}

// ---------------------------------------------------------------- live counts
// One light request the page repeats every few seconds while it is open: new notifications and unread messages.
// When either number goes up, the page loads the details (the notification list, the inbox) and shows an alert.
async function liveCounts(req, env) {
  const user = await currentUser(req, env);
  if (!user) return json({ user: false });
  const now = Date.now(), seen = !user.last_seen_at || now - user.last_seen_at >= 60000;   // as touchSeen, in the same round trip
  const [n, dm] = await env.DB.batch([
    env.DB.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND seen_at IS NULL').bind(user.id),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM dm_messages m JOIN dm_threads t ON t.id = m.thread_id
      WHERE ${DM_MINE} AND m.sender_id <> ?1 AND m.deleted = 0
        AND m.created_at > COALESCE((SELECT last_read_at FROM dm_reads r WHERE r.thread_id = t.id AND r.user_id = ?1), 0)`).bind(user.id),
    ...(seen ? [env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now, user.id)] : []),
  ]);
  return json({ user: true, unseen: n.results[0].n, dm: dm.results[0].n });
}

// ---------------------------------------------------------------- web push
// Alerts on a member's phone or computer even when no InhinyeroPH tab is open: the browser gives a push subscription
// (build/static/connect.js, IPH_ALERTS) and the service worker build/static/sw.js shows what arrives. Sending follows
// RFC 8291 (aes128gcm payload encryption) and RFC 8292 (VAPID), with WebCrypto only. Keys are Worker secrets:
// VAPID_PUBLIC_KEY (base64url, 65-byte uncompressed P-256 point), VAPID_PRIVATE_KEY (base64url, 32 bytes) and
// VAPID_SUBJECT (mailto: or https: contact for push services). Without them, push is off and nothing else changes.
// The Android app (mobile/) cannot use web push, so its alerts go through Firebase Cloud Messaging instead: the app
// saves its token at /api/push/app and sendFcm sends the same payload. Secret FCM_SERVICE_ACCOUNT: the Firebase
// project's service account key (the whole JSON file). Without it, app alerts are off.

const PUSH_MAX_DEVICES = 10;    // per member; the oldest subscription goes first
const PUSH_MAX_SENDS = 40;      // per event, to stay well inside the Worker's subrequest limit
const pushReady = env => !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
const fcmReady = env => !!env.FCM_SERVICE_ACCOUNT;

async function pushRoute(req, env, path, method) {
  if (path === '/api/push/key' && method === 'GET') return json({ key: pushReady(env) ? env.VAPID_PUBLIC_KEY : '', app: fcmReady(env) });
  // Android app: remove needs no session (the token is the secret), like /api/push/unsubscribe.
  if (path === '/api/push/app-remove' && method === 'POST') {
    const token = String((await readJson(req)).token || '');
    if (token) await env.DB.prepare('DELETE FROM fcm_tokens WHERE token = ?').bind(token).run();
    return json({ ok: true });
  }
  if (path === '/api/push/app' && method === 'POST') {
    const user = await requireUser(req, env);
    if (!fcmReady(env)) fail(503, 'App alerts are not set up on this server yet.');
    const token = String((await readJson(req)).token || '');
    if (!/^[\w:.-]{20,4096}$/.test(token)) fail(400, 'The app gave an alert token the site cannot use.');
    await throttle(env, [[`push-sub:${user.id}`, 30, DAY, 'You have turned alerts on many times today. Please try again tomorrow.']]);
    await note(env, `push-sub:${user.id}`);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO fcm_tokens (token, user_id, created_at) VALUES (?, ?, ?)
        ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, created_at = excluded.created_at`).bind(token, user.id, Date.now()),
      env.DB.prepare(`DELETE FROM fcm_tokens WHERE user_id = ?1 AND token NOT IN
        (SELECT token FROM fcm_tokens WHERE user_id = ?1 ORDER BY created_at DESC LIMIT ${PUSH_MAX_DEVICES})`).bind(user.id),
    ]);
    return json({ ok: true });
  }
  // Unsubscribing needs no session: the endpoint itself is the secret, and a member who logged out must still be able to.
  if (path === '/api/push/unsubscribe' && method === 'POST') {
    const endpoint = String((await readJson(req)).endpoint || '');
    if (endpoint) await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).run();
    return json({ ok: true });
  }
  if (path === '/api/push/subscribe' && method === 'POST') {
    const user = await requireUser(req, env);
    if (!pushReady(env)) fail(503, 'Phone and computer alerts are not set up on this server yet.');
    const b = await readJson(req), keys = b.keys || {};
    const endpoint = String(b.endpoint || ''), p256dh = String(keys.p256dh || ''), auth = String(keys.auth || '');
    let ok = endpoint.length <= 1000 && /^https:\/\//.test(endpoint) && /^[\w-]{80,100}$/.test(p256dh) && /^[\w-]{16,30}$/.test(auth);
    if (ok) { try { ok = unb64(p256dh).length === 65 && unb64(auth).length === 16; } catch { ok = false; } }
    if (!ok) fail(400, 'This browser gave an alert subscription the site cannot use.');
    await throttle(env, [[`push-sub:${user.id}`, 30, DAY, 'You have turned alerts on many times today. Please try again tomorrow.']]);
    await note(env, `push-sub:${user.id}`);
    const now = Date.now(), ua = clip(req.headers.get('User-Agent'), 200);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
          user_agent = excluded.user_agent, created_at = excluded.created_at`).bind(endpoint, user.id, p256dh, auth, ua, now),
      env.DB.prepare(`DELETE FROM push_subscriptions WHERE user_id = ?1 AND endpoint NOT IN
        (SELECT endpoint FROM push_subscriptions WHERE user_id = ?1 ORDER BY created_at DESC LIMIT ${PUSH_MAX_DEVICES})`).bind(user.id),
    ]);
    return json({ ok: true });
  }
  fail(404, 'Not found.');
}

// Called right after a notification row is written or updated; the sending runs after the response (env.waitUntil).
function queuePush(env, userIds, type, actorId, target) {
  if ((!pushReady(env) && !fcmReady(env)) || !userIds.length) return;
  const job = sendNotices(env, [...new Set(userIds)].slice(0, 90), type, actorId, target).catch(e => console.error('push', e));
  if (env.waitUntil) env.waitUntil(job);
}

async function sendNotices(env, userIds, type, actorId, target) {
  const ph = userIds.map(() => '?').join(',');
  const none = { results: [] };
  const [web, app] = await Promise.all([
    pushReady(env) ? env.DB.prepare(`SELECT * FROM push_subscriptions WHERE user_id IN (${ph}) ORDER BY created_at DESC LIMIT ${PUSH_MAX_SENDS}`).bind(...userIds).all() : none,
    fcmReady(env) ? env.DB.prepare(`SELECT * FROM fcm_tokens WHERE user_id IN (${ph}) ORDER BY created_at DESC LIMIT ${PUSH_MAX_SENDS}`).bind(...userIds).all() : none,
  ]);
  // One shared budget of sends: phones in the app first (up to half), then browsers; app sends also need one
  // sign-in request to Google.
  const toks = app.results.slice(0, PUSH_MAX_SENDS / 2);
  const subs = web.results.slice(0, PUSH_MAX_SENDS - toks.length - (toks.length ? 1 : 0));
  if (!subs.length && !toks.length) return;
  const [actor, notes] = await Promise.all([
    actorId ? env.DB.prepare('SELECT id, username, role, profile, created_at, google_sub FROM users WHERE id = ?').bind(actorId).first() : null,
    env.DB.prepare(`SELECT id, user_id, text FROM notifications WHERE user_id IN (${ph}) AND type = ? AND actor_id = ? AND target = ?
      ORDER BY created_at DESC`).bind(...userIds, type, actorId, target).all(),
  ]);
  const latest = new Map();
  for (const n of notes.results) if (!latest.has(n.user_id)) latest.set(n.user_id, n);
  const person = actor ? dmPerson(actor) : null;
  await Promise.all([
    ...subs.map(s => { const n = latest.get(s.user_id); return n ? sendPush(env, s, pushPayload(n, type, target, person)) : null; }),
    ...toks.map(t => { const n = latest.get(t.user_id); return n ? sendFcm(env, t, pushPayload(n, type, target, person)) : null; }),
  ]);
}

// "where" of a mention notification, in words: a post, a comment, a forum discussion, a forum reply, or the group's name.
const mentionWhere = w => ({ post: 'a post', comment: 'a comment', discussion: 'a forum discussion', reply: 'a forum reply' })[w]
  || (/^[ge]:/.test(String(w)) ? String(w).slice(2) || 'a group chat' : 'a post');
// e:<group name> is an @everyone in that group.
const mentionWho = w => String(w).startsWith('e:') ? 'everyone' : 'you';

// What the service worker shows: title and body in plain text, plus what it needs to open the right place on click
// (the same fields as an item of GET /api/notifications, for follow() in connect.js).
function pushPayload(n, type, target, actor) {
  const name = actor ? actor.name || '@' + actor.username : 'InhinyeroPH';
  const cut = i => { const t = String(n.text || ''), k = t.indexOf('|'); return k < 0 ? ['', t][i] : [t.slice(0, k), t.slice(k + 1)][i]; };
  const q = t => (t ? `: “${t}”` : '.');
  let title = name, body;
  switch (type) {
    case 'message': body = n.text || 'Sent you a message.'; break;
    case 'group_message': title = `${name} · ${cut(0) || 'Group chat'}`; body = cut(1) || 'New message.'; break;
    case 'connect_request': body = 'Wants to connect with you.'; break;
    case 'connect_accept': body = 'Accepted your connection request. You can now message each other.'; break;
    case 'feed_comment': body = 'Commented on your post' + q(n.text); break;
    case 'comment_reply': body = 'Replied to your comment' + q(n.text); break;
    case 'feed_share': body = 'Shared your post' + q(n.text); break;
    case 'forum_reply': body = 'Replied to your forum discussion' + q(n.text); break;
    case 'forum_vote': body = 'Found your forum reply helpful' + q(n.text); break;
    case 'feed_reaction': case 'comment_reaction':
      body = `Reacted ${cut(0) || ''} to your ${type === 'feed_reaction' ? 'post' : 'comment'}${q(cut(1))}`.replace(/\s+/g, ' '); break;
    case 'announcement': title = 'InhinyeroPH announcement'; body = n.text; break;
    case 'mention': body = `Mentioned ${mentionWho(cut(0))} in ${mentionWhere(cut(0))}${q(cut(1))}`; break;
    case 'rec_request': body = 'Asked you for a recommendation' + q(n.text); break;
    case 'rec_received': body = 'Wrote you a recommendation. Review it to show it on your profile.'; break;
    case 'rec_approved': body = 'Added your recommendation to their profile.'; break;
    default: body = n.text || 'You have a new notification.';
  }
  const photo = actor && /^\/api\/avatars\//.test(actor.photo || '') ? actor.photo : '';
  return { id: n.id, type, target, title: clip(title, 80), body: clip(body, 200), icon: photo || '/icon-192.png',
    actor: actor ? { username: actor.username, name: actor.name || '' } : null };
}

// One push. A 404 or 410 means the browser dropped the subscription: forget it.
async function sendPush(env, sub, payload) {
  try {
    const body = await pushEncrypt(sub, new TextEncoder().encode(JSON.stringify(payload)));
    const jwt = await vapidToken(env, new URL(sub.endpoint).origin);
    const res = await fetch(sub.endpoint, {
      method: 'POST', body,
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'aes128gcm', TTL: '86400', Urgency: 'high',
        Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}` },
    });
    if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(sub.endpoint).run();
    else if (res.ok) { if (!sub.last_ok_at || Date.now() - sub.last_ok_at > DAY) await env.DB.prepare('UPDATE push_subscriptions SET last_ok_at = ? WHERE endpoint = ?').bind(Date.now(), sub.endpoint).run(); }
    else console.warn('push', res.status, new URL(sub.endpoint).host, (await res.text()).slice(0, 200));
  } catch (e) { console.error('push', e); }
}

// One alert to the Android app through FCM HTTP v1. Firebase shows it while the app is closed (channel "alerts",
// made by connect.js); tapping it hands data to connect.js (pushNotificationActionPerformed), which opens the item
// like a web push click. Data values must be strings. A token Firebase no longer knows is forgotten.
async function sendFcm(env, row, p) {
  try {
    const { project, token } = await fcmAccess(env);
    const data = { id: String(p.id || ''), type: String(p.type || ''), target: String(p.target || ''), actor: p.actor ? JSON.stringify(p.actor) : '' };
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(project)}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token: row.token, notification: { title: p.title, body: p.body }, data,
        android: { priority: 'HIGH', ttl: '86400s', notification: { channel_id: 'alerts', tag: 'iph-' + (p.id || p.type), icon: 'ic_stat_iph', color: '#0071e3' } } } }),
    });
    if (res.ok) {
      if (!row.last_ok_at || Date.now() - row.last_ok_at > DAY) await env.DB.prepare('UPDATE fcm_tokens SET last_ok_at = ? WHERE token = ?').bind(Date.now(), row.token).run();
      return;
    }
    const text = (await res.text()).slice(0, 300);
    if (res.status === 404 || /UNREGISTERED|not a valid FCM registration token/i.test(text)) await env.DB.prepare('DELETE FROM fcm_tokens WHERE token = ?').bind(row.token).run();
    else console.warn('fcm', res.status, text);
  } catch (e) { console.error('fcm', e); }
}

// A Google access token for FCM from the service account key (a signed RS256 JWT traded at Google's token address),
// reused for about an hour. Sends that start together share one request.
let fcmToken = null;
function fcmAccess(env) {
  const now = Date.now();
  if (fcmToken && fcmToken.raw === env.FCM_SERVICE_ACCOUNT && fcmToken.until > now) return fcmToken.job;
  const job = (async () => {
    const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT);
    const der = unb64(String(sa.private_key).replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''));
    const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    const iat = Math.floor(now / 1000), part = o => b64url(utf8(JSON.stringify(o)));
    const aud = sa.token_uri || 'https://oauth2.googleapis.com/token';
    const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud, iat, exp: iat + 3600 })}`;
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, utf8(unsigned));
    const res = await fetch(aud, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.access_token) throw new Error(`fcm sign-in ${res.status} ${out.error || ''}`);
    return { project: sa.project_id, token: out.access_token };
  })();
  fcmToken = { raw: env.FCM_SERVICE_ACCOUNT, until: now + 50 * 60000, job };
  job.catch(() => { if (fcmToken && fcmToken.job === job) fcmToken = null; });
  return job;
}

const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}
const utf8 = s => new TextEncoder().encode(s);

// RFC 8291: an ECDH key per message, combined with the browser's key and auth secret; one aes128gcm record.
async function pushEncrypt(sub, plain) {
  const uaPublic = unb64(sub.p256dh), authSecret = unb64(sub.auth);
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, pair.privateKey, 256));
  const prkKey = await hmac(authSecret, shared);
  const ikm = await hmac(prkKey, cat(utf8('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(utf8('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(utf8('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(plain, new Uint8Array([2]))));
  const header = new Uint8Array(21); // salt (16) | record size (4) | key id length (1)
  header.set(salt); new DataView(header.buffer).setUint32(16, 4096); header[20] = asPublic.length;
  return cat(header, asPublic, sealed);
}

// RFC 8292: a signed JWT per push service, reused for up to 12 hours.
let vapidKey = null;
const vapidTokens = new Map();
async function vapidToken(env, aud) {
  const now = Math.floor(Date.now() / 1000), hit = vapidTokens.get(aud);
  if (hit && hit.exp - now > 3600) return hit.jwt;
  if (!vapidKey || vapidKey.pub !== env.VAPID_PUBLIC_KEY) {
    const pub = unb64(env.VAPID_PUBLIC_KEY);
    const jwk = { kty: 'EC', crv: 'P-256', d: env.VAPID_PRIVATE_KEY, x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33, 65)), ext: true };
    vapidKey = { pub: env.VAPID_PUBLIC_KEY, key: await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']) };
  }
  const exp = now + 12 * 3600;
  const part = o => b64url(utf8(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud, exp, sub: env.VAPID_SUBJECT || 'https://inhinyeroph.com' })}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, vapidKey.key, utf8(unsigned));
  const jwt = `${unsigned}.${b64url(sig)}`;
  vapidTokens.set(aud, { jwt, exp });
  return jwt;
}

// ---------------------------------------------------------------- email
// Notification emails, sent through Resend (https://resend.com). Secret: RESEND_API_KEY. Without it no email is sent
// and nothing else changes. Optional vars: SITE_URL, EMAIL_FROM_WELCOME, EMAIL_FROM_NOTIFY, EMAIL_API_URL (local tests).
//   Welcome:             right after registration (form or Google), from register / googleSignIn.
//   Replies, messages,   from the notification rows the site already writes. The cron job (wrangler.jsonc, every
//   connection requests: 5 minutes) emails what is still unread 15 minutes later: replies grouped per topic or post,
//                        all missed messages in one email (only if the member has not been on the site meanwhile),
//                        requests only while still pending. Each notification is emailed at most once (email_sent).
// Members turn each kind off on /email-settings or with the one-click unsubscribe in every notification email; both
// links carry users.email_token, so they work without logging in.

const EMAIL_KINDS = { replies: 'Replies to my posts', mentions: 'Mentions of me', messages: 'Messages I miss', connections: 'Connection requests', recommendations: 'Recommendations' };
const EMAIL_WAIT = 15 * 60000;          // how long a notification stays unread before it is emailed
const EMAIL_LOOKBACK = 2 * 3600000;     // older notifications are never emailed (no backlog after a pause)
const EMAIL_MAX_PER_RUN = 40;           // well inside the Worker's subrequest limit
const emailReady = env => !!env.RESEND_API_KEY;
const siteUrl = env => String(env.SITE_URL || 'https://inhinyeroph.com').replace(/\/+$/, '');
// Where people write if an account was made with their address without them (welcome email footer). Var SUPPORT_EMAIL.
const supportEmail = env => String(env.SUPPORT_EMAIL || 'community@inhinyeroph.com').trim();
const escHtml = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const emailPrefs = u => { try { return JSON.parse(u.email_prefs || '{}') || {}; } catch { return {}; } };
const firstName = u => { const p = parseProfile(u.profile); return (validName(p.first) && p.first.trim()) || shownName(p, u.username); };

async function emailToken(env, u) {
  if (u.email_token) return u.email_token;
  const t = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('UPDATE users SET email_token = ? WHERE id = ? AND email_token IS NULL').bind(t, u.id).run();
  const row = await env.DB.prepare('SELECT email_token FROM users WHERE id = ?').bind(u.id).first();
  u.email_token = row.email_token;
  return u.email_token;
}

async function sendEmail(env, msg) {
  const res = await fetch(env.EMAIL_API_URL || 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...msg, to: [msg.to] }),
  });
  if (!res.ok) throw new Error(`email ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

// ---- templates (the approved drafts: email-drafts/preview.html). Inline styles and tables: what email apps render.
const EM_BLUE = '#0071e3';
const emButton = (label, href, primary = true) =>
  `<a href="${escHtml(href)}" style="display:inline-block;padding:11px 22px;border-radius:999px;font-weight:600;font-size:15px;text-decoration:none;${primary
    ? `background:${EM_BLUE};color:#ffffff;border:1px solid ${EM_BLUE}` : 'background:#ffffff;color:#1d1d1f;border:1px solid #d2d2d7'}">${escHtml(label)}</a>`;
const emQuote = t => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0"><tr><td style="border-left:3px solid ${EM_BLUE};background:#f5f5f7;border-radius:0 10px 10px 0;padding:12px 16px;font-size:15px;line-height:1.55;color:#1d1d1f">${escHtml(t)}</td></tr></table>`;
const EM_HUES = ['#0071e3', '#7d4ccf', '#c0504d', '#d9822b', '#3a7d5c', '#1d8a99', '#b8860b', '#a3489d'];
function emPerson(env, a, line2 = '') {
  const p = publicMember(a), name = p.name || a.username;
  const ini = (hasName(parseProfile(a.profile)) ? [p.fullName.split(' ')[0], p.fullName.split(' ').slice(-1)[0]].map(s => [...s][0]).join('') : a.username.slice(0, 2)).toUpperCase();
  let h = 0; for (const c of a.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pic = /^\/api\/avatars\//.test(p.photo || '')
    ? `<img src="${escHtml(siteUrl(env) + p.photo)}" width="48" height="48" alt="" style="display:block;width:48px;height:48px;border-radius:50%;border:0">`
    : `<div style="width:48px;height:48px;border-radius:50%;background:${EM_HUES[h % EM_HUES.length]};color:#fff;font-weight:700;font-size:17px;line-height:48px;text-align:center">${escHtml(ini)}</div>`;
  const line1 = [p.title || p.jobRole, p.discipline].filter(Boolean).join(' · ');
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:18px 0;border:1px solid #e8e8ed;border-radius:14px;width:100%"><tr>
    <td width="64" style="padding:16px 0 16px 16px;vertical-align:middle">${pic}</td>
    <td style="padding:16px;vertical-align:middle"><div style="font-weight:700;font-size:16px">${escHtml(name)}</div>${line1 ? `<div style="color:#515154;font-size:14px">${escHtml(line1)}</div>` : ''}${line2 ? `<div style="color:#6e6e73;font-size:13px">${escHtml(line2)}</div>` : ''}</td>
  </tr></table>`;
}
function emLayout(env, { preheader, body, footer }) {
  const site = siteUrl(env);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f5f5f7">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f7;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1d1d1f">
<tr><td style="display:none;max-height:0;overflow:hidden;font-size:1px;color:#f5f5f7">${escHtml(preheader)}</td></tr>
<tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td style="padding:0 4px 18px"><a href="${site}"><img src="${site}/email-logo.png" width="150" alt="InhinyeroPH" style="display:block;border:0;width:150px;height:auto"></a></td></tr>
    <tr><td style="background:#ffffff;border-radius:18px;padding:32px 30px;font-size:15.5px;line-height:1.6">${body}</td></tr>
    <tr><td style="padding:18px 6px 0;font-size:12.5px;line-height:1.55;color:#86868b">${footer}
      <br><br>InhinyeroPH · The community for Filipino engineers in the Philippines and worldwide · <a href="${site}" style="color:#86868b">${site.replace(/^https?:\/\//, '')}</a></td></tr>
  </table>
</td></tr></table></body></html>`;
}
// Footer, unsubscribe headers and plain-text tail for the three notification kinds.
async function emPrefsParts(env, u, kind) {
  const site = siteUrl(env), t = await emailToken(env, u), q = `u=${encodeURIComponent(u.id)}&t=${t}`;
  const unsub = `${site}/api/email/unsubscribe?${q}&k=${kind}`, settings = `${site}/email-settings?${q}`;
  return {
    footer: `You're getting this because "${escHtml(EMAIL_KINDS[kind])}" is turned on for ${escHtml(u.email)}. <a href="${escHtml(unsub)}" style="color:#86868b">Unsubscribe from these emails</a> · <a href="${escHtml(settings)}" style="color:#86868b">Email settings</a>`,
    headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    text: `\n\n--\nUnsubscribe from these emails: ${unsub}\nEmail settings: ${settings}\nInhinyeroPH · ${site}`,
  };
}
const fromNotify = env => env.EMAIL_FROM_NOTIFY || 'InhinyeroPH <notifications@inhinyeroph.com>';

function welcomeEmail(env, u) {
  const site = siteUrl(env), name = firstName(u);
  const step = (n, b, t) => `<tr><td style="padding:6px 12px 6px 0;vertical-align:top;color:${EM_BLUE};font-weight:700">${n}</td><td style="padding:6px 0"><b>${b}</b> ${t}</td></tr>`;
  const body = `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;letter-spacing:-.3px">Welcome to InhinyeroPH, ${escHtml(name)}!</h1>
    <p style="margin:0 0 14px">Your account is ready. You've joined a community of Filipino engineers, in the Philippines and around the world, who share what they know and help each other grow.</p>
    <p style="margin:0 0 6px;font-weight:600">Three things to do first:</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px">
      ${step(1, 'Complete your profile.', 'Add your discipline, experience and a photo so others know who you are.')}
      ${step(2, 'Connect with engineers', 'in your field, so you can message them directly.')}
      ${step(3, 'Ask or answer a question', 'in the Forum. Every helpful answer earns points and badges.')}
    </table>
    <p style="margin:0 0 24px">${emButton('Complete my profile', `${site}/members-profile`)}</p>
    <p style="margin:0;color:#515154;font-size:14.5px">Your username is <b>${escHtml(u.username)}</b>. You can log in with it or with your email address.</p>
    <p style="margin:18px 0 0">Mabuhay, and welcome aboard!<br>The InhinyeroPH team</p>`;
  const footer = `You're getting this because an InhinyeroPH account was created with ${escHtml(u.email)}. If that wasn't you, <a href="mailto:${escHtml(supportEmail(env))}" style="color:#86868b">let us know at ${escHtml(supportEmail(env))}</a>.`;
  return {
    from: env.EMAIL_FROM_WELCOME || 'InhinyeroPH <hello@inhinyeroph.com>', to: u.email,
    subject: `Welcome to InhinyeroPH, ${name}`,
    html: emLayout(env, { preheader: 'Your account is ready. Three quick steps to get the most out of the community.', body, footer }),
    text: `Welcome to InhinyeroPH, ${name}!\n\nYour account is ready. Three things to do first:\n1. Complete your profile: ${site}/members-profile\n2. Connect with engineers in your field, so you can message them directly.\n3. Ask or answer a question in the Forum.\n\nYour username is ${u.username}. You can log in with it or with your email address.\n\nMabuhay, and welcome aboard!\nThe InhinyeroPH team\n\nIf you didn't create this account, write to ${supportEmail(env)}.`,
  };
}
// Sent after the response; a failure is logged and never blocks registration.
function queueWelcome(env, user) {
  if (!emailReady(env) || !user || !user.email) return;
  const job = sendEmail(env, welcomeEmail(env, user)).catch(e => console.error('welcome email', e));
  if (env.waitUntil) env.waitUntil(job);
}

// ---- the cron job
async function emailSweep(env) {
  if (!emailReady(env)) return;
  const db = env.DB, now = Date.now(), quiet = now - EMAIL_WAIT;
  await db.prepare('DELETE FROM email_sent WHERE sent_at < ?').bind(now - 30 * DAY).run();
  const notes = (await db.prepare(`SELECT n.id, n.user_id, n.type, n.actor_id, n.target, n.text, n.created_at, n.seen_at FROM notifications n
    WHERE n.type IN ('forum_reply', 'feed_comment', 'mention', 'message', 'connect_request', 'rec_request', 'rec_received') AND n.created_at > ? AND n.read_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM email_sent e WHERE e.notif_id = n.id) ORDER BY n.created_at LIMIT 500`).bind(now - EMAIL_LOOKBACK).all()).results;
  if (!notes.length) return;
  const people = new Map();
  const ids = [...new Set(notes.flatMap(n => [n.user_id, n.actor_id]).filter(Boolean))];
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const rows = (await db.prepare(`SELECT id, username, email, role, status, profile, created_at, google_sub, last_seen_at, email_prefs, email_token
      FROM users WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results;
    for (const r of rows) people.set(r.id, r);
  }
  const done = [];   // [notif_id, user_id, kind]
  let sent = 0, failed = false;
  // A failed send is not recorded, so it is tried again next run (within EMAIL_LOOKBACK). The run stops at the first
  // failure: it is usually account-wide (domain not verified yet, bad key, daily quota) and would fail for everyone.
  const send = async (msg, what) => {
    try { await sendEmail(env, msg); sent++; return true; }
    catch (e) { console.error(what + ' email', e); failed = true; return false; }
  };
  const byUser = new Map();
  for (const n of notes) (byUser.get(n.user_id) || byUser.set(n.user_id, []).get(n.user_id)).push(n);

  for (const [userId, list] of byUser) {
    if (sent >= EMAIL_MAX_PER_RUN || failed) break;
    const u = people.get(userId);
    if (!u || u.status !== 'active' || !u.email) { list.forEach(n => done.push([n.id, userId, 'skipped'])); continue; }
    const prefs = emailPrefs(u);
    const actorOk = n => { const a = people.get(n.actor_id); return a && a.status === 'active' ? a : null; };

    // Replies: grouped per topic or post, sent once that thread has been quiet for 15 minutes. Already seen in the bell: no email.
    const groups = new Map();
    for (const n of list.filter(n => n.type === 'forum_reply' || n.type === 'feed_comment')) {
      if (n.seen_at || !actorOk(n) || prefs.replies === false) { done.push([n.id, userId, 'skipped']); continue; }
      const k = n.type + ':' + n.target;
      (groups.get(k) || groups.set(k, []).get(k)).push(n);
    }
    for (const g of groups.values()) {
      if (sent >= EMAIL_MAX_PER_RUN || failed || Math.max(...g.map(n => n.created_at)) > quiet) continue;
      const msg = await replyEmail(env, u, g, people);
      if (msg && !await send(msg, 'reply')) break;
      g.forEach(n => done.push([n.id, userId, msg ? 'replies' : 'skipped']));
    }

    // Mentions: one email each, 15 minutes later, unless already seen in the bell.
    for (const n of list.filter(n => n.type === 'mention')) {
      if (sent >= EMAIL_MAX_PER_RUN || failed || n.created_at > quiet) continue;
      const a = actorOk(n);
      if (n.seen_at || !a || prefs.mentions === false) { done.push([n.id, userId, 'skipped']); continue; }
      const msg = await mentionEmail(env, u, n, a);
      if (msg && !await send(msg, 'mention')) break;
      done.push([n.id, userId, msg ? 'mentions' : 'skipped']);
    }

    // Missed messages: all of them in one email, once 15 minutes have passed without the member on the site.
    const msgs = list.filter(n => n.type === 'message');
    if (msgs.length) {
      if (prefs.messages === false) msgs.forEach(n => done.push([n.id, userId, 'skipped']));
      else if (sent < EMAIL_MAX_PER_RUN && !failed && msgs.every(n => n.created_at <= quiet) && (u.last_seen_at || 0) <= quiet) {
        const live = msgs.filter(actorOk);
        if (!live.length || await send(await messageEmail(env, u, live, people), 'message'))
          msgs.forEach(n => done.push([n.id, userId, live.length ? 'messages' : 'skipped']));
      }
    }

    // Connection requests: only while still pending, and one email per person.
    for (const n of list.filter(n => n.type === 'connect_request')) {
      if (sent >= EMAIL_MAX_PER_RUN || failed || n.created_at > quiet) continue;
      const a = actorOk(n), kind = 'connect:' + n.actor_id;
      const pending = a && await db.prepare(`SELECT 1 FROM connections WHERE ((user_a = ?1 AND user_b = ?2) OR (user_a = ?2 AND user_b = ?1))
        AND status = 'pending' AND requester_id = ?2`).bind(userId, n.actor_id).first();
      const before = pending && await db.prepare('SELECT 1 FROM email_sent WHERE user_id = ? AND kind = ?').bind(userId, kind).first();
      const go = pending && !before && prefs.connections !== false;
      if (go && !await send(await requestEmail(env, u, a), 'request')) break;
      done.push([n.id, userId, go ? kind : 'skipped']);
    }

    // Recommendations: a request while it is still open, and one written for you while it still waits for your approval.
    for (const n of list.filter(n => n.type === 'rec_request' || n.type === 'rec_received')) {
      if (sent >= EMAIL_MAX_PER_RUN || failed || n.created_at > quiet) continue;
      const a = actorOk(n), ask = n.type === 'rec_request';
      const open = a && (ask
        ? await db.prepare('SELECT note FROM recommendation_requests WHERE subject_id = ? AND author_id = ? AND declined_at = 0').bind(n.actor_id, userId).first()
        : await db.prepare("SELECT body FROM recommendations WHERE subject_id = ? AND author_id = ? AND status = 'pending'").bind(userId, n.actor_id).first());
      const go = open && prefs.recommendations !== false;
      if (go && !await send(await recEmail(env, u, a, ask, ask ? open.note : open.body), 'recommendation')) break;
      done.push([n.id, userId, go ? 'recommendations' : 'skipped']);
    }
  }
  for (let i = 0; i < done.length; i += 30) {
    await db.batch(done.slice(i, i + 30).map(([id, uid, kind]) =>
      db.prepare('INSERT OR IGNORE INTO email_sent (notif_id, user_id, kind, sent_at) VALUES (?, ?, ?, ?)').bind(id, uid, kind, now)));
  }
}

async function replyEmail(env, u, group, people) {
  const site = siteUrl(env), last = group[group.length - 1], a = people.get(last.actor_id);
  const forum = last.type === 'forum_reply';
  const row = forum
    ? await env.DB.prepare('SELECT title FROM forum_threads WHERE id = ? AND deleted = 0').bind(last.target).first()
    : await env.DB.prepare('SELECT title, body FROM feed_posts WHERE id = ? AND deleted = 0').bind(last.target).first();
  if (!row) return null;
  const title = clip(row.title || row.body, 90) || 'your post', kind = forum ? 'topic' : 'post';
  const link = forum ? `${site}/?thread=${encodeURIComponent(last.target)}` : `${site}/post-${encodeURIComponent(last.target)}`;
  const who = publicMember(a).name || a.username, n = group.length;
  const parts = await emPrefsParts(env, u, 'replies');
  const intro = n > 1 ? `${n} new replies, the latest from <b>${escHtml(who)}</b>:` : `<b>${escHtml(who)}</b> replied:`;
  const body = `<p style="margin:0 0 4px;color:#6e6e73;font-size:14px">${n > 1 ? 'New replies' : 'New reply'} on your ${kind}</p>
    <h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;letter-spacing:-.2px">${escHtml(title)}</h1>
    <p style="margin:0">Hi ${escHtml(firstName(u))}, ${intro}</p>
    ${emQuote(last.text)}
    <p style="margin:0 0 24px">${emButton(n > 1 ? 'View the replies' : 'View the reply', link)}</p>
    ${forum ? `<p style="margin:0;color:#515154;font-size:14px">If an answer solved your problem, mark it as the accepted reply. It helps others with the same question and earns its author points.</p>` : ''}`;
  return {
    from: fromNotify(env), to: u.email, headers: parts.headers,
    subject: n > 1 ? `${n} new replies to "${title}"` : `${who} replied to "${title}"`,
    html: emLayout(env, { preheader: clip(last.text, 120), body, footer: parts.footer }),
    text: `Hi ${firstName(u)},\n\n${n > 1 ? `${n} new replies on your ${kind} "${title}". The latest, from ${who}:` : `${who} replied to your ${kind} "${title}":`}\n\n"${last.text}"\n\nView ${n > 1 ? 'the replies' : 'the reply'}: ${link}${parts.text}`,
  };
}

async function mentionEmail(env, u, n, a) {
  const site = siteUrl(env), k = String(n.text || '').indexOf('|');
  const where = k < 0 ? 'post' : n.text.slice(0, k), snippet = k < 0 ? n.text : n.text.slice(k + 1);
  const [type, id] = [String(n.target).split(':')[0], String(n.target).slice(String(n.target).indexOf(':') + 1)];
  // Still there? (Deleted posts and discussions, and groups the member left, send nothing.)
  const live = type === 'thread' ? await env.DB.prepare('SELECT 1 FROM forum_threads WHERE id = ? AND deleted = 0').bind(id).first()
    : type === 'post' ? await env.DB.prepare('SELECT 1 FROM feed_posts WHERE id = ? AND deleted = 0').bind(id).first()
    : type === 'dm' ? await env.DB.prepare('SELECT 1 FROM dm_members WHERE thread_id = ? AND user_id = ?').bind(id, u.id).first() : null;
  if (!live) return null;
  const link = type === 'thread' ? `${site}/?thread=${encodeURIComponent(id)}` : type === 'post' ? `${site}/post-${encodeURIComponent(id)}` : `${site}/?chat=`;
  const who = publicMember(a).name || a.username, place = mentionWhere(where), whom = mentionWho(where);
  const parts = await emPrefsParts(env, u, 'mentions');
  const quote = type === 'dm' ? clip(snippet, 140) + (String(snippet).length > 140 ? '…' : '') : snippet;
  const body = `<p style="margin:0 0 14px">Hi ${escHtml(firstName(u))}, <b>${escHtml(who)}</b> mentioned ${whom} in ${escHtml(place)}:</p>
    ${emPerson(env, a)}
    ${emQuote(quote)}
    <p style="margin:0 0 24px">${emButton('View on InhinyeroPH', link)}</p>`;
  return {
    from: fromNotify(env), to: u.email, headers: parts.headers,
    subject: `${who} mentioned ${whom} in ${place}`,
    html: emLayout(env, { preheader: clip(snippet, 120), body, footer: parts.footer }),
    text: `Hi ${firstName(u)},\n\n${who} mentioned ${whom} in ${place}:\n\n"${quote}"\n\nView it on InhinyeroPH: ${link}${parts.text}`,
  };
}

async function messageEmail(env, u, msgs, people) {
  const site = siteUrl(env), parts = await emPrefsParts(env, u, 'messages');
  const senders = [...new Map(msgs.map(n => [n.actor_id, n])).values()].sort((x, y) => y.created_at - x.created_at);
  const first = senders[0], a = people.get(first.actor_id), who = publicMember(a).name || a.username;
  const link = `${site}/?chat=${encodeURIComponent(a.username)}`;
  const many = senders.length > 1;
  const body = many
    ? `<p style="margin:0 0 6px">Hi ${escHtml(firstName(u))}, you have unread messages from ${senders.length} members on InhinyeroPH:</p>
       ${senders.slice(0, 5).map(n => emPerson(env, people.get(n.actor_id), clip(n.text, 90))).join('')}
       ${senders.length > 5 ? `<p style="margin:0 0 12px;color:#515154">…and ${senders.length - 5} more.</p>` : ''}
       <p style="margin:6px 0 24px">${emButton('Open my messages', `${site}/?chat=`)}</p>`
    : `<p style="margin:0 0 14px">Hi ${escHtml(firstName(u))}, you have an unread message on InhinyeroPH.</p>
       ${emPerson(env, a)}
       ${emQuote(clip(first.text, 140) + (String(first.text).length > 140 ? '…' : ''))}
       <p style="margin:0 0 24px">${emButton('Reply on InhinyeroPH', link)}</p>`;
  return {
    from: fromNotify(env), to: u.email, headers: parts.headers,
    subject: many ? `You have unread messages from ${senders.length} members` : `New message from ${who}`,
    html: emLayout(env, {
      preheader: many ? senders.map(n => publicMember(people.get(n.actor_id)).name).join(', ') : clip(first.text, 120),
      body: body + `<p style="margin:0;color:#515154;font-size:14px">To keep your conversations private, we only show the start of each message. Reply on the site, not to this email.</p>`,
      footer: parts.footer,
    }),
    text: `Hi ${firstName(u)},\n\n${senders.map(n => `${publicMember(people.get(n.actor_id)).name}: "${clip(n.text, 140)}"`).join('\n')}\n\nReply on InhinyeroPH: ${many ? `${site}/?chat=` : link}${parts.text}`,
  };
}

async function requestEmail(env, u, a) {
  const site = siteUrl(env), parts = await emPrefsParts(env, u, 'connections'), who = publicMember(a).name || a.username;
  const mutual = await env.DB.prepare(`SELECT COUNT(*) AS n FROM
      (SELECT CASE WHEN user_a = ?1 THEN user_b ELSE user_a END AS x FROM connections WHERE (user_a = ?1 OR user_b = ?1) AND status = 'accepted') p
      JOIN (SELECT CASE WHEN user_a = ?2 THEN user_b ELSE user_a END AS x FROM connections WHERE (user_a = ?2 OR user_b = ?2) AND status = 'accepted') q ON p.x = q.x`)
    .bind(u.id, a.id).first('n');
  const line2 = mutual ? `${mutual} mutual connection${mutual === 1 ? '' : 's'}` : '';
  const profile = `${site}/?profile=${encodeURIComponent(a.username)}`;
  const body = `<p style="margin:0 0 4px">Hi ${escHtml(firstName(u))},</p>
    <p style="margin:0">You have a new connection request on InhinyeroPH:</p>
    ${emPerson(env, a, line2)}
    <p style="margin:0 0 24px">${emButton('Respond to request', profile)}&nbsp;&nbsp;${emButton('View profile', profile, false)}</p>
    <p style="margin:0;color:#515154;font-size:14px">Once you're connected, you can message each other directly.</p>`;
  const p = publicMember(a);
  return {
    from: fromNotify(env), to: u.email, headers: parts.headers,
    subject: `${who} wants to connect with you`,
    html: emLayout(env, { preheader: [p.title || p.jobRole, p.discipline].filter(Boolean).join(' · ') || 'New connection request', body, footer: parts.footer }),
    text: `Hi ${firstName(u)},\n\n${who} wants to connect with you on InhinyeroPH.${line2 ? ` (${line2})` : ''}\n\nRespond to the request: ${profile}${parts.text}`,
  };
}

async function recEmail(env, u, a, ask, text) {
  const site = siteUrl(env), parts = await emPrefsParts(env, u, 'recommendations'), who = publicMember(a).name || a.username;
  const link = ask ? `${site}/?profile=${encodeURIComponent(a.username)}` : `${site}/members-profile`;
  const body = ask
    ? `<p style="margin:0 0 4px">Hi ${escHtml(firstName(u))},</p>
    <p style="margin:0">Your connection asked you for a recommendation on InhinyeroPH:</p>
    ${emPerson(env, a)}${text ? emQuote(text) : ''}
    <p style="margin:0 0 24px">${emButton('Write a recommendation', link)}</p>
    <p style="margin:0;color:#515154;font-size:14px">A few sentences about a project you worked on together is enough. ${escHtml(who)} reviews it before it appears on their profile.</p>`
    : `<p style="margin:0 0 4px">Hi ${escHtml(firstName(u))},</p>
    <p style="margin:0">Your connection wrote you a recommendation:</p>
    ${emPerson(env, a)}${emQuote(clip(text, 300))}
    <p style="margin:0 0 24px">${emButton('Review it', link)}</p>
    <p style="margin:0;color:#515154;font-size:14px">It appears on your profile only after you approve it.</p>`;
  return {
    from: fromNotify(env), to: u.email, headers: parts.headers,
    subject: ask ? `${who} asked you for a recommendation` : `${who} wrote you a recommendation`,
    html: emLayout(env, { preheader: ask ? (text ? clip(text, 120) : 'A recommendation request from your connection') : 'Review it before it appears on your profile', body, footer: parts.footer }),
    text: `Hi ${firstName(u)},\n\n${ask ? `${who} asked you for a recommendation on InhinyeroPH.${text ? `\n\n"${text}"` : ''}\n\nWrite one: ${link}` : `${who} wrote you a recommendation on InhinyeroPH. It appears on your profile only after you approve it.\n\nReview it: ${link}`}${parts.text}`,
  };
}

// ---- unsubscribe (one click from the email app, or the link in the footer) and the settings page
async function emailLinkUser(env, url, form) {
  const id = String((form && form.get('u')) || url.searchParams.get('u') || ''), t = String((form && form.get('t')) || url.searchParams.get('t') || '');
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f]{48}$/.test(t)) return null;
  const u = await env.DB.prepare("SELECT id, email, email_prefs, email_token FROM users WHERE id = ? AND status = 'active'").bind(id).first();
  return u && u.email_token === t ? u : null;
}
// Pages reached from emails (unsubscribe, email settings), in the site's page look: lavender page, Settings kicker and
// large title, white cards and pill buttons. head = { kicker, title, sub } gives a wide site page (email settings, which
// also opens inside the site as /email-notifications); without it the content sits in one centred card.
function emailPage(title, inner, status = 200, head = null) {
  const top = head ? `<div class="page-head"><div class="kicker">${escHtml(head.kicker || 'Settings')}</div><h1>${escHtml(head.title)}</h1>${head.sub ? `<p>${head.sub}</p>` : ''}</div>` : '';
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${escHtml(title)} · InhinyeroPH</title><link rel="icon" href="/icon-192.png">
<script>if(window.top!==window)document.documentElement.classList.add('framed')</script><style>
:root{--ink:#2d2a3e;--muted:#7d7892;--line:#e6e8ef;--line2:#d9dcea;--blue:#5d6bc9;--blue2:#5563c0;--bg:#f3f0fb;--green:#1d7d3a;--shadow:0 1px 2px rgba(15,23,42,.04),0 6px 18px rgba(15,23,42,.05)}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg)}
body{font:15px/1.6 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink)}a{color:var(--blue2)}
.solo{display:flex;align-items:center;gap:16px;padding:12px 24px;background:#fff;border-bottom:1px solid var(--line)}
.solo .brand img{height:44px;width:auto;display:block}.solo .back{margin-left:auto;font-size:14px;font-weight:600;text-decoration:none}
html.framed .solo{display:none}
main{max-width:1280px;margin:0 auto;padding:16px 24px 48px}main.narrow{max-width:600px;padding-top:48px}
.page-head{margin:0 0 18px}
.kicker{font:550 10px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace;letter-spacing:1.2px;text-transform:uppercase;color:var(--blue2)}
.page-head h1{font-size:36px;font-weight:680;letter-spacing:-.038em;line-height:1.08;margin:4px 0 6px}.page-head p{margin:0;font-size:13px;color:var(--muted)}
.card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:22px 28px;box-shadow:var(--shadow);max-width:820px}
.card h1{font-size:24px;font-weight:680;letter-spacing:-.02em;margin:0 0 10px}.card h2{font-size:17px;font-weight:680;margin:0 0 4px}
p{margin:0 0 14px}.muted{color:var(--muted);font-size:14px}
.btn{display:inline-flex;align-items:center;justify-content:center;height:40px;border:0;border-radius:999px;background:var(--blue);color:#fff;font:600 14px/1 inherit;font-family:inherit;padding:0 20px;cursor:pointer;text-decoration:none}
.btn:hover{background:var(--blue2)}.btn.ghost{background:#fff;color:var(--ink);border:1px solid var(--line2)}.btn.ghost:hover{background:#f4f2fb}
label.opt{display:flex;gap:16px;align-items:center;padding:16px 0;border-top:1px solid var(--line);cursor:pointer}
label.opt:first-of-type{border-top:0}label.opt>span{flex:1}label.opt b{font-weight:600}label.opt small{display:block;color:var(--muted);font-size:13px;margin-top:2px}
label.opt input{appearance:none;-webkit-appearance:none;flex:none;width:44px;height:26px;margin:0;border-radius:999px;background:#d9dcea;position:relative;cursor:pointer;transition:background .15s}
label.opt input::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);transition:transform .15s}
label.opt input:checked{background:var(--blue)}label.opt input:checked::after{transform:translateX(18px)}
label.opt input:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(93,107,201,.25)}
.actions{display:flex;align-items:center;gap:14px;margin-top:8px;padding-top:16px;border-top:1px solid var(--line)}
#msg{font-size:14px;color:var(--green)}
@media(max-width:600px){main{padding:12px 12px 32px}main.narrow{padding-top:24px}.page-head h1{font-size:28px}.card{padding:18px 16px}}
</style></head><body><header class="solo"><a class="brand" href="/" aria-label="InhinyeroPH home"><img src="/login-logo.png" alt="InhinyeroPH" width="1159" height="392"></a><a class="back" href="/">← Back to InhinyeroPH</a></header>
<main${head ? '' : ' class="narrow"'}>${top}<div class="card">${inner}</div></main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
// Reached from email links, so no Origin check: the token is the proof. GET only asks (link scanners must not unsubscribe).
async function emailUnsubscribe(req, env, url) {
  const form = req.method === 'POST' ? await req.formData().catch(() => null) : null;
  const u = await emailLinkUser(env, url, form);
  const k = String(url.searchParams.get('k') || '');
  const kinds = k === 'all' ? Object.keys(EMAIL_KINDS) : EMAIL_KINDS[k] ? [k] : [];
  if (!u || !kinds.length) return emailPage('Link not valid', `<h1>This link isn't valid</h1><p>It may be old or incomplete. Log in to InhinyeroPH to change your email settings.</p><a class="btn" href="/email-settings">Email settings</a>`, 400);
  const settings = `/email-settings?u=${encodeURIComponent(u.id)}&t=${u.email_token}`;
  const label = k === 'all' ? 'all notification emails' : `"${EMAIL_KINDS[k]}" emails`;
  if (req.method !== 'POST') return emailPage('Unsubscribe', `<h1>Unsubscribe?</h1><p>Stop sending ${escHtml(label)} to <b>${escHtml(u.email)}</b>.</p>
    <form method="post"><button class="btn" type="submit">Unsubscribe</button>&nbsp; <a class="btn ghost" href="${escHtml(settings)}">Email settings</a></form>`);
  const prefs = emailPrefs(u);
  for (const x of kinds) prefs[x] = false;
  await env.DB.prepare('UPDATE users SET email_prefs = ? WHERE id = ?').bind(JSON.stringify(prefs), u.id).run();
  return emailPage('Unsubscribed', `<h1>You're unsubscribed</h1><p>We won't send ${escHtml(label)} to <b>${escHtml(u.email)}</b> any more. Account emails, such as password help, still arrive.</p>
    <a class="btn ghost" href="${escHtml(settings)}">Change email settings</a>`);
}
// /email-settings: from an email link (u, t) or for whoever is logged in.
function emailSettingsPage() {
  const opts = Object.entries(EMAIL_KINDS).map(([k, label]) => `<label class="opt"><input type="checkbox" data-k="${k}"><span><b>${escHtml(label)}</b><small>${{
    replies: 'When someone replies to your Forum topic or feed post.',
    mentions: 'When someone @mentions you in a post, comment, Forum discussion or group chat, or uses @everyone in your group chat.',
    messages: "When a message waits unread for 15 minutes and you aren't on the site.",
    connections: 'When someone asks to connect with you.',
    recommendations: 'When a connection asks you for a recommendation, or writes one for you to approve.' }[k]}</small></span></label>`).join('');
  return emailPage('Email settings', `<h2>Notification emails</h2><p id="who" class="muted">Loading…</p><div id="opts" hidden>${opts}
    <div class="actions"><button class="btn" id="save" type="button">Save</button><span id="msg" role="status"></span></div></div>
<script>(()=>{const q=new URLSearchParams(location.search);
// Opened alone by a signed-in member (no email link): show it inside the site, under the site header.
let hint=false;try{hint=localStorage.getItem('iph_member_session')==='true'}catch(_){}
if(window.top===window&&hint&&!q.get('u')){location.replace('/email-notifications');return}
const auth={u:q.get('u')||'',t:q.get('t')||''},who=document.getElementById('who'),box=document.getElementById('opts'),msg=document.getElementById('msg');
const qs=auth.u?'?u='+encodeURIComponent(auth.u)+'&t='+encodeURIComponent(auth.t):'';
fetch('/api/email/prefs'+qs,{credentials:'same-origin'}).then(r=>r.json().then(d=>({ok:r.ok,d}))).then(({ok,d})=>{
 if(!ok){who.innerHTML='Log in to InhinyeroPH to change your email settings. <a href="/members-login" target="_top">Log in</a>';return}
 who.textContent='Emails go to '+d.email+'. Choose which ones you get. Account emails, such as password help, always arrive.';box.hidden=false;
 box.querySelectorAll('input').forEach(i=>i.checked=d.prefs[i.dataset.k]!==false);
}).catch(()=>{who.textContent='Could not load your settings. Please try again.'});
document.getElementById('save').onclick=()=>{const prefs={};box.querySelectorAll('input').forEach(i=>prefs[i.dataset.k]=i.checked);msg.textContent='Saving…';
 fetch('/api/email/prefs',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...auth,prefs})})
 .then(r=>{msg.textContent=r.ok?'Saved.':'Could not save. Please try again.'}).catch(()=>{msg.textContent='Could not save. Please try again.'})};})();</script>`, 200, { kicker: 'Settings', title: 'Email notifications', sub: 'Choose which InhinyeroPH emails you get.' });
}
async function emailPrefsRoute(req, env, url) {
  const b = req.method === 'POST' ? await readJson(req) : null;
  let u = null;
  const lu = b ? b.u : url.searchParams.get('u');
  if (lu) {
    const p = new URLSearchParams({ u: String(lu), t: String((b ? b.t : url.searchParams.get('t')) || '') });
    u = await emailLinkUser(env, new URL('http://x/?' + p), null);
  } else u = await currentUser(req, env);
  if (!u) fail(401, 'Log in to change your email settings.');
  if (req.method === 'GET') return json({ email: u.email, prefs: { replies: true, messages: true, connections: true, ...emailPrefs(u) } });
  const prefs = {};
  for (const k of Object.keys(EMAIL_KINDS)) prefs[k] = !(b.prefs && b.prefs[k] === false);
  await env.DB.prepare('UPDATE users SET email_prefs = ? WHERE id = ?').bind(JSON.stringify(prefs), u.id).run();
  return json({ ok: true, prefs });
}

// ---------------------------------------------------------------- subscriptions (PayMongo)
// Prepaid plans: a member pays for 1 month or 1 year on PayMongo's own checkout page (GCash, Maya, QR Ph, card ...),
// and the plan is turned on as soon as PayMongo confirms the payment: by its webhook (POST /api/billing/webhook), or,
// whichever comes first, by the check the Plans page makes when the member comes back (GET /api/billing/me). Nothing
// renews by itself; paying again for the same plan adds the time to the end of the current one. Admins can also grant
// a plan for some days (Admin and moderation → Plans).
//
// Setup (DEPLOY.md, "Subscriptions"): the Worker secret PAYMONGO_SECRET_KEY (sk_test_... to test, sk_live_... for real
// payments), then "Set up the PayMongo webhook" on the admin page once. Optional vars: PAYMONGO_METHODS (which payment
// methods the checkout offers, comma separated) and PAYMONGO_API_URL (local tests only).
//
// To change a plan's name or price: PLANS below. To change which tools a plan opens: design/engineering-tools.xlsx,
// then python build/tool_plans.py (writes src/tool-plans.json). Prices are in centavos: 19900 = PHP 199.00.
// The proposed membership plans (Master Catalog R0): a year costs ten months. Review Pass opens the same tools as Free
// (the General Engineering toolbox); what it adds is board exam review.
const PLANS = {
  free:              { name: 'Free',              rank: 0, month: 0,     year: 0 },
  review_pass:       { name: 'Review Pass',       rank: 1, month: 9900,  year: 99000 },
  professional:      { name: 'Professional',      rank: 2, month: 19900, year: 199000 },
  professional_plus: { name: 'Professional Plus', rank: 3, month: 49900, year: 499000 },
};
const PAID_PLANS = Object.keys(PLANS).filter(k => PLANS[k].rank > 0);
// What each plan allows besides engineering tools, as the Plans page (build/static/pricing.html) lists it. The site gets
// these with the member's plan (planView), so the browser can say the limit before an upload; the server checks again.
//   attachMB:  largest file or video sent in Messages
//   groupSize: most people in a group chat, by the plan of the group's admin
//   review:    PRC board review ('sample': starter mock exam and one worked solution; 'full': study planner, progress
//              tracking, own question banks and every worked solution)
const PLAN_LIMITS = {
  free:              { attachMB: 10,  groupSize: 10,  review: 'sample' },
  review_pass:       { attachMB: 25,  groupSize: 25,  review: 'full' },
  professional:      { attachMB: 50,  groupSize: 50,  review: 'full' },
  professional_plus: { attachMB: 100, groupSize: 100, review: 'full' },
};
const GROUP_SIZE_MAX = 100;   // the largest groupSize above
const PAYMONGO_METHODS = 'qrph,gcash,paymaya,card,grab_pay';
const PENDING_CHECK_MS = 2 * DAY;     // unpaid checkouts older than this are no longer checked with PayMongo

// The member's plan now (currentUser brings sub_plan and sub_expires along with the session).
function planOf(user) {
  if (user && user.sub_plan && PLANS[user.sub_plan] && user.sub_expires > Date.now()) return { key: user.sub_plan, expires: user.sub_expires };
  return { key: 'free', expires: 0 };
}
// Admins get the highest limits, as they may open every tool (to check the site).
const limitsFor = user => PLAN_LIMITS[user && user.role === 'admin' ? 'professional_plus' : planOf(user).key];
const planView = user => { const p = planOf(user); return { key: p.key, name: PLANS[p.key].name, expires: p.expires, limits: limitsFor(user) }; };
const attachMax = user => limitsFor(user).attachMB * 1024 * 1024;
// The lowest plan that opens a tool (from the sheet), or null for a Tool ID the sheet does not have.
const toolNeed = id => (Object.prototype.hasOwnProperty.call(TOOL_PLANS, id) ? TOOL_PLANS[id] : null);
// May this member open this tool? Admins may open every tool (to check them); signed-out visitors only Free tools.
function canUseTool(user, toolId) {
  const need = toolNeed(toolId);
  if (!need) return false;
  if (user && user.role === 'admin') return true;
  return PLANS[planOf(user).key].rank >= PLANS[need].rank;
}
// Where a new plan period starts. The same plan: at the end of the current one. Another plan: today, plus the time left
// on the current plan converted at its value (30 days of a PHP 199 plan become 12 days of a PHP 499 plan), so a member
// who upgrades keeps what they paid for.
function planStart(sub, plan, now) {
  if (!sub || sub.expires_at <= now || !PLANS[sub.plan]) return now;
  if (sub.plan === plan) return sub.expires_at;
  const from = PLANS[sub.plan].month, to = PLANS[plan].month;
  return from && to ? now + Math.round((sub.expires_at - now) * from / to) : now;
}
function addPeriod(start, period, days) {
  const d = new Date(start);
  if (period === 'year') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else if (period === 'month') d.setUTCMonth(d.getUTCMonth() + 1);
  else return start + days * DAY;
  return d.getTime();
}
const pesos = c => 'PHP ' + (c / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pmMode = env => (!env.PAYMONGO_SECRET_KEY ? '' : String(env.PAYMONGO_SECRET_KEY).startsWith('sk_live_') ? 'live' : 'test');

async function paymongo(env, method, path, body) {
  if (!env.PAYMONGO_SECRET_KEY) fail(503, 'Payments are not set up yet. Please try again later.');
  const res = await fetch(String(env.PAYMONGO_API_URL || 'https://api.paymongo.com').replace(/\/$/, '') + '/v1' + path, {
    method,
    headers: { Authorization: 'Basic ' + btoa(env.PAYMONGO_SECRET_KEY + ':'), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = (d.errors && d.errors[0]) || {};
    console.warn('paymongo', method, path, res.status, e.code || '', e.detail || '');
    fail(502, 'PayMongo could not do that: ' + (e.detail || 'error ' + res.status) + '.');
  }
  return d;
}

// What a paid checkout session says about the payment: its PayMongo id and method (gcash, paymaya, card ...).
function paidInfo(cs) {
  const a = (cs && cs.attributes) || {};
  const p = (a.payments || []).find(x => x && x.attributes && x.attributes.status === 'paid');
  if (!p) return null;
  return { paymentId: p.id || '', method: String((p.attributes.source && p.attributes.source.type) || a.payment_method_used || '').slice(0, 30), livemode: !!a.livemode };
}

// Turn on (or extend) the plan of a paid purchase, once: the payment row moves from pending to paid first, so the
// webhook and the Plans page check never both count it.
async function billingActivate(env, pay, info) {
  const now = Date.now();
  const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?').bind(pay.user_id).first();
  const start = planStart(sub, pay.plan, now);
  const end = addPeriod(start, pay.period, pay.days);
  const r = await env.DB.prepare(`UPDATE payments SET status = 'paid', paid_at = ?, payment_id = ?, method = ?, livemode = ?, starts_at = ?, ends_at = ?
    WHERE id = ? AND status = 'pending'`).bind(now, info.paymentId, info.method, info.livemode ? 1 : 0, start, end, pay.id).run();
  if (!r.meta.changes) return false;
  await env.DB.prepare(`INSERT INTO subscriptions (user_id, plan, expires_at, source, updated_at) VALUES (?, ?, ?, 'paymongo', ?)
    ON CONFLICT (user_id) DO UPDATE SET plan = excluded.plan, expires_at = excluded.expires_at, source = excluded.source, updated_at = excluded.updated_at`)
    .bind(pay.user_id, pay.plan, end, now).run();
  return true;
}

async function billingRoute(req, env, url, path, method) {
  // PayMongo's webhook: no session, the signature is the proof.
  if (path === '/api/billing/webhook' && method === 'POST') return billingWebhook(req, env);
  // The plans and prices (for everyone, signed in or not).
  if (path === '/api/billing/plans' && method === 'GET') {
    const user = await currentUser(req, env);
    const counts = {};
    for (const k of Object.keys(PLANS)) counts[k] = 0;
    for (const v of Object.values(TOOL_PLANS)) for (const k of Object.keys(PLANS)) if (PLANS[k].rank >= PLANS[v].rank) counts[k]++;
    return json({
      plans: Object.entries(PLANS).map(([key, p]) => ({ key, name: p.name, rank: p.rank, month: p.month, year: p.year, tools: counts[key] })),
      ready: !!env.PAYMONGO_SECRET_KEY, mode: pmMode(env), plan: user ? planView(user) : null,
    });
  }
  // May I open this tool? (?tool=EE-001)
  if (path === '/api/billing/access' && method === 'GET') {
    const user = await currentUser(req, env), id = String(url.searchParams.get('tool') || '').trim().toUpperCase().slice(0, 20);
    const need = toolNeed(id);
    if (!need) fail(404, 'That tool was not found.');
    return json({ tool: id, need, needName: PLANS[need].name, plan: planOf(user).key, allowed: canUseTool(user, id) });
  }
  const user = await currentUser(req, env);
  if (!user) fail(401, 'Please sign in first.');
  if (path === '/api/billing/me' && method === 'GET') return billingMe(env, user);
  if (path === '/api/billing/checkout' && method === 'POST') return billingCheckout(req, env, url, user);
  if (path.startsWith('/api/billing/admin')) {
    if (user.role !== 'admin') fail(403, 'Admins only.');
    if (path === '/api/billing/admin' && method === 'GET') return billingAdmin(env, url);
    if (path === '/api/billing/admin/grant' && method === 'POST') return billingGrant(req, env, user);
    if (path === '/api/billing/admin/webhook' && method === 'POST') return billingSetupWebhook(req, env, url);
  }
  fail(404, 'Not found.');
}

// Your plan and purchases. Unpaid checkouts from the last two days are checked with PayMongo first, so coming back
// from the checkout page shows the new plan even before (or without) the webhook.
async function billingMe(env, user) {
  const pend = (await env.DB.prepare(`SELECT * FROM payments WHERE user_id = ? AND status = 'pending' AND checkout_id IS NOT NULL AND created_at > ?
    ORDER BY created_at DESC LIMIT 3`).bind(user.id, Date.now() - PENDING_CHECK_MS).all()).results;
  let activated = null;
  if (pend.length && env.PAYMONGO_SECRET_KEY) {
    for (const p of pend) {
      try {
        const info = paidInfo((await paymongo(env, 'GET', '/checkout_sessions/' + encodeURIComponent(p.checkout_id))).data);
        if (info && await billingActivate(env, p, info)) activated = activated || { plan: p.plan, name: PLANS[p.plan].name, period: p.period };
      } catch (e) { console.warn('billing check', p.id, e.message); }
    }
  }
  const [sub, hist] = await env.DB.batch([
    env.DB.prepare('SELECT plan, expires_at, source FROM subscriptions WHERE user_id = ?').bind(user.id),
    env.DB.prepare(`SELECT id, plan, period, days, amount, status, method, created_at, paid_at, starts_at, ends_at, note FROM payments
      WHERE user_id = ? AND (status <> 'pending' OR created_at > ?) ORDER BY created_at DESC LIMIT 30`).bind(user.id, Date.now() - PENDING_CHECK_MS),
  ]);
  const s = sub.results[0];
  const plan = planView({ sub_plan: s && s.plan, sub_expires: s && s.expires_at, role: user.role });
  return json({
    plan, activated, ready: !!env.PAYMONGO_SECRET_KEY, mode: pmMode(env),
    history: hist.results.map(h => ({ id: h.id, plan: h.plan, name: (PLANS[h.plan] || {}).name || h.plan, period: h.period, days: h.days, amount: h.amount,
      status: h.status, method: h.method, created: h.created_at, paid: h.paid_at, starts: h.starts_at, ends: h.ends_at, note: h.note })),
  });
}

async function billingCheckout(req, env, url, user) {
  const b = await readJson(req), plan = String(b.plan || ''), period = String(b.period || '');
  if (!PAID_PLANS.includes(plan)) fail(400, 'Choose a plan.');
  if (period !== 'month' && period !== 'year') fail(400, 'Choose 1 month or 1 year.');
  if (!env.PAYMONGO_SECRET_KEY) fail(503, 'Payments are not set up yet. Please try again later.');
  const cur = planOf(user);
  if (PLANS[cur.key].rank > PLANS[plan].rank)
    fail(409, `You have the ${PLANS[cur.key].name} plan until ${new Date(cur.expires).toISOString().slice(0, 10)}. You can choose a lower plan after it ends.`);
  await throttle(env, [[`checkout:${user.id}`, 20, DAY, 'You have started many payments today. Please try again tomorrow.']]);
  await note(env, `checkout:${user.id}`);
  const id = newId('pay'), now = Date.now(), amount = PLANS[plan][period];
  const site = String(env.SITE_URL || url.origin).replace(/\/$/, '');
  const label = `${PLANS[plan].name} plan, ${period === 'year' ? '1 year' : '1 month'}`;
  const methods = String(env.PAYMONGO_METHODS || PAYMONGO_METHODS).split(',').map(s => s.trim()).filter(Boolean);
  const profile = parseProfile(user.profile);
  await env.DB.prepare(`INSERT INTO payments (id, user_id, plan, period, amount, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)`)
    .bind(id, user.id, plan, period, amount, now).run();
  const d = await paymongo(env, 'POST', '/checkout_sessions', { data: { attributes: {
    line_items: [{ name: label, amount, currency: 'PHP', quantity: 1 }],
    payment_method_types: methods,
    description: 'InhinyeroPH ' + label,
    reference_number: id,
    success_url: `${site}/plans?paid=1`,
    cancel_url: `${site}/plans`,
    send_email_receipt: true, show_description: true, show_line_items: true,
    metadata: { payment_id: id, user_id: user.id, plan, period },
    ...(user.email ? { billing: { email: user.email, name: String(profile.name || user.username).slice(0, 100) } } : {}),
  } } });
  const cs = d.data || {};
  if (!cs.id || !cs.attributes || !cs.attributes.checkout_url) fail(502, 'PayMongo did not return a checkout page. Please try again.');
  await env.DB.prepare('UPDATE payments SET checkout_id = ?, livemode = ? WHERE id = ?').bind(cs.id, cs.attributes.livemode ? 1 : 0, id).run();
  return json({ url: cs.attributes.checkout_url, id });
}

// PayMongo → POST /api/billing/webhook (event checkout_session.payment.paid). The Paymongo-Signature header is
// "t=<time>,te=<test signature>,li=<live signature>": HMAC-SHA256 of "<t>.<raw body>" with the webhook's secret.
async function billingWebhook(req, env) {
  const raw = await req.text();
  if (raw.length > 500000) fail(413, 'Too large.');
  const secret = env.PAYMONGO_WEBHOOK_SECRET
    || await env.DB.prepare("SELECT value FROM billing_settings WHERE key = 'webhook_secret'").first('value');
  if (!secret) fail(503, 'The webhook is not set up.');
  const parts = {};
  for (const kv of String(req.headers.get('Paymongo-Signature') || '').split(',')) { const i = kv.indexOf('='); if (i > 0) parts[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); }
  let evt;
  try { evt = JSON.parse(raw); } catch { fail(400, 'Invalid JSON.'); }
  const a = (evt && evt.data && evt.data.attributes) || {};
  const given = String((a.livemode ? parts.li : parts.te) || '');
  const mac = await hmac(utf8(secret), utf8(`${parts.t || ''}.${raw}`));
  const hex = Array.from(mac, x => x.toString(16).padStart(2, '0')).join('');
  // The docs show hex; base64 is accepted too in case PayMongo sends that.
  const ok = !!parts.t && !!given && [hex, b64(mac)].some(want => want.length === given.length
    && crypto.subtle.timingSafeEqual(utf8(want.toLowerCase() === want ? given.toLowerCase() : given), utf8(want)));
  if (!ok) { console.warn('paymongo webhook: bad signature'); fail(401, 'Bad signature.'); }
  if (a.type !== 'checkout_session.payment.paid') return json({ ok: true, ignored: a.type || '' });
  const cs = a.data || {}, ca = cs.attributes || {};
  const ref = String(ca.reference_number || (ca.metadata && ca.metadata.payment_id) || '');
  const pay = ref ? await env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(ref).first() : null;
  // Only a checkout this site started, for the same session.
  if (!pay || pay.checkout_id !== cs.id) { console.warn('paymongo webhook: unknown checkout', ref, cs.id); return json({ ok: true, ignored: 'unknown' }); }
  const info = paidInfo(cs);
  if (!info) return json({ ok: true, ignored: 'not paid' });
  const done = await billingActivate(env, pay, info);
  return json({ ok: true, activated: done });
}

// Admin: plan status, members with a plan, recent purchases and grants, and whether payments are set up.
async function billingAdmin(env, url) {
  const now = Date.now();
  const [subs, pays, hook] = await env.DB.batch([
    env.DB.prepare(`SELECT s.user_id, s.plan, s.expires_at, s.source, u.username, u.profile FROM subscriptions s JOIN users u ON u.id = s.user_id
      WHERE s.expires_at > ? ORDER BY s.expires_at LIMIT 500`).bind(now),
    env.DB.prepare(`SELECT p.*, u.username, g.username AS granted_by_name FROM payments p JOIN users u ON u.id = p.user_id LEFT JOIN users g ON g.id = p.granted_by
      WHERE p.status <> 'pending' OR p.created_at > ? ORDER BY p.created_at DESC LIMIT 100`).bind(now - PENDING_CHECK_MS),
    env.DB.prepare("SELECT updated_at FROM billing_settings WHERE key = 'webhook_secret'"),
  ]);
  const paid = pays.results.filter(p => p.status === 'paid');
  return json({
    mode: pmMode(env), ready: !!env.PAYMONGO_SECRET_KEY, webhook: !!(env.PAYMONGO_WEBHOOK_SECRET || hook.results.length),
    webhookAt: hook.results.length ? hook.results[0].updated_at : 0,
    methods: String(env.PAYMONGO_METHODS || PAYMONGO_METHODS),
    plans: Object.entries(PLANS).map(([key, p]) => ({ key, name: p.name, month: p.month, year: p.year })),
    subscribers: subs.results.map(s => ({ username: s.username, name: parseProfile(s.profile).name || '', plan: s.plan, name2: PLANS[s.plan] ? PLANS[s.plan].name : s.plan, expires: s.expires_at, source: s.source })),
    payments: pays.results.map(p => ({ id: p.id, username: p.username, plan: p.plan, period: p.period, days: p.days, amount: p.amount, status: p.status,
      method: p.method, livemode: !!p.livemode, created: p.created_at, paid: p.paid_at, ends: p.ends_at, note: p.note, by: p.granted_by_name || '' })),
    totals: { paid: paid.length, amount: paid.reduce((n, p) => n + p.amount, 0) },
  });
}

// Admin: give a member a plan for some days (or end their plan with plan "free"), with a note for the record. Switching
// a member to another plan converts their time left the same way as an upgrade (planStart).
async function billingGrant(req, env, admin) {
  const b = await readJson(req);
  const username = String(b.username || '').trim().replace(/^@/, '').toLowerCase(), plan = String(b.plan || ''), days = Math.round(Number(b.days) || 0);
  const noteText = String(b.note || '').trim().slice(0, 200);
  if (!PLANS[plan]) fail(400, 'Choose a plan.');
  if (plan !== 'free' && (days < 1 || days > 3660)) fail(400, 'Give 1 to 3660 days.');
  const u = await env.DB.prepare("SELECT id, username FROM users WHERE username = ? AND status = 'active'").bind(username).first();
  if (!u) fail(404, 'No active member has that username.');
  const now = Date.now(), id = newId('pay');
  const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?').bind(u.id).first();
  if (plan === 'free') {
    if (!sub || sub.expires_at <= now) fail(400, `@${u.username} is already on the Free plan.`);
    await env.DB.batch([
      env.DB.prepare('UPDATE subscriptions SET expires_at = ?, source = ?, updated_at = ? WHERE user_id = ?').bind(now, 'admin', now, u.id),
      env.DB.prepare(`INSERT INTO payments (id, user_id, plan, period, days, amount, status, method, note, granted_by, created_at, starts_at, ends_at)
        VALUES (?, ?, ?, 'days', 0, 0, 'revoked', 'admin', ?, ?, ?, ?, ?)`).bind(id, u.id, sub.plan, noteText, admin.id, now, now, now),
    ]);
    return json({ ok: true, username: u.username, plan: 'free', expires: 0 });
  }
  const start = planStart(sub, plan, now);
  const end = addPeriod(start, 'days', days);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO subscriptions (user_id, plan, expires_at, source, updated_at) VALUES (?, ?, ?, 'admin', ?)
      ON CONFLICT (user_id) DO UPDATE SET plan = excluded.plan, expires_at = excluded.expires_at, source = excluded.source, updated_at = excluded.updated_at`)
      .bind(u.id, plan, end, now),
    env.DB.prepare(`INSERT INTO payments (id, user_id, plan, period, days, amount, status, method, note, granted_by, created_at, paid_at, starts_at, ends_at)
      VALUES (?, ?, ?, 'days', ?, 0, 'granted', 'admin', ?, ?, ?, ?, ?, ?)`).bind(id, u.id, plan, days, noteText, admin.id, now, now, start, end),
  ]);
  return json({ ok: true, username: u.username, plan, expires: end });
}

// Admin: create the PayMongo webhook for this site and keep its secret (once per key: test, then again for live).
async function billingSetupWebhook(req, env, url) {
  const b = await readJson(req);
  const site = String(env.SITE_URL || url.origin).replace(/\/$/, '');
  if (!/^https:\/\//.test(site)) fail(400, 'PayMongo needs an https address for the webhook. Set it up on the live site.');
  const have = await env.DB.prepare("SELECT value FROM billing_settings WHERE key = 'webhook_mode'").first('value');
  if (have === pmMode(env) && !b.replace) fail(409, 'The webhook is already set up for this key.');
  const d = await paymongo(env, 'POST', '/webhooks', { data: { attributes: { url: site + '/api/billing/webhook', events: ['checkout_session.payment.paid'] } } });
  const secret = d.data && d.data.attributes && d.data.attributes.secret_key;
  if (!secret) fail(502, 'PayMongo did not return the webhook secret.');
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO billing_settings (key, value, updated_at) VALUES ('webhook_secret', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(secret, now),
    env.DB.prepare("INSERT INTO billing_settings (key, value, updated_at) VALUES ('webhook_mode', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(pmMode(env), now),
    env.DB.prepare("INSERT INTO billing_settings (key, value, updated_at) VALUES ('webhook_id', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(String(d.data.id || ''), now),
  ]);
  return json({ ok: true, url: site + '/api/billing/webhook', mode: pmMode(env) });
}
