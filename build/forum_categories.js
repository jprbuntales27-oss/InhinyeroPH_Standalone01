/* ---------- FORUM CATEGORIES (build/forum_categories.js, inserted into the Forum page by build/patches.py) ----------
   Every discussion sits in a category (a forum: Electrical Engineering, Testing and Commissioning...) and one of its
   sub-categories (t.forum, t.sub). Categories are grouped under lettered headings (A. Student, B. Engineering Design...).
     - The server's list (worker FORUM_TREE, sent with /api/forum) replaces the built-in copy once it arrives.
     - "Browse Categories" (F.cats) is an index of every category and sub-category with topic counts.
     - A category page (F.forum, F.sub) has a sub-category bar with counts, and its own address:
       /forums-categories, /forums-electrical, /forums-electrical-cable-and-cable-tray-sizing.
     - Posting picks a category and a sub-category; moderators can move a discussion (POST .../move). */
function iphSyncCategories(list){
  if(!Array.isArray(list)||!list.length)return;
  const next=list.map(c=>({id:c.id,name:(c.letter?c.letter+'. ':'')+c.name,notice:c.notice,forums:c.forums.map(f=>({id:f.id,name:f.name,subs:[...f.subs]}))}));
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
  if(F.cats)return 'forums-categories';
  if(!F.forum)return 'forums';
  return 'forums-'+F.forum+(F.sub?'-'+iphSlug(F.sub):'');
}
// '' (all discussions), 'categories', 'electrical', 'electrical-cable-and-cable-tray-sizing'. False if unknown.
function iphApplyStart(start){
  start=String(start||'');
  if(start==='categories'){Object.assign(F,{cats:true});return true}
  if(!start){Object.assign(F,{cats:false,forum:'',sub:''});return true}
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
  return `<button class="iph-catidx" type="button" data-act="cats" aria-current="${!!F.cats&&!openId}">${icon('grid')}Browse all categories</button>`+CATEGORIES.map(c=>{
    const one=c.forums.length===1,open=c.forums.some(f=>f.id===F.forum);
    const inner=one?`<button aria-current="${F.forum===c.forums[0].id&&!F.sub}" data-forum="${c.forums[0].id}" data-sub="" type="button"><b>All in ${esc(c.forums[0].name)}</b><span class="n">${n.forum[c.forums[0].id]||0}</span></button>`+c.forums[0].subs.map(s=>sb(c.forums[0],s)).join('')
      :c.forums.map(f=>`<button aria-current="${F.forum===f.id&&!F.sub}" data-forum="${f.id}" data-sub="" type="button">${esc(f.name)}<span class="n">${n.forum[f.id]||0}</span></button>${F.forum===f.id?`<div class="iph-subnav">${f.subs.map(s=>sb(f,s)).join('')}</div>`:''}`).join('');
    return `<details class="cat" ${open?'open':''}><summary><span>${esc(c.name)}</span><span class="iph-cn">${n.group[c.id]||0}</span></summary><div class="snav">${inner}</div></details>`;
  }).join('');
}

/* The category index (Browse Categories). */
function iphRenderIndex(){
  const all=allThreads(),n=iphCounts(all),q=(iphRenderIndex.q||'').trim().toLowerCase();
  const hit=(...s)=>!q||s.join(' ').toLowerCase().includes(q);
  const sections=CATEGORIES.map(c=>{
    const cards=c.forums.map(f=>{
      const subs=f.subs.filter(s=>hit(c.name,f.name,s));if(!subs.length)return '';
      const lt=n.latest[f.id];
      return `<article class="iph-catcard"><div class="iph-catcard-head"><button class="iph-catcard-title" data-forum="${f.id}" data-sub="" type="button">${esc(f.name)}</button><span class="iph-catcount">${iphTopics(n.forum[f.id]||0)}</span></div>
        <div class="iph-catsubs">${subs.map(s=>{const k=n.sub[f.id+'|'+s]||0;return `<button data-forum="${f.id}" data-sub="${esc(s)}" type="button" class="${k?'':'zero'}">${esc(s)}<span>${k}</span></button>`}).join('')}</div>
        ${lt?`<button class="iph-catlatest" data-open="${lt.id}" type="button"><small>Latest</small> ${esc(lt.title)} <small>· ${ago(lt.last)}</small></button>`:''}</article>`}).join('');
    return cards?`<section class="iph-catsec"><h3>${esc(c.name)}<span>${iphTopics(n.group[c.id]||0)}</span></h3>${c.notice?`<p class="notice warn">${esc(c.notice)}</p>`:''}<div class="iph-catcards">${cards}</div></section>`:'';
  }).join('');
  const subTotal=FORUMS.reduce((s,f)=>s+f.subs.length,0);
  $('#center').innerHTML=`<div class="center-head"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><h2 style="font-size:19px;margin:0">Forum Categories</h2></div><button aria-label="Show or hide forum navigation" class="icon-btn" data-act="toggleLeft" type="button">${icon('side')}</button></div></div>
  <div class="tools"><label class="search-big">${icon('search')}<input aria-label="Find a category" autocomplete="off" id="iphCatQ" placeholder="Find a category or sub-category, e.g. cable sizing, P6, board exam" type="search" value="${esc(iphRenderIndex.q||'')}"/></label>
  <div class="tool-row"><button class="btn btn-primary" data-act="ask" type="button">${icon('plus')}Ask a Question</button><button aria-pressed="true" class="btn btn-outline" data-act="browse" type="button">Back to discussions</button></div></div>
  <div class="iph-cathead"><h2>Forum Categories</h2><p class="iph-cathint">${FORUMS.length} categories · ${subTotal} sub-categories · ${iphTopics(all.length)}. Choose one to see only its discussions.</p></div>
  <div class="iph-catindex">${sections||`<div class="empty"><strong>No category matches “${esc(q)}”.</strong>Try another word, or search the discussions instead.</div>`}</div>`;
  const i=$('#iphCatQ');i.addEventListener('input',()=>{iphRenderIndex.q=i.value;const p=i.selectionStart;iphRenderIndex();const j=$('#iphCatQ');j.focus();j.setSelectionRange(p,p)});
}

/* A category page: its title, where it sits, and its sub-categories with counts. */
function iphListTitle(viewName){const f=F.forum&&forumOf(F.forum);return esc(f?F.sub||f.name:viewName)}
function iphCatPath(){
  const f=F.forum&&forumOf(F.forum);if(!f)return '';
  return `<div class="iph-catpath"><button class="link" data-act="cats" type="button">Forum Categories</button> › ${esc(f.cat.name)}${F.sub?` › <button class="link" data-forum="${f.id}" data-sub="" type="button">${esc(f.name)}</button>`:''}</div>`;
}
function iphSubBar(){
  const f=F.forum&&forumOf(F.forum);if(!f)return '';
  const n=iphCounts();
  return `<div class="iph-cathead"><h2>${esc(F.sub||f.name)}</h2>${iphCatPath()}</div><div class="iph-subbar" role="group" aria-label="Sub-categories of ${esc(f.name)}"><button aria-pressed="${!F.sub}" data-forum="${f.id}" data-sub="" type="button">All<span>${n.forum[f.id]||0}</span></button>${f.subs.map(s=>`<button aria-pressed="${F.sub===s}" data-forum="${f.id}" data-sub="${esc(s)}" type="button">${esc(s)}<span>${n.sub[f.id+'|'+s]||0}</span></button>`).join('')}</div>`;
}

/* Category and sub-category fields, for asking and for moving a discussion. */
function iphPlaceFields(forum,sub){
  return `<div class="grid2"><div class="fld"><label for="aCat">Category *</label><select id="aCat" required><option value="">Choose…</option>${CATEGORIES.map(c=>c.forums.length===1
      ?`<option value="${c.forums[0].id}" ${c.forums[0].id===forum?'selected':''}>${esc(c.name)}</option>`
      :`<optgroup label="${esc(c.name)}">${c.forums.map(f=>`<option value="${f.id}" ${f.id===forum?'selected':''}>${esc(f.name)}</option>`).join('')}</optgroup>`).join('')}</select></div>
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
