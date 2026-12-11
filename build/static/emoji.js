/* InhinyeroPH emoji picker for text boxes (feed posts, forum topics and replies).
   window.IPH_EMOJI.attach(textarea[, placeAfter]) puts a smiley button inside the box (bottom-right corner); the
   picker opens inline below the box (no floating layer, so it works inside dialogs and scrolling panels) and puts the emoji at
   the cursor. window.IPH_EMOJI.watch(selector) attaches to matching boxes now and whenever they appear.
   Plain spans with role="button" are used instead of <button>: the forum page styles every button. */
(() => {
  'use strict';
  if (window.IPH_EMOJI) return;
  const GROUPS = [
    ['Smileys', '😀 😃 😄 😁 😆 😅 😂 🤣 🙂 😉 😊 😇 🥰 😍 😘 😋 😎 🤓 🤩 🥳 🤔 🤨 😐 😶 🙄 😏 😬 😌 😴 😮 😯 😲 🥺 😢 😭 😤 😡 🤯 😳 🥵 🥶 😱 🤗 🤭 🤫 😷 🤒 🤕'],
    ['Gestures', '👍 👎 👌 ✌️ 🤞 🤝 🙏 👏 🙌 👋 💪 👊 ✊ 🤙 👉 👈 👆 👇 ✋ 🫡 🫶 👀'],
    ['Hearts & symbols', '❤️ 🧡 💛 💚 💙 💜 🤍 🖤 💯 ✨ ⭐ 🌟 🔥 🎉 🎊 🏆 🥇 🎯 ✅ ❌ ⚠️ ❓ ❗ 💡'],
    ['Work', '👷 👷‍♀️ 👨‍💻 👩‍💻 🏗️ 🏢 🏭 🏠 🌉 🚧 🔧 🔩 ⚙️ 🛠️ ⚡ 🔌 💧 ❄️ 📐 📏 📊 📈 📉 📝 📄 📁 📅 ⏰ 💼 💻 📱 ☎️ 📧 🎓 📚 ☕ 🍔 🍜'],
  ];
  const SMILE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2"/><circle cx="9" cy="10" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1.1" fill="currentColor" stroke="none"/></svg>';
  const CSS = `
.iphe-wrap{position:relative;display:block;flex:1 1 auto;min-width:0}
.iphe-wrap>textarea{display:block;width:100%;box-sizing:border-box}
.iphe-wrap>.iphe-btn{position:absolute;right:14px;bottom:5px;z-index:1;justify-content:center;width:30px;height:30px!important;padding:0!important;gap:0;color:#8a86a0;background:rgba(255,255,255,.85)}
.iphe-wrap>.iphe-btn:hover,.iphe-wrap>.iphe-btn[aria-expanded="true"]{color:#5d6bc9}
.iphe-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px;border-radius:999px;color:#5d6bc9;font:600 12px/1 system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer;user-select:none;background:transparent}
.iphe-btn:hover,.iphe-btn[aria-expanded="true"]{background:#f0edf9}
.iphe-btn:focus-visible,.iphe-cell:focus-visible{outline:2px solid #8190e0;outline-offset:1px}
.iphe-pop{margin:6px 0 4px;max-height:220px;overflow-y:auto;padding:4px 8px 8px;border:1px solid #e8e2f5;border-radius:14px;background:#fff;box-shadow:0 4px 18px rgba(45,42,62,.08)}
.iphe-pop[hidden]{display:none}
.iphe-pop p{margin:8px 4px 2px;font:600 11px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:#6c6880}
.iphe-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(36px,1fr))}
.iphe-cell{display:grid;place-items:center;height:36px;border-radius:8px;font-size:22px;line-height:1;cursor:pointer;user-select:none}
.iphe-cell:hover{background:#f3f0fb}`;
  let styled = false;
  const style = () => { if (styled) return; styled = true; const s = document.createElement('style'); s.id = 'iph-emoji-css'; s.textContent = CSS; document.head.append(s); };

  function insert(ta, text) {
    if (ta.disabled || ta.readOnly) return;
    const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
    if (ta.maxLength > 0 && ta.value.length - (b - a) + text.length > ta.maxLength) return;
    ta.focus();
    ta.setRangeText(text, a, b, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const press = (el, fn) => {
    el.addEventListener('click', fn);
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } });
  };

  function attach(ta, after) {
    if (!ta || ta.dataset.iphEmoji) return;
    ta.dataset.iphEmoji = '1';
    style();
    // The box goes into a wrapper so the button can sit inside its corner; the text keeps clear of the button.
    const wrap = document.createElement('span'); wrap.className = 'iphe-wrap';
    ta.before(wrap); wrap.append(ta);
    const pad = parseFloat(getComputedStyle(ta).paddingRight) || 0;
    ta.style.setProperty('padding-right', (pad + 38) + 'px', 'important');
    const bar = document.createElement('span'); bar.className = 'iphe-btn'; bar.setAttribute('role', 'button'); bar.tabIndex = 0;
    bar.setAttribute('aria-label', 'Add an emoji'); bar.title = 'Emoji'; bar.setAttribute('aria-expanded', 'false');
    bar.innerHTML = SMILE;
    wrap.append(bar);
    const pop = document.createElement('div'); pop.className = 'iphe-pop'; pop.hidden = true;
    pop.setAttribute('role', 'group'); pop.setAttribute('aria-label', 'Emoji');
    pop.innerHTML = GROUPS.map(([g, list]) => `<p>${g}</p><div class="iphe-grid">${list.split(' ').map(x => `<span class="iphe-cell" role="button" tabindex="0" aria-label="${x}" data-e="${x}">${x}</span>`).join('')}</div>`).join('');
    // Below the box; in a one-line row (a comment box beside its Post button) below the whole row.
    const row = wrap.parentElement, cs = row && getComputedStyle(row);
    (after || (cs && cs.display.includes('flex') && !cs.flexDirection.startsWith('column') ? row : wrap)).after(pop);
    const btn = bar;
    const toggle = show => { pop.hidden = !(show ?? pop.hidden); btn.setAttribute('aria-expanded', String(!pop.hidden)); };
    // Keep the text box's cursor while picking: do not let the picker take focus on mouse down.
    [bar, pop].forEach(el => el.addEventListener('mousedown', e => e.preventDefault()));
    press(btn, e => { e.preventDefault(); e.stopPropagation(); toggle(); });
    press(pop, e => { const c = e.target.closest('[data-e]'); if (c) { e.preventDefault(); e.stopPropagation(); insert(ta, c.dataset.e); } });
    pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); toggle(false); ta.focus(); } });
    // A form that is sent or reset closes the picker.
    ta.form?.addEventListener('submit', () => toggle(false));
  }

  function watch(selector, placeAfter) {
    const run = () => document.querySelectorAll(selector).forEach(ta => attach(ta, placeAfter ? placeAfter(ta) : null));
    run();
    let q = 0;
    new MutationObserver(() => { if (!q) { q = 1; requestAnimationFrame(() => { q = 0; run(); }); } }).observe(document.documentElement, { childList: true, subtree: true });
  }
  // groups, icon and style() for editors that draw their own picker (static/editor.js).
  window.IPH_EMOJI = { attach, watch, insert, groups: GROUPS, icon: SMILE, style };
})();
