// Shared behaviour for the login samples: Sign in / Register tabs and Show / Hide password.
(function () {
  const COPY = {
    in: { title: 'Welcome back', sub: 'Sign in to continue to your engineering community.', g: 'Continue with Google', sw: 'New to InhinyeroPH? <a href="#" data-go="up">Create an account</a>' },
    up: { title: 'Join InhinyeroPH', sub: 'Create your free professional account in a minute.', g: 'Sign up with Google', sw: 'Already a member? <a href="#" data-go="in">Sign in</a>' },
  };
  function go(tab) {
    document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    document.querySelectorAll('[data-form]').forEach(f => { f.hidden = f.dataset.form !== tab; });
    const c = COPY[tab];
    const set = (sel, v, html) => document.querySelectorAll(sel).forEach(el => { html ? (el.innerHTML = v) : (el.textContent = v); });
    set('#title', c.title); set('#sub', c.sub); set('[data-g]', c.g); set('[data-switch]', c.sw, true);
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tab],[data-go],[data-show]');
    if (!t) return;
    if (t.dataset.show !== undefined) { const i = t.parentNode.querySelector('input'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.textContent = show ? 'Hide' : 'Show'; return; }
    e.preventDefault();
    go(t.dataset.tab || t.dataset.go);
  });
})();
