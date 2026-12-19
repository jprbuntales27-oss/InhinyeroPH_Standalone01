"""Split the single-file InhinyeroPH site into a static folder Cloudflare can serve.

Usage:  python -I build/split.py <source.html> <out_dir>

The source file embeds every tool page and asset inside one <script id="iph-standalone-bundle">.
Cloudflare limits a static file to 25 MiB, so this script writes them out as separate files:

  out/index.html            the main document, with the bundle replaced by a small loader
  out/assets/<hash>.<ext>   CSS, JS, images and fonts (content-addressed, so cached forever)
  out/pages/<hash>.html     tool pages and sub-pages, fetched only when opened
  out/vendor/...            third-party libraries previously loaded from public CDNs

The source file is never modified.
"""
import base64
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patches import MAIN_PATCHES, PAGE_PATCHES, PATCHES  # noqa: E402
from palette import TEXT_EXT, recolor  # noqa: E402  (site-wide pastel theme, see palette.py)

HERE = Path(__file__).resolve().parent

# The first Engineering Tools (382 calculators, all still Upcoming) were retired on 2026-12-12 to make way for
# the upgraded tools. The source file still holds them, so the build leaves them out: the tool list
# (sizeCalcTools) is written empty and their pages (SizeCalc/tools/...) are not written. The Engineering Tools
# page shows "New tools coming soon" instead (build/patches.py). Set to False to bring the old tools back.
RETIRE_OLD_TOOLS = True
OLD_TOOL_PAGES = "SizeCalc/tools/"
VENDOR_SRC = HERE / "vendor-src" / "node_modules"

# The upgraded Engineering Tools (2026-12-12): one page per tool in design/tools/<Tool ID>_R<rev>.html, listed in the
# Master Catalog (design/engineering-tools.xlsx). Every tool the sheet marks "Available" and that has a page joins the
# Engineering Tools list (sizeCalcTools); "Coming Soon" tools are left out. The pages are written to /tp/<Tool ID>-<hash>.html,
# which the Worker serves only to members whose plan opens the tool (src/worker.js, serveToolPage; plans from
# src/tool-plans.json, written by build/tool_plans.py from the same sheet).
ROOT = HERE.parent
TOOL_SHEET = ROOT / "design" / "engineering-tools.xlsx"
TOOL_DIR = ROOT / "design" / "tools"
TOOL_PLANS = ROOT / "dist" / "src" / "tool-plans.json"
TOOL_PAGE_DIR = "tp"
# The sheet's Discipline -> the Engineering Tools page's discipline id (sc35Definitions in the site script).
TOOL_DISCIPLINES = {
    "Data Center Engineering": "data-center", "Architectural Engineering": "architectural", "HVAC Engineering": "hvac",
    "Metallurgical Engineering": "metallurgical", "Sanitary Engineering": "sanitary",
    "Naval Architecture & Marine Engineering": "naval-marine", "Agricultural & Biosystems Engineering": "agri-biosystems",
    "Building Management Systems": "bms", "Electronics & Communications Engineering": "communication",
    "Aeronautical Engineering": "aeronautical", "Chemical Engineering": "chemical", "Manufacturing Engineering": "manufacturing",
    "Mining Engineering": "mining", "Geodetic Engineering": "geodetic", "Plumbing Engineering": "plumbing",
    "Construction & Estimating": "construction", "Piping Engineering": "piping", "Process Engineering": "process",
    "Cathodic Protection Engineering": "cathodic", "Civil & Structural Engineering": "civil", "Electrical Engineering": "electrical",
    "Instrumentation & Control Engineering": "instrumentation", "Mechanical Engineering": "mechanical",
    "General Engineering": "general",
}
_TOOL_ASSET_REF = re.compile(r"\.\./assets/(\d+)\.(?:css|js|png)")


def new_tools():
    """(sizeCalcTools entries, {page path: page html}) for the upgraded tools."""
    from xlsx_read import rows_with_heading
    _, head, rows = rows_with_heading(TOOL_SHEET, "Tool ID")
    if not head:
        sys.exit(f"{TOOL_SHEET.name}: no tab has a 'Tool ID' heading")
    plans = json.loads(TOOL_PLANS.read_text(encoding="utf-8"))
    files = {}
    for f in TOOL_DIR.glob("*.html"):
        m = re.fullmatch(r"([A-Z]+-\d{3})_R(\d+)\.html", f.name)
        if m and (m.group(1) not in files or int(m.group(2)) > files[m.group(1)][0]):
            files[m.group(1)] = (int(m.group(2)), f)
    tools, pages, missing = [], {}, []
    for r in rows:
        tid = r.get("Tool ID", "")
        if not tid or r.get("Status", "").lower() != "available":
            continue
        if tid not in files:
            missing.append(tid)
            continue
        disc = r.get("Discipline", "")
        if disc not in TOOL_DISCIPLINES:
            sys.exit(f"{tid}: discipline '{disc}' is not on the Engineering Tools page (TOOL_DISCIPLINES in split.py)")
        if tid not in plans:
            sys.exit(f"{tid}: not in {TOOL_PLANS.name}; run build/tool_plans.py after changing the sheet")
        cat = r.get("Category / Site Subcategory", "") or "Other tools"
        std = r.get("Key Standard / Reference", "")
        path = f"{OLD_TOOL_PAGES}{tid}.html"
        tools.append({"id": tid, "name": r.get("Tool / Calculator Name", tid), "desc": r.get("Description / What It Does", ""),
                      "tags": [std] if std else [], "discipline": TOOL_DISCIPLINES[disc], "disciplineName": disc,
                      "category": re.sub(r"[^a-z0-9]+", "-", cat.lower()).strip("-"), "categoryName": cat,
                      "plan": plans[tid], "url": path})
        html = files[tid][1].read_text(encoding="utf-8").replace("\r\n", "\n")
        pages[path] = _TOOL_ASSET_REF.sub(lambda m: f"__IPH_ASSET_{m.group(1)}__", html)
    if missing:
        sys.exit(f"{len(missing)} Available tools have no page in {TOOL_DIR}: {', '.join(missing[:10])}")
    return tools, pages

# Frame documents for a page that is still downloading, or that failed to download. They use the site's standard
# loading state (blue-on-grey ring, 13px grey text) and empty-state card (white, 16px corners, outline button).
# In the loader their "</" is written "<\/" so they can sit inside its <script>.
_FRAME_CSS = ('html,body{margin:0;min-height:100%;background:#f5f5f7}'
              'body{min-height:100vh;display:grid;place-items:center;font:13px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#6e6e73}')
LOADING_DOC = ('<!doctype html><meta charset=utf-8><style>' + _FRAME_CSS +
               '.l{display:flex;align-items:center;gap:8px;animation:f .2s .3s both}'
               '.s{width:16px;height:16px;box-sizing:border-box;border:2px solid #e8e8ed;border-top-color:#0071e3;border-radius:50%;animation:s .8s linear infinite}'
               '@keyframes s{to{transform:rotate(360deg)}}@keyframes f{from{opacity:0}}'
               '@media (prefers-reduced-motion:reduce){.s{animation-duration:2.4s}}'
               '</style><div class=l role=status><span class=s aria-hidden=true></span>Loading…</div>')
ERROR_DOC = ('<!doctype html><meta charset=utf-8><style>' + _FRAME_CSS +
             '.c{background:#fff;border:1px solid #e8e8ed;border-radius:16px;padding:32px 20px;text-align:center;max-width:420px;margin:24px}'
             'h2{font-size:15px;font-weight:600;line-height:1.35;color:#1d1d1f;margin:0 0 4px}p{margin:0}'
             'button{margin-top:14px;height:40px;padding:0 16px;border:1px solid rgba(134,134,139,.45);border-radius:999px;background:#fff;'
             'color:#1d1d1f;font:600 12px system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;cursor:pointer}'
             'button:hover{background:#f5f5f7}</style><div class=c role=alert><h2>This page could not load</h2>'
             '<p>Check your connection and try again.</p><button onclick="top.location.reload()">Reload</button></div>')

# Public CDN URL -> (package file, served path). Versions match the URLs exactly.
VENDOR = {
    "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js": ("jspdf/dist/jspdf.umd.min.js", "vendor/jspdf-2.5.1/jspdf.umd.min.js"),
    "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js": ("html2canvas/dist/html2canvas.min.js", "vendor/html2canvas-1.4.1/html2canvas.min.js"),
    "https://cdnjs.cloudflare.com/ajax/libs/pdfobject/2.1.1/pdfobject.min.js": ("pdfobject/pdfobject.min.js", "vendor/pdfobject-2.1.1/pdfobject.min.js"),
    "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js": ("pdf-lib/dist/pdf-lib.min.js", "vendor/pdf-lib-1.17.1/pdf-lib.min.js"),
    "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js": ("jszip/dist/jszip.min.js", "vendor/jszip-3.10.1/jszip.min.js"),
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs": ("pdfjs-dist/build/pdf.min.mjs", "vendor/pdfjs-dist-4.10.38/pdf.min.mjs"),
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs": ("pdfjs-dist/build/pdf.worker.min.mjs", "vendor/pdfjs-dist-4.10.38/pdf.worker.min.mjs"),
    "https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js": ("qrcodejs/qrcode.min.js", "vendor/qrcodejs-1.0.0/qrcode.min.js"),
    "https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js": ("jsbarcode/dist/JsBarcode.all.min.js", "vendor/jsbarcode-3.11.6/JsBarcode.all.min.js"),
}

EXT = {
    "application/json": "json", "text/css": "css", "text/javascript": "js",
    "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/jpeg": "jpg",
    "image/svg+xml": "svg", "font/woff2": "woff2", "font/opentype": "otf",
}
MARKER = re.compile(r"__IPH_ASSET_(\d+)__")

# Each synchronous page() caller becomes an asynchronous fill(frame, ...) call.
CALLER_PATCHES_ASSET31 = [
    ("frame.srcdoc=window.IPH_BUNDLE.page('pages/unit-converter.html');",
     "window.IPH_BUNDLE.fill(frame,'pages/unit-converter.html');"),
    ("frame.srcdoc=window.IPH_BUNDLE.page('pages/'+name+'.html',start);",
     "window.IPH_BUNDLE.fill(frame,'pages/'+name+'.html',start);"),
    ("frame.srcdoc=window.IPH_BUNDLE.page(tool.url);",
     "window.IPH_BUNDLE.fill(frame,tool.url);"),
]
# This caller sits inside a doubly HTML-escaped srcdoc attribute of the main document.
CALLER_PATCH_MAIN = (
    "frame.srcdoc=window.top.IPH_BUNDLE.page(&amp;#x27;pages/boq-project-schedule.html&amp;#x27;,model);",
    "window.top.IPH_BUNDLE.fill(frame,&amp;#x27;pages/boq-project-schedule.html&amp;#x27;,model);",
)


def _ver(name):
    """Short content hash for a static file's ?v= so a changed file is never served from an old cache."""
    return h((HERE / "static" / name).read_bytes())[:10]


def h(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:16]


def replace_once(text, old, new, where):
    n = text.count(old)
    if n != 1:
        sys.exit(f"patch target found {n} times in {where}: {old[:80]}")
    return text.replace(old, new)


# Clean addresses (static/route.js): code in the main page reads and writes the route through IPH_ROUTE.hash
# instead of location.hash; framed pages reach it as parent.IPH_ROUTE / top.IPH_ROUTE. A framed page's own
# location.hash (its own address) is left alone.
_ROUTE_FRAME = re.compile(r"\b((?:window\.)?(?:parent|top))\.location\.hash\b")
_ROUTE_MAIN = re.compile(r"(?<![\w.$])((?:window\.)?)location\.hash\b")
MAIN_ASSETS = {"31"}  # assets that run in the main page (the site router); the others run in frames


def route_frame(text):
    return _ROUTE_FRAME.sub(lambda m: f"({m.group(1)}.IPH_ROUTE||{m.group(1)}.location).hash", text)


def route_main(text):
    return _ROUTE_MAIN.sub(lambda m: f"(window.IPH_ROUTE||{m.group(1)}location).hash", route_frame(text))


def route_main_scripts(html):
    """index.html: inline <script> blocks are main-page code; tool pages held in srcdoc attributes are frames."""
    html = route_frame(html)
    return re.sub(r"(<script(?![^>]*\bsrc=)[^>]*>)(.*?)(</script>)", lambda m: m.group(1) + route_main(m.group(2)) + m.group(3), html, flags=re.S)


def vendorize(text):
    for cdn, (_, served) in VENDOR.items():
        text = text.replace(cdn, "/" + served)
    return text


def main(src, out):
    src, out = Path(src), Path(out)
    html = src.read_text(encoding="utf-8").replace("\r\n", "\n")

    # --- locate the bundle script -------------------------------------------------------------
    open_tag = '<script id="iph-standalone-bundle">'
    s0 = html.index(open_tag)
    s1 = html.index("</script>", s0) + len("</script>")
    bundle = html[s0:s1]
    dec = json.JSONDecoder()
    a_at = bundle.index("const assets=") + len("const assets=")
    assets, a_end = dec.raw_decode(bundle, a_at)
    p_at = bundle.index("pages=", a_end) + len("pages=")
    pages, _ = dec.raw_decode(bundle, p_at)
    print(f"bundle: {len(assets)} assets, {len(pages)} pages")

    # page() builds each sub-page from the stored HTML plus pieces of the main document; keep that
    # code verbatim and only swap where the HTML comes from.
    m = re.search(r"function page\(path,start=''\)\{const p=pages\[path\];if\(!p\)throw Error\('Missing bundled page '\+path\);(.*?)\}\nwindow\.IPH_BUNDLE=", bundle, re.S)
    if not m:
        sys.exit("could not find page() in the bundle")
    page_body = m.group(1)  # uses p, path, start, marker, url()

    out.mkdir(parents=True, exist_ok=True)
    for child in out.iterdir():
        shutil.rmtree(child) if child.is_dir() else child.unlink()
    (out / "assets").mkdir()
    (out / "pages").mkdir()
    (out / TOOL_PAGE_DIR).mkdir()

    # --- assets ---------------------------------------------------------------------------------
    for old, new in CALLER_PATCHES_ASSET31:
        assets["31"][1] = replace_once(assets["31"][1], old, new, "asset 31")

    # Real accounts (build/patches.py): members, forum and header use the /api account service.
    for aid, old, new in PATCHES:
        text = assets[aid][1]
        if isinstance(old, tuple):
            found = re.findall(old[1], text, re.S)
            if len(found) != 1:
                sys.exit(f"patch regex matched {len(found)} times in asset {aid}: {old[1][:80]}")
            assets[aid][1] = re.sub(old[1], lambda _m: new, text, count=1, flags=re.S)
        else:
            assets[aid][1] = replace_once(text, old, new, f"asset {aid}")

    tool_pages = set()
    if RETIRE_OLD_TOOLS:
        a31 = assets["31"][1]
        i = a31.index("sizeCalcTools=[") + len("sizeCalcTools=")
        old, n = json.JSONDecoder().raw_decode(a31[i:])
        dropped = [k for k in pages if k.startswith(OLD_TOOL_PAGES)]
        if len(dropped) != len(old):
            sys.exit(f"retire tools: {len(old)} tools but {len(dropped)} tool pages")
        for k in dropped:
            del pages[k]
        print(f"retired tools: {len(old)} tools and their pages left out")
        tools, new_pages = new_tools()
        assets["31"][1] = a31[:i] + json.dumps(tools, ensure_ascii=False, separators=(",", ":")) + a31[i + n:]
        pages.update(new_pages)
        tool_pages = set(new_pages)
        print(f"engineering tools: {len(tools)} tools from {TOOL_SHEET.name}")

    asset_url = {}

    def write_asset(aid, stack=()):
        if aid in asset_url:
            return asset_url[aid]
        if aid in stack:
            sys.exit(f"asset cycle at {aid}")
        mime, body, *rest = assets[aid]
        ext = EXT.get(mime) or sys.exit(f"unknown type {mime}")
        if rest and rest[0]:
            data = base64.b64decode(body)
        else:
            body = MARKER.sub(lambda mm: write_asset(mm.group(1), stack + (aid,)), body)
            if ext == "js":
                body = route_main(body) if aid in MAIN_ASSETS else route_frame(body)
            data = recolor(vendorize(body)).encode("utf-8")
        name = f"assets/{h(data)}.{ext}"
        (out / name).write_bytes(data)
        asset_url[aid] = "/" + name
        return asset_url[aid]

    for aid in assets:
        write_asset(aid)

    # --- pages ----------------------------------------------------------------------------------
    for path, old, new in PAGE_PATCHES:
        pages[path] = replace_once(pages[path], old, new, path)
    page_url = {}
    for path, body in pages.items():
        body = recolor(vendorize(route_frame(MARKER.sub(lambda mm: asset_url[mm.group(1)], body))))
        data = body.encode("utf-8")
        # Tool pages carry their Tool ID in the name, for the Worker's plan check.
        name = (f"{TOOL_PAGE_DIR}/{Path(path).stem}-{h(data)}.html" if path in tool_pages else f"pages/{h(data)}.html")
        (out / name).write_bytes(data)
        page_url[path] = "/" + name

    # --- vendor libraries -----------------------------------------------------------------------
    for cdn, (pkg_file, served) in VENDOR.items():
        dst = out / served
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(VENDOR_SRC / pkg_file, dst)

    # --- static files (Cloudflare _headers etc.) ---------------------------------------------
    for f in (HERE / "static").iterdir():
        if f.is_dir():  # e.g. static/badges -> /badges/
            shutil.copytree(f, out / f.name)
        elif f.suffix in TEXT_EXT:
            text = f.read_text(encoding="utf-8")
            # route.js is the router itself; sw.js (service worker, web push) has no page address to rewrite.
            if f.suffix == ".js" and f.name not in ("route.js", "sw.js"):
                text = route_main(text)
            (out / f.name).write_text(recolor(text), encoding="utf-8", newline="\n")
        else:
            shutil.copyfile(f, out / f.name)

    # --- new loader -----------------------------------------------------------------------------
    manifest = json.dumps({"a": asset_url, "p": page_url}, separators=(",", ":")).replace("</", "<\\/")
    # Built outside the f-strings below: a backslash inside an f-string expression needs Python 3.12.
    loading_js = json.dumps(LOADING_DOC).replace("</", "<\\/")
    error_js = json.dumps(ERROR_DOC).replace("</", "<\\/")
    loader = (
        open_tag + "\n(function(){'use strict';\n"
        "// Split build: assets and pages are separate files on the server (see build/split.py).\n"
        f"const M={manifest};\n"
        "const marker=/__IPH_ASSET_(\\d+)__/g, cache=Object.create(null);\n"
        # Asset files are cached for a year, and so is a 404 met while a deploy is still spreading. If a file
        # fails, reload once with ?b=<stamp> on every asset and page URL: a new cache key the server ignores.
        "const bust=(()=>{try{return sessionStorage.getItem('iph_bust')||''}catch(_){return ''}})(),q=u=>bust?u+'?b='+bust:u;\n"
        "function url(id){const u=M.a[id];if(!u)throw Error('Missing asset '+id);return q(u);}\n"
        "function src(path){const u=M.p[path];if(!u)throw Error('Missing page '+path);return q(u);}\n"
        f"function build(p,path,start){{{page_body}}}\n"
        # A 404 means the site was redeployed while this tab was open: reload once to pick up the new file list.
        "function stale(){try{if(sessionStorage.getItem('iph_stale_reload'))return false;sessionStorage.setItem('iph_stale_reload','1');sessionStorage.setItem('iph_bust',Date.now().toString(36))}catch(_){return false}location.reload();return true}\n"
        # Once per tab session (bust stays set), so a file that is really missing cannot cause a reload loop.
        "addEventListener('error',e=>{const t=e.target,u=t&&(t.tagName==='SCRIPT'?t.src:t.tagName==='LINK'?t.href:'');if(!bust&&u&&/^\\/(assets|pages)\\//.test(new URL(u,location.href).pathname)){try{sessionStorage.removeItem('iph_stale_reload')}catch(_){}stale();}},true);\n"
        "function load(path){return cache[path]??=fetch(src(path)).then(r=>{if(r.status===404&&stale())return new Promise(()=>{});if(!r.ok)throw Error(r.status+' '+path);try{sessionStorage.removeItem('iph_stale_reload')}catch(_){}return r.text()}).catch(e=>{delete cache[path];throw e});}\n"
        "function pageAsync(path,start=''){return load(path).then(p=>build(p,path,start));}\n"
        # Synchronous fallback for any caller not converted to fill(); blocks while it downloads.
        "function page(path,start=''){const x=new XMLHttpRequest();x.open('GET',src(path),false);x.send();if(x.status!==200)throw Error(x.status+' '+path);return build(x.responseText,path,start);}\n"
        # While a page downloads its frame shows the site's standard loading state (after 0.3 s, so quick loads
        # don't flash); a failed download shows the standard empty-state card with a Reload button.
        f"const LOADING_DOC={loading_js},ERROR_DOC={error_js};\n"
        "function fill(frame,path,start=''){if(!(path in cache))frame.srcdoc=LOADING_DOC;"
        "return pageAsync(path,start).then(h=>{frame.srcdoc=h},e=>{console.error(e);frame.srcdoc=ERROR_DOC;});}\n"
        "window.IPH_BUNDLE={url,page,pageAsync,fill,paths:Object.keys(M.p)};\n"
        "})();\n</script>"
    )

    # account.js defines window.IPH_ACCOUNT before the site scripts run.
    html = html[:s0] + '<script src="/account.js"></script>\n' + loader + html[s1:]
    html = replace_once(html, *CALLER_PATCH_MAIN, "index.html")
    for old, new in MAIN_PATCHES:  # edits to the main document (e.g. Members Chat)
        html = replace_once(html, old, new, "index.html")
    html = vendorize(html)
    html = route_main_scripts(html)
    # The clean-address router runs before anything else reads the address; dialog.js replaces the browser's
    # alert/confirm/prompt boxes (here and in every frame) before any code can call them; gate.js shows only the
    # login page to visitors who are not signed in.
    html = replace_once(html, "<head>", '<head><script src="/route.js"></script><script src="/dialog.js"></script><script src="/gate.js"></script>', "index.html")
    # Web app manifest (static/manifest.webmanifest): lets members add the site to the Home Screen, which iPhone and
    # iPad need before web push alerts work there. app.js (static/app.js) offers the install and registers sw.js.
    html = replace_once(html, "</head>", '<link rel="manifest" href="/manifest.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="InhinyeroPH"><meta name="apple-mobile-web-app-status-bar-style" content="default"><meta name="theme-color" content="#ffffff"><script src="/app.js?v=' + _ver("app.js") + '" defer></script></head>', "index.html")

    # Large inline images in markup/CSS become cacheable files. Images held in JavaScript string
    # constants stay inline, since code may draw them onto a canvas or into a PDF.
    def extract(mm):
        if html[max(0, mm.start() - 12):mm.start()].endswith(('="', "='")) and \
                re.search(r"(?:const|let|var)\s+\w+\s*=\s*[\"']$", html[max(0, mm.start() - 40):mm.start()]):
            return mm.group(0)
        data = base64.b64decode(mm.group(2))
        name = f"assets/{h(data)}.{EXT[mm.group(1)]}"
        (out / name).write_bytes(data)
        return "/" + name

    html = re.sub(r"data:(image/(?:png|webp|jpeg|gif));base64,([A-Za-z0-9+/=]{20000,})", extract, html)
    (out / "index.html").write_text(recolor(html), encoding="utf-8", newline="\n")

    write_tools_manifest(out)
    write_plan_catalog(out)

    total = sum(f.stat().st_size for f in out.rglob("*") if f.is_file())
    biggest = max((f for f in out.rglob("*") if f.is_file()), key=lambda f: f.stat().st_size)
    print(f"index.html {len(html.encode()):,} bytes; {sum(1 for _ in out.rglob('*') if _.is_file())} files, {total:,} bytes total")
    print(f"largest file: {biggest.relative_to(out)} {biggest.stat().st_size:,} bytes")


def write_plan_catalog(out):
    """plans-catalog.json: every tool in the Master Catalog (Available and Coming Soon) with the lowest plan that opens it,
    for the Plans page (static/pricing.html): its counts, discipline coverage and searchable catalogue."""
    from xlsx_read import rows_with_heading
    _, head, rows = rows_with_heading(TOOL_SHEET, "Tool ID")
    plans = json.loads(TOOL_PLANS.read_text(encoding="utf-8"))
    names = {"free": "Free", "review_pass": "Review Pass", "professional": "Professional", "professional_plus": "Professional Plus"}
    data = [{"id": r["Tool ID"], "name": r.get("Tool / Calculator Name", ""), "discipline": r.get("Discipline", ""),
             "category": r.get("Category / Site Subcategory", ""), "ref": r.get("Key Standard / Reference", ""),
             "status": r.get("Status", ""), "tier": names.get(plans.get(r["Tool ID"], ""), "")}
            for r in rows if r.get("Tool ID") and r["Tool ID"] in plans]
    (out / "plans-catalog.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"plans-catalog.json: {len(data)} tools")


def write_tools_manifest(out):
    """tools-manifest.json: the Engineering Tools list (sizeCalcTools) for the Worker. Admins enable tools from it
    in /admin → Engineering Tools; a tool not enabled there (any new tool too) is Upcoming."""
    for f in sorted((out / "assets").glob("*.js")):
        s = f.read_text(encoding="utf-8")
        i = s.find("sizeCalcTools=[")
        if i < 0:
            continue
        tools, _ = json.JSONDecoder().raw_decode(s[i + len("sizeCalcTools="):])
        keep = ("id", "name", "desc", "discipline", "disciplineName", "category", "categoryName", "plan")
        data = {"tools": [{k: t.get(k, "") for k in keep} for t in tools if t.get("id")]}
        (out / "tools-manifest.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"tools-manifest.json: {len(data['tools'])} tools")
        return
    print("tools-manifest.json: no tool list found")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
