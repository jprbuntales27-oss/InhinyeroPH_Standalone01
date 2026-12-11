/* InhinyeroPH profile sections: Work Experience, Education, Projects, About, Skills, Licenses & Certifications,
 * Training and Seminars, Recommendations, Publications and Organizations on the member profile page.
 * Runs in the Members page frame. The profile page (build/patches.py, openProfile) calls
 *   IPH_SECTIONS.mount({member, own, role, company, headline, bio})
 * after it is drawn. Saved on the server: GET/PUT /api/me/sections, GET /api/members/<username>/sections
 * (dist/src/worker.js "profile sections"). The CV / Resume Builder reads the same data (IPH_SECTIONS_CV below).
 */
(function () {
  'use strict';
  if (window.IPH_SECTIONS) return;

  const P = {
    briefcase: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18M10 13v2h4v-2"/>',
    education: '<path d="m2 9 10-5 10 5-10 5-10-5Zm4 2v6c4 3 8 3 12 0v-6M22 9v6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    skill: '<path d="m3 8 4-5h10l4 5-9 13L3 8Zm0 0h18M7 3l5 18 5-18"/>',
    license: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M7 8h6M7 12h4m5 5 1 4 2-2 2 1-1-5"/><circle cx="17" cy="12" r="3"/>',
    recommend: '<path d="M20 11a8 8 0 0 1-8 8H5l2-4a8 8 0 1 1 13-4Z"/><path d="m9 11 2 2 4-4"/>',
    book: '<path d="M12 6c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v15"/>',
    org: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h.01M15 7h.01M9 11h.01M15 11h.01M9 15h.01M15 15h.01M10 21v-3h4v3"/>',
    training: '<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M12 16v5M8 21h8M7 12l3-3 3 2 4-4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    edit: '<path d="m15 5 4 4M4 20l4-1 12-12a2.8 2.8 0 0 0-4-4L4 15Z"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>', circle: '<circle cx="12" cy="12" r="9"/>',
    cv: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.8-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    send: '<path d="m22 2-7 20-4-9-9-4 20-7Z"/><path d="M22 2 11 13"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  };
  const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[n] || P.circle}</svg>`;
  const f = (key, label, type = 'text', required = false, full = false, options = [], extra = {}) => ({ key, label, type, required, full, options, ...extra });

  // The fields match the server's list (SEC_FIELDS in dist/src/worker.js).
  const SECTIONS = [
    { id: 'about', title: 'About', icon: 'person', group: 'Professional background', desc: 'Professional summary and areas of specialization', single: true,
      fields: [f('headline', 'Professional headline', 'text', true, true, [], { max: 160, ph: 'Electrical Design Engineer · Power distribution and protection' }),
        f('description', 'Professional summary', 'textarea', true, true, [], { max: 4000 }),
        f('specialization', 'Areas of specialization', 'text', false, true, [], { max: 300, ph: 'Substations, ETAP studies, MV/LV design' })] },
    { id: 'experience', title: 'Work Experience', icon: 'briefcase', group: 'Professional background', desc: 'Employment history and engineering responsibilities',
      fields: [f('title', 'Job title', 'text', true, false, [], { max: 120 }), f('company', 'Company / employer', 'text', true, false, [], { max: 120 }),
        f('employment', 'Employment type', 'select', false, false, ['Full-time', 'Part-time', 'Contract', 'Freelance', 'Internship', 'Self-employed']),
        f('location', 'Location', 'text', false, false, [], { max: 120 }), f('start', 'Start date', 'month'), f('end', 'End date (blank if current)', 'month'),
        f('discipline', 'Engineering discipline', 'text', false, false, [], { max: 80 }),
        f('description', 'Responsibilities and achievements', 'textarea', false, true, [], { max: 4000, ph: 'One achievement per line works best on your CV.' })] },
    { id: 'education', title: 'Education', icon: 'education', group: 'Professional background', desc: 'Degrees, universities and academic achievements',
      fields: [f('school', 'School / university', 'text', true, false, [], { max: 160 }), f('degree', 'Degree / qualification', 'text', true, false, [], { max: 160 }),
        f('field', 'Field of study', 'text', false, false, [], { max: 120 }), f('location', 'Location', 'text', false, false, [], { max: 120 }),
        f('start', 'Start date', 'month'), f('end', 'Graduation date', 'month'), f('honors', 'Honors / academic awards', 'text', false, true, [], { max: 200 }),
        f('description', 'Activities and details', 'textarea', false, true, [], { max: 4000 })] },
    { id: 'projects', title: 'Projects', icon: 'folder', group: 'Professional background', desc: 'Engineering projects and technical contributions',
      fields: [f('title', 'Project name', 'text', true, true, [], { max: 160 }), f('role', 'Project role', 'text', false, false, [], { max: 120 }),
        f('company', 'Company / client (if permitted)', 'text', false, false, [], { max: 120 }),
        f('sector', 'Industry / sector', 'select', false, false, ['Oil & Gas', 'Power & Energy', 'Infrastructure', 'Buildings & MEP', 'Water & Utilities', 'Manufacturing', 'Data Centers', 'Other']),
        f('location', 'Location', 'text', false, false, [], { max: 120 }), f('start', 'Start date', 'month'), f('end', 'End date', 'month'),
        f('description', 'Scope, deliverables and achievements', 'textarea', false, true, [], { max: 4000 }), f('url', 'Public project link', 'url', false, true)],
      notice: 'Only include project information that you are authorized to disclose.' },
    { id: 'skills', title: 'Skills', icon: 'skill', group: 'Professional background', desc: 'Technical, software and professional competencies',
      fields: [f('name', 'Skill name', 'text', true, true, [], { max: 100 }),
        f('category', 'Skill category', 'select', false, false, ['Technical engineering', 'Design & analysis', 'Engineering software', 'Project management', 'Codes & standards', 'Leadership', 'Languages', 'Other']),
        f('level', 'Proficiency', 'select', false, false, ['Beginner', 'Intermediate', 'Advanced', 'Expert']), f('years', 'Years of experience', 'number'),
        f('description', 'Relevant applications', 'textarea', false, true, [], { max: 1000 })] },
    { id: 'licenses', title: 'Licenses & Certifications', icon: 'license', group: 'Credentials & development', desc: 'PRC licenses and professional certifications',
      fields: [f('name', 'License / certification name', 'text', true, true, [], { max: 160, ph: 'Registered Electrical Engineer (REE)' }),
        f('issuer', 'Issuing organization', 'text', true, false, [], { max: 160, ph: 'Professional Regulation Commission' }),
        f('number', 'Credential ID (optional, only you see it)', 'text', false, false, [], { max: 60 }), f('issued', 'Issue date', 'month'), f('expires', 'Expiration date', 'month'),
        f('url', 'Credential verification link', 'url', false, true), f('description', 'Additional details', 'textarea', false, true, [], { max: 1000 })],
      notice: 'Credential IDs are kept private: only you see them, and they go on your CV only if you keep them there. Credentials are self-reported and not verified by InhinyeroPH.' },
    { id: 'training', title: 'Training and Seminars', icon: 'training', group: 'Credentials & development', desc: 'CPD, workshops, conferences and technical training',
      fields: [f('title', 'Training / seminar title', 'text', true, true, [], { max: 200 }), f('provider', 'Training provider / organizer', 'text', true, false, [], { max: 160 }),
        f('type', 'Activity type', 'select', false, false, ['Technical training', 'Seminar', 'Webinar', 'Workshop', 'Conference', 'CPD program', 'Safety training', 'Other']),
        f('start', 'Start date', 'date'), f('end', 'Completion date', 'date'), f('hours', 'Training hours', 'number'), f('cpd', 'CPD credit units (if awarded)', 'number'),
        f('mode', 'Delivery mode', 'select', false, false, ['In-person', 'Online', 'Hybrid']), f('certificate', 'Certificate reference (optional, only you see it)', 'text', false, false, [], { max: 80 }),
        f('url', 'Certificate / event link', 'url', false, true), f('description', 'Topics covered / learning outcomes', 'textarea', false, true, [], { max: 2000 })],
      notice: 'Enter CPD units only when officially awarded. Training entries are self-reported.' },
    // Written by connections and shown after you approve them (recCard below; dist/src/worker.js "recommendations").
    { id: 'recommendations', title: 'Recommendations', icon: 'recommend', group: 'Professional contributions', desc: 'Recommendations written by your connections', rec: true, fields: [] },
    { id: 'publications', title: 'Publications', icon: 'book', group: 'Professional contributions', desc: 'Technical papers, articles and engineering research',
      fields: [f('title', 'Publication title', 'text', true, true, [], { max: 250 }), f('publisher', 'Journal / publisher', 'text', false, false, [], { max: 160 }),
        f('authors', 'Author(s)', 'text', false, false, [], { max: 300 }), f('date', 'Publication date', 'date'), f('doi', 'DOI / reference number', 'text', false, false, [], { max: 120 }),
        f('url', 'Publication link', 'url', false, true), f('description', 'Abstract / summary', 'textarea', false, true, [], { max: 4000 })] },
    { id: 'organizations', title: 'Organizations', icon: 'org', group: 'Professional contributions', desc: 'Professional societies, memberships and affiliations',
      fields: [f('name', 'Organization name', 'text', true, true, [], { max: 160, ph: 'Institute of Integrated Electrical Engineers (IIEE)' }),
        f('role', 'Membership / position', 'text', true, false, [], { max: 120 }), f('chapter', 'Chapter / location', 'text', false, false, [], { max: 120 }),
        f('start', 'Start date', 'month'), f('end', 'End date (blank if current)', 'month'), f('url', 'Organization website', 'url', false, true),
        f('description', 'Activities and contributions', 'textarea', false, true, [], { max: 2000 })] },
  ];
  const ONE = {"about": "About", "experience": "work experience", "education": "education", "projects": "project", "skills": "skill", "licenses": "license or certification", "training": "training or seminar", "recommendations": "recommendation", "publications": "publication", "organizations": "organization"};
  SECTIONS.forEach(s => { s.one = ONE[s.id]; });
  const BY = Object.fromEntries(SECTIONS.map(s => [s.id, s]));

  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = x => { try { const u = new URL(x); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null; } catch { return null; } };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dateLabel(v) {
    const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(v || '');
    if (!m) return v || '';
    return (m[3] ? Number(m[3]) + ' ' : '') + MON[Number(m[2]) - 1] + ' ' + m[1];
  }
  const monthLabel = v => { const m = /^(\d{4})-(\d{2})/.exec(v || ''); return m ? MON[Number(m[2]) - 1] + ' ' + m[1] : (v || ''); };
  function span(a, b, current) {
    const s = monthLabel(a), e = b ? monthLabel(b) : (current && a ? 'Present' : '');
    return [s, e].filter(Boolean).join(' – ');
  }
  function sortRows(id, list) {
    const rows = list.map((entry, i) => ({ entry, i }));
    const dated = { experience: ['start', 'end'], education: ['start', 'end'], projects: ['start', 'end'], organizations: ['start', 'end'], training: ['start', 'end'],
      licenses: ['issued', 'expires'], publications: ['date', 'date'], recommendations: ['date', 'date'] }[id];
    if (dated) {
      const open = ['experience', 'organizations'].includes(id);
      rows.sort((a, b) => {
        const ae = a.entry[dated[1]] || (open && a.entry[dated[0]] ? '9999' : ''), be = b.entry[dated[1]] || (open && b.entry[dated[0]] ? '9999' : '');
        return be.localeCompare(ae) || (b.entry[dated[0]] || '').localeCompare(a.entry[dated[0]] || '') || b.i - a.i;
      });
    }
    return rows;
  }

  // ------------------------------------------------------------------ one entry
  function entryHtml(id, e, own) {
    const line = (parts, cls = 'muted') => { const t = parts.filter(Boolean).map(esc).join(' · '); return t ? `<p class="iph-ps-${cls}">${t}</p>` : ''; };
    const text = v => v ? `<p class="iph-ps-text">${esc(v)}</p>` : '';
    const link = (v, label) => { const u = safeUrl(v); return u ? `<p class="iph-ps-link"><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(label || v)}</a></p>` : ''; };
    const priv = (label, v) => own && v ? `<p class="iph-ps-muted iph-ps-priv" title="Only you see this">${icon('lock')}${esc(label)}: ${esc(v)}</p>` : '';
    switch (id) {
      case 'about':
        return `<p class="iph-ps-headline">${esc(e.headline)}</p>${text(e.description)}${e.specialization ? `<p class="iph-ps-muted"><strong>Specialization:</strong> ${esc(e.specialization)}</p>` : ''}`;
      case 'experience':
        return `<h4>${esc(e.title)}</h4>${line([e.company, e.employment], 'sub')}${line([span(e.start, e.end, true)])}${line([e.location, e.discipline])}${text(e.description)}`;
      case 'education':
        return `<h4>${esc(e.school)}</h4>${line([e.degree, e.field], 'sub')}${line([span(e.start, e.end)])}${line([e.location])}${e.honors ? `<p class="iph-ps-muted"><strong>Honors:</strong> ${esc(e.honors)}</p>` : ''}${text(e.description)}`;
      case 'projects':
        return `<h4>${esc(e.title)}</h4>${line([e.role, e.company], 'sub')}${line([e.sector, e.location, span(e.start, e.end)])}${text(e.description)}${link(e.url)}`;
      case 'skills':
        return `<h4>${esc(e.name)}</h4>${line([e.category, e.level, e.years ? e.years + (e.years === '1' ? ' year' : ' years') : ''])}${text(e.description)}`;
      case 'licenses':
        return `<h4>${esc(e.name)}</h4>${line([e.issuer], 'sub')}${line([e.issued ? 'Issued ' + monthLabel(e.issued) : '', e.expires ? 'Expires ' + monthLabel(e.expires) : ''])}${priv('Credential ID', e.number)}${link(e.url, 'Verify credential')}${text(e.description)}`;
      case 'training': {
        const d = [dateLabel(e.start), dateLabel(e.end)].filter(Boolean).join(' – ');
        return `<h4>${esc(e.title)}</h4>${line([e.provider, e.type, e.mode], 'sub')}${line([d, e.hours ? e.hours + ' hours' : '', e.cpd ? e.cpd + ' CPD units' : ''])}${priv('Certificate', e.certificate)}${link(e.url, 'Certificate / event link')}${text(e.description)}`;
      }
      case 'recommendations':
        return `<blockquote class="iph-ps-quote">${esc(e.description)}</blockquote><p class="iph-ps-sub">${esc(e.name)}</p>${line([e.position, e.company])}${line([e.relationship, dateLabel(e.date)])}`;
      case 'publications':
        return `<h4>${esc(e.title)}</h4>${line([e.authors], 'sub')}${line([e.publisher, dateLabel(e.date)])}${e.doi ? `<p class="iph-ps-muted">DOI / ref: ${esc(e.doi)}</p>` : ''}${link(e.url, 'Read publication')}${text(e.description)}`;
      case 'organizations':
        return `<h4>${esc(e.name)}</h4>${line([e.role, e.chapter], 'sub')}${line([span(e.start, e.end, true)])}${link(e.url, 'Website')}${text(e.description)}`;
    }
    return '';
  }

  // ------------------------------------------------------------------ state
  const st = { recs: null, data: null, own: false, member: null, ctx: {}, root: null, busy: false, active: null, editing: -1 };
  const blankData = () => Object.fromEntries(SECTIONS.map(s => [s.id, []]));
  // Entries in a section; for Recommendations, the ones shown on the profile.
  const count = id => id === 'recommendations' ? ((st.recs && st.recs.items) || []).filter(i => i.status === 'shown').length : ((st.data || {})[id] || []).length;
  const D = () => window.IPH_DIALOG || (parent && parent.IPH_DIALOG) || null;
  const say = m => { if (typeof window.toast === 'function') window.toast(m); else if (D()) D().alert(m); };

  async function api(method, url, body) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    let j = {};
    try { j = await r.json(); } catch (_) { /* empty */ }
    if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
    return j;
  }

  // What the member gave at sign-up, shown in a section that has nothing of its own yet.
  function signup(id) {
    const m = st.member || {}, c = st.ctx;
    if (id === 'about' && c.bio) return { html: `<p class="iph-ps-text">${esc(c.bio)}</p>`, fill: { headline: c.headline || '', description: c.bio } };
    if (id === 'experience' && (c.role || c.company)) return { html: `<h4>${esc(c.role || 'Engineer')}</h4>${c.company ? `<p class="iph-ps-sub">${esc(c.company)}</p>` : ''}${m.years ? `<p class="iph-ps-muted">${esc(m.years)} years of experience</p>` : ''}`, fill: { title: c.role || '', company: c.company || '', discipline: m.discipline || '' } };
    if (id === 'education' && m.school) return { html: `<h4>${esc(m.school)}</h4>${m.gradYear ? `<p class="iph-ps-muted">${m.gradYear === 'studying' ? 'Currently studying' : 'Class of ' + esc(m.gradYear)}</p>` : ''}`, fill: { school: m.school } };
    if (id === 'skills' && (m.expertise || []).length) return { html: `<div class="iph-ps-chips">${m.expertise.map(x => `<span>${esc(x)}</span>`).join('')}</div>`, fill: { name: m.expertise[0] } };
    const certs = (m.certs || []).map(x => x && (x.name || x)).filter(x => typeof x === 'string' && x);
    if (id === 'licenses' && certs.length) return { html: certs.map(x => `<h4>${esc(x)}</h4>`).join(''), fill: { name: certs[0] } };
    return null;
  }

  // ------------------------------------------------------------------ drawing
  function sectionCard(s) {
    if (s.rec) return recCard();
    const rows = sortRows(s.id, st.data[s.id] || []), own = st.own;
    const n = rows.length, single = s.single;
    const edit = single && n;
    let body = '';
    if (n) {
      body = `<div class="iph-ps-list${s.id === 'experience' ? ' iph-ps-timeline' : ''}">${rows.map(({ entry, i }) => `<div class="iph-ps-entry"><div class="iph-ps-content">${entryHtml(s.id, entry, own)}</div>${own ? `<div class="iph-ps-tools">${single ? '' : `<button type="button" class="iph-ps-icon" data-ps-edit="${s.id}" data-index="${i}" aria-label="Edit ${esc(s.title)} entry" title="Edit">${icon('edit')}</button>`}<button type="button" class="iph-ps-icon" data-ps-del="${s.id}" data-index="${i}" aria-label="Delete ${esc(s.title)} entry" title="Delete">${icon('trash')}</button></div>` : ''}</div>`).join('')}</div>`;
    } else {
      const su = signup(s.id);
      if (su) body = `<div class="iph-ps-entry iph-ps-signup"><div class="iph-ps-content">${su.html}${own ? `<p class="iph-ps-note">From your sign-up details. <button type="button" class="iph-ps-textbtn" data-ps-fill="${s.id}">Add full details</button></p>` : ''}</div></div>`;
      else if (own) body = `<p class="iph-ps-empty">${esc(s.desc)}. Nothing added yet.</p>`;
      else return '';
    }
    const add = own && !single ? `<button type="button" class="iph-ps-more" data-ps-add="${s.id}">${icon('plus')}${n ? 'Add another ' + esc(s.one) : 'Add ' + esc(s.one)}</button>` : '';
    return `<section class="iph-pp-card iph-ps-card" data-ps-section="${s.id}"><div class="iph-ps-head"><h3>${icon(s.icon)}<span>${esc(s.title)}</span>${!single && n ? `<span class="iph-ps-count">${n}</span>` : ''}</h3>${own ? `<button type="button" class="iph-ps-icon" data-ps-add="${s.id}" aria-label="${edit ? 'Edit' : 'Add'} ${esc(s.title)}" title="${edit ? 'Edit' : 'Add'}">${icon(edit ? 'edit' : 'plus')}</button>` : ''}</div>${body}${add}</section>`;
  }
  function sideCard() {
    const n = SECTIONS.filter(s => count(s.id)).length, pct = Math.round(n / SECTIONS.length * 100);
    return `<section class="iph-pp-card iph-ps-side"><div class="iph-ps-head"><h3><span>Profile sections</span></h3></div>
      <div class="iph-pp-meter" role="progressbar" aria-label="Profile sections completed" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      <p class="iph-ps-muted">${n} of ${SECTIONS.length} sections added</p>
      <div class="iph-ps-check">${SECTIONS.map(s => { const done = count(s.id); return `<button type="button" class="${done ? 'done' : ''}" data-ps-add="${s.id}">${icon(done ? 'check' : 'circle')}<span>${esc(s.title)}</span></button>`; }).join('')}</div>
      <button type="button" class="btn btn-outline btn-sm iph-ps-cvbtn" data-ps-cv>${icon('cv')}Create CV from profile</button>
      <p class="iph-ps-note">Your sections fill the CV / Resume Builder, ready to edit and download.</p></section>`;
  }
  function draw() {
    const root = st.root;
    if (!root || !root.isConnected) return;
    let box = root.querySelector('.iph-ps');
    const cards = SECTIONS.map(sectionCard).join('');
    box.innerHTML = cards || '';
    box.hidden = !cards;
    if (st.own) {
      const old = root.querySelector('.iph-ps-side');
      const html = sideCard();
      if (old) old.outerHTML = html;
      else {
        const side = root.querySelectorAll('.iph-pp-grid > .iph-pp-col')[1];
        const first = side && side.firstElementChild;
        if (first) first.insertAdjacentHTML('afterend', html); else if (side) side.insertAdjacentHTML('afterbegin', html);
      }
      const menu = document.getElementById('iphPsMenuList');
      if (menu) menu.innerHTML = menuHtml();
    }
  }
  function menuHtml() {
    return [...new Set(SECTIONS.map(s => s.group))].map(g => `<p class="iph-ps-group">${esc(g)}</p>${SECTIONS.filter(s => s.group === g).map(s => {
      const n = count(s.id);
      return `<button type="button" class="iph-ps-row" data-ps-add="${s.id}"><span class="iph-ps-sym">${icon(s.icon)}</span><span><strong>${esc(s.title)}</strong><small>${esc(s.desc)}${n ? ' · ' + n + (s.rec ? ' shown' : ' saved') : ''}</small></span><span class="iph-ps-plus">${icon(s.single && n ? 'edit' : 'plus')}</span></button>`;
    }).join('')}`).join('');
  }

  // ------------------------------------------------------------------ dialogs
  function dialogs() {
    if (document.getElementById('iphPsMenu')) return;
    document.body.insertAdjacentHTML('beforeend', `
<dialog class="iph-ps-dlg" id="iphPsMenu" aria-labelledby="iphPsMenuT"><div class="iph-ps-mhead"><h2 id="iphPsMenuT">Add profile section</h2><button type="button" class="iph-ps-icon" data-ps-close aria-label="Close">${icon('close')}</button></div>
<div class="iph-ps-mbody"><p class="iph-ps-lead">Choose a section to highlight your professional background, engineering experience and credentials.</p><div id="iphPsMenuList"></div></div></dialog>
<dialog class="iph-ps-dlg" id="iphPsForm" aria-labelledby="iphPsFormT"><form id="iphPsFormEl" novalidate><div class="iph-ps-mhead"><h2 id="iphPsFormT"></h2><button type="button" class="iph-ps-icon" data-ps-close aria-label="Close">${icon('close')}</button></div>
<div class="iph-ps-mbody"><p class="iph-ps-lead" id="iphPsFormD"></p><div class="iph-ps-fields" id="iphPsFields"></div><p class="iph-ps-notice" id="iphPsNotice" hidden></p><p class="iph-ps-err" id="iphPsErr" role="alert" hidden></p></div>
<div class="iph-ps-foot"><button type="button" class="btn btn-outline btn-sm" data-ps-cancel>Cancel</button><button type="submit" class="btn btn-outline btn-sm" id="iphPsAgain" value="again">Save &amp; add another</button><button type="submit" class="btn btn-primary btn-sm" id="iphPsSave" value="save">Save to profile</button></div></form></dialog>`);
    const form = document.getElementById('iphPsFormEl');
    form.addEventListener('submit', submit);
    form.addEventListener('input', e => { if (e.target.setCustomValidity) e.target.setCustomValidity(''); document.getElementById('iphPsErr').hidden = true; });
    document.getElementById('iphPsForm').addEventListener('cancel', e => { e.preventDefault(); closeForm(true); });
  }
  let fromMenu = false;
  function openMenu() { if (!st.data) return; dialogs(); document.getElementById('iphPsMenuList').innerHTML = menuHtml(); document.getElementById('iphPsMenu').showModal(); }
  function openForm(id, index = -1, fill = null) {
    const s = BY[id];
    if (!s) return;
    dialogs();
    const menu = document.getElementById('iphPsMenu');
    fromMenu = menu.open;
    if (fromMenu) menu.close();
    st.active = s;
    st.editing = s.single && (st.data[id] || []).length ? 0 : index;
    const entry = st.editing >= 0 ? st.data[id][st.editing] : (fill || {});
    document.getElementById('iphPsFormT').textContent = s.single ? (st.editing >= 0 ? 'Edit ' : 'Add ') + s.title : (st.editing >= 0 ? 'Edit ' : 'Add ') + s.one;
    document.getElementById('iphPsFormD').textContent = s.desc + '. Fields marked * are required.';
    document.getElementById('iphPsFields').innerHTML = s.fields.map(a => {
      const v = entry[a.key] ?? '', idf = 'iphPs-' + a.key;
      const attrs = `id="${idf}" name="${a.key}"${a.required ? ' required' : ''}${a.max ? ` maxlength="${a.max}"` : ''}${a.ph ? ` placeholder="${esc(a.ph)}"` : a.type === 'month' ? ' placeholder="YYYY-MM"' : a.type === 'date' ? ' placeholder="YYYY-MM-DD"' : ''}`;
      const ctl = a.type === 'textarea' ? `<textarea ${attrs} rows="4">${esc(v)}</textarea>`
        : a.type === 'select' ? `<select ${attrs}><option value="">Select…</option>${a.options.map(o => `<option${v === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`
        : `<input ${attrs} type="${a.type}" value="${esc(v)}"${a.type === 'number' ? ' min="0" max="9999" step="any" inputmode="decimal"' : ''}>`;
      return `<div class="iph-ps-field${a.full || a.type === 'textarea' ? ' full' : ''}"><label for="${idf}">${esc(a.label)}${a.required ? ' <span class="iph-ps-req" aria-hidden="true">*</span>' : ''}</label>${ctl}</div>`;
    }).join('');
    const nt = document.getElementById('iphPsNotice');
    nt.hidden = !s.notice; nt.textContent = s.notice || '';
    document.getElementById('iphPsErr').hidden = true;
    document.getElementById('iphPsAgain').hidden = !!s.single || st.editing >= 0;
    document.getElementById('iphPsForm').showModal();
    const first = document.querySelector('#iphPsFields input,#iphPsFields textarea,#iphPsFields select');
    if (first) first.focus();
  }
  function closeForm(back) {
    document.getElementById('iphPsForm').close();
    if (back && fromMenu) document.getElementById('iphPsMenu').showModal();
  }
  function bad(el, msg) {
    el.setCustomValidity(msg);
    const err = document.getElementById('iphPsErr');
    err.textContent = msg; err.hidden = false;
    el.focus();
    el.reportValidity && el.reportValidity();
    return false;
  }
  async function submit(e) {
    e.preventDefault();
    if (st.busy) return;
    const s = st.active, again = e.submitter && e.submitter.value === 'again';
    const entry = {};
    for (const a of s.fields) {
      const el = document.getElementById('iphPs-' + a.key);
      el.setCustomValidity('');
      const v = String(el.value || '').trim();
      if (a.required && !v) return bad(el, 'Please enter the ' + a.label.replace(/\s*\(.*\)$/, '').toLowerCase() + '.');
      if (!v) continue;
      if (a.type === 'url' && !safeUrl(v)) return bad(el, 'Enter a full link starting with https://');
      if (a.type === 'month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) return bad(el, a.label.replace(/\s*\(.*\)$/, '') + ': use year and month, like 2024-03.');
      if (a.type === 'date' && !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) return bad(el, a.label.replace(/\s*\(.*\)$/, '') + ': use a date like 2024-03-15.');
      if (a.type === 'number' && !(Number(v) >= 0 && Number(v) <= 9999)) return bad(el, a.label + ': enter a number from 0 to 9999.');
      entry[a.key] = v;
    }
    for (const [a, b] of [['start', 'end'], ['issued', 'expires']]) {
      if (entry[a] && entry[b] && entry[a] > entry[b]) return bad(document.getElementById('iphPs-' + b), 'The end date must not be before the start date.');
    }
    const next = JSON.parse(JSON.stringify(st.data));
    if (st.editing >= 0) next[s.id][st.editing] = entry; else next[s.id].push(entry);
    const ok = await save(next, st.editing >= 0 ? 'Saved.' : (s.single ? s.title : s.one.charAt(0).toUpperCase() + s.one.slice(1)) + ' added to your profile.');
    if (!ok) return;
    closeForm(false);
    if (again) openForm(s.id);
  }
  async function save(next, msg) {
    st.busy = true;
    document.querySelectorAll('#iphPsSave,#iphPsAgain').forEach(b => { b.disabled = true; });
    try {
      const j = await api('PUT', '/api/me/sections', { sections: next });
      st.data = Object.assign(blankData(), j.sections || {});
      draw();
      say(msg);
      return true;
    } catch (x) {
      const err = document.getElementById('iphPsErr');
      if (err && document.getElementById('iphPsForm').open) { err.textContent = x.message; err.hidden = false; } else say(x.message);
      return false;
    } finally {
      st.busy = false;
      document.querySelectorAll('#iphPsSave,#iphPsAgain').forEach(b => { b.disabled = false; });
    }
  }
  async function remove(id, i) {
    const s = BY[id], e = (st.data[id] || [])[i];
    if (!s || !e) return;
    const name = e[s.fields[0].key] || 'this entry';
    const d = D();
    const yes = d ? await d.confirm(`"${name}" will be removed from your profile.`, { title: 'Delete this ' + (s.single ? 'section' : 'entry') + '?', ok: 'Delete', tone: 'danger' }) : true;
    if (!yes) return;
    const next = JSON.parse(JSON.stringify(st.data));
    next[id].splice(i, 1);
    await save(next, 'Removed from your profile.');
  }
  function goCv() {
    try { localStorage.setItem('iph_cv_fill', String(Date.now())); } catch (_) { /* private mode */ }
    try { parent.location.hash = '#cv-builder'; } catch (_) { location.hash = '#cv-builder'; }
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ps-add],[data-ps-edit],[data-ps-del],[data-ps-fill],[data-ps-close],[data-ps-cancel],[data-ps-menu],[data-ps-cv]');
    if (!b || !st.data) return;
    if (b.dataset.psMenu !== undefined) openMenu();
    else if (b.dataset.psCv !== undefined) goCv();
    else if (!st.own) return;
    else if (b.dataset.psAdd === 'recommendations') { const m = document.getElementById('iphPsMenu'); if (m && m.open) m.close(); openAsk(); }
    else if (b.dataset.psAdd) openForm(b.dataset.psAdd);
    else if (b.dataset.psEdit) openForm(b.dataset.psEdit, Number(b.dataset.index));
    else if (b.dataset.psDel) remove(b.dataset.psDel, Number(b.dataset.index));
    else if (b.dataset.psFill) { const su = signup(b.dataset.psFill); openForm(b.dataset.psFill, -1, su && su.fill); }
    else if (b.dataset.psCancel !== undefined) closeForm(true);
    else if (b.dataset.psClose !== undefined) { const dl = b.closest('dialog'); if (dl && dl.id === 'iphPsForm') closeForm(true); else if (dl) dl.close(); }
  });
  // A click on the dark area around a dialog closes it.
  document.addEventListener('mousedown', e => { if (e.target.matches && e.target.matches('dialog.iph-ps-dlg')) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { if (e.target.id === 'iphPsForm') closeForm(false); else e.target.close(); } } });


  // ------------------------------------------------------------------ recommendations
  const REC_REL = ['Manager', 'Colleague', 'Client', 'Mentor', 'Direct report', 'Classmate', 'Other'];
  const firstName = p => String((p && p.name) || '').replace(/^Engr\.\s+/, '').split(' ')[0] || 'This member';
  function personHtml(p, extra = '') {
    const ini = String(p.name || p.username || '?').replace(/^Engr\.\s+/, '').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
    const pic = p.photo && /^(\/api\/avatars\/|data:image\/)/.test(p.photo) ? `<img src="${esc(p.photo)}" alt="">` : esc(ini);
    return `<div class="iph-rec-who"><span class="iph-rec-av" aria-hidden="true">${pic}</span><div><button type="button" class="iph-rec-name" data-rec-person="${esc(p.username)}">${esc(p.name || '@' + p.username)}</button>${p.title ? `<p class="iph-ps-muted">${esc(p.title)}</p>` : ''}${extra}</div></div>`;
  }
  const recMeta = r => { const t = new Date(r.approved || r.updated); return [r.relationship, t.getDate() + ' ' + MON[t.getMonth()] + ' ' + t.getFullYear()].filter(Boolean).join(' · '); };
  function recItem(r, tools = '') {
    return `<div class="iph-ps-entry iph-rec"><div class="iph-ps-content"><blockquote class="iph-ps-quote">${esc(r.body)}</blockquote>${personHtml(r.author, `<p class="iph-ps-muted">${esc(recMeta(r))}</p>`)}</div>${tools ? `<div class="iph-ps-tools">${tools}</div>` : ''}</div>`;
  }
  const tool = (act, id, ico, label) => `<button type="button" class="iph-ps-icon" data-rec-act="${act}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">${icon(ico)}</button>`;
  // "today", "yesterday", "3 days ago", or a date after a week.
  function recAgo(t) {
    const d = new Date(t), days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
    return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? days + ' days ago' : 'on ' + d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear();
  }
  function recCard() {
    const R = st.recs;
    const head = (n, btn) => `<div class="iph-ps-head"><h3>${icon('recommend')}<span>Recommendations</span>${n ? `<span class="iph-ps-count">${n}</span>` : ''}</h3>${btn}</div>`;
    if (!R) return `<section class="iph-pp-card iph-ps-card" data-ps-section="recommendations">${head(0, '')}<p class="iph-ps-muted">${st.recErr ? 'Recommendations could not be loaded. ' + esc(st.recErr) : 'Loading recommendations…'}</p></section>`;
    const items = R.items || [];
    const shown = items.filter(i => i.status === 'shown');
    let body = '';
    if (st.own) {
      const pending = items.filter(i => i.status === 'pending'), hidden = items.filter(i => i.status === 'hidden');
      if (pending.length) body += `<div class="iph-rec-box"><p class="iph-rec-label">Waiting for your approval · ${pending.length}</p>${pending.map(r => recItem(r) + `<div class="iph-rec-acts"><button type="button" class="btn btn-primary btn-sm" data-rec-act="show" data-id="${esc(r.id)}">Show on profile</button><button type="button" class="btn btn-outline btn-sm" data-rec-act="decline" data-id="${esc(r.id)}">Decline</button></div>`).join('')}<p class="iph-ps-note">Only you see recommendations waiting for approval. You can show, hide or delete them, but not change their words.</p></div>`;
      body += shown.length ? `<div class="iph-ps-list">${shown.map(r => recItem(r, tool('hide', r.id, 'eyeoff', 'Hide from profile') + tool('delete', r.id, 'trash', 'Delete'))).join('')}</div>`
        : (pending.length ? '' : `<p class="iph-ps-empty">Recommendations are written by your connections and appear here after you approve them.</p>`);
      if (hidden.length) body += `<details class="iph-rec-hidden"><summary>Hidden from your profile · ${hidden.length}</summary>${hidden.map(r => recItem(r, tool('show', r.id, 'eye', 'Show on profile') + tool('delete', r.id, 'trash', 'Delete'))).join('')}</details>`;
      if ((R.waiting || []).length) body += `<div class="iph-rec-box iph-rec-waitbox"><p class="iph-rec-label">Waiting for a reply · ${R.waiting.length}</p>${R.waiting.map(p => `<div class="iph-ps-entry">${personHtml(p, `<p class="iph-rec-when">${icon('send')}Asked ${esc(recAgo(p.asked))}</p>${p.note ? `<p class="iph-ps-muted">“${esc(p.note)}”</p>` : ''}`)}<button type="button" class="btn btn-outline btn-sm" data-rec-cancel="${esc(p.username)}" data-name="${esc(p.name || '@' + p.username)}">Cancel</button></div>`).join('')}<p class="iph-ps-note">They were notified. Once they write it, it waits here for your approval.</p></div>`;
      if ((R.asked || []).length) body += `<div class="iph-rec-box iph-rec-askbox"><p class="iph-rec-label">Asking you for a recommendation</p>${R.asked.map(p => `<div class="iph-ps-entry">${personHtml(p, p.note ? `<p class="iph-ps-muted">“${esc(p.note)}”</p>` : '')}<div class="iph-rec-acts iph-rec-askacts"><button type="button" class="btn btn-primary btn-sm" data-rec-goto="${esc(p.username)}">Write</button><button type="button" class="btn btn-outline btn-sm" data-rec-decline="${esc(p.username)}" data-name="${esc(p.name || '@' + p.username)}">Decline</button></div></div>`).join('')}<p class="iph-ps-note">If you decline, they are not notified. The request leaves this list.</p></div>`;
      return `<section class="iph-pp-card iph-ps-card" data-ps-section="recommendations">${head(shown.length, `<button type="button" class="iph-ps-icon" data-rec-ask aria-label="Ask for a recommendation" title="Ask for a recommendation">${icon('plus')}</button>`)}${body}<button type="button" class="iph-ps-more" data-rec-ask>${icon('send')}Ask a connection for a recommendation</button></section>`;
    }
    const mine = R.mine;
    body = shown.length ? `<div class="iph-ps-list">${shown.map(r => recItem(r)).join('')}</div>` : '';
    const who = firstName(st.member);
    if (mine) {
      const label = { pending: `Waiting for ${who}’s approval`, shown: 'Shown on this profile', hidden: `Hidden by ${who}` }[mine.status] || '';
      body += `<div class="iph-rec-box"><p class="iph-rec-label">Your recommendation · ${esc(label)}</p><blockquote class="iph-ps-quote">${esc(mine.body)}</blockquote><p class="iph-ps-muted">${esc(recMeta(mine))}</p><div class="iph-rec-acts"><button type="button" class="btn btn-outline btn-sm" data-rec-write>Edit</button><button type="button" class="btn btn-outline btn-sm" data-rec-withdraw>Withdraw</button></div>${mine.status === 'shown' ? `<p class="iph-ps-note">If you edit it, ${esc(who)} approves it again before it shows.</p>` : ''}</div>`;
    } else if (R.canWrite) {
      body += `<div class="iph-rec-box">${R.asked ? `<p class="iph-rec-label">${esc(who)} asked you for a recommendation</p>${R.asked.note ? `<p class="iph-ps-muted">“${esc(R.asked.note)}”</p>` : ''}` : ''}<div class="iph-rec-acts"><button type="button" class="btn btn-${R.asked ? 'primary' : 'outline'} btn-sm iph-rec-writebtn" data-rec-write>${icon('edit')}Write a recommendation</button>${R.asked ? `<button type="button" class="btn btn-outline btn-sm" data-rec-decline="${esc(st.member.username)}" data-name="${esc(st.member.name || '@' + st.member.username)}">Decline request</button>` : ''}</div><p class="iph-ps-note">${esc(who)} reviews it before it appears on their profile.</p></div>`;
    } else if (!shown.length) return '';
    return `<section class="iph-pp-card iph-ps-card" data-ps-section="recommendations">${head(shown.length, '')}${body}${!R.canWrite && !mine ? '<p class="iph-ps-note">Only connections can write recommendations.</p>' : ''}</section>`;
  }
  function recDialogs() {
    if (document.getElementById('iphRecWrite')) return;
    document.body.insertAdjacentHTML('beforeend', `
<dialog class="iph-ps-dlg" id="iphRecWrite" aria-labelledby="iphRecWriteT"><form id="iphRecWriteF" novalidate><div class="iph-ps-mhead"><h2 id="iphRecWriteT">Write a recommendation</h2><button type="button" class="iph-ps-icon" data-rec-close aria-label="Close">${icon('close')}</button></div>
<div class="iph-ps-mbody"><p class="iph-ps-lead" id="iphRecWriteD"></p><div class="iph-ps-fields">
<div class="iph-ps-field full"><label for="iphRecRel">How do you know them? <span class="iph-ps-req" aria-hidden="true">*</span></label><select id="iphRecRel" required><option value="">Select…</option>${REC_REL.map(r => `<option>${r}</option>`).join('')}</select></div>
<div class="iph-ps-field full"><label for="iphRecBody">Recommendation <span class="iph-ps-req" aria-hidden="true">*</span></label><textarea id="iphRecBody" rows="7" maxlength="3000" required placeholder="What was it like to work with them? Mention a project, a skill or a result."></textarea><span class="iph-ps-muted" id="iphRecCount">0 / 3000</span></div>
</div><p class="iph-ps-notice">Your name, photo and job title appear with it. You can edit or withdraw it at any time.</p><p class="iph-ps-err" id="iphRecErr" role="alert" hidden></p></div>
<div class="iph-ps-foot"><button type="button" class="btn btn-outline btn-sm" data-rec-close>Cancel</button><button type="submit" class="btn btn-primary btn-sm" id="iphRecSend">Send recommendation</button></div></form></dialog>
<dialog class="iph-ps-dlg" id="iphRecAsk" aria-labelledby="iphRecAskT"><form id="iphRecAskF" novalidate><div class="iph-ps-mhead"><h2 id="iphRecAskT">Ask for a recommendation</h2><button type="button" class="iph-ps-icon" data-rec-close aria-label="Close">${icon('close')}</button></div>
<div class="iph-ps-mbody"><p class="iph-ps-lead">Choose one of your connections. They get a notification and can write you a recommendation, which you approve before it shows.</p><div class="iph-ps-fields">
<div class="iph-ps-field full"><label id="iphRecWhoL" for="iphRecFind">Connection <span class="iph-ps-req" aria-hidden="true">*</span></label><input type="hidden" id="iphRecWho">
<div class="iph-rp"><div class="iph-rp-search"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="text" id="iphRecFind" placeholder="Find a connection by name, job title or discipline" aria-label="Find a connection" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="iphRecList" aria-autocomplete="list"></div>
<div class="iph-rp-list" id="iphRecList" role="listbox" aria-labelledby="iphRecWhoL"></div></div></div>
<div class="iph-ps-field full"><label for="iphRecNote">Note (optional)</label><textarea id="iphRecNote" rows="3" maxlength="300" placeholder="Hi! Could you write a short recommendation about our work on the substation project?"></textarea></div>
</div><p class="iph-ps-err" id="iphRecAskErr" role="alert" hidden></p></div>
<div class="iph-ps-foot"><button type="button" class="btn btn-outline btn-sm" data-rec-close>Cancel</button><button type="submit" class="btn btn-primary btn-sm" id="iphRecAskSend">Send request</button></div></form></dialog>`);
    const body = document.getElementById('iphRecBody');
    body.addEventListener('input', () => { document.getElementById('iphRecCount').textContent = body.value.length + ' / 3000'; document.getElementById('iphRecErr').hidden = true; });
    document.getElementById('iphRecWriteF').addEventListener('submit', sendRec);
    document.getElementById('iphRecAskF').addEventListener('submit', sendAsk);
  }
  const recUrl = () => '/api/members/' + encodeURIComponent(st.member.username) + '/recommendations';
  function openWrite() {
    if (!st.recs || st.own) return;
    recDialogs();
    const mine = st.recs.mine, who = firstName(st.member);
    document.getElementById('iphRecWriteT').textContent = mine ? 'Edit your recommendation' : 'Recommend ' + who;
    document.getElementById('iphRecWriteD').textContent = `${who} reviews it before it appears on their profile.`;
    document.getElementById('iphRecRel').value = mine ? mine.relationship : '';
    const b = document.getElementById('iphRecBody');
    b.value = mine ? mine.body : '';
    document.getElementById('iphRecCount').textContent = b.value.length + ' / 3000';
    document.getElementById('iphRecSend').textContent = mine ? 'Save and send for approval' : 'Send recommendation';
    document.getElementById('iphRecErr').hidden = true;
    document.getElementById('iphRecWrite').showModal();
    (mine ? b : document.getElementById('iphRecRel')).focus();
  }
  async function sendRec(e) {
    e.preventDefault();
    const err = document.getElementById('iphRecErr'), btn = document.getElementById('iphRecSend');
    const relationship = document.getElementById('iphRecRel').value, body = document.getElementById('iphRecBody').value.trim();
    const show = m => { err.textContent = m; err.hidden = false; };
    if (!relationship) return show('Choose how you know this member.');
    if (body.length < 20) return show('Write at least 20 characters.');
    btn.disabled = true;
    try {
      st.recs = await api('POST', recUrl(), { relationship, body });
      document.getElementById('iphRecWrite').close();
      draw();
      say(`Sent. ${firstName(st.member)} will review it before it shows on their profile.`);
    } catch (x) { show(x.message); } finally { btn.disabled = false; }
  }
  // The connection picker: a search box over a list of your connections (photo, name, job title and discipline), one
  // of which is picked; the username goes into the hidden #iphRecWho that sendAsk reads.
  let pick = { list: [], active: -1 };
  const recIni = p => String(p.name || p.username || '?').replace(/^Engr\.\s+/, '').split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const recPic = p => p.photo && /^(\/api\/avatars\/|data:image\/)/.test(p.photo) ? `<img src="${esc(p.photo)}" alt="">` : esc(recIni(p));
  function drawPick() {
    const box = document.getElementById('iphRecList'), q = document.getElementById('iphRecFind').value.trim().toLowerCase();
    const chosen = document.getElementById('iphRecWho').value;
    const shown = pick.list.filter(p => !q || [p.name, p.username, p.title, p.discipline].join(' ').toLowerCase().includes(q));
    pick.shown = shown;
    if (!pick.list.length) { box.innerHTML = `<div class="iph-rp-empty">${esc(pick.empty || 'You have no connections yet.')}</div>`; return; }
    if (!shown.length) { box.innerHTML = `<div class="iph-rp-empty">No connection matches “${esc(q)}”.</div>`; return; }
    pick.active = Math.min(Math.max(pick.active, 0), shown.length - 1);
    box.innerHTML = shown.map((p, i) => {
      const sub = [p.title, p.discipline].filter(Boolean).join(' · ') || '@' + p.username;
      const tag = p.wrote ? '<span class="iph-rp-tag done">Recommended you</span>' : p.asked ? '<span class="iph-rp-tag">Asked</span>' : '';
      return `<div class="iph-rp-opt${i === pick.active ? ' active' : ''}" role="option" id="iphRecOpt${i}" data-i="${i}" aria-selected="${p.username === chosen}"${p.wrote ? ' aria-disabled="true"' : ''}>
        <span class="iph-rec-av" aria-hidden="true">${recPic(p)}</span><span class="iph-rp-main"><b>${esc(p.name || '@' + p.username)}</b><small>${esc(sub)}</small></span>${tag}
        <span class="iph-rp-check" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg></span></div>`;
    }).join('');
    document.getElementById('iphRecFind').setAttribute('aria-activedescendant', 'iphRecOpt' + pick.active);
  }
  function choosePick(i) {
    const p = pick.shown && pick.shown[i]; if (!p || p.wrote) return;
    document.getElementById('iphRecWho').value = p.username;
    document.getElementById('iphRecAskErr').hidden = true;
    pick.active = i; drawPick();
  }
  function pickSetup() {
    const find = document.getElementById('iphRecFind'), box = document.getElementById('iphRecList');
    if (find.dataset.ready) return; find.dataset.ready = '1';
    find.addEventListener('input', () => { pick.active = 0; drawPick(); });
    find.addEventListener('keydown', e => {
      const n = (pick.shown || []).length; if (!n) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); pick.active = (pick.active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; drawPick();
        box.querySelector('.iph-rp-opt.active')?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') { e.preventDefault(); choosePick(pick.active); }
    });
    box.addEventListener('click', e => { const o = e.target.closest('[data-i]'); if (o) choosePick(+o.dataset.i); });
  }
  async function openAsk() {
    if (!st.own || !st.recs) return;
    recDialogs(); pickSetup();
    const find = document.getElementById('iphRecFind');
    document.getElementById('iphRecAskErr').hidden = true;
    document.getElementById('iphRecNote').value = '';
    document.getElementById('iphRecWho').value = '';
    find.value = ''; pick = { list: [], active: 0, empty: 'Loading your connections…' }; drawPick();
    document.getElementById('iphRecAsk').showModal();
    try {
      const j = await api('GET', '/api/connections');
      const wrote = new Set((st.recs.items || []).map(i => i.author.id)), sent = new Set(st.recs.sent || []);
      // Those who have not written one yet first, by name; those who already recommended you last, greyed out.
      pick.list = (j.connections || []).map(p => ({ ...p, wrote: wrote.has(p.id), asked: sent.has(p.id) }))
        .sort((a, b) => (a.wrote - b.wrote) || String(a.name || a.username).localeCompare(String(b.name || b.username)));
      pick.empty = 'You have no connections yet. Connect with colleagues first, then ask them here.';
      if (pick.list.length && pick.list.every(p => p.wrote)) document.getElementById('iphRecAskErr').hidden = false, document.getElementById('iphRecAskErr').textContent = 'All your connections have already written you a recommendation.';
      drawPick(); find.focus();
    } catch (x) { pick.empty = 'Your connections could not be loaded. Close this and try again.'; drawPick(); }
  }
  async function sendAsk(e) {
    e.preventDefault();
    const err = document.getElementById('iphRecAskErr'), btn = document.getElementById('iphRecAskSend');
    const username = document.getElementById('iphRecWho').value, note = document.getElementById('iphRecNote').value.trim();
    if (!username) { err.textContent = 'Choose a connection to ask.'; err.hidden = false; return; }
    btn.disabled = true;
    try {
      await api('POST', '/api/recommendations/request', { username, note });
      st.recs = await api('GET', recUrl());
      document.getElementById('iphRecAsk').close();
      draw();
      say('Request sent.');
    } catch (x) { err.textContent = x.message; err.hidden = false; } finally { btn.disabled = false; }
  }
  async function recAct(act, id) {
    const d = D();
    if (act === 'delete' || act === 'decline') {
      const yes = d ? await d.confirm(act === 'decline' ? 'It will be deleted and won’t appear on your profile. The writer is not notified.' : 'It will be deleted from your profile. The writer is not notified.', { title: act === 'decline' ? 'Decline this recommendation?' : 'Delete this recommendation?', ok: act === 'decline' ? 'Decline' : 'Delete', tone: 'danger' }) : true;
      if (!yes) return;
    }
    try {
      st.recs = await api('POST', '/api/recommendations/' + encodeURIComponent(id), { action: act === 'decline' ? 'delete' : act });
      draw();
      say({ show: 'Shown on your profile.', hide: 'Hidden from your profile.', delete: 'Recommendation deleted.', decline: 'Recommendation declined.' }[act]);
    } catch (x) { say(x.message); }
  }
  async function withdraw() {
    const d = D();
    const yes = d ? await d.confirm(`Your recommendation will be removed from ${firstName(st.member)}’s profile. You can write a new one later while you are connected.`, { title: 'Withdraw your recommendation?', ok: 'Withdraw', tone: 'danger' }) : true;
    if (!yes) return;
    try { st.recs = await api('DELETE', recUrl()); draw(); say('Recommendation withdrawn.'); } catch (x) { say(x.message); }
  }
  async function cancelAsk(username, name) {
    const d = D();
    const yes = d ? await d.confirm(`${name} will no longer see your request. You can ask again later.`, { title: 'Cancel this request?', ok: 'Cancel request', cancel: 'Keep it', tone: 'danger' }) : true;
    if (!yes) return;
    try { st.recs = await api('DELETE', '/api/recommendations/request', { username }); draw(); say('Request cancelled.'); } catch (x) { say(x.message); }
  }
  async function declineAsk(username, name) {
    const d = D();
    const yes = d ? await d.confirm(`${name} won't be notified. The request leaves your list, and they can ask you again after 30 days.`, { title: 'Decline this request?', ok: 'Decline', cancel: 'Keep it', tone: 'danger' }) : true;
    if (!yes) return;
    try { st.recs = await api('POST', '/api/recommendations/request/decline', { username, view: st.member.username }); draw(); say('Request declined.'); } catch (x) { say(x.message); }
  }
  function openPerson(username, write) {
    if (write) window.__iphRecWrite = username;
    if (typeof window.openProfile === 'function') window.openProfile(username);
  }
  document.addEventListener('click', e => {
    const sh = e.target.closest('[data-ps-share]');
    if (sh && st.member && st.member.username) {
      let origin = location.origin; try { origin = window.top.location.origin; } catch (_) {}
      const url = origin.replace(/^http:\/\/(www\.)?inhinyeroph\.com/, 'https://inhinyeroph.com') + '/' + st.member.username;
      const nav = (() => { try { return window.top.navigator; } catch (_) { return navigator; } })();
      if (nav.share && /Mobi|Android|iPhone|iPad/i.test(nav.userAgent)) { nav.share({ title: (st.member.name || st.member.username) + ' on InhinyeroPH', url }).catch(() => {}); return; }
      (nav.clipboard ? nav.clipboard.writeText(url) : Promise.reject()).then(() => say('Profile link copied: ' + url.replace(/^https?:\/\//, '')), () => { const d = D(); if (d && d.prompt) d.prompt('Copy this profile link:', url, { title: 'Share profile' }); else prompt('Copy this profile link:', url); });
      return;
    }
    const b = e.target.closest('[data-rec-ask],[data-rec-write],[data-rec-withdraw],[data-rec-act],[data-rec-person],[data-rec-goto],[data-rec-cancel],[data-rec-decline],[data-rec-close]');
    if (!b) return;
    if (b.dataset.recClose !== undefined) { const dl = b.closest('dialog'); if (dl) dl.close(); return; }
    if (!st.recs) return;
    if (b.dataset.recAsk !== undefined) openAsk();
    else if (b.dataset.recWrite !== undefined) openWrite();
    else if (b.dataset.recWithdraw !== undefined) withdraw();
    else if (b.dataset.recAct) recAct(b.dataset.recAct, b.dataset.id);
    else if (b.dataset.recPerson) openPerson(b.dataset.recPerson, false);
    else if (b.dataset.recGoto) openPerson(b.dataset.recGoto, true);
    else if (b.dataset.recCancel) cancelAsk(b.dataset.recCancel, b.dataset.name);
    else if (b.dataset.recDecline) declineAsk(b.dataset.recDecline, b.dataset.name);
  });

  // ------------------------------------------------------------------ mount
  // Old cards the sections replace (they come from the sign-up form; signup() shows that data inside the new cards).
  const REPLACES = ['About', 'Experience', 'Education', 'Technical expertise', 'Licenses and certifications'];
  async function mount(opts) {
    const root = document.querySelector('#memberViewBody .iph-pp');
    if (!root) return;
    st.root = root; st.own = !!opts.own; st.member = opts.member || {}; st.ctx = opts; st.data = null; st.recs = null; st.recErr = '';
    addCss();
    const main = root.querySelector('.iph-pp-grid > .iph-pp-col');
    if (!main) return;
    main.querySelectorAll(':scope > .iph-pp-card').forEach(c => { const h = c.querySelector('.iph-pp-h h3'); if (h && REPLACES.includes(h.textContent.trim())) c.remove(); });
    const box = document.createElement('div');
    box.className = 'iph-ps';
    box.innerHTML = '<section class="iph-pp-card"><p class="iph-ps-muted">Loading profile sections…</p></section>';
    main.prepend(box);
    if (st.own) {
      const acts = root.querySelector('.iph-pp-actions');
      if (acts && !acts.querySelector('[data-ps-menu]')) acts.insertAdjacentHTML('afterbegin', `<button class="btn btn-outline btn-sm iph-ps-addbtn" data-ps-menu type="button">${icon('plus')}Add profile section</button>`);
    }
    // Share: the member's own page, inhinyeroph.com/<username> (served by the Worker, see publicProfile).
    const acts2 = root.querySelector('.iph-pp-actions');
    if (acts2 && st.member.username && !acts2.querySelector('[data-ps-share]')) acts2.insertAdjacentHTML('beforeend', `<button class="btn btn-outline btn-sm iph-ps-sharebtn" data-ps-share type="button">${icon('share')}Share profile</button>`);
    const user = st.member.username;
    // Recommendations load beside the sections and redraw their card when they arrive.
    api('GET', '/api/members/' + encodeURIComponent(user) + '/recommendations').then(j => {
      if (st.root !== root) return;
      st.recs = j;
      if (st.data) draw();
      if (!st.own && window.__iphRecWrite === user) { window.__iphRecWrite = ''; if (j.canWrite) openWrite(); }
    }).catch(x => { if (st.root !== root) return; st.recErr = x.message; if (st.data) draw(); });
    try {
      const j = await api('GET', st.own ? '/api/me/sections' : '/api/members/' + encodeURIComponent(user) + '/sections');
      if (st.root !== root) return;
      st.data = Object.assign(blankData(), j.sections || {});
    } catch (x) {
      if (st.root !== root) return;
      st.data = blankData();
      box.innerHTML = `<section class="iph-pp-card"><p class="iph-ps-muted">Profile sections could not be loaded. ${esc(x.message)}</p></section>`;
      return;
    }
    draw();
    if (st.own && window.__iphPsOpenMenu) { window.__iphPsOpenMenu = 0; openMenu(); }
  }

  function addCss() {
    if (document.getElementById('iph-ps-css')) return;
    const css = document.createElement('style');
    css.id = 'iph-ps-css';
    css.textContent = `
.iph-ps{display:grid;gap:16px}.iph-ps[hidden]{display:none}
.iph-ps svg,.iph-ps-dlg svg,.iph-ps-side svg,.iph-ps-addbtn svg,.iph-ps-sharebtn svg{width:18px;height:18px;stroke:currentColor;stroke-width:1.7;fill:none;stroke-linecap:round;stroke-linejoin:round;flex:none}
.iph-ps-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.iph-ps-head h3{display:flex;align-items:center;gap:9px;margin:0;font-size:1.1rem}
.iph-ps-head h3 svg{color:#1e5bd8;width:20px;height:20px}
.iph-ps-count{font-size:11px;font-weight:600;background:#eef3fd;color:#1d3f8f;border-radius:999px;padding:2px 8px}
.iph-ps-icon{display:inline-grid;place-items:center;width:34px;height:34px;border:0;border-radius:9px;background:none;color:#6e6e73;cursor:pointer}
.iph-ps-icon:hover{background:#eef3fd;color:#1e5bd8}
.iph-ps-icon:focus-visible,.iph-ps-more:focus-visible,.iph-ps-row:focus-visible,.iph-ps-check button:focus-visible,.iph-ps-textbtn:focus-visible{outline:2px solid #1e5bd8;outline-offset:2px}
.iph-ps-entry{display:flex;gap:10px;justify-content:space-between;padding:12px 0}
.iph-ps-entry+.iph-ps-entry{border-top:1px solid rgba(29,29,31,.08)}
.iph-ps-content{min-width:0;flex:1}
.iph-ps-content h4{margin:0;font-size:15px;line-height:1.35}
.iph-ps-content p{margin:2px 0;overflow-wrap:anywhere}
.iph-ps-tools{display:flex;gap:2px;align-items:flex-start}
.iph-ps-sub{font-weight:600;color:#1d1d1f;font-size:14px}
.iph-ps-muted{color:#6e6e73;font-size:13px;margin:2px 0}
.iph-ps-text{white-space:pre-line;line-height:1.55;margin-top:6px!important;color:#1d1d1f}
.iph-ps-headline{font-weight:600;font-size:15px;margin:0 0 2px}
.iph-ps-link a{color:#1e5bd8;font-size:13px;font-weight:600;text-decoration:none}.iph-ps-link a:hover{text-decoration:underline}
.iph-ps-priv{display:flex;align-items:center;gap:5px}.iph-ps-priv svg{width:13px;height:13px}
.iph-ps-quote{margin:0 0 8px;padding:2px 0 2px 12px;border-left:3px solid #c9d8f6;white-space:pre-line;line-height:1.55;font-style:italic;color:#1d1d1f}
.iph-ps-timeline .iph-ps-entry{position:relative;padding-left:24px}
.iph-ps-timeline .iph-ps-entry:before{content:'';position:absolute;left:3px;top:17px;width:8px;height:8px;border:2px solid #1e5bd8;border-radius:50%;background:#fff}
.iph-ps-timeline .iph-ps-entry:after{content:'';position:absolute;left:8px;top:32px;bottom:-12px;width:1px;background:rgba(29,29,31,.12)}
.iph-ps-timeline .iph-ps-entry:last-child:after{display:none}
.iph-ps-empty{color:#6e6e73;font-size:13px;margin:4px 0 0}
.iph-ps-signup .iph-ps-content{opacity:.95}
.iph-ps-note{color:#6e6e73;font-size:12px;margin:8px 0 0!important}
.iph-ps-textbtn{border:0;background:none;padding:0;color:#1e5bd8;font:inherit;font-weight:600;cursor:pointer}
.iph-ps-chips{display:flex;flex-wrap:wrap;gap:8px}.iph-ps-chips span{padding:5px 12px;border-radius:999px;background:#eef3fd;color:#1d3f8f;font-size:.9rem}
.iph-ps-more{display:flex;align-items:center;gap:8px;width:100%;margin-top:6px;padding:11px 0 0;border:0;border-top:1px solid rgba(29,29,31,.08);background:none;color:#1e5bd8;font:inherit;font-weight:600;cursor:pointer;text-align:left}
.iph-ps-more:hover{color:#0b3fa8}
.iph-ps-addbtn,.iph-ps-cvbtn,.iph-ps-sharebtn{display:inline-flex;align-items:center;gap:6px}
.iph-ps-addbtn svg,.iph-ps-cvbtn svg,.iph-ps-sharebtn svg{width:16px;height:16px}
.iph-ps-check{display:grid;gap:2px;margin:10px 0 12px}
.iph-ps-check button{display:flex;align-items:center;gap:8px;border:0;background:none;padding:5px 4px;border-radius:7px;font:inherit;font-size:13px;color:#1d1d1f;cursor:pointer;text-align:left}
.iph-ps-check button:hover{background:#f5f7fb}
.iph-ps-check svg{width:16px;height:16px;color:#a1a7b3}.iph-ps-check .done svg{color:#22a447}
.iph-ps-cvbtn{width:100%;justify-content:center}
.iph-ps-dlg{padding:0;border:1px solid #e8e8ed;border-radius:16px;width:min(560px,calc(100% - 24px));max-height:calc(100dvh - 32px);color:#1d1d1f;background:#fff;box-shadow:0 24px 70px rgba(15,23,42,.28)}
.iph-ps-dlg::backdrop{background:rgba(15,23,42,.42);backdrop-filter:blur(2px)}
.iph-ps-dlg form{display:flex;flex-direction:column;max-height:calc(100dvh - 34px)}
.iph-ps-mhead{position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 20px;background:#fff;border-bottom:1px solid #e8e8ed}
.iph-ps-mhead h2{margin:0;font-size:18px}
.iph-ps-mbody{padding:16px 20px 20px;overflow:auto}
.iph-ps-lead{margin:0 0 14px;color:#6e6e73;font-size:13px}
.iph-ps-group{margin:14px 0 4px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#6e6e73}
.iph-ps-row{display:flex;align-items:center;gap:12px;width:100%;padding:11px 6px;border:0;border-bottom:1px solid #f1f1f4;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;border-radius:8px}
.iph-ps-row:last-child{border-bottom:0}.iph-ps-row:hover{background:#f5f7fb}
.iph-ps-row strong{display:block;font-weight:600}.iph-ps-row small{display:block;color:#6e6e73;font-size:12px;margin-top:1px}
.iph-ps-sym{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:#eef3fd;color:#1e5bd8;flex:none}
.iph-ps-plus{margin-left:auto;color:#1e5bd8}
.iph-ps-fields{display:grid;grid-template-columns:1fr 1fr;gap:12px 14px}
.iph-ps-field{display:flex;flex-direction:column;gap:5px;min-width:0}.iph-ps-field.full{grid-column:1/-1}
.iph-ps-field label{font-size:13px;font-weight:600}.iph-ps-req{color:#c2414c}
.iph-ps-field input,.iph-ps-field select,.iph-ps-field textarea{width:100%;box-sizing:border-box;min-height:40px;padding:9px 11px;border:1px solid #d2d2d7;border-radius:10px;background:#fff;color:#1d1d1f;font:inherit;font-size:14px}
.iph-ps-field textarea{resize:vertical;min-height:96px;line-height:1.5}
.iph-ps-field input:focus,.iph-ps-field select:focus,.iph-ps-field textarea:focus{outline:none;border-color:#1e5bd8;box-shadow:0 0 0 3px rgba(30,91,216,.15)}
.iph-ps-notice{margin:14px 0 0;padding:10px 12px;border-radius:10px;background:#f1f6fd;color:#2c4f7c;font-size:12px}
.iph-ps-err{margin:12px 0 0;padding:10px 12px;border-radius:10px;background:#fdecec;color:#b42318;font-size:13px}
.iph-ps-foot{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;padding:12px 20px;border-top:1px solid #e8e8ed;background:#fff}
.iph-ps-foot [hidden]{display:none!important}
.iph-rec-who{display:flex;gap:10px;align-items:flex-start;margin-top:4px}
.iph-rec-av{flex:none;width:40px;height:40px;border-radius:50%;background:#e9eef8;color:#1d3f8f;display:grid;place-items:center;font-weight:700;font-size:14px;overflow:hidden}
.iph-rec-av img{width:100%;height:100%;object-fit:cover}
.iph-rp{border:1px solid #d2d2d7;border-radius:12px;background:#fff;overflow:hidden}
.iph-rp:focus-within{border-color:#5d6bc9;box-shadow:0 0 0 3px rgba(93,107,201,.15)}
.iph-rp-search{display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid #ececf2;color:#8a86a0}
/* A plain text box, not type=search and without the word "search": the site theme restyles search boxes. */
#iphRecFind,#iphRecFind:focus,#iphRecFind:focus-visible{flex:1;min-height:42px;border:0!important;border-radius:0!important;box-shadow:none!important;outline:none!important;padding:0!important;background:transparent!important}
.iph-rp-list{max-height:248px;overflow-y:auto;padding:4px}
.iph-rp-opt{display:flex;align-items:center;gap:12px;padding:8px 10px;border-radius:10px;cursor:pointer;border:1px solid transparent}
.iph-rp-opt.active{background:#f4f2fb}
.iph-rp-opt[aria-selected="true"]{background:#eef0fb;border-color:#c9cff2}
.iph-rp-opt[aria-disabled="true"]{opacity:.55;cursor:default}
.iph-rp-opt .iph-rec-av{width:38px;height:38px;font-size:13px;background:#eceefb;color:#4f5cc0}
.iph-rp-main{flex:1;min-width:0;display:flex;flex-direction:column}
.iph-rp-main b{font-weight:600;font-size:14px;color:#2d2a3e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iph-rp-main small{font-size:12.5px;color:#7d7892;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iph-rp-tag{flex:none;font-size:11px;font-weight:600;color:#7d7892;background:#f1f0f5;border-radius:999px;padding:3px 9px}
.iph-rp-tag.done{color:#1d7d3a;background:#e8f5ec}
.iph-rp-check{flex:none;width:22px;height:22px;border-radius:50%;border:1.5px solid #d2d2d7;display:grid;place-items:center;color:transparent}
.iph-rp-opt[aria-selected="true"] .iph-rp-check{background:#5d6bc9;border-color:#5d6bc9;color:#fff}
.iph-rp-opt[aria-disabled="true"] .iph-rp-check{visibility:hidden}
.iph-rp-empty{padding:18px 12px;text-align:center;color:#7d7892;font-size:13px}
.iph-rec-name{border:0;background:none;padding:0;font:inherit;font-weight:600;color:#1d1d1f;cursor:pointer;text-align:left}
.iph-rec-name:hover{color:#1e5bd8;text-decoration:underline}
.iph-rec-box{margin:8px 0 4px;padding:12px 14px;border-radius:12px;background:#f6f8fc;border:1px solid #e6ebf5}
.iph-rec-waitbox{background:#f7f6fc;border-color:#e6e3f3}
.iph-rec-askbox .iph-ps-entry{align-items:center}
.iph-rec-askacts{margin:0;flex:none;flex-wrap:nowrap}
.iph-rec-waitbox .iph-ps-entry{align-items:center}
.iph-rec-when{display:flex;align-items:center;gap:5px;margin:2px 0 0;font-size:12.5px;color:#6c63a8}
.iph-rec-when svg{width:13px;height:13px}
.iph-rec-box .iph-ps-entry{align-items:center}
.iph-rec-label{margin:0 0 6px!important;font-size:12px;font-weight:700;letter-spacing:.02em;color:#1d3f8f}
.iph-rec-acts{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 6px}
.iph-rec-writebtn{display:inline-flex;align-items:center;gap:6px}.iph-rec-writebtn svg{width:16px;height:16px}
.iph-rec-hidden{margin-top:8px;border-top:1px solid rgba(29,29,31,.08);padding-top:8px}
.iph-rec-hidden summary{cursor:pointer;color:#6e6e73;font-size:13px;font-weight:600}
@media (max-width:600px){.iph-ps-fields{grid-template-columns:1fr}.iph-ps-mhead,.iph-ps-mbody,.iph-ps-foot{padding-left:16px;padding-right:16px}.iph-ps-foot button{flex:1 1 auto}}
@media print{.iph-ps-tools,.iph-ps-more,.iph-ps-head .iph-ps-icon{display:none!important}}`;
    document.head.appendChild(css);
  }

  window.IPH_SECTIONS = { mount, openMenu, SECTIONS };
  // The profile page may have been drawn before this file loaded: mount it now.
  if (window.__iphPsArgs && document.querySelector('#memberViewBody .iph-pp') && !document.querySelector('#memberViewBody .iph-ps')) mount(window.__iphPsArgs);
})();
