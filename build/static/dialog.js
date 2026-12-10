/* InhinyeroPH dialogs: the site's own modal in place of the browser's alert / confirm / prompt boxes.
 * Also emoticon shortcuts (:) becomes 🙂) in every text box; see the end of this file.
 *
 * window.IPH_DIALOG.alert(message, opts)    -> Promise<void>
 * window.IPH_DIALOG.confirm(message, opts)  -> Promise<boolean>
 * window.IPH_DIALOG.prompt(message, value)  -> Promise<string|null>
 * window.IPH_DIALOG.choose({title, message, choices:[{value,label,danger}]}) -> Promise<value|null>
 *
 * The site's older code (and every page in a frame) calls the browser's alert/confirm/prompt directly, and
 * expects an answer at once. Those calls are replaced here in this window and in every same-origin frame:
 * - alert shows the modal and lets the code carry on (it never used the answer).
 * - confirm / prompt called from a click, submit or Enter key: the modal opens and the call answers "cancel";
 *   choosing OK replays that same click / submit / key, and this time the call answers OK (or the typed text).
 * - called any other way (after a timer or a download): the browser's own box, so nothing is lost.
 */
(function () {
  'use strict';
  if (window.IPH_DIALOG) return;
  const NATIVE = { alert: window.alert, confirm: window.confirm, prompt: window.prompt };

  const CSS = `
.iph-dlg-back{position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(15,23,42,.42);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);opacity:0;transition:opacity .16s ease}
.iph-dlg-back.on{opacity:1}
.iph-dlg{width:min(420px,100%);background:#fff;color:#0f172a;border-radius:16px;box-shadow:0 24px 60px rgba(15,23,42,.28),0 2px 8px rgba(15,23,42,.08);padding:22px 22px 18px;font:15px/1.5 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;transform:translateY(8px) scale(.98);transition:transform .16s ease}
.iph-dlg-back.on .iph-dlg{transform:none}
.iph-dlg-head{display:flex;gap:12px;align-items:flex-start}
.iph-dlg-ico{flex:0 0 40px;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:#eef0fb;color:#4f46e5}
.iph-dlg-ico.danger{background:#fdecec;color:#dc2626}
.iph-dlg-ico svg{width:20px;height:20px}
.iph-dlg-title{margin:0 0 4px;font-size:17px;font-weight:700;letter-spacing:-.01em}
.iph-dlg-msg{margin:0;color:#475569;white-space:pre-line;word-break:break-word}
.iph-dlg-input{display:block;width:100%;box-sizing:border-box;margin:14px 0 0;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;color:inherit;background:#fff}
.iph-dlg-input:focus{outline:2px solid #6366f1;outline-offset:1px;border-color:#6366f1}
.iph-dlg-acts{display:flex;justify-content:flex-end;gap:10px;margin-top:20px;flex-wrap:wrap}
.iph-dlg-acts.stack{flex-direction:column-reverse;align-items:stretch}
.iph-dlg-btn{min-height:40px;padding:0 18px;border-radius:999px;border:1px solid #cbd5e1;background:#fff;color:#1e293b;font:600 14px/1 inherit;font-family:inherit;cursor:pointer}
.iph-dlg-btn:hover{background:#f8fafc}
.iph-dlg-btn.primary{background:#4f46e5;border-color:#4f46e5;color:#fff}
.iph-dlg-btn.primary:hover{background:#4338ca}
.iph-dlg-btn.danger{background:#dc2626;border-color:#dc2626;color:#fff}
.iph-dlg-btn.danger:hover{background:#b91c1c}
.iph-dlg-btn.danger-soft{color:#dc2626;border-color:#fecaca}
.iph-dlg-btn.danger-soft:hover{background:#fef2f2}
.iph-dlg-btn:focus-visible{outline:2px solid #6366f1;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.iph-dlg-back,.iph-dlg{transition:none}}`;

  const ICONS = {
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
    ask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.3M12 17h.01"/></svg>',
    danger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>',
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Words in the question decide the look: "Delete…" gets a red Delete button, "Reset…" a Reset button.
  function guess(message) {
    const m = String(message || '');
    const verb = (m.match(/^\s*(delete|remove|discard|clear|reset|replace|leave|sign out|log out|start a new|overwrite|unsend|withdraw|cancel)\b/i) || [])[1];
    if (!verb) return { tone: 'ask', ok: 'OK', title: 'Please confirm' };
    const v = verb.toLowerCase();
    const danger = /delete|remove|discard|clear|leave|overwrite|unsend|withdraw/.test(v);
    const label = v === 'start a new' ? 'Start new' : v.replace(/\b\w/g, c => c.toUpperCase());
    return { tone: danger ? 'danger' : 'ask', ok: label, title: danger ? label + '?' : 'Please confirm' };
  }

  let styled = false, queue = Promise.resolve();
  function style() {
    if (styled) return;
    styled = true;
    const s = document.createElement('style');
    s.id = 'iph-dialog-css';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  // One dialog at a time: later ones wait their turn.
  function open(spec) {
    const run = () => new Promise(resolve => show(spec, resolve));
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  }

  function show(spec, resolve) {
    if (!document.body) { document.addEventListener('DOMContentLoaded', () => show(spec, resolve), { once: true }); return; }
    style();
    const before = document.activeElement;
    const back = document.createElement('div');
    back.className = 'iph-dlg-back';
    const id = 'iph-dlg-' + Math.random().toString(36).slice(2, 8);
    const choices = spec.choices;
    back.innerHTML = `<div class="iph-dlg" role="${spec.kind === 'alert' ? 'alertdialog' : 'dialog'}" aria-modal="true" aria-labelledby="${id}-t" aria-describedby="${id}-m">
      <div class="iph-dlg-head"><span class="iph-dlg-ico ${spec.tone === 'danger' ? 'danger' : ''}">${ICONS[spec.tone] || ICONS.info}</span>
      <div style="flex:1;min-width:0"><h2 class="iph-dlg-title" id="${id}-t">${esc(spec.title)}</h2>${spec.message ? `<p class="iph-dlg-msg" id="${id}-m">${esc(spec.message)}</p>` : ''}</div></div>
      ${spec.kind === 'prompt' ? `<input class="iph-dlg-input" type="text" value="${esc(spec.value || '')}" aria-labelledby="${id}-t">` : ''}
      <div class="iph-dlg-acts${choices && choices.length > 2 ? ' stack' : ''}">${choices.map((c, i) => `<button type="button" class="iph-dlg-btn ${c.cls || ''}" data-i="${i}">${esc(c.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(back);
    requestAnimationFrame(() => back.classList.add('on'));
    const input = back.querySelector('input');
    const buttons = [...back.querySelectorAll('button')];
    let done = false;
    function finish(value) {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', key, true);
      back.classList.remove('on');
      setTimeout(() => back.remove(), 170);
      try { before && before.focus && before.focus({ preventScroll: true }); } catch (_) {}
      resolve(value);
    }
    const cancel = () => finish(spec.cancelValue);
    function key(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
      else if (e.key === 'Enter' && input && document.activeElement === input) { e.preventDefault(); finish(input.value); }
      else if (e.key === 'Tab') { // keep focus inside the dialog
        const f = [input, ...buttons].filter(Boolean), i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
      e.stopPropagation();
    }
    document.addEventListener('keydown', key, true);
    back.addEventListener('mousedown', e => { if (e.target === back && spec.kind !== 'alert') cancel(); });
    buttons.forEach(b => b.addEventListener('click', () => {
      const c = choices[+b.dataset.i];
      finish(c.value === '__input__' ? (input ? input.value : '') : c.value);
    }));
    setTimeout(() => { if (input) { input.focus(); input.select(); } else (buttons.find(b => /primary|danger(?!-)/.test(b.className)) || buttons[buttons.length - 1]).focus(); }, 20);
  }

  const API = {
    alert(message, opts = {}) {
      return open({ kind: 'alert', tone: opts.tone || 'info', title: opts.title || 'InhinyeroPH', message: String(message == null ? '' : message),
        choices: [{ value: undefined, label: opts.ok || 'OK', cls: 'primary' }], cancelValue: undefined });
    },
    confirm(message, opts = {}) {
      const g = guess(message);
      const tone = opts.tone || g.tone;
      return open({ kind: 'confirm', tone, title: opts.title || g.title, message: String(message == null ? '' : message),
        choices: [{ value: false, label: opts.cancel || 'Cancel' }, { value: true, label: opts.ok || g.ok, cls: tone === 'danger' ? 'danger' : 'primary' }], cancelValue: false });
    },
    prompt(message, value, opts = {}) {
      return open({ kind: 'prompt', tone: 'edit', title: opts.title || String(message || 'Enter a value').replace(/:\s*$/, ''), message: opts.title ? message : '',
        value: value == null ? '' : String(value), choices: [{ value: null, label: 'Cancel' }, { value: '__input__', label: opts.ok || 'OK', cls: 'primary' }], cancelValue: null });
    },
    // Several answers, e.g. Delete for everyone / Delete for you / Cancel. Resolves with the chosen value, or null.
    choose(spec) {
      const list = spec.choices.map(c => ({ value: c.value, label: c.label, cls: c.danger ? 'danger' : c.soft ? 'danger-soft' : c.primary ? 'primary' : '' }));
      list.push({ value: null, label: spec.cancel || 'Cancel' });
      return open({ kind: 'choose', tone: spec.tone || 'ask', title: spec.title, message: spec.message || '', choices: list.reverse(), cancelValue: null });
    },
  };
  window.IPH_DIALOG = API;

  // ---------------------------------------------------------------- replacing the browser's boxes
  // Replay the click / submit / Enter that asked, now that the person said OK.
  function replay(w, e) {
    const t = e.target;
    if (!t || !t.isConnected) return false;
    if (e.type === 'click') {
      t.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, view: w, detail: 1, clientX: e.clientX, clientY: e.clientY }));
      return true;
    }
    if (e.type === 'submit' && t.requestSubmit) {
      const by = e.submitter && e.submitter.form === t ? e.submitter : undefined;
      by ? t.requestSubmit(by) : t.requestSubmit();
      return true;
    }
    if (e.type === 'keydown' && e.key === 'Enter') {
      t.dispatchEvent(new w.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', code: e.code, keyCode: 13, which: 13, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey }));
      return true;
    }
    return false;
  }
  const REPLAYABLE = e => e && ((e.type === 'click') || (e.type === 'submit') || (e.type === 'keydown' && e.key === 'Enter'));

  // The Messages button sits in the bottom-right corner of every page: short "saved" messages (toasts) at the
  // bottom of a page or a framed page are lifted above it. Every fixed toast on the site is bottom-anchored.
  const TOAST_CSS = 'html body :is(.toast,#toast,.iphf-toast){bottom:calc(84px + env(safe-area-inset-bottom,0px))!important}';
  function liftToasts(d) {
    try {
      if (!d || d.getElementById('iph-toast-lift')) return;
      const s = d.createElement('style');
      s.id = 'iph-toast-lift'; s.textContent = TOAST_CSS;
      (d.head || d.documentElement).appendChild(s);
    } catch (_) {}
  }
  function install(w) {
    let d;
    try { d = w.document; if (w.__iphDialogs === API) return; } catch (_) { return; } // another origin: leave it
    const native = { alert: w.alert, confirm: w.confirm, prompt: w.prompt };
    let approved = null; // { kind, message, value } while the OK'd action replays
    function ask(kind, message, value) {
      const msg = String(message == null ? '' : message);
      if (approved && approved.kind === kind && approved.message === msg) {
        const a = approved; approved = null;
        return kind === 'confirm' ? true : a.value;
      }
      const e = w.event;
      if (!REPLAYABLE(e)) return native[kind].call(w, message, value);
      const pending = kind === 'confirm' ? API.confirm(msg) : API.prompt(msg, value);
      pending.then(answer => {
        if (answer === false || answer === null) return;
        approved = { kind, message: msg, value: answer };
        try { if (!replay(w, e)) native[kind].call(w, message, value); } finally { approved = null; }
      });
      return kind === 'confirm' ? false : null;
    }
    try {
      w.alert = function (message) { API.alert(message); };
      w.confirm = function (message) { return ask('confirm', message); };
      w.prompt = function (message, value) { return ask('prompt', message, value); };
      w.IPH_DIALOG = API;
      w.__iphDialogs = API;
      watch(d);
      emoticons(d);
      if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', () => liftToasts(d), { once: true }); else liftToasts(d);
    } catch (_) {}
  }

  // Frames: put the replacements into each same-origin frame as it loads (and its own frames in turn).
  function frameLoaded(e) {
    const f = e.target;
    if (f && (f.tagName === 'IFRAME' || f.tagName === 'FRAME')) { try { install(f.contentWindow); } catch (_) {} }
  }
  function watch(d) {
    if (!d || d.__iphDialogWatch) return;
    d.__iphDialogWatch = true;
    d.addEventListener('load', frameLoaded, true);
    const scan = () => d.querySelectorAll('iframe,frame').forEach(f => { try { if (f.contentDocument && f.contentDocument.readyState !== 'loading') install(f.contentWindow); } catch (_) {} });
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', scan, { once: true }); else scan();
  }

  // ---------------------------------------------------------------- emoticon shortcuts
  // Typing :) then a space (or Enter, or leaving the box) turns it into 🙂, in every text box and message field.
  // Only a shortcut standing on its own: "a:)" or a link such as http:// is left as typed. Passwords, e-mail,
  // numbers and links are never touched. Left out on purpose: B) (lists like "A) … B) …") and (y), (n) (math). Backspace right after a change puts the typed text back.
  const EMOTICONS = [
    [":'-(", '😢'], [":'(", '😢'], [':-)', '🙂'], [':)', '🙂'], [':-(', '🙁'], [':(', '🙁'], [':-D', '😃'], [':D', '😃'],
    [';-)', '😉'], [';)', '😉'], [':-P', '😛'], [':P', '😛'], [':p', '😛'], [':-O', '😮'], [':O', '😮'], [':o', '😮'],
    [':-*', '😘'], [':*', '😘'], [':-|', '😐'], [':|', '😐'], ['XD', '😆'], ['xD', '😆'],
    ['^_^', '😊'], ['<3', '❤️'], ['</3', '💔'], [':+1:', '👍'], ['8-)', '😎'], [':thumbsup:', '👍'],
    ['>:(', '😠'], ['o:)', '😇'], ['O:)', '😇'], ['-_-', '😑'], ['T_T', '😭'],
  ].sort((a, b) => b[0].length - a[0].length);
  const TEXT_TYPES = /^(text|search|)$/;
  function emoField(el) {
    if (!el || el.readOnly || el.disabled) return false;
    if (el.tagName === 'TEXTAREA') return true;
    return el.tagName === 'INPUT' && TEXT_TYPES.test((el.getAttribute('type') || '').toLowerCase()) && !/user|mail|url|code|phone|tel|zip|password/i.test((el.name || '') + ' ' + (el.id || '') + ' ' + (el.autocomplete || ''));
  }
  let lastSwap = null; // { el, at, typed, emoji } for Backspace to undo
  // Replace a shortcut that ends at position `end` of the box's text. Returns true if it changed something.
  function swap(el, end) {
    const v = el.value;
    for (const [code, emoji] of EMOTICONS) {
      const start = end - code.length;
      if (start < 0 || v.slice(start, end) !== code) continue;
      if (start > 0 && !/\s/.test(v[start - 1])) continue;
      const caret = el.selectionStart, shift = emoji.length - code.length;
      el.value = v.slice(0, start) + emoji + v.slice(end);
      const pos = caret >= end ? caret + shift : start + emoji.length;
      try { el.setSelectionRange(pos, pos); } catch (_) {}
      lastSwap = { el, at: start, typed: code, emoji };
      el.dispatchEvent(new el.ownerDocument.defaultView.Event('input', { bubbles: true }));
      return true;
    }
    return false;
  }
  // Every shortcut in the box that stands alone (space or start before it, space or end after it): for pasted text,
  // and when a message is sent or the box is left.
  const EMO_MAP = new Map(EMOTICONS);
  const EMO_RE = new RegExp('(^|\\s)(' + EMOTICONS.map(([c]) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?=\\s|$)', 'g');
  function swapAll(el) {
    const v = el.value;
    if (!v) return false;
    const out = v.replace(EMO_RE, (m, pre, code) => pre + EMO_MAP.get(code));
    if (out === v) return false;
    const fromEnd = v.length - el.selectionEnd;
    el.value = out;
    const pos = Math.max(0, out.length - fromEnd);
    try { el.setSelectionRange(pos, pos); } catch (_) {}
    lastSwap = null;
    el.dispatchEvent(new el.ownerDocument.defaultView.Event('input', { bubbles: true }));
    return true;
  }
  function emoticons(d) {
    if (d.__iphEmo) return;
    d.__iphEmo = true;
    d.addEventListener('input', e => {
      const el = e.target;
      if (!e.isTrusted || !emoField(el) || el.selectionStart !== el.selectionEnd) return;
      if (e.inputType === 'insertText' && /^\s$/.test(e.data || '')) { lastSwap = null; swap(el, el.selectionStart - 1); return; }
      if (e.inputType === 'insertLineBreak' || (e.inputType === 'insertText' && e.data == null)) { lastSwap = null; swap(el, el.selectionStart - 1); return; }
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop' || (e.inputType === 'insertText' && (e.data || '').length > 1)) { swapAll(el); return; }
      if (e.inputType !== 'deleteContentBackward') lastSwap = null;
    }, true);
    // Enter sends a message before any space is typed: change the shortcut first (this runs before the page's own handler).
    d.addEventListener('keydown', e => {
      const el = e.target;
      if (!emoField(el)) return;
      if (e.key === 'Enter' && !e.isComposing && el.selectionStart === el.selectionEnd) { swap(el, el.selectionStart); swapAll(el); }
      else if (e.key === 'Backspace' && lastSwap && lastSwap.el === el && el.selectionStart === lastSwap.at + lastSwap.emoji.length && el.selectionEnd === el.selectionStart
        && el.value.slice(lastSwap.at, lastSwap.at + lastSwap.emoji.length) === lastSwap.emoji) {
        e.preventDefault();
        const { at, typed, emoji } = lastSwap; lastSwap = null;
        el.value = el.value.slice(0, at) + typed + el.value.slice(at + emoji.length);
        el.setSelectionRange(at + typed.length, at + typed.length);
        el.dispatchEvent(new el.ownerDocument.defaultView.Event('input', { bubbles: true }));
      } else if (e.key !== 'Shift') lastSwap = null;
    }, true);
    d.addEventListener('blur', e => { if (emoField(e.target)) swapAll(e.target); }, true);
    d.addEventListener('submit', e => { e.target.querySelectorAll && e.target.querySelectorAll('textarea,input').forEach(el => { if (emoField(el)) swapAll(el); }); }, true);
  }
  window.IPH_EMOTICONS = EMOTICONS;

  install(window);
  void NATIVE;
})();
