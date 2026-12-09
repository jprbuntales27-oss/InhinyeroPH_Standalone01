/* InhinyeroPH profile photo: pick a picture, position it in a circle (drag + zoom), save it at once.
   window.IPH_PHOTO.open()            signed-in member: uploads to POST /api/me/photo and refreshes the page.
   window.IPH_PHOTO.open({ onPick })  registration (no account yet): returns the cropped JPEG Blob and a preview URL.
   window.IPH_PHOTO.uploadBlob(blob)  uploads a Blob kept from registration. */
(function () {
  'use strict';
  const OUT = 512, VIEW = 280, MAX_FILE = 15 * 1024 * 1024;
  const A = () => window.IPH_ACCOUNT;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const css = `
.iphp-ov{position:fixed;inset:0;z-index:2147483000;background:rgba(17,24,39,.55);display:grid;place-items:center;padding:16px;font-family:inherit}
.iphp{width:min(420px,100%);background:#fff;border-radius:18px;box-shadow:0 24px 64px rgba(0,0,0,.3);overflow:hidden;color:#1d1d1f}
.iphp-h{display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid rgba(29,29,31,.08)}
.iphp-h h2{margin:0;font-size:1.1rem}
.iphp-x{border:0;background:none;width:34px;height:34px;border-radius:50%;font-size:22px;cursor:pointer;color:#6e6e73}
.iphp-x:hover{background:#f2f2f5}
.iphp-b{padding:20px;display:grid;gap:14px;justify-items:center}
.iphp-drop{width:${VIEW}px;max-width:100%;aspect-ratio:1;border:2px dashed rgba(30,91,216,.35);border-radius:50%;display:grid;place-items:center;text-align:center;color:#424245;background:#f6f9ff;cursor:pointer;padding:30px;box-sizing:border-box;transition:background .15s,border-color .15s}
.iphp-drop.over,.iphp-drop:hover{background:#eaf1ff;border-color:#1e5bd8}
.iphp-drop img{width:96px;height:96px;border-radius:50%;object-fit:cover;margin-bottom:8px}
.iphp-drop strong{display:block;color:#1e5bd8;margin:6px 0 2px}
.iphp-stage{position:relative;width:${VIEW}px;height:${VIEW}px;max-width:100%;border-radius:14px;overflow:hidden;background:#111;touch-action:none;cursor:grab}
.iphp-stage:active{cursor:grabbing}
.iphp-stage canvas{display:block;width:100%;height:100%}
.iphp-ring{position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at center,transparent 0 ${VIEW / 2 - 6}px,rgba(0,0,0,.55) ${VIEW / 2 - 5}px);}
.iphp-ring::after{content:"";position:absolute;inset:5px;border-radius:50%;border:2px solid rgba(255,255,255,.9)}
.iphp-zoom{display:flex;align-items:center;gap:10px;width:${VIEW}px;max-width:100%;color:#6e6e73;font-size:13px}
.iphp-zoom input{flex:1;accent-color:#1e5bd8}
.iphp-tip{margin:0;color:#6e6e73;font-size:13px;text-align:center}
.iphp-err{margin:0;color:#c0162f;font-size:13px;text-align:center}
.iphp-f{display:flex;gap:8px;align-items:center;padding:14px 20px;border-top:1px solid rgba(29,29,31,.08);background:#fafafc}
.iphp-f .sp{flex:1}
.iphp-btn{border:1px solid rgba(29,29,31,.15);background:#fff;color:#1d1d1f;border-radius:999px;padding:8px 16px;font:inherit;font-weight:600;font-size:14px;cursor:pointer}
.iphp-btn:hover{background:#f2f2f5}
.iphp-btn.pri{background:#1e5bd8;border-color:#1e5bd8;color:#fff}
.iphp-btn.pri:hover{background:#174bb5}
.iphp-btn.pri:disabled{opacity:.6;cursor:default}
.iphp-btn.link{border:0;background:none;color:#c0162f;padding:8px 6px}
.iphp-btn.link:hover{text-decoration:underline;background:none}
.iphp-cam{position:absolute;right:2px;bottom:2px;width:36px;height:36px;border-radius:50%;border:2px solid #fff;background:#1e5bd8;color:#fff;display:grid;place-items:center;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25);padding:0}
.iphp-cam:hover{background:#174bb5}
.iphp-cam svg{width:18px;height:18px}`;
  function addCss(doc) {
    if (doc.getElementById('iphPhotoCss')) return;
    const st = doc.createElement('style'); st.id = 'iphPhotoCss'; st.textContent = css; doc.head.appendChild(st);
  }
  const CAMERA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>';

  // A small camera button that sits on an avatar (the avatar's box must be position:relative).
  function cameraButton(label) { return `<button type="button" class="iphp-cam" data-iph-photo aria-label="${esc(label || 'Change profile photo')}" title="${esc(label || 'Change profile photo')}">${CAMERA}</button>`; }

  async function uploadBlob(blob) {
    const res = await fetch('/api/me/photo', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
    let data = {}; try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw new Error(data.error || 'The photo could not be saved (' + res.status + ').');
    await afterChange();
    return data;
  }
  async function removePhoto() {
    const res = await fetch('/api/me/photo', { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
    let data = {}; try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw new Error(data.error || 'The photo could not be removed.');
    await afterChange();
  }
  // Every place that shows the member's own photo reads the account or the member list: refresh both.
  async function afterChange() {
    const a = A();
    if (a) { try { await a.refresh(); } catch (_) {} try { a.members(true); } catch (_) {} }
    for (const f of document.querySelectorAll('iframe')) {
      let w; try { w = f.contentWindow; if (!w || typeof w.loadMemberData !== 'function') continue; } catch (_) { continue; }
      try {
        w.loadMemberData();
        const pageOpen = w.document.querySelector('.iph-pp'), me = a && a.user && a.user.username;
        const done = () => { try { w.refreshAll && w.refreshAll(); if (pageOpen && me && pageOpen.querySelector('[data-iph-photo]')) w.openProfile(me); } catch (_) {} };
        if (typeof w.loadDirectory === 'function') { w.loadDirectory(true); setTimeout(done, 700); } else done();
      } catch (_) {}
    }
    window.dispatchEvent(new CustomEvent('iph:photo'));
  }

  function open(opts = {}) {
    addCss(document);
    const a = A(), signedIn = !!(a && a.user), current = opts.current ?? (a && a.profile && a.profile.photo) ?? '';
    if (!opts.onPick && !signedIn) { if (a) location.hash = '#members-login'; return; }
    const ov = document.createElement('div');
    ov.className = 'iphp-ov';
    ov.innerHTML = `<div class="iphp" role="dialog" aria-modal="true" aria-labelledby="iphpT">
      <div class="iphp-h"><h2 id="iphpT">Profile photo</h2><button type="button" class="iphp-x" data-x aria-label="Close">&times;</button></div>
      <div class="iphp-b"></div>
      <div class="iphp-f"></div></div>
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif" hidden>`;
    document.body.appendChild(ov);
    const body = ov.querySelector('.iphp-b'), foot = ov.querySelector('.iphp-f'), input = ov.querySelector('input[type=file]');
    const prevFocus = document.activeElement;
    let img = null, scale = 1, minScale = 1, x = 0, y = 0, canvas = null, ctx = null, busy = false;

    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); try { prevFocus && prevFocus.focus(); } catch (_) {} };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
    ov.querySelector('[data-x]').onclick = close;
    input.onchange = () => { if (input.files[0]) load(input.files[0]); input.value = ''; };

    function err(msg) { let p = body.querySelector('.iphp-err'); if (!p) { p = document.createElement('p'); p.className = 'iphp-err'; body.appendChild(p); } p.textContent = msg; }

    function pickStep() {
      img = null;
      body.innerHTML = `<div class="iphp-drop" tabindex="0" role="button" aria-label="Choose a photo">
          <div>${current ? `<img src="${esc(current)}" alt="Your current photo">` : '<svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="#1e5bd8" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>'}
          <strong>Choose a photo</strong>or drag one here</div></div>
        <p class="iphp-tip">A clear photo of your face helps other engineers recognise you. JPG, PNG or WebP.</p>`;
      foot.innerHTML = `${signedIn && current && !opts.onPick ? '<button type="button" class="iphp-btn link" data-rm>Remove photo</button>' : ''}<span class="sp"></span><button type="button" class="iphp-btn" data-x>Cancel</button><button type="button" class="iphp-btn pri" data-choose>Choose photo</button>`;
      const drop = body.querySelector('.iphp-drop');
      drop.onclick = () => input.click();
      drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } };
      drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave = () => drop.classList.remove('over');
      drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) load(f); };
      foot.querySelector('[data-choose]').onclick = () => input.click();
      foot.querySelector('[data-x]').onclick = close;
      const rm = foot.querySelector('[data-rm]');
      if (rm) rm.onclick = async () => {
        if (!(await (window.IPH_DIALOG ? IPH_DIALOG.confirm('Your initials will show instead.', { title: 'Remove your profile photo?', ok: 'Remove', tone: 'danger' }) : Promise.resolve(confirm('Remove your profile photo?'))))) return;
        rm.disabled = true;
        try { await removePhoto(); toast('Your photo was removed.'); close(); } catch (x) { rm.disabled = false; err(x.message); }
      };
      setTimeout(() => drop.focus(), 0);
    }

    function load(file) {
      if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name)) return err('Choose a picture file (JPG, PNG or WebP).');
      if (file.size > MAX_FILE) return err('That picture is larger than 15 MB. Choose a smaller one.');
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = () => { img = im; cropStep(); };
      im.onerror = () => { URL.revokeObjectURL(url); err('That picture could not be opened. Try a JPG or PNG file.'); };
      im.src = url;
    }

    function cropStep() {
      body.innerHTML = `<div class="iphp-stage"><canvas width="${VIEW * 2}" height="${VIEW * 2}"></canvas><div class="iphp-ring"></div></div>
        <label class="iphp-zoom"><span aria-hidden="true">&minus;</span><input type="range" min="0" max="100" value="0" aria-label="Zoom"><span aria-hidden="true">+</span></label>
        <p class="iphp-tip">Drag to position your face in the circle. Use the slider to zoom.</p>`;
      foot.innerHTML = `<button type="button" class="iphp-btn" data-other>Choose another</button><span class="sp"></span><button type="button" class="iphp-btn" data-x>Cancel</button><button type="button" class="iphp-btn pri" data-save>${opts.onPick ? 'Use this photo' : 'Save photo'}</button>`;
      canvas = body.querySelector('canvas'); ctx = canvas.getContext('2d');
      const V = canvas.width;
      minScale = Math.max(V / img.naturalWidth, V / img.naturalHeight); scale = minScale;
      x = (V - img.naturalWidth * scale) / 2; y = (V - img.naturalHeight * scale) / 2;
      const clamp = () => { const w = img.naturalWidth * scale, h = img.naturalHeight * scale; x = Math.min(0, Math.max(V - w, x)); y = Math.min(0, Math.max(V - h, y)); };
      const draw = () => { clamp(); ctx.fillStyle = '#111'; ctx.fillRect(0, 0, V, V); ctx.drawImage(img, x, y, img.naturalWidth * scale, img.naturalHeight * scale); };
      const zoom = body.querySelector('input[type=range]');
      const setScale = (s, cx = V / 2, cy = V / 2) => { const k = Math.min(minScale * 4, Math.max(minScale, s)) / scale; x = cx - (cx - x) * k; y = cy - (cy - y) * k; scale *= k; zoom.value = String(Math.round((scale / minScale - 1) / 3 * 100)); draw(); };
      zoom.oninput = () => setScale(minScale * (1 + Number(zoom.value) / 100 * 3));
      const stage = body.querySelector('.iphp-stage');
      let drag = null;
      const ratio = () => V / stage.getBoundingClientRect().width;
      stage.onpointerdown = e => { drag = { px: e.clientX, py: e.clientY, x, y }; stage.setPointerCapture(e.pointerId); };
      stage.onpointermove = e => { if (!drag) return; const r = ratio(); x = drag.x + (e.clientX - drag.px) * r; y = drag.y + (e.clientY - drag.py) * r; draw(); };
      stage.onpointerup = stage.onpointercancel = () => { drag = null; };
      stage.onwheel = e => { e.preventDefault(); const b = stage.getBoundingClientRect(), r = ratio(); setScale(scale * (e.deltaY < 0 ? 1.08 : 1 / 1.08), (e.clientX - b.left) * r, (e.clientY - b.top) * r); };
      stage.tabIndex = 0; stage.setAttribute('aria-label', 'Photo position. Use the arrow keys to move it.');
      stage.onkeydown = e => { const d = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key]; if (d) { e.preventDefault(); x += d[0]; y += d[1]; draw(); } };
      draw();
      foot.querySelector('[data-other]').onclick = () => input.click();
      foot.querySelector('[data-x]').onclick = close;
      foot.querySelector('[data-save]').onclick = save;
      setTimeout(() => foot.querySelector('[data-save]').focus(), 0);
    }

    function output() {
      const V = canvas.width, out = document.createElement('canvas');
      out.width = out.height = OUT;
      const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, OUT, OUT);
      o.imageSmoothingQuality = 'high';
      o.drawImage(img, -x / scale, -y / scale, V / scale, V / scale, 0, 0, OUT, OUT);
      return new Promise(res => out.toBlob(b => res({ blob: b, url: out.toDataURL('image/jpeg', .85) }), 'image/jpeg', .88));
    }

    async function save() {
      if (busy) return;
      busy = true;
      const btn = foot.querySelector('[data-save]'); btn.disabled = true; btn.textContent = 'Saving…';
      try {
        const { blob, url } = await output();
        if (opts.onPick) { opts.onPick(blob, url); close(); return; }
        await uploadBlob(blob);
        toast('Your profile photo was updated.');
        close();
      } catch (x) { err(x.message || 'The photo could not be saved.'); btn.disabled = false; btn.textContent = 'Save photo'; busy = false; }
    }

    if (opts.file) load(opts.file); else pickStep();
  }

  function toast(msg) {
    const t = document.createElement('div');
    t.setAttribute('role', 'status');
    t.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483001;background:#1d1d1f;color:#fff;padding:10px 18px;border-radius:999px;font-size:14px;box-shadow:0 8px 24px rgba(0,0,0,.25)';
    t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
  }

  // Any [data-iph-photo] button on the page (or in a same-origin frame that forwards it) opens the dialog.
  document.addEventListener('click', e => { const b = e.target.closest('[data-iph-photo]'); if (b) { e.preventDefault(); open(); } });

  window.IPH_PHOTO = { open, uploadBlob, remove: removePhoto, cameraButton, addCss };
})();
