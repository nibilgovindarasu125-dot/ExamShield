// Student app: join by code/QR, online exam (server-monitored), offline exam (IndexedDB).
const $=s=>document.querySelector(s),M=$('#main');
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast=m=>{const t=$('#toast');t.textContent=m;t.className='show';setTimeout(()=>t.className='',2500)};
async function api(u,m='GET',b){const r=await fetch(u,{method:m,headers:{'Content-Type':'application/json'},body:b?JSON.stringify(b):undefined});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw d;return d}
// --- IndexedDB key/value ---
const idb=new Promise((res,rej)=>{const r=indexedDB.open('examshield',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const kv=async(m,k,v)=>{const d=await idb;return new Promise((res,rej)=>{const s=d.transaction('kv',m=='get'?'readonly':'readwrite').objectStore('kv');const r=m=='get'?s.get(k):m=='set'?s.put(v,k):s.delete(k);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})};
const supported=window.indexedDB&&window.fetch;
const net=()=>{$('#net').textContent=navigator.onLine?'Online':'Offline';$('#net').className='pill '+(navigator.onLine?'ok':'bad')};
addEventListener('online',()=>{net();syncPending()});addEventListener('offline',net);net();
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>toast('Offline app caching is unavailable in this browser or connection.'));
else toast('This browser does not support offline app caching. Downloaded exams may still work while this page stays open.');
document.querySelectorAll('[data-v]').forEach(a=>a.onclick=e=>{e.preventDefault();V[a.dataset.v]()});
if(!supported)M.innerHTML='<p class="err">This browser cannot run ExamShield (needs IndexedDB and fetch). Use a current Chrome, Safari, Edge or Firefox.</p>';

const V={home,results};
async function home(code){const off=(await kv('get','index'))||[];
 M.innerHTML=`<h1>Join an exam</h1><form class="card" id="jf"><label>Exam code<input id="code" value="${h(code||'')}" autocapitalize="characters" required></label><div class="row"><button class="btn">Continue</button><button type="button" class="alt" id="scan">Scan QR</button></div><video id="v" hidden playsinline style="width:100%;margin-top:10px"></video><p class="muted" id="sm"></p></form>
 ${off.length?`<h3>Downloaded for offline</h3>`+off.map(c=>`<div class="card row"><b>${h(c.title)}</b><button class="sm" data-o="${c.code}">Open</button></div>`).join(''):''}`;
 $('#jf').onsubmit=async e=>{e.preventDefault();try{info(await api('/api/join','POST',{code:$('#code').value}))}catch(x){toast(x.error||'Could not join. Check the code and your connection.')}};
 M.querySelectorAll('[data-o]').forEach(b=>b.onclick=async()=>offlineIntro(await kv('get','pkg:'+b.dataset.o)));
 if(code)$('#jf').requestSubmit();
 $('#scan').onclick=async()=>{if(!('BarcodeDetector' in window)){$('#sm').textContent='Scanning isn’t supported in this browser. Use your phone’s camera app to scan the QR code, or type the code.';return}
  const v=$('#v');v.hidden=false;try{v.srcObject=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}})}catch{$('#sm').textContent='Camera access is unavailable. Allow camera permission or type the exam code.';return}
  v.play();const bd=new BarcodeDetector({formats:['qr_code']});
  const t=setInterval(async()=>{const r=await bd.detect(v).catch(()=>[]);if(r[0]){clearInterval(t);v.srcObject.getTracks().forEach(x=>x.stop());
   const raw=r[0].rawValue;let scannedCode=raw;try{const scannedUrl=new URL(raw,location.href);scannedCode=scannedUrl.searchParams.get('code')||scannedUrl.pathname.split('/').filter(Boolean).pop()||raw}catch{}
   $('#code').value=scannedCode;$('#jf').requestSubmit()}},400)}}

function info(x){M.innerHTML=`<div class="card"><h1>${h(x.title)}</h1><p>${x.count} questions · ${x.total} marks · ${x.duration} minutes · <span class="pill">${x.mode}</span></p><p>${h(x.instructions)}</p>
 <p class="muted"><b>About monitoring:</b> a website can only notice when this page loses focus or the tab changes. It cannot see other apps, and iPhones/mobile browsers report this less reliably. Interruptions are recorded for your teacher to review; they are not treated as proof of cheating. Stronger restrictions need a managed-device kiosk app set up by your institution.</p>
 ${x.blocked?`<p class="err">${h(x.blocked)}</p>`:x.status=='submitted'?'<p>You have submitted this exam.</p>':x.mode=='offline'?'<button class="btn" id="dl">Download for offline use</button>':'<button class="btn" id="st">Start exam</button>'}</div>`;
 $('#dl')&&($('#dl').onclick=async()=>{const p=await api('/api/package/'+x.code);await kv('set','pkg:'+x.code,p);const i=(await kv('get','index'))||[];if(!i.find(c=>c.code==x.code))i.push({code:x.code,title:x.title});await kv('set','index',i);toast('Downloaded. You can go offline now.');offlineIntro(p)});
 $('#st')&&($('#st').onclick=async()=>{try{run(x.code,await api('/api/start/'+x.code,'POST'),false)}catch(e){toast(e.error)}})}
function offlineIntro(p){M.innerHTML=`<div class="card"><h1>${h(p.title)}</h1><p>${p.questions.length} questions · ${p.duration} minutes</p><p>${h(p.instructions)}</p><p class="muted">The timer starts when you press Start and keeps running even if you close the app. Your answers are saved on this device.</p><button class="btn" id="go">Start exam</button></div>`;
 $('#go').onclick=async()=>{const code=p.code;let a=await kv('get','att:'+code);if(a&&a.done)return toast('Already submitted. Export your file below.'),finish(p,a);
  const now=Date.now();if(!a&&p.start&&now<new Date(p.start).getTime())return toast('This exam has not opened yet.');
  if(!a&&p.end&&now>new Date(p.end).getTime())return toast('This exam has closed.');
  if(!a)a={started:Date.now(),answers:{},violations:0,log:[],locked:false,pausedAt:null,done:false};await kv('set','att:'+code,a);
  const elapsed=(Date.now()-a.started-(a.pausedAt?Date.now()-a.pausedAt:0))/1000;
  run(code,{title:p.title,questions:p.questions,max_violations:p.max_violations,restart_hash:p.restart_hash,
    seconds_left:Math.max(0,p.duration*60-elapsed),saved:a.answers,paused:a.locked},true,a,p)}}

// --- exam runner (online=false/true flag: offline) ---
function run(code,d,off,A,P){let i=0,left=Math.floor(d.seconds_left),locked=!!d.paused;const ans={...d.saved},Q=d.questions;let fsAsked=false,pending=Promise.resolve(),debounce;
 const save=(qid,v)=>{ans[qid]=v;if(off){A.answers=ans;return kv('set','att:'+code,A)}
  pending=pending.then(()=>api(`/api/attempt/${d.attempt}/answer`,'POST',{qid,answer:v})).catch(e=>{toast(e.error||'Not saved. Check your connection.')});return pending};
 const capture=()=>{const field=$('#ta');if(field){clearTimeout(debounce);save(Q[i].id,field.value)}};
 const draw=()=>{capture();const q=Q[i];M.innerHTML=`<div class="row" style="justify-content:space-between"><b>${h(d.title)}</b><span class="pill" id="tm"></span></div><div class="qnav">${Q.map((x,n)=>`<button data-n="${n}" class="${n==i?'cur':ans[x.id]?'done':''}">${n+1}</button>`).join('')}</div>
  <div class="card"><p class="muted">Question ${i+1} of ${Q.length} · ${q.marks} marks</p><p><b>${h(q.text)}</b></p>${q.type=='desc'?`<textarea id="ta" rows="7">${h(ans[q.id]||'')}</textarea>`:q.options.map(o=>`<label class="opt ${ans[q.id]==o?'sel':''}"><input type="radio" name="o" value="${h(o)}" ${ans[q.id]==o?'checked':''}>${h(o)}</label>`).join('')}</div>
  <div class="row"><button class="alt" id="pv" ${i?'':'disabled'}>Previous</button><button id="nx" class="alt" ${i<Q.length-1?'':'disabled'}>Next</button><button id="sb">Submit exam</button></div><p class="muted" id="sv"></p>`;
  M.querySelectorAll('[data-n]').forEach(b=>b.onclick=()=>{i=+b.dataset.n;draw()});$('#pv').onclick=()=>{i--;draw()};$('#nx').onclick=()=>{i++;draw()};
  M.querySelectorAll('input[name=o]').forEach(r=>r.onchange=()=>{save(q.id,r.value);draw()});$('#ta')&&($('#ta').oninput=e=>{clearTimeout(debounce);debounce=setTimeout(()=>{save(q.id,e.target.value);$('#sv').textContent='Saved'},500)});
  $('#sb').onclick=()=>confirm(`Submit now? ${Object.keys(ans).length} of ${Q.length} answered.`)&&submit()};
 const tick=setInterval(()=>{if(locked)return;if(left<=0){clearInterval(tick);return submit(true)}left--;const e=$('#tm');if(e)e.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0')},1000);
 const lockUI=()=>{if($('#lk'))return;const l=document.createElement('div');l.id='lk';l.className='lock';l.innerHTML=off?`<div><h2>Exam locked</h2><p>Too many interruptions. Ask your supervisor for the restart code.</p><input id="rc" placeholder="Restart code"><br><button id="ru">Restart exam</button></div>`:`<div><h2>Exam paused</h2><p>Your teacher must authorise a restart. Your answers are saved. Keep this page open.</p></div>`;document.body.append(l);
  if(off)$('#ru').onclick=async()=>{if(!window.crypto||!crypto.subtle){toast('Secure code verification is unavailable. Use this exam on an HTTPS connection.');return}
   const hx=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode($('#rc').value)))].map(b=>b.toString(16).padStart(2,'0')).join('');
   if(P.restart_hash&&hx==P.restart_hash){if(A.pausedAt)A.started+=Date.now()-A.pausedAt;A.pausedAt=null;locked=false;A.locked=false;A.violations=0;await kv('set','att:'+code,A);l.remove()}else toast('That code is not correct.')};
  else{const p=setInterval(async()=>{const s=await api(`/api/attempt/${d.attempt}/state`).catch(()=>0);if(s&&!s.paused){clearInterval(p);locked=false;l.remove()}},3000)}};
 const flag=async ev=>{if(locked)return;toast('Warning: leaving the exam page is recorded.');
  if(off){A.violations++;A.log.push({event:ev,ts:new Date().toISOString().slice(0,19)});if(A.violations>=d.max_violations){A.locked=locked=true;A.pausedAt=Date.now();lockUI()}await kv('set','att:'+code,A)}
  else{const r=await api(`/api/attempt/${d.attempt}/event`,'POST',{event:ev}).catch(()=>null);if(r&&r.paused){locked=true;lockUI()}}};
 const vis=()=>document.hidden&&flag('Tab hidden / app switched'),blur=()=>{if(!document.hidden)flag('Window lost focus')};
 const full=()=>{if(!document.fullscreenElement&&fsAsked&&!locked)flag('Left fullscreen')};
 document.addEventListener('visibilitychange',vis);addEventListener('blur',blur);document.addEventListener('fullscreenchange',full);
 const bottom=document.querySelector('.bottom');if(bottom)bottom.hidden=true;
 if(document.documentElement.requestFullscreen){fsAsked=true;document.documentElement.requestFullscreen().catch(()=>{fsAsked=false;toast('Fullscreen isn’t available here; continuing without it.')})}
 const stop=()=>{clearInterval(tick);document.removeEventListener('visibilitychange',vis);removeEventListener('blur',blur);document.removeEventListener('fullscreenchange',full);if(bottom)bottom.hidden=false;document.fullscreenElement&&document.exitFullscreen()};
 async function submit(auto){if(locked)return;
  try{
   const field=$('#ta');if(field){clearTimeout(debounce);ans[Q[i].id]=field.value}
   await pending;
   if(off){A.done=true;A.submitted=new Date().toISOString().slice(0,19);A.answers=ans;await kv('set','att:'+code,A);stop();finish(P,A)}
   else{
    for(const [qid,value] of Object.entries(ans))await api(`/api/attempt/${d.attempt}/answer`,'POST',{qid,answer:value});
    await api(`/api/attempt/${d.attempt}/submit`,'POST');stop();
    M.innerHTML=`<div class="card"><h1>Submitted</h1><p>${auto?'Time is up. ':''}Your answers are saved. Results appear under Results when your teacher releases them.</p></div>`
   }
  }catch(e){toast(e.error||'Could not submit yet. Check your connection and try again.')}
 }
 if(locked)lockUI();draw()}

const payload=(p,a)=>({code:p.code,email:SEMAIL,answers:a.answers,started:new Date(a.started).toISOString().slice(0,19),submitted:a.submitted,violations:a.violations,log:a.log});
function finish(p,a){M.innerHTML=`<div class="card"><h1>Exam finished</h1><p id="st">${navigator.onLine?'Syncing your answers…':'You are offline. Export your file now; it will also sync automatically when you reconnect.'}</p><button class="btn" id="ex">Export answer file</button></div>`;
 $('#ex').onclick=()=>{const b=new Blob([JSON.stringify(payload(p,a))],{type:'application/json'});const l=document.createElement('a');l.href=URL.createObjectURL(b);l.download=`${p.code}-answers.json`;l.click()};
 a.pending=true;kv('set','att:'+p.code,a).then(syncPending)}
async function syncPending(){const idx=(await kv('get','index'))||[];for(const c of idx){const a=await kv('get','att:'+c.code),p=await kv('get','pkg:'+c.code);
  if(a&&a.done&&a.pending&&navigator.onLine)try{await api('/api/sync','POST',payload(p,a));a.pending=false;await kv('set','att:'+c.code,a);const s=$('#st');s&&(s.textContent='Synced with your teacher.')}catch{}}}

async function results(){const R=await api('/api/my-results');M.innerHTML='<h1>Results</h1>'+(R.length?'':'<p class="muted">No exams attempted yet.</p>')+R.map(r=>`<div class="card"><b>${h(r.title)}</b><br>${r.released?`Score: ${r.score} / ${r.total}`:r.status=='submitted'?'Submitted. Results not released yet.':'In progress'}</div>`).join('')}
home(PRE);syncPending();
