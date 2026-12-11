/* ---------------- Members page in pages (inserted by build/patches.py, after the page's own functions) ----------------
   The directory asks the server for 48 members at a time (worker membersPage: filters, search and sort are done there)
   and shows more as the visitor scrolls or selects "Show more members". The side panels, the country filter, the newest
   members and the world map read a small summary (worker membersSummary). A profile opened from elsewhere (a
   notification, a mention, a connection list) fetches that one member (worker memberOne). These declarations come after
   the page's own renderDirectory, renderStats, fillFilters and renderNewestMembers, so they replace them. */
const dirState={key:'',items:[],suggest:[],next:0,more:false,total:0,loading:false,loaded:false,err:'',seq:0,t:0};
let dirSummary=null;
const dirPick=u=>me&&u===me.username?meMember():memberCache.get(u);
function iphEnsureMember(u,force){
  u=String(u||'').toLowerCase();
  if(!u)return Promise.resolve(null);
  if(!force&&memberCache.has(u))return Promise.resolve(memberCache.get(u));
  return fetch('/api/members/'+encodeURIComponent(u),{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(d=>{if(d&&d.member){cacheMembers([d.member]);return memberCache.get(u)}return null}).catch(()=>null);
}
window.iphEnsureMember=iphEnsureMember;
function loadSummary(){
  return fetch('/api/members/summary',{credentials:'same-origin'}).then(r=>r.ok?r.json():Promise.reject(Error('Members are unavailable right now.'))).then(d=>{
    dirSummary=d;cacheMembers(d.newest);cacheMembers(d.online);
  });
}
function renderDirectory(){
  const q=$('#globalSearch').value.trim(),disc=$('#fDisc').value,country=$('#fCountry').value,region=$('#fRegion').value,sort=$('#fSort').value||'suggested';
  dir.country=country;
  const key=JSON.stringify([q,disc,country,region,sort,me?me.username:'']);
  if(key!==dirState.key){
    Object.assign(dirState,{key,items:[],suggest:[],next:0,more:false,total:0,loaded:false,err:''});
    clearTimeout(dirState.t);dirState.seq++;
    dirState.t=setTimeout(()=>dirFetch(false),q?250:0);
  }
  drawDirectory();
}
async function dirFetch(more){
  if(dirState.loading&&more)return;
  const seq=++dirState.seq,[q,disc,country,region,sort]=JSON.parse(dirState.key);
  dirState.loading=true;if(more)drawDirectory();
  const u=new URLSearchParams({page:'1',sort,offset:String(more?dirState.next:0)});
  if(q)u.set('q',q);if(disc)u.set('disc',disc);if(country)u.set('country',country);if(region)u.set('region',region);
  try{
    const r=await fetch('/api/members?'+u,{credentials:'same-origin'});let d={};try{d=await r.json()}catch(_){}
    if(!r.ok)throw Error(d.error||'Members could not be loaded. Please try again.');
    if(seq!==dirState.seq)return;
    cacheMembers(d.members);cacheMembers(d.suggest);
    if(!more)dirState.suggest=(d.suggest||[]).map(m=>({u:m.username,why:m.why||''}));
    const seen=new Set([...dirState.items,...dirState.suggest.map(x=>x.u)]);
    for(const m of d.members||[])if(!seen.has(m.username)){seen.add(m.username);dirState.items.push(m.username)}
    Object.assign(dirState,{next:d.next||0,more:!!d.more,total:d.total||0,err:''});
  }catch(x){if(seq!==dirState.seq)return;dirState.err=x.message}
  dirState.loading=false;dirState.loaded=true;drawDirectory();syncMapSelection();
}
function drawDirectory(){
  const q=$('#globalSearch').value.trim(),disc=$('#fDisc').value,country=$('#fCountry').value,region=$('#fRegion').value;
  const all=dirSummary?dirSummary.total:dirState.total;
  $('#dirCount').textContent=dirState.loaded?`${dirState.total.toLocaleString('en')} of ${Math.max(all,dirState.total).toLocaleString('en')} ${all===1?'member':'members'}`:'Loading members…';
  const chips=[['q',q?'Search: '+q:''],['disc',disc],['country',cName(country)],['region',region]].filter(([,value])=>value);
  $('#dirChips').innerHTML=chips.map(([key,label])=>`<span class="chip">${safe(label)}<button aria-label="Remove filter ${safe(label)}" data-unchip="${key}" type="button">×</button></span>`).join('');
  $('#dirClear').hidden=!chips.length;
  const grid=$('#memberGrid');
  grid.classList.toggle('list',prefs.view==='list');
  const card=(u,why)=>{const m=dirPick(u);return m?memberCard(m,statsFor(m.username),why):''};
  const sugg=dirState.suggest.filter(x=>dirPick(x.u)),rest=dirState.items;
  if(sugg.length||rest.length){
    grid.innerHTML=(sugg.length?'<h3 class="iph-dir-h">Members you may know</h3>'+sugg.map(x=>card(x.u,x.why)).join('')+(rest.length?'<h3 class="iph-dir-h">More members</h3>':''):'')+rest.map(u=>card(u)).join('')
      +(dirState.err?`<div class="iph-dir-more"><p>${safe(dirState.err)}</p><button class="btn btn-outline btn-sm" data-dir-more type="button">Try again</button></div>`
      :dirState.more?`<div class="iph-dir-more"><button class="btn btn-outline btn-sm" data-dir-more type="button"${dirState.loading?' disabled':''}>${dirState.loading?'Loading…':'Show more members'}</button></div>`:'');
    const b=grid.querySelector('[data-dir-more]');if(b&&dirState.more&&!dirState.err)dirObserver.observe(b);
  }
  else if(!dirState.loaded)grid.innerHTML='<div class="empty directory-empty"><p>Loading members…</p></div>';
  else if(dirState.err)grid.innerHTML=`<div class="empty directory-empty"><h3>Members could not be loaded</h3><p>${safe(dirState.err)}</p><button class="btn btn-outline btn-sm" data-dir-more type="button">Try again</button></div>`;
  else if(chips.length||all)grid.innerHTML=`<div class="empty directory-empty"><h3>No members match your search</h3><p>Try a different name or clear your filters.</p><button class="btn btn-outline btn-sm" data-act="clearDirectory" type="button">Clear filters</button></div>`;
  else grid.innerHTML=`<div class="empty directory-empty"><div class="directory-empty-icon">${icon('user')}</div><h3>No members yet</h3><p>Register to appear in this directory.</p><button class="btn btn-primary btn-sm" data-act="register" type="button">Register</button></div>`;
  $$('.toggle [data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===prefs.view)));
}
// The next page loads by itself when "Show more members" comes near the screen; the button stays for keyboards.
const dirObserver=new IntersectionObserver(es=>{for(const e of es){if(!e.isIntersecting)continue;dirObserver.unobserve(e.target);if(dirState.more&&!dirState.loading&&!dirState.err)dirFetch(true)}},{rootMargin:'600px 0px'});
document.addEventListener('click',e=>{
  if(!e.target.closest('[data-dir-more]'))return;
  e.preventDefault();
  if(dirState.err&&!dirState.items.length&&!dirState.suggest.length){dirState.key='';renderDirectory();return}
  dirState.err='';dirFetch(true);
});
function renderStats(){
  const S=dirSummary||{total:0,countries:{},disciplines:{}},acts=allActs();
  const active=allMembers().filter(m=>statsFor(m.username).recent90>0).length,c=Object.keys(S.countries).length,cnt=t=>acts.filter(a=>a.type===t).length;
  const items=[[S.total,'Registered members'],[active,'Active contributors (last 90 days)'],[c,'Countries represented'],[cnt('discussion'),'Technical discussions'],[cnt('solution'),'Solutions provided'],[cnt('resource'),'Resources shared']];
  renderReferenceMemberSummary(S,active,c);
  $('#stats').innerHTML=items.map(([n,l])=>`<div class="stat"><strong>${n.toLocaleString('en')}</strong><span>${l}</span></div>`).join('');
}
function renderReferenceMemberSummary(S,active,countries){
  let panel=document.getElementById('refMemberSummary');
  if(!panel){panel=document.createElement('section');panel.id='refMemberSummary';panel.className='ref-summary';document.querySelector('.members-side').prepend(panel);}
  panel.innerHTML='<h2>Directory Summary</h2><p>Total members · '+S.total.toLocaleString('en')+'</p><p>Active contributors · '+active+'</p><p>Countries represented · '+countries+'</p>';
  let list=document.getElementById('refMemberDisciplines');
  if(!list){list=document.createElement('section');list.id='refMemberDisciplines';list.className='side-panel ref-disciplines';panel.after(list);list.addEventListener('click',e=>{const b=e.target.closest('[data-member-discipline]');if(b){$('#fDisc').value=b.dataset.memberDiscipline;renderDirectory();$('#dirTitle').focus();}});}
  list.innerHTML='<h2>Browse by Discipline</h2>'+DISCIPLINES.map(d=>'<button type="button" data-member-discipline="'+safe(d)+'">'+safe(d)+'<span>'+((S.disciplines||{})[d]||0).toLocaleString('en')+'</span></button>').join('');
}
function fillFilters(){
  const filters=[
    ['#fDisc','All disciplines',DISCIPLINES],
    ['#fCountry','All countries',[...new Set([...COUNTRY_OPTIONS,...Object.keys((dirSummary&&dirSummary.countries)||{})])]],
    ['#fRegion','All regions',PH_REGIONS]
  ];
  for(const [selector,label,options] of filters){
    const control=$(selector),previous=control.value;
    control.innerHTML=`<option value="">${label}</option>`+options.map(value=>`<option value="${safe(value)}">${safe(selector==='#fCountry'?cName(value):value)}</option>`).join('');
    control.value=options.includes(previous)?previous:'';
  }
}
function renderNewestMembers(){
  const list=((dirSummary&&dirSummary.newest)||[]).map(m=>dirPick(m.username)).filter(Boolean);
  $('#newestMembers').innerHTML=list.length?list.map(m=>`<button data-profile="${safe(m.username)}" type="button">${avatar(m,'sm')}<span>${safe(m.name)}</span></button>`).join(''):'<p>No members yet.</p>';
}
(()=>{const st=document.createElement('style');st.textContent='.iph-dir-more{grid-column:1/-1;display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 0 4px}.iph-dir-more p{margin:0;color:#6e6e73;font-size:13px}';document.head.appendChild(st)})();
