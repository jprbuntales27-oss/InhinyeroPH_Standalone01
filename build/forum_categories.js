/* ---------- FORUM CATEGORIES (build/forum_categories.js, inserted into the Forum page by build/patches.py) ----------
   Every discussion sits in a category (a forum: Electrical Engineering, Testing and Commissioning...) and one of its
   sub-categories (t.forum, t.sub). Categories are grouped under lettered headings (A. Student, B. Engineering Design...).
     - The server's list (worker FORUM_TREE, sent with /api/forum) replaces the built-in copy once it arrives.
     - The board index (F.cats) is the Forum's front page: every category and sub-category with topic and post
       counts and the last post. All discussions are at /forums-all.
     - A category page (F.forum, F.sub) has a sub-category bar with counts, and its own address:
       /forums (board index), /forums-all, /forums-electrical, /forums-electrical-cable-and-cable-tray-sizing.
     - Posting picks a category and a sub-category; moderators can move a discussion (POST .../move). */
function iphSyncCategories(list){
  if(!Array.isArray(list)||!list.length)return;
  const next=list.map(c=>({id:c.id,raw:c.name,name:(c.letter?c.letter+'. ':'')+c.name,notice:c.notice,forums:c.forums.map(f=>({id:f.id,name:f.name,desc:f.desc,locked:!!f.locked,subs:[...f.subs]}))}));
  CATEGORIES.splice(0,CATEGORIES.length,...next);
  FORUMS.splice(0,FORUMS.length,...CATEGORIES.flatMap(c=>c.forums.map(f=>({...f,cat:c}))));
}
const iphSlug=s=>String(s||'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
// Topic counts by category and by category + sub-category, and each category's newest discussion.
function iphCounts(list=allThreads()){
  const forum={},sub={},latest={},group={};
  for(const t of list){
    forum[t.forum]=(forum[t.forum]||0)+1;sub[t.forum+'|'+t.sub]=(sub[t.forum+'|'+t.sub]||0)+1;
    if(!latest[t.forum]||t.last>latest[t.forum].last)latest[t.forum]=t;
    const c=forumOf(t.forum)?.cat;if(c)group[c.id]=(group[c.id]||0)+1;
  }
  return {forum,sub,latest,group};
}
const iphTopics=n=>n+' '+(n===1?'topic':'topics');

/* Addresses. The Forum page runs in a frame; the site's address bar is the parent's (build/static/route.js). */
function iphForumPath(){
  if(F.cats)return 'forums';
  if(!F.forum)return 'forums-all';
  return 'forums-'+F.forum+(F.sub?'-'+iphSlug(F.sub):'');
}
// '' or 'categories' (the board index), 'all' (all discussions), 'electrical', 'electrical-cable-and-cable-tray-sizing'. False if unknown.
function iphApplyStart(start){
  start=String(start||'');
  if(!start||start==='categories'){Object.assign(F,{cats:true,forum:'',sub:''});return true}
  if(start==='all'){Object.assign(F,{cats:false,forum:'',sub:''});return true}
  const i=start.indexOf('-'),id=i<0?start:start.slice(0,i),rest=i<0?'':start.slice(i+1),f=forumOf(id);
  if(!f)return false;
  const s=rest?f.subs.find(x=>iphSlug(x)===rest):'';
  Object.assign(F,{cats:false,forum:f.id,sub:s||'',group:'',view:'all',shown:PAGE});openId=null;return true;
}
function iphSyncAddress(){
  if(openId)return;
  try{
    const fr=window.frameElement,R=parent.IPH_ROUTE;if(!fr||fr.hidden||!R)return;
    const now=R.hash||'';if(now!=='#forums'&&!now.startsWith('#forums-'))return;
    const want='#'+iphForumPath();if(now!==want)parent.history.pushState({page:'forums'},'',want);
  }catch(_){}
}
// Back / Forward and links to /forums-...: the site sends the start of the address to this frame.
window.addEventListener('message',e=>{if(e.source===parent&&e.data?.iph==='show'&&typeof e.data.start==='string'){iphApplyStart(e.data.start)}});

/* Side menu: lettered groups with counts; a group with one category lists its sub-categories, and the open
   category of a larger group lists its own. */
function iphCatNav(all){
  const n=iphCounts(all),sb=(f,s)=>`<button class="iph-sub" aria-current="${F.forum===f.id&&F.sub===s}" data-forum="${f.id}" data-sub="${esc(s)}" type="button">${esc(s)}<span class="n">${n.sub[f.id+'|'+s]||0}</span></button>`;
  return `<button class="iph-catidx" type="button" data-act="cats" aria-current="${!!F.cats&&!openId}">${icon('grid')}Board index</button>`+CATEGORIES.map(c=>{
    const one=c.forums.length===1,open=c.forums.some(f=>f.id===F.forum);
    const inner=one?`<button aria-current="${F.forum===c.forums[0].id&&!F.sub}" data-forum="${c.forums[0].id}" data-sub="" type="button"><b>All in ${esc(c.forums[0].name)}</b><span class="n">${n.forum[c.forums[0].id]||0}</span></button>`+c.forums[0].subs.map(s=>sb(c.forums[0],s)).join('')
      :c.forums.map(f=>`<button aria-current="${F.forum===f.id&&!F.sub}" data-forum="${f.id}" data-sub="" type="button">${esc(f.name)}<span class="n">${n.forum[f.id]||0}</span></button>${F.forum===f.id?`<div class="iph-subnav">${f.subs.map(s=>sb(f,s)).join('')}</div>`:''}`).join('');
    return `<details class="cat" ${open?'open':''}><summary><span>${esc(c.name)}</span><span class="iph-cn">${n.group[c.id]||0}</span></summary><div class="snav">${inner}</div></details>`;
  }).join('');
}

/* The board index: the Forum's front page (/forums), laid out like a classic message board. Each lettered group is a
   bar with Topics, Posts and Last post columns; a group of several categories has a row per category with its
   sub-categories listed under it, and a group of one category has a row per sub-category. Groups fold up (+/−),
   and the choice is kept on this device. */
const IPH_FORUM_DESC={
  electrical:'Power distribution, load lists, sizing, studies, protection and earthing.',
  electronics:'Circuits, power electronics, embedded systems, PCB design and repair.',
  communications:'Telecom, fiber optics, wireless and RF, microwave links and networks.',
  mechanical:'HVAC, rotating equipment, pumps and compressors, sizing and installation.',
  plumbing:'Domestic water, drainage and sanitary systems, pumps and calculations.',
  fire:'Fire fighting, sprinklers, fire pumps and water networks, suppression and detection.',
  piping:'Piping design, stress analysis, supports, pipelines and materials.',
  process:'Process design, PFDs and P&IDs, equipment, hydraulics and process safety.',
  ic:'Instruments, PLC and SCADA, DCS, control philosophy and instrument sizing.',
  bms:'Building management, ELV communication, fire alarm, CCTV, access control and cabling.',
  civil:'Site works, foundations, concrete and steel structures, BIM and coordination.',
  architectural:'Architectural design, building codes and permits, space planning and finishes.',
  cp:'Corrosion, impressed current and sacrificial anode systems, CP design.'};
// The server's description wins; this built-in copy shows until /api/forum answers.
const iphDesc=f=>f.desc!==undefined?f.desc:IPH_FORUM_DESC[f.id]||'';
const iphWhen=d=>new Date(d).toLocaleString('en',{weekday:'short',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
function iphBoardStats(list){
  const st={},add=(k,t)=>{const o=st[k]||(st[k]={topics:0,posts:0,last:null});o.topics++;o.posts+=1+t.replies.length;
    const r=t.replies.reduce((m,x)=>!m||x.date>m.date?x:m,null),when=r?r.date:t.created;
    if(!o.last||when>o.last.when)o.last={t,when,by:r?r.author:t.author,reply:!!r}};
  for(const t of list){add('f|'+t.forum,t);add('s|'+t.forum+'|'+t.sub,t);const c=forumOf(t.forum)?.cat;if(c)add('c|'+c.id,t)}
  return k=>st[k]||{topics:0,posts:0,last:null};
}
const IPH_FOLD_KEY='iph-board-folded';
const iphFolded=()=>{try{return JSON.parse(localStorage.getItem(IPH_FOLD_KEY))||[]}catch(_){return []}};
const IPH_ROW_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 7.5h8M8 10.5h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
/* One board row: icon, title, description, sub-category links, Topics, Posts and Last post. */
const iphBLast=o=>{if(!o.last)return '<span class="iph-bnone">No posts yet</span>';const m=member(o.last.by);
    return `<button class="iph-blast-t" data-open="${o.last.t.id}" type="button" title="${esc(o.last.t.title)}">${o.last.reply?'Re: ':''}${esc(o.last.t.title)}</button><span>by <b>${esc(m.name||'Former member')}</b></span><span>${esc(iphWhen(o.last.when))}</span>`};
const iphBNums=o=>`<div class="iph-bnum">${o.topics.toLocaleString('en')}</div><div class="iph-bnum">${o.posts.toLocaleString('en')}</div>`;
const iphBSmall=o=>`<span class="iph-bsmall">${iphTopics(o.topics)} · ${o.posts} ${o.posts===1?'post':'posts'}</span>`;
const iphBRow=(title,attrs,desc,subs,o,locked)=>`<div class="iph-brow" role="row"><div class="iph-bmain" role="cell"><span class="iph-bico${o.topics?'':' iph-bzero'}">${IPH_ROW_ICON}</span><div class="iph-btext">
      <button class="iph-btitle" ${attrs} type="button">${esc(title)}</button>${locked?'<span class="iph-locked" title="Only moderators start discussions here">Locked</span>':''}${desc?`<p class="iph-bdesc">${esc(desc)}</p>`:''}${subs}${iphBSmall(o)}</div></div>
    ${iphBNums(o)}<div class="iph-blast" role="cell">${iphBLast(o)}</div></div>`;
function iphRenderIndex(){
  const all=allThreads(),stat=iphBoardStats(all),q=(iphRenderIndex.q||'').trim().toLowerCase(),folded=new Set(q?[]:iphFolded());
  const hit=(...s)=>!q||s.join(' ').toLowerCase().includes(q);
  const sections=CATEGORIES.map(c=>{
    let rows;
    if(c.forums.length===1){const f=c.forums[0];
      rows=f.subs.filter(s=>hit(c.name,f.name,s)).map(s=>iphBRow(s,`data-forum="${f.id}" data-sub="${esc(s)}"`,'','',stat('s|'+f.id+'|'+s),f.locked)).join('');
    }else rows=c.forums.filter(f=>hit(c.name,f.name,iphDesc(f),...f.subs)).map(f=>iphBRow(f.name,`data-forum="${f.id}" data-sub=""`,iphDesc(f),
      `<div class="iph-bsubs"><b>Sub-categories:</b> ${f.subs.map(s=>`<button data-forum="${f.id}" data-sub="${esc(s)}" type="button">${esc(s)}</button>`).join(', ')}</div>`,stat('f|'+f.id),f.locked)).join('');
    if(!rows)return '';
    const shut=folded.has(c.id),one=c.forums.length===1;
    return `<section class="iph-board${shut?' folded':''}" role="table" aria-label="${esc(c.name)}"><div class="iph-bhead" role="row">
      <div role="columnheader">${one?`<button class="iph-bhead-t" data-forum="${c.forums[0].id}" data-sub="" type="button">${esc(c.name)}</button>`:esc(c.name)}</div>
      <div role="columnheader">Topics</div><div role="columnheader">Posts</div><div role="columnheader">Last post</div>
      <button class="iph-bfold" data-fold="${c.id}" type="button" aria-expanded="${!shut}" aria-label="${shut?'Show':'Hide'} ${esc(c.name)}">${shut?'+':'−'}</button></div>
      ${c.notice?`<p class="iph-bnotice">${esc(c.notice)}</p>`:''}<div class="iph-brows">${rows}</div></section>`;
  }).join('');
  const posts=all.reduce((s,t)=>s+1+t.replies.length,0),subTotal=FORUMS.reduce((s,f)=>s+f.subs.length,0);
  $('#center').innerHTML=`<div class="center-head"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><h2 style="font-size:19px;margin:0">Board index</h2></div><button aria-label="Show or hide forum navigation" class="icon-btn" data-act="toggleLeft" type="button">${icon('side')}</button></div></div>
  <div class="tools"><label class="search-big">${icon('search')}<input aria-label="Find a category" autocomplete="off" id="iphCatQ" placeholder="Find a category or sub-category, e.g. cable sizing, P6, board exam" type="search" value="${esc(iphRenderIndex.q||'')}"/></label>
  <div class="tool-row"><button class="btn btn-primary" data-act="ask" type="button">${icon('plus')}Ask a Question</button><button class="btn btn-outline" data-act="browse" type="button">${icon('list')}All discussions</button>${canModerate()&&forumLive?'<button class="btn btn-outline" data-act="modhub" type="button">Moderation</button>':''}</div></div>
  <div class="iph-catindex">${sections||`<div class="empty"><strong>No category matches “${esc(q)}”.</strong>Try another word, or search the discussions instead.</div>`}
  <p class="iph-bstats"><b>Statistics:</b> Total topics ${all.length.toLocaleString('en')} · Total posts ${posts.toLocaleString('en')} · ${FORUMS.length} categories · ${subTotal} sub-categories</p></div>`;
  const i=$('#iphCatQ');i.addEventListener('input',()=>{iphRenderIndex.q=i.value;const p=i.selectionStart;iphRenderIndex();const j=$('#iphCatQ');j.focus();j.setSelectionRange(p,p)});
  $('#center').querySelectorAll('[data-fold]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();
    const k=b.dataset.fold,set=new Set(iphFolded());set.has(k)?set.delete(k):set.add(k);
    try{localStorage.setItem(IPH_FOLD_KEY,JSON.stringify([...set]))}catch(_){}
    const sec=b.closest('.iph-board'),shut=set.has(k);sec.classList.toggle('folded',shut);b.textContent=shut?'+':'−';b.setAttribute('aria-expanded',String(!shut));
    b.setAttribute('aria-label',(shut?'Show ':'Hide ')+sec.getAttribute('aria-label'))}));
}

/* A category page: its title, where it sits, and its sub-categories with counts. */
function iphListTitle(viewName){const f=F.forum&&forumOf(F.forum);return esc(f?F.sub||f.name:viewName)}
function iphCatPath(){
  const f=F.forum&&forumOf(F.forum);if(!f)return '';
  return `<div class="iph-catpath"><button class="link" data-act="cats" type="button">Board index</button> › ${esc(f.cat.name)}${F.sub?` › <button class="link" data-forum="${f.id}" data-sub="" type="button">${esc(f.name)}</button>`:''}</div>`;
}
/* A category page: its sub-category index (the same board rows: Topics, Posts, Last post) above its discussions.
   A sub-category page keeps the quick bar of sub-categories instead. */
function iphSubBar(){
  const f=F.forum&&forumOf(F.forum);if(!f)return '';
  const head=`<div class="iph-cathead"><h2>${esc(F.sub||f.name)}</h2>${iphCatPath()}${!F.sub&&iphDesc(f)?`<p class="iph-cathint">${esc(iphDesc(f))}</p>`:''}</div>`;
  if(!F.sub){
    const stat=iphBoardStats(allThreads());
    const rows=f.subs.map(s=>iphBRow(s,`data-forum="${f.id}" data-sub="${esc(s)}"`,'','',stat('s|'+f.id+'|'+s),false)).join('');
    return head+`<div class="iph-catindex iph-subindex"><section class="iph-board" role="table" aria-label="Sub-categories of ${esc(f.name)}"><div class="iph-bhead" role="row">
      <div role="columnheader">Sub-categories${f.locked?' <span class="iph-locked">Locked</span>':''}</div><div role="columnheader">Topics</div><div role="columnheader">Posts</div><div role="columnheader">Last post</div><span></span></div>
      <div class="iph-brows">${rows}</div></section><h3 class="iph-subindex-h">Discussions in ${esc(f.name)}</h3></div>`;
  }
  const n=iphCounts();
  return head+`<div class="iph-subbar" role="group" aria-label="Sub-categories of ${esc(f.name)}"><button aria-pressed="false" data-forum="${f.id}" data-sub="" type="button">All<span>${n.forum[f.id]||0}</span></button>${f.subs.map(s=>`<button aria-pressed="${F.sub===s}" data-forum="${f.id}" data-sub="${esc(s)}" type="button">${esc(s)}<span>${n.sub[f.id+'|'+s]||0}</span></button>`).join('')}</div>`;
}

/* Category and sub-category fields, for asking and for moving a discussion. */
function iphPlaceFields(forum,sub){
  return `<div class="grid2"><div class="fld"><label for="aCat">Category *</label><select id="aCat" required><option value="">Choose…</option>${CATEGORIES.filter(c=>c.forums.length).map(c=>{const o=(f,label)=>{const shut=f.locked&&!canModerate();return `<option value="${f.id}" ${f.id===forum&&!shut?'selected':''} ${shut?'disabled':''}>${esc(label)}${f.locked?' (locked)':''}</option>`};
      return c.forums.length===1?o(c.forums[0],c.name):`<optgroup label="${esc(c.name)}">${c.forums.map(f=>o(f,f.name)).join('')}</optgroup>`}).join('')}</select></div>
   <div class="fld" id="aSubFld"><label for="aSub">Sub-category *</label><select id="aSub" required></select></div></div>`;
}
function iphPlaceWire(sub){
  const fill=keep=>{const f=forumOf($('#aCat').value);$('#aSub').disabled=!f;
    $('#aSub').innerHTML=f?'<option value="">Choose…</option>'+f.subs.map(s=>`<option ${s===keep?'selected':''}>${esc(s)}</option>`).join(''):'<option value="">Choose a category first</option>'};
  fill(sub);$('#aCat').addEventListener('change',()=>fill(''));
}
function iphPlaceProblem(){return !forumOf($('#aCat').value)?'Choose a category.':!$('#aSub').value?'Choose a sub-category.':''}

/* Moderators: move a discussion to another category or sub-category. */
function iphOpenMove(id){
  const t=allThreads().find(x=>x.id===id);if(!t||!canModerate())return;
  openModal('Move discussion','MODERATOR',`<form class="form" id="moveForm" novalidate><p class="hint" style="margin-top:0">${esc(t.title)}</p>${iphPlaceFields(t.forum,t.sub)}
   <div class="hint">The discussion keeps its replies, votes and address. Its card in the home feed moves with it.</div>
   <p class="err" hidden id="moveErr" role="alert"></p>
   <div class="form-actions"><button class="btn btn-primary" type="submit">Move</button><button class="btn btn-outline" id="moveCancel" type="button">Cancel</button></div></form>`);
  iphPlaceWire(t.sub);
  $('#moveCancel').addEventListener('click',closeModal);
  $('#moveForm').addEventListener('submit',e=>{e.preventDefault();const er=$('#moveErr'),p=iphPlaceProblem();
    if(p){er.textContent=p;er.hidden=false;return}
    const forum=$('#aCat').value,sub=$('#aSub').value,btn=e.target.querySelector('[type=submit]');
    if(forum===t.forum&&sub===t.sub){er.textContent='The discussion is already there.';er.hidden=false;return}
    btn.disabled=true;er.hidden=true;
    forumMutate('POST','/api/forum/threads/'+encodeURIComponent(id)+'/move',{forum,sub}).then(()=>{closeModal();renderCenter();toast('Moved to '+forumOf(forum).name+' › '+sub+'.')})
      .catch(x=>{btn.disabled=false;er.textContent=x.message;er.hidden=false})});
}
