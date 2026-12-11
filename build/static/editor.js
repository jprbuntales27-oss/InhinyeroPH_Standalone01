/* InhinyeroPH formatted editor for the Forum (new topic and replies).
   window.IPH_EDITOR.attach(textarea[, opts]) puts a "what you see is what you get" editor in place of the text box:
   bold, inline code and formulas show as they will in the post, lists and quotes as lists and quotes, with an icon
   toolbar, Write / Markdown tabs, Markdown shortcuts as you type (- , 1. , > , ```, `code`, $formula$, **bold**),
   Ctrl+B / Ctrl+K / Ctrl+E, Ctrl+Enter to post, @mentions and emoji, and a draft kept in this browser as you type.
   The text box stays the source of truth: every change writes the same Markdown the Forum stores (md() in the forum
   page renders it), so posting, quoting, @mentions and the server's checks work as before, and code that sets
   textarea.value (Quote, Reply) updates the editor. The Markdown tab shows the text box itself.
   window.IPH_EDITOR.watch(selector[, opts]) attaches to matching boxes now and whenever they appear.
   opts.hide: selectors of controls the editor replaces (the old Preview button and panel).
   opts.draftKey(textarea): the storage key for the box's draft ('' for none); default: box id and page address.
   Plain spans with role="button" are used instead of <button>: the forum page styles every button. */
(() => {
  'use strict';
  if (window.IPH_EDITOR) return;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ZW = '​';
  const VALUE = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  const rawSet = (ta, v) => VALUE.set.call(ta, v), rawGet = ta => VALUE.get.call(ta);

  // ---------------------------------------------------------------- Markdown -> editor HTML (the subset md() renders)
  function inlineHtml(x) {
    return x.replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\$([^$\n]+)\$/g, '<span class="formula">$1</span>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
  }
  function fromMd(src) {
    const blocks = [];
    const s = esc(String(src || '')).replace(/```([\s\S]*?)(```|$)/g, (m, c) => { blocks.push(c.replace(/^\n|\n$/g, '')); return '\u0000' + (blocks.length - 1) + '\u0000'; });
    const out = []; let list = null, quote = null;
    const flush = () => {
      if (list) { out.push(`<${list.t}>${list.i.map(i => '<li>' + (inlineHtml(i) || '<br>') + '</li>').join('')}</${list.t}>`); list = null; }
      if (quote) { out.push('<blockquote>' + quote.map(q => '<p>' + (inlineHtml(q) || '<br>') + '</p>').join('') + '</blockquote>'); quote = null; }
    };
    for (const line of s.split('\n')) {
      let m;
      if ((m = line.match(/^\u0000(\d+)\u0000$/))) { flush(); out.push('<pre>' + (blocks[+m[1]] || '<br>') + '</pre>'); }
      else if ((m = line.match(/^[-*]\s+(.*)/))) { if (!list || list.t !== 'ul') { flush(); list = { t: 'ul', i: [] }; } list.i.push(m[1]); }
      else if ((m = line.match(/^\d+[.)]\s+(.*)/))) { if (!list || list.t !== 'ol') { flush(); list = { t: 'ol', i: [] }; } list.i.push(m[1]); }
      else if ((m = line.match(/^&gt;\s?(.*)/))) { if (list) flush(); (quote = quote || []).push(m[1]); }
      else if (!line.trim()) flush();
      else { flush(); out.push('<p>' + inlineHtml(line) + '</p>'); }
    }
    flush();
    return out.join('').replace(/\u0000(\d+)\u0000/g, (m, i) => '<pre>' + (blocks[+i] || '<br>') + '</pre>');
  }

  // ---------------------------------------------------------------- editor HTML -> Markdown
  const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|TABLE|TR|SECTION|ARTICLE|HEADER|FOOTER)$/;
  const clean = t => t.replace(/ /g, ' ').replace(/​/g, '');
  const wrapLines = (x, a, b) => x.split('\n').map(l => l.trim() ? a + l + b : l).join('\n');
  function inl(node) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { out += clean(n.data); continue; }
      if (n.nodeType !== 1) continue;
      const t = n.tagName;
      if (t === 'BR') out += '\n';
      else if (t === 'CODE') { const x = clean(n.textContent).replace(/[`\n]/g, ''); if (x) out += '`' + x + '`'; }
      else if (n.classList.contains('formula')) { const x = clean(n.textContent).replace(/[$\n]/g, ''); if (x) out += '$' + x + '$'; }
      else if (t === 'STRONG' || t === 'B' || (n.style && /^(bold|[6-9]00)$/.test(n.style.fontWeight))) {
        const x = inl(n), lead = x.match(/^\s*/)[0], tail = x.match(/\s*$/)[0], core = x.trim();
        out += core ? lead + wrapLines(core.replace(/\*\*/g, ''), '**', '**') + tail : x;
      }
      else if (t === 'A') {
        const h = n.getAttribute('href') || '', x = clean(n.textContent).replace(/[\[\]\n]/g, '').trim();
        out += /^https?:\/\/[^\s)]+$/.test(h) && x ? `[${x}](${h})` : inl(n);
      }
      else if (t === 'IMG' || t === 'SCRIPT' || t === 'STYLE') continue;
      else if (BLOCK.test(t)) { const x = inl(n); out += (out && !out.endsWith('\n') ? '\n' : '') + x + '\n'; }
      else out += inl(n);
    }
    return out;
  }
  function preText(node) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) out += clean(n.data);
      else if (n.tagName === 'BR') out += '\n';
      else if (n.nodeType === 1) { if (BLOCK.test(n.tagName) && out && !out.endsWith('\n')) out += '\n'; out += preText(n); }
    }
    return out.replace(/`{3,}/g, '``');
  }
  function listLines(list, ordered, out) {
    let i = 1;
    for (const li of list.children) {
      if (li.tagName !== 'LI') continue;
      const own = document.createElement('div'), nested = [];
      for (const c of li.childNodes) { if (c.nodeType === 1 && (c.tagName === 'UL' || c.tagName === 'OL')) nested.push(c); else own.append(c.cloneNode(true)); }
      const text = inl(own).replace(/\n+/g, ' ').trim();
      out.push((ordered ? (i++) + '. ' : '- ') + text);
      nested.forEach(n => listLines(n, n.tagName === 'OL', out));
    }
  }
  function toMd(root) {
    const parts = []; let buf = '';
    const para = () => { const lines = buf.split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l.trim()); if (lines.length) parts.push(lines.join('\n')); buf = ''; };
    const walk = el => {
      for (const n of el.childNodes) {
        if (n.nodeType === 3) { buf += clean(n.data); continue; }
        if (n.nodeType !== 1) continue;
        const t = n.tagName;
        if (t === 'UL' || t === 'OL') { para(); const out = []; listLines(n, t === 'OL', out); if (out.length) parts.push(out.join('\n')); }
        else if (t === 'PRE') { para(); parts.push('```\n' + preText(n).replace(/\n+$/, '') + '\n```'); }
        else if (t === 'BLOCKQUOTE') {
          para();
          const q = toMd(n).split('\n').filter(l => l.trim() && !/^```/.test(l)).map(l => '> ' + l.replace(/^>\s?/, ''));
          if (q.length) parts.push(q.join('\n'));
        }
        else if (t === 'BR') buf += '\n';
        else if (BLOCK.test(t) && [...n.children].some(c => /^(UL|OL|PRE|BLOCKQUOTE|P|DIV)$/.test(c.tagName))) { para(); walk(n); para(); }
        else if (BLOCK.test(t)) { para(); buf = inl(n); para(); }
        else { const w = document.createElement('span'); w.append(n.cloneNode(true)); buf += inl(w); }
      }
    };
    walk(root); para();
    return parts.join('\n\n');
  }

  // ---------------------------------------------------------------- look
  const I = d => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICONS = {
    bold: I('<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>'),
    code: I('<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>'),
    formula: I('<path d="M17 5H7l6 7-6 7h10"/>'),
    link: I('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
    ul: I('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>'),
    ol: I('<path d="M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M3.5 14.5a1.5 1.5 0 0 1 3 .5c0 1-3 2-3 3.5h3"/>'),
    quote: I('<path d="M6 17h3l2-4V7H5v6h3M14 17h3l2-4V7h-6v6h3"/>'),
    pre: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m8 10 2 2-2 2M12 15h4"/>'),
  };
  const TOOLS = [
    ['bold', 'Bold (Ctrl+B)'], ['code', 'Inline code (Ctrl+E)'], ['formula', 'Formula'], ['link', 'Link (Ctrl+K)'], '|',
    ['ul', 'Bulleted list'], ['ol', 'Numbered list'], ['quote', 'Quote'], ['pre', 'Code block'], '|', ['emoji', 'Emoji'],
  ];
  const CSS = `
.iphx{border:1px solid var(--border,#e6e8ef);border-radius:12px;background:var(--card,#fff);transition:border-color .15s,box-shadow .15s}
.iphx:focus-within{border-color:#8f9cf0;box-shadow:0 0 0 3px rgba(93,107,201,.14)}
.iphx-top{display:flex;align-items:center;gap:6px;padding:5px 6px;border-bottom:1px solid var(--border,#e6e8ef)}
.iphx-tools{display:flex;align-items:center;gap:2px;flex-wrap:wrap;flex:1;min-width:0}
.iphx-tools .sep{width:1px;height:20px;background:var(--border,#e6e8ef);margin:0 4px}
.iphx-tool{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:8px;color:#5f5b73;cursor:pointer;user-select:none}
.iphx-tool:hover{background:#f4f2fb;color:#2d2a3e}
.iphx-tool[aria-pressed="true"]{background:#eceefb;color:#4f5cc0}
.iphx-tool:focus-visible,.iphx-tab:focus-visible{outline:2px solid #8f9cf0;outline-offset:1px}
.iphx-tool svg{width:18px;height:18px}
.iphx[data-mode="markdown"] .iphx-tools{visibility:hidden}
.iphx-tabs{display:flex;gap:2px;background:#f4f2fb;border-radius:9px;padding:2px;flex:none}
.iphx-tab{padding:5px 11px;border-radius:7px;font-size:12px;font-weight:600;color:#7d7892;cursor:pointer;user-select:none}
.iphx-tab[aria-selected="true"]{background:#fff;color:#2d2a3e;box-shadow:0 1px 2px rgba(15,23,42,.08)}
.iphx-link{display:flex;gap:6px;align-items:center;padding:8px;border-bottom:1px solid var(--border,#e6e8ef);background:#faf9fe}
.iphx-link[hidden]{display:none}
.iphx-link input{flex:1;min-width:0;height:34px;border:1px solid #d9dcea;border-radius:8px;padding:0 10px;font:inherit;font-size:13px;background:#fff}
.iphx-link input:focus{outline:0;border-color:#8f9cf0}
.iphx-btn{display:inline-flex;align-items:center;height:34px;padding:0 14px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;user-select:none;background:#5d6bc9;color:#fff}
.iphx-btn.ghost{background:#fff;color:#2d2a3e;border:1px solid #d9dcea}
.iphx-body{position:relative}
.iphx-ed{min-height:140px;max-height:60vh;overflow-y:auto;padding:12px 14px;outline:0;font-size:14px;line-height:1.6;word-wrap:break-word;white-space:pre-wrap}
.iphx-ed>*:last-child{margin-bottom:0}
.iphx-ed p{margin:0 0 8px}
.iphx-ed ul,.iphx-ed ol{margin:0 0 8px;padding-left:22px}
.iphx-ed a{color:#4f5cc0;text-decoration:underline}
.iphx-ed.is-empty::before{content:attr(data-placeholder);position:absolute;left:14px;right:14px;top:12px;color:#9b97ad;pointer-events:none;white-space:normal}
.iphx[data-mode="markdown"] .iphx-ed{display:none}
.iphx-src{display:none}
.iphx[data-mode="markdown"] .iphx-src{display:block}
.iphx-src textarea{border:0!important;border-radius:0 0 12px 12px!important;box-shadow:none!important;min-height:220px;font:13px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace!important}
.iphx-foot{display:flex;align-items:center;gap:10px;min-height:28px;padding:0 12px 6px;font-size:11.5px;color:#9b97ad}
.iphx-foot .st{flex:1}
.iphx-foot .err{color:#c0392b;font-weight:600}
.iphx-foot .cnt.over{color:#c0392b;font-weight:600}
.iphx-foot kbd{font:inherit!important;font-weight:600!important;color:#7d7892;background:none!important;border:0!important;padding:0!important}
.iphx-epop{margin:0 8px 8px}
.iphx-mpop{position:fixed}
@media(max-width:600px){.iphx-tool{width:30px;height:30px}.iphx-foot .keys{display:none}}
`;
  let styled = false;
  const style = () => { if (styled) return; styled = true; const s = document.createElement('style'); s.id = 'iph-editor-css'; s.textContent = CSS; document.head.append(s); };
  const press = (el, fn) => {
    el.addEventListener('click', fn);
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } });
  };

  // ---------------------------------------------------------------- drafts
  const draftKey = ta => 'iph_draft:' + (ta.id || ta.name || 'box') + ':' + (String(location.href).split('#')[1] || location.pathname);
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    del(k) { try { localStorage.removeItem(k); } catch (_) {} },
  };
  const live = new Set();

  // ---------------------------------------------------------------- the editor
  function attach(ta, opts = {}) {
    if (!ta || ta.dataset.iphEditor) return;
    ta.dataset.iphEditor = '1';
    style();
    const fld = ta.closest('.fld') || ta.parentElement;
    // The old toolbar, formatting hint and Preview are replaced by the editor.
    fld.querySelectorAll(`.editor-bar[data-editor="${ta.id}"]`).forEach(x => { x.hidden = true; x.style.display = 'none'; });
    const hint = [...fld.children].find(x => x.classList && x.classList.contains('hint'));
    (opts.hide || []).forEach(sel => document.querySelectorAll(sel).forEach(x => { x.hidden = true; x.style.setProperty('display', 'none', 'important'); }));

    const box = document.createElement('div'); box.className = 'iphx'; box.dataset.mode = 'write';
    const label = ta.getAttribute('aria-label') || (ta.id && document.querySelector(`label[for="${ta.id}"]`)?.textContent.replace(/\*/g, '').trim()) || 'Message';
    box.innerHTML = `<div class="iphx-top"><div class="iphx-tools" role="toolbar" aria-label="Formatting">${TOOLS.map(t => t === '|' ? '<span class="sep" aria-hidden="true"></span>'
      : `<span class="iphx-tool" role="button" tabindex="0" data-cmd="${t[0]}" title="${t[1]}" aria-label="${t[1].replace(/ \(.*\)$/, '')}"${t[0] === 'emoji' ? ' aria-expanded="false"' : ' aria-pressed="false"'}>${t[0] === 'emoji' ? ((window.IPH_EMOJI && IPH_EMOJI.icon) || '☺') : ICONS[t[0]]}</span>`).join('')}</div>
      <div class="iphx-tabs" role="tablist" aria-label="Editor mode"><span class="iphx-tab" role="tab" tabindex="0" data-mode="write" aria-selected="true">Write</span><span class="iphx-tab" role="tab" tabindex="0" data-mode="markdown" aria-selected="false" title="Edit the Markdown text">Markdown</span></div></div>
      <div class="iphx-link" hidden><input type="url" placeholder="https://" aria-label="Link address"><span class="iphx-btn" role="button" tabindex="0" data-link="ok">Add link</span><span class="iphx-btn ghost" role="button" tabindex="0" data-link="cancel">Cancel</span></div>
      <div class="iphx-body"><div class="iphx-ed prose" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true"></div><div class="iphx-src"></div></div>
      <div class="iphx-pops"></div>
      <div class="iphx-foot"><span class="st" role="status"></span><span class="cnt"></span><span class="keys"><kbd>Ctrl</kbd>+<kbd>Enter</kbd> to post</span></div>`;
    ta.before(box);
    const ed = box.querySelector('.iphx-ed'), src = box.querySelector('.iphx-src'), st = box.querySelector('.st'), cnt = box.querySelector('.cnt');
    const linkRow = box.querySelector('.iphx-link'), linkIn = linkRow.querySelector('input'), pops = box.querySelector('.iphx-pops');
    src.append(ta);
    if (hint) { src.append(hint); hint.style.padding = '0 12px 8px'; }
    ed.setAttribute('aria-label', label);
    ed.dataset.placeholder = ta.placeholder || '';
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (_) {}

    let mode = 'write', syncing = false, saveT = 0, submittedAt = 0;
    const key = opts.draftKey ? opts.draftKey(ta) : draftKey(ta);
    const max = ta.maxLength > 0 ? ta.maxLength : 0, min = ta.minLength > 0 ? ta.minLength : 0;

    const isEmpty = () => !clean(ed.textContent).trim() && !ed.querySelector('li,pre,blockquote,code,.formula');
    const counter = len => {
      if (!max || len < max * 0.85) { cnt.textContent = ''; cnt.classList.remove('over'); return; }
      cnt.textContent = len.toLocaleString() + ' / ' + max.toLocaleString(); cnt.classList.toggle('over', len > max);
    };
    const status = (text, err) => { st.textContent = text || ''; st.classList.toggle('err', !!err); };
    function render(v) {
      ed.innerHTML = fromMd(v) || '<p><br></p>';
      ed.classList.toggle('is-empty', isEmpty());
      counter(String(v || '').length);
    }
    function sync() {
      const v = toMd(ed);
      syncing = true; rawSet(ta, v); syncing = false;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ed.classList.toggle('is-empty', isEmpty());
      counter(v.length);
      if (st.classList.contains('err')) status('');
      draft(v);
    }
    function draft(v) {
      clearTimeout(saveT);
      if (!drafting || submittedAt) return;
      saveT = setTimeout(() => {
        if (v.trim()) { store.set(key, v); status('Draft saved'); } else { store.del(key); status(''); }
      }, 600);
    }

    // Code that sets the text box (Quote, Reply, a form reset) updates the editor; focus and scrolling go to the editor.
    Object.defineProperty(ta, 'value', {
      configurable: true,
      get() { return rawGet(ta); },
      set(v) { rawSet(ta, v); if (!syncing && mode === 'write') render(v); },
    });
    const nativeFocus = HTMLElement.prototype.focus, nativeScroll = Element.prototype.scrollIntoView;
    ta.focus = function (o) { if (mode === 'write') { focusEnd(); } else nativeFocus.call(ta, o); };
    ta.scrollIntoView = function (o) { nativeScroll.call(box, o); };
    ta.form?.addEventListener('reset', () => setTimeout(() => render(rawGet(ta)), 0));
    function focusEnd() {
      ed.focus({ preventScroll: true });
      // After a quote, list or code block (Quote adds one), the cursor goes to a new line below it.
      const lastEl = ed.lastElementChild;
      if (lastEl && /^(BLOCKQUOTE|PRE|UL|OL)$/.test(lastEl.tagName)) { const p = document.createElement('p'); p.innerHTML = '<br>'; ed.append(p); }
      const r = document.createRange(); r.selectNodeContents(ed.lastElementChild || ed); r.collapse(false);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }

    // First content: the box's own text (an edit, which keeps no draft), else a saved draft.
    let first = rawGet(ta);
    const drafting = !first.trim() && !!key;
    if (drafting) { const d = store.get(key); if (d && d.trim()) { first = d; rawSet(ta, d); setTimeout(() => status('Draft restored'), 0); } }
    render(first);

    // ---------------- selection helpers
    const sel = () => getSelection();
    const inEd = n => n && (n === ed || ed.contains(n));
    let saved = null;
    const keep = () => { const s = sel(); if (s.rangeCount && inEd(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
    const restore = () => { ed.focus({ preventScroll: true }); if (saved) { const s = sel(); s.removeAllRanges(); s.addRange(saved); } };
    const closestIn = (n, selector) => { const el = n && (n.nodeType === 1 ? n : n.parentElement); const hit = el && el.closest(selector); return hit && inEd(hit) && hit !== ed ? hit : null; };
    const blockOf = n => { let el = n && (n.nodeType === 1 ? n : n.parentElement); while (el && el.parentElement !== ed && el !== ed) el = el.parentElement; return el === ed ? null : el; };
    const exec = (c, v) => { ed.focus({ preventScroll: true }); try { document.execCommand(c, false, v); } catch (_) {} };

    // Lists, quotes and code blocks are built here rather than with the browser's own commands, which nest lists
    // inside paragraphs. Loose text directly in the editor is first put in a paragraph.
    const INLINE_ONLY = n => n.nodeType === 3 || (n.nodeType === 1 && !BLOCK.test(n.tagName));
    function normalize() {
      let p = null;
      for (const n of [...ed.childNodes]) {
        if (INLINE_ONLY(n)) { if (n.nodeType === 3 && !n.data && !p) { n.remove(); continue; } if (!p) { p = document.createElement('p'); n.before(p); } p.append(n); }
        else p = null;
      }
      if (!ed.firstChild) ed.innerHTML = '<p><br></p>';
    }
    const caretIn = (el, atEnd) => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(!atEnd); const s = sel(); s.removeAllRanges(); s.addRange(r); };
    function selectedBlocks() {
      normalize();
      const s = sel(); if (!s.rangeCount || !inEd(s.anchorNode)) return [];
      const r = s.getRangeAt(0); let a = blockOf(r.startContainer) || ed.firstChild, b = blockOf(r.endContainer) || a;
      const out = []; for (let n = a; n; n = n.nextSibling) { if (n.nodeType === 1) out.push(n); if (n === b) break; }
      return out;
    }
    // The lines of a block, each as a fragment of inline content.
    function linesOf(block) {
      const t = block.tagName;
      if (t === 'UL' || t === 'OL') return [...block.children].map(li => { const f = document.createDocumentFragment(); [...li.childNodes].forEach(c => { if (!/^(UL|OL)$/.test(c.nodeName)) f.append(c); }); return f; });
      if (t === 'BLOCKQUOTE') { normalizeIn(block); return [...block.children].flatMap(linesOf); }
      if (t === 'PRE') return preText(block).split('\n').map(l => { const f = document.createDocumentFragment(); if (l) f.append(l); return f; });
      const f = document.createDocumentFragment(), parts = [f]; let cur = f;
      [...block.childNodes].forEach(c => { if (c.nodeName === 'BR') { cur = document.createDocumentFragment(); parts.push(cur); } else cur.append(c); });
      return parts.filter((x, i) => x.childNodes.length || i === 0);
    }
    function normalizeIn(el) { let p = null; for (const n of [...el.childNodes]) { if (INLINE_ONLY(n)) { if (!p) { p = document.createElement('p'); n.before(p); } p.append(n); } else p = null; } }
    const fill = (el, frag) => { el.append(frag); if (!clean(el.textContent) && !el.querySelector('br,code,.formula')) el.innerHTML = '<br>'; return el; };
    function setBlock(kind) {
      const blocks = selectedBlocks(); if (!blocks.length) return;
      const tag = { ul: 'UL', ol: 'OL', quote: 'BLOCKQUOTE', pre: 'PRE' }[kind];
      const off = blocks.every(b => b.tagName === tag);
      let made = [];
      if (kind === 'pre' && !off) {
        // Code keeps the plain text of the lines.
        const pre = document.createElement('pre');
        pre.textContent = blocks.map(b => b.tagName === 'PRE' ? preText(b) : linesOfText(b)).join('\n');
        if (!pre.textContent) pre.innerHTML = '<br>';
        made = [pre];
      } else {
        const lines = blocks.flatMap(linesOf);
        if (off) made = lines.map(l => fill(document.createElement('p'), l));
        else if (kind === 'ul' || kind === 'ol') { const list = document.createElement(tag); lines.forEach(l => list.append(fill(document.createElement('li'), l))); made = [list]; }
        else { const q = document.createElement('blockquote'); lines.forEach(l => q.append(fill(document.createElement('p'), l))); made = [q]; }
      }
      blocks[0].before(...made); blocks.forEach(b => b.remove());
      const last = made[made.length - 1];
      caretIn(last.lastElementChild && /^(LI|P)$/.test(last.lastElementChild.tagName) ? last.lastElementChild : last, true);
      sync(); state();
    }
    const linesOfText = b => b.tagName === 'UL' || b.tagName === 'OL' ? [...b.children].map(li => clean(li.textContent)).join('\n') : inl(b).replace(/\n+$/, '');

    // Wrap the selection (or a placeholder word) in an inline element, or take the element away again.
    function inlineWrap(tag, cls, word) {
      restore();
      const s = sel(); if (!s.rangeCount) return;
      const r = s.getRangeAt(0);
      const hit = closestIn(r.commonAncestorContainer, cls ? '.' + cls : tag);
      if (hit) { const t = document.createTextNode(hit.textContent); hit.replaceWith(t); const nr = document.createRange(); nr.selectNodeContents(t); s.removeAllRanges(); s.addRange(nr); sync(); return; }
      const text = clean(r.toString()).replace(/\n/g, ' ') || word;
      const el = document.createElement(tag); if (cls) el.className = cls; el.textContent = text;
      r.deleteContents(); r.insertNode(el);
      const after = document.createTextNode(ZW); el.after(after);
      const nr = document.createRange();
      if (r.toString() === '' && text === word) nr.selectNodeContents(el); else { nr.setStart(after, 1); nr.collapse(true); }
      s.removeAllRanges(); s.addRange(nr);
      sync();
    }
    function openLink() {
      keep();
      const a = saved && closestIn(saved.commonAncestorContainer, 'a');
      linkIn.value = a ? a.getAttribute('href') : '';
      linkRow.hidden = false; linkIn.focus(); linkIn.select();
    }
    function addLink() {
      let url = linkIn.value.trim();
      linkRow.hidden = true;
      if (!url) { restore(); return; }
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
      if (!/^https?:\/\/[^\s)]+$/.test(url)) { restore(); status('That link address is not valid.', true); return; }
      restore();
      const s = sel(); const r = s.rangeCount ? s.getRangeAt(0) : null;
      const a = r && closestIn(r.commonAncestorContainer, 'a');
      if (a) a.setAttribute('href', url);
      else if (r && !r.collapsed) exec('createLink', url);
      else exec('insertHTML', `<a href="${esc(url)}">${esc(url.replace(/^https?:\/\//, ''))}</a>&#8203;`);
      sync();
    }
    linkRow.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } else if (e.key === 'Escape') { e.preventDefault(); linkRow.hidden = true; restore(); } });
    press(linkRow.querySelector('[data-link="ok"]'), addLink);
    press(linkRow.querySelector('[data-link="cancel"]'), () => { linkRow.hidden = true; restore(); });

    // ---------------- emoji
    let epop = null;
    function emoji() {
      const E = window.IPH_EMOJI, btn = box.querySelector('[data-cmd="emoji"]');
      if (!E || !E.groups) return;
      if (!epop) {
        E.style && E.style();
        epop = document.createElement('div'); epop.className = 'iphe-pop iphx-epop'; epop.hidden = true; epop.setAttribute('role', 'group'); epop.setAttribute('aria-label', 'Emoji');
        epop.innerHTML = E.groups.map(([g, list]) => `<p>${esc(g)}</p><div class="iphe-grid">${list.split(' ').map(x => `<span class="iphe-cell" role="button" tabindex="0" aria-label="${esc(x)}" data-e="${esc(x)}">${esc(x)}</span>`).join('')}</div>`).join('');
        epop.addEventListener('mousedown', e => e.preventDefault());
        press(epop, e => { const c = e.target.closest('[data-e]'); if (!c) return; e.preventDefault(); restore(); exec('insertText', c.dataset.e); keep(); sync(); });
        epop.addEventListener('keydown', e => { if (e.key === 'Escape') { epop.hidden = true; btn.setAttribute('aria-expanded', 'false'); restore(); } });
        pops.append(epop);
      }
      epop.hidden = !epop.hidden; btn.setAttribute('aria-expanded', String(!epop.hidden));
    }

    // ---------------- toolbar
    const tools = box.querySelector('.iphx-tools');
    tools.addEventListener('mousedown', e => { if (e.target.closest('.iphx-tool')) { e.preventDefault(); keep(); } });
    tools.addEventListener('focusin', keep);
    press(tools, e => {
      const t = e.target.closest('[data-cmd]'); if (!t) return;
      e.preventDefault();
      const c = t.dataset.cmd;
      if (c === 'bold') { restore(); exec('bold'); sync(); }
      else if (c === 'code') inlineWrap('code', '', 'code');
      else if (c === 'formula') inlineWrap('span', 'formula', 'V = I × R');
      else if (c === 'link') openLink();
      else if (c === 'ul' || c === 'ol' || c === 'quote' || c === 'pre') { restore(); setBlock(c); }
      else if (c === 'emoji') { emoji(); return; }
      state();
    });
    function state() {
      const s = sel(); if (!s.rangeCount || !inEd(s.anchorNode)) return;
      const n = s.anchorNode; let bold = false;
      try { bold = document.queryCommandState('bold'); } catch (_) {}
      const on = { bold, code: !!closestIn(n, 'code'), formula: !!closestIn(n, '.formula'), link: !!closestIn(n, 'a'), ul: !!closestIn(n, 'ul'), ol: !!closestIn(n, 'ol'), quote: !!closestIn(n, 'blockquote'), pre: !!closestIn(n, 'pre') };
      tools.querySelectorAll('[data-cmd]').forEach(b => { if (b.dataset.cmd in on) b.setAttribute('aria-pressed', String(on[b.dataset.cmd])); });
    }
    document.addEventListener('selectionchange', () => { if (box.isConnected && document.activeElement === ed) { keep(); state(); } });

    // ---------------- tabs
    function setMode(m) {
      if (m === mode) return;
      if (m === 'markdown') {
        mode = 'markdown';
        if (window.IPH_EMOJI && !ta.dataset.iphEmoji) IPH_EMOJI.attach(ta);
        if (window.IPH_MENTION && !ta.dataset.iphMention) IPH_MENTION.attach(ta);
        box.dataset.mode = m; linkRow.hidden = true; if (epop) epop.hidden = true;
        nativeFocus.call(ta);
      } else {
        mode = 'write'; box.dataset.mode = m;
        render(rawGet(ta)); focusEnd();
      }
      box.querySelectorAll('.iphx-tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.mode === m)));
    }
    press(box.querySelector('.iphx-tabs'), e => { const t = e.target.closest('[data-mode]'); if (t) setMode(t.dataset.mode); });
    ta.addEventListener('input', () => { if (mode === 'markdown' && !syncing) { counter(rawGet(ta).length); draft(rawGet(ta)); } });

    // ---------------- typing
    ed.addEventListener('input', e => { shortcuts(e); sync(); mentionCheck(); });
    ed.addEventListener('keyup', e => { if (/^Arrow|Home|End/.test(e.key)) mentionCheck(); });
    ed.addEventListener('click', () => { mentionCheck(); state(); });
    ed.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ed) mclose(); }, 150));
    ed.addEventListener('keydown', e => {
      if (mKeys(e)) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === 'enter') { e.preventDefault(); sync(); ta.form && ta.form.requestSubmit(); return; }
      if (mod && k === 'k') { e.preventDefault(); openLink(); return; }
      if (mod && k === 'e') { e.preventDefault(); keep(); inlineWrap('code', '', 'code'); return; }
      if (mod && k === 'i') { e.preventDefault(); return; }   // the Forum has no italics
      if (mod && k === 'u') { e.preventDefault(); return; }
      if (e.key === 'Enter' && !e.shiftKey && !mod) enterKey(e);
      else if (e.key === 'Enter' && e.shiftKey && closestIn(sel().anchorNode, 'pre')) { e.preventDefault(); exec('insertLineBreak'); }
    });
    function atEndOf(el) {
      const s = sel(); if (!s.rangeCount) return false;
      const r = s.getRangeAt(0).cloneRange(); r.setEnd(el, el.childNodes.length);
      return !clean(r.toString()) && !r.cloneContents().querySelector('br + br, br:not(:last-child)');
    }
    function enterKey(e) {
      const s = sel(); if (!s.rangeCount) return;
      const pre = closestIn(s.anchorNode, 'pre');
      if (pre) {
        e.preventDefault();
        // Enter on an empty last line leaves the code block.
        const text = preText(pre);
        if (atEndOf(pre) && /\n$/.test(text)) {
          const last = [...pre.childNodes].reverse().find(n => n.nodeName === 'BR' || (n.nodeType === 3 && n.data));
          if (last && last.nodeName === 'BR') last.remove(); else if (last) last.data = last.data.replace(/\n$/, '');
          const p = document.createElement('p'); p.innerHTML = '<br>'; pre.after(p);
          const r = document.createRange(); r.setStart(p, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r);
          sync(); return;
        }
        exec('insertLineBreak'); if (atEndOf(pre) && !/\n$/.test(preText(pre))) exec('insertLineBreak');
        sync(); return;
      }
      const q = closestIn(s.anchorNode, 'blockquote');
      if (q) {
        // Enter on an empty line in a quote leaves the quote.
        const b = closestIn(s.anchorNode, 'p,div') || q;
        if (b !== q && !clean(b.textContent).trim()) {
          e.preventDefault(); b.remove(); const p = document.createElement('p'); p.innerHTML = '<br>'; q.after(p);
          if (!clean(q.textContent).trim()) q.remove();
          const r = document.createRange(); r.setStart(p, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r); sync();
        }
      }
      // After an inline code or formula, start the new line as plain text.
      setTimeout(() => {
        const n = sel().anchorNode, hit = closestIn(n, 'code,.formula,strong,b');
        if (hit && !clean(hit.textContent)) { const p = hit.parentNode; hit.remove(); if (p && !p.firstChild) p.innerHTML = '<br>'; }
      }, 0);
    }
    // Markdown typed in the editor turns into formatting.
    function shortcuts(e) {
      if (e.inputType !== 'insertText' || !e.data) return;
      const s = sel(); if (!s.rangeCount || !s.isCollapsed) return;
      const node = s.anchorNode, off = s.anchorOffset;
      if (!node || node.nodeType !== 3 || closestIn(node, 'pre,code,.formula')) return;
      const before = node.data.slice(0, off);
      const block = blockOf(node);
      if (e.data === ' ' && (!block || /^(P|DIV)$/.test(block.tagName)) && !closestIn(node, 'li,blockquote')) {
        const t = clean(before);
        const kind = /^[-*] $/.test(t) ? 'ul' : /^1[.)] $/.test(t) ? 'ol' : /^> $/.test(t) ? 'quote' : '';
        if (kind && (!block || block.firstChild === node || clean(block.textContent.slice(0, block.textContent.indexOf(node.data))) === '')) {
          node.data = node.data.slice(off);
          const r = document.createRange(); r.setStart(node, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r);
          setBlock(kind); return;
        }
      }
      if (e.data === '`' && (!block || /^(P|DIV)$/.test(block.tagName)) && /^```$/.test(clean((block || node).textContent))) {
        node.data = ''; const r = document.createRange(); r.setStart(node, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r);
        setBlock('pre'); const pre = closestIn(sel().anchorNode, 'pre'); if (pre) { pre.innerHTML = '<br>'; caretIn(pre, false); } sync(); return;
      }
      let m = null, tag = '', cls = '';
      if (e.data === '`' && (m = before.match(/`([^`\n]+)`$/))) tag = 'code';
      else if (e.data === '$' && (m = before.match(/\$([^$\n]+)\$$/))) { tag = 'span'; cls = 'formula'; }
      else if (e.data === '*' && (m = before.match(/\*\*([^*\n]+)\*\*$/))) tag = 'strong';
      if (!m || !clean(m[1]).trim()) return;
      const start = off - m[0].length;
      const el = document.createElement(tag); if (cls) el.className = cls; el.textContent = clean(m[1]);
      const rest = node.splitText(off); node.data = node.data.slice(0, start);
      rest.before(el); const z = document.createTextNode(ZW); el.after(z);
      const r = document.createRange(); r.setStart(z, 1); r.collapse(true); s.removeAllRanges(); s.addRange(r);
    }

    // ---------------- paste and drop: kept to what the Forum shows
    function insertMd(md, range) {
      const s = sel();
      if (range) { s.removeAllRanges(); s.addRange(range); }
      if (!/\n/.test(md) && !/[`$*\[]/.test(md)) { exec('insertText', md); return; }
      const html = fromMd(md); if (!html) return;
      const tmp = document.createElement('div'); tmp.innerHTML = html;
      if (tmp.childNodes.length === 1 && tmp.firstChild.tagName === 'P') exec('insertHTML', tmp.firstChild.innerHTML);
      else exec('insertHTML', html);
    }
    function mdFrom(dt) {
      const html = dt.getData('text/html'), text = dt.getData('text/plain');
      if (html && !/^\s*$/.test(html)) {
        const body = new DOMParser().parseFromString(html, 'text/html').body;
        const m = toMd(body); if (m.trim()) return m;
      }
      return text.replace(/\r\n?/g, '\n');
    }
    ed.addEventListener('paste', e => {
      const dt = e.clipboardData; if (!dt) return;
      e.preventDefault();
      if ([...dt.files || []].length && !dt.getData('text/plain')) { status('Pictures and files cannot be pasted into the Forum editor. Add attachments to your topic instead.', true); return; }
      insertMd(mdFrom(dt)); sync();
    });
    ed.addEventListener('drop', e => {
      const dt = e.dataTransfer; if (!dt) return;
      e.preventDefault();
      if ([...dt.files || []].length) { status('Pictures and files cannot be dropped into the Forum editor. Add attachments to your topic instead.', true); return; }
      const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
      insertMd(mdFrom(dt), r); sync();
    });

    // ---------------- @mentions
    const M = () => window.IPH_MENTION;
    let mpop = null, mitems = [], msel = 0, mq = null, mnode = null, mstart = 0, mseq = 0, mtimer = 0;
    const mclose = () => { if (mpop) mpop.hidden = true; mq = null; mitems = []; };
    function mshow() {
      const P = M(); if (!P) return;
      if (!mpop) { mpop = document.createElement('div'); mpop.className = 'iphm-pop iphx-mpop'; mpop.setAttribute('role', 'listbox'); mpop.setAttribute('aria-label', 'Mention a member');
        mpop.addEventListener('mousedown', e => e.preventDefault());
        mpop.addEventListener('click', e => { const o = e.target.closest('[data-i]'); if (o) mpick(+o.dataset.i); });
        (ed.closest('dialog[open]') || document.body).append(mpop); }
      if (!mitems.length) {
        if (mq && mq.includes(' ')) { mclose(); return; }
        mpop.innerHTML = `<div class="iphm-note">${mq ? 'No members match “' + esc(mq) + '”' : 'Type a name to mention someone'}</div>`;
      } else {
        msel = Math.min(msel, mitems.length - 1);
        mpop.innerHTML = mitems.map((p, i) => `<span class="iphm-opt" role="option" data-i="${i}" aria-selected="${i === msel}">${P.face ? P.face(p) : ''}<span class="iphm-main"><b>${esc(p.name)}</b><small>${esc([p.connected ? 'Connection' : '', p.discipline].filter(Boolean).join(' · ') || '@' + p.username)}</small></span></span>`).join('');
      }
      mpop.hidden = false;
      const r = document.createRange(); r.setStart(mnode, Math.min(mstart, mnode.length)); r.collapse(true);
      const rc = r.getBoundingClientRect(), base = rc.height ? rc : ed.getBoundingClientRect();
      const h = Math.min(mpop.offsetHeight || 200, 280), below = innerHeight - base.bottom >= h + 8;
      mpop.style.top = (below ? base.bottom + 4 : base.top - h - 4) + 'px';
      mpop.style.left = Math.max(8, Math.min(base.left, innerWidth - mpop.offsetWidth - 8)) + 'px';
    }
    function mentionCheck() {
      const P = M(); if (!P || !P.QUERY || !P.people) return;
      const s = sel(); if (!s.rangeCount || !s.isCollapsed) { mclose(); return; }
      const node = s.anchorNode; if (!node || node.nodeType !== 3 || closestIn(node, 'pre,code,.formula,a')) { mclose(); return; }
      const m = clean(node.data.slice(0, s.anchorOffset)).match(P.QUERY) && node.data.slice(0, s.anchorOffset).match(P.QUERY);
      if (!m) { mclose(); return; }
      mnode = node; mstart = s.anchorOffset - m[1].length - 1;
      if (m[1] === mq) return;
      mq = m[1]; clearTimeout(mtimer);
      mtimer = setTimeout(async () => {
        const mine = ++mseq, q = mq; let list = [];
        try { list = await P.people(q); } catch (_) {}
        if (mine !== mseq || mq === null) return;
        mitems = (list || []).slice(0, 8); msel = 0; mshow();
      }, 150);
    }
    function mpick(i) {
      const p = mitems[i], P = M(); if (!p || !P) return;
      const name = (P.clean ? P.clean(p.name) : p.name) || p.username;
      P.remember && P.remember(name, p.username);
      const s = sel(), end = s.anchorNode === mnode ? s.anchorOffset : mnode.length;
      const r = document.createRange(); r.setStart(mnode, mstart); r.setEnd(mnode, end);
      s.removeAllRanges(); s.addRange(r);
      mclose(); exec('insertText', '@' + name + ' '); sync();
    }
    function mKeys(e) {
      if (!mpop || mpop.hidden || e.isComposing) return false;
      if (e.key === 'Escape') { e.preventDefault(); mclose(); return true; }
      if (!mitems.length) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); msel = (msel + (e.key === 'ArrowDown' ? 1 : mitems.length - 1)) % mitems.length; mshow(); return true; }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); mpick(msel); return true; }
      return false;
    }
    addEventListener('scroll', () => { if (mpop && !mpop.hidden) mshow(); }, true);

    // ---------------- checks before posting (the hidden text box cannot show the browser's own messages)
    ta.addEventListener('invalid', e => { e.preventDefault(); status(min ? `Write at least ${min} characters.` : 'Please write something first.', true); setMode('write'); focusEnd(); });
    ta.form?.addEventListener('submit', e => {
      if (mode === 'write') sync();
      const len = rawGet(ta).trim().length;
      let msg = '';
      if (max && len > max) msg = `Too long: ${len.toLocaleString()} of ${max.toLocaleString()} characters.`;
      else if (min && len < min) msg = `Write at least ${min} characters (${len} so far).`;
      if (msg) { e.preventDefault(); e.stopImmediatePropagation(); status(msg, true); if (mode === 'write') focusEnd(); return; }
      submittedAt = Date.now(); clearTimeout(saveT);
      // A post that fails leaves the box on the page: keep saving drafts again after a moment.
      setTimeout(() => { if (ta.isConnected) submittedAt = 0; }, 20000);
    }, true);

    live.add({ ta, key, posted: () => submittedAt && Date.now() - submittedAt < 20000, dispose() { if (mpop) mpop.remove(); } });
  }

  // A box that leaves the page right after it was posted has done its job: its draft goes.
  function prune() {
    live.forEach(x => { if (!x.ta.isConnected) { if (x.posted()) store.del(x.key); x.dispose(); live.delete(x); } });
  }
  function watch(selector, opts) {
    const run = () => { prune(); document.querySelectorAll(selector).forEach(ta => attach(ta, opts)); };
    run();
    let q = 0;
    new MutationObserver(() => { if (!q) { q = 1; requestAnimationFrame(() => { q = 0; run(); }); } }).observe(document.documentElement, { childList: true, subtree: true });
  }
  window.IPH_EDITOR = { attach, watch, toMd, fromMd };
})();
