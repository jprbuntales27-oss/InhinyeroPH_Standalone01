/* ---------- FORUM MODERATION (build/forum_moderation.js, inserted into the Forum page by build/patches.py) ----------
   Admins and moderators maintain the whole board. The server checks every change (worker: boardOp, bulkThreads,
   pinThread, retitleThread) and writes it to the moderation log.
     - Moderation (board index, or the account menu): Board (groups, categories, sub-categories: add, edit,
       reorder, lock, delete), Flagged content (the reports queue), and Log.
     - A discussion: Pin / Unpin and Rename, next to Move, Close and Delete.
     - A discussion list: Select discussions, then pin, unpin, close, reopen, move or delete them together.
     - Pinned discussions are listed first. In a locked category only moderators start discussions. */
const iphIsMod=()=>canModerate()&&forumLive;

/* Pinned first (not while searching), and a "Pinned" label in the list. */
function iphPinnedFirst(list){if(F.q.trim())return list;const p=list.filter(t=>t.pinned).sort((a,b)=>b.pinned-a.pinned);return p.length?[...p,...list.filter(t=>!t.pinned)]:list}
const iphPinTag=t=>t.pinned?'<span class="iph-pin">Pinned</span>':'';

/* Selecting discussions in a list. */
const iphSel=new Set();iphSel.on=false;
function iphBulkBar(){
  if(!iphIsMod())return '';
  if(!iphSel.on)return `<div class="iph-bulk"><button class="btn btn-outline btn-sm" data-bulk="start" type="button">Select discussions</button></div>`;
  const n=iphSel.size,off=n?'':'disabled';
  return `<div class="iph-bulk on" role="toolbar" aria-label="Selected discussions"><strong>${n} selected</strong>
    <button class="btn btn-outline btn-sm" data-bulk="page" type="button">Select this page</button>${n?'<button class="btn btn-outline btn-sm" data-bulk="none" type="button">Clear</button>':''}
    <span class="iph-bulk-sep"></span>
    <button class="btn btn-outline btn-sm" data-bulk="pin" type="button" ${off}>Pin</button><button class="btn btn-outline btn-sm" data-bulk="unpin" type="button" ${off}>Unpin</button>
    <button class="btn btn-outline btn-sm" data-bulk="close" type="button" ${off}>Close</button><button class="btn btn-outline btn-sm" data-bulk="reopen" type="button" ${off}>Reopen</button>
    <button class="btn btn-outline btn-sm" data-bulk="move" type="button" ${off}>Move…</button><button class="btn btn-outline btn-sm iph-danger" data-bulk="delete" type="button" ${off}>Delete</button>
    <button class="btn btn-primary btn-sm" data-bulk="done" type="button">Done</button></div>`;
}
const iphRowAttrs=t=>iphSel.on?` aria-pressed="${iphSel.has(t.id)}"`:'';
const iphRowClass=t=>iphSel.on?(iphSel.has(t.id)?' iph-selecting iph-selected':' iph-selecting'):'';
function iphBulk(act){
  if(!iphIsMod())return;
  const done=m=>()=>{iphSel.clear();renderCenter();toast(m)},fail=e=>toast(e.message);
  const send=(action,extra,msg)=>forumMutate('POST','/api/forum/bulk',{ids:[...iphSel],action,...extra}).then(done(msg)).catch(fail);
  const n=iphSel.size,what=n+' '+(n===1?'discussion':'discussions');
  if(act==='start'){iphSel.on=true;iphSel.clear();renderList();return}
  if(act==='done'){iphSel.on=false;iphSel.clear();renderList();return}
  if(act==='none'){iphSel.clear();renderList();return}
  if(act==='page'){iphPinnedFirst(filtered()).slice(0,F.shown).forEach(t=>{if(!t.sample)iphSel.add(t.id)});renderList();return}
  if(!n)return;
  if(act==='pin')return send('pin',{},`Pinned ${what}.`);
  if(act==='unpin')return send('unpin',{},`Unpinned ${what}.`);
  if(act==='close')return send('close',{},`Closed ${what}.`);
  if(act==='reopen')return send('reopen',{},`Reopened ${what}.`);
  if(act==='delete'){if(confirm(`Delete ${what}? Their replies and home-feed cards are removed too.`))send('delete',{},`Deleted ${what}.`);return}
  if(act==='move'){
    openModal('Move '+what,'MODERATOR',`<form class="form" id="bulkMove" novalidate>${iphPlaceFields('','')}<div class="hint">Each discussion keeps its replies, votes and address.</div>
      <p class="err" hidden id="bulkErr" role="alert"></p><div class="form-actions"><button class="btn btn-primary" type="submit">Move</button><button class="btn btn-outline" id="bulkCancel" type="button">Cancel</button></div></form>`);
    iphPlaceWire('');$('#bulkCancel').addEventListener('click',closeModal);
    $('#bulkMove').addEventListener('submit',e=>{e.preventDefault();const er=$('#bulkErr'),p=iphPlaceProblem();if(p){er.textContent=p;er.hidden=false;return}
      const forum=$('#aCat').value,sub=$('#aSub').value;
      forumApi('POST','/api/forum/bulk',{ids:[...iphSel],action:'move',forum,sub}).then(d=>{applyForum(d);closeModal();done(`Moved ${what} to ${forumOf(forum).name} › ${sub}.`)()})
        .catch(x=>{er.textContent=x.message;er.hidden=false})});
  }
}

/* One discussion: pin and rename. */
function iphPinOpen(){
  const t=allThreads().find(x=>x.id===openId);if(!t||!iphIsMod())return;const next=!t.pinned;
  forumMutate('POST','/api/forum/threads/'+encodeURIComponent(t.id)+'/pin',{pinned:next}).then(()=>{renderCenter();toast(next?'Pinned: listed first in its category.':'Unpinned.')}).catch(e=>toast(e.message));
}
function iphRetitle(id){
  const t=allThreads().find(x=>x.id===id);if(!t||!iphIsMod())return;
  openModal('Rename discussion','MODERATOR',`<form class="form" id="retitleForm" novalidate><div class="fld"><label for="rtTitle">Title</label><input id="rtTitle" maxlength="150" value="${esc(t.title)}"/></div>
    <div class="hint">Its home-feed card is renamed too. The change is recorded in the moderation log.</div><p class="err" hidden id="rtErr" role="alert"></p>
    <div class="form-actions"><button class="btn btn-primary" type="submit">Save</button><button class="btn btn-outline" id="rtCancel" type="button">Cancel</button></div></form>`);
  $('#rtCancel').addEventListener('click',closeModal);
  $('#retitleForm').addEventListener('submit',e=>{e.preventDefault();const er=$('#rtErr'),title=$('#rtTitle').value.trim();
    if(title.length<10){er.textContent='Write the title in at least 10 characters.';er.hidden=false;return}
    forumMutate('POST','/api/forum/threads/'+encodeURIComponent(id)+'/edit',{title}).then(()=>{closeModal();renderCenter();toast('Discussion renamed.')}).catch(x=>{er.textContent=x.message;er.hidden=false})});
}

/* The Moderation panel. */
const MB={tab:'board',view:'board',forum:'',edit:''};
function iphModHub(tab){
  if(!iphIsMod())return;
  if(tab==='reports'){openReports();return}
  MB.tab=tab||'board';if(MB.tab==='board'){MB.view='board';MB.edit=''}
  openModal('Moderation','ADMINS AND MODERATORS',`<div class="iph-mtabs" role="tablist"><button data-mtab="board" type="button" role="tab">Board</button><button data-mtab="reports" type="button" role="tab">Flagged content</button><button data-mtab="log" type="button" role="tab">Log</button></div><p class="err" hidden id="iphModErr" role="alert"></p><div id="iphMod"></div>`);
  const root=$('#iphMod').parentElement;
  root.addEventListener('click',iphModClick);root.addEventListener('submit',iphModSubmit);root.addEventListener('change',iphModChange);
  iphModDraw();
}
function iphModDraw(){
  const box=$('#iphMod');if(!box)return;
  document.querySelectorAll('[data-mtab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.mtab===MB.tab)));
  if(MB.tab==='log'){box.innerHTML='<div class="iph-std-loading" role="status"><span class="iph-std-spinner" aria-hidden="true"></span>Loading the log…</div>';
    forumApi('GET','/api/forum/modlog').then(d=>{if(MB.tab!=='log'||!$('#iphMod'))return;
      $('#iphMod').innerHTML=d.log.length?`<ol class="iph-mlog">${d.log.map(r=>`<li><span class="iph-mlog-when">${esc(iphWhen(r.date))}</span><span><b>@${esc(r.by)}</b> ${esc(r.action)}${r.target?` <q>${esc(r.target)}</q>`:''}${r.detail?` <small>${esc(r.detail)}</small>`:''}</span></li>`).join('')}</ol>`
        :'<div class="empty"><strong>No moderator actions yet.</strong>Board changes, pins, moves, closes, renames and deletions are listed here.</div>'})
      .catch(e=>{if($('#iphMod'))$('#iphMod').innerHTML=`<p class="err">${esc(e.message)}</p>`});return}
  box.innerHTML=MB.view==='forum'?iphMBForum():iphMBBoard();
  const f=box.querySelector('form [name="name"]:not([value])');if(f&&MB.edit)f.focus();
  iphModChange();
}
const MBBtn=(mb,attrs,label,dis)=>`<button class="iph-mb-btn" data-mb="${mb}" ${attrs} type="button" ${dis?'disabled':''}>${label}</button>`;
const MBCancel='<button class="btn btn-outline btn-sm" data-mb="cancel" type="button">Cancel</button>';
function iphMBBoard(){
  const n=iphCounts(),last=CATEGORIES.length-1;
  return `<p class="hint iph-mb-hint">Changes apply at once, for everyone. Renaming or deleting a sub-category or category moves its discussions with it. Every change is in the Log.</p>`+
  CATEGORIES.map((c,gi)=>{const g=`data-mg="${c.id}"`;
    const head=MB.edit==='g:'+c.id
      ?`<form class="iph-mb-inline" data-mbform="group.edit" ${g}><input aria-label="Group name" maxlength="80" name="name" required value="${esc(c.raw||c.name)}"/><input aria-label="Notice" maxlength="300" name="notice" placeholder="Notice shown above this group (optional)" value="${esc(c.notice||'')}"/><button class="btn btn-primary btn-sm" type="submit">Save</button>${MBCancel}</form>`
      :`<strong>${esc(c.name)}</strong><small>${iphTopics(n.group[c.id]||0)}${c.notice?' · has a notice':''}</small><span class="iph-mb-tools">${MBBtn('gedit',g,'Edit')}${MBBtn('gup',g,'↑',!gi)}${MBBtn('gdown',g,'↓',gi===last)}${c.forums.length?'':MBBtn('gdel',g,'Delete')}</span>`;
    const rows=c.forums.map((f,fi)=>{const a=`data-mf="${f.id}"`;
      return `<li><span><b>${esc(f.name)}</b>${f.locked?'<span class="iph-locked">Locked</span>':''}<small>${iphTopics(n.forum[f.id]||0)} · ${f.subs.length} sub-categories</small></span><span class="iph-mb-tools">${MBBtn('fedit',a,'Manage')}${MBBtn('fup',a,'↑',!fi)}${MBBtn('fdown',a,'↓',fi===c.forums.length-1)}</span></li>`}).join('');
    const add=MB.edit==='fadd:'+c.id
      ?`<form class="iph-mb-inline" data-mbform="forum.add" ${g}><input aria-label="Category name" maxlength="80" name="name" placeholder="New category name" required/><input aria-label="Description" maxlength="200" name="desc" placeholder="Short description (optional)"/><button class="btn btn-primary btn-sm" type="submit">Add</button>${MBCancel}</form>`
      :`<button class="link iph-mb-add" data-mb="fadd" ${g} type="button">+ Add a category to this group</button>`;
    return `<section class="iph-mb-group"><div class="iph-mb-ghead">${head}</div>${rows?`<ul class="iph-mb-list">${rows}</ul>`:'<p class="iph-mb-empty">No categories yet.</p>'}${add}</section>`}).join('')+
  (MB.edit==='gadd'?`<form class="iph-mb-inline iph-mb-newgroup" data-mbform="group.add"><input aria-label="Group name" maxlength="80" name="name" placeholder="New group name, e.g. Renewable Energy" required/><button class="btn btn-primary btn-sm" type="submit">Add group</button>${MBCancel}</form>`
    :`<button class="btn btn-outline btn-sm iph-mb-newgroup" data-mb="gadd" type="button">+ Add a group</button>`);
}
function iphMBForum(){
  const f=forumOf(MB.forum);if(!f){MB.view='board';return iphMBBoard()}
  const n=iphCounts(),a=`data-mf="${f.id}"`,subs=f.subs.filter(s=>s!=='Others'),others=FORUMS.filter(x=>x.id!==f.id);
  const sub=(s,i)=>{const k=n.sub[f.id+'|'+s]||0,b=`${a} data-ms="${esc(s)}"`;
    if(MB.edit==='s:'+s)return `<li><form class="iph-mb-inline" data-mbform="sub.rename" ${b}><input aria-label="Sub-category name" maxlength="60" name="name" required value="${esc(s)}"/><button class="btn btn-primary btn-sm" type="submit">Save</button>${MBCancel}</form></li>`;
    if(MB.edit==='sd:'+s)return `<li><form class="iph-mb-inline" data-mbform="sub.delete" ${b}><span>Delete “${esc(s)}” and move its ${iphTopics(k)} to</span><select aria-label="Move discussions to" name="to">${f.subs.filter(x=>x!==s).map(x=>`<option ${x==='Others'?'selected':''}>${esc(x)}</option>`).join('')}</select><button class="btn btn-sm iph-danger" type="submit">Delete</button>${MBCancel}</form></li>`;
    return `<li><span>${esc(s)}<small>${iphTopics(k)}</small></span><span class="iph-mb-tools">${MBBtn('srename',b,'Rename')}${MBBtn('sup',b,'↑',!i)}${MBBtn('sdown',b,'↓',i===subs.length-1)}${MBBtn('sdel',b,'Delete')}</span></li>`};
  return `<button class="link" data-mb="back" type="button">← Back to the board</button>
  <form class="form iph-mb-form" data-mbform="forum.edit" ${a}><h3>${esc(f.name)}</h3>
    <div class="fld"><label for="mbName">Name</label><input id="mbName" maxlength="80" name="name" required value="${esc(f.name)}"/></div>
    <div class="fld"><label for="mbDesc">Description on the board index</label><input id="mbDesc" maxlength="200" name="desc" value="${esc(f.desc||'')}"/></div>
    <div class="fld"><label for="mbGroup">Group</label><select id="mbGroup" name="group">${CATEGORIES.map(c=>`<option value="${c.id}" ${c===f.cat?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
    <label class="iph-mb-check"><input name="locked" type="checkbox" ${f.locked?'checked':''}/> Locked: only admins and moderators can start discussions here. Members can still reply.</label>
    <div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Save category</button></div></form>
  <h3 class="iph-mb-h">Sub-categories</h3>
  <ul class="iph-mb-list">${subs.map(sub).join('')}<li><span>Others<small>${iphTopics(n.sub[f.id+'|Others']||0)} · always kept, last</small></span></li></ul>
  <form class="iph-mb-inline" data-mbform="sub.add" ${a}><input aria-label="New sub-category" maxlength="60" name="name" placeholder="New sub-category" required/><button class="btn btn-primary btn-sm" type="submit">Add</button></form>
  ${others.length?`<h3 class="iph-mb-h">Delete this category</h3><form class="iph-mb-inline" data-mbform="forum.delete" ${a}><span>Move its ${iphTopics(n.forum[f.id]||0)} to</span>
    <select aria-label="Category" name="to">${others.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><select aria-label="Sub-category" name="toSub"></select>
    <button class="btn btn-sm iph-danger" type="submit">Delete category</button></form>`:''}`;
}
// The target sub-categories follow the chosen category when deleting one.
function iphModChange(e){
  const to=document.querySelector('#iphMod [data-mbform="forum.delete"] [name="to"]');if(!to||(e&&e.target!==to))return;
  const f=forumOf(to.value),sel=to.form.querySelector('[name="toSub"]');sel.innerHTML=(f?f.subs:[]).map(s=>`<option ${s==='Others'?'selected':''}>${esc(s)}</option>`).join('');
}
function iphModErr(m){const er=$('#iphModErr');if(er){er.textContent=m||'';er.hidden=!m}}
function iphBoard(body,after){
  iphModErr('');
  return forumMutate('POST','/api/forum/board',body).then(()=>{MB.edit='';if(after)after();iphModDraw();renderCenter()}).catch(e=>iphModErr(e.message));
}
function iphModClick(e){
  const tab=e.target.closest('[data-mtab]');
  if(tab){e.stopPropagation();iphModErr('');if(tab.dataset.mtab==='reports'){openReports();return}MB.tab=tab.dataset.mtab;MB.edit='';iphModDraw();return}
  const b=e.target.closest('[data-mb]');if(!b)return;e.stopPropagation();
  const d=b.dataset,g=d.mg,f=d.mf,s=d.ms;iphModErr('');
  const ed=k=>{MB.edit=k;iphModDraw()};
  switch(d.mb){
    case 'cancel':return ed('');
    case 'back':MB.view='board';return ed('');
    case 'gadd':return ed('gadd');
    case 'gedit':return ed('g:'+g);
    case 'gup':case 'gdown':return iphBoard({op:'group.move',group:g,dir:d.mb==='gup'?-1:1});
    case 'gdel':return iphBoard({op:'group.delete',group:g});
    case 'fadd':return ed('fadd:'+g);
    case 'fedit':MB.view='forum';MB.forum=f;return ed('');
    case 'fup':case 'fdown':return iphBoard({op:'forum.move',forum:f,dir:d.mb==='fup'?-1:1});
    case 'srename':return ed('s:'+s);
    case 'sdel':return ed('sd:'+s);
    case 'sup':case 'sdown':return iphBoard({op:'sub.move',forum:f,sub:s,dir:d.mb==='sup'?-1:1});
  }
}
function iphModSubmit(e){
  const form=e.target.closest('[data-mbform]');if(!form)return;e.preventDefault();e.stopPropagation();
  const op=form.dataset.mbform,v=k=>form.elements[k]?form.elements[k].value:undefined,body={op,group:form.dataset.mg,forum:form.dataset.mf,sub:form.dataset.ms};
  if(v('name')!==undefined&&v('name').trim().length<2){iphModErr('Write a name of at least 2 characters.');return}
  if(op==='group.add'||op==='group.edit')Object.assign(body,{name:v('name'),notice:v('notice')||''});
  if(op==='forum.add')Object.assign(body,{name:v('name'),desc:v('desc')});
  if(op==='forum.edit')Object.assign(body,{name:v('name'),desc:v('desc'),group:v('group'),locked:form.elements.locked.checked});
  if(op==='sub.add'||op==='sub.rename')body.name=v('name');
  if(op==='sub.delete')body.to=v('to');
  if(op==='forum.delete'){
    const k=iphCounts().forum[body.forum]||0;
    if(!confirm(`Delete ${forumOf(body.forum).name}?${k?` Its ${iphTopics(k)} move to ${forumOf(v('to')).name} › ${v('toSub')}.`:''}`))return;
    Object.assign(body,{to:v('to'),toSub:v('toSub')});
    return iphBoard(body,()=>{MB.view='board'});
  }
  const btn=form.querySelector('[type=submit]');if(btn)btn.disabled=true;
  iphBoard(body).finally(()=>{if(btn&&btn.isConnected)btn.disabled=false});
}
