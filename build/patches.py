"""Edits applied to the bundled scripts so the site uses the real account service (build/static/account.js).

Each patch must match exactly once, or the build stops: if the source HTML changes, update the patch.
Asset ids: 31 = main site script, 32 = Forum page script, 33 = Members page script.
Entries are (asset id, old text, new text); a regex entry uses ("re", pattern) as old text.
"""

MEMBERS_LOGIN = r"""function openLogin(){
  openModal('Log in','MEMBER ACCESS',`<form class="form" id="loginForm" novalidate>
   <div id="gArea"></div><div class="or"><span>or log in with your password</span></div>
   <div class="fld"><label for="lId">Username or email *</label><input id="lId" required maxlength="160" autocomplete="username"/></div>
   <div class="fld"><label for="lPass">Password *</label><input id="lPass" type="password" required maxlength="200" autocomplete="current-password"/></div>
   <p class="err" hidden id="loginErr" role="alert"></p>
   <div class="hint">Forgot your password? Ask a site admin to reset it for you.</div>
   <div class="form-actions"><button class="btn btn-primary" type="submit">Log in</button><button class="btn btn-outline" id="toReg" type="button">Register instead</button></div></form>`);
  $('#toReg').addEventListener('click',()=>openRegister(false));googleArea($('#gArea'));
  $('#loginForm').addEventListener('submit',async e=>{
    e.preventDefault();const f=e.target,er=$('#loginErr'),btn=f.querySelector('[type=submit]');er.hidden=true;
    if(!f.checkValidity()){f.reportValidity();return}
    if(!IPH_ACC){er.textContent='The account service is unavailable. Please try again later.';er.hidden=false;return}
    const pw=$('#lPass').value;btn.disabled=true;
    try{
      const r=await IPH_ACC.login($('#lId').value.trim(),pw);
      loadMemberData();closeModal();refreshAll();
      if(r.user.mustChangePassword)openPasswordChange(pw);else toast('Logged in as @'+r.user.username+'.');
    }catch(x){er.textContent=x.message;er.hidden=false;btn.disabled=false}
  });
}
function openPasswordChange(resetPassword){
  const u=IPH_ACC&&IPH_ACC.user;if(!u)return;
  const askCurrent=u.hasPassword&&!resetPassword;
  openModal('Change password','ACCOUNT SECURITY',`<form class="form" id="pwForm" novalidate>
   ${resetPassword?'<div class="notice warn">An admin reset your password. Choose a new password now.</div>':''}
   ${!u.hasPassword?'<div class="notice">Your account uses Google sign-in. You can also set a password to log in without Google.</div>':''}
   ${askCurrent?'<div class="fld"><label for="pwCur">Current password *</label><input id="pwCur" type="password" required maxlength="200" autocomplete="current-password"/></div>':''}
   <div class="fld"><label for="pwNew">New password *</label><input id="pwNew" type="password" required minlength="8" maxlength="200" autocomplete="new-password"/><div class="hint">At least 8 characters. Other devices will be signed out.</div></div>
   <p class="err" hidden id="pwErr" role="alert"></p>
   <div class="form-actions"><button class="btn btn-primary" type="submit">Save password</button><button class="btn btn-outline" id="pwCancel" type="button">${resetPassword?'Later':'Cancel'}</button></div></form>`);
  $('#pwCancel').addEventListener('click',closeModal);
  $('#pwForm').addEventListener('submit',async e=>{
    e.preventDefault();const f=e.target,er=$('#pwErr');er.hidden=true;
    if(!f.checkValidity()){f.reportValidity();return}
    try{await IPH_ACC.changePassword(askCurrent?$('#pwCur').value:(resetPassword||''),$('#pwNew').value);closeModal();toast('Password changed.')}
    catch(x){er.textContent=x.message;er.hidden=false}
  });
}
function openDeleteAccount(){
  const u=IPH_ACC&&IPH_ACC.user;if(!u)return;
  openModal('Delete account','DELETE ACCOUNT',`<form class="form" id="delForm" novalidate>
   <div class="notice warn">This permanently deletes your InhinyeroPH account and removes your profile from the directory. It cannot be undone.</div>
   ${u.hasPassword
     ?'<div class="fld"><label for="delPw">Enter your password to confirm *</label><input id="delPw" type="password" required maxlength="200" autocomplete="current-password"/></div>'
     :`<div class="fld"><label for="delPw">Type your username (${safe(u.username)}) to confirm *</label><input id="delPw" required maxlength="40" autocomplete="off"/></div>`}
   <p class="err" hidden id="delErr" role="alert"></p>
   <div class="form-actions"><button class="btn btn-primary" style="background:#a63f3f;border-color:#a63f3f" type="submit">Delete my account</button><button class="btn btn-outline" id="delCancel" type="button">Cancel</button></div></form>`);
  $('#delCancel').addEventListener('click',closeModal);
  $('#delForm').addEventListener('submit',async e=>{
    e.preventDefault();const f=e.target,er=$('#delErr');er.hidden=true;
    if(!f.checkValidity()){f.reportValidity();return}
    const v=$('#delPw').value,old=me;
    try{await IPH_ACC.deleteAccount(u.hasPassword?{password:v}:{confirm:v.trim()})}catch(x){er.textContent=x.message;er.hidden=false;return}
    if(old)dropStore('inhinyero-contribution-rev01:'+profileKey(old));
    ['iph_member_contribs','iph_member_ntf_seen'].forEach(dropStore);
    loadMemberData();closeModal();loadDirectory(true);refreshAll();toast('Your account was deleted.');
  });
}
"""

MEMBERS_GOOGLE = r"""function onGoogleCredential(resp){
  if(!IPH_ACC){toast('The account service is unavailable. Please try again later.');return}
  IPH_ACC.google(resp.credential).then(r=>{
    loadMemberData();closeModal();loadDirectory(true);refreshAll();
    if(r.created){openRegister(true);toast('Signed in with Google. Complete your profile to appear in the directory.')}
    else toast((r.linked?'Your account is now linked to Google. Use "Continue with Google" to log in from now on. ':'')+'Logged in as @'+r.user.username+'.');
  }).catch(e=>toast(e.message));
}
"""

PATCHES = [
    # ---------------- Members page (33)
    ("33",
     "const GOOGLE_CLIENT_ID=''; // Paste your Google OAuth client ID here once the site is hosted on a web address. Empty = Google sign-in is not connected.",
     "const IPH_ACC=(()=>{try{return parent.IPH_ACCOUNT||null}catch(_){return null}})(); // real account service (account.js)"),
    ("33",
     "function googleArea(el){\n  if(!el)return;\n  if(GOOGLE_CLIENT_ID){",
     "function googleArea(el){\n  if(!el)return;\n  const GOOGLE_CLIENT_ID=IPH_ACC&&IPH_ACC.googleClientId||'';\n  if(GOOGLE_CLIENT_ID){"),
    # Without a Google client ID, hide the Google button and its "or" divider instead of showing a setup hint.
    ("33",
     "el.innerHTML='<button class=\"btn btn-outline google-btn\" id=\"gBtn\" type=\"button\">Continue with Google</button><div class=\"notice\" hidden id=\"gHint\" style=\"margin-top:10px\">Google sign-in is not connected yet. It needs the site hosted on a web address and a Google OAuth client ID entered in this file (search for GOOGLE_CLIENT_ID). Until then, use the form below.</div>';\n    $('#gBtn').addEventListener('click',()=>{$('#gHint').hidden=false});",
     "el.innerHTML='';el.style.display='none';const or=el.nextElementSibling;if(or&&or.classList.contains('or'))or.style.display='none';"),
    ("33", ("re", r"function onGoogleCredential\(resp\)\{.*?\n\}\n(?=function openRegister)"), MEMBERS_GOOGLE),
    ("33", ("re", r"function openLogin\(\)\{.*?\n\}\n(?=\n/\* ---------------- contribute)"), MEMBERS_LOGIN),
    # Registration and profile edits go to the server.
    ("33",
     "<div class=\"notice warn\"><strong>Prototype registration.</strong> Your profile is stored only in this browser. It is not a secure account because there is no server. ${edit?'':'The password is checked for strength and then discarded; it is never saved or sent.'}</div>",
     "<div class=\"notice\">${edit?'Changes are saved to your InhinyeroPH account.':'Your account is stored on the InhinyeroPH server. Your password is stored hashed and is never shown to anyone, including admins.'}</div>"),
    ("33", "Resized to a small thumbnail and kept in this browser only.", "Resized to a small thumbnail and shown on your public card."),
    ("33", "(Recorded as a preference only; no emails are sent by this prototype.)", "(Recorded as a preference; no newsletter is sent yet.)"),
    ("33",
     "    const username=$('#rUser').value.trim();\n    if($('#rPass'))$('#rPass').value='';",
     "    const username=$('#rUser').value.trim();\n    const password=$('#rPass')?$('#rPass').value:'';"),
    ("33",
     "    saveMemberProfile(profile);loadMemberData();closeModal();refreshAll();\n    toast(edit?'Profile updated in this browser.':'Welcome! Your profile was created in this browser.');",
     "    const submitBtn=f.querySelector('[type=submit]');submitBtn.disabled=true;let saved;\n"
     "    try{if(!IPH_ACC)throw Error('The account service is unavailable. Please try again later.');\n"
     "      saved=edit?await IPH_ACC.saveProfile(profile,username):await IPH_ACC.register({username,email:profile.email,password,profile});}\n"
     "    catch(x){submitBtn.disabled=false;return fail(x.message)}\n"
     "    loadMemberData();closeModal();loadDirectory(true);refreshAll();\n"
     "    toast(edit?'Profile saved.':'Welcome to InhinyeroPH, '+(profile.first||username)+'!');\n"
     "    if(!edit&&saved.user.role==='admin')setTimeout(()=>toast('You are the site admin. Open the account menu and choose Admin to manage members.'),4400);"),
    # Account menu: real logout, password change, admin link, account deletion.
    ("33",
     "<button data-act=\"edit\" type=\"button\">Edit profile and privacy</button>",
     "<button data-act=\"edit\" type=\"button\">Profile settings and privacy</button><button data-act=\"password\" type=\"button\">Change password</button>${IPH_ACC&&IPH_ACC.user&&IPH_ACC.user.role==='admin'?'<button data-act=\"admin\" type=\"button\">Admin</button>':''}"),
    ("33", "Delete my local profile</button>", "Delete my account</button>"),
    ("33",
     "  logout:()=>{session=false;store('iph_member_session',false);renderAuth();toast('Logged out. Your profile stays saved in this browser.')},",
     "  logout:()=>{const done=()=>{loadMemberData();refreshAll();toast('Logged out.')};if(IPH_ACC)IPH_ACC.logout().then(done,e=>toast(e.message));else{session=false;store('iph_member_session',false);done()}},\n"
     "  password:()=>openPasswordChange(),\n"
     "  admin:()=>{(window.top.IPH_ROUTE||window.top.location).hash='#moderation'},"),
    ("33", ("re", r"  delete:\(\)=>\{if\(!confirm\('Delete your local profile.*?\n"), "  delete:()=>openDeleteAccount()\n"),
    # Directory: everyone with a completed profile, from the server, plus you.
    ("33",
     "const allMembers=()=>me?[meMember()]:[];",
     # Members loaded so far (directory pages, the summary, single profiles): build/members_paging.js fills it.
     "let directoryMembers=[];const memberCache=new Map();\n"
     "function cacheMembers(list){for(const m of list||[]){if(!m||!m.username)continue;memberCache.set(m.username,{...m,certs:(m.certs||[]).map(c=>typeof c==='string'?{name:c,verified:false}:c),expertise:m.expertise||[]})}directoryMembers=[...memberCache.values()]}\n"
     "function loadDirectory(force){if(!IPH_ACC)return;const R=document.documentElement;R.classList.add('iph-loading');if(force)dirState.key='';"
     "Promise.all([loadSummary(),me?iphEnsureMember(me.username,true):null]).finally(()=>R.classList.remove('iph-loading')).then(()=>refreshAll()).catch(e=>{console.warn('Directory unavailable:',e.message);refreshAll()})}\n"
     "const allMembers=()=>{const others=directoryMembers.filter(m=>!me||m.username!==me.username);return me?[meMember(),...others]:others};"),
    ("33",
     "refreshAll();\nrouteMember(window.IPH_START",
     "refreshAll();\nloadDirectory();\nrouteMember(window.IPH_START"),
    ("33",
     "  loadMemberData();\n  refreshAll();\n  routeMember(e.data.start||'');",
     "  loadMemberData();\n  loadDirectory(true);\n  refreshAll();\n  routeMember(e.data.start||'');"),

    # ---------------- Forum page (32): use the real account for sign-in state.
    ("32",
     "function openLogin(){",
     "function openLogin(){try{const A=window.top.IPH_ACCOUNT;if(A&&A.available&&!A.user){window.top.location.hash='#members-login';return}}catch(_){}"),
    ("32",
     "if(shared&&sharedOn&&!S.signedIn){S.signedIn=true;save()}}syncShared();",
     "if(shared&&sharedOn&&!S.signedIn){S.signedIn=true;save()}else if(!(shared&&sharedOn)&&S.signedIn){try{if(window.top.IPH_ACCOUNT&&window.top.IPH_ACCOUNT.available){S.signedIn=false;save()}}catch(_){}}}syncShared();"),
    ("32",
     "logout:()=>{S.signedIn=false;save();renderAll();toast('Logged out.')}",
     "logout:()=>{S.signedIn=false;save();renderAll();try{window.top.IPH_ACCOUNT&&window.top.IPH_ACCOUNT.logout()}catch(_){}toast('Logged out.')}"),

    # ---------------- Main site (31): header "Sign In" button reflects the real account.
    ("31",
     "$('#loginButton').addEventListener('click',openLogin);syncLogin();",
     "$('#loginButton').addEventListener('click',()=>{const A=window.IPH_ACCOUNT;if(!A||!A.available){openLogin();return}location.hash=A.user?'#members-profile':'#members-login'});\n"
     "    (function(){const A=window.IPH_ACCOUNT,b=$('#loginButton');syncLogin();if(!A||!b)return;"
     "const show=u=>{if(!A.available&&!u)return;b.textContent=u?(u.username.length>14?'Account':'@'+u.username):'Sign In';b.title=u?'Your InhinyeroPH profile':'Log in or register'};"
     "A.ready.then(()=>show(A.user));A.onChange(show)})();"),
]

PATCHES += [
    ("33", "const tagOf=m=>m.you?'<span class=\"tag you\">LOCAL</span>':'';", "const tagOf=m=>m.you?'<span class=\"tag you\">YOU</span>':'';"),
    ("33", "<p>Create a local profile to appear in this directory.</p>", "<p>Register to appear in this directory.</p>"),
    ("33", ("re", r"privacy:\['Privacy policy \(prototype summary\)',\[.*?\]\]"),
     "privacy:['Privacy policy (summary)',["
     "'Your account (username, email and password) and your profile are stored on the InhinyeroPH server, hosted by Cloudflare.',"
     "'Passwords are stored only as a salted hash. Nobody, including site admins, can read your password.',"
     "'Your email and zip code are never shown to other members. Your company and city are shown only if you choose to show them.',"
     "'Drafts, forum activity and some preferences are still kept only in this browser for now.',"
     "'You can delete your account at any time from the account menu. This removes your account and profile from the server.',"
     "'A full privacy policy will be published before the community launches publicly.']]"),
    ("33", "'This page is a demonstration prototype.',", "'InhinyeroPH is in early access, and features may change.',"),
    ("33", "'Final terms must be prepared before any public launch.'", "'Full terms of use will be published before the community launches publicly.'"),
]

# Edits to bundled sub-pages: (page path, old text, new text).
PAGE_PATCHES = [
    ("pages/members.html",
     '<div class="demo-bar"><strong>Standalone preview.</strong> Profiles, drafts, and forum activity are saved in this browser.</div>',
     ''),  # no notice bar on the Members page
    ("pages/forums.html",
     '<div class="demo-bar"><strong>Frontend demonstration.</strong> Posts, votes and sign-in are kept in this browser only.</div>',
     '<div class="demo-bar"><strong>Early access.</strong> Sign-in uses your InhinyeroPH account. Posts and votes are still kept in this browser only.</div>'),
]

# Registration form: lowercase the username as it is typed, and say which field blocks the form
# instead of relying on the browser's small validation tooltip.
PATCHES += [
    ("33",
     "if(!edit){googleArea($('#gArea'));$('#regToLogin').addEventListener('click',openLogin);",
     "$('#rUser').addEventListener('input',e=>{const i=e.target,v=i.value.toLowerCase().replace(/ +/g,'_');if(v!==i.value){const pos=i.selectionStart;i.value=v;i.setSelectionRange(pos,pos)}});"
     "if(!edit){googleArea($('#gArea'));$('#regToLogin').addEventListener('click',openLogin);"),
    ("33",
     "    if(!f.checkValidity()){const bad=f.querySelector(':invalid');if(bad&&bad.closest('details'))bad.closest('details').open=true;f.reportValidity();return}",
     "    if($('#rUser')&&!$('#rUser').readOnly)$('#rUser').value=$('#rUser').value.trim().toLowerCase();\n"
     "    if(!f.checkValidity()){const bad=f.querySelector(':invalid');if(bad&&bad.closest('details'))bad.closest('details').open=true;"
     "const name=bad&&(f.querySelector('label[for=\"'+bad.id+'\"]')?.textContent||'').replace(/Required/g,'').replace(/[:*]/g,'').trim();"
     "fail(bad&&bad.id==='rUser'?'Username: use 3–20 lowercase letters, numbers or underscores (no spaces).':bad&&bad.id==='rAgree'?'Please agree to the terms and privacy policy.':'Please check: '+(name||'a required field')+'.');"
     "f.reportValidity();return}"),
]

# ---------------- Forum on the server (asset 32): threads, replies, votes, accepted answers, closing,
# deleting and reports go through /api/forum. Follow, Save, drafts and the theme stay in this browser.
FORUM_SYNC = r"""const save=()=>store(KEY,S);
const FACC=(()=>{try{return window.top.IPH_ACCOUNT||null}catch(_){return null}})();
let SERVER_MEMBERS={},forumLive=false;
function forumApi(method,path,body){return fetch(path,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined}).then(async r=>{let d={};try{d=await r.json()}catch(_){}if(!r.ok)throw Error(d.error||('Request failed ('+r.status+')'));return d})}
function applyForum(d){
  const myId=FACC&&FACC.user&&FACC.user.id,mine=new Set(d.myVotes||[]);SERVER_MEMBERS={};
  const who=a=>{if(myId&&a.id===myId)return 'me';const k='u:'+(a.username||a.id);SERVER_MEMBERS[k]={name:a.name||'Former member',discipline:a.discipline,country:a.country,spec:a.spec,years:a.years,username:a.username,role:a.role};return k};
  S.threads=d.threads.map(t=>{const author=who(t.author);return {...t,author,memberId:author==='me'?myId:null}});
  S.replies={};for(const [tid,list] of Object.entries(d.replies||{}))S.replies[tid]=list.map(r=>{const author=who(r.author);return {...r,author,memberId:author==='me'?myId:null,helpful:Math.max(0,(r.helpful||0)-(mine.has(r.id)?1:0))}});
  S.votes={};S.voteMembers={};mine.forEach(id=>{S.votes[id]=true;S.voteMembers[id]=myId});
  S.accepted={};S.closed={};d.threads.forEach(t=>{S.accepted[t.id]=t.accepted||null;S.closed[t.id]=!!t.closed});
  S.viewed={};forumLive=true;save();return d}
function forumMutate(method,path,body){return forumApi(method,path,body).then(applyForum)}
function forumLoad(){if(!FACC)return;const R=document.documentElement;R.classList.add('iph-loading');FACC.ready.then(()=>{if(!FACC.available)return;return forumApi('GET','/api/forum').then(d=>{applyForum(d);renderAll()})}).catch(e=>console.warn('Forum unavailable:',e.message)).finally(()=>R.classList.remove('iph-loading'))}"""

FORUM_REPORTS = r"""function openReports(){
  if(canModerate()&&forumLive){
    openModal('Flagged content','MODERATION','<div class="iph-std-loading" role="status"><span class="iph-std-spinner" aria-hidden="true"></span>Loading reports…</div>');
    const draw=()=>forumApi('GET','/api/forum/reports').then(d=>{
      const body=d.reports.length?d.reports.map(r=>`<div class="post" style="margin:0 0 10px"><strong>${esc(r.label||r.targetType)}</strong><div class="dmeta">${esc(r.reason)} · reported by @${esc(r.reporter)} · ${fmt(r.created)}</div>${r.note?`<p style="margin:6px 0 0">${esc(r.note)}</p>`:''}${r.excerpt?`<blockquote style="margin:8px 0;padding:6px 10px;border-left:3px solid #ddd;color:var(--muted)">${esc(r.excerpt)}</blockquote>`:''}<div class="post-actions">${r.threadId?`<button class="btn btn-outline btn-sm" data-open="${esc(r.threadId)}" type="button">View discussion</button>`:''}<button class="btn btn-outline btn-sm" data-resolve="${esc(r.id)}" data-how="remove" type="button">Remove content</button><button class="btn btn-outline btn-sm" data-resolve="${esc(r.id)}" data-how="dismiss" type="button">Dismiss report</button></div></div>`).join(''):'<p style="color:var(--muted)">No open reports.</p>';
      const mb=document.querySelector('#overlay .modal-body');if(mb)mb.innerHTML=body;
    }).catch(e=>{const mb=document.querySelector('#overlay .modal-body');if(mb)mb.innerHTML='<p class="err">'+esc(e.message)+'</p>'});
    window.__forumReportsRedraw=draw;draw();return;
  }"""

PATCHES += [
    ("32", "const save=()=>store(KEY,S);", FORUM_SYNC),
    ("32",
     "const member=id=>id==='me'?(currentUser()||{name:'You',id:'me',me:true}):({...SAMPLE_MEMBERS[id],id,sample:true});",
     "const member=id=>id==='me'?(currentUser()||{name:'You',id:'me',me:true}):SERVER_MEMBERS[id]?{...SERVER_MEMBERS[id],id}:SAMPLE_MEMBERS[id]?({...SAMPLE_MEMBERS[id],id,sample:true}):{name:'Former member',id};"),
    ("32",
     "const role=()=>currentUser()?S.role:'guest';",
     "const role=()=>{if(!currentUser())return 'guest';if(FACC&&FACC.available){const u=FACC.user;if(!u)return 'guest';return u.role==='admin'||u.role==='moderator'?u.role:'member'}return S.role};"),
    ("32",
     "<h4>Demonstration role</h4><select aria-label=\"Demonstration role\" id=\"roleSel\"><option value=\"member\">Registered member</option><option value=\"moderator\">Moderator</option><option value=\"admin\">Administrator</option></select><div class=\"note\">Roles are simulated here so the interface can be reviewed. Real permissions must be enforced by a backend.</div>",
     "<div class=\"note\">Your role: ${role()==='admin'?'Administrator':role()==='moderator'?'Moderator':'Member'}</div>"),
    ("32",
     "S.viewed[id]=(S.viewed[id]||0)+1;save()}",
     "S.viewed[id]=(S.viewed[id]||0)+1;save();if(forumLive)forumApi('POST','/api/forum/threads/'+encodeURIComponent(id)+'/view').catch(()=>{})}"),
    ("32",
     "function addReply(tid,text){if(!need())return;(S.replies[tid]=S.replies[tid]||[]).push({id:'u'+Date.now(),author:'me',memberId:currentUser().memberId||null,date:Date.now(),text,helpful:0});S.follow[tid]=true;save();renderCenter();renderRight();toast('Response posted and saved in this browser. You now follow this discussion.')}",
     "function addReply(tid,text){if(!need())return;const btn=document.querySelector('#replyForm [type=submit]');if(btn)btn.disabled=true;"
     "forumMutate('POST','/api/forum/threads/'+encodeURIComponent(tid)+'/replies',{text}).then(()=>{S.follow[tid]=true;save();renderCenter();renderRight();toast('Response posted. You now follow this discussion.')}).catch(e=>{if(btn)btn.disabled=false;toast(e.message)})}"),
    ("32",
     "const id='q'+Date.now();S.threads.unshift({...v,id,author:'me',memberId:currentUser().memberId||null,created:Date.now(),views:0});S.follow[id]=true;S.draft=null;save();closeModal();renderRight();renderMap();openThread(id);toast('Question published in this browser. Other members will see it once a backend is connected.')});",
     "const btn=f.querySelector('[type=submit]');btn.disabled=true;er.hidden=true;"
     "forumMutate('POST','/api/forum/threads',v).then(d=>{const id=d.created;S.follow[id]=true;S.draft=null;save();closeModal();renderRight();renderMap();openThread(id);toast('Question published.')}).catch(x=>{btn.disabled=false;er.textContent=x.message;er.hidden=false})});"),
    ("32",
     "Demonstration only: file names are recorded with the question. Storing and sharing files requires a production backend.",
     "File uploads are not available yet. Describe drawings in the text, or link to them."),
    ("32",
     "if(S.votes[d.vote]){delete S.votes[d.vote];delete S.voteMembers[d.vote]}else{S.votes[d.vote]=true;S.voteMembers[d.vote]=currentUser().memberId||null}save();renderCenter();renderRight();return}",
     "forumMutate('POST','/api/forum/replies/'+encodeURIComponent(d.vote)+'/vote',{on:!S.votes[d.vote]}).then(()=>{renderCenter();renderRight()}).catch(e=>toast(e.message));return}"),
    ("32",
     "const cur=t.replies.find(r=>r.accepted);S.accepted[t.id]=cur&&cur.id===d.accept?null:d.accept;save();renderCenter();renderRight();toast(S.accepted[t.id]?'Marked as the accepted solution.':'Accepted solution removed.');return}",
     "const cur=t.replies.find(r=>r.accepted),next=cur&&cur.id===d.accept?null:d.accept;"
     "forumMutate('POST','/api/forum/threads/'+encodeURIComponent(t.id)+'/accept',{replyId:next}).then(()=>{renderCenter();renderRight();toast(next?'Marked as the accepted solution.':'Accepted solution removed.')}).catch(e=>toast(e.message));return}"),
    ("32",
     "const t=allThreads().find(x=>x.id===d.closet);S.closed[t.id]=!t.closed;save();renderCenter();toast(S.closed[t.id]?'Discussion closed by moderator.':'Discussion reopened.');return}",
     "const t=allThreads().find(x=>x.id===d.closet),next=!t.closed;"
     "forumMutate('POST','/api/forum/threads/'+encodeURIComponent(t.id)+'/close',{closed:next}).then(()=>{renderCenter();toast(next?'Discussion closed by moderator.':'Discussion reopened.')}).catch(e=>toast(e.message));return}"),
    # Delete buttons (own posts, or any post for moderators) and report targets.
    ("32",
     "<button class=\"btn btn-outline btn-sm\" data-report=\"reply by ${esc(m.name)}\" type=\"button\">Report</button>",
     "${r.author==='me'||canModerate()?`<button class=\"btn btn-outline btn-sm\" data-delpost=\"reply:${r.id}\" type=\"button\">Delete</button>`:''}<button class=\"btn btn-outline btn-sm\" data-report=\"reply by ${esc(m.name)}\" data-rtarget=\"reply:${r.id}\" type=\"button\">Report</button>"),
    ("32",
     "<button class=\"btn btn-outline btn-sm\" data-report=\"discussion: ${esc(t.title)}\" type=\"button\">Report</button></div>",
     "${owner||canModerate()?`<button class=\"btn btn-outline btn-sm\" data-delpost=\"thread:${t.id}\" type=\"button\">Delete discussion</button>`:''}<button class=\"btn btn-outline btn-sm\" data-report=\"discussion: ${esc(t.title)}\" data-rtarget=\"thread:${t.id}\" type=\"button\">Report</button></div>"),
    ("32",
     "  if(d.report){openReport(d.report);return}",
     "  if(d.delpost){const [type,id]=d.delpost.split(':');if(!confirm(type==='thread'?'Delete this discussion and all its replies? This cannot be undone.':'Delete this response? This cannot be undone.'))return;"
     "forumMutate('DELETE','/api/forum/'+(type==='thread'?'threads':'replies')+'/'+encodeURIComponent(id)).then(()=>{if(type==='thread'){openId=null;go()}else renderCenter();renderRight();toast(type==='thread'?'Discussion deleted.':'Response deleted.')}).catch(e=>toast(e.message));return}\n"
     "  if(d.resolve){if(d.how==='remove'&&!confirm('Remove this content for everyone?'))return;"
     "forumApi('POST','/api/forum/reports/'+encodeURIComponent(d.resolve),{action:d.how}).then(()=>{toast(d.how==='remove'?'Content removed.':'Report dismissed.');window.__forumReportsRedraw&&window.__forumReportsRedraw();forumLoad()}).catch(e=>toast(e.message));return}\n"
     "  if(d.report){openReport(d.report,d.rtarget);return}"),
    ("32", "function openReport(what){", "function openReport(what,target){"),
    ("32",
     "Recorded in this browser. A production site sends reports to a moderator queue.",
     "Reports go to the site moderators. They see your username; the person you report does not."),
    ("32",
     "S.reports.push({what,why:$('#rWhy').value,note:$('#rNote').value.trim(),date:Date.now()});save();closeModal();toast('Report recorded. Thank you.')})}",
     "const rep={what,why:$('#rWhy').value,note:$('#rNote').value.trim(),date:Date.now()},[tt,tid]=String(target||'').split(':');"
     "if(!forumLive||!tid){S.reports.push(rep);save();closeModal();toast('Report recorded. Thank you.');return}"
     "forumApi('POST','/api/forum/reports',{targetType:tt,targetId:tid,label:what,reason:rep.why,note:rep.note}).then(()=>{S.reports.push(rep);save();closeModal();toast('Report sent to the moderators. Thank you.')}).catch(x=>toast(x.message))})}"),
    ("32", "function openReports(){", FORUM_REPORTS),
    ("32",
     "openModal(m.name,m.sample?'CONTRIBUTOR PROFILE · SAMPLE MEMBER':'YOUR PROFILE · DEMONSTRATION',",
     "openModal(m.name,m.sample?'CONTRIBUTOR PROFILE · SAMPLE MEMBER':id==='me'?'YOUR PROFILE':'CONTRIBUTOR PROFILE',"),
    ("32",
     "function labelOf(id,a){",
     "function labelOf(id,a){const sm=SERVER_MEMBERS[id];if(sm&&sm.role==='admin')return 'Administrator';if(sm&&sm.role==='moderator')return 'Moderator';"),
    ("32",
     "{syncShared();renderAll()}});",
     "{syncShared();renderAll();forumLoad()}});\nforumLoad();"),
]

PAGE_PATCHES[1] = (
    "pages/forums.html",
    '<div class="demo-bar"><strong>Frontend demonstration.</strong> Posts, votes and sign-in are kept in this browser only.</div>',
    '',  # no notice bar on the forum page
)

# ---------------- Members Chat on the server (main document). Members only: guests see a sign-in prompt.
# Polls /api/chat every 4 s while the panel is open and the tab is visible; only changes since the last poll come back.
CHAT_LIVE = r"""function save(){try{localStorage.setItem(key,JSON.stringify(state))}catch(_e){}}
 const ACC=window.IPH_ACCOUNT||null;
 let liveRoom=null,since=0,serverMsgs=[],timer=null,loadingRoom=null,chatErr='',stick=true,firstLoad=true;
 const serverMode=()=>!!(ACC&&ACC.available),signedIn=()=>serverMode()&&!!ACC.user;
 function api(method,path,body){return fetch(path,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined}).then(async r=>{let d={};try{d=await r.json()}catch(_e){}if(!r.ok)throw Error(d.error||('Request failed ('+r.status+')'));return d})}
 function merge(list){const before=serverMsgs.map(x=>x.id+(x.deleted?'x':'')).join();const by=new Map(serverMsgs.map(x=>[x.id,x]));list.forEach(x=>{if(x.deleted)by.delete(x.id);else by.set(x.id,x)});serverMsgs=[...by.values()].sort((a,b)=>a.created-b.created).slice(-200);return before!==serverMsgs.map(x=>x.id).join()}
 function poll(){if(!signedIn()||panel.hidden)return;const room=state.room;if(liveRoom!==room){liveRoom=room;since=0;serverMsgs=[];firstLoad=true;stick=true}if(loadingRoom===room||document.hidden)return;loadingRoom=room;
  api('GET','/api/chat?room='+encodeURIComponent(room)+(since?'&since='+since:'')).then(d=>{if(d.room!==liveRoom)return;const wasFirst=firstLoad;firstLoad=false;const changed=merge(d.messages);since=d.now;const hadErr=!!chatErr;chatErr='';if(changed||wasFirst||hadErr)drawMessages()}).catch(e=>{if(room!==liveRoom)return;chatErr=e.message;firstLoad=false;drawMessages()}).finally(()=>{if(loadingRoom===room)loadingRoom=null})}
 function startLive(){if(!serverMode())return;clearInterval(timer);poll();timer=setInterval(poll,4000)}
 function stopLive(){clearInterval(timer);timer=null}
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&timer)poll()});
 messages.addEventListener('scroll',()=>{stick=messages.scrollHeight-messages.scrollTop-messages.clientHeight<60});
 function when(t){const d=new Date(t),now=new Date();const time=d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});return d.toDateString()===now.toDateString()?time:d.toLocaleDateString([],{month:'short',day:'numeric'})+' · '+time}
 function initials(n){return String(n||'').trim().split(/\s+/).map(w=>Array.from(w)[0]).filter(Boolean).slice(0,2).join('').toUpperCase()||'?'}
 function drawLive(room){
  const compose=panel.querySelector('.ich-compose'),tag=panel.querySelector('.ich-preview');
  panel.querySelector('.ich-compose-top').style.display='none';
  if(!signedIn()){compose.style.display='none';tag.textContent='Members only';
   const note=el('div','ich-note','Members Chat is for signed-in members. Log in or create a free account to read and join the conversation.');
   const link=el('a','','Log in or register →');link.href='#members-login';link.setAttribute('data-site-link','');link.addEventListener('click',()=>close());note.append(document.createElement('br'),link);messages.append(note);return}
  compose.style.display='';tag.textContent='Live';
  messages.append(el('div','ich-note','Messages are visible to all signed-in members. Keep it professional: moderators can remove messages.'));
  if(chatErr)messages.append(el('div','ich-note',chatErr));
  const list=liveRoom===room.id?serverMsgs:[];
  if(!list.length){const busy=firstLoad||liveRoom!==room.id;const n=el('div',busy?'ich-note iph-std-loading':'ich-note',busy?'Loading messages…':'No messages yet in '+room.label+'. Start the conversation.');if(busy){n.setAttribute('role','status');n.insertAdjacentHTML('afterbegin','<span class="iph-std-spinner" aria-hidden="true"></span>')}messages.append(n)}
  const mod=ACC.user.role==='admin'||ACC.user.role==='moderator';
  list.forEach(item=>{const row=el('div','ich-message'+(item.own?' own':''));const avatar=el('span','ich-avatar',initials(item.author.name));avatar.setAttribute('aria-hidden','true');
   const content=el('div','ich-message-body');const author=el('div','ich-author',String(item.author.name).slice(0,40));
   if(item.author.role==='admin'||item.author.role==='moderator')author.append(el('span','ich-message-badge',item.author.role==='admin'?'Admin':'Moderator'));
   const bubble=el('div','ich-bubble',item.body);const meta=el('div','ich-meta',when(item.created));
   if(item.own||mod){const del=el('button','','Delete');del.type='button';del.dataset.chatDel=item.id;del.style.cssText='margin-left:8px;border:0;background:none;padding:0;color:inherit;text-decoration:underline;cursor:pointer;font:inherit';meta.append(del)}
   content.append(author,bubble,meta);row.append(avatar,content);messages.append(row)});
  if(stick)messages.scrollTop=messages.scrollHeight}
 function sendLive(body){if(!signedIn())return;send.disabled=true;
  api('POST','/api/chat',{room:state.room,body}).then(d=>{textInput.value='';chatErr='';if(liveRoom===d.message.room)merge([d.message]);stick=true;drawMessages()}).catch(e=>{chatErr=e.message;drawMessages()}).finally(()=>{send.disabled=!textInput.value.trim();textInput.focus()})}
 messages.addEventListener('click',event=>{const b=event.target.closest('[data-chat-del]');if(!b)return;if(!confirm('Delete this message for everyone?'))return;
  api('DELETE','/api/chat/'+encodeURIComponent(b.dataset.chatDel)).then(()=>{serverMsgs=serverMsgs.filter(x=>x.id!==b.dataset.chatDel);drawMessages()}).catch(e=>{chatErr=e.message;drawMessages()})});
 if(ACC)ACC.onChange(()=>{liveRoom=null;if(!panel.hidden){drawUser();drawMessages();startLive()}});"""

MAIN_PATCHES = [
    (" function save(){try{localStorage.setItem(key,JSON.stringify(state))}catch(_e){}}", " " + CHAT_LIVE),
    ("textInput.placeholder='Message '+room.short+'...';messages.replaceChildren();",
     "textInput.placeholder='Message '+room.short+'...';messages.replaceChildren();if(serverMode()){drawLive(room);return}"),
    ("let profile,session;try{profile=JSON.parse(localStorage.getItem('iph_member_profile')||'null');session=JSON.parse(localStorage.getItem('iph_member_session')||'false')}catch(_e){}\n  const active=",
     "let profile,session;try{profile=JSON.parse(localStorage.getItem('iph_member_profile')||'null');session=JSON.parse(localStorage.getItem('iph_member_session')||'false')}catch(_e){}\n  if(serverMode()){profile=ACC.profile;session=!!ACC.user}\n  const active="),
    ("panel.querySelector('.ich-user-name').textContent=active?profile.name:'Guest preview';",
     "panel.querySelector('.ich-user-name').textContent=active?profile.name:(serverMode()?'Not signed in':'Guest preview');"),
    ("const id=profile.memberId||profile.username;",
     "const id=(window.IPH_ACCOUNT&&IPH_ACCOUNT.user&&IPH_ACCOUNT.user.id)||profile.memberId||profile.username;"),
    ("drawUser();drawRooms();drawMessages();closeButton.focus()}",
     "drawUser();drawRooms();drawMessages();startLive();closeButton.focus()}"),
    ("function close(){panel.hidden=true;", "function close(){stopLive();panel.hidden=true;"),
    ("state.room=button.dataset.room;save();", "state.room=button.dataset.room;save();if(serverMode())poll();"),
    ("event.preventDefault();const body=textInput.value.trim();if(!body)return;\n",
     "event.preventDefault();const body=textInput.value.trim();if(!body)return;if(serverMode()){sendLive(body);return}\n"),
    ("panel.querySelector('.ich-user-card a').addEventListener('click',()=>{panel.hidden=true;",
     "panel.querySelector('.ich-user-card a').addEventListener('click',()=>{stopLive();panel.hidden=true;"),
    ('aria-label="Open Members Chat preview"', 'aria-label="Open Members Chat"'),
    ('<section id="iphChatPanel" role="dialog" aria-modal="false" aria-label="Members Chat preview" hidden>',
     '<section id="iphChatPanel" role="dialog" aria-modal="false" aria-label="Members Chat" hidden>'),
]

# Google button in English (the site's language), not the visitor's browser language.
PATCHES += [("33", "renderButton(el,{theme:'outline',size:'large',text:'continue_with',width:320})",
             "renderButton(el,{theme:'outline',size:'large',text:'continue_with',width:320,locale:'en'})")]

# Header account menu: when signed in, the "@username" button opens a menu (profile, edit, admin, log out)
# instead of jumping straight to the profile. Applied on top of the header patch above.
ACCOUNT_MENU = r"""if(!A.user){location.hash='#members-login';return}iphAccountMenu($('#loginButton'),A)});
    function iphAccountMenu(btn,A){let m=document.getElementById('iphAccMenu');if(m){m.remove();btn.setAttribute('aria-expanded','false');return}
     const u=A.user,p=A.profile||{},r=btn.getBoundingClientRect(),esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
     m=document.createElement('div');m.id='iphAccMenu';m.setAttribute('role','menu');m.setAttribute('aria-label','Account');
     m.style.cssText='position:fixed;z-index:2147483000;top:'+(r.bottom+8)+'px;right:'+Math.max(8,innerWidth-r.right)+'px;min-width:220px;background:#fff;color:#1d1d1f;border:1px solid #e5e5ea;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.14);padding:6px;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif';
     const item=(act,label,color)=>'<button type="button" role="menuitem" data-acc="'+act+'" style="display:block;width:100%;text-align:left;border:0;background:none;padding:9px 12px;border-radius:8px;font:inherit;cursor:pointer;color:'+(color||'inherit')+'">'+label+'</button>';
     m.innerHTML='<div style="padding:8px 12px 10px;border-bottom:1px solid #eee;margin-bottom:4px"><strong>'+esc(p.name||u.username)+'</strong>'+(u.role==='admin'||u.role==='moderator'?'<div style="color:#6e6e73;font-size:12px">'+(u.role==='admin'?'Admin':'Moderator')+'</div>':'')+'</div>'
      +item('profile','View my profile')+item('edit','Profile settings')+(u.role==='admin'?item('admin','Admin panel'):'')+item('logout','Log out','#c0392b');
     m.querySelectorAll('button').forEach(x=>{x.onmouseenter=x.onfocus=()=>x.style.background='#f2f2f7';x.onmouseleave=x.onblur=()=>x.style.background='none'});
     const close=()=>{m.remove();btn.setAttribute('aria-expanded','false');document.removeEventListener('click',out,true);removeEventListener('keydown',key);removeEventListener('resize',close);removeEventListener('hashchange',close)};
     const out=ev=>{if(!m.contains(ev.target)&&!btn.contains(ev.target))close()},key=ev=>{if(ev.key==='Escape'){close();btn.focus()}};
     m.addEventListener('click',ev=>{const x=ev.target.closest('[data-acc]');if(!x)return;const a=x.dataset.acc;close();
      if(a==='profile')location.hash='#members-profile';else if(a==='edit')location.hash='#members-register';else if(a==='admin')(window.IPH_ROUTE||location).hash='#moderation';
      else if(a==='logout')A.logout().then(()=>location.replace('/'),err=>alert(err.message))});
     document.body.append(m);btn.setAttribute('aria-expanded','true');
     setTimeout(()=>{document.addEventListener('click',out,true);addEventListener('keydown',key);addEventListener('resize',close);addEventListener('hashchange',close)});
     m.querySelector('button').focus()}"""

PATCHES += [
    ("31", "location.hash=A.user?'#members-profile':'#members-login'});", ACCOUNT_MENU),
    ("31", "b.title=u?'Your InhinyeroPH profile':'Log in or register'};",
     "b.title=u?'Account menu':'Log in or register';if(u){b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false')}else{b.removeAttribute('aria-haspopup');b.removeAttribute('aria-expanded')}};"),
]

# Google sign-in moves to the top-level /google page (build/static/google.html). Inside the Members page, which is
# an about:srcdoc frame, location.origin is "null" and Google refuses the request (Error 400: invalid_request).
PATCHES += [("33",
    "const start=()=>{google.accounts.id.initialize({client_id:GOOGLE_CLIENT_ID,callback:onGoogleCredential});google.accounts.id.renderButton(el,{theme:'outline',size:'large',text:'continue_with',width:320,locale:'en'})};",
    "el.innerHTML='<button class=\"btn btn-outline google-btn\" type=\"button\" style=\"display:inline-flex;align-items:center;justify-content:center;gap:10px;width:100%;max-width:320px\">"
    "<svg width=\"18\" height=\"18\" viewBox=\"0 0 48 48\" aria-hidden=\"true\"><path fill=\"#EA4335\" d=\"M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z\"/><path fill=\"#4285F4\" d=\"M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z\"/><path fill=\"#FBBC05\" d=\"M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z\"/><path fill=\"#34A853\" d=\"M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z\"/></svg>"
    "Continue with Google</button>';el.querySelector('button').addEventListener('click',()=>{window.top.location.href='/google'});return;"
    "const start=()=>{};")]

# ---------------- Real names: members are shown by their full name ("Engr." first for PRC-licensed engineers), as the
# server does in publicMember / authorView. The username stays for profile links, log-in and member search.
PATCHES += [
    # Members page: your own card and account menu.
    ("33", "const meMember=()=>me?{...me,certs:", "const meMember=()=>me?{...me,name:me.first&&me.last?(me.licensed?'Engr. ':'')+(me.name||me.first+' '+me.last):'@'+me.username,certs:"),
    ("33", "<h4>${safe(m.name)} · @${safe(m.username)}</h4>", "<h4>${safe(m.name||'@'+m.username)}</h4>"),
    # Profiles never show the @username: member cards, the profile header and the member list rows.
    ("33", "<small>@${safe(member.username)} ${tagOf(member)}</small>", "${tagOf(member)?`<small>${tagOf(member)}</small>`:''}"),
    ("33", "<p>@${safe(member.username)} · ${safe(member.discipline)}${publicTitle?' · '+safe(publicTitle):''}</p>",
     "<p>${[safe(member.discipline),publicTitle&&safe(publicTitle)].filter(Boolean).join(' · ')}</p>"),
    ("33", '<small style="display:block">@${safe(r.m.username)}</small>', ''),
    # Forum: your own posts and menu.
    ("32", "const p=(shared&&sharedOn)?{name:shared.name,", "const p=(shared&&sharedOn)?{name:shared.first&&shared.last?(shared.licensed?'Engr. ':'')+shared.name:'@'+(shared.username||''),"),
]
MAIN_PATCHES += [
    # Footer: Privacy Policy and Terms of Use.
    ('<a href="#aboutUs">About Us</a><a href="#contactUs">Contact Us</a></div>',
     '<a href="#aboutUs">About Us</a><a href="#contactUs">Contact Us</a><a href="#privacy-policy">Privacy Policy</a><a href="#terms-of-use">Terms of Use</a></div>'),
    ('<span>© <span id="currentYear">2026</span> InhinyeroPH · Created for Filipino Engineers Worldwide.</span>',
     '<span>© <span id="currentYear">2026</span> InhinyeroPH · Created for Filipino Engineers Worldwide. · <a href="#privacy-policy">Privacy</a> · <a href="#terms-of-use">Terms</a></span>'),
]
PATCHES += [
    # Username can be changed any time from Edit profile (the server checks format, uniqueness and 5 changes a day).
    ("33", "value=\"${safe(p.username||'')}\" ${edit?'readonly':''} autocomplete=\"username\"/>`,'This is the name shown with your messages. 3–20 lowercase letters, numbers or underscore.')",
     "value=\"${safe(p.username||'')}\" autocomplete=\"username\"/>`,edit?'You can change your username at any time. Your posts and messages show the new one, and you log in with it (or your email). Up to 5 changes a day.':'This is the name shown with your messages. 3–20 lowercase letters, numbers or underscore.')"),
    ("33", "toast(edit?'Profile saved.':",
     "toast(edit?(username!==(p.username||'')?'Profile saved. Your username is now @'+username+'.':'Profile saved.'):"),
]

PAGE_PATCHES += [
    # Contribution form: pre-fill the member's full name (members appear under their real name).
    ("pages/contribution.html", "Object.entries({name:profile.name,discipline:", "Object.entries({name:profile.name||profile.username,discipline:"),
]

# ---------------- One page-header style everywhere (matches Engineering Tools, Cost & Estimate and Board Exam):
# pill "Back to Home", monospace breadcrumb, blue monospace eyebrow, 36px title, grey 13px lead, no card behind.
def std_header_css(scope, back, crumb, eyebrow, h1, lead, head='', sub=''):
    # ':not(#iph-std)' adds id-level specificity: some site rules carry an id inside :is() (e.g. #hero.hero).
    S = lambda sel: ','.join(f'html body {scope} {x.strip()}:not(#iph-std)' for x in sel.split(','))
    css = f"""
{S(back)}{{display:inline-flex!important;align-items:center!important;gap:7px!important;padding:7px 12px!important;margin:0 0 12px!important;border:1px solid rgba(134,134,139,.45)!important;border-radius:999px!important;background:#fff!important;color:#1d1d1f!important;font:700 12px/1.2 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;letter-spacing:normal!important;text-transform:none!important;text-decoration:none!important;box-shadow:none!important;min-height:0!important;width:auto!important}}
{S(back.split(',')[0]+':hover')}{{background:#f5f5f7!important;border-color:rgba(134,134,139,.7)!important}}
{S(crumb)}{{display:flex!important;align-items:center!important;gap:9px!important;flex-wrap:wrap!important;margin:0 0 14px!important;padding:0!important;font:400 12px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace!important;color:#86868b!important;letter-spacing:normal!important;text-transform:none!important}}
{S(crumb+' a')}{{color:#1d1d1f!important;font-weight:600!important;text-decoration:none!important}}
{S(crumb+' a:hover')}{{text-decoration:underline!important}}
{S(crumb+' strong')}{{color:#1d1d1f!important;font-weight:700!important}}
{S(eyebrow)}{{display:block!important;margin:0!important;font:550 10px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace!important;letter-spacing:.12em!important;text-transform:uppercase!important;color:#0071e3!important}}
{S(h1)}{{margin:4px 0 6px!important;padding:0!important;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;font-size:36px!important;font-weight:680!important;line-height:1.08!important;letter-spacing:-.038em!important;color:#1d1d1f!important}}
{S(lead)}{{margin:0!important;max-width:760px!important;font-size:13px!important;line-height:1.65!important;font-weight:400!important;color:#86868b!important}}
"""
    if sub:
        css += f"{S(sub)}{{margin:0 0 5px!important;font-size:15px!important;line-height:1.45!important;font-weight:740!important;color:#1d1d1f!important;letter-spacing:normal!important}}\n"
    if head:
        css += f"{S(head)}{{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding:0!important}}\n"
    css += f"""@media (max-width:760px){{{S(h1)}{{font-size:28px!important;letter-spacing:-.04em!important}}}}
html[data-theme="dark"] body {scope} {back.split(',')[0]}{{background:#1c1c1e!important;color:#f5f5f7!important;border-color:rgba(235,235,245,.25)!important}}
html[data-theme="dark"] body {scope} {h1.split(',')[0]},html[data-theme="dark"] body {scope} {crumb} a,html[data-theme="dark"] body {scope} {crumb} strong{{color:#f5f5f7!important}}
"""
    # The site's own overrides live in @layer iph-reference-priority, whose !important rules beat unlayered ones;
    # joining that layer lets these (more specific) rules win.
    # Some pages also style these in @layer iph-apple74, declared earlier (earlier layers win for !important):
    # put the rules in both layers so the most specific rule wins wherever it is.
    css = css.replace('min-height:0!important;width:auto!important', 'min-height:0!important;width:max-content!important;justify-self:start!important;align-self:flex-start!important')
    return '<style id="iph-std-header">@layer iph-apple74{' + css + '}@layer iph-reference-priority{' + css + '}</style>'

COMMUNITY_HEAD = std_header_css('.iph-community-head', '.iph-community-back', '.iph-community-crumb', '.iph-community-kicker',
                                '.iph-community-title h1', '.iph-community-title p', head='')
# Forum and Members: no white band behind the header, and show the eyebrow like every other section.
COMMUNITY_HEAD = COMMUNITY_HEAD.replace('}</style>',
    'html body .iph-community-head{background:transparent!important;box-shadow:none!important;border:0!important}'
    'html body .iph-community-head .iph-community-title{border-radius:0!important;background:transparent!important}}</style>')

PAGE_PATCHES += [
    ("pages/forums.html", "</body>", COMMUNITY_HEAD + "</body>"),
    ("pages/members.html", "</body>", COMMUNITY_HEAD + "</body>"),
    ("pages/engineeringkit.html", "</body>",
     std_header_css('.ek-module-header', '.ek-back', '.ek-crumb', '.ek-heading .eyebrow', '.ek-heading h1', '.ek-heading p',
                    head='.ek-heading', sub='.ek-heading h2') + "</body>"),
    ("pages/prc-statistics.html", "</body>",
     std_header_css('main', '.iph-page-back', 'nav.crumb', '.modulehead .eyebrow', '.modulehead h1', '.modulehead .lead') + "</body>"),
]

# What's New (main document): same header pieces as the other sections.
MAIN_PATCHES += [
    ('<a class="feature-back" href="#top" data-site-link>← Back to home</a>\n    <h1 id="newsTitle" tabindex="-1">What’s New</h1>',
     '<a class="feature-back iph-wn-back" href="#top" data-site-link>← Back to Home</a>\n'
     '    <nav class="iph-wn-crumb" aria-label="What’s New breadcrumb"><a href="#top" data-site-link>Home</a><span aria-hidden="true">›</span><strong>What’s New</strong></nav>\n'
     '    <div class="iph-wn-head"><div class="iph-wn-eyebrow">Site updates · InhinyeroPH</div><h1 id="newsTitle" tabindex="-1">What’s New</h1>'
     '<p class="iph-wn-lead">New tools, features and fixes, newest first.</p></div>'),
    ('</head>', std_header_css('.news-inner', '.iph-wn-back', '.iph-wn-crumb', '.iph-wn-eyebrow', '.iph-wn-head h1', '.iph-wn-lead')
     .replace('}</style>', 'html body .news-inner .iph-wn-head{margin:0 0 20px!important}}</style>') + '</head>'),
]

MAIN_PATCHES += [
    # Engineering Tools had no "Back to Home" button; every other section has one.
    ('<div class="container sc35-shell">\n    <nav class="sc35-breadcrumb iph-std-breadcrumb"',
     '<div class="container sc35-shell">\n    <a class="feature-back iph-std-back" href="#top">← Back to Home</a>\n    <nav class="sc35-breadcrumb iph-std-breadcrumb"'),
    # Blue eyebrow on Engineering Tools and Cost & Estimate too (Board Exam, Exam Trends, Forum… use blue).
    # iph-apple74 is declared before iph-reference-priority, so its !important rules win there; join it.
    ('</head>', '<style id="iph-std-eyebrow">@layer iph-apple74{'
     'html body :is(#calculators,#cost-estimate,#exams) .iph-std-header :is(.eyebrow,.iph-std-kicker,.sc35-kicker){color:#0071e3!important;font:550 10px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace!important;letter-spacing:.12em!important;text-transform:uppercase!important}'
     'html body #calculators .iph-std-back{display:inline-flex!important;align-items:center!important;gap:7px!important;padding:7px 12px!important;margin:0 0 12px!important;border:1px solid rgba(134,134,139,.45)!important;border-radius:999px!important;background:#fff!important;color:#1d1d1f!important;font:700 12px/1.2 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;text-decoration:none!important;width:max-content!important;justify-self:start!important;align-self:start!important}'
     '}</style></head>'),
]

# ---------------- One tab bar and one search box everywhere.
# Tabs: grey track (#f5f5f7, 1px #e8e8ed, 12px radius, 4px padding); 44px tabs, 14px/600, 8px radius;
# the selected tab is solid blue with white text (as on Board Exam, Cost & Estimate, Forum, Exam Trends).
# The site's shared tab script (asset 82) writes these as inline !important styles, so change its values;
# pages it does not reach get the same look from CSS.
PATCHES += [
    ("82", "function update() {\n      let selected = null;",
     # Pages sit in frames that can be narrow while loading: go by the browser window's width.
     "function update() {\n      let width = view.innerWidth;\n      try { width = view.top.innerWidth; } catch (error) {}\n      const narrow = width <= 760;\n      let selected = null;"),
    ("82", "padding: 'var(--iph-tab-padding, 8px 10px)', 'min-height': 'var(--iph-tab-min-height, 36px)'",
     "padding: narrow ? '8px 12px' : '8px 14px', 'min-height': '44px'"),
    ("82", "'border-radius': toolTabs ? '8px' : '6px'", "'border-radius': '8px'"),
    # Some sections give the track a 54px min-height, which stretches the tabs past 44px.
    ("82", "border: '0px', 'border-radius': '0px', background: 'transparent',",
     "border: '0px', 'border-radius': '0px', background: 'transparent', 'min-height': '0px', height: 'auto',"),
    ("82", "'font-size': 'var(--iph-tab-font-size, 12px)'", "'font-size': narrow ? '13px' : '14px'"),
    ("82", "background: selectedNow ? (toolTabs ? 'var(--tool-selection)' : 'var(--iph-tab-active-color, #0071E3)') : 'transparent',\n"
           "          color: selectedNow ? (toolTabs ? '#005dbb' : '#FFFFFF') : '#1D1D1F',",
     "background: selectedNow ? '#0071E3' : 'transparent',\n          color: selectedNow ? '#FFFFFF' : '#1D1D1F',"),
    ("82", "(toolTabs ? 'inset 0 0 0 1px #c5dfff' : ", "("),
    ("82", "background: selectedNow && !toolTabs ?", "background: selectedNow ?"),
    ("82", "color: selectedNow ? (toolTabs ? '#005dbb' : '#FFFFFF') : '#1D1D1F'\n", "color: selectedNow ? '#FFFFFF' : '#1D1D1F'\n"),
]

def _std_wrap(css):
    return '@layer iph-apple74{' + css + '}@layer iph-reference-priority{' + css + '}'

def _S(scope, sel):
    return ','.join(f'html body {scope} {x.strip()}:not(#iph-std)'.replace('  ', ' ') for x in sel.split(','))

def std_tabs_css(strip, tab, selected):
    T = lambda suffix='': ','.join(f'{t.strip()}{suffix}' for t in tab.split(','))
    sel = ','.join(f'{t.strip()}:is({selected})' for t in tab.split(','))
    hov = ','.join(f'{t.strip()}:not({selected}):hover' for t in tab.split(','))
    return f"""
{_S('', strip)}{{min-height:0!important;height:auto!important;background:#f5f5f7!important;border:1px solid #e8e8ed!important;border-radius:12px!important;padding:4px!important;gap:4px!important;box-shadow:none!important}}
{_S('', T())}{{flex:1 0 auto!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:8px!important;min-height:44px!important;height:auto!important;padding:8px 14px!important;margin:0!important;border:0!important;border-radius:8px!important;background:transparent!important;color:#1d1d1f!important;font-size:14px!important;font-weight:600!important;line-height:1.4!important;letter-spacing:normal!important;text-transform:none!important;text-decoration:none!important;white-space:nowrap!important;box-shadow:none!important}}
{_S('', hov)}{{background:#e8e8ed!important;color:#1d1d1f!important}}
{_S('', sel)}{{background:#0071e3!important;color:#fff!important;box-shadow:0 1px 2px rgba(29,29,31,.078)!important}}
@media (max-width:760px){{{_S('', T())}{{font-size:13px!important;padding:8px 12px!important}}}}
"""

def std_search_css(box, field):
    # One border on the box, none on the field inside it; 48px tall, white, 10px radius, 13px text.
    return f"""
{_S('', box)}{{box-sizing:border-box!important;min-height:48px!important;height:48px!important;background:#fff!important;border:1px solid #d2d2d7!important;border-radius:10px!important;box-shadow:none!important}}
{_S('', box.split(',')[0] + ':focus-within')}{{border-color:#0071e3!important;box-shadow:0 0 0 3px rgba(0,113,227,.15)!important}}
{_S('', field)}{{height:100%!important;min-height:0!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;outline:0!important;font-size:13px!important;color:#1d1d1f!important}}
"""

def std_style(css, sid='iph-std-controls'):
    return f'<style id="{sid}">' + _std_wrap(css) + '</style>'

PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(
        std_tabs_css('#ekQuickNav', '#ekQuickNav > button', '.active,[aria-pressed="true"]') +
        std_search_css('.ek-module-header .ek-search-wrap', '.ek-module-header .ek-search-wrap input')) + "</body>"),
    ("pages/prc-statistics.html", "</body>", std_style(
        std_tabs_css('nav.module-tabs', 'nav.module-tabs > button', '.active,[aria-selected="true"]')) + "</body>"),
    ("pages/forums.html", "</body>", std_style(
        std_tabs_css('.iph-community-tabstrip', '.iph-community-tabstrip > button,.iph-community-tabstrip > a', '[aria-current="true"],[aria-current="page"]') +
        std_search_css('label.search-big', 'label.search-big input')) + "</body>"),
    ("pages/members.html", "</body>", std_style(
        std_tabs_css('.iph-community-tabstrip', '.iph-community-tabstrip > button,.iph-community-tabstrip > a', '[aria-current="true"],[aria-current="page"]')) + "</body>"),
]

MAIN_PATCHES += [
    ('</head>', std_style(
        std_search_css('#calculators .sc35-search', '#calculators .sc35-search input') +
        std_search_css('#exams .iph-ee-combo', '#exams .iph-ee-combo input')
        # The Board Exam field keeps its own left padding (room for the icon).
    ) + '</head>'),
]

# Cost & Estimate (a srcdoc frame inside the main document, so its HTML is escaped here): its tab bar sat in an
# extra white bordered box; drop that box so the grey tab track looks like every other section's.
_COST_TABS = std_style("html body #iph-cost-app .ip36-tabs-wrap:not(#iph-std){background:transparent!important;border:0!important;"
                       "border-radius:0!important;padding:0!important;box-shadow:none!important}", 'iph-std-cost-tabs')
MAIN_PATCHES += [
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     _COST_TABS.replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]

# ---------------- One button style everywhere: pill-shaped, 13px/600, 40px tall (36px/12px for small ones).
# Primary = solid blue, secondary = white with a grey outline (like the "Back to Home" pill).
# No display rule: pages hide/show buttons by changing display.
def std_buttons_css(primary='', secondary='', small='', active=''):
    css = ''
    base = ('border-radius:999px!important;font-size:13px!important;font-weight:600!important;line-height:1.2!important;'
            'min-height:40px!important;height:auto!important;padding:0 18px!important;letter-spacing:normal!important;text-transform:none!important;'
            'text-decoration:none!important;box-shadow:none!important;')
    if primary:
        css += f"{_S('', primary)}{{{base}background:#0071e3!important;color:#fff!important;border:1px solid #0071e3!important}}"
        css += f"{_S('', ','.join(p.strip() + ':hover' for p in primary.split(',')))}{{background:#0062c4!important;border-color:#0062c4!important}}"
    if secondary:
        css += f"{_S('', secondary)}{{{base}background:#fff!important;color:#1d1d1f!important;border:1px solid rgba(134,134,139,.45)!important}}"
        css += f"{_S('', ','.join(p.strip() + ':hover' for p in secondary.split(',')))}{{background:#f5f5f7!important;border-color:rgba(134,134,139,.7)!important}}"
    # Links styled as buttons don't centre their text vertically the way <button> does: make them inline-flex.
    links = ','.join(x.strip() + ':is(a):not([hidden]):not([style*="display: none"]):not([style*="display:none"])' for x in (primary + ',' + secondary).split(',') if x.strip())
    if links:
        css += f"{_S('', links)}{{display:inline-flex!important;align-items:center!important;justify-content:center!important;white-space:nowrap!important}}"
    if active:
        css += f"{_S('', active)}{{background:#0071e3!important;color:#fff!important;border-color:#0071e3!important}}"
    if small:
        # Extra id-level :not() so the small size beats the primary/secondary rules above.
        css += f"{_S('', ','.join(x.strip() + ':not(#iph-std-sm)' for x in small.split(',')))}{{min-height:36px!important;padding:0 14px!important;font-size:12px!important}}"
    return css

_COMMUNITY_BTNS = std_style(std_buttons_css(
    primary='.btn.btn-primary:not(.fab)',
    secondary='.btn.btn-outline,.btn.ghost,.btn:not(.btn-primary):not(.btn-outline):not(.ghost):not(.fab):not(.btn-danger)',
    small='.btn.btn-sm'), 'iph-std-buttons')

PAGE_PATCHES += [
    ("pages/forums.html", "</body>", _COMMUNITY_BTNS + "</body>"),
    ("pages/members.html", "</body>", _COMMUNITY_BTNS + "</body>"),
    # Exam Trends: the chart's segmented Line/Bar and year-range switches stay as they are.
    ("pages/prc-statistics.html", "</body>", std_style(std_buttons_css(
        primary='.btn.primary',
        secondary='.btn:not(.primary):not(.view-switch .btn)',
        active='.btn.active:not(.view-switch .btn)',
        small='.btn:not(.view-switch .btn)'), 'iph-std-buttons') + "</body>"),
    # Tool Kit: its base rule gives every plain button 3px corners; same-specificity rule placed later wins,
    # and class-styled buttons (cards, chips, nav) keep their own look.
    ("pages/engineeringkit.html", "</body>",
     '<style id="iph-std-buttons-kit">button{border-radius:999px;font-weight:600}</style>' +
     std_style(std_buttons_css(primary='button.primary')) .replace('iph-std-controls', 'iph-std-buttons') + "</body>"),
]

MAIN_PATCHES += [
    ('</head>', std_style(std_buttons_css(
        primary='#exams .btn.btn-primary,.news-inner .btn.btn-primary',
        secondary='#exams .btn.btn-outline,.news-inner .btn.btn-outline',
        small='#exams .btn.btn-sm,.news-inner .btn.btn-sm'), 'iph-std-buttons') + '</head>'),
    # Cost & Estimate (escaped srcdoc frame inside the main document).
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_style(std_buttons_css(
         primary='#iph-cost-app .ip36-primary,#iph-cost-app .btn.primary',
         secondary='#iph-cost-app .btn:not(.primary)',
         small='#iph-cost-app .btn.small'), 'iph-std-cost-buttons')
     .replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]

# ---------------- Calculator buttons. Every calculator page links the shared site stylesheet (asset 72), so the
# standard goes there, scoped to sheet pages (the main document is data-iph-sheet="platform" and is left out).
_CALC = 'html[data-iph-sheet]:not([data-iph-sheet="platform"]) body '
_CALC_BTN_CSS = std_buttons_css(
    primary='.btn.primary,.btn.pri,.btn.go,.btn.btn-primary:not(.fab),button.pri,button.primary:not(.btn),'
            ':is(.btns,.btnrow,.actions,.toolbar) > button.pri',
    secondary='.btn:not(.primary):not(.pri):not(.go):not(.btn-primary):not(.fab):not(.dng):not(.danger):not(.view-switch .btn)',
    active='.btn.active:not(.view-switch .btn)',
    small='.btn.small,.btn.tiny,.btn.btn-sm')
# Plain buttons in a calculator's action row (Reset example, Save…) are secondary buttons.
_CALC_BTN_CSS += std_buttons_css(secondary=':is(.btns,.btnrow,.actions,.toolbar) > button:not([class]),button.sec')
_CALC_BTN_CSS += (
    # Danger buttons keep their red, only take the shape.
    f"{_S('', '.btn.dng,.btn.danger')}{{border-radius:999px!important;font-size:13px!important;font-weight:600!important;min-height:40px!important;padding:11px 18px!important}}"
    # Plain buttons without a class: pill corners and the same weight.
    # Segmented switches (.seg) keep their joined shape.
    f"{_S('', 'button:not([class]):not([role=tab]):not(.seg button),button.noprint:not([role=tab]):not(.seg button),button.iph-save-copy,button.add,button.tabadd,button.lg-up')}{{border-radius:999px!important;font-weight:600!important}}"
    # In-calculator view tabs (Calculation sheet / Schedule / MTO): same look as the site's tab bars.
    f"{_S('', '.tabs[role=tablist]')}{{background:#f5f5f7!important;border:1px solid #e8e8ed!important;border-radius:12px!important;padding:4px!important;gap:4px!important}}"
    f"{_S('', '.tabs[role=tablist] [role=tab]')}{{min-height:40px!important;padding:8px 14px!important;border:0!important;border-radius:8px!important;background:transparent!important;color:#1d1d1f!important;font-size:14px!important;font-weight:600!important;box-shadow:none!important}}"
    f"{_S('', '.tabs[role=tablist] [role=tab]:not([aria-selected=true]):hover')}{{background:#e8e8ed!important}}"
    f"{_S('', '.tabs[role=tablist] [role=tab][aria-selected=true]')}{{background:#0071e3!important;color:#fff!important}}"
)
PATCHES += [
    ("72", ("re", r"\Z"), '\n' + _std_wrap(_CALC_BTN_CSS.replace('html body ', _CALC)) + '\n'),
]

# The calculator header (main document): report toolbar buttons and the "Back to Engineering Tools" button.
MAIN_PATCHES += [
    ('</head>', std_style(
        std_buttons_css(secondary='#iph67ReportActions button', small='#iph67ReportActions button') +
        f"{_S('', '#iph67ReportActions button[aria-pressed=true]')}{{border-color:#0071e3!important;color:#0071e3!important}}"
        f"{_S('', '#sc35ToolBack')}{{display:inline-flex!important;align-items:center!important;gap:7px!important;padding:7px 12px!important;"
        "min-height:0!important;border:1px solid rgba(134,134,139,.45)!important;border-radius:999px!important;background:#fff!important;"
        "color:#1d1d1f!important;font:700 12px/1.2 system-ui,-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif!important;box-shadow:none!important}"
        f"{_S('', '#sc35ToolBack:hover')}{{background:#f5f5f7!important}}", 'iph-std-calc-shell') + '</head>'),
]

# Home page (main document): hero, resource cards, learning paths, contributors, contact and About teaser.
# The light-blue pill links become the standard white secondary button.
MAIN_PATCHES += [
    ('</head>', std_style(std_buttons_css(
        # The hero button has its own id-level rule (46px); match it with a more specific selector.
        primary='.btn.btn-primary:not(.fab),#top > .hero .iph20-actions > a.btn.btn-primary',
        secondary='.btn.btn-outline,.iph-resource-card > a,.iph-learn-jump,.section-head > a.inline-link,.wm-ph-toggle,'
                  '.iph-learn-steps button[data-learn-complete]',
        active='.iph-learn-steps button[data-learn-complete][aria-pressed=true]',
        small='.btn.btn-sm,.wm-ph-toggle,.iph-learn-steps button[data-learn-complete]'), 'iph-std-home-buttons') + '</head>'),
]

# ---------------- Form fields and dropdowns: white, 1px #d2d2d7, 10px corners, 40px tall, 14px text, blue focus ring.
# Compact fields (calculator sheets, table cells) keep their size so printed sheets don't reflow, and share the rest.
_FX = (':not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=range]):not([type=file]):not([type=color])'
       ':not([type=submit]):not([type=button]):not([type=image]):not([type=reset])')

def _fields(sel):
    out = []
    for x in sel.split(','):
        x = x.strip()
        if not x:
            continue
        for tag in ('input', 'select', 'textarea'):
            if x.endswith('*'):
                out.append(x[:-1] + tag + (_FX if tag == 'input' else ''))
        if not x.endswith('*'):
            out.append(x + (_FX if x.split()[-1].startswith('input') or x.split()[-1].startswith('#') else ''))
    return ','.join(out)

def std_fields_css(full='', compact=''):
    css = ''
    focus = 'border-color:#0071e3!important;box-shadow:0 0 0 3px rgba(0,113,227,.15)!important;outline:0!important'
    if full:
        f = _fields(full)
        css += (f"{_S('', f)}{{box-sizing:border-box!important;background-color:#fff!important;border:1px solid #d2d2d7!important;"
                "border-radius:10px!important;font-size:14px!important;font-weight:400!important;color:#1d1d1f!important;box-shadow:none!important}")
        inputs = ','.join(x for x in f.split(',') if not x.strip().split(' ')[-1].startswith('textarea') and 'textarea' not in x.split(' ')[-1])
        css += f"{_S('', inputs)}{{min-height:40px!important;height:40px!important;padding:0 12px!important}}"
        sels = ','.join(x for x in f.split(',') if x.strip().split(' ')[-1].startswith('select'))
        if sels:
            css += f"{_S('', sels)}{{padding-right:32px!important}}"
        tas = ','.join(x for x in f.split(',') if x.strip().split(' ')[-1].startswith('textarea'))
        if tas:
            css += f"{_S('', tas)}{{padding:10px 12px!important;line-height:1.5!important}}"
        css += f"{_S('', ','.join(x + ':focus' for x in f.split(',')))}{{{focus}}}"
    if compact:
        c = _fields(compact)
        css += (f"{_S('', c)}{{background-color:#fff!important;border:1px solid #d2d2d7!important;border-radius:6px!important;box-shadow:none!important}}"
                f"{_S('', ','.join(x + ':focus' for x in c.split(',')))}{{{focus}}}")
    return css

PAGE_PATCHES += [
    ("pages/forums.html", "</body>", std_style(std_fields_css(full='.tool-row *,.fld *,.modal form *'), 'iph-std-fields') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_fields_css(full='.fld *,.form *,.modal form *,#findMember'), 'iph-std-fields') + "</body>"),
    ("pages/prc-statistics.html", "</body>", std_style(std_fields_css(full='.filters *,.range-head *,.field *', compact='td *'), 'iph-std-fields') + "</body>"),
    ("pages/engineeringkit.html", "</body>", std_style(std_fields_css(full='main *', compact='td *'), 'iph-std-fields')
     .replace('main input' + _FX, 'main input' + _FX + ':not(#search)') + "</body>"),
    ("pages/contribution.html", "</body>", std_style(std_fields_css(full='form *'), 'iph-std-fields') + "</body>"),
]

MAIN_PATCHES += [
    ('</head>', std_style(std_fields_css(
        full='#contactUs .field *,#exams .prc-select-wrap select,#exams #iphExamCalendarView,#exams #prcMonth,#exams #iphExamUpcomingSort,#exams #iphExamUpcomingSearch'),
        'iph-std-fields') + '</head>'),
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_style(std_search_css('#iph-cost-app .ip36-search-bar', '#iph-cost-app #ip36Search') +
               std_fields_css(full='#iph-cost-app .estimate-meta *,#iph-cost-app form *,#iph-cost-app .field *,#iph-cost-app label *',
                              compact='#iph-cost-app td *'), 'iph-std-cost-fields')
     .replace('input' + _FX, 'input' + _FX + ':not(#ip36Search)')
     .replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]

# Calculators (shared stylesheet, asset 72): compact fields share border, corners and focus ring.
# Title-block fields (.v, .tb-f, .tb-co) are borderless by design and are left alone.
PATCHES += [
    ("72", ("re", r"\Z"), '\n' + _std_wrap(std_fields_css(compact='.f *,.fld *,.field *,td select').replace('html body ', 'html[data-iph-layout="tool"] body ')) + '\n'),
]

# ---------------- Cards: white, 1px #e8e8ed, 16px corners, no resting shadow; clickable cards lift slightly on hover.
# Cards nested inside a card use 12px corners. Background colours that mark a selected/tinted card are kept.
def std_cards_css(cards='', hover='', nested='', keep_bg=''):
    css = ''
    if cards:
        css += f"{_S('', cards)}{{border:1px solid #e8e8ed!important;border-radius:16px!important;box-shadow:none!important}}"
        bg = ','.join(x for x in cards.split(',') if x.strip() and x.strip() not in [k.strip() for k in keep_bg.split(',')])
        if bg:
            css += f"{_S('', bg)}{{background-color:#fff!important}}"
    if hover:
        css += (f"{_S('', hover)}{{transition:border-color .15s ease,box-shadow .15s ease!important}}"
                f"{_S('', ','.join(x.strip() + ':hover' for x in hover.split(',')))}{{border-color:#d2d2d7!important;box-shadow:0 4px 14px rgba(29,29,31,.06)!important}}")
    if nested:
        css += f"{_S('', nested)}{{border-radius:12px!important;box-shadow:none!important}}"
    return css

MAIN_PATCHES += [
    ('</head>', std_style(std_cards_css(
        cards='.iph-resource-card,.iph-learn-list,'
              '#calculators .ref-tool-welcome,#exams .prc-controls,#exams .iph-ee-table-wrap,.news-inner .news-release',
        hover='.iph-resource-card',
        nested='.iph-learn-steps li,.wm-stat') +
        # These home cards have id-level rules of their own: an extra :not(#…) outranks them.
        std_cards_css(cards='.editorial-quick:not(#iph-b),.iph-learn-detail:not(#iph-b),.world-card:not(#iph-b)',
                      hover='.editorial-quick:not(#iph-b)') +
        # Learning-path picker cards keep their selected highlight (tinted background and border); corners only.
        f"{_S('', '.iph-learn-pick:not(#iph-b)')}{{border-radius:16px!important;box-shadow:none!important}}"
        f"{_S('', '.iph-learn-pick:not(#iph-b):not([aria-selected=true])')}{{border-color:#e8e8ed!important}}",
        'iph-std-cards') + '</head>'),
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_style(std_cards_css(cards='#iph-cost-app .ip36-card,#iph-cost-app .ip36-quick-tool',
                             hover='#iph-cost-app .ip36-card,#iph-cost-app .ip36-quick-tool'), 'iph-std-cost-cards')
     .replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]

PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(std_cards_css(
        cards='.category-grid > button,.tile', hover='.category-grid > button,.tile', nested='.drop'), 'iph-std-cards') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_cards_css(
        cards='div.card,aside.left', nested='div.map-stage'), 'iph-std-cards') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_cards_css(
        cards='article.badge,div.stat,article.mcard,div.lb,div.map-card,aside.panel,section.side-panel,div.empty', hover='article.mcard', nested='.map-stage') +
        f"{_S('', 'section.ref-summary')}{{border-radius:16px!important}}", 'iph-std-cards') + "</body>"),
    ("pages/prc-statistics.html", "</body>", std_style(std_cards_css(
        cards='div.card,.coverage-kpi', hover='button.coverage-kpi'), 'iph-std-cards') + "</body>"),
]

# ---------------- Modals and pop-ups.
# Modal: white, 1px #e8e8ed, 20px corners, soft deep shadow; dimmed blurred backdrop; 22px/700 title;
# round grey close button. Pop-overs (menus, account menu): 16px corners, lighter shadow. Toasts: 12px corners.
# Nothing here touches display/position/overflow, so opening, closing and scrolling behave as before.
def std_modal_css(panel='', overlay='', title='', close='', popover='', toast='', dialog_backdrop=False):
    css = ''
    if panel:
        css += f"{_S('', panel)}{{background-color:#fff!important;border:1px solid #e8e8ed!important;border-radius:20px!important;box-shadow:0 24px 60px rgba(29,29,31,.18)!important}}"
    if overlay:
        css += f"{_S('', overlay)}{{background-color:rgba(29,29,31,.5)!important;-webkit-backdrop-filter:blur(6px)!important;backdrop-filter:blur(6px)!important}}"
    if dialog_backdrop:
        css += "dialog::backdrop{background:rgba(29,29,31,.5)!important;-webkit-backdrop-filter:blur(6px)!important;backdrop-filter:blur(6px)!important}"
    if title:
        css += f"{_S('', title)}{{font-size:22px!important;font-weight:700!important;line-height:1.2!important;letter-spacing:-.02em!important;color:#1d1d1f!important}}"
    if close:
        css += (f"{_S('', close)}{{width:36px!important;height:36px!important;min-height:0!important;padding:0!important;border:0!important;border-radius:50%!important;"
                "background:#f5f5f7!important;color:#1d1d1f!important;box-shadow:none!important}"
                f"{_S('', ','.join(x.strip() + ':hover' for x in close.split(',')))}{{background:#e8e8ed!important}}")
    if popover:
        css += f"{_S('', popover)}{{background-color:#fff!important;border:1px solid #e8e8ed!important;border-radius:16px!important;box-shadow:0 12px 32px rgba(29,29,31,.12)!important}}"
    if toast:
        css += f"{_S('', toast)}{{border-radius:12px!important;background-color:#1d1d1f!important;color:#fff!important;font-size:13px!important;font-weight:500!important;box-shadow:0 12px 32px rgba(29,29,31,.25)!important}}"
    return css

_PAGE_MODALS = std_style(std_modal_css(
    panel='.overlay .modal', overlay='.overlay', title='.modal .modal-head h2,.modal .modal-head h3,.modal [id$=Title]',
    close='.modal .modal-head .icon-btn', toast='#toast'), 'iph-std-modals')

PAGE_PATCHES += [
    ("pages/forums.html", "</body>", _PAGE_MODALS + "</body>"),
    ("pages/members.html", "</body>", _PAGE_MODALS + "</body>"),
]

MAIN_PATCHES += [
    ('</head>', std_style(std_modal_css(
        panel='#modalRoot .modal,#iphChatPanel', overlay='.modal-overlay', title='#modalTitle',
        close='#modalRoot .modal-head .icon-btn', popover='.site-menu-panel,#iphAccMenu', toast='#toast',
        dialog_backdrop=True), 'iph-std-modals') + '</head>'),
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_style(std_modal_css(panel='dialog', title='dialog h2,dialog h3', close='dialog .icon-btn', toast='#toast',
                             dialog_backdrop=True), 'iph-std-cost-modals')
     .replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]

# ---------------- Tables: card wrapper (1px #e8e8ed, 16px corners, white); light-grey header row with small
# uppercase grey labels; 13px body text; thin row dividers; faint row hover. Calculator sheet tables are left alone.
def std_table_css(wrap='', table='', head_row=''):
    css = ''
    if wrap:
        css += f"{_S('', wrap)}{{background:#fff!important;border:1px solid #e8e8ed!important;border-radius:16px!important;box-shadow:none!important}}"
    if table:
        T = [t.strip() for t in table.split(',') if t.strip()]
        J = lambda suf: ','.join(t + suf for t in T)
        css += (f"{_S('', J(''))}{{border-collapse:collapse!important;border:0!important;font-size:13px!important}}"
                f"{_S('', J(' th'))}{{background:#f5f5f7!important;color:#6e6e73!important;font-size:11px!important;font-weight:700!important;"
                "text-transform:uppercase!important;letter-spacing:.04em!important;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif!important;padding:10px 14px!important;border:0!important;border-bottom:1px solid #e8e8ed!important}"
                f"{_S('', J(' td'))}{{color:#1d1d1f!important;font-size:13px!important;font-weight:400!important;padding:12px 14px!important;"
                "border:0!important;border-bottom:1px solid #e8e8ed!important;background-color:transparent!important}"
                f"{_S('', J(' tbody tr:last-child td'))}{{border-bottom:0!important}}"
                f"{_S('', J(' tbody tr:hover td'))}{{background-color:#fafafc!important}}")
    if head_row:
        css += (f"{_S('', head_row)}{{background:#f5f5f7!important;border-bottom:1px solid #e8e8ed!important}}"
                f"{_S('', ','.join(h.strip() + ' > *' for h in head_row.split(',')) + ',' + head_row)}{{color:#6e6e73!important;font-size:11px!important;font-weight:700!important;"
                "text-transform:uppercase!important;letter-spacing:.04em!important;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif!important}")
    return css

MAIN_PATCHES += [
    ('</head>', std_style(std_table_css(wrap='#exams .iph-ee-table-wrap', table='#exams .iph-ee-table'), 'iph-std-tables') + '</head>'),
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_style(std_table_css(wrap='#iph-cost-app .table-scroll', table='#iph-cost-app .published-table,#iph-cost-app .table-scroll table'), 'iph-std-cost-tables')
     .replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]
PAGE_PATCHES += [
    ("pages/prc-statistics.html", "</body>", std_style(std_table_css(wrap='.tablewrap', table='.tablewrap table'), 'iph-std-tables') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_table_css(head_row='.dlist .drow-head'), 'iph-std-tables') + "</body>"),
]

# ---------------- Badges and labels: one pill (999px), 11px/600, 2px 8px, no forced uppercase.
# Neutral labels (counts, totals, kinds) are light grey; coloured status labels keep their colours (they carry meaning).
def std_badge_css(neutral='', status=''):
    shape = ('border-radius:999px!important;padding:2px 8px!important;font-size:11px!important;font-weight:600!important;'
             'line-height:16px!important;letter-spacing:normal!important;text-transform:none!important;height:auto!important;min-height:0!important;')
    css = ''
    if neutral:
        css += f"{_S('', neutral)}{{{shape}background:#f5f5f7!important;color:#6e6e73!important;border:0!important;box-shadow:none!important}}"
    if status:
        css += f"{_S('', status)}{{{shape}border:0!important}}"
    return css

# The shared tab script draws count badges in tabs with 4px corners: make them pills too.
PATCHES += [
    ("82", "'min-width': '20px', height: '20px', padding: '0px 6px', 'border-radius': '4px',",
     "'min-width': '20px', height: '20px', padding: '0px 7px', 'border-radius': '999px',"),
    ("82", "'font-size': '12px', 'font-weight': '700',", "'font-size': '11px', 'font-weight': '600',"),
]
MAIN_PATCHES += [
    ('</head>', std_style(std_badge_css(
        neutral='.sc35-card-count,.sc35-total,.iph-resource-kind',
        status='#exams .iph-ee-chip'), 'iph-std-badges') + '</head>'),
]
PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(std_badge_css(neutral='.ek-total'), 'iph-std-badges') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_badge_css(status='span.st'), 'iph-std-badges') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_badge_css(neutral='.ref-disciplines button > span', status='span.tag'), 'iph-std-badges') + "</body>"),
]

# ---------------------------------------------------------------------------
# Headings and text styles: one type scale for every section.
#   section title 21/700 · panel title 17/700 · item title 14/700
#   field label 12/600 · description 13/400 · hint 12/400 · page lead 13/400 grey
def std_type_css(section='', panel='', item='', label='', desc='', hint='', lead=''):
    B = lambda sel: _S('', ','.join(f'{x.strip()}:not(#iph-b)' for x in sel.split(',')))
    rules = [
        (section, 'font-size:21px!important;font-weight:700!important;line-height:1.24!important;letter-spacing:-0.462px!important'),
        (panel, 'font-size:17px!important;font-weight:700!important;line-height:1.3!important;letter-spacing:-0.374px!important'),
        (item, 'font-size:14px!important;font-weight:700!important;line-height:1.35!important;letter-spacing:-0.28px!important'),
        (label, 'font-size:12px!important;font-weight:600!important;line-height:1.4!important;letter-spacing:normal!important;text-transform:none!important;color:#1d1d1f!important'),
        (desc, 'font-size:13px!important;font-weight:400!important;line-height:1.5!important;letter-spacing:normal!important;color:#6e6e73!important'),
        (hint, 'font-size:12px!important;font-weight:400!important;line-height:1.45!important;letter-spacing:normal!important;color:#6e6e73!important'),
        (lead, 'font-size:13px!important;font-weight:400!important;color:#86868b!important'),
    ]
    return ''.join(f'{B(sel)}{{{decl}}}' for sel, decl in rules if sel)

MAIN_PATCHES += [
    ('</head>', std_style(std_type_css(
        section='#estimateSheetTitle',
        panel='#prcMonths .prc-month > h3,#exams .iph-ee-headline > h3,#sc35SectionTitle,#whats-new .news-entry > h3',
        label='#cost-estimate .estimate-meta > label,#exams .iph-exam-discipline-row > label,#prcCalendar .prc-controls > label',
        desc='#refToolWelcome > p',
        hint='#estimateStatus',
        lead='#cost-estimate .iph-std-heading-copy > p'), 'iph-std-type') + '</head>'),
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_style(std_type_css(desc='.ip36-quick-head p'), 'iph-std-type')
     .replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]
PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(std_type_css(
        section='#catHeading,#quick > h2',
        desc='aside > p.muted,#hero > div > p.muted',
        hint='#coverage,#catSection .viewbar > small,#drop p.muted'), 'iph-std-type') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_type_css(
        section='#mapTitle',
        panel='.card.widget h3,#countryPanel > h3',
        desc='#mapTitle ~ p',
        hint='.card.widget p,#countryPanel p.hint'), 'iph-std-type') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_type_css(
        section='#badgePaths .member-section-head > h3,.sec-head h2',
        panel='.members-side .side-panel > h2,.members-side .side-arcana-head > h2,#refMemberSummary > h2',
        label='.filters .fld > label',
        desc='.member-section-head > p,.sec-head p',
        hint='article.badge .badge-body > p,.path-card > p,.side-arcana-body > p'), 'iph-std-type') + "</body>"),
    ("pages/prc-statistics.html", "</body>", std_style(std_type_css(
        item='.latest-item > h3',
        label='#filters .field > label',
        desc='.cardhead p',
        hint='p.mini'), 'iph-std-type') + "</body>"),
]

# ---------------------------------------------------------------------------
# Spacing and padding: one rhythm for every section.
#   back pill 20px below the section top, 36px tall (small-button size)
#   page header: 18px, a #d2d2d7 divider, then 18px to the tabs; tabs to content 18px
#   panels 20px padding, tiles 16px padding, card grids 16px gaps
def std_space_css(top='', back='', header='', strip='', panel='', tile='', grid='', extra=''):
    B = lambda sel: _S('', ','.join(f'{x.strip()}:not(#iph-b)' for x in sel.split(',')))
    rules = [
        (top, 'padding-top:20px!important'),
        (back, 'display:inline-flex!important;align-items:center!important;min-height:36px!important;height:auto!important;'
               'padding:0 14px!important;font-size:12px!important;font-weight:600!important;line-height:1.2!important;box-sizing:border-box!important'),
        (header, 'padding-bottom:18px!important;border-bottom:1px solid #d2d2d7!important;margin-bottom:18px!important'),
        (strip, 'margin-bottom:18px!important'),
        (panel, 'padding:20px!important'),
        (tile, 'padding:16px!important'),
        (grid, 'gap:16px!important'),
    ]
    return ''.join(f'{B(sel)}{{{decl}}}' for sel, decl in rules if sel) + extra

MAIN_PATCHES += [
    ('</head>', std_style(std_space_css(
        top='section#whats-new',
        back='#calculators a.feature-back,#cost-estimate a.feature-back,#exams a.feature-back,#whats-new a.feature-back',
        header='#calculators .sc35-heading,#cost-estimate .feature-heading,#exams .feature-heading,#whats-new .iph-wn-head',
        strip='#exams .unified-tabs-wrapper',
        panel='#refToolWelcome',
        tile='#prcCalendar .prc-controls',
        grid='#prcMonths',
        extra=_S('', '#calculators .sc35-breadcrumb button') + '{padding-top:0!important;padding-bottom:0!important}'
              + _S('', '#calculators .sc35-heading-copy > .sc35-kicker') + '{display:block!important}'),
        'iph-std-space') + '</head>'),
]
PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(std_space_css(
        back='#ekBack',
        header='.ek-heading',
        panel='#hero',
        tile='.tile',
        grid='#quickGrid,.grid:has(> .tile)',
        extra=_S('', '.ek-header-toolbar') + '{row-gap:18px!important}'), 'iph-std-space') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_space_css(
        top='div.container.iph-community-head',
        back='.iph-community-back',
        header='.iph-community-title',
        panel='#center ~ * div.card:not(.widget),main div.card:not(.widget):not(#left)',
        tile='.card.widget',
        grid='#layout,*:has(> .card.widget)',
        extra=_S('', 'div.container.iph-community-head') + '{padding-bottom:0!important}'
              + _S('', 'nav.container:has(.iph-community-tabstrip)') + '{margin-bottom:18px!important}'
              + _S('', 'nav.container .unified-tabs-wrapper') + '{margin-bottom:0!important}'), 'iph-std-space') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_space_css(
        top='div.container.iph-community-head',
        back='.iph-community-back',
        header='.iph-community-title',
        panel='.map-card,#countryPanel,div.stat',
        tile='article.mcard,article.badge,article.path-card',
        grid='*:has(> article.mcard),#badges,#profilePaths,*:has(> div.stat),.members-side,*:has(> .map-card)',
        extra=_S('', 'div.container.iph-community-head') + '{padding-bottom:0!important}'
              + _S('', 'nav.container:has(.iph-community-tabstrip)') + '{margin-bottom:18px!important}'
              + _S('', 'nav.container .unified-tabs-wrapper') + '{margin-bottom:0!important}'), 'iph-std-space') + "</body>"),
    ("pages/prc-statistics.html", "</body>", std_style(std_space_css(
        top='main#top',
        back='.iph-page-back',
        header='.modulehead',
        strip='.unified-tabs-wrapper:has(> nav.module-tabs)',
        tile='.coverage-kpi',
        extra=_S('', 'div.layout:has(> main#top)') + '{padding-top:0!important}'), 'iph-std-space') + "</body>"),
]

# ---------------------------------------------------------------------------
# Icons: one size scale and one stroke weight.
#   tab and search icons 18px · icons inside text buttons 16px · icon-only buttons 18px
#   icon tiles: small 28px box / 16px icon (8px corners), medium 36/20 (10px), large 48/24 (12px)
#   line icons drawn at a 1.8 stroke
def std_icon_css(i18='', i16='', chip_s='', chip_m='', chip_l=''):
    B = lambda sel: _S('', ','.join(f'{x.strip()}:not(#iph-b)' for x in sel.split(',')))
    svg = lambda sel: ','.join(f'{x.strip()} svg' for x in sel.split(','))
    icon = lambda px: f'width:{px}px!important;height:{px}px!important;min-width:{px}px!important;flex:none!important;stroke-width:1.8!important'
    chip = lambda px, r: (f'width:{px}px!important;height:{px}px!important;min-width:{px}px!important;flex:none!important;'
                         f'border-radius:{r}px!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;box-sizing:border-box!important')
    css = ''
    if i18: css += f'{B(i18)}{{{icon(18)}}}'
    if i16: css += f'{B(i16)}{{{icon(16)}}}'
    for sel, box, r, px in ((chip_s, 28, 8, 16), (chip_m, 36, 10, 20), (chip_l, 48, 12, 24)):
        if sel: css += f'{B(sel)}{{{chip(box, r)}}}{B(svg(sel))}{{{icon(px)}}}'
    return css

MAIN_PATCHES += [
    ('</head>', std_style(std_icon_css(
        i18='#sc35Quick > button.tab-btn svg,.iph-exam-tabs > button svg,.sc35-search svg',
        chip_s='.sc35-card-icon'), 'iph-std-icons') + '</head>'),
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_style(std_icon_css(
        i18='.tabs > button.tab svg,.ip36-search-bar svg',
        i16='.ip36-primary svg,.ip36-quick-tool svg',
        chip_m='.ip36-icon'), 'iph-std-icons')
     .replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]
PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(std_icon_css(
        i18='#ekQuickNav > button svg,.ek-search-wrap svg,.tile > button.star svg',
        chip_s='#nav > button > span.cat-icon',
        chip_m='#chips > button > span.cat-icon',
        chip_l='.tile > span.glyph,#drop > .glyph'), 'iph-std-icons') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_icon_css(
        i18='.search-big svg',
        i16='.ref-forum-views > button svg,.iph-community-title .btn svg'), 'iph-std-icons') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_icon_css(
        i18='.iph-community-tabstrip > a svg,.toggle > button svg,button.icon-btn svg'), 'iph-std-icons') + "</body>"),
]

# ---------------------------------------------------------------------------
# Tab icons for Forum and Exam Trends, the two tab bars that had none.
# 18px line icons at a 1.8 stroke, matching the other sections' tabs.
def tab_icon_script(selector, attr, icons):
    import json
    return ("<script id=\"iph-tab-icons\">(function(){var I=" + json.dumps(icons) + ";"
            "function run(){document.querySelectorAll(" + json.dumps(selector) + ").forEach(function(b){"
            "if(b.querySelector('svg.iph-tab-icon'))return;var p=I[b.getAttribute(" + json.dumps(attr) + ")||''];if(!p)return;"
            "b.insertAdjacentHTML('afterbegin','<svg class=\"iph-tab-icon\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" "
            "fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" "
            "style=\"width:18px;height:18px;flex:none\">'+p+'</svg>')})}"
            "run();new MutationObserver(run).observe(document.body,{childList:true,subtree:true})})();</script>")

_FORUM_TAB_ICONS = {
    '': '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/>',
    'design,codes': '<path d="M3 21l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L7 20z"/><path d="M14.5 6.5l3 3"/>',
    'construction,tc': '<path d="M3 18h18"/><path d="M5 18v-3a7 7 0 0 1 14 0v3"/><path d="M10 8.3V5h4v3.3"/>',
    'pm': '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 13l2 2 4-4"/>',
    'careers': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"/>',
}
_TRENDS_TAB_ICONS = {
    'overview': '<path d="M3 20h18"/><path d="M6 20v-7M11 20V5M16 20v-9M21 20v-4"/>',
    'disciplines': '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    'schools': '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3.5 2.5 8.5 2.5 12 0v-5"/>',
    'trends': '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    'regions': '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    'data': '<ellipse cx="12" cy="5.5" rx="8" ry="2.5"/><path d="M4 5.5v13c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-13"/><path d="M4 12c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5"/>',
    'quality': '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.5h.01"/>',
}
PAGE_PATCHES += [
    ("pages/forums.html", "</body>", tab_icon_script('#viewNav > button', 'data-ref-group', _FORUM_TAB_ICONS) + "</body>"),
    ("pages/prc-statistics.html", "</body>", tab_icon_script('nav.module-tabs > button', 'data-page', _TRENDS_TAB_ICONS) + "</body>"),
]

# ---------------------------------------------------------------------------
# Colours: one palette everywhere.
#   text #1d1d1f / #6e6e73 / #86868b · blue text (kickers, links) #0066cc · blue fills #0071e3
#   borders #e8e8ed (soft) and #d2d2d7 (fields) · surfaces #fff, #f5f5f7, light blue #e8f2ff
#   status tints red / orange / green at 12%
def std_color_css(blue_text='', text='', text2='', soft_border='', blue_border='', surface='', blue_bg='',
                  dark_bg='', fill='', red='', orange='', green='', extra=''):
    B = lambda sel: _S('', ','.join(f'{x.strip()}:not(#iph-b)' for x in sel.split(',')))
    rules = [
        (blue_text, 'color:#0066cc!important'),
        (text, 'color:#1d1d1f!important'),
        (text2, 'color:#6e6e73!important'),
        (soft_border, 'border-color:#e8e8ed!important'),
        (blue_border, 'border-color:#c5dfff!important'),
        (surface, 'background-color:#f5f5f7!important'),
        (blue_bg, 'background-color:#e8f2ff!important'),
        (dark_bg, 'background-color:#1d1d1f!important'),
        (fill, 'background-color:#0071e3!important'),
        (red, 'background-color:rgba(255,59,48,.12)!important'),
        (orange, 'background-color:rgba(255,149,0,.12)!important'),
        (green, 'background-color:rgba(52,199,89,.12)!important'),
    ]
    return ''.join(f'{B(sel)}{{{decl}}}' for sel, decl in rules if sel) + extra

MAIN_PATCHES += [
    ('</head>', std_style(std_color_css(
        blue_text='.eyebrow:not(.callout .eyebrow),.sc35-kicker,.iph-std-kicker,.iph-wn-eyebrow,.ph-value-number',
        text2='.wm-stat > small,.editorial-quick span > small',
        soft_border='.sc35-disclaimer,#cost-estimate .container > details,.wm-stage',
        blue_border='#aboutTeaser > .container',
        surface='ol.iph-learn-steps > li,.iph-learn-progress',
        blue_bg='#aboutTeaser > .container',
        dark_bg='.callout',
        red='.prc-event.filing,.prc-key.filing > .prc-legend-icon,.ph-value-number.rose',
        orange='.prc-event.target,.prc-key.target > .prc-legend-icon',
        green='.prc-key.released > .prc-legend-icon')
        + std_fields_css(full='#cost-estimate .estimate-meta *', compact='#cost-estimate .estimate-sheet td *'),
        'iph-std-colors') + '</head>'),
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_style(std_color_css(
        text='.ip36-quick-tool > strong',
        soft_border='.ip36-labor-footnote,.ip36-about',
        red='.ip36-icon.ip36-red'), 'iph-std-colors')
     .replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]
PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(std_color_css(blue_text='.eyebrow'), 'iph-std-colors') + "</body>"),
    ("pages/prc-statistics.html", "</body>", std_style(std_color_css(
        blue_text='.eyebrow',
        fill='.latest-item > .rate',
        red='.card.kpi:nth-child(4) > .symbol'),
        'iph-std-colors') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_color_css(
        blue_text='.iph-community-kicker',
        soft_border='#center,.dlist,.seg,.tagcloud > button,#mapStage',
        surface='.seg'), 'iph-std-colors') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_color_css(
        blue_text='.iph-community-kicker,div.stat > strong',
        soft_border='.filter-row > .toggle,article.mcard .mstats,.card-arcana > .badge-link,#lbPeriod,.members-side > .side-panel,button.icon-btn',
        extra=_S('', '#actTabs > button.tab[aria-pressed="false"]') + '{border-color:rgba(134,134,139,.45)!important}'
              + _S('', '#actTabs > button.tab[aria-pressed="true"]') + '{background-color:#0071e3!important;border-color:#0071e3!important;color:#fff!important}'),
        'iph-std-colors') + "</body>"),
]

# ---------------------------------------------------------------------------
# Motion: one timing everywhere.
#   hover / focus / selected changes 0.15s ease · panels open with a 0.2s fade and 6px rise
#   backdrops fade in over 0.2s · scroll reveals keep their own 0.5s · reduced motion turns it all off
_MOTION_STATE = ('transition-property:background-color,border-color,color,box-shadow,opacity,transform!important;'
                 'transition-duration:.15s!important;transition-timing-function:ease!important')
# translate/scale (not transform) so panels that centre themselves with a transform stay put.
_MOTION_KEYFRAMES = ('@keyframes iph-enter{from{opacity:0;translate:0 6px;scale:.98}to{opacity:1;translate:0 0;scale:1}}'
                     '@keyframes iph-fade{from{opacity:0}to{opacity:1}}')
_MOTION_REDUCE = ('@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;'
                  'animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}')

def std_motion_css(state='', enter='', fade=''):
    B = lambda sel: _S('', ','.join(f'{x.strip()}:not(#iph-b)' for x in sel.split(',')))
    css = ''
    if state: css += f'{B(state)}{{{_MOTION_STATE}}}'
    if enter: css += f'{B(enter)}{{animation:iph-enter .2s cubic-bezier(.2,.8,.2,1) both!important}}'
    if fade: css += f'{B(fade)}{{animation:iph-fade .2s ease both!important}}'
    return css

def std_motion_style(state='', enter='', fade='', escape=False):
    # Keyframes and the reduced-motion rule sit outside the layers so they always apply.
    html = std_style(std_motion_css(state, enter, fade), 'iph-std-motion') + f'<style id="iph-std-motion-base">{_MOTION_KEYFRAMES}{_MOTION_REDUCE}</style>'
    return html.replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') if escape else html

_STATE = ('button:not(.reveal),a:not(.reveal),input,select,textarea,summary,[role=tab],.tab-btn,'
          '.iph-learn-pick,.iph-resource-card,.sc35-discipline-card,article.mcard,.tile,.ip36-card')

MAIN_PATCHES += [
    ('</head>', std_motion_style(
        state=_STATE,
        enter='#modalRoot .modal,#iphChatPanel:not([hidden]),#iphAccMenu:not([hidden]),.site-menu-panel:not([hidden])',
        fade='.modal-overlay') + '</head>'),
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_motion_style(state=_STATE, enter='dialog[open]', escape=True) + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]
PAGE_PATCHES += [
    (page, "</body>", std_motion_style(state=_STATE, enter='.overlay .modal', fade='.overlay') + "</body>")
    for page in ("pages/engineeringkit.html", "pages/forums.html", "pages/members.html", "pages/prc-statistics.html")
]

# ---------------------------------------------------------------------------
# Shadows and borders: one elevation scale, one border weight.
#   resting cards: no shadow · hover: 0 4px 14px (cards standard) · selected tab: 0 1px 2px
#   pop-overs, toasts, tooltips, floating buttons: 0 12px 32px rgba(29,29,31,.12) · modals: 0 24px 60px (modal standard)
#   focus rings: 3px blue · borders 1px solid; footer divider 1px #d2d2d7
_POP_SHADOW = '0 12px 32px rgba(29,29,31,.12)'
def std_depth_css(flat='', pop='', focus='', footer='', active_bar=''):
    B = lambda sel: _S('', ','.join(f'{x.strip()}:not(#iph-b)' for x in sel.split(',')))
    rules = [
        (flat, 'box-shadow:none!important'),
        (pop, f'box-shadow:{_POP_SHADOW}!important'),
        (focus, 'border-color:#0071e3!important;box-shadow:0 0 0 3px rgba(0,113,227,.15)!important'),
        (footer, 'border-top:1px solid #d2d2d7!important'),
        (active_bar, 'box-shadow:inset 3px 0 0 #0071e3!important'),
    ]
    return ''.join(f'{B(sel)}{{{decl}}}' for sel, decl in rules if sel)

MAIN_PATCHES += [
    ('</head>', std_style(std_depth_css(
        flat='.about-card,.method-card,#prcMonths .prc-month',
        pop='.toast,#toast,.dock-menu,.wm-tip,#iphAccMenu,button[aria-label="Open Members Chat"]',
        focus='.browse-search:focus-within,.all-course-search:focus-within'), 'iph-std-depth') + '</head>'),
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_style(std_depth_css(pop='#toast'), 'iph-std-depth')
     .replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]
PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(std_depth_css(pop='#toast,.toast', footer='footer'), 'iph-std-depth') + "</body>"),
    ("pages/prc-statistics.html", "</body>", std_style(std_depth_css(pop='#toast,.toast,.tooltip,#tooltip', footer='footer'), 'iph-std-depth') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_depth_css(pop='#toast', focus='.search-big:focus-within'), 'iph-std-depth') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_depth_css(pop='#toast', focus='.search-big:focus-within',
        active_bar='.members-side nav a[aria-current="true"],.members-side nav a[aria-current="page"]'), 'iph-std-depth') + "</body>"),
]

# ---------------------------------------------------------------------------
# Layouts and grids: one grid system.
#   content column max 1280px, aligned with the header logo on every page
#   sidebars 260px with a 24px gutter on wide screens (>1100px), 235px with 16px below that
#   card grids 16px gaps
def std_grid_css(rules):
    """rules: list of (selector, wide_cols, mid_cols, mid_min) — mid applies from mid_min px to 1100px."""
    css = ''
    for sel, wide, mid, mid_min in rules:
        css += f'@media (min-width:1101px){{{sel}{{grid-template-columns:{wide}!important;column-gap:24px!important}}}}'
        if mid:
            css += f'@media (min-width:{mid_min}px) and (max-width:1100px){{{sel}{{grid-template-columns:{mid}!important;column-gap:16px!important}}}}'
    return css

def std_gap_css(sel):
    return f"{_S('', ','.join(f'{x.strip()}:not(#iph-b)' for x in sel.split(',')))}{{column-gap:16px!important;row-gap:16px!important}}"

_SIDE_L = ('260px minmax(0,1fr)', '235px minmax(0,1fr)')
_SIDE_R = ('minmax(0,1fr) 260px', 'minmax(0,1fr) 235px')

MAIN_PATCHES += [
    ('</head>', std_style(
        std_grid_css([('html body #calculators .sc35-shell:not(#iph-std)', *_SIDE_L, 821)])
        + std_gap_css('#prcMonths'), 'iph-std-grid') + '</head>'),
    ('&lt;style id=&quot;ref-cost&quot;&gt;',
     std_style(std_gap_css('.ip36-cards,.ref-cost-lower'), 'iph-std-grid')
     .replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;') + '&lt;style id=&quot;ref-cost&quot;&gt;'),
]
PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(
        # The page body is the grid here; widen it by its own 24px padding so the content lines up at 1280px.
        'html body:not(#iph-std){max-width:1328px!important}'
        + std_grid_css([('html body:not(#iph-std)', *_SIDE_L, 981)])
        # Phones: stack the sidebar above the content, like the other sidebar pages.
        + '@media (max-width:700px){html body:not(#iph-std){grid-template-columns:minmax(0,1fr)!important}}'
        + std_gap_css('#chips,#quickGrid'), 'iph-std-grid') + "</body>"),
    ("pages/forums.html", "</body>", std_style(
        # Wide screens: left sidebar, topics and the community panel (#right) in its own 260px column, like the
        # Members and Exam Trends side panels. Below 1101px #right spans a full row under the topics.
        std_grid_css([('html body #layout:not(#iph-std):not(#iph-b):not(#iph-g)',
                       '260px minmax(0,1fr) 260px', _SIDE_L[1], 701)])
        + '@media (min-width:1101px){html body #layout:not(#iph-std) > #right{grid-column:3!important;grid-row:1!important}}'
        # Keep grid children and the search row inside their column (it ran 12px off-screen on phones).
        + 'html body #layout:not(#iph-std) > *{min-width:0!important}'
        + 'html body #center .tool-row:not(#iph-std),html body #center .search-big:not(#iph-std){max-width:100%!important;min-width:0!important;box-sizing:border-box!important}',
        'iph-std-grid') + "</body>"),
    ("pages/members.html", "</body>", std_style(
        std_grid_css([('html body .members-shell:not(#iph-std)', *_SIDE_R, 701)])
        + std_gap_css('.filter-row,#feed'), 'iph-std-grid') + "</body>"),
    ("pages/prc-statistics.html", "</body>", std_style(
        std_grid_css([('html body .overview-split:not(#iph-std)', *_SIDE_R, 901)])
        + std_gap_css('.ref-trend-kpis'), 'iph-std-grid') + "</body>"),
]


# ---------------- Footers: every page shows the same site footer.
# The full-page tools (Tool Kit, Forum, Members, Exam Trends, Contribution) run in frames that cover the main
# document, so its footer is hidden there. Forum, Members and Exam Trends had their own copies (each styled
# differently, without the Privacy/Terms links); Tool Kit and Contribution had none. Each frame now shows a clone of
# the main footer with its computed styles (re-copied on resize so its breakpoints follow), and clicks are passed to
# the real footer links so they behave the same. The small page notes share one style.
_SITE_FOOTER_JS = r"""(function(){
var T;try{T=window.top.document}catch(e){return}
if(!T||T===document)return;
var SKIP=/^(width|height|inline-size|block-size|transform-origin|perspective-origin|grid-template-(columns|rows|areas)|margin-(left|right|inline-start|inline-end)|transition.*|animation.*)$/;
var box=null,lastW=0,timer=0;
function copy(s,d){var cs=T.defaultView.getComputedStyle(s),keep=/^(img|svg|path|circle|rect|line|polyline|g)$/i.test(s.tagName)||!!s.closest('.brand');
for(var i=0;i<cs.length;i++){var p=cs[i];if(p.indexOf('--')===0||/^(transition|animation)/.test(p))continue;if(!keep&&SKIP.test(p))continue;d.style.setProperty(p,cs.getPropertyValue(p),'important')}
if(keep)return;var ml=cs.marginLeft,mr=cs.marginRight,c=ml===mr&&parseFloat(ml)>0;
d.style.setProperty('margin-left',c?'auto':ml,'important');d.style.setProperty('margin-right',c?'auto':mr,'important');
if(c&&parseFloat(cs.width)<parseFloat(cs.maxWidth)-0.5)d.style.setProperty('width','calc(100% - '+2*parseFloat(ml)+'px)','important');
if(cs.display.indexOf('grid')>=0){var w=cs.gridTemplateColumns.split(' ').map(parseFloat).filter(function(n){return n>0});
if(w.length)d.style.setProperty('grid-template-columns',w.map(function(n){return 'minmax(0,'+(n/w[0]).toFixed(4)+'fr)'}).join(' '),'important')}}
function place(){var s=box.style,de=document.documentElement;
s.setProperty('grid-column','1 / -1','important');s.setProperty('position','relative','important');s.setProperty('z-index','30','important');s.setProperty('margin-left','0px','important');s.setProperty('margin-right','0px','important');
s.setProperty('max-width','none','important');s.setProperty('box-sizing','border-box','important');s.setProperty('width',de.clientWidth+'px','important');
s.setProperty('margin-left',-(box.getBoundingClientRect().left+(window.scrollX||0))+'px','important');
s.setProperty('margin-bottom',-(parseFloat(getComputedStyle(document.body).paddingBottom)||0)+'px','important')}
function build(){var src=T.querySelector('body > footer');if(!src||!src.querySelector('.footer-grid')||!document.body)return;
lastW=document.documentElement.clientWidth;var cl=src.cloneNode(true),a=[src].concat([].slice.call(src.querySelectorAll('*'))),b=[cl].concat([].slice.call(cl.querySelectorAll('*'))),i;
for(i=0;i<a.length;i++)copy(a[i],b[i]);
for(i=0;i<b.length;i++){b[i].removeAttribute('id');b[i].removeAttribute('class')}
var la=src.querySelectorAll('a,button');[].forEach.call(cl.querySelectorAll('a,button'),function(el,k){var o=la[k];if(!o)return;
if(o.href)el.setAttribute('href',o.href);el.setAttribute('target','_top');
el.addEventListener('click',function(e){if(e.ctrlKey||e.metaKey||e.shiftKey||e.button)return;e.preventDefault();o.click()})});
cl.setAttribute('data-iph-site-footer','');
if(box)box.replaceWith(cl);else{var old=document.querySelector('footer:not([data-iph-site-footer]) .footer-grid');old=old&&old.closest('footer');
if(old){old.style.setProperty('display','none','important');old.after(cl)}else document.body.appendChild(cl)}
box=cl;place()}
function soon(){clearTimeout(timer);timer=setTimeout(function(){if(!box||document.documentElement.clientWidth!==lastW)build();else place()},150)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build);else build();
window.addEventListener('load',function(){box?place():build()});window.addEventListener('resize',soon);
})();"""
_NOTE_FOOTER_CSS = ('html body footer:not([data-iph-site-footer]):not(:has(.footer-grid)):not(#iph-std):not(#iph-b){'
                    'margin:32px 0 0!important;padding:16px 0 0!important;border:0!important;border-top:1px solid #d2d2d7!important;'
                    'background:none!important;box-shadow:none!important;font-size:12px!important;line-height:1.5!important;'
                    'color:#6e6e73!important;text-align:left!important}')
PAGE_PATCHES += [
    (page, "</body>", std_style(_NOTE_FOOTER_CSS, 'iph-std-footer')
     + '<script id="iph-site-footer">' + _SITE_FOOTER_JS + '</script></body>')
    for page in ("pages/engineeringkit.html", "pages/forums.html", "pages/members.html",
                 "pages/prc-statistics.html", "pages/contribution.html")
]
# ---------------- Compact footer on phones (640 px wide and less). The four footer columns stacked into a 1,000 px
# block, taller than the screen. On phones: a smaller logo, About and Contact on one line, the three link lists as
# one wrapped block of links without their headings (the header's Menu has the same pages), no Back to Top, and
# tighter spacing. The framed tool pages copy these styles (_SITE_FOOTER_JS above copies computed styles), so they
# get the same footer. The site's footer rules are !important inside the cascade layer iph-reference-priority (the
# "ref-layout" style), which beats any !important outside a layer: these rules join that same layer, later, so
# they win there by the usual order.
_FOOTER_COMPACT_CSS = (
    '@layer iph-reference-priority{@media (max-width:640px){'
    'html body>footer{margin-top:20px!important;padding:18px 0 calc(12px + env(safe-area-inset-bottom,0px))!important}'
    'html body>footer .footer-grid{display:block!important}'
    'html body>footer .footer-col{display:inline!important;margin:0!important;padding:0!important}'
    'html body>footer .footer-col.ip36-footer-about{display:block!important;margin:0 0 10px!important;padding:0 0 10px!important;border-bottom:1px solid #e8e8ed!important}'
    'html body>footer .footer-col h4{display:none!important}'
    'html body>footer .footer-col .brand{display:inline-block!important;margin:0!important}'
    'html body>footer .iph-brand-window{width:112px!important;margin:0!important}'
    'html body>footer .footer-desc{margin:6px 0 2px!important;font-size:12px!important;line-height:1.45!important}'
    'html body>footer .footer-col a:not(.brand){display:inline-block!important;margin:0 16px 0 0!important;padding:0!important;'
    'font-size:13px!important;line-height:32px!important}'
    'html body>footer .footer-col a[href="#top"]:not(.brand){display:none!important}'
    'html body>footer .footer-bottom{margin-top:10px!important;padding-top:10px!important;gap:4px!important;font-size:11px!important;line-height:1.45!important}'
    '}}')
MAIN_PATCHES += [('</head>', '<style id="iph-footer-compact">' + _FOOTER_COMPACT_CSS + '</style></head>')]

PAGE_PATCHES += [
    # Contribution's note sat outside the content column; line it up with <main> (1280px max, 24px gutters).
    ("pages/contribution.html", "</body>", std_style(
        'html body > footer:not([data-iph-site-footer]):not(#iph-std):not(#iph-b):not(#iph-c){'
        'box-sizing:border-box!important;width:auto!important;max-width:1280px!important;'
        'margin-left:max(24px,calc((100% - 1280px) / 2))!important;margin-right:max(24px,calc((100% - 1280px) / 2))!important}',
        'iph-std-footer-note') + "</body>"),
]


# ---------------- Page headers: back pill, breadcrumb, kicker, title, lead and a divider, the same on every page.
_HEAD_LEAD = 'font-size:13px!important;font-weight:400!important;line-height:21.45px!important;color:#86868b!important;letter-spacing:normal!important;margin:0!important'
MAIN_PATCHES += [
    # Calculators: its bold sub-title read as a second heading; style it as part of the grey lead like other pages.
    ('</head>', std_style('html body #calculators .sc35-heading-copy > h2:not(#iph-std):not(#iph-b){' + _HEAD_LEAD + '}',
                          'iph-std-head') + '</head>'),
]
_CONTRIB_HEAD_JS = r"""(function(){function run(){var m=document.querySelector('body > main'),h=m&&m.querySelector(':scope > section.hero');
if(!h||document.querySelector('.iph-std-hback'))return;var w=document.createElement('div');
w.innerHTML='<a class="iph-std-hback" href="#">← Back to Home</a><nav class="iph-std-hcrumb" aria-label="Breadcrumb"><a href="#">Home</a><span aria-hidden="true">›</span><strong>Contribute</strong></nav>';
[].forEach.call(w.querySelectorAll('a'),function(a){a.addEventListener('click',function(e){e.preventDefault();try{window.top.location.hash='top'}catch(_){var b=document.getElementById('returnSite');if(b)b.click()}})});
m.insertBefore(w.firstChild,h);m.insertBefore(w.firstChild,h)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run()})();"""
_MONO = 'ui-monospace,SFMono-Regular,Consolas,monospace'
_SANS = 'system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif'
PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(
        'html body .ek-heading h1 + h2:not(#iph-std):not(#iph-b){' + _HEAD_LEAD + '}', 'iph-std-head') + "</body>"),
    # Forum and Members: the same divider under the header as the other pages.
    *[(page, "</body>", std_style(
        'html body .iph-community-title:not(#iph-std):not(#iph-b){padding-bottom:18px!important;'
        'border-bottom:1px solid #d2d2d7!important;margin-bottom:18px!important}', 'iph-std-head') + "</body>")
      for page in ("pages/forums.html", "pages/members.html")],
    # Contribution: drop its second logo bar (the site header is already above it) and give it the standard
    # back pill, breadcrumb and header in place of the card-style hero.
    ("pages/contribution.html", "</body>", std_style(
        'html body > header:not(#iph-std){display:none!important}'
        'html body > main:not(#iph-std){margin-top:20px!important;padding-top:0!important}'
        'html body a.iph-std-hback:not(#iph-std){display:inline-flex!important;align-items:center!important;gap:7px!important;'
        'height:36px!important;padding:0 14px!important;border:1px solid rgba(134,134,139,.45)!important;border-radius:999px!important;'
        'background:#fff!important;color:#1d1d1f!important;font:600 12px/14.4px ' + _SANS + '!important;text-decoration:none!important;'
        'margin:0 0 12px!important;box-sizing:border-box!important}'
        'html body a.iph-std-hback:not(#iph-std):hover{background:#f5f5f7!important}'
        'html body nav.iph-std-hcrumb:not(#iph-std){display:flex!important;align-items:center!important;gap:9px!important;'
        'margin:0 0 14px!important;font:400 12px/17.4px ' + _MONO + '!important;color:#86868b!important}'
        'html body nav.iph-std-hcrumb:not(#iph-std) a{color:#1d1d1f!important;font-weight:600!important;text-decoration:none!important}'
        'html body nav.iph-std-hcrumb:not(#iph-std) strong{color:#1d1d1f!important;font-weight:700!important}'
        'html body main > section.hero:not(#iph-std):not(#iph-b){padding:0 0 18px!important;margin:0 0 18px!important;border:0!important;'
        'border-bottom:1px solid #d2d2d7!important;border-radius:0!important;background:none!important;box-shadow:none!important}'
        'html body main > section.hero:not(#iph-std) > .eyebrow{font:550 10px/15px ' + _MONO + '!important;letter-spacing:1.2px!important;'
        'text-transform:uppercase!important;color:#0066cc!important;margin:0!important}'
        'html body main > section.hero:not(#iph-std) > h1{font:680 36px/38.88px ' + _SANS + '!important;letter-spacing:-1.368px!important;'
        'color:#1d1d1f!important;margin:4px 0 6px!important}'
        'html body main > section.hero:not(#iph-std) > p{' + _HEAD_LEAD + ';max-width:760px!important}'
        'html body main > section.hero:not(#iph-std) > small{display:block!important;font-size:12px!important;line-height:1.5!important;'
        'color:#86868b!important;margin:6px 0 0!important}'
        '@media (max-width:760px){html body main > section.hero:not(#iph-std) > h1{font-size:28px!important;line-height:30.24px!important;letter-spacing:-.04em!important}}',
        'iph-std-head')
     + '<script id="iph-std-head-js">' + _CONTRIB_HEAD_JS + '</script></body>'),
]


# ---------------- Sidebars: one look for navigation lists and one for info panels.
# Navigation lists (Calculators, Tool Kit, Forum, Members' discipline and section links) sit on the page with no
# card: 40px items with 10px corners, 12px semibold labels, grey pill counts, a light hover and the white active
# item with the blue side bar Members already used. Info panels (Members, Exam Trends, Contribution) are the
# standard white cards with 16px corners, 17px titles and 16px between them.
def std_side_css(bare='', item='', active='', count='', title='', panel='', panel_title='', stack=''):
    def q(sels, suffix=''):
        return ','.join(f'html body {s.strip()}:not(#iph-std):not(#iph-b):not(#iph-g){suffix}' for s in sels.split(',') if s.strip())
    css = ''
    if bare:
        css += f'{q(bare)}{{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding-left:0!important;padding-right:0!important}}'
    if item:
        css += (f'{q(item)}{{min-height:40px!important;padding:8px 10px!important;border-radius:10px!important;gap:10px!important;'
                'font-size:12px!important;font-weight:600!important;line-height:1.3!important;color:#1d1d1f!important;'
                'background:transparent!important;border:0!important;box-shadow:none!important;text-align:left!important;box-sizing:border-box!important}'
                f'{q(item, ":hover")}{{background:rgba(29,29,31,.05)!important}}')
    if active:
        css += f'{q(active)},{q(active, ":hover")}{{background:#fff!important;color:#1d1d1f!important;box-shadow:inset 3px 0 0 #0071e3!important}}'
    if count:
        css += (f'{q(count)}{{font-size:11px!important;font-weight:600!important;line-height:1.4!important;color:#6e6e73!important;'
                'background:rgba(29,29,31,.06)!important;padding:2px 8px!important;border-radius:999px!important;margin-left:auto!important}')
    if title:
        css += f'{q(title)}{{font-size:17px!important;font-weight:700!important;letter-spacing:-.374px!important;line-height:1.25!important;color:#1d1d1f!important;margin:0 0 10px!important}}'
    if panel:
        css += f'{q(panel)}{{background:#fff!important;border:1px solid #e8e8ed!important;border-radius:16px!important;box-shadow:none!important}}'
    if panel_title:
        css += f'{q(panel_title)}{{font-size:17px!important;font-weight:700!important;letter-spacing:-.374px!important;line-height:1.25!important}}'
    if stack:
        css += f'{q(stack)}{{display:flex!important;flex-direction:column!important;gap:16px!important}}{q(stack, " > *")}{{margin-top:0!important;margin-bottom:0!important}}'
    return css
MAIN_PATCHES += [
    ('</head>', std_style(std_side_css(
        item='#calculators aside.ref-tool-sidebar .sc35-discipline-card',
        active='#calculators aside.ref-tool-sidebar .sc35-discipline-card[aria-pressed="true"]',
        count='#calculators aside.ref-tool-sidebar .sc35-card-count',
        title='#calculators aside.ref-tool-sidebar .sc35-section-title h3'), 'iph-std-side') + '</head>'),
]
PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(std_side_css(
        item='aside nav > button', active='aside nav > button[aria-pressed="true"]', count='aside nav > button > b.cat-count',
        title='aside .ek-sidebar-title'), 'iph-std-side') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_side_css(
        bare='aside.left', item='aside.left button', active='aside.left button[aria-current="true"]')
        # It stays in view while scrolling: give it the page colour so nothing shows through it.
        + 'html body aside.left:not(#iph-std):not(#iph-b):not(#iph-g):not(#iph-s){background:#f5f5f7!important}', 'iph-std-side') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_side_css(
        item='.members-side .ref-disciplines > button,.members-side .side-links a',
        active='.members-side .side-links a[aria-current="true"],.members-side .side-links a[aria-current="page"]',
        count='.members-side .ref-disciplines > button > span',
        panel='.members-side > .side-panel', panel_title='.members-side > section > h2,.members-side > nav > h2,.members-side .side-arcana-head > h2',
        stack='.members-side'), 'iph-std-side') + "</body>"),
    ("pages/prc-statistics.html", "</body>", std_style(std_side_css(
        panel='section.card', panel_title='section.latest-panel h2'), 'iph-std-side') + "</body>"),
    ("pages/contribution.html", "</body>", std_style(std_side_css(
        panel='section.panel', panel_title='aside.side section.panel h2', stack='aside.side')
        + 'html body aside.side section.panel:not(#iph-std):not(#iph-b){padding:16px!important}', 'iph-std-side') + "</body>"),
]


# ---------------- Toolbars: search bars and filter rows look and space the same everywhere.
# Search bars are 48px with 10px corners, 14px inset and a 10px icon gap. Filter rows are one wrapping row with
# 12px gaps, aligned on their bottom edge, fields sharing the width (labels 12px semibold, 6px above the field),
# and buttons in them 40px tall so they line up with the fields. Members' 2x2 grid and Forum's row, which left
# "Latest activity" alone on a second line, now fit on one row on desktop.
def std_toolbar_css(search='', search_input='', row='', field='', label='', button='', fixed=''):
    def q(sels, suffix=''):
        return ','.join(f'html body {s.strip()}:not(#iph-std):not(#iph-b):not(#iph-g){suffix}' for s in sels.split(',') if s.strip())
    css = ''
    if search:
        css += (f'{q(search)}{{display:flex!important;align-items:center!important;height:48px!important;min-height:48px!important;'
                'padding:0 14px!important;gap:10px!important;border-radius:10px!important;box-sizing:border-box!important}')
    if search_input:
        css += f'{q(search_input)}{{font-size:14px!important;height:100%!important;padding:0!important}}'
    if row:
        css += (f'{q(row)}{{display:flex!important;flex-wrap:wrap!important;align-items:flex-end!important;'
                'column-gap:12px!important;row-gap:12px!important;grid-template-columns:none!important}')
    if field:
        css += f'{q(field)}{{flex:1 1 140px!important;width:auto!important;min-width:0!important;max-width:none!important}}'
    if fixed:
        css += f'{q(fixed)}{{flex:0 0 auto!important}}'
    if label:
        css += f'{q(label)}{{display:block!important;font-size:12px!important;font-weight:600!important;line-height:1.4!important;color:#1d1d1f!important;margin:0 0 6px!important}}'
    if button:
        css += f'{q(button)}{{height:40px!important;min-height:40px!important}}'
    return css
MAIN_PATCHES += [
    ('</head>', std_style(std_toolbar_css(search='#calculators .sc35-search', search_input='#calculators #sc35Search'),
                          'iph-std-toolbar') + '</head>'),
]
PAGE_PATCHES += [
    ("pages/engineeringkit.html", "</body>", std_style(std_toolbar_css(
        search='.ek-search-wrap', search_input='.ek-search-wrap #search'), 'iph-std-toolbar') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_toolbar_css(
        search='#center .search-big', search_input='#center .search-big #q', row='#center .tool-row',
        field='#center .tool-row > select', fixed='#center .tool-row > .btn'), 'iph-std-toolbar') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_toolbar_css(
        row='.filters .filter-row', field='.filters .filter-row > .fld', fixed='.filters .filter-row > .toggle',
        label='.filters .filter-row > .fld > label'), 'iph-std-toolbar') + "</body>"),
    ("pages/prc-statistics.html", "</body>", std_style(std_toolbar_css(
        row='form#filters', label='form#filters > .field > label', button='form#filters > .btn')
        + 'html body form#filters:not(#iph-std) > .field{gap:0!important}', 'iph-std-toolbar') + "</body>"),
]


# ---------------- Empty states: centered, 32px x 20px padding, a 15px semibold title, 13px grey text and any
# buttons 14px below. On their own they are the standard white card; inside a card (Forum topics, Members
# leaderboard, Calculators results) they sit flat so there is no card within a card.
def std_empty_css(card='', flat='', title='', text='', action=''):
    def q(sels, suffix=''):
        return ','.join(f'html body {s.strip()}:not(#iph-std):not(#iph-b):not(#iph-g){suffix}' for s in sels.split(',') if s.strip())
    base = ('display:block!important;text-align:center!important;padding:32px 20px!important;min-height:0!important;'
            'font-size:13px!important;line-height:1.5!important;color:#6e6e73!important;box-sizing:border-box!important;')
    css = ''
    if card:
        css += f'{q(card)}{{{base}background:#fff!important;border:1px solid #e8e8ed!important;border-radius:16px!important;box-shadow:none!important}}'
    if flat:
        css += f'{q(flat)}{{{base}background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important}}'
    if title:
        css += f'{q(title)}{{display:block!important;font-size:15px!important;font-weight:600!important;line-height:1.35!important;color:#1d1d1f!important;margin:0 0 4px!important}}'
    if text:
        css += f'{q(text)}{{font-size:13px!important;line-height:1.5!important;color:#6e6e73!important;margin:0!important}}'
    if action:
        css += f'{q(action)}{{margin-top:14px!important}}'
    return css
MAIN_PATCHES += [
    ('</head>', std_style(std_empty_css(
        flat='#calculators #sc35Empty', card='#calculators .ref-tool-welcome', text='#calculators .ref-tool-welcome p'),
        'iph-std-empty') + '</head>'),
]
PAGE_PATCHES += [
    # Tool Kit wrote "No matching tools." as bare text into the tool grid.
    ("pages/engineeringkit.html", "</body>", std_style(std_empty_css(card='#grid:not(:empty):not(:has(*))'), 'iph-std-empty') + "</body>"),
    ("pages/forums.html", "</body>", std_style(std_empty_css(
        flat='#center .empty', title='#center .empty > strong', action='#center .empty > div'), 'iph-std-empty') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_empty_css(
        flat='p.lb-empty', card='div.empty', title='div.empty > h3', text='div.empty > p', action='div.empty > .btn')
        + 'html body div.empty.directory-empty:not(#iph-std):not(#iph-b):not(#iph-g){display:block!important}', 'iph-std-empty') + "</body>"),
]


# ---------------- Loading states: one spinner (16px blue-on-grey ring, 0.8 s, as Tool Kit's busy icon) beside 13px
# grey text, centered with the empty-state padding. Pages fetched into frames show it too (build/split.py).
# Forum and Members mark the page while their server data loads, so "No discussions/members match" is not shown
# before the list has arrived.
def std_loading_css(empty='', label=''):
    css = ('.iph-std-loading:not(#iph-std){display:flex!important;align-items:center!important;justify-content:center!important;'
           'gap:8px!important;padding:32px 20px!important;font-size:13px!important;line-height:1.5!important;color:#6e6e73!important;text-align:center!important}'
           '.iph-std-spinner:not(#iph-std),html.iph-loading .iph-std-empty-loading::before{content:""!important;flex:none!important;display:inline-block!important;'
           'width:16px!important;height:16px!important;box-sizing:border-box!important;border:2px solid #e8e8ed!important;'
           'border-top-color:#0071e3!important;border-radius:50%!important;animation:iph-spin .8s linear infinite!important}'
           '@keyframes iph-spin{to{transform:rotate(360deg)}}'
           '@media (prefers-reduced-motion:reduce){.iph-std-spinner:not(#iph-std){animation-duration:2.4s!important}}')
    if empty:
        sel = ','.join(f'html.iph-loading body {e.strip()}' for e in empty.split(','))
        css += (f'{",".join(s + ":not(#iph-std):not(#iph-b):not(#iph-g):not(#iph-l)" for s in sel.split(","))}'
                '{display:flex!important;align-items:center!important;justify-content:center!important;gap:8px!important;font-size:0!important}'
                f'{",".join(s + ":not(#iph-std):not(#iph-b):not(#iph-g):not(#iph-l) > *:not(#iph-std)" for s in sel.split(","))}{{display:none!important}}'
                f'{",".join(s + "::before" for s in sel.split(","))}{{content:""!important;flex:none!important;width:16px!important;height:16px!important;'
                'box-sizing:border-box!important;border:2px solid #e8e8ed!important;border-top-color:#0071e3!important;border-radius:50%!important;'
                'animation:iph-spin .8s linear infinite!important}'
                f'{",".join(s + "::after" for s in sel.split(","))}{{content:"{label}"!important;font-size:13px!important;color:#6e6e73!important}}')
    return css
MAIN_PATCHES += [
    ('</head>', std_style(std_loading_css(), 'iph-std-loading') + '</head>'),
]
PAGE_PATCHES += [
    ("pages/forums.html", "</body>", std_style(std_loading_css('#center .empty', 'Loading discussions…'), 'iph-std-loading') + "</body>"),
    ("pages/members.html", "</body>", std_style(std_loading_css('div.empty.directory-empty', 'Loading members…'), 'iph-std-loading') + "</body>"),
    # Tool Kit's processing card uses the same spinner already; give it the standard card corners.
    ("pages/engineeringkit.html", "</body>", std_style(
        'html body #ekProgress:not(#iph-std):not(#iph-b){border-radius:16px!important}', 'iph-std-loading') + "</body>"),
]


# ---------------- Engineering Board Exams page.
MAIN_PATCHES += [
    ('</head>', std_style(
        # The calendar sat on a borderless white panel with no padding; let its cards sit on the page like elsewhere.
        'html body #exams #prcCalendar:not(#iph-std):not(#iph-b){background:transparent!important;border-radius:0!important;box-shadow:none!important}'
        # Month cards of 4, 5 and 6 weeks were three different heights.
        'html body #exams #prcMonths:not(#iph-std):not(#iph-b){align-items:stretch!important}'
        'html body #exams #prcMonths:not(#iph-std) > .prc-month{height:auto!important}'
        # Month arrows: the standard round white secondary button, like Today beside them.
        'html body #exams :is(#prcPrev,#prcNext):not(#iph-std):not(#iph-b){width:40px!important;height:40px!important;padding:0!important;'
        'border-radius:999px!important;background:#fff!important;border:1px solid rgba(134,134,139,.45)!important}'
        'html body #exams :is(#prcPrev,#prcNext):not(#iph-std):not(#iph-b):hover{background:#f5f5f7!important}'
        # "Earliest first" was clipped and ran under the arrow in a 98px field.
        'html body #exams #iphExamUpcomingSort:not(#iph-std):not(#iph-b){width:auto!important;min-width:160px!important;'
        'padding-right:36px!important;flex:0 0 auto!important}'
        # "Clear search" was an underlined text link; other pages use an outline "Clear filters" button.
        'html body #exams #iphExamClearSearch:not(#iph-std):not(#iph-b){display:inline-flex!important;align-items:center!important;'
        'height:40px!important;padding:0 16px!important;border:1px solid rgba(134,134,139,.45)!important;border-radius:999px!important;'
        'background:#fff!important;color:#1d1d1f!important;font-size:12px!important;font-weight:600!important;text-decoration:none!important;'
        'flex:0 0 auto!important;white-space:nowrap!important}'
        'html body #exams #iphExamClearSearch:not(#iph-std):not(#iph-b):hover{background:#f5f5f7!important}'
        'html body #exams .iph-ee-upcoming-controls:not(#iph-std):not(#iph-b){gap:12px!important;align-items:center!important}',
        'iph-std-exams') + '</head>'),
]


# ---------------- Home news feed (build/static/feed.js, feed.css; API in dist/src/worker.js /api/feed).
# A LinkedIn-style feed replaces the landing sections on Home. The small inline script marks Home before the first
# paint, so the old hero does not flash; feed.js keeps body.iph-home in step with the page views afterwards.
# The files keep fixed names, so each URL carries a hash of its content: a new build is never served from an old cache.
def _feed_version(name):
    import hashlib
    from pathlib import Path
    from palette import SIGNATURE  # a palette change must also change the file's version
    data = (Path(__file__).resolve().parent / "static" / name).read_bytes() + SIGNATURE.encode()
    return hashlib.sha256(data).hexdigest()[:10]


MAIN_PATCHES += [
    ('</head>', f'<link rel="stylesheet" href="/feed.css?v={_feed_version("feed.css")}"></head>'),
    ('<main id="top">',
     '<main id="top"><section id="iphFeed" aria-label="Community news feed"></section>'
     "<script>(function(){var h=location.hash;if(!h||h==='#top'||/^#post-/.test(h))document.body.classList.add('iph-home')})()</script>"
     f'<script src="/emoji.js?v={_feed_version("emoji.js")}" defer></script>'
     f'<script src="/feed.js?v={_feed_version("feed.js")}" defer></script>'),
]


# ---------------- Minimalist header (build/static/header.js, header.css). The new header is built inside the site's own
# <header class="site-header">, at its end, so the logo image above it is already parsed and the old header (hidden by
# header.css) never shows. Staying inside that element keeps the sticky header and --header-h working for every page.
MAIN_PATCHES += [
    ('</head>', f'<link rel="stylesheet" href="/header.css?v={_feed_version("header.css")}"></head>'),
    ('<div aria-hidden="true" class="scroll-progress" id="scrollProgress"></div>\n</header>',
     '<div aria-hidden="true" class="scroll-progress" id="scrollProgress"></div>\n'
     f'<div id="iphHeader"></div><script src="/header.js?v={_feed_version("header.js")}"></script>\n</header>'),
]

# No "← Back to Home" buttons or "Home › …" breadcrumbs: the header already leads home and to every page.
# The site's styles sit in cascade layers, and for !important rules the first-declared layer wins over the
# rest (and over unlayered rules). iph-apple74 is declared first on every page (the framed pages get it
# inserted at the top of <head> when they load), so the rule goes in that layer, with four :not(#id) to
# outrank the button styles already in it.
def _hide_home_back(*sels):
    return ('<style id="iph-no-home-back">@layer iph-apple74{'
            + ','.join(f'html body {s}:not(#iph-a):not(#iph-b):not(#iph-c):not(#iph-d)' for s in sels)
            + '{display:none!important}}</style>')

_HOME_BACK_PAGES = {
    "pages/forums.html": ('.iph-community-back', '.iph-community-crumb'),
    "pages/members.html": ('.iph-community-back', '.iph-community-crumb'),
    "pages/engineeringkit.html": ('.ek-back', '.ek-crumb'),
    "pages/prc-statistics.html": ('.iph-page-back', 'nav.crumb'),
    "pages/contribution.html": ('.iph-std-hback', '.iph-std-hcrumb'),
}
for _page, _sels in _HOME_BACK_PAGES.items():
    PAGE_PATCHES += [(_page, '</body>', _hide_home_back(*_sels) + '</body>')]
MAIN_PATCHES += [
    ('</body>', _hide_home_back('.feature-back', '.iph-std-back', '.iph-wn-back', '#aboutBack',
                                '.iph-std-breadcrumb', '.sc35-breadcrumb', '.iph-wn-crumb') + '</body>'),
]

# Share Your Knowledge: the Completion checklist only shows progress, so its steps are plain rows, not links.
PAGE_PATCHES += [
    ("pages/contribution.html",
     "let a=document.createElement('a');a.className='step';a.href='#s'+(i+1);",
     "let a=document.createElement('div');a.className='step';"),
]

# Messages: private one-to-one messages in a Messenger-style panel (static/messenger.js, /api/dm in the Worker).
# It replaces the room-based Members Chat, whose button and panel are hidden here (in the site's first layer,
# see _hide_home_back) and whose button now opens Messages.
MAIN_PATCHES += [
    ('</head>', f'<link rel="stylesheet" href="/messenger.css?v={_feed_version("messenger.css")}"></head>'),
    ('</body>', _hide_home_back('#iphChatLauncher', '#iphChatPanel')
     + f'<script src="/messenger.js?v={_feed_version("messenger.js")}" defer></script></body>'),
]


# ---------------- Real names: members appear under their full name ("Engr." first for PRC-licensed engineers).
# The username stays for profile links, log-in and member search. Server side: shownName() in dist/src/worker.js.
NAME_SUFFIXES_JS = "['Jr.','Sr.','II','III','IV','V']"
PATCHES += [
    # Registration and Edit profile: explain the username, add suffix, real-name notice and the PRC license box.
    ("33", "edit?'You can change your username at any time. Your posts and messages show the new one, and you log in with it (or your email). Up to 5 changes a day.':'This is the name shown with your messages.",
     "edit?'Used for your profile link and to log in (with your email). Members see your full name, not your username. Up to 5 changes a day.':'Used for your profile link and to log in. Members see your full name, not your username."),
    ("33", "   ${row('rRole','Job role',false,",
     "   ${row('rSuffix','Suffix',false,`<select id=\"rSuffix\">${optList(" + NAME_SUFFIXES_JS + ",p.suffix||'','None')}</select>`)}\n"
     "   <div class=\"rrow\"><span class=\"rlabel\"></span><div class=\"notice\" style=\"margin:0\">Your full name is shown on your posts, comments, messages and profile, so please use your real name. You can change it once every 30 days.</div></div>\n"
     "   ${row('rLicensed','PRC license',false,`<label class=\"check\"><input id=\"rLicensed\" type=\"checkbox\" ${p.licensed?'checked':''}/> I am a PRC-licensed engineer. Show <b>Engr.</b> before my name.</label><div id=\"rLicWrap\" ${p.licensed?'':'hidden'} style=\"margin-top:8px\"><input id=\"rLicense\" inputmode=\"numeric\" maxlength=\"10\" pattern=\"[0-9]{5,10}\" placeholder=\"PRC license number\" aria-label=\"PRC license number\" value=\"${safe(p.license||'')}\"/><div class=\"hint\">Kept private: only site admins can see it, to check the title if it is reported. Using \\u201cEngr.\\u201d without a PRC license is not allowed.</div></div>`)}\n"
     "   ${row('rRole','Job role',false,"),
    ("33", "$('#regCancel').addEventListener('click',closeModal);",
     "$('#regCancel').addEventListener('click',closeModal);"
     "const licSync=()=>{const on=$('#rLicensed').checked;$('#rLicWrap').hidden=!on;$('#rLicense').required=on};$('#rLicensed').addEventListener('change',()=>{licSync();if($('#rLicensed').checked)$('#rLicense').focus()});licSync();"),
    ("33", "fail(bad&&bad.id==='rUser'?",
     "fail(bad&&bad.id==='rLicense'?'PRC license number: enter 5 to 10 digits, or untick the PRC license box.':bad&&bad.id==='rUser'?"),
    ("33", "name:(first+' '+last).trim(),first,last,",
     "name:[first,last,$('#rSuffix').value].filter(Boolean).join(' '),first,last,suffix:$('#rSuffix').value,licensed:$('#rLicensed').checked,license:$('#rLicense').value.replace(/\\D/g,''),"),
    # Avatar initials skip "Engr.".
    ("33", "const initials=n=>n.split(/\\s+/)", "const initials=n=>String(n||'').replace(/^Engr\\.\\s+/,'').split(/\\s+/)"),
    # Forum avatars: initials from the name, skipping "Engr.".
    ("32", "esc((m.name||'?').split(/\\s+/)", "esc((m.name||'?').replace(/^Engr\\.\\s+/,'').split(/\\s+/)"),
]


# ---------------- Connections and notifications (build/static/connect.js, connect.css; API in dist/src/worker.js).
# The header's bell opens the notifications pop-up; connect.js loads in <head> with defer, so it runs before the
# deferred feed and Messages scripts that use window.IPH_CONNECT.
MAIN_PATCHES += [
    ('</head>', f'<link rel="stylesheet" href="/connect.css?v={_feed_version("connect.css")}">'
                f'<script src="/connect.js?v={_feed_version("connect.js")}" defer></script></head>'),
]

# Members page: Edit profile opens in the page (the member view section) instead of a pop-up window, without the
# PRC license option (registration keeps it; the saved license is kept as it is). Member cards and profiles get
# Connect / Accept / Message buttons, and "My network" above the directory lists invitations and connections.
PATCHES += [
    ("33", "function openModal(title,eyebrow,body,wide){",
     "function openPage(title,eyebrow,body){closeModal();setDirectoryVisible(false);setCurrentMemberLink(()=>false);"
     "$('#memberViewTitle').textContent=title;$('#memberViewBody').innerHTML='<div class=\"iph-editpage\"><p class=\"iph-editpage-eyebrow\">'+eyebrow+'</p>'+body+'</div>';"
     "$('#sec-member-views').classList.add('iph-editing');document.getElementById('sec-network')?.setAttribute('hidden','');"
     "$('#memberViewTitle').focus({preventScroll:true});window.scrollTo({top:0});try{parent.scrollTo({top:0})}catch(_){}}\n"
     "function openModal(title,eyebrow,body,wide){"),
    ("33", "function closeModal(){$('#modalRoot').innerHTML='';",
     "function closeModal(){if($('#memberViewBody .iph-editpage')){$('#sec-member-views').classList.remove('iph-editing');$('#memberViewBody').innerHTML='';"
     "document.getElementById('sec-network')?.removeAttribute('hidden');showDirectory();window.scrollTo({top:0})}$('#modalRoot').innerHTML='';"),
    ("33", "openModal(edit?'Edit your profile':'Register',", "(edit?openPage:openModal)(edit?'Edit your profile':'Register',"),
    ("33", "   ${row('rLicensed','PRC license',false,", "   ${edit?'':row('rLicensed','PRC license',false,"),
    ("33", "$('#rLicensed').addEventListener('change',()=>{licSync();if($('#rLicensed').checked)$('#rLicense').focus()});licSync();",
     "if($('#rLicensed')){$('#rLicensed').addEventListener('change',()=>{licSync();if($('#rLicensed').checked)$('#rLicense').focus()});licSync()}"),
    ("33", "licensed:$('#rLicensed').checked,license:$('#rLicense').value.replace(/\\D/g,''),",
     "licensed:$('#rLicensed')?$('#rLicensed').checked:!!p.licensed,license:$('#rLicense')?$('#rLicense').value.replace(/\\D/g,''):(p.license||''),"),
    ("33", ">View profile</button>\n  </article>",
     ">View profile</button>\n  ${member.you?'':`<span class=\"iph-conn\" data-conn-user=\"${safe(member.username)}\"></span>`}</article>"),
    ("33", ":`<button class=\"btn btn-outline btn-sm\" data-report=\"profile of ${safe(member.name)}\" type=\"button\">Report</button>`}",
     ":`<span class=\"iph-conn\" data-conn-user=\"${safe(member.username)}\" data-conn-full></span><button class=\"btn btn-outline btn-sm\" data-report=\"profile of ${safe(member.name)}\" type=\"button\">Report</button>`}"),
]

_MEMBERS_CONNECT = r"""<style id="iph-connect">
.iph-conn{display:flex;flex-wrap:wrap;gap:8px}.mcard .iph-conn{margin-top:8px}.mcard .iph-conn .btn{flex:1}
.phead .iph-conn{margin-bottom:8px}
#sec-network{margin-bottom:24px}#sec-network[hidden]{display:none!important}
.iph-net{background:#fff;border:1px solid #e8e8ed;border-radius:16px;padding:20px}
.iph-net h3{margin:0 0 10px;font-size:15px;font-weight:600}.iph-net h3 span{color:#6e6e73;font-weight:400}
.iph-net p.hint{margin:0;color:#6e6e73;font-size:14px}
.iph-net-group+.iph-net-group{margin-top:18px;padding-top:18px;border-top:1px solid #e8e8ed}
.iph-net-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}
.iph-net-row{display:flex;align-items:center;gap:10px;padding:10px;border:1px solid #e8e8ed;border-radius:12px;min-width:0}
.iph-net-av{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;overflow:hidden;background:#e8f2ff;color:#0071e3;font-weight:700;font-size:14px}
.iph-net-av img{width:100%;height:100%;object-fit:cover}
.iph-net-who{flex:1;min-width:0}.iph-net-who b,.iph-net-who button{display:block;font-size:14px;font-weight:600;color:#1d1d1f;text-align:left;background:none;border:0;padding:0;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.iph-net-who button:hover{color:#0071e3;text-decoration:underline}
.iph-net-who small{display:block;color:#6e6e73;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.iph-net-acts{display:flex;gap:6px;flex:none;align-items:center}
.iph-net-more{position:relative;display:inline-flex}
.iph-net-dots{width:32px;height:32px;border-radius:50%;border:0;background:none;color:#6e6e73;display:grid;place-items:center;cursor:pointer;padding:0}
.iph-net-dots:hover,.iph-net-dots[aria-expanded="true"]{background:#f2f2f5;color:#1d1d1f}
.iph-net-dots svg{width:18px;height:18px;fill:currentColor}
.iph-net-menu{position:absolute;right:0;top:calc(100% + 4px);z-index:20;min-width:190px;background:#fff;border:1px solid #e8e8ed;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.14);padding:6px;display:flex;flex-direction:column}
.iph-net-menu[hidden]{display:none!important}
.iph-net-menu button{display:block;width:100%;text-align:left;background:none;border:0;border-radius:8px;padding:9px 12px;font-size:14px;color:#1d1d1f;cursor:pointer;white-space:nowrap}
.iph-net-menu button:hover,.iph-net-menu button:focus-visible{background:#f2f2f5;outline:none}
.iph-net-menu button.danger{color:#c4122f}
#sec-member-views.iph-editing #memberViewBody{background:#fff;border:1px solid #e8e8ed;border-radius:16px;padding:24px}
/* Headings get focus when a view opens (for screen readers); no ring is drawn around them. */
h1[tabindex="-1"]:focus,h2[tabindex="-1"]:focus,h3[tabindex="-1"]:focus{outline:none!important;box-shadow:none!important}
.iph-myconn{background:#fff;border:1px solid #e8e8ed;border-radius:16px;padding:20px}
.iph-myconn-bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:0 0 16px}
.iph-myconn-bar input{flex:1;min-width:200px;height:40px;padding:0 12px;border:1px solid #dcd5ea;border-radius:10px;font-size:14px}
.iph-myconn-bar input:focus{outline:2px solid #0071e3;outline-offset:1px}
.iph-myconn-bar span{color:#6e6e73;font-size:13px}
.iph-myconn-note{margin:0 0 16px;font-size:14px;color:#1d1d1f}.iph-myconn-note a{color:#0071e3;font-weight:600}
.iph-myconn .hint{margin:0;color:#6e6e73;font-size:14px}
.iph-myconn .iph-net-list{grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))}
.iph-editpage-eyebrow{margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:.06em;color:#6e6e73}
</style>
<script>
(function(){
  'use strict';
  const C=()=>{try{return parent.IPH_CONNECT||null}catch(_){return null}};
  const M=()=>{try{return parent.IPH_MESSENGER||null}catch(_){return null}};
  const A=()=>{try{return parent.IPH_ACCOUNT||null}catch(_){return null}};
  const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const signedIn=()=>!!(A()&&A().user);
  const btn=(cls,act,label,user,extra='')=>`<button class="btn ${cls} btn-sm" type="button" data-conn="${act}" data-user="${h(user)}"${extra}>${label}</button>`;
  function buttons(user,full){
    const c=C(),st=c&&signedIn()?c.status(user):'none';
    if(st==='self')return full?btn('btn-primary','message','Message yourself',user,' title="Your private notes chat in Connect"'):'';
    if(st==='connected')return btn('btn-primary','message','Direct Message',user)+(full?btn('btn-outline','remove','Remove connection',user,' data-confirm="1"'):'');
    if(st==='out')return btn('btn-outline','remove','Pending · Withdraw',user);
    if(st==='in')return btn('btn-primary','accept','Accept',user)+btn('btn-outline','remove','Decline',user);
    return btn('btn-primary','request','Connect',user);
  }
  function fill(){
    document.querySelectorAll('.iph-conn[data-conn-user]').forEach(el=>{
      const html=buttons(el.dataset.connUser,el.hasAttribute('data-conn-full'));
      if(el.dataset.html!==html){el.dataset.html=html;el.innerHTML=html}
    });
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.querySelector('.iph-net-menu:not([hidden])')){const m=document.querySelector('.iph-net-menu:not([hidden])');closeMenus();m.previousElementSibling.focus()}});
  const av=p=>p.photo&&/^(data:image\/(jpeg|png|webp);base64,|\/api\/avatars\/)/.test(p.photo)?`<span class="iph-net-av"><img src="${h(p.photo)}" alt=""></span>`
    :`<span class="iph-net-av" aria-hidden="true">${h(String(p.name||p.username||'').replace(/^Engr\.\s+/,'').split(/\s+/).filter(Boolean).map(w=>[...w][0]).slice(0,2).join('').toUpperCase())}</span>`;
  const row=(p,acts)=>`<div class="iph-net-row">${av(p)}<div class="iph-net-who"><button type="button" data-net-profile="${h(p.username)}">${h(p.name||'@'+p.username)}</button><small>${h([p.discipline,p.title].filter(Boolean).join(' · ')||'InhinyeroPH member')}</small></div><div class="iph-net-acts">${acts}</div></div>`;
  // The ⋯ menu on a connection: view the profile, or remove the connection.
  const more=p=>`<span class="iph-net-more"><button type="button" class="iph-net-dots" data-net-more="${h(p.username)}" aria-haspopup="menu" aria-expanded="false" aria-label="More options for ${h(p.name||p.username)}" title="More options"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button><span class="iph-net-menu" role="menu" hidden><button type="button" role="menuitem" data-net-profile="${h(p.username)}">View profile</button><button type="button" role="menuitem" class="danger" data-conn="remove" data-confirm="1" data-user="${h(p.username)}" data-name="${h(p.name||'@'+p.username)}">Remove connection</button></span></span>`;
  function closeMenus(except){document.querySelectorAll('.iph-net-menu:not([hidden])').forEach(m=>{if(m!==except){m.hidden=true;m.previousElementSibling.setAttribute('aria-expanded','false')}})}
  function network(){
    let sec=document.getElementById('sec-network');
    const dir=document.getElementById('sec-directory');
    if(!dir)return;
    if(!sec){sec=document.createElement('section');sec.id='sec-network';sec.setAttribute('aria-labelledby','netTitle');dir.before(sec)}
    const c=C();
    if(!signedIn()||!c){sec.innerHTML='';sec.hidden=true;return}
    if(document.querySelector('#memberViewBody .iph-editpage')||(!document.getElementById('sec-member-views').hidden&&document.querySelector('#memberViewBody .iph-myconn')))sec.hidden=true;else sec.hidden=false;
    const inc=c.incoming,con=c.connections,out=c.outgoing;
    const groups=[];
    if(inc.length)groups.push(`<div class="iph-net-group"><h3>Invitations <span>${inc.length}</span></h3><div class="iph-net-list">${inc.map(p=>row(p,btn('btn-primary','accept','Accept',p.username)+btn('btn-outline','remove','Decline',p.username))).join('')}</div></div>`);
    if(con.length)groups.push(`<div class="iph-net-group"><h3>Professional Connections <span>${con.length}</span></h3><div class="iph-net-list">${con.map(p=>row(p,btn('btn-outline','message','Direct Message',p.username)+more(p))).join('')}</div></div>`);
    if(out.length)groups.push(`<div class="iph-net-group"><h3>Sent requests <span>${out.length}</span></h3><div class="iph-net-list">${out.map(p=>row(p,btn('btn-outline','remove','Withdraw',p.username))).join('')}</div></div>`);
    const html=`<div class="member-section-head"><h2 id="netTitle" tabindex="-1">Community</h2></div><div class="iph-net">${groups.join('')||'<p class="hint">Connect with engineers in the directory below. Once you are connected, you can message each other and see each other’s posts and forum discussions.</p>'}</div>`;
    if(sec.dataset.html!==html){sec.dataset.html=html;sec.innerHTML=html}
  }
  // My Connections (/members-connections): everyone you are connected with, with a search box.
  function myConnList(){
    const box=document.querySelector('#memberViewBody .iph-myconn');if(!box)return;
    const c=C(),list=box.querySelector('.iph-myconn-list'),count=box.querySelector('.iph-myconn-bar span'),note=box.querySelector('.iph-myconn-note');
    if(!signedIn()||!c){box.querySelector('.iph-myconn-bar').hidden=true;note.hidden=true;list.innerHTML='<p class="hint">Log in to see your connections. <a href="#members-login" data-top="#members-login">Log in</a></p>';return}
    box.querySelector('.iph-myconn-bar').hidden=false;
    const con=c.connections,q=(box.querySelector('input').value||'').trim().toLowerCase();
    const shown=con.filter(p=>!q||[p.name,p.username,p.discipline,p.title,p.company,p.school,p.country].join(' ').toLowerCase().includes(q));
    count.textContent=q?`${shown.length} of ${con.length}`:`${con.length} connection${con.length===1?'':'s'}`;
    const inc=c.incoming.length;
    note.hidden=!inc;note.innerHTML=inc?`You have ${inc} connection invitation${inc===1?'':'s'}. <a href="#members" data-top="#members">Review on Members</a>`:'';
    const html=!con.length?'<p class="hint">You have no connections yet. Find engineers in the <a href="#members" data-top="#members">Members directory</a> and select Connect. Once connected, you can message each other and see each other’s posts.</p>'
      :shown.length?`<div class="iph-net-list">${shown.map(p=>row(p,btn('btn-outline','message','Direct Message',p.username)+more(p))).join('')}</div>`
      :'<p class="hint">No connections match your search.</p>';
    if(list.dataset.html!==html){list.dataset.html=html;list.innerHTML=html}
  }
  window.iphMyConnections=function(){
    setDirectoryVisible(false);
    setCurrentMemberLink(link=>link.getAttribute('data-top')==='members#connections');
    $('#memberViewTitle').textContent='My Connections';
    $('#memberViewBody').innerHTML='<div class="iph-myconn"><div class="iph-myconn-bar"><input type="search" placeholder="Search your connections by name, discipline, company or school" aria-label="Search your connections"><span role="status"></span></div><p class="iph-myconn-note" hidden></p><div class="iph-myconn-list"></div></div>';
    $('#memberViewBody .iph-myconn input').addEventListener('input',myConnList);
    const c=C();if(c)c.refresh();
    myConnList();network();
    focusMemberSection('#sec-member-views','#memberViewTitle');
  };
  function refresh(){fill();network();myConnList()}
  // Leaving My Connections for the directory brings the Community section back.
  if(typeof setDirectoryVisible==='function'){const sdv=setDirectoryVisible;setDirectoryVisible=function(v){sdv(v);if(v&&!document.querySelector('#memberViewBody .iph-editpage'))network()}}
  document.addEventListener('click',async e=>{
    const dots=e.target.closest('[data-net-more]');
    if(dots){e.preventDefault();const m=dots.nextElementSibling,show=m.hidden;closeMenus(m);m.hidden=!show;dots.setAttribute('aria-expanded',String(show));if(show)m.querySelector('button').focus();return}
    if(!e.target.closest('.iph-net-menu'))closeMenus();
    const p=e.target.closest('[data-net-profile]');
    if(p){closeMenus();const u=p.dataset.netProfile;if(typeof byUser==='function'){if(byUser(u))openProfile(u);else if(window.iphEnsureMember)iphEnsureMember(u).then(m=>{if(m)openProfile(u)})}return}
    const b=e.target.closest('[data-conn]');if(!b)return;
    e.preventDefault();e.stopPropagation();
    const c=C(),user=b.dataset.user,act=b.dataset.conn;
    if(act==='message'){closeModal();M()&&M().openWith(user);return}
    if(!signedIn()||!c){if(typeof openLogin==='function')openLogin();return}
    const wasConnected=c.status(user)==='connected';
    if(b.dataset.confirm){
      closeMenus();
      const who=b.dataset.name||(typeof byUser==='function'&&byUser(user)&&byUser(user).name)||'@'+user;
      const D=(()=>{try{return parent.IPH_DIALOG}catch(_){return null}})();
      const text=`${who} won’t be notified. You won’t be able to message each other until you connect again. Your past messages stay, and either of you can send a new connection request at any time.`;
      const ok=D?await D.confirm(text,{title:`Remove ${who} from your connections?`,ok:'Remove connection',tone:'danger'}):confirm(text);
      if(!ok)return;
    }
    b.disabled=true;
    try{await c[act](user);if(typeof toast==='function')toast(act==='request'?(c.status(user)==='connected'?'You are now connected.':'Connection request sent.'):act==='accept'?'You are now connected.':act==='remove'?(wasConnected?'Removed from your connections.':'Request withdrawn.'):'')}
    catch(x){b.disabled=false;if(typeof toast==='function')toast(x.message)}
    refresh();
  },true);
  let t;new MutationObserver(()=>{clearTimeout(t);t=setTimeout(fill,30)}).observe(document.body,{childList:true,subtree:true});
  try{parent.document.addEventListener('iph:connections',()=>{try{refresh()}catch(_){}})}catch(_){}
  try{A()&&A().onChange(()=>setTimeout(()=>{const c=C();if(c)c.refresh();refresh()},0))}catch(_){}
  // A notification asked for someone's profile (connect.js sets this, then opens #members).
  setInterval(()=>{
    let u;try{u=sessionStorage.getItem('iph_open_profile')}catch(_){return}
    if(!u||typeof byUser!=='function')return;
    if(byUser(u)){sessionStorage.removeItem('iph_open_profile');openProfile(u)}
    else if(!window.__iphProfileWait){window.__iphProfileWait=Date.now();window.iphEnsureMember&&iphEnsureMember(u)}
    else if(Date.now()-window.__iphProfileWait>8000){sessionStorage.removeItem('iph_open_profile');window.__iphProfileWait=0;document.getElementById('sec-network')?.scrollIntoView({block:'start'})}
  },500);
  const c=C();if(c)c.refresh();
  refresh();
  // Opened straight at /members-connections: the page picked its view before this script ran.
  if((window.IPH_START||new URLSearchParams(location.search).get('view'))==='connections')window.iphMyConnections();
})();
</script>"""

PAGE_PATCHES += [
    ("pages/members.html", '<button class="btn btn-primary" data-act="register" type="button">Join Directory</button>', ''),
    ("pages/members.html", "</body>", _MEMBERS_CONNECT + "</body>"),
]

# Forum: "Applicable code or standard" and "Engineering tags" become optional, "Others" is added to the
# discipline list (its own forum) and to every subforum list, and a thread can be opened from the feed or a
# notification (connect.js sets iph_open_thread, then opens #forums).
# Categories: "Student" comes first, Engineering Design gains Electronics, Communications and Architectural,
# "Civil, Architectural, and Structural" becomes "Civil and Structural", and the categories are lettered A, B, C...
# Keep in step with ASK_CATEGORIES in build/static/feed.js and FORUM_IDS in dist/src/worker.js.
_FORUM_CATEGORIES = (
    "(()=>{const D=CATEGORIES.find(c=>c.id==='design'),at=(id,f)=>D.forums.splice(D.forums.findIndex(x=>x.id===id)+1,0,f);"
    "D.forums.find(f=>f.id==='civil').name='Civil and Structural';"
    "at('electrical',{id:'electronics',name:'Electronics Engineering',subs:['Electronic Circuits','Power Electronics','Embedded Systems and Microcontrollers','PCB Design','Electronic Testing and Repair']});"
    "at('electronics',{id:'communications',name:'Communications Engineering',subs:['Telecommunication Systems','Fiber Optic Networks','Wireless and RF Systems','Radio and Microwave Links','Network Infrastructure']});"
    "at('civil',{id:'architectural',name:'Architectural',subs:['Architectural Design','Building Codes and Permits','Space Planning','Interiors and Finishes','Architectural Coordination']});"
    "CATEGORIES.unshift({id:'student',name:'Student',forums:[{id:'student',name:'Student',subs:['Engineering Subjects','Board Exam Preparation','Thesis and Capstone Projects','Internships and OJT','Scholarships and Schools']}]});"
    "CATEGORIES.push({id:'others',name:'Others',forums:[{id:'others',name:'Others',subs:['General Discussion']}]});"
    "CATEGORIES.forEach((c,i)=>{c.name=String.fromCharCode(65+i)+'. '+c.name.replace(/^[A-Z]\\. /,'')})})();")
PATCHES += [
    ("32", "const FORUMS=CATEGORIES.flatMap(",
     _FORUM_CATEGORIES +
     "CATEGORIES.forEach(c=>c.forums.forEach(f=>{if(!f.subs.includes('Others'))f.subs.push('Others')}));\n"
     "const FORUMS=CATEGORIES.flatMap("),
    ("32", '<label for="aStd">Applicable code or standard *</label><input id="aStd" maxlength="160" placeholder="e.g., IEC 60364-5-52; client specification" required ',
     '<label for="aStd">Applicable code or standard <span>(optional)</span></label><input id="aStd" maxlength="160" placeholder="e.g., IEC 60364-5-52; client specification" '),
    ("32", '<label for="aTags">Engineering tags *</label><input id="aTags" maxlength="120" placeholder="e.g., cable sizing, voltage drop" required ',
     '<label for="aTags">Engineering tags <span>(optional)</span></label><input id="aTags" maxlength="120" placeholder="e.g., cable sizing, voltage drop" '),
    ("32", "if(!v.tags.length){er.textContent='Add at least one engineering tag.';er.hidden=false;return}\n", "\n"),
    ("32", "<dt>Applicable code or standard</dt><dd>${esc(t.standard||'Not stated')}</dd>",
     "${t.standard?`<dt>Applicable code or standard</dt><dd>${esc(t.standard)}</dd>`:''}"),
]

_FORUM_OPEN_THREAD = r"""<script>
(function(){
  // Open a discussion asked for from the home feed or a notification, once the forum data has loaded.
  let since=0;
  setInterval(()=>{
    let id;try{id=sessionStorage.getItem('iph_open_thread')}catch(_){return}
    if(!id){since=0;return}
    if(typeof allThreads==='function'&&allThreads().some(t=>t.id===id)){sessionStorage.removeItem('iph_open_thread');since=0;
      try{closeModal()}catch(_){}openThread(id);window.scrollTo({top:0})}
    else if(!since)since=Date.now();
    else if(Date.now()-since>10000){sessionStorage.removeItem('iph_open_thread');since=0;if(typeof toast==='function')toast('That discussion is no longer available.')}
  },400);
})();
</script>"""

PAGE_PATCHES += [("pages/forums.html", "</body>", _FORUM_OPEN_THREAD + "</body>")]

# Members page: no "Most messages" ranking. The Top contributors tabs follow the order of the Members side menu
# (reaction score, solutions, points, resources), then the two time-based views.
PAGE_PATCHES += [
    ("pages/members.html",
     '        <li><a href="#sec-leaders" data-rank="discussions">Most messages</a></li>\n', ''),
]
PATCHES += [
    ("33",
     " {id:'overall',label:'Points',col:'Points',val:s=>s.rep},\n"
     " {id:'solutions',label:'Solutions',col:'Solutions',val:s=>s.solution},\n"
     " {id:'helpful',label:'Reaction score',col:'Reactions',val:s=>s.helpful},\n"
     " {id:'discussions',label:'Messages',col:'Messages',val:s=>s.participated},\n"
     " {id:'resources',label:'Resources',col:'Resources',val:s=>s.resource},\n",
     " {id:'helpful',label:'Reaction score',col:'Reactions',val:s=>s.helpful},\n"
     " {id:'solutions',label:'Solutions',col:'Solutions',val:s=>s.solution},\n"
     " {id:'overall',label:'Points',col:'Points',val:s=>s.rep},\n"
     " {id:'resources',label:'Resources',col:'Resources',val:s=>s.resource},\n"),
]
# Top contributors opens on Reaction score, the first tab.
PATCHES += [("33", "const lb={cat:'overall',period:'all',all:false};", "const lb={cat:'helpful',period:'all',all:false};")]

# Members page: the collapsible sections (Arcana badges, Community at a glance, world map, recent activity) sit in the
# main column under Top contributors, beside the side menu, instead of below both columns (which left a blank gap
# whenever the main column was shorter than the side menu). Badge art shows as 200 x 200 thumbnails, four to a row.
_MEMBERS_FLOW_CSS = """
.members-content>details.ref-community-extra{width:auto!important;max-width:none!important;margin:18px 0 0!important;padding:0!important;background:#fff!important;border:1px solid #e8e8ed!important;border-radius:18px!important;overflow:hidden!important}
.members-content>details.ref-community-extra>summary{display:flex!important;align-items:center!important;gap:8px!important;padding:16px 22px!important;font-size:15px!important;font-weight:700!important;color:#1d1d1f!important;cursor:pointer!important;list-style-position:inside!important}
.members-content>details.ref-community-extra>summary::-webkit-details-marker{display:none!important}
.members-content>details.ref-community-extra>summary{list-style:none!important}
.members-content>details.ref-community-extra>summary::after{content:""!important;margin-left:auto!important;width:8px!important;height:8px!important;border-right:2px solid #6e6e73!important;border-bottom:2px solid #6e6e73!important;transform:rotate(45deg)!important;transition:transform .15s!important}
.members-content>details.ref-community-extra[open]>summary::after{transform:rotate(-135deg)!important}
.members-content>details.ref-community-extra[open]>summary{border-bottom:1px solid #f0f0f3!important}
/* The box title already names the section; keep the repeated heading for screen readers only. */
.members-content>details.ref-community-extra .sec-head h2,.members-content>details.ref-community-extra .member-section-head h2{position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;white-space:nowrap!important}
.members-content>details.ref-community-extra>section{padding:22px!important;margin:0!important;background:transparent!important}
.members-content>details.ref-community-extra .container{width:auto!important;max-width:none!important;padding-left:0!important;padding-right:0!important;margin:0!important}
.members-content>details.ref-community-extra .sec-head{margin-bottom:18px!important}
/* World map: the country colours pointed at a variable that is white here, so the map was white on white. */
.members-content .map-wrap{gap:16px!important;align-items:stretch!important}
.members-content .map-card,.members-content #countryPanel{padding:16px!important;margin:0!important}
.members-content .map-stage{background:#f5f8fc!important;border:1px solid #e8e8ed!important}
.members-content #worldMap .ctry{fill:#d9dee6!important;stroke:#ffffff!important;stroke-width:.45!important}
.members-content #worldMap .ctry.has{fill:#9cc3f2!important}
.members-content #worldMap .ctry.has:hover{fill:#6aa6ec!important}
.members-content #worldMap .ctry.sel{fill:#ffd60a!important;stroke:#ff9500!important;stroke-width:.8!important}
.members-content #worldMap .mk circle.core{fill:#0071e3!important;stroke:#ffffff!important}
.members-content #worldMap .mk.sel circle.core{fill:#ff3b30!important}
.members-content #worldMap .mk .ring{stroke:#0071e3!important}
.members-content #worldMap .mk.sel .ring{stroke:#ff3b30!important}
.members-content #worldMap .mk text{fill:#ffffff!important}
.members-content .arcana-guide .badges{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:14px!important}
.members-content .arcana-guide .badge{padding:14px!important;align-items:stretch!important}
.members-content .arcana-guide .badge-art-button{display:flex!important;align-items:center!important;justify-content:center!important;width:min(200px,100%)!important;aspect-ratio:1/1!important;margin:0 auto 4px!important;background:transparent!important;border-radius:0!important;overflow:visible!important}
.members-content .arcana-guide .badge-art-button .arcana-banner{width:88%!important;margin:0!important}
.members-content .arcana-guide .badge-body{text-align:left!important}
@media (max-width:1180px){.members-content .arcana-guide .badges{grid-template-columns:repeat(3,minmax(0,1fr))!important}}
@media (max-width:760px){.members-content .arcana-guide .badges{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
@media (max-width:420px){.members-content .arcana-guide .badges{grid-template-columns:1fr!important}}
"""
_MEMBERS_FLOW_JS = """<script>(()=>{const c=document.querySelector('.members-content');if(!c)return;
document.querySelectorAll('main > details.ref-community-extra').forEach(d=>c.appendChild(d));})();</script>"""
PAGE_PATCHES += [
    ("pages/members.html", "</body>", std_style(_MEMBERS_FLOW_CSS, 'iph-members-flow') + _MEMBERS_FLOW_JS + "</body>"),
]

# Engineering Tools: every discipline keeps its list of tools, and a tool is "Upcoming" (no links, and a tool link
# reached any other way returns to the directory) until an admin enables it in /admin → Engineering Tools.
# The page asks /api/tools/live which tools are open (window.IPH_TOOLS_LIVE); until the answer comes, every tool
# shows as Upcoming. A tool added in a new build has no status yet, so it starts as Upcoming. Admins can open
# Upcoming tools to try them (IPH_TOOLS_PREVIEW).
PATCHES += [
    ("31", """'<div class="sc35-tool" data-iph-tool-tone="'+tone+'">'+""",
     """'<div class="sc35-tool'+(iphLive?'':' is-upcoming')+'"'+(iphLive?'':' aria-disabled="true"')+' data-iph-tool-tone="'+tone+'">'+"""),
    ("31", "const fav=sc35Favorites.has(t.id),tone=sc35Tone(t.discipline);",
     "const fav=sc35Favorites.has(t.id),tone=sc35Tone(t.discipline),iphLive=!!(window.IPH_TOOLS_LIVE&&IPH_TOOLS_LIVE.has(t.id));"),
    ("31", """'<div class="sc35-tool-copy"><a class="sc35-tool-title" data-sizecalc-route href="#sizecalc-tool-'+safe(t.id)+'">'+safe(t.name)+'</a>'+""",
     """'<div class="sc35-tool-copy">'+(iphLive?'<a class="sc35-tool-title" data-sizecalc-route href="#sizecalc-tool-'+safe(t.id)+'">'+safe(t.name)+'</a>':'<span class="sc35-tool-title">'+safe(t.name)+'</span>')+"""),
    ("31", """'<a class="sc35-open" href="#sizecalc-tool-'+safe(t.id)+'" data-sizecalc-route title="Open '+safe(t.name)+'" aria-label="Open '+safe(t.name)+'">'+sc35Icon('open')+'</a></div></div>';""",
     """(iphLive?'<a class="sc35-open" href="#sizecalc-tool-'+safe(t.id)+'" data-sizecalc-route title="Open '+safe(t.name)+'" aria-label="Open '+safe(t.name)+'">'+sc35Icon('open')+'</a>':'<span class="sc35-upcoming" title="This tool is not available yet">Upcoming</span>')+'</div></div>';"""),
    # A tool opens only when it is live (or for an admin trying it). A link that arrives before the list has
    # loaded (a feed post's "Open the tool") waits for it.
    ("31", "function showStandaloneSizeCalc(tool){",
     "function showStandaloneSizeCalc(tool){if(!window.IPH_TOOLS_LIVE){window.__iphToolPending=tool;return}"
     "if(!IPH_TOOLS_LIVE.has(tool.id)&&!window.IPH_TOOLS_PREVIEW){returnStandaloneToDirectory();return}"),
    ("31", "      if(tool)navigateStandaloneSizeCalc('#sizecalc-tool-'+tool.id);\n    }\n    initSizeCalcTools();",
     "      if(tool)navigateStandaloneSizeCalc('#sizecalc-tool-'+tool.id);\n    }\n    initSizeCalcTools();\n"
     "    window.addEventListener('iph-tools-live',()=>{try{sc35Render()}catch(_){}const t=window.__iphToolPending;window.__iphToolPending=null;if(t)showStandaloneSizeCalc(t);});"),
]
MAIN_PATCHES += [
    ('</head>', '<style id="iph-tools-upcoming">'
     '#calculators .sc35-tool.is-upcoming .sc35-tool-title{cursor:default!important;text-decoration:none!important}'
     '#calculators .sc35-upcoming{display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:999px;'
     'background:#fff4e0;color:#9a5b00;font-size:11px;font-weight:650;letter-spacing:.02em;white-space:nowrap}'
     '</style><script>(()=>{const done=(ids,pv)=>{window.IPH_TOOLS_LIVE=new Set(ids);window.IPH_TOOLS_PREVIEW=!!pv;'
     'dispatchEvent(new Event("iph-tools-live"))};'
     'fetch("/api/tools/live",{credentials:"same-origin"}).then(r=>r.ok?r.json():{live:[]}).then(d=>done(d.live||[],d.preview),()=>done([],false))})()</script></head>'),
]

# Badges are separate transparent PNGs without labels (build/badges.py writes build/static/badges/),
# instead of crops of the labelled badge sheet. The Founder badge is listed first; no rule awards it
# automatically: it is reserved for the founder's profile.
PATCHES += [
    ("33", """const BADGES=[
  {id:'founding',""", """const BADGES=[
  {id:'founder',name:'Founder',rule:'Reserved for the founder of InhinyeroPH.',reserved:true},
  {id:'founding',"""),
    ("33", """function badgeArt(badge,shape='seal'){
  const index=BADGES.indexOf(badge),row=Math.floor(index/3),column=index%3;""",
     """function badgeArt(badge,shape='seal'){
  return `<span aria-hidden="true" class="arcana-${shape} iph-badge-png" style="--art-ratio:1/1;background:url(/badges/${badge.id}.png) center/contain no-repeat transparent!important;mix-blend-mode:normal!important;border-radius:0!important"></span>`;
  const index=BADGES.indexOf(badge),row=Math.floor(index/3),column=index%3;"""),
    ("33", """<small class="${badge.test?'':'review-status'}">${badge.test?'Activity milestone':'Moderator review'}</small>""",
     """<small class="${badge.test?'':'review-status'}">${badge.reserved?'Reserved':badge.test?'Activity milestone':'Moderator review'}</small>"""),
]
MAIN_PATCHES += [
    ("image.src=window.IPH_BUNDLE.url('74')", "image.src='/badges/founder.png'"),
]
PAGE_PATCHES += [
    ("pages/members.html", "<p>12 badges for skills, service, and contributions.</p>", "<p>13 badges for skills, service, and contributions.</p>"),
]

# Duplicates removed: where a page offered the same thing twice, keep one. The page styles use layered
# !important rules, so the extras are hidden with inline !important styles, re-applied as the page redraws.
def _dedupe_script(hide, by_heading=(), extra=''):
    import json as _json
    return ("<script>(()=>{const H=" + _json.dumps(hide) + ",T=" + _json.dumps(list(by_heading)) + ";"
            "const off=e=>{if(e&&e.style.getPropertyValue('display')!=='none')e.style.setProperty('display','none','important')};"
            "const run=()=>{H.forEach(s=>document.querySelectorAll(s).forEach(off));"
            "T.forEach(([box,head,text])=>document.querySelectorAll(box).forEach(b=>{const h=b.querySelector(head);if(h&&h.textContent.trim().startsWith(text))off(b)}));" + extra + "};"
            "run();let q=0;new MutationObserver(()=>{if(!q){q=1;requestAnimationFrame(()=>{q=0;run()})}}).observe(document.documentElement,{childList:true,subtree:true});})();</script>")

PAGE_PATCHES += [
    # Members: every sidebar panel repeats the main area (summary = Community at a glance, Browse by
    # Discipline = the Discipline filter, Arcana badges card = the badges tab, the leaderboard links = Top
    # contributors, Find member = the directory search, Newest members = Sort by newest). The labelled badge
    # sheet repeats the badge list.
    ("pages/members.html", "</body>", _dedupe_script(
        [".members-shell > aside.members-side", "details.arcana-original"],
        extra="document.querySelectorAll('.members-shell').forEach(e=>e.style.setProperty('grid-template-columns','minmax(0,1fr)','important'));") + "</body>"),
    # Forum: keep "New Topic" (the extra "Ask a Question" buttons, the call-to-action card and the floating
    # button go), one "All Discussions", the thread list (not a second "Featured discussions" list), and one
    # contributors-by-country panel.
    ("pages/forums.html", "</body>", _dedupe_script(
        ["#center .tools .tool-row > button.btn-primary", "button.btn.fab"],
        [["#right .card.widget", "h3", "Featured discussions"], ["#right .card.widget", "h3", "Engineering knowledge becomes"],
         ["details.ref-community-extra", "summary", "Where contributing members work"]]) + "</body>"),
]


# ---------------- Emoji in the forum editors (static/emoji.js) and the profile discipline as the forum default.
_FORUM_FROM_PROFILE = ("function iphForumFor(v){v=String(v||'').toLowerCase();if(!v)return '';"
    "const r=[[/hvac|mechanic|air.?cond|refriger/,'mechanical'],[/fire/,'fire'],[/plumb|sanitary/,'plumbing'],"
    "[/pip/,'piping'],[/chemical|process|petro/,'process'],[/bms|building management/,'bms'],"
    "[/instrument|control|automation/,'ic'],[/cathodic/,'cp'],[/project|manage/,'pm'],[/construct/,'construction'],"
    "[/architect/,'architectural'],[/civil|struct|geotech/,'civil'],[/telecom|communication/,'communications'],"
    "[/electronic/,'electronics'],[/electric/,'electrical'],[/student/,'student'],"
    "[/software|computer/,'software']];const h=r.find(x=>x[0].test(v));"
    "return h&&FORUMS.some(f=>f.id===h[1])?h[1]:(FORUMS.some(f=>f.id==='others')?'others':'')}")
PATCHES += [
    ('32', "fo=d.forum||F.forum||'electrical'",
     "fo=d.forum||iphForumFor(currentUser()?.discipline)||F.forum||'electrical'"),
    ('32', "function openAsk(){", _FORUM_FROM_PROFILE + "function openAsk(){"),
]
PAGE_PATCHES += [
    ("pages/forums.html", "</body>",
     f'<script src="/emoji.js?v={_feed_version("emoji.js")}"></script>'
     "<script>window.IPH_EMOJI&&IPH_EMOJI.watch('#aBody, #replyText')</script></body>"),
]


# ---------------------------------------------------------------- Registration on the page (not a pop-up), with a
# required Institution (from static/institutions.json, or "Others" + a text box) and a required Year graduated.
_SCHOOL_JS = r"""let IPH_SCHOOLS=null,IPH_SCHOOL_KEYS=null;
const iphNorm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function iphSchoolCss(){if(document.getElementById('iphSchCss'))return;const st=document.createElement('style');st.id='iphSchCss';st.textContent=`
.iph-sch{position:relative}
html body .iph-sch>input#rSchool{width:100%;padding-left:42px!important;padding-right:40px!important}
.iph-sch-ico{position:absolute;left:14px;top:50%;width:18px;height:18px;transform:translateY(-50%);color:#86868b;pointer-events:none}
.iph-sch-x{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:28px;height:28px;border:0;border-radius:50%;background:none;color:#86868b;font-size:20px;line-height:1;cursor:pointer}
.iph-sch-x:hover{background:#f2f2f5;color:#1d1d1f}
.iph-sch-pop{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:60;background:#fff;border:1px solid rgba(29,29,31,.12);border-radius:12px;box-shadow:0 12px 32px rgba(29,29,31,.16);overflow:hidden}
.iph-sch-list{max-height:320px;overflow-y:auto;margin:0;padding:6px;list-style:none}
.iph-sch-opt{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:8px;cursor:pointer;line-height:1.35}
.iph-sch-opt[aria-selected="true"]{background:#eef3fd}
.iph-sch-opt .iph-sch-b{flex:none;width:30px;height:30px;border-radius:8px;background:#eef3fd;color:#1d3f8f;display:grid;place-items:center;font-size:12px;font-weight:700}
.iph-sch-opt span small{display:block;color:#86868b;font-size:12px}
.iph-sch-opt mark{background:none;color:#1e5bd8;font-weight:700}
.iph-sch-opt.other{border-top:1px solid rgba(29,29,31,.08);border-radius:0 0 8px 8px;margin-top:4px}
.iph-sch-opt.other .iph-sch-b{background:#f2f2f5;color:#424245;font-size:16px}
.iph-sch-msg{padding:10px 14px;color:#6e6e73;font-size:13px}
.iph-sch-foot{padding:8px 14px;border-top:1px solid rgba(29,29,31,.08);background:#fafafc;color:#6e6e73;font-size:12px}`;document.head.appendChild(st)}
function iphSchoolSetup(p){
  const inp=$('#rSchool'),pop=$('#iphSchoolPop'),wrap=$('#rSchoolOtherWrap'),other=$('#rSchoolOther'),clr=$('#rSchoolClear');if(!inp||!pop)return;
  iphSchoolCss();inp.style.setProperty('padding-left','42px','important');inp.style.setProperty('padding-right','40px','important');
  let shown=[],active=-1;
  const isOther=()=>inp.value.trim().toLowerCase()==='others';
  const sync=()=>{const on=isOther();wrap.hidden=!on;other.required=on;inp.setCustomValidity('');clr.hidden=!inp.value};
  const initials=n=>n.split(/[\s-]+/).filter(w=>/^[A-Z]/.test(w)&&!/^(Of|And|The|De|Del|La)$/.test(w)).slice(0,2).map(w=>w[0]).join('')||n[0];
  const mark=(name,toks)=>{let h=safe(name);for(const t of toks){if(t.length<2)continue;h=h.replace(new RegExp('('+t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','ig'),'\u0001$1\u0002')}return h.replace(/\u0001/g,'<mark>').replace(/\u0002/g,'</mark>')};
  const split=n=>{const i=n.lastIndexOf('-');return i>0&&i>n.length-40?[n.slice(0,i),n.slice(i+1)]:[n,'']};
  const close=()=>{pop.hidden=true;inp.setAttribute('aria-expanded','false');active=-1};
  const pick=v=>{inp.value=v;sync();close();if(v==='Others')setTimeout(()=>other.focus(),0)};
  const setActive=i=>{active=i;pop.querySelectorAll('.iph-sch-opt').forEach((o,k)=>{o.setAttribute('aria-selected',String(k===i));if(k===i){o.scrollIntoView({block:'nearest'});inp.setAttribute('aria-activedescendant',o.id)}})};
  const render=()=>{
    const q=iphNorm(inp.value),toks=q.split(' ').filter(Boolean);
    let html='',total=0;shown=[];
    if(!IPH_SCHOOLS)html='<div class="iph-sch-msg">Loading institutions…</div>';
    else if(q.length<2)html=`<div class="iph-sch-msg">Type at least 2 letters of your school's name or city. ${IPH_SCHOOLS.length.toLocaleString()} Philippine institutions are listed.</div>`;
    else{
      const hits=[];
      for(let i=0;i<IPH_SCHOOLS.length;i++){const k=IPH_SCHOOL_KEYS[i];if(!toks.every(t=>k.includes(t)))continue;const score=k.startsWith(q)?0:(' '+k).includes(' '+toks[0])?1:2;hits.push([score,IPH_SCHOOLS[i]])}
      hits.sort((a,b)=>a[0]-b[0]||a[1].localeCompare(b[1]));total=hits.length;shown=hits.slice(0,50).map(h=>h[1]);
      html=shown.length?'':'<div class="iph-sch-msg">No institution matches. Check the spelling, or choose Others below.</div>';
      html+=shown.map((n,i)=>{const [a,b]=split(n);return `<li class="iph-sch-opt" role="option" id="iphSch${i}" data-i="${i}" aria-selected="false"><b class="iph-sch-b" aria-hidden="true">${safe(initials(n))}</b><span>${mark(a,toks)}${b?`<small>${mark(b,toks)}</small>`:''}</span></li>`}).join('');
    }
    shown.push('Others');
    html+=`<li class="iph-sch-opt other" role="option" id="iphSch${shown.length-1}" data-i="${shown.length-1}" aria-selected="false"><b class="iph-sch-b" aria-hidden="true">+</b><span>Others<small>My school is not listed. I will type its name.</small></span></li>`;
    pop.innerHTML=`<ul class="iph-sch-list" role="listbox" id="iphSchList" aria-label="Institutions">${html}</ul>${total>50?`<div class="iph-sch-foot">Showing 50 of ${total.toLocaleString()} matches. Keep typing to narrow the list.</div>`:total?`<div class="iph-sch-foot">${total} match${total>1?'es':''}</div>`:''}`;
    pop.hidden=false;inp.setAttribute('aria-expanded','true');active=-1;
  };
  inp.addEventListener('input',()=>{sync();render()});
  inp.addEventListener('focus',render);
  inp.addEventListener('blur',()=>setTimeout(close,150));
  inp.addEventListener('keydown',e=>{
    if(pop.hidden&&(e.key==='ArrowDown'||e.key==='ArrowUp')){render();return}
    const n=pop.querySelectorAll('.iph-sch-opt').length;
    if(e.key==='ArrowDown'){e.preventDefault();setActive((active+1)%n)}
    else if(e.key==='ArrowUp'){e.preventDefault();setActive((active-1+n)%n)}
    else if(e.key==='Enter'&&!pop.hidden&&active>=0){e.preventDefault();pick(shown[active])}
    else if(e.key==='Escape'&&!pop.hidden){e.preventDefault();e.stopPropagation();close()}
  });
  pop.addEventListener('mousedown',e=>{const o=e.target.closest('.iph-sch-opt');if(!o)return;e.preventDefault();pick(shown[Number(o.dataset.i)])});
  clr.addEventListener('click',()=>{inp.value='';sync();inp.focus()});
  const acr=n=>split(n)[0].split(/[\s-]+/).filter(w=>/^[A-Z]/.test(w)&&!/^(Of|And|The|De|Del|La|Ng)$/.test(w)).map(w=>w[0]).join('').toLowerCase();
  const fill=list=>{IPH_SCHOOLS=list;IPH_SCHOOL_KEYS=list.map(n=>iphNorm(n)+' '+acr(n));const cur=p.school||'';if(cur&&cur!=='Others'&&!list.includes(cur)){inp.value='Others';other.value=cur}sync();if(document.activeElement===inp)render()};
  sync();
  if(IPH_SCHOOLS)fill(IPH_SCHOOLS);else fetch('/institutions.json').then(r=>r.json()).then(fill).catch(()=>{});
}
function iphSchoolValue(){const v=$('#rSchool').value.trim();return v.toLowerCase()==='others'?$('#rSchoolOther').value.trim():v}
function iphSchoolCheck(){const inp=$('#rSchool');if(!inp)return;const v=inp.value.trim(),ok=!v||!IPH_SCHOOLS||v.toLowerCase()==='others'||IPH_SCHOOLS.includes(v);inp.setCustomValidity(ok?'':'Choose your institution from the list, or choose Others and type its name.')}
function iphGradOptions(cur){const y=new Date().getFullYear();let h='<option value="">Select...</option><option value="studying"'+(cur==='studying'?' selected':'')+'>Currently studying</option>';for(let i=y;i>=1950;i--)h+='<option'+(String(cur)===String(i)?' selected':'')+'>'+i+'</option>';return h}
"""
PATCHES += [
    ('33', "function openRegister(edit){", _SCHOOL_JS + "function openRegister(edit){"),
    ('33', "(edit?openPage:openModal)(", "openPage("),
    ('33', '<details class="more"><summary>More profile details and privacy (optional)</summary>',
     """${row('rSchool','Institution (school)',true,`<div class="iph-sch"><svg class="iph-sch-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="rSchool" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="iphSchList" maxlength="150" required autocomplete="off" spellcheck="false" placeholder="Search your school or city, e.g. Mapua, UP Diliman, Cebu" value="${safe(p.school||'')}"/><button type="button" class="iph-sch-x" id="rSchoolClear" aria-label="Clear institution" hidden>&times;</button><div class="iph-sch-pop" id="iphSchoolPop" hidden></div></div><div id="rSchoolOtherWrap" hidden style="margin-top:8px"><input id="rSchoolOther" maxlength="150" placeholder="Type the name of your institution" aria-label="Institution name"/></div>`,'Search by name or city. Not listed? Choose \u201cOthers\u201d and type the name.')}
   ${row('rGrad','Year graduated',true,`<select id="rGrad" required>${iphGradOptions(p.gradYear||'')}</select>`)}
   <details class="more"><summary>More profile details and privacy (optional)</summary>"""),
    ('33', "$('#regCancel').addEventListener('click',closeModal);", "$('#regCancel').addEventListener('click',closeModal);iphSchoolSetup(p);"),
    ('33', "if(!f.checkValidity()){const bad=", "iphSchoolCheck();if(!f.checkValidity()){const bad="),
    ('33', "country:$('#rCountry').value,",
     "country:$('#rCountry').value,school:iphSchoolValue(),gradYear:$('#rGrad').value==='studying'?'studying':($('#rGrad').value?Number($('#rGrad').value):''),"),
]

# ---------------------------------------------------------------- Filipino Engineers Around the World: online members only
PATCHES += [
    ('33', "for(const m of allMembers()){if(!xy(m.country))continue;", "for(const m of allMembers()){if(!xy(m.country)||!(m.online||m.you))continue;"),
    ('33', "Filipino engineers registered in ${safe(cName(sel))}. The directory is filtered to this country.",
     "Filipino engineers online now in ${safe(cName(sel))}. The directory is filtered to this country."),
    ('33', "<h3>Participation by country</h3><p class=\"panel-sub\">${Object.keys(d).length} countries",
     "<h3>Online now by country</h3><p class=\"panel-sub\">${Object.keys(d).length} countries"),
    ('33', "<div class=\"kpi\"><strong>${v.members.length}</strong><span>Members</span></div>",
     "<div class=\"kpi\"><strong>${v.members.length}</strong><span>Online now</span></div>"),
]
PAGE_PATCHES += [
    ("pages/members.html", "Countries where participating members currently work, shown at country level only. Select a country to see its engineers and filter the directory.",
     "Members who are online now, shown by the country where they work (country level only). Select a country to see who is online and filter the directory."),
    ("pages/members.html", "Pulsing marker = members in that country (number shown)", "Pulsing marker = members online now in that country (number shown)"),
]
PATCHES += [
    ('33', "${allMembers().length} members. ${Object.keys(d).length?'Select a marker to see members.':'No countries are represented yet.'}",
     "${Object.values(d).reduce((n,c)=>n+c.members.length,0)} online now. ${Object.keys(d).length?'Select a marker to see who is online.':'No members are online right now.'}"),
]

# ---------------------------------------------------------------- InhinyeroPH names (Jobs → Career Hub, etc.; header in static/header.js)
MAIN_PATCHES += [
    ('<h1 id="jobsTitle">Jobs</h1>', '<h1 id="jobsTitle">Career Hub</h1>'),
]

# ---------------------------------------------------------------- Round C: home after login/register, no license option, admin badges, simple profile card
PATCHES += [
    ('33', "function openLogin", "function iphGoHome(){try{parent.location.hash='#top'}catch(_){location.hash='#top'}}\nfunction openLogin"),
    ('33', "toast('Logged in as @'+r.user.username+'.');", "{toast('Logged in as @'+r.user.username+'.');iphGoHome()}"),
    ('33', "if(!edit&&saved.user.role==='admin')setTimeout(", "if(!edit)iphGoHome();if(!edit&&saved.user.role==='admin')setTimeout("),
    # "I am a PRC-licensed engineer" is no longer offered; members already marked licensed keep "Engr." (submit falls back to p.licensed).
    ('33', "${edit?'':row('rLicensed','PRC license',false,", "${''&&row('rLicensed','PRC license',false,"),
    # Admins can always show (badgesAdd) or hide (badgesRemove) a badge; otherwise the automatic rule decides.
    ('33', "const badgesOf=(member,stats=statsFor(member.username))=>BADGES.filter(b=>b.test?.(member,stats));",
     "const badgesOf=(member,stats=statsFor(member.username))=>{const d=member.you?directoryMembers.find(x=>x.username===member.username)||member:member;return BADGES.filter(b=>(d.badgesAdd||[]).includes(b.id)||(!(d.badgesRemove||[]).includes(b.id)&&b.test?.(member,stats)))};"),
    ('33', ('regex', r"  openModal\(member\.name,'MEMBER PROFILE · SAVED IN THIS BROWSER',.*?tabs\[nextIndex\]\.click\(\);\n  \}\);\n\}"),
     r"""  const d=member.you?directoryMembers.find(x=>x.username===member.username)||member:member;
  const company=member.privacy?.company===true?member.company:'';
  const role=publicTitle||member.jobRole||'';
  const headline=[member.discipline?member.discipline+(/engineer/i.test(member.discipline)?'':' Engineering'):'',role].filter(Boolean).join(' · ');
  const edu=member.gradYear==='studying'?'Currently studying':member.gradYear?'Class of '+member.gradYear:'';
  const bio=vis(member,'bio')&&member.bio?member.bio:'';
  const ini=s=>`<span class="iph-pp-ico" aria-hidden="true">${s}</span>`;
  const sec=(title,body,extra='')=>`<section class="iph-pp-card"><div class="iph-pp-h"><h3>${title}</h3>${extra}</div>${body}</section>`;
  const editBtn=own?'<button class="iph-pp-edit" data-act="edit" type="button" aria-label="Edit profile">Edit</button>':'';
  const checks=[['Profile photo',member.photo],['About you',bio],['Job title',role],['Industry',member.industry],['Institution',member.school],['Technical expertise',member.expertise.length],['Years of experience',member.years],['Licenses or certifications',member.certs.length||member.licensed]];
  const done=checks.filter(c=>c[1]).length,pct=Math.round(done/checks.length*100);
  const certs=[...(member.licensed||member.engr?['PRC-licensed engineer']:[]),...member.certs.map(c=>c.name)];
  const details=[['Discipline',member.discipline],['Member type',member.userType],['Philippine home region',vis(member,'region')?member.region:''],['Member since',member.joined?fmtDate(member.joined):'']].filter(f=>f[1]);
  const main=[
    sec('About',bio?`<p class="iph-pp-bio">${safe(bio)}</p>`:`<p class="iph-pp-muted">${own?'Tell other engineers about your work, projects and interests.':'No summary shared yet.'}</p>`,editBtn),
    sec('Experience',role||company||member.industry||member.years?`<div class="iph-pp-item">${ini('&#128188;')}<div><strong>${safe(role||'Engineer')}</strong><p>${[company,member.industry].filter(Boolean).map(safe).join(' · ')}</p>${member.years?`<p class="iph-pp-muted">${safe(String(member.years))} years of experience</p>`:''}${location?`<p class="iph-pp-muted">${safe(location)}</p>`:''}</div></div>`:`<p class="iph-pp-muted">No experience shared yet.</p>`,editBtn),
    sec('Education',member.school?`<div class="iph-pp-item">${ini('&#127891;')}<div><strong>${safe(member.school)}</strong>${edu?`<p class="iph-pp-muted">${safe(edu)}</p>`:''}</div></div>`:`<p class="iph-pp-muted">No education shared yet.</p>`,editBtn),
    sec('Technical expertise',member.expertise.length?`<div class="iph-pp-chips">${member.expertise.map(x=>`<span>${safe(x)}</span>`).join('')}</div>`:`<p class="iph-pp-muted">No expertise listed yet.</p>`,editBtn),
    certs.length?sec('Licenses and certifications',certs.map(c=>`<div class="iph-pp-item">${ini('&#128220;')}<div><strong>${safe(c)}</strong><p class="iph-pp-muted">Self-reported</p></div></div>`).join('')):'',
    sec('Activity','<div id="iphPpActivity"><p class="iph-pp-muted">Loading posts…</p></div>'),
  ].join('');
  const side=[
    own?sec('Profile strength',`<div class="iph-pp-meter" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div><p><strong>${pct}%</strong> complete</p>${done<checks.length?`<p class="iph-pp-muted">Add: ${checks.filter(c=>!c[1]).map(c=>c[0]).join(', ')}.</p><button class="btn btn-primary btn-sm" data-act="edit" type="button">Complete your profile</button>`:'<p class="iph-pp-muted">Your profile is complete.</p>'}`):'',
    sec('Badges',earned.length?`<div class="iph-pp-badges">${earned.map(b=>`<div>${badgeLink(b,'span')}</div>`).join('')}</div>`:`<p class="iph-pp-muted">No badges yet.</p>`,'<button class="iph-pp-edit" data-act="badgeGuide" type="button">Guide</button>'),
    details.length?sec('Details',`<dl class="iph-pp-dl">${details.map(([l,v])=>`<dt>${l}</dt><dd>${safe(v)}</dd>`).join('')}</dl>`):'',
  ].join('');
  openPage('Member profile','COMMUNITY · PROFILE',`<button class="iph-pp-back" data-iph-back type="button">&#8592; Back to Community</button>
  <div class="iph-pp">
    <section class="iph-pp-card iph-pp-top"><div class="iph-pp-cover"></div>
      <div class="iph-pp-id"><div class="iph-pp-av">${avatar(member,'lg')}${member.online||member.you?'<span class="iph-pp-on" title="Online now"></span>':''}</div>
        <div class="iph-pp-actions">${own?`<span class="iph-conn" data-conn-user="${safe(member.username)}" data-conn-full></span>`:`<span class="iph-conn" data-conn-user="${safe(member.username)}" data-conn-full></span><button class="btn btn-outline btn-sm" data-report="profile of ${safe(member.name)}" type="button">Report</button>`}</div></div>
      <div class="iph-pp-main"><h2>${safe(member.name)} ${tagOf(member)}</h2>
        ${headline?`<p class="iph-pp-head">${safe(headline)}</p>`:''}
        <p class="iph-pp-muted">${[location,member.school].filter(Boolean).map(safe).join(' · ')}</p>
        <p class="iph-pp-muted">@${safe(member.username)}${member.joined?' · Joined '+fmtDate(member.joined):''}${member.online&&!member.you?' · <span class="iph-pp-live">Online now</span>':''}</p>
        ${earned.length?`<div class="iph-pp-seals">${earned.slice(0,6).map(b=>badgeLink(b,'span')).join('')}</div>`:''}</div>
    </section>
    <div class="iph-pp-grid"><div class="iph-pp-col">${main}</div><aside class="iph-pp-col">${side}</aside></div>
  </div>
  <style>
  .iph-editpage:has(.iph-pp){max-width:none;width:100%}
  .iph-pp-back{border:0;background:none;color:#2f5fc4;font-weight:600;cursor:pointer;padding:4px 0;margin:0 0 10px}
  .iph-pp{display:grid;gap:16px}
  .iph-pp-card{background:#fff;border:1px solid rgba(29,29,31,.1);border-radius:14px;padding:18px 20px;box-shadow:0 1px 3px rgba(29,29,31,.05)}
  .iph-pp-top{padding:0;overflow:hidden}
  .iph-pp-cover{height:150px;background:linear-gradient(rgba(255,255,255,.08) 1px,transparent 1px) 0 0/24px 24px,linear-gradient(90deg,rgba(255,255,255,.08) 1px,transparent 1px) 0 0/24px 24px,linear-gradient(120deg,#0b2f7a 0%,#1e5bd8 60%,#3b82f6 100%)}
  .iph-pp-id{display:flex;justify-content:space-between;align-items:flex-end;padding:0 24px;margin-top:-64px}
  .iph-pp-av{position:relative;border-radius:50%;padding:4px;background:#fff;line-height:0}
  .iph-pp-av>*:first-child{width:128px!important;height:128px!important;font-size:40px!important;border-radius:50%!important}
  .iph-pp-on{position:absolute;right:12px;bottom:12px;width:20px;height:20px;border-radius:50%;background:#22a447;border:3px solid #fff}
  .iph-pp-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;padding-bottom:6px}
  .iph-pp-main{padding:10px 24px 22px}
  .iph-pp-main h2{margin:0;font-size:1.6rem;line-height:1.25}
  .iph-pp-head{margin:4px 0 6px;font-size:1.05rem}
  .iph-pp-main p{margin:2px 0}
  .iph-pp-muted{color:#6e6e73;margin:2px 0}
  .iph-pp-live{color:#22a447;font-weight:600}
  .iph-pp-seals{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
  .iph-pp-grid{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:start}
  .iph-pp-col{display:grid;gap:16px}
  .iph-pp-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
  .iph-pp-h h3{margin:0;font-size:1.1rem}
  .iph-pp-edit{border:1px solid rgba(29,29,31,.15);background:#fff;border-radius:999px;padding:3px 12px;font-size:.85rem;cursor:pointer}
  .iph-pp-bio{margin:0;line-height:1.6;white-space:pre-line}
  .iph-pp-item{display:flex;gap:12px;padding:8px 0}
  .iph-pp-item+.iph-pp-item{border-top:1px solid rgba(29,29,31,.08)}
  .iph-pp-item strong{display:block}.iph-pp-item p{margin:2px 0}
  .iph-pp-ico{flex:none;width:44px;height:44px;border-radius:10px;background:#eef3fd;display:grid;place-items:center;font-size:22px}
  .iph-pp-chips{display:flex;flex-wrap:wrap;gap:8px}
  .iph-pp-chips span{padding:5px 12px;border-radius:999px;background:#eef3fd;color:#1d3f8f;font-size:.9rem}
  .iph-pp-meter{height:8px;border-radius:99px;background:#e9e9ee;overflow:hidden;margin-bottom:8px}
  .iph-pp-meter span{display:block;height:100%;background:linear-gradient(90deg,#1e5bd8,#22a447)}
  .iph-pp-badges{display:flex;flex-wrap:wrap;gap:8px}
  .iph-pp-dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 12px;margin:0}
  .iph-pp-dl dt{color:#6e6e73}.iph-pp-dl dd{margin:0}
  .iph-pp-post{display:block;width:100%;text-align:left;border:0;background:none;padding:10px 0;cursor:pointer;font:inherit;color:inherit}
  .iph-pp-post+.iph-pp-post{border-top:1px solid rgba(29,29,31,.08)}
  .iph-pp-post:hover strong{text-decoration:underline}
  .iph-pp-post small,.iph-pp-post strong{display:block}.iph-pp-post p{margin:2px 0;color:#424245;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  @media (max-width:860px){.iph-pp-grid{grid-template-columns:1fr}.iph-pp-id{padding:0 16px}.iph-pp-main{padding:10px 16px 18px}.iph-pp-av>*:first-child{width:104px!important;height:104px!important}}
  </style>`);
  $('#memberViewBody [data-iph-back]')?.addEventListener('click',closeModal);
  const actBox=$('#iphPpActivity'),mid=d.memberId||member.memberId;
  const goPost=id=>{try{parent.location.hash='#post-'+id}catch(_){location.hash='#post-'+id}};
  if(actBox&&mid)fetch('/api/feed?authors='+encodeURIComponent(mid),{credentials:'same-origin'}).then(r=>r.ok?r.json():Promise.reject()).then(j=>{
    const posts=(j.posts||[]).slice(0,5);
    actBox.innerHTML=posts.length?posts.map(p=>`<button class="iph-pp-post" type="button" data-pp-post="${safe(p.id)}"><small class="iph-pp-muted">${safe(fmtDate(p.created))}${p.helpful?` · ${p.helpful} reaction${p.helpful>1?'s':''}`:''}${p.comments?` · ${p.comments} comment${p.comments>1?'s':''}`:''}</small><strong>${safe(p.title||(p.kind==='question'?'Question':'Post'))}</strong>${p.body?`<p>${safe(p.body)}</p>`:''}</button>`).join(''):`<p class="iph-pp-muted">${own?'You have not posted yet. Share something in the Feed.':'No posts yet.'}</p>`;
    actBox.querySelectorAll('[data-pp-post]').forEach(b=>b.addEventListener('click',()=>goPost(b.dataset.ppPost)));
  }).catch(()=>{actBox.innerHTML='<p class="iph-pp-muted">Posts could not be loaded.</p>'});
  else if(actBox)actBox.innerHTML='<p class="iph-pp-muted">No posts yet.</p>';
}"""),
]

# ---------------------------------------------------------------- Profile photo: one-click button, crop, instant save (static/photo.js)
MAIN_PATCHES += [
    ('</body>', f'<script src="/photo.js?v={_feed_version("photo.js")}" defer></script></body>'),
]
_PHOTO_JS = r"""const IPH_PH=()=>{try{return parent.IPH_PHOTO||null}catch(_){return null}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-iph-photo]');if(!b)return;e.preventDefault();const P=IPH_PH();if(P)P.open();else toast('Photo upload is not available here.')});
try{parent.addEventListener('iph:photo',()=>{const pv=document.getElementById('rPhotoPrev'),ph=IPH_ACC&&IPH_ACC.profile&&IPH_ACC.profile.photo;if(pv)pv.innerHTML=ph?`<img src="${safe(ph)}" alt="">`:'';const t=document.getElementById('rPhotoBtn');if(t)t.textContent=ph?'Change photo':'Upload photo'})}catch(_){}
function iphPhotoField(p,edit){const ph=edit?((IPH_ACC&&IPH_ACC.profile&&IPH_ACC.profile.photo)||p.photo||''):'';return `<div class="iph-phf"><span class="iph-phf-av" id="rPhotoPrev">${ph?`<img src="${safe(ph)}" alt="">`:''}</span><div><button type="button" class="btn btn-outline btn-sm" id="rPhotoBtn">${ph?'Change photo':'Upload photo'}</button><div class="hint">${edit?'Saved as soon as you choose it. Drag to position your face in the circle.':'Optional. Choose a clear photo of your face; it is added when you register.'}</div></div></div><style>.iph-phf{display:flex;align-items:center;gap:14px}.iph-phf-av{flex:none;width:64px;height:64px;border-radius:50%;background:#eef3fd url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%237a8fc0' stroke-width='1.6'%3E%3Ccircle cx='12' cy='9' r='4'/%3E%3Cpath d='M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6'/%3E%3C/svg%3E") center/60% no-repeat;overflow:hidden}.iph-phf-av img{width:100%;height:100%;object-fit:cover}</style>`}
function iphPhotoWire(edit){const b=$('#rPhotoBtn');if(!b)return;b.addEventListener('click',()=>{const P=IPH_PH();if(!P)return toast('Photo upload is not available here.');if(edit)P.open();else P.open({current:'',onPick:(blob,url)=>{window.__iphRegPhoto=blob;$('#rPhotoPrev').innerHTML=`<img src="${url}" alt="">`;b.textContent='Change photo'}})})}
"""
PATCHES += [
    ('33', "function iphGoHome(){", _PHOTO_JS + "function iphGoHome(){"),
    # The plain file field becomes the photo button (crop dialog); edit saves at once, registration uploads after the account exists.
    ('33', """<div class="fld"><label for="rPhoto">Profile picture</label><input id="rPhoto" type="file" accept="image/*"/><div class="hint">Resized to a small thumbnail and shown on your public card.</div></div>""",
     """<div class="fld"><label for="rPhotoBtn">Profile picture</label>${iphPhotoField(p,edit)}</div>"""),
    ('33', "let photo=p.photo||'';const file=$('#rPhoto').files[0];if(file){try{photo=await thumb(file)}catch(x){return fail('That image could not be read. Try another file.')}}",
     "let photo=edit?((IPH_ACC&&IPH_ACC.profile&&IPH_ACC.profile.photo)||p.photo||''):'';"),
    ('33', "$('#regCancel').addEventListener('click',closeModal);iphSchoolSetup(p);", "$('#regCancel').addEventListener('click',closeModal);iphSchoolSetup(p);iphPhotoWire(edit);"),
    ('33', "if(!edit)iphGoHome();if(!edit&&saved.user.role==='admin')setTimeout(",
     "if(!edit&&window.__iphRegPhoto){const P=IPH_PH(),bl=window.__iphRegPhoto;window.__iphRegPhoto=null;if(P)P.uploadBlob(bl).catch(x=>toast('Your photo could not be added: '+x.message))}if(!edit)iphGoHome();if(!edit&&saved.user.role==='admin')setTimeout("),
    # Profile page: camera button on your own photo, and "Add a photo" in Profile strength.
    ('33', "<div class=\"iph-pp-av\">${avatar(member,'lg')}${member.online||member.you?'<span class=\"iph-pp-on\" title=\"Online now\"></span>':''}</div>",
     "<div class=\"iph-pp-av\">${avatar(member,'lg')}${own&&IPH_PH()?IPH_PH().cameraButton(member.photo?'Change profile photo':'Add a profile photo'):(member.online||member.you?'<span class=\"iph-pp-on\" title=\"Online now\"></span>':'')}</div>"),
    ('33', "<button class=\"btn btn-primary btn-sm\" data-act=\"edit\" type=\"button\">Complete your profile</button>",
     "${member.photo?'':'<button class=\"btn btn-outline btn-sm\" data-iph-photo type=\"button\" style=\"margin-right:6px\">Add a photo</button>'}<button class=\"btn btn-primary btn-sm\" data-act=\"edit\" type=\"button\">Complete your profile</button>"),
    ('33', "  $('#memberViewBody [data-iph-back]')?.addEventListener('click',closeModal);",
     "  $('#memberViewBody [data-iph-back]')?.addEventListener('click',closeModal);try{IPH_PH()&&IPH_PH().addCss(document)}catch(_){}"),
]


# ---------------------------------------------------------------- Round D: home after Google sign-in, emblem-only badges, discipline before job role
_ROLE_ROW = "   ${row('rRole','Job role',false,`<select id=\"rRole\">${optList(JOB_ROLES,p.jobRole,'Select...')}</select>`)}\n"
_DISC_ROW = "   ${row('rDisc','Job (engineering discipline)',true,`<select id=\"rDisc\" required>${optList(DISCIPLINES,p.discipline,'Select...')}</select>`)}\n"
PATCHES += [
    # Google: a returning member goes straight to the Engineering Feed; a new one completes the profile form first,
    # then goes to the feed when it is saved (or closed with Cancel).
    ('33', "else toast((r.linked?'Your account is now linked to Google. Use \"Continue with Google\" to log in from now on. ':'')+'Logged in as @'+r.user.username+'.');",
     "else{toast((r.linked?'Your account is now linked to Google. Use \"Continue with Google\" to log in from now on. ':'')+'Logged in as @'+r.user.username+'.');iphGoHome()}"),
    ('33', "if(r.created){openRegister(true);", "if(r.created){window.__iphGNew=1;openRegister(true);"),
    ('33', "if(!edit)iphGoHome();if(!edit&&saved.user.role==='admin')setTimeout(",
     "if(!edit||window.__iphGNew){window.__iphGNew=0;iphGoHome()}if(!edit&&saved.user.role==='admin')setTimeout("),
    ('33', "$('#regCancel').addEventListener('click',closeModal);iphSchoolSetup(p);",
     "$('#regCancel').addEventListener('click',closeModal);$('#regCancel').addEventListener('click',()=>{if(window.__iphGNew){window.__iphGNew=0;iphGoHome()}});iphSchoolSetup(p);"),
    # Registration / Edit profile: the engineering discipline comes first, the job role after it.
    ('33', _ROLE_ROW + _DISC_ROW, _DISC_ROW + _ROLE_ROW),
    # Arcana badges show as the emblem alone (50 x 50), named by its tooltip and for screen readers.
    ('33', "return `<${tag} class=\"badge-link\"${action}>${badgeArt(badge)}${safe(badge.name)}</${tag}>`;",
     "return `<${tag} class=\"badge-link iph-emblem\"${action} title=\"${safe(badge.name)}\" aria-label=\"${safe(badge.name)}\"${tag==='button'?'':' role=\"img\"'}>${badgeArt(badge)}</${tag}>`;"),
]
PAGE_PATCHES += [
    ("pages/members.html", "</head>",
     "<style id=\"iph-emblem\">html body .badge-link.iph-emblem{width:50px!important;height:50px!important;padding:0!important;gap:0!important;"
     "border:0!important;border-radius:0!important;background:transparent!important;justify-content:center;flex:none}"
     "html body .badge-link.iph-emblem .arcana-seal,html body .badge-link.iph-emblem .iph-badge-png{width:50px!important;height:50px!important}"
     "html body .badge-link.iph-emblem:hover{transform:translateY(-1px)}"
     "html body .badge-link.iph-emblem:focus-visible{outline:2px solid #5d6bc9;outline-offset:2px;border-radius:50%!important}"
     ".iph-pp-badges>div{display:contents}</style></head>"),
]

# ---------------------------------------------------------------- Round E: Career Hub tools (CV / Resume and Cover Letter builders)
MAIN_PATCHES += [
    ('<p>Browse engineering openings added to this browser.</p>',
     '<p>Browse engineering openings, and build your CV and cover letter.</p>'
     '<nav class="iph-career-tools" aria-label="Career tools">'
     '<a href="#cv-builder"><span class="iph-ct-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg></span>'
     '<span><b>CV / Resume Builder</b><small>Philippine and overseas formats, quality score, PDF download</small></span></a>'
     '<a href="#cv-cover-letter-builder"><span class="iph-ct-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></span>'
     '<span><b>Cover Letter Builder</b><small>Match a job ad and download a ready letter</small></span></a>'
     '</nav>'
     '<style>.iph-career-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:18px 0 6px;max-width:820px}'
     '.iph-career-tools a{display:flex;gap:12px;align-items:flex-start;padding:14px 16px;border:1px solid #e8e2f5;border-radius:14px;background:#fff;color:#2d2a3e;text-decoration:none;transition:border-color .15s,box-shadow .15s}'
     '.iph-career-tools a:hover,.iph-career-tools a:focus-visible{border-color:#5d6bc9;box-shadow:0 4px 14px rgba(93,107,201,.12)}'
     '.iph-career-tools b{display:block;font-size:15px}.iph-career-tools small{display:block;margin-top:2px;font-size:12.5px;color:#6b6880;line-height:1.4}'
     '.iph-ct-ico{flex:none;width:38px;height:38px;border-radius:10px;background:#eef0fb;display:grid;place-items:center}'
     '.iph-ct-ico svg{width:20px;height:20px;fill:none;stroke:#5d6bc9;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}'
     '@media(max-width:760px){.iph-career-tools{grid-template-columns:1fr}}</style>'),
]

# ---------------------------------------------------------------- Round E: member directory, 4 cards a row, "Members you may know" first, the rest in random order
_MEMBER_CARD = r"""function memberCard(member,stats,why){
  const badges=badgesOf(member,stats);
  const strip=badges.slice(0,3).map(b=>badgeLink(b,'span')).join('')+(badges.length>3?`<button class="iph-mc-more" type="button" data-profile="${safe(member.username)}" aria-label="${badges.length-3} more badges">+${badges.length-3}</button>`:'');
  const role=vis(member,'title')&&member.title?member.title:(member.jobRole||'');
  const headline=[member.discipline,role].filter(Boolean).join(' · ')||'InhinyeroPH member';
  const place=[member.region&&vis(member,'region')?member.region:'',member.country?cName(member.country):''].filter(Boolean).join(', ');
  const u=safe(member.username);
  let first=false;try{const c=parent.IPH_CONNECT;first=!member.you&&!!c&&c.status(member.username)==='connected'}catch(_){}
  const pin='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>';
  return `<article class="mcard iph-mc ${member.you?'you':''}">
    ${first?'<span class="iph-mc-first" title="1st-degree connection"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>1st</span>':member.you?'<span class="iph-mc-first you">You</span>':''}
    <div class="iph-mc-top">
      <button class="iph-mc-av" type="button" data-profile="${u}" tabindex="-1" aria-hidden="true">${avatar(member)}${member.online&&!member.you?'<span class="iph-mc-on"></span>':''}</button>
      <div class="iph-mc-body">
        <button class="member-name-button iph-mc-name" type="button" data-profile="${u}">${safe(member.name)}</button>
        <p class="iph-mc-head">${safe(headline)}</p>
        ${place?`<p class="iph-mc-place">${pin}<span>${safe(place)}</span></p>`:''}
      </div>
    </div>
    ${why?`<p class="iph-mc-why">${safe(why)}</p>`:''}
    <div class="iph-mc-foot">
      ${strip?`<div class="card-arcana iph-mc-badges">${strip}</div>`:''}
      <p class="iph-mc-stats">${stats.rep} ${stats.rep===1?'point':'points'}${member.joined?` · Joined ${fmtDate(member.joined)}`:''}</p>
    </div>
    <div class="iph-mc-actions">${member.you?'':`<span class="iph-conn" data-conn-user="${u}"></span>`}<button class="btn btn-outline btn-sm" type="button" data-profile="${u}">View profile</button></div>
  </article>`;
}
"""
_DIR_HELPERS = r"""// Suggestions: members who share your school, discipline, company, country, region or industry come first
// ("Members you may know"); everyone else follows in a random order that stays the same for this visit.
function iphDirSeed(){try{let s=sessionStorage.getItem('iph_dir_seed');if(!s){s=String(Math.random()).slice(2,10);sessionStorage.setItem('iph_dir_seed',s)}return s}catch(_){return '1'}}
function iphRand(key){let h=2166136261;for(const c of iphDirSeed()+':'+key){h^=c.charCodeAt(0);h=Math.imul(h,16777619)>>>0}return h}
// Connections arrive after the first draw: draw again when the set of people you are connected with changes.
(()=>{let sig='';const hook=()=>{try{const c=parent.IPH_CONNECT;if(!c){setTimeout(hook,500);return}c.onChange(()=>{const now=c.connections.map(p=>p.username).sort().join(',');if(now!==sig){sig=now;if(document.getElementById('memberGrid'))renderDirectory()}})}catch(_){}};hook()})();
function iphMeFull(){const you=allMembers().find(x=>x.you);if(!you)return null;const p=(IPH_ACC&&IPH_ACC.profile)||{};return Object.assign({},you,p,{country:p.country||you.country})}
function iphSimilar(me,m){
  if(!me||m.you||m.username===me.username)return {score:0,why:''};
  try{const c=parent.IPH_CONNECT;if(c&&c.status(m.username)==='connected')return {score:0,why:''}}catch(_){}
  const same=(a,b)=>!!a&&!!b&&String(a).trim().toLowerCase()===String(b).trim().toLowerCase();
  const r=[];
  if(same(me.school,m.school))r.push([3,Math.abs((+me.gradYear||0)-(+m.gradYear||0))<=1&&+me.gradYear?'Batchmate at '+m.school:'Studied at '+m.school]);
  if(same(me.discipline,m.discipline))r.push([3,'Also in '+m.discipline]);
  if(same(me.company,m.company))r.push([2,'Works at '+m.company]);
  if(same(me.region,m.region)&&vis(m,'region'))r.push([1,'From '+m.region]);
  if(me.country&&m.country&&same(cName(me.country),cName(m.country)))r.push([1,'Also in '+cName(m.country)]);
  if(same(me.industry,m.industry))r.push([1,'Same industry']);
  r.sort((a,b)=>b[0]-a[0]);
  return {score:r.reduce((n,x)=>n+x[0],0),why:r.slice(0,2).map(x=>x[1]).join(' · ')};
}
function renderDirectory(){"""
PATCHES += [
    ('33', ('regex', r"function memberCard\(member,stats\)\{.*?\n\}\n(?=\nfunction renderDirectory)"), _MEMBER_CARD),
    ('33', "function renderDirectory(){", _DIR_HELPERS),
    ('33', "  list.sort(compare[sort]);",
     "  if(compare[sort])list.sort(compare[sort]);\n"
     "  else{const me=iphMeFull();list.forEach(x=>{const r=iphSimilar(me,x.m);x.score=r.score;x.why=r.why});list.sort((a,b)=>iphRand(a.m.username)-iphRand(b.m.username))}"),
    ('33', "  if(list.length)grid.innerHTML=list.map(({m,s})=>memberCard(m,s)).join('');",
     "  if(list.length){const sugg=!compare[sort]&&!chips.length?[...list].filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,8):[];const rest=list.filter(x=>!sugg.includes(x));"
     "grid.innerHTML=(sugg.length?'<h3 class=\"iph-dir-h\">Members you may know</h3>'+sugg.map(x=>memberCard(x.m,x.s,x.why)).join('')+'<h3 class=\"iph-dir-h\">More members</h3>':'')+rest.map(x=>memberCard(x.m,x.s)).join('')}"),
]
PAGE_PATCHES += [
    ("pages/members.html", '<select id="fSort"><option value="active">Most active</option>',
     '<select id="fSort"><option value="suggested" selected>Suggested for you</option><option value="active">Most active</option>'),
    ("pages/members.html", "</head>", """<style id="iph-mcards">
/* Inside the page's first cascade layer: its !important rules (e.g. a 3-column grid) outrank unlayered ones. */
@layer iph-apple74 {
html body #memberGrid.member-grid:not(.list){grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:14px!important}
@media(max-width:1100px){html body #memberGrid.member-grid:not(.list){grid-template-columns:repeat(3,minmax(0,1fr))!important}}
@media(max-width:820px){html body #memberGrid.member-grid:not(.list){grid-template-columns:repeat(2,minmax(0,1fr))!important}}
@media(max-width:520px){html body #memberGrid.member-grid:not(.list){grid-template-columns:1fr!important}}
html body #memberGrid .iph-dir-h{grid-column:1/-1;margin:6px 2px -2px!important;font-size:15px!important;font-weight:700;color:#2d2a3e}
html body #memberGrid .iph-dir-h:first-child{margin-top:0!important}
html body #memberGrid .mcard.iph-mc{position:relative;display:flex!important;flex-direction:column!important;align-items:stretch;text-align:left;gap:0!important;padding:18px!important;border-radius:16px!important;border:1px solid #e6e8ef!important;background:#fff!important;box-shadow:0 1px 2px rgba(15,23,42,.04),0 6px 18px rgba(15,23,42,.05)!important;min-height:0!important}
html body #memberGrid .mcard.iph-mc:hover{box-shadow:0 2px 4px rgba(15,23,42,.05),0 10px 24px rgba(15,23,42,.08)!important}
html body #memberGrid .iph-mc-first{position:absolute;top:14px;right:14px;display:inline-flex;align-items:center;gap:4px;padding:3px 9px 3px 7px;border-radius:999px;background:#fdf1c7;color:#9a6b00;font-size:12px;font-weight:700;line-height:1.2}
html body #memberGrid .iph-mc-first svg{width:13px;height:13px;color:#e0a100}
html body #memberGrid .iph-mc-first.you{background:#eef0fb;color:#4c58b5;padding:3px 9px}
html body #memberGrid .iph-mc-top{display:flex;align-items:center;gap:12px;padding-right:44px}
html body #memberGrid .iph-mc-av{position:relative;flex:none;padding:0;border:0;background:none;cursor:pointer;border-radius:50%}
html body #memberGrid .iph-mc-av .avatar{width:60px!important;height:60px!important;font-size:20px!important;border:2px solid #fff;box-shadow:0 0 0 1px #e6e8ef}
html body #memberGrid .iph-mc-on{position:absolute;right:2px;bottom:2px;width:12px;height:12px;border-radius:50%;background:#1fa463;border:2px solid #fff}
html body #memberGrid .iph-mc-body{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;padding:0}
html body #memberGrid .iph-mc-name{max-width:100%;padding:0!important;font-size:16px!important;font-weight:700!important;line-height:1.25;color:#0f172a;text-align:left;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
html body #memberGrid .iph-mc-name:hover{text-decoration:underline}
html body #memberGrid .iph-mc-head{margin:3px 0 0!important;font-size:13px!important;color:#475569;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
html body #memberGrid .iph-mc-place{display:flex;align-items:center;gap:4px;margin:3px 0 0!important;font-size:12.5px!important;color:#64748b;min-width:0}
html body #memberGrid .iph-mc-place svg{width:14px;height:14px;flex:none}
html body #memberGrid .iph-mc-place span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
html body #memberGrid .iph-mc-why{margin:10px 0 0!important;font-size:12px!important;color:#4c58b5;line-height:1.4}
html body #memberGrid .iph-mc-foot{margin-top:14px;padding-top:12px;border-top:1px solid #eef0f4;display:flex;flex-direction:column;gap:8px}
html body #memberGrid .iph-mc-stats{margin:0!important;font-size:12.5px!important;color:#64748b}
html body #memberGrid .iph-mc-badges{display:flex!important;justify-content:flex-start;align-items:center;gap:6px!important;margin:0!important;padding:0!important;border:0!important}
html body #memberGrid .iph-mc-more{font-size:12px;font-weight:700;color:#5d6bc9;background:#eef0fb;border:0;border-radius:999px;padding:4px 8px;cursor:pointer}
html body #memberGrid .iph-mc-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto;padding-top:14px}
html body #memberGrid .iph-mc-actions .iph-conn{display:contents!important;margin:0!important}
html body #memberGrid .iph-mc-actions .btn{flex:1 1 0;min-width:108px;min-height:36px;justify-content:center;border-radius:10px!important;font-size:13px!important;font-weight:600!important;white-space:nowrap;padding:0 10px!important}
html body #memberGrid.list .mcard.iph-mc{flex-direction:row!important;flex-wrap:wrap;align-items:center;padding:14px 16px!important;gap:12px 18px!important}
html body #memberGrid.list .iph-mc-first{position:static;order:5}
html body #memberGrid.list .iph-mc-top{flex:1 1 260px;padding-right:0}
html body #memberGrid.list .iph-mc-why{margin:0!important}
html body #memberGrid.list .iph-mc-foot{margin:0;padding:0;border:0}
html body #memberGrid.list .iph-mc-actions{padding:0;margin:0;min-width:230px}
@media(max-width:640px){html body #memberGrid.list .mcard.iph-mc{flex-wrap:wrap}html body #memberGrid.list .iph-mc-actions{width:100%}}
}
</style></head>"""),
]

# Round F: the site header already names the page, so the builders' own logo, title and "Careers / Jobs" link go.
for _page in ("pages/cv-builder.html", "pages/cv-cover-letter-builder.html"):
    PAGE_PATCHES += [
        (_page, '<header class="topbar">\n  <div class="brand">', '<header class="topbar iph-nobrand">\n  <div class="brand" hidden>'),
        (_page, '<a class="career-back" href="#jobs"', '<a class="career-back" hidden href="#jobs"'),
        (_page, "</head>", "<style id=\"iph-nobrand\">.topbar.iph-nobrand .brand,.topbar.iph-nobrand .career-back{display:none!important}"
                ".topbar.iph-nobrand{justify-content:flex-end!important}.topbar.iph-nobrand .top-actions{margin-left:auto!important}</style></head>"),
    ]

# ---------------- Cost & Estimate overview polish (escaped srcdoc frame inside the main document):
# - the content sat flush against the edges of its white panel: give the panel inner spacing;
# - two card icons had a tinted tile and two had none: one tinted tile style for all four;
# - "Create New Estimate" stood alone in its own row: it now sits beside a "Get started" heading;
# - Quick Calculators showed three of the ten calculators: show six, three per row (two on phones).
_COST_POLISH = std_style(
    "html body #iph-cost-app.iph-cost{padding:20px 24px 16px!important;box-sizing:border-box!important}"
    "html body #iph-cost-app .ip36-estimate-actions{display:flex!important;align-items:flex-end!important;justify-content:space-between!important;gap:16px!important;margin:6px 0 14px!important}"
    "html body #iph-cost-app .ip36-start h2{margin:0!important;font:700 21px/1.2 system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif!important;letter-spacing:-.02em!important;color:#2d2a3e!important}"
    "html body #iph-cost-app .ip36-start p{margin:3px 0 0!important;font:13px/1.5 system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif!important;color:#6c6880!important}"
    "html body #iph-cost-app .ip36-estimate-actions .ip36-primary{flex:none!important}"
    "html body #iph-cost-app .ip36-icon{border-radius:10px!important;border:0!important}"
    "html body #iph-cost-app .ip36-icon.ip36-blue{background:rgba(0,113,227,.1)!important;color:#0071e3!important}"
    "html body #iph-cost-app .ip36-icon.ip36-green{background:rgba(52,168,103,.12)!important;color:#23824d!important}"
    "html body #iph-cost-app .ip36-icon.ip36-gold{background:rgba(214,158,46,.15)!important;color:#a8701a!important}"
    "html body #iph-cost-app .ip36-icon.ip36-red{background:rgba(224,108,117,.13)!important;color:#c2414c!important}"
    "html body #iph-cost-app #overview-tools{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:8px!important}"
    "@media (max-width:640px){html body #iph-cost-app.iph-cost{padding:14px 12px 12px!important}"
    "html body #iph-cost-app .ip36-estimate-actions{flex-wrap:wrap!important;align-items:flex-start!important}"
    "html body #iph-cost-app .ip36-estimate-actions .ip36-primary{width:100%!important;justify-content:center!important}"
    "html body #iph-cost-app #overview-tools{grid-template-columns:repeat(2,minmax(0,1fr))!important}}",
    'iph-cost-polish')
_esc = lambda s: s.replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')
MAIN_PATCHES += [
    ('&lt;style id=&quot;ref-cost&quot;&gt;', _esc(_COST_POLISH) + '&lt;style id=&quot;ref-cost&quot;&gt;'),
    ('ip36-estimate-actions&quot;&gt;&lt;button class=&quot;ip36-primary&quot;',
     'ip36-estimate-actions&quot;&gt;&lt;div class=&quot;ip36-start&quot;&gt;&lt;h2&gt;Get started&lt;/h2&gt;'
     '&lt;p&gt;Pick a tool below, or start a new project estimate.&lt;/p&gt;&lt;/div&gt;&lt;button class=&quot;ip36-primary&quot;'),
    ('[&#x27;concrete&#x27;,&#x27;masonry&#x27;,&#x27;tiles&#x27;]',
     '[&#x27;concrete&#x27;,&#x27;rebar&#x27;,&#x27;formwork&#x27;,&#x27;masonry&#x27;,&#x27;painting&#x27;,&#x27;tiles&#x27;]'),
]

# My Connections: /members-connections opens a view of the Members page listing your connections
# (the profile card's "My Connections" link goes there).
PATCHES += [
    ("31", "['register','login','profile','badges','visitors',", "['register','login','profile','badges','visitors','connections',"),
    ("33", "if(Object.hasOwn(MEMBER_VIEWS,start)){openMemberView(start);return}",
     "if(Object.hasOwn(MEMBER_VIEWS,start)){openMemberView(start);return}if(start==='connections'&&window.iphMyConnections){window.iphMyConnections();return}"),
]


# ---------------- @mentions (static/mention.js; API in dist/src/worker.js "mentions" and GET /api/mentions).
# The script loads before the deferred feed, Messages and connections scripts that use window.IPH_MENTION. In the
# Forum, the topic and reply boxes get the picker, md() shows the saved tokens as profile links, and the topic and
# reply texts are encoded before they are sent.
MAIN_PATCHES += [
    ('</head>', f'<script src="/mention.js?v={_feed_version("mention.js")}" defer></script></head>'),
]
PAGE_PATCHES += [
    ("pages/forums.html", "</body>",
     f'<script src="/mention.js?v={_feed_version("mention.js")}"></script>'
     "<script>window.IPH_MENTION&&IPH_MENTION.watch('#aBody, #replyText')</script></body>"),
]
PATCHES += [
    ("32", "function md(src){ // safe rendering: escape first, then a small formatting subset\n",
     "function md(src){ // safe rendering: escape first, then a small formatting subset\n"
     "  const iphMx=window.IPH_MENTION?IPH_MENTION.protect(src):{text:src,restore:h=>h};src=iphMx.text;\n"),
    ("32", r"flush();return out.join('').replace(/\u0000(\d+)\u0000/g,(m,i)=>'<pre>'+blocks[+i]+'</pre>')}",
     r"flush();return iphMx.restore(out.join('').replace(/\u0000(\d+)\u0000/g,(m,i)=>'<pre>'+blocks[+i]+'</pre>'))}"),
    ("32", "function addReply(tid,text){if(!need())return;",
     "function addReply(tid,text){if(!need())return;if(window.IPH_MENTION)text=IPH_MENTION.encode(text);"),
    ("32", "forumMutate('POST','/api/forum/threads',v)",
     "forumMutate('POST','/api/forum/threads',window.IPH_MENTION?{...v,body:IPH_MENTION.encode(v.body)}:v)"),
]

# ---------------- Profile sections (static/sections.js; API in dist/src/worker.js "profile sections", migration 0021).
# The profile page gets Work Experience, Education, Projects, About, Skills, Licenses & Certifications, Training and
# Seminars, Recommendations, Publications and Organizations, with "Add profile section" on your own profile. New
# members are offered the sections right after sign-up, and the CV / Resume Builder can fill itself from them.
PAGE_PATCHES += [
    ("pages/members.html", "</body>", f'<script src="/sections.js?v={_feed_version("sections.js")}"></script></body>'),
]
PATCHES += [
    ('33', "try{IPH_PH()&&IPH_PH().addCss(document)}catch(_){}",
     "try{IPH_PH()&&IPH_PH().addCss(document)}catch(_){}"
     "try{window.__iphPsArgs={member,own,role,company,headline,bio};window.IPH_SECTIONS&&IPH_SECTIONS.mount(window.__iphPsArgs)}catch(_){}"),
    ('33', "function iphGoHome(){",
     "function iphOfferSections(){const D=(()=>{try{return parent.IPH_DIALOG||window.IPH_DIALOG}catch(_){return window.IPH_DIALOG}})();if(!D)return;"
     "D.confirm('Add your work experience, education, projects, licenses, training and more. Your profile sections also fill the CV / Resume Builder for you.',"
     "{title:'Build your professional profile',ok:'Add profile sections',cancel:'Later',tone:'ask'}).then(y=>{if(!y)return;if(window.IPH_SECTIONS&&document.querySelector('#memberViewBody .iph-ps [data-ps-section]')&&document.querySelector('[data-ps-menu]')){IPH_SECTIONS.openMenu();return}window.__iphPsOpenMenu=1;"
     "try{parent.location.hash='#members-profile'}catch(_){location.hash='#members-profile'}})}\nfunction iphGoHome(){"),
    ('33', "if(!edit||window.__iphGNew){window.__iphGNew=0;iphGoHome()}",
     "if(!edit||window.__iphGNew){window.__iphGNew=0;iphGoHome();setTimeout(iphOfferSections,700)}"),
]
_CV_FROM_PROFILE = r"""
/* Fill the CV from the member's InhinyeroPH profile sections (GET /api/me/sections) and account (GET /api/me). */
async function iphCvFromProfile(auto){
  const get=u=>fetch(u,{credentials:'same-origin'}).then(r=>r.ok?r.json():Promise.reject(new Error(r.status===401?'Sign in to InhinyeroPH to use your profile.':'Your profile could not be loaded.')));
  let me,sec;
  try{[me,sec]=await Promise.all([get('/api/me'),get('/api/me/sections')])}catch(x){toast(x.message);return}
  const u=me&&me.user;if(!u){toast('Sign in to InhinyeroPH to use your profile.');return}
  const p=me.profile||{},s=sec.sections||{},has=k=>(s[k]||[]).length;
  if(!Object.keys(s).some(has)&&!p.first){toast('Your profile has no sections yet. Add them on your profile page first.');return}
  if(hasData()){const D=window.IPH_DIALOG||(parent&&parent.IPH_DIALOG);const q='The matching parts of this CV will be replaced with your InhinyeroPH profile. Contact and personal details you typed here stay.';const ok=D?await D.confirm(q,{title:'Fill this CV from your profile?',ok:'Fill from profile'}):window.confirm(q);if(!ok)return}
  const M=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const ml=v=>{const m=/^(\d{4})-(\d{2})/.exec(v||'');return m?M[+m[2]-1].slice(0,3)+' '+m[1]:''};
  const yr=v=>(/^(\d{4})/.exec(v||'')||[])[1]||'';
  const by=(k,a,b)=>(s[k]||[]).slice().sort((x,y)=>(y[b]||(a&&y[a]?'9999':'')).localeCompare(x[b]||(a&&x[a]?'9999':''))||(y[a]||'').localeCompare(x[a]||''));
  const name=[p.licensed?'Engr.':'',p.first,p.middle,p.last,p.suffix].filter(Boolean).join(' ').trim();
  if(name)S.p.name=name;
  const about=(s.about||[])[0];
  if(about&&about.headline)S.p.title=about.headline;else if(!S.p.title&&(p.jobRole||p.title))S.p.title=p.title||p.jobRole;
  if(u.email&&!S.p.email)S.p.email=u.email;
  if(!S.p.address){const c=p.country||'',a=[p.city,p.region,/^ph$/i.test(c)?'Philippines':c.length>2?c:''].filter(Boolean).join(', ');if(a)S.p.address=a}
  if(about&&about.description)S.summary=about.description;else if(!S.summary&&p.bio)S.summary=p.bio;
  if(has('skills')){
    const g=c=>(s.skills||[]).filter(x=>c.includes(x.category||'')).map(x=>x.name).join(', ');
    S.skills.tech=g(['Technical engineering','Design & analysis','Codes & standards','Project management','Other','']);
    S.skills.software=g(['Engineering software']);S.skills.soft=g(['Leadership']);
    const lang=g(['Languages']);if(lang)S.skills.languages=lang;
  }else if((p.expertise||[]).length&&!S.skills.tech)S.skills.tech=p.expertise.join(', ');
  if(has('licenses')){
    const isLic=x=>/prc|professional regulation|licen[cs]e|registered|board/i.test((x.name||'')+' '+(x.issuer||''));
    const L=by('licenses','issued','expires');
    const lic=L.filter(isLic).map(x=>({name:x.name+(x.issuer?' — '+x.issuer:''),number:x.number||'',validity:ml(x.expires)}));
    S.lic=lic.length?lic:[LISTS.lic.blank()];
    S.certs=L.filter(x=>!isLic(x)).map(x=>[x.name,x.issuer,yr(x.issued)].filter(Boolean).join(' — ')).join('\n');
  }
  if(has('experience'))S.exp=by('experience','start','end').map(x=>({title:x.title||'',company:x.company||'',location:x.location||'',start:ml(x.start),end:x.end?ml(x.end):(x.start?'Present':''),projects:'',bullets:x.description||''}));
  if(has('projects')&&S.exp.length&&S.exp[0].title){
    // Projects go under the job at the same company, or the most recent job.
    for(const pr of s.projects){const job=S.exp.find(e=>pr.company&&e.company&&e.company.toLowerCase()===pr.company.toLowerCase())||S.exp[0];job.projects=[job.projects,pr.title].filter(Boolean).join('; ')}
  }
  if(has('education'))S.edu=by('education','start','end').map(x=>({degree:[x.degree,x.field&&!(x.degree||'').toLowerCase().includes(x.field.toLowerCase())?'in '+x.field:''].filter(Boolean).join(' '),school:x.school||'',location:x.location||'',year:yr(x.end),honors:x.honors||''}));
  if(has('training'))S.trainings=by('training','start','end').map(x=>[x.title,x.provider,[ml(x.end||x.start),x.hours?x.hours+' hours':''].filter(Boolean).join(', ')].filter(Boolean).join(' — ')).join('\n');
  if(has('organizations'))S.affiliations=by('organizations','start','end').map(x=>[x.name,x.role].filter(Boolean).join(' — ')).join('\n');
  fillForm();update();toast('Filled from your InhinyeroPH profile. Review it, then download your CV.');
}
try{const t=Number(localStorage.getItem('iph_cv_fill')||0);if(t){localStorage.removeItem('iph_cv_fill');if(Date.now()-t<120000)setTimeout(()=>iphCvFromProfile(true),300)}}catch(_){}
"""
PAGE_PATCHES += [
    ("pages/cv-builder.html", '<button type="button" data-act="sample">Load sample (Electrical Engineer)</button>',
     '<button type="button" data-act="iphprofile">Fill from my InhinyeroPH profile</button>\n        <button type="button" data-act="sample">Load sample (Electrical Engineer)</button>'),
    ("pages/cv-builder.html", "  else if (a === 'sample'){", "  else if (a === 'iphprofile'){ iphCvFromProfile(false); }\n  else if (a === 'sample'){"),
    # Inside the builder's own (function(){...})() so it can use S, fillForm, update and toast.
    ("pages/cv-builder.html", "function hasData(){ return !!(S.p.name || S.summary || S.exp.some(e => e.title)); }",
     "function hasData(){ return !!(S.p.name || S.summary || S.exp.some(e => e.title)); }" + _CV_FROM_PROFILE),
]


# ---------------- Admin and moderation inside the site: /moderation is a page frame under the site header, like
# Members and Forum. The frame shows /admin (build/static/admin.html), which goes to /moderation when opened alone.
PATCHES += [
    ("31", "'#forums':['forums'],'#members':['members'],", "'#forums':['forums'],'#members':['members'],'#moderation':['moderation'],"),
    ("31", "name==='forums'?'InhinyeroPH Engineering Forums':", "name==='forums'?'InhinyeroPH Engineering Forums':name==='moderation'?'Admin and moderation':"),
    ("31", "window.IPH_BUNDLE.fill(frame,'pages/'+name+'.html',start);",
     "if(name==='moderation')frame.src='/admin';else window.IPH_BUNDLE.fill(frame,'pages/'+name+'.html',start);"),
]

# ---------------- Member profile: the profile's own cards line up with the page edges like every other page, without
# the extra white card, the "Member profile" heading and the "Community · Profile" label around them.
PAGE_PATCHES += [
    ("pages/members.html", "</body>", std_style(
        "#sec-member-views:has(.iph-pp)>.member-section-head{display:none!important}"
        "#memberViewBody:has(.iph-pp){padding:0!important;background:none!important;border:0!important;box-shadow:none!important;border-radius:0!important}"
        ".iph-editpage:has(.iph-pp)>.iph-editpage-eyebrow{display:none!important}"
        ".iph-editpage:has(.iph-pp)>.iph-pp-back{margin:0 0 12px!important;padding:0!important}", 'iph-profile-align') + "</body>"),
]

# Forum list: trending discussions first. The server sends buzz (replies and Helpful votes from others in the
# last 48 hours, worker forumPayload). With the default "Latest activity" order and no search, up to 3 threads
# with buzz >= 5 move to the top, marked Trending, like the feed's "For you".
PATCHES += [
    ('32', "hot:(a,b)=>hot(b)-hot(a)}[sort]);\n  return l}",
     "hot:(a,b)=>hot(b)-hot(a)}[sort]);\n"
     "  l.forEach(t=>t.trending=false);"
     "if(sort==='activity'&&!q){const tr=l.filter(t=>(t.buzz||0)>=5).sort((a,b)=>b.buzz-a.buzz||b.last-a.last).slice(0,3);"
     "if(tr.length){tr.forEach(t=>t.trending=true);return [...tr,...l.filter(t=>!t.trending)]}}\n  return l}"),
    ('32', 'stBadge(t.status)}${esc(t.title)}${t.sample',
     'stBadge(t.status)}${t.trending?\'<span class="iph-trending">Trending</span>\':\'\'}${esc(t.title)}${t.sample'),
]
PAGE_PATCHES += [
    ("pages/forums.html", "</head>",
     "<style id=\"iph-forum-trending\">.iph-trending{display:inline-flex;align-items:center;gap:3px;margin-right:6px;padding:0 7px;border-radius:99px;"
     "background:#fff1e6;color:#b4500a;font-size:10.5px;font-weight:650;line-height:17px;vertical-align:2px}"
     ".iph-trending::before{content:\"\";width:6px;height:6px;border-radius:50%;background:#f07b16}</style></head>"),
]

# ---------------- After sign-up: the new profile page, not the old "Edit your profile" form.
# A new account (email registration, or Google in this page or on /google) opens the member's own profile
# (#members-profile); the "Build your professional profile" offer follows once it is on screen.
PATCHES += [
    ('33', "function iphGoHome(){",
     "function iphGoProfile(){try{sessionStorage.setItem('iph_offer_sections','1')}catch(_){}"
     "try{parent.location.hash='#members-profile'}catch(_){location.hash='#members-profile'}}\nfunction iphGoHome(){"),
    ('33', "if(!edit||window.__iphGNew){window.__iphGNew=0;iphGoHome();setTimeout(iphOfferSections,700)}",
     "if(!edit||window.__iphGNew){window.__iphGNew=0;iphGoProfile()}"),
    ('33', "if(r.created){window.__iphGNew=1;openRegister(true);toast('Signed in with Google. Complete your profile to appear in the directory.')}",
     "if(r.created){toast('Welcome to InhinyeroPH! This is your profile.');iphGoProfile()}"),
    ('33', "window.IPH_SECTIONS&&IPH_SECTIONS.mount(window.__iphPsArgs)}catch(_){}",
     "window.IPH_SECTIONS&&IPH_SECTIONS.mount(window.__iphPsArgs)}catch(_){}"
     "if(own){let f=0;try{f=sessionStorage.getItem('iph_offer_sections');sessionStorage.removeItem('iph_offer_sections')}catch(_){}if(f)setTimeout(iphOfferSections,900)}"),
]

# ---------------- Privacy Policy and Terms of Use inside the site: /privacy-policy and /terms-of-use are page frames
# under the site header, like Members. The frames show /privacy and /terms (build/static), which move to these pages
# when a signed-in member opens them alone; signed out they stay stand-alone pages with their own small header.
PATCHES += [
    ("31", "'#moderation':['moderation'],", "'#moderation':['moderation'],'#privacy-policy':['privacy-policy'],'#terms-of-use':['terms-of-use'],"),
    ("31", "name==='moderation'?'Admin and moderation':", "name==='moderation'?'Admin and moderation':name==='privacy-policy'?'Privacy Policy':name==='terms-of-use'?'Terms of Use':"),
    ("31", "if(name==='moderation')frame.src='/admin';else ",
     "if(name==='moderation')frame.src='/admin';else if(name==='privacy-policy')frame.src='/privacy'+(start?'#'+start:'');else if(name==='terms-of-use')frame.src='/terms'+(start?'#'+start:'');else "),
]

# ---------------- Email notifications inside the site: /email-notifications is a page frame under the site header, like
# the Privacy Policy. The frame shows /email-settings (src/worker.js emailSettingsPage), which moves there when a
# signed-in member opens it alone; from an email link (u, t) it stays a stand-alone page.
PATCHES += [
    ("31", "'#terms-of-use':['terms-of-use'],", "'#terms-of-use':['terms-of-use'],'#email-notifications':['email-notifications'],"),
    ("31", "name==='terms-of-use'?'Terms of Use':", "name==='terms-of-use'?'Terms of Use':name==='email-notifications'?'Email notifications':"),
    ("31", "else if(name==='terms-of-use')frame.src='/terms'+(start?'#'+start:'');",
     "else if(name==='terms-of-use')frame.src='/terms'+(start?'#'+start:'');else if(name==='email-notifications')frame.src='/email-settings';"),
]

# ---------------- Formatted editor for Forum topics and replies (static/editor.js): what you see is what is posted, an
# icon toolbar, Write / Markdown tabs, shortcuts, @mentions, emoji and drafts. It writes the same Markdown into the
# text box, so posting is unchanged. The editor brings its own emoji and @mention pickers (and attaches the usual ones
# to the text box in the Markdown tab), so the page no longer attaches them to these boxes itself.
PAGE_PATCHES += [
    ("pages/forums.html", "<script>window.IPH_EMOJI&&IPH_EMOJI.watch('#aBody, #replyText')</script>", ""),
    ("pages/forums.html", "<script>window.IPH_MENTION&&IPH_MENTION.watch('#aBody, #replyText')</script>", ""),
    ("pages/forums.html", "</body>",
     f'<script src="/editor.js?v={_feed_version("editor.js")}"></script>'
     # The forum page runs in a frame without an address of its own: a reply's draft is kept per discussion (openId).
     "<script>window.IPH_EDITOR&&IPH_EDITOR.watch('#aBody, #replyText',{hide:['#replyPreviewBtn','#replyPreview'],"
     "draftKey:ta=>'iph_draft:forum:'+(ta.id==='replyText'?'reply:'+(typeof openId!=='undefined'&&openId||''):'new-topic')})</script></body>"),
]

# ---------------------------------------------------------------- Members page in pages (worker membersPage / membersSummary)
# Inserted just before refreshAll, after the page's own directory functions, so its declarations replace them.
import os as _os
with open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'members_paging.js'), encoding='utf-8') as _f:
    _MEMBERS_PAGING = _f.read()
PATCHES += [
    ('33', "function refreshAll(){renderAuth();", _MEMBERS_PAGING + "\nfunction refreshAll(){renderAuth();"),
]

# ---------------------------------------------------------------- Members page: community sections on pages of their own
# Arcana badges, Community at a glance, the world map and recent activity (and the "Wherever you work" banner) no longer
# sit under the directory. Each opens as its own page from the tab bar (a new "At a glance" tab joins it) and from the
# header's Arcana Badges link; Directory and Top contributors bring the directory back.
_COMMUNITY_PAGES_CSS = """
html:not(.iph-cview) .members-content>details.ref-community-extra,html:not(.iph-cview) #sec-join{display:none!important}
html.iph-cview #sec-directory,html.iph-cview #sec-leaders,html.iph-cview #sec-member-views,html.iph-cview #sec-network,html.iph-cview .site-local-toolbar{display:none!important}
html.iph-cview .members-content>details.ref-community-extra:not(.iph-cv-on){display:none!important}
html.iph-cview .members-content>details.ref-community-extra.iph-cv-on{margin:0!important}
html.iph-cview .members-content>details.iph-cv-on>summary{display:none!important}
html.iph-cview .members-content>details.iph-cv-on>section{padding:26px 28px!important}
html.iph-cview .members-content>details.iph-cv-on .sec-head h2,html.iph-cview .members-content>details.iph-cv-on .member-section-head h2{position:static!important;width:auto!important;height:auto!important;overflow:visible!important;clip:auto!important;white-space:normal!important;margin:0 0 6px!important;font-size:24px!important;font-weight:700!important;color:#2d2a3e!important}
html.iph-cview #sec-join{margin-top:22px!important}
"""
_COMMUNITY_PAGES_JS = """<script>(()=>{
const MAP={badges:'#sec-badges',glance:'.community-summary',map:'#sec-map',activity:'#sec-activity'};
const KEY={'#sec-badges':'badges','#sec-glance':'glance','#sec-map':'map','#sec-activity':'activity'};
const html=document.documentElement,tabs=document.querySelector('.iph-community-tabstrip');
if(tabs&&!tabs.querySelector('[href="#sec-glance"]')){const a=document.createElement('a');a.href='#sec-glance';a.innerHTML='<svg aria-hidden="true"><use href="#i-grid"/></svg>At a glance';const b=tabs.querySelector('[href="#sec-badges"]');if(b)b.after(a);else tabs.append(a)}
const box=k=>{const s=document.querySelector(MAP[k]);return s&&s.closest('details')};
let cur='';
function mark(k){if(tabs)tabs.querySelectorAll('a').forEach(a=>{if(KEY[a.getAttribute('href')]===k)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current')})}
function view(k){
  if(!MAP[k])return;cur=k;html.classList.add('iph-cview');
  document.querySelectorAll('details.ref-community-extra').forEach(d=>d.classList.remove('iph-cv-on'));
  const d=box(k);if(d){d.classList.add('iph-cv-on');d.open=true}
  mark(k);
  if(k==='map'){try{document.getElementById('worldMap').dataset.n='';renderMap()}catch(_){}}
  window.scrollTo({top:0,behavior:'instant'});try{parent.scrollTo({top:0,behavior:'instant'})}catch(_){}
}
function leave(){if(!cur)return;cur='';html.classList.remove('iph-cview');document.querySelectorAll('details.iph-cv-on').forEach(d=>d.classList.remove('iph-cv-on'))}
window.iphCommunityView=view;window.iphCommunityLeave=leave;
if(typeof setDirectoryVisible==='function'){const sdv=setDirectoryVisible;setDirectoryVisible=function(){leave();return sdv.apply(this,arguments)}}
if(typeof focusMemberSection==='function'){const fms=focusMemberSection;focusMemberSection=function(section){const k=KEY[section]||(section==='.community-summary'?'glance':'');if(k){view(k);return}leave();return fms.apply(this,arguments)}}
window.addEventListener('click',e=>{
  const a=e.target.closest&&e.target.closest('a[href^="#sec-"]');if(!a)return;
  const href=a.getAttribute('href'),k=KEY[href];
  if(k){e.preventDefault();e.stopImmediatePropagation();view(k);return}
  if(cur&&(href==='#sec-directory'||href==='#sec-leaders')){leave();if(tabs)tabs.querySelectorAll('a').forEach(x=>{if(x===a)x.setAttribute('aria-current','true');else x.removeAttribute('aria-current')})}
},true);
if(window.__iphCommunityStart){view(window.__iphCommunityStart);window.__iphCommunityStart=''}
})();</script>"""
PAGE_PATCHES += [
    ("pages/members.html", "</body>", std_style(_COMMUNITY_PAGES_CSS, 'iph-community-pages') + _COMMUNITY_PAGES_JS + "</body>"),
]
PATCHES += [
    ("33", "  if(start==='badges')requestAnimationFrame(()=>$('#sec-badges').scrollIntoView({block:'start'}));",
     "  if(start==='badges'){if(window.iphCommunityView)iphCommunityView('badges');else window.__iphCommunityStart='badges'}"),
]

# Forum "New Topic" (Ask a Question) asks the same as Ask on the home feed (build/static/feed.js): Categories A, B, C...,
# a Sub-Category for Student (its subforums) and Engineering Design (its forums), the question, and optional details.
# A question under any other category goes to that category's forum, subforum "Others".
_FORUM_ASK = r"""function openAsk(){
  if(!need('Log in or register to ask a question.'))return;
  openModal('Ask an engineering question','ASK AN ENGINEER',`<form class="form" id="askForm" novalidate>
   <div class="grid2"><div class="fld"><label for="aCat">Categories *</label><select id="aCat" required><option value="">Choose…</option>${CATEGORIES.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
   <div class="fld" id="aSubFld" style="display:none"><label for="aSub">Sub-Category *</label><select id="aSub"></select></div></div>
   <div class="fld"><label for="aTitle">Your question *</label><input id="aTitle" maxlength="150" placeholder="e.g. How do you size a transformer for motor loads?" required/></div>
   <div class="fld"><label for="aBody">Details <span>(optional)</span></label>${editorBar('aBody')}<textarea id="aBody" maxlength="8000" placeholder="Give the context: loads, codes, constraints, what you have tried…"></textarea></div>
   <div class="hint">Posts are public. Share your own work, check figures before you post, and don’t include confidential project details.</div>
   <p class="err" hidden id="askErr" role="alert"></p>
   <div class="form-actions"><button class="btn btn-primary" type="submit">Post</button><button class="btn btn-outline" id="askCancel" type="button">Cancel</button></div></form>`);
  const cat=()=>CATEGORIES.find(c=>c.id===$('#aCat').value);
  const subList=c=>!c?null:c.id==='design'?c.forums.map(f=>[f.id,f.name]):c.id==='student'?c.forums[0].subs.map(s=>[s,s]):null;
  $('#aCat').addEventListener('change',()=>{const l=subList(cat());$('#aSubFld').style.display=l?'':'none';$('#aSub').required=!!l;
    $('#aSub').innerHTML='<option value="">Choose…</option>'+(l||[]).map(([v,n])=>`<option value="${esc(v)}">${esc(n)}</option>`).join('')});
  $('#askCancel').addEventListener('click',closeModal);
  $('#askForm').addEventListener('submit',e=>{e.preventDefault();const f=e.target,er=$('#askErr'),c=cat(),l=subList(c),s=$('#aSub').value,title=$('#aTitle').value.trim();
    const problem=!c?'Choose a category.':l&&!s?'Choose a sub-category.':title.length<10?'Write your question in at least 10 characters.':'';
    if(problem){er.textContent=problem;er.hidden=false;return}
    const v={title,forum:c.id==='design'?s:c.forums[0].id,sub:c.id==='student'?s:'Others',body:$('#aBody').value.trim(),standard:'',tags:[],stage:'',jurisdiction:'',params:''};
    const btn=f.querySelector('[type=submit]');btn.disabled=true;er.hidden=true;forumMutate('POST','/api/forum/threads',window.IPH_MENTION?{...v,body:IPH_MENTION.encode(v.body)}:v).then(d=>{const id=d.created;S.follow[id]=true;S.draft=null;save();closeModal();renderRight();renderMap();openThread(id);toast('Question published.')}).catch(x=>{btn.disabled=false;er.textContent=x.message;er.hidden=false})});
}
"""
PATCHES += [
    ("32", ("re", r"function openAsk\(\)\{\n.*?\n\}\n"), _FORUM_ASK),
]

# Forum sidebar: Student lists its sub-categories (its subforums), the way Engineering Design lists its disciplines.
PATCHES += [
    ("32", "<div class=\"snav\">${c.forums.map(f=>`<button aria-current=\"${F.forum===f.id}\" data-forum=\"${f.id}\" type=\"button\">${esc(f.name)}<span class=\"n\">${all.filter(t=>t.forum===f.id).length}</span></button>`).join('')}</div>",
     "<div class=\"snav\">${c.id==='student'?c.forums[0].subs.map(s=>`<button aria-current=\"${F.forum==='student'&&F.sub===s}\" data-forum=\"student\" data-sub=\"${esc(s)}\" type=\"button\">${esc(s)}<span class=\"n\">${all.filter(t=>t.forum==='student'&&t.sub===s).length}</span></button>`).join('')"
     ":c.forums.map(f=>`<button aria-current=\"${F.forum===f.id}\" data-forum=\"${f.id}\" type=\"button\">${esc(f.name)}<span class=\"n\">${all.filter(t=>t.forum===f.id).length}</span></button>`).join('')}</div>"),
]


# ---------------------------------------------------------------- Community badges: 32 badges in 4 groups
# The badge sheet build/art/community-badges-32.jpg, cut by build/badges32.py into build/static/badges/<id>.png.
# The server decides who shows which badge (memberBadges in dist/src/worker.js: automatic rules from activity, plus
# admin-assigned ones) and sends the list as member.earned; the page no longer works badges out from this browser.
# The old list stays in the script under another name (unused), so the earlier patches above still apply.
_BADGES_32 = [
    # group, id, name, rule, label, kind (auto | review | reserved | fun)
    ('Foundation & Activity Milestones', 'founder', 'Founder', 'Reserved for the founder of InhinyeroPH.', 'Reserved', 'reserved'),
    ('Foundation & Activity Milestones', 'founding', 'Founding Member', 'Join during the first 100 days after the community opens (Nov 21, 2026 to Feb 28, 2027).', 'Activity milestone', 'auto'),
    ('Foundation & Activity Milestones', 'builder', 'Community Builder', 'Complete 3 moderator-confirmed community activities, such as welcoming new members, organizing an event, or leading a resource drive.', 'Moderator review', 'review'),
    ('Foundation & Activity Milestones', 'first', 'First Contribution', 'Post your first engineering question, reply, post or comment.', 'Activity milestone', 'auto'),
    ('Foundation & Activity Milestones', 'active', 'Active Contributor', 'Make at least 5 contributions (forum discussions or replies, feed posts or comments) within 90 days.', 'Activity milestone', 'auto'),
    ('Foundation & Activity Milestones', 'solution', 'Solution Contributor', 'Have 3 of your forum replies marked as the accepted answer by the person who asked.', 'Activity milestone', 'auto'),
    ('Foundation & Activity Milestones', 'solver', 'Problem Solver', 'Have 10 of your forum replies marked as the accepted answer by the person who asked.', 'Activity milestone', 'auto'),
    ('Foundation & Activity Milestones', 'resource', 'Resource Contributor', 'Submit 3 original engineering resources that pass moderator review.', 'Moderator review', 'review'),
    ('Expertise & Professional Standards', 'field', 'Field Experience Contributor', 'Share 2 approved field notes with the context, the action taken, and the lesson learned. Remove identifying details.', 'Moderator review', 'review'),
    ('Expertise & Professional Standards', 'mentor', 'Technical Mentor', 'Write at least 10 forum replies and receive 5 Helpful votes on them from other members.', 'Activity milestone', 'auto'),
    ('Expertise & Professional Standards', 'champion', 'Knowledge Sharing Champion', 'Share 5 approved engineering resources and provide 5 accepted solutions.', 'Moderator review', 'review'),
    ('Expertise & Professional Standards', 'expert', 'Community Expert', 'Earn 200 contribution points and provide 10 accepted solutions. Points: discussion 2, reply 3, accepted answer 10, each Helpful vote 1.', 'Activity milestone', 'auto'),
    ('Expertise & Professional Standards', 'verified', 'Verified Engineer', 'Have a moderator verify your current engineering registration or equivalent credential with the issuing body.', 'Moderator review', 'review'),
    ('Expertise & Professional Standards', 'moderator', 'Community Moderator', 'Reserved for appointed moderators who maintain the community guidelines.', 'Reserved', 'reserved'),
    ('Expertise & Professional Standards', 'licensed', 'Newly Licensed', 'Have a moderator verify an engineering license you earned within the last 12 months.', 'Moderator review', 'review'),
    ('Expertise & Professional Standards', 'safety', 'Safety Champion', 'Share 3 approved safety alerts or hazard analyses.', 'Moderator review', 'review'),
    ('Community Culture, Tools & Education', 'questioner', 'Great Questioner', 'Ask 5 well-documented questions (feed questions or forum discussions) that each get 3 or more reactions from other members.', 'Activity milestone', 'auto'),
    ('Community Culture, Tools & Education', 'consistent', 'Consistent Contributor', 'Make at least 1 contribution every month for 6 months in a row.', 'Activity milestone', 'auto'),
    ('Community Culture, Tools & Education', 'veteran', 'First-Year Veteran', 'Keep an active account for 1 full year and make at least 10 contributions.', 'Activity milestone', 'auto'),
    ('Community Culture, Tools & Education', 'campus', 'Campus Ambassador', 'Represent a university chapter and invite 5 student members.', 'Moderator review', 'review'),
    ('Community Culture, Tools & Education', 'boardmentor', 'Board Exam Mentor', 'Have 5 of your replies accepted in the Student or Careers & Licensure forums.', 'Activity milestone', 'auto'),
    ('Community Culture, Tools & Education', 'betatester', 'Toolbox Beta Tester', 'Report 3 verified bugs or suggest 3 improvements to the engineering tools.', 'Moderator review', 'review'),
    ('Community Culture, Tools & Education', 'templates', 'Template Architect', 'Share 2 approved spreadsheet or CAD templates.', 'Moderator review', 'review'),
    ('Community Culture, Tools & Education', 'sleuth', 'Formula Sleuth', 'Catch and document a technical or mathematical error in a post, resource or tool.', 'Moderator review', 'review'),
    ('Humorous & Lighthearted Milestones', 'rubberduck', 'Rubber Duck Consultant', 'Explain a complex engineering problem to an inanimate object.', 'Unofficial milestone', 'fun'),
    ('Humorous & Lighthearted Milestones', 'ducttape', 'Duct Tape Specialist', 'Apply a temporary quick-fix that outlasts the permanent design.', 'Field milestone', 'fun'),
    ('Humorous & Lighthearted Milestones', 'overengineer', 'Over-Engineer Extraordinaire', 'Design an intricate system for a problem requiring a simple bracket.', 'Design milestone', 'fun'),
    ('Humorous & Lighthearted Milestones', 'offon', 'Off and On Again Expert', 'Revive complex machinery via power cycling.', 'Diagnostic milestone', 'fun'),
    ('Humorous & Lighthearted Milestones', 'caffeine', 'Caffeine-Driven Engine', 'Convert excessive volumes of coffee into calculations and replies.', 'Endurance milestone', 'fun'),
    ('Humorous & Lighthearted Milestones', 'worksonmine', 'Works On My Machine', 'Confidently declare function on a single workstation.', 'Local achievement', 'fun'),
    ('Humorous & Lighthearted Milestones', 'bugfeature', 'Bug to Feature Alchemist', 'Document an unexpected anomaly as an intended feature.', 'Creative milestone', 'fun'),
    ('Humorous & Lighthearted Milestones', 'meeting', 'Meeting Survivor', 'Survive 10 meetings that could have been an email.', 'Endurance milestone', 'fun'),
]
import json as _json32
_BADGES_32_JS = 'const BADGES=' + _json32.dumps([
    {'id': i, 'name': n, 'group': g, 'rule': r, 'label': l, 'kind': k, **({'test': 1} if k == 'auto' else {}), **({'reserved': True} if k == 'reserved' else {})}
    for g, i, n, r, l, k in _BADGES_32], ensure_ascii=False) + ';\nconst OLD_BADGES=['
PATCHES += [
    ("33", "const BADGES=[\n  {id:'founder',name:'Founder',rule:'Reserved for the founder of InhinyeroPH.',reserved:true},",
     _BADGES_32_JS + "\n  {id:'founder',name:'Founder',rule:'Reserved for the founder of InhinyeroPH.',reserved:true},"),
    # Who shows which badge comes from the server (member.earned); admin-assigned ones are already in that list.
    ("33", "const badgesOf=(member,stats=statsFor(member.username))=>{const d=member.you?directoryMembers.find(x=>x.username===member.username)||member:member;return BADGES.filter(b=>(d.badgesAdd||[]).includes(b.id)||(!(d.badgesRemove||[]).includes(b.id)&&b.test?.(member,stats)))};",
     "const badgesOf=(member)=>{const d=member.you?directoryMembers.find(x=>x.username===member.username)||member:member;const e=Array.isArray(d.earned)?d.earned:(d.badgesAdd||[]);return BADGES.filter(b=>e.includes(b.id))};"),
    # The badge guide: a heading for each group, and each badge's own label (Activity milestone, Moderator review, ...).
    ("33", "$('#badges').innerHTML=BADGES.map(badge=>`<article class=\"badge\">",
     "$('#badges').innerHTML=BADGES.map((badge,i)=>(i&&BADGES[i-1].group===badge.group?'':`<h3 class=\"iph-badge-group\">${safe(badge.group)}</h3>`)+`<article class=\"badge\">"),
    ("33", "${badge.reserved?'Reserved':badge.test?'Activity milestone':'Moderator review'}", "${safe(badge.label)}"),
    ("33", "const note=badge.test?'The file can display this milestone using the profile and activity saved in this browser. Official awards need a connected site.':'A connected site with moderator review is required. Saved drafts and self-reported credentials do not award this badge.';",
     "const note=badge.kind==='auto'?'Earned automatically: the site checks your forum and feed activity, and the badge appears on your profile once you meet the rule.':badge.kind==='reserved'?'Reserved: given by appointment, not on request.':badge.kind==='fun'?'Just for fun: a moderator awards it when a member\\'s story in the community earns it.':'Awarded by a moderator after review. Share your work in the community and ask a moderator to review it; self-reported credentials alone do not award this badge.';"),
    # Your own profile can open before your directory entry (with its earned badges) has loaded: fetch it, then draw once more.
    ("33", "function openProfile(username,tab='Overview'){\n  const member=byUser(username);\n  if(!member)return;",
     "function openProfile(username,tab='Overview'){\n  const member=byUser(username);\n  if(!member)return;\n  if(member.you&&!openProfile.wait&&!Array.isArray((directoryMembers.find(x=>x.username===member.username)||{}).earned)){openProfile.wait=1;iphEnsureMember(member.username,true).then(m=>{openProfile.wait=0;if(m&&Array.isArray(m.earned))openProfile(username,tab)})}"),
    ("33", "status=matched?'LOCAL MILESTONE':b.test?'NOT YET':'REVIEW REQUIRED';",
     "status=matched?'EARNED':b.reserved?'RESERVED':b.test?'NOT YET':b.kind==='fun'?'JUST FOR FUN':'REVIEW REQUIRED';"),
]
PAGE_PATCHES += [
    ("pages/members.html", "<p>13 badges for skills, service, and contributions.</p>", "<p>32 badges for skills, service, contributions, and a few laughs.</p>"),
    ("pages/members.html", "</body>", "<style id=\"iph-badge-groups\">.members-content .arcana-guide .badges>.iph-badge-group{grid-column:1/-1;margin:12px 0 0;font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#5d6bc9}.members-content .arcana-guide .badges>.iph-badge-group:first-child{margin-top:0}</style></body>"),
]

# ---------------------------------------------------------------- Forum categories (build/forum_categories.js)
# Every discussion sits in a category (forum) and a sub-category (sub); the list is FORUM_TREE in src/worker.js, which
# /api/forum sends and the page uses in place of its built-in copy. The board index (/forums, the Forum's front page)
# lists every category with topic and post counts and the last post; all discussions are at /forums-all;
# a category page has a sub-category bar, the side menu shows counts at every level, asking picks a category and a
# sub-category, and moderators can move a discussion. Category pages have addresses: /forums-all,
# /forums-electrical, /forums-electrical-cable-and-cable-tray-sizing (the site's page map, asset 31, below).
with open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'forum_categories.js'), encoding='utf-8') as _f:
    _FORUM_CATS_JS = _f.read()
PATCHES += [
    ('32', "const forumOf=id=>FORUMS.find(f=>f.id===id);", "const forumOf=id=>FORUMS.find(f=>f.id===id);\n" + _FORUM_CATS_JS),
    ('32', "function applyForum(d){", "function applyForum(d){\n  iphSyncCategories(d.categories);"),
    ('32', ("re", r"\$\('#catNav'\)\.innerHTML=CATEGORIES\.map\(.*?\.join\(''\);\n\}"), "$('#catNav').innerHTML=iphCatNav(all);\n}"),
    ('32', "function renderCenter(){openId?renderThread():renderList();renderLeft()}",
     "function renderCenter(){openId?renderThread():F.cats?iphRenderIndex():renderList();renderLeft();iphSyncAddress()}"),
    ('32', "function go(view){openId=null;if(view)F.view=view;", "function go(view){openId=null;F.cats=false;if(view)F.view=view;"),
    ('32', '<h2 style="font-size:19px;margin:0">${esc(viewName)}</h2></div>',
     '<h2 style="font-size:19px;margin:0">${iphListTitle(viewName)}</h2></div>'),
    ('32', ("re", r"\$\{F\.cats\?`<div class=\"catgrid\">.*?</div>`:''\}"), "${iphSubBar()}"),
    ('32', 'aria-label="Filter by engineering discipline" class="sel" id="fForum"><option value="">All disciplines</option>'
           "${FORUMS.map(x=>`<option value=\"${x.id}\" ${x.id===F.forum?'selected':''}>${esc(x.name)}</option>`).join('')}</select>",
     'aria-label="Filter by category" class="sel" id="fForum"><option value="">All categories</option>'
     "${CATEGORIES.map(c=>c.forums.length===1?`<option value=\"${c.forums[0].id}\" ${c.forums[0].id===F.forum?'selected':''}>${esc(c.name)}</option>`"
     ":`<optgroup label=\"${esc(c.name)}\">${c.forums.map(x=>`<option value=\"${x.id}\" ${x.id===F.forum?'selected':''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select>"),
    ('32', 'aria-label="Filter by subforum" class="sel" id="fSub"><option value="">All subforums</option>',
     'aria-label="Filter by sub-category" class="sel" id="fSub"><option value="">All sub-categories</option>'),
    ('32', "if($('#fSub'))$('#fSub').addEventListener('change',e=>{F.sub=e.target.value;F.shown=PAGE;renderList()});",
     "if($('#fSub'))$('#fSub').addEventListener('change',e=>{F.sub=e.target.value;F.shown=PAGE;renderCenter()});"),
    # Asking: a category and one of its sub-categories (the page's category is chosen already).
    ('32', ("re", r'<div class="grid2"><div class="fld"><label for="aCat">Categories \*</label>.*?<select id="aSub"></select></div></div>'), "${iphPlaceFields(F.forum,F.sub)}"),
    ('32', ("re", r"  const cat=\(\)=>CATEGORIES\.find\(.*?\$\('#aSub'\)\.innerHTML=[^\n]*\n"), "  iphPlaceWire(F.sub);\n"),
    ('32', "const f=e.target,er=$('#askErr'),c=cat(),l=subList(c),s=$('#aSub').value,title=$('#aTitle').value.trim();",
     "const f=e.target,er=$('#askErr'),title=$('#aTitle').value.trim();"),
    ('32', "const problem=!c?'Choose a category.':l&&!s?'Choose a sub-category.':title.length<10?'Write your question in at least 10 characters.':'';",
     "const problem=iphPlaceProblem()||(title.length<10?'Write your question in at least 10 characters.':'');"),
    ('32', "forum:c.id==='design'?s:c.forums[0].id,sub:c.id==='student'?s:'Others',", "forum:$('#aCat').value,sub:$('#aSub').value,"),
    # A discussion: where it sits, each part a link; moderators can move it.
    ('32', '<div class="crumbs" style="padding:12px 0 0"><button class="link" data-forum="${fo.id}" type="button">${esc(fo.name)}</button> › ${esc(t.sub)}</div>',
     '<div class="crumbs" style="padding:12px 0 0">${esc(fo.cat.name)} › <button class="link" data-forum="${fo.id}" data-sub="" type="button">${esc(fo.name)}</button>'
     ' › <button class="link" data-forum="${fo.id}" data-sub="${esc(t.sub)}" type="button">${esc(t.sub)}</button></div>'),
    ('32', '${canModerate()?`<button class="btn btn-outline btn-sm" data-closet="${t.id}" type="button">',
     '${canModerate()&&forumLive?`<button class="btn btn-outline btn-sm" data-act="move" type="button">Move</button>`:\'\'}'
     '${canModerate()?`<button class="btn btn-outline btn-sm" data-closet="${t.id}" type="button">'),
    ('32', "browse:()=>{openId=null;F.cats=!F.cats;renderCenter();window.scrollTo({top:0})},",
     "browse:()=>{openId=null;F.cats=!F.cats;F.forum='';F.sub='';F.group='';F.shown=PAGE;renderCenter();window.scrollTo({top:0})},"
     "cats:()=>{openId=null;F.cats=true;F.forum='';F.sub='';F.group='';renderCenter();closeLeftMobile();window.scrollTo({top:0})},move:()=>iphOpenMove(openId),"),
    # The list's "Browse Categories" button leads back to the board index, the Forum's front page.
    ('32', '<button aria-pressed="${F.cats}" class="btn btn-outline" data-act="browse" type="button">Browse Categories</button>',
     '<button class="btn btn-outline" data-act="cats" type="button">${icon(\'grid\')}Board index</button>'),
    ('32', "if(d.forum!==undefined&&!d.act){F.forum=d.forum;F.sub=d.sub||'';F.cats=false;go();",
     "if(d.forum!==undefined&&!d.act){F.forum=d.forum;F.sub=d.sub||'';F.cats=false;F.group='';go();"),
    # Opened at /forums-<category>: the site passes the rest of the address as IPH_START.
    ('32', "const h=location.hash.match(/^#t=(.+)$/);if(h&&allThreads()",
     "iphApplyStart(window.IPH_START||'');\nconst h=location.hash.match(/^#t=(.+)$/);if(h&&allThreads()"),
    # The site's page map: #forums-<anything> opens the Forum page with that start; the menu marks Forum.
    ('31', "const pageMap={", "const pageMap=new Proxy({"),
    ('31', "]))\n    };\n    const pageFrames={};",
     "]))\n    },{get:(o,k)=>o[k]||(typeof k==='string'&&/^#forums-[a-z]+(?:-[a-z0-9-]+)?$/.test(k)?['forums',k.slice(8)]:undefined)});\n    const pageFrames={};"),
    ('31', "const hash='#'+name+(start?'-'+start:'');\n      window.setSiteNavigationActive(hash);",
     "const hash='#'+name+(start?'-'+start:'');\n      window.setSiteNavigationActive(name==='forums'?'#forums':hash);"),
]
PAGE_PATCHES += [
    ("pages/forums.html", "</head>", "<style id=\"iph-forum-cats\">"
     ".cat>summary .iph-cn{margin-left:auto;font-size:10.5px;color:var(--muted);font-weight:700}"
     "#catNav .snav button.iph-sub::before{content:\"\";flex:none;width:2px;height:16px;margin-left:8px;border-radius:2px;background:var(--muted);opacity:.35}"
     "#catNav .snav button.iph-sub[aria-current=\"true\"]::before{background:var(--blue);opacity:1}"
     ".snav .iph-subnav{margin:0 0 4px}"
     ".iph-catidx{display:flex;align-items:center;gap:8px;width:100%;border:0;background:transparent;border-radius:9px;padding:8px 9px;margin:0 0 4px;font-size:12.5px;font-weight:650;color:var(--ink);text-align:left;cursor:pointer}"
     ".iph-catidx svg{width:15px;height:15px;color:var(--muted)}.iph-catidx:hover{background:var(--soft)}.iph-catidx[aria-current=\"true\"]{background:var(--blue-p);color:var(--blue)}"
     ".iph-cathead{padding:2px 22px 10px}.iph-cathead h2{font-size:19px;margin:0}"
     ".iph-cathint{margin:4px 0 0;font-size:12.5px;color:var(--muted)}"
     ".iph-catpath{margin-top:4px;font-size:12px;color:var(--muted)}.iph-catpath .link{font-size:12px}"
     ".iph-subbar{display:flex;flex-wrap:wrap;gap:6px;padding:4px 22px 12px}"
     ".iph-subbar button,.iph-catsubs button{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--border);background:var(--card);color:var(--ink);border-radius:99px;padding:4px 10px;font-size:11.5px;font-weight:560;cursor:pointer}"
     ".iph-subbar button span,.iph-catsubs button span{font-size:10.5px;font-weight:700;color:var(--muted)}"
     ".iph-subbar button:hover,.iph-catsubs button:hover{border-color:var(--blue);color:var(--blue)}"
     ".iph-subbar button[aria-pressed=\"true\"]{background:var(--blue-p);border-color:var(--blue);color:var(--blue)}"
     ".iph-catsubs button.zero{opacity:.72}"
     ".iph-catindex{padding:0 22px 22px}"
     ".iph-catsec{margin:0 0 20px}.iph-catsec h3{display:flex;align-items:baseline;gap:10px;font-size:14px;margin:0 0 10px}"
     ".iph-catsec h3 span{font-size:11.5px;font-weight:600;color:var(--muted)}"
     # The board index: a bar per group with Topics, Posts and Last post columns, and a row per category.
     ".iph-board{border:1px solid var(--line);border-radius:12px;overflow:hidden;margin:0 0 16px;background:var(--card)}"
     ".iph-catindex{container-type:inline-size}"
     ".iph-bhead,.iph-brow{display:grid;grid-template-columns:minmax(0,1fr) 50px 50px minmax(0,170px) 24px;align-items:center;gap:0 8px}"
     ".iph-bhead{background:linear-gradient(#5c6773,#444e59);color:#fff;padding:8px 8px 8px 14px;font-size:11px;font-weight:800;letter-spacing:.05em;text-transform:uppercase}"
     ".iph-bhead>div:nth-child(2),.iph-bhead>div:nth-child(3){text-align:center}"
     ".iph-bhead-t{border:0;background:none;padding:0;color:inherit;font:inherit;letter-spacing:inherit;text-transform:inherit;cursor:pointer;text-align:left}.iph-bhead-t:hover{text-decoration:underline}"
     ".iph-bfold{width:24px;height:22px;border:0;border-radius:5px;background:rgba(255,255,255,.88);color:#3a434d;font-size:16px;font-weight:800;line-height:1;cursor:pointer;padding:0}"
     ".iph-bfold:hover{background:#fff}"
     ".iph-board.folded .iph-brows,.iph-board.folded .iph-bnotice{display:none}"
     ".iph-bnotice{margin:0;padding:8px 14px;font-size:12px;background:var(--amber-p,#fff6e0);color:var(--ink);border-bottom:1px solid var(--line)}"
     ".iph-brow{padding:10px 8px 10px 14px;border-top:1px solid var(--line);font-size:12.5px}"
     ".iph-brows .iph-brow:first-child{border-top:0}.iph-brow:nth-child(even){background:var(--soft)}"
     ".iph-brow>.iph-blast{grid-column:4/6}"
     ".iph-bmain{display:flex;gap:11px;align-items:flex-start;min-width:0}"
     ".iph-bico{flex:none;margin-top:1px;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:var(--blue-p);color:var(--blue)}"
     ".iph-bico svg{display:block;width:19px;height:19px;margin:0}.iph-bico.iph-bzero{background:var(--soft);color:var(--muted)}"
     ".iph-btext{min-width:0}"
     ".iph-btitle{border:0;background:none;padding:0;font-size:14px;font-weight:700;color:var(--blue);text-align:left;cursor:pointer}.iph-btitle:hover{text-decoration:underline}"
     ".iph-bdesc{margin:2px 0 0;color:var(--ink);font-size:12.5px;line-height:1.4}"
     ".iph-bsubs{margin-top:3px;font-size:12px;color:var(--muted);line-height:1.5}.iph-bsubs b{color:var(--ink);font-weight:650}"
     ".iph-bsubs button{display:inline;width:auto;min-height:0;border:0;background:none;padding:0;margin:0;font:inherit;font-size:12px;color:var(--blue);text-align:left;white-space:normal;cursor:pointer}.iph-bsubs button:hover{text-decoration:underline}"
     ".iph-bsmall{display:none;margin-top:3px;font-size:11.5px;color:var(--muted)}"
     ".iph-bnum{text-align:center;font-size:14px;color:var(--ink)}"
     ".iph-blast{display:flex;flex-direction:column;min-width:0;font-size:12px;color:var(--muted);line-height:1.45}"
     ".iph-blast b{color:var(--ink);font-weight:650}"
     ".iph-blast-t{border:0;background:none;padding:0;font-size:12.5px;font-weight:700;color:var(--blue);text-align:left;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}.iph-blast-t:hover{text-decoration:underline}"
     ".iph-bnone{font-style:italic}"
     ".iph-bstats{margin:4px 2px 0;font-size:12px;color:var(--muted)}.iph-bstats b{color:var(--ink)}"
     # A category page: its sub-category index above the discussions.
     ".iph-subindex{padding-bottom:6px}.iph-subindex .iph-board{margin-bottom:10px}.iph-subindex-h{font-size:14px;margin:6px 0 0}"
     "@container (max-width:540px){.iph-bhead,.iph-brow{grid-template-columns:minmax(0,1fr) 24px}"
     ".iph-bhead>div:nth-child(n+2),.iph-bnum,.iph-blast{display:none}.iph-bsmall{display:block}}"
     "@media(max-width:820px){.iph-catindex,.iph-subbar,.iph-cathead{padding-left:16px;padding-right:16px}}"
     "</style></head>"),
]

# ---------------------------------------------------------------- Forum moderation (build/forum_moderation.js)
# Admins and moderators maintain the whole board: Moderation (Board: groups, categories and sub-categories; Flagged
# content; Log), Pin and Rename on a discussion, Select on a list for bulk pin, close, move and delete, pinned
# discussions first, and locked categories. The server side is boardOp, bulkThreads, pinThread and retitleThread in
# src/worker.js (migration 0034).
with open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'forum_moderation.js'), encoding='utf-8') as _f:
    _FORUM_MOD_JS = _f.read()
PATCHES += [
    ('32', "/* ---------- FORUM CATEGORIES (build/forum_categories.js", _FORUM_MOD_JS + "\n/* ---------- FORUM CATEGORIES (build/forum_categories.js"),
    ('32', "const list=filtered(),shown", "const list=iphPinnedFirst(filtered()),shown"),
    ('32', '<span class="dtitle">${stBadge(t.status)}', '<span class="dtitle">${iphPinTag(t)}${stBadge(t.status)}'),
    ('32', '<button class="drow" data-open="${t.id}" type="button">', '<button class="drow${iphRowClass(t)}" data-open="${t.id}" type="button"${iphRowAttrs(t)}>'),
    ('32', '  <div class="dlist">', '  ${iphBulkBar()}<div class="dlist">'),
    ('32', "  if(d.open){",
     "  if(d.bulk){iphBulk(d.bulk);return}\n"
     "  if(d.open&&iphSel.on&&b.classList.contains('drow')){if(!allThreads().find(t=>t.id===d.open)?.sample)iphSel.has(d.open)?iphSel.delete(d.open):iphSel.add(d.open);renderList();return}\n"
     "  if(d.open){"),
    ('32', 'data-act="move" type="button">Move</button>',
     'data-act="move" type="button">Move</button><button class="btn btn-outline btn-sm" data-act="pin" type="button">${t.pinned?\'Unpin\':\'Pin\'}</button>'
     '<button class="btn btn-outline btn-sm" data-act="retitle" type="button">Rename</button>'),
    ('32', "move:()=>iphOpenMove(openId),", "move:()=>iphOpenMove(openId),modhub:()=>iphModHub(),pin:()=>iphPinOpen(),retitle:()=>iphRetitle(openId),"),
    ('32', '<button data-act="reports" type="button">${canModerate()?\'Review flagged content\':\'My reports\'}</button>',
     '${canModerate()&&forumLive?\'<button data-act="modhub" type="button">Moderation</button>\':\'\'}<button data-act="reports" type="button">${canModerate()?\'Review flagged content\':\'My reports\'}</button>'),
]
PAGE_PATCHES += [
    ("pages/forums.html", "</head>", "<style id=\"iph-forum-mod\">"
     ".iph-pin{display:inline-block;margin-right:6px;padding:1px 7px;border-radius:99px;background:#fff1d6;color:#8a5a00;font-size:10.5px;font-weight:800;vertical-align:1px}"
     ".iph-locked{display:inline-block;margin-left:7px;padding:1px 7px;border-radius:99px;background:var(--soft);border:1px solid var(--line);color:var(--muted);font-size:10.5px;font-weight:700;vertical-align:1px}"
     ".iph-bulk{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:0 22px 10px}"
     ".iph-bulk.on{position:sticky;top:0;z-index:5;margin:0 12px 10px;padding:8px 10px;border:1px solid var(--blue);border-radius:12px;background:var(--blue-p)}"
     ".iph-bulk strong{font-size:12.5px;margin-right:4px}.iph-bulk-sep{flex:1}"
     ".iph-danger{color:#b42318!important;border-color:#f1b5ae!important}.iph-danger:hover{background:#fdecea!important}"
     ".drow.iph-selecting{box-shadow:inset 4px 0 0 var(--line)}.drow.iph-selected{background:var(--blue-p)!important;box-shadow:inset 4px 0 0 var(--blue)}"
     ".iph-mtabs{display:flex;gap:4px;margin:0 0 12px;border-bottom:1px solid var(--line)}"
     ".iph-mtabs button{border:0;background:none;padding:8px 12px;font-size:13px;font-weight:650;color:var(--muted);border-bottom:2px solid transparent;cursor:pointer}"
     ".iph-mtabs button[aria-selected=\"true\"]{color:var(--blue);border-bottom-color:var(--blue)}"
     ".iph-mb-hint{margin:0 0 12px}"
     ".iph-mb-group{border:1px solid var(--line);border-radius:11px;margin:0 0 10px;overflow:hidden}"
     ".iph-mb-ghead{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 10px;background:var(--soft)}.iph-mb-ghead small{color:var(--muted);font-size:11.5px}"
     ".iph-mb-tools{margin-left:auto;display:flex;gap:4px;flex:none}"
     ".iph-mb-btn{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:7px;padding:3px 9px;font-size:12px;cursor:pointer}"
     ".iph-mb-btn:hover:not(:disabled){border-color:var(--blue);color:var(--blue)}.iph-mb-btn:disabled{opacity:.35;cursor:default}"
     ".iph-mb-list{list-style:none;margin:0;padding:0}"
     ".iph-mb-list li{display:flex;align-items:center;gap:8px;padding:7px 10px;border-top:1px solid var(--line);font-size:13px}"
     ".iph-mb-list li>span:first-child{min-width:0}.iph-mb-list small{margin-left:8px;color:var(--muted);font-size:11.5px}"
     ".iph-mb-empty{margin:0;padding:8px 10px;font-size:12.5px;color:var(--muted);border-top:1px solid var(--line)}"
     ".iph-mb-add{display:block;padding:7px 10px;border-top:1px solid var(--line);font-size:12.5px}"
     ".iph-mb-inline{display:flex;flex-wrap:wrap;align-items:center;gap:6px;width:100%;padding:6px 0;font-size:12.5px}"
     ".iph-mb-group>.iph-mb-inline{padding:8px 10px;border-top:1px solid var(--line)}"
     ".iph-mb-inline input,.iph-mb-inline select{flex:1 1 160px;min-width:0;padding:6px 9px;border:1px solid var(--border);border-radius:8px;font:inherit;background:var(--card);color:var(--ink)}"
     ".iph-mb-newgroup{margin-top:4px}"
     ".iph-mb-form{margin:10px 0 4px}.iph-mb-form h3,.iph-mb-h{font-size:14px;margin:14px 0 8px}"
     ".iph-mb-check{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;margin:4px 0 10px}"
     ".iph-mb-list form.iph-mb-inline{padding:0}"
     ".iph-mlog{list-style:none;margin:0;padding:0;max-height:60vh;overflow:auto}"
     ".iph-mlog li{display:grid;grid-template-columns:150px 1fr;gap:10px;padding:7px 2px;border-bottom:1px solid var(--line);font-size:12.5px}"
     ".iph-mlog-when{color:var(--muted);font-size:11.5px}.iph-mlog small{color:var(--muted)}"
     "@media(max-width:560px){.iph-mlog li{grid-template-columns:1fr;gap:2px}.iph-mb-list li{flex-wrap:wrap}}"
     "</style></head>"),
]

# ---------------- Plans (subscriptions, src/worker.js "subscriptions"): /plans is a page frame under the site header, like
# the Privacy Policy. The frame shows /pricing (build/static/pricing.html), which moves there when a signed-in member
# opens it alone; signed out it stays a stand-alone page. PayMongo's checkout comes back to /plans?paid=1.
PATCHES += [
    ("31", "'#email-notifications':['email-notifications'],", "'#email-notifications':['email-notifications'],'#plans':['plans'],"),
    ("31", "name==='email-notifications'?'Email notifications':", "name==='email-notifications'?'Email notifications':name==='plans'?'Plans':"),
    ("31", "else if(name==='email-notifications')frame.src='/email-settings';",
     "else if(name==='email-notifications')frame.src='/email-settings';else if(name==='plans')frame.src='/pricing';"),
]

# ---------------- Forum: no view list (Latest, Unanswered, Answered, Trending, Following, Saved, My Questions) at the
# top of the left sidebar. The topic groups and categories stay; answer status and sort are still in the filters.
PATCHES += [
    ("32", "  let views=document.getElementById('refForumViews');\n"
           "  if(!views){views=document.createElement('div');views.id='refForumViews';views.className='ref-forum-views';$('#left').prepend(views);}\n"
           "  views.innerHTML=VIEWS.map(([key,label,i])=>'<button type=\"button\" data-view=\"'+key+'\" aria-current=\"'+String(F.view===key&&!openId)+'\">'+icon(i)+label+'</button>').join('');\n",
     ""),
]

# ---------------- Engineering Tools from the Master Catalog (build/split.py, new_tools): every tool keeps the sheet's
# discipline and category, carries a tag for the plan it needs, and opens only for a member whose plan includes it.
# Otherwise the page offers the Plans page. The Worker checks the plan again when the tool page is downloaded
# (src/worker.js, serveToolPage), so the check here is only for a clear message.
_TOOL_ACCESS = r"""function iphToolAccess(tool){
  fetch('/api/billing/access?tool='+encodeURIComponent(tool.id),{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(d=>{
    if(d&&d.allowed){window.__iphToolOk.add(tool.id);showStandaloneSizeCalc(tool);return}
    returnStandaloneToDirectory();
    const need=(d&&d.needName)||({professional:'Professional',professional_plus:'Professional Plus'})[tool.plan]||'a paid';
    const msg=tool.name+' is included in the '+need+' plan. Upgrade your plan to open it.',D=window.IPH_DIALOG;
    const go=y=>{if(y)location.hash='#plans'};
    if(D)D.confirm(msg,{title:'Upgrade to open this tool',ok:'See plans',cancel:'Not now'}).then(go);else go(confirm(msg));
  },()=>{returnStandaloneToDirectory();const D=window.IPH_DIALOG;D?D.alert('This tool could not open. Check your connection and try again.'):alert('This tool could not open.')});
}
function showStandaloneSizeCalc(tool){if(!window.IPH_TOOLS_LIVE)"""
PATCHES += [
    ("31", "function sc35Classify(t){", "function sc35Classify(t){if(t.plan)return [t.discipline,t.categoryName];"),
    ("31", """(t.standard?'<span class="sc35-standard" title="'+safe(t.standard)+'">'+safe(t.standard)+'</span>':'')+""",
     """(t.plan&&t.plan!=='free'?'<span class="iph-plan-tag is-'+t.plan+'" title="Included in the '+(t.plan==='professional'?'Professional':'Professional Plus')+' plan">'+(t.plan==='professional'?'Professional':'Professional Plus')+'</span>':'')+"""
     """(t.standard?'<span class="sc35-standard" title="'+safe(t.standard)+'">'+safe(t.standard)+'</span>':'')+"""),
    ("31", "function showStandaloneSizeCalc(tool){if(!window.IPH_TOOLS_LIVE)", _TOOL_ACCESS),
    ("31", "if(!IPH_TOOLS_LIVE.has(tool.id)&&!window.IPH_TOOLS_PREVIEW){returnStandaloneToDirectory();return}",
     "if(!IPH_TOOLS_LIVE.has(tool.id)&&!window.IPH_TOOLS_PREVIEW){returnStandaloneToDirectory();return}"
     "if(tool.plan&&tool.plan!=='free'&&!(window.__iphToolOk||(window.__iphToolOk=new Set())).has(tool.id)){iphToolAccess(tool);return}"),
]
MAIN_PATCHES += [
    ('</head>', '<style id="iph-tool-plan-tags">'
     '#calculators .iph-plan-tag{display:inline-flex;align-items:center;height:22px;padding:0 9px;border-radius:999px;font-size:11px;'
     'font-weight:650;letter-spacing:.01em;white-space:nowrap;flex:none;background:#e8f2ff;color:#0058b0}'
     '#calculators .iph-plan-tag.is-professional_plus{background:#f1e9ff;color:#6a32c9}'
     '</style></head>'),
]

# ---------------- PRC board review by plan (PLAN_LIMITS in src/worker.js, review: 'sample' or 'full'). Free members get
# the starter mock exam, flashcards, notes, quick review and one worked solution; Review Pass and higher plans add the
# study planner, progress tracking, their own question banks and every worked solution. Admins count as 'full'.
_REVIEW_PLAN = r"""function iphReviewFull(){const u=window.IPH_ACCOUNT&&window.IPH_ACCOUNT.user,p=u&&u.plan;return !!(p&&p.limits&&p.limits.review==='full')}
function iphReviewUpsell(what){return '<div class="iph-review-lock"><strong>'+what+' is included in Review Pass</strong><p>Review Pass and higher plans add the study planner, progress tracking, your own question banks and every worked solution.</p><a class="btn btn-primary btn-sm" href="#plans">See plans</a></div>'}
function initExamReview(){"""
PATCHES += [
    ("31", "function initExamReview(){", _REVIEW_PLAN),
    ("31", "    panel.innerHTML=({planner:plannerPanel,timed:practicePanel,tutor:tutorPanel,progress:progressPanel,cards:flashcardPanel,quick:quickPanel})[tool]();",
     "    document.documentElement.classList.toggle('iph-review-sample',!iphReviewFull());\n"
     "    for(const button of tools.querySelectorAll('[data-review-tool]'))button.classList.toggle('iph-review-locked',!iphReviewFull()&&(button.dataset.reviewTool==='planner'||button.dataset.reviewTool==='progress'));\n"
     "    panel.innerHTML=!iphReviewFull()&&tool==='planner'?heading('Study planner')+iphReviewUpsell('The study planner')"
     ":!iphReviewFull()&&tool==='progress'?heading('Progress tracking')+iphReviewUpsell('Progress tracking')"
     ":({planner:plannerPanel,timed:practicePanel,tutor:tutorPanel,progress:progressPanel,cards:flashcardPanel,quick:quickPanel})[tool]();"),
    # Mock exams: Free members take the starter set; their own question bank needs Review Pass.
    ("31", "    const own=review.bank||[],last=review.result;\n    return `${heading('Mock exams')}",
     "    const own=iphReviewFull()?(review.bank||[]):[],last=review.result;\n    return `${heading('Mock exams')}"),
    ("31", """      <details class="exam-details" id="examBankDetails"><summary>""",
     """      ${iphReviewFull()?'':iphReviewUpsell('Your own question bank')}<details class="exam-details" id="examBankDetails"${iphReviewFull()?'':' hidden'}><summary>"""),
    # Worked solutions: the first one on Free.
    ("31", "      exam.questions.map(item=>`<details class=\"exam-details\"><summary>${safe(item.question)}</summary><p><strong>${safe(item.choices[item.answer])}</strong></p><p>${safe(item.explanation)}</p></details>`).join('');",
     "      exam.questions.slice(0,iphReviewFull()?Infinity:1).map(item=>`<details class=\"exam-details\"><summary>${safe(item.question)}</summary><p><strong>${safe(item.choices[item.answer])}</strong></p><p>${safe(item.explanation)}</p></details>`).join('')"
     "+(iphReviewFull()||exam.questions.length<2?'':iphReviewUpsell('Every worked solution'));"),
    # Redraw when the plan becomes known (the account loads after this page) or changes.
    ("31", "  tracks.innerHTML=EXAM_TRACKS.map((track,i)=>",
     "  try{const A=window.IPH_ACCOUNT;if(A){A.onChange&&A.onChange(()=>renderPanel());A.ready&&A.ready.then(()=>renderPanel(),()=>{})}}catch(_){}\n"
     "  tracks.innerHTML=EXAM_TRACKS.map((track,i)=>"),
]
MAIN_PATCHES += [
    ('</head>', '<style id="iph-review-plan">'
     '#exams .iph-review-lock{margin:14px 0;padding:16px 18px;border:1px solid #f3d299;border-radius:14px;background:#fffaf0}'
     '#exams .iph-review-lock strong{display:block;font-size:15px}#exams .iph-review-lock p{margin:6px 0 12px}'
     'html.iph-review-sample #iphExamProgressMetrics,html.iph-review-sample #iphExamProgressEmpty{display:none!important}'
     '#exams .exam-tool.iph-review-locked strong::after{content:"Review Pass";margin-left:8px;padding:1px 8px;border-radius:999px;'
     'background:#fff4e0;color:#9a5b00;font-size:11px;font-weight:650;vertical-align:1px}'
     '</style></head>'),
]

# Footer: the site's creator, linked, right after "© 2026 InhinyeroPH" (opens in a new tab).
MAIN_PATCHES += [
    ('<span>© <span id="currentYear">2026</span> InhinyeroPH · Created for Filipino Engineers Worldwide.',
     '<span>© <span id="currentYear">2026</span> InhinyeroPH · Created by <a href="https://thryvoprints.cc" target="_blank" rel="noopener" title="thryvoprints.cc, creator of InhinyeroPH">thryvoprints.cc</a> · Created for Filipino Engineers Worldwide.'),
]
