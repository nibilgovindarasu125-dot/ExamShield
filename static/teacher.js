// Teacher dashboard: exams, quiz builder, code/QR, monitoring, results, offline.
const $=s=>document.querySelector(s),M=$('#main');
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast=m=>{const t=$('#toast');t.textContent=m;t.className='show';setTimeout(()=>t.className='',2500)};
async function api(u,m='GET',b){const r=await fetch(u,{method:m,headers:{'Content-Type':'application/json'},body:b?JSON.stringify(b):undefined});
 const d=await r.json().catch(()=>({}));if(!r.ok){toast(d.error||'Something went wrong');throw d}return d}
const VIEWS={exams:'My exams',new:'New quiz',monitor:'Monitoring',results:'Results',offline:'Offline exams'};
let cur='exams',timer,sel=null;
function go(v,arg){clearInterval(timer);cur=v;document.body.classList.remove('open');
 $('#nav').innerHTML=Object.entries(VIEWS).map(([k,t])=>`<a href="#" data-v="${k}" class="${k==v?'on':''}">${t}</a>`).join('');
 $('#nav').querySelectorAll('a').forEach(a=>a.onclick=e=>{e.preventDefault();go(a.dataset.v)});({exams,new:builder,monitor,results,offline})[v](arg)}
const pick=(list,id)=>`<label>Exam<select id="pick">${list.map(e=>`<option value="${e.id}" ${e.id==id?'selected':''}>${h(e.title)}</option>`).join('')}</select></label>`;

async function exams(){const L=await api('/api/exams');
 M.innerHTML=`<h1>My exams</h1>${L.length?'':'<p class="muted">No exams yet. Create your first quiz.</p>'}<div id="codebox"></div><div class="tw card"><table><tr><th>Title<th>Status<th>Joined / submitted<th>Actions</tr>${L.map(e=>`<tr><td>${h(e.title)}<br><span class="pill">${e.mode}</span><td>${e.status}${e.code?`<br><b>${e.code}</b>`:''}<td>${e.joined} / ${e.submitted}
 <td class="row">${e.status=='draft'?`<button class="sm" data-a="pub" data-id="${e.id}">Publish</button>`:`<button class="sm" data-a="qr" data-c="${e.code}">Code &amp; QR</button><button class="sm alt" data-a="mon" data-id="${e.id}">Monitor</button>`}
 <button class="sm alt" data-a="edit" data-id="${e.id}">Edit</button><button class="sm bad" data-a="del" data-id="${e.id}">Delete</button></tr>`).join('')}</table></div>`;
 M.querySelectorAll('[data-a]').forEach(b=>b.onclick=async()=>{const{a,id,c}=b.dataset;
  if(a=='pub'){const r=await api(`/api/exams/${id}/publish`,'POST');toast('Published. Code '+r.code);exams()}
  if(a=='qr')$('#codebox').innerHTML=`<div class="card row"><img class="qr" alt="QR code" src="/qr/${c}.png"><div><div class="code">${c}</div><p class="muted">Students scan the QR code or type this code.</p>
   <a class="btn" download href="/qr/${c}.png">Download QR</a> <button class="alt" id="sh">Share</button></div></div>`,
   $('#sh').onclick=()=>navigator.share?navigator.share({title:'ExamShield exam',text:'Exam code '+c,url:location.origin+'/join/'+c}):navigator.clipboard.writeText(location.origin+'/join/'+c).then(()=>toast('Link copied'));
  if(a=='mon')go('monitor',id);if(a=='edit')go('new',id);
  if(a=='del'&&confirm('Delete this exam and all its attempts?')){await api('/api/exams/'+id,'DELETE');exams()}})}

async function builder(id){const e=id?await api('/api/exams/'+id):{title:'',instructions:'',duration:30,start:'',end:'',mode:'online',max_violations:3,restart_code:'',questions:[]};
 M.innerHTML=`<h1>${id?'Edit':'New'} quiz</h1><form class="card" id="qf"><label>Title<input id="t" required value="${h(e.title)}"></label><label>Instructions<textarea id="i">${h(e.instructions)}</textarea></label>
 <div class="grid"><label>Duration (minutes)<input id="d" type="number" min="1" value="${e.duration}"></label><label>Opens<input id="s" type="datetime-local" value="${e.start||''}"></label><label>Closes<input id="en" type="datetime-local" value="${e.end||''}"></label>
 <label>Mode<select id="m"><option value="online">Online (monitored)</option><option value="offline" ${e.mode=='offline'?'selected':''}>Offline package</option></select></label>
 <label>Pause after N interruptions<input id="mv" type="number" min="1" value="${e.max_violations}"></label><label id="rcl">Offline restart code<input id="rc" value="${h(e.restart_code)}"><span class="muted" id="rchint"></span></label></div>
 <h3>Questions <span class="muted" id="tot"></span></h3><div id="qs"></div><div class="row"><button type="button" class="alt" id="add">Add question</button><button class="btn">Save draft</button><button type="button" id="savepub">Save &amp; publish</button></div></form>`;
 $('#m').value=e.mode;const restartHint=()=>{const offline=$('#m').value=='offline';$('#rc').required=offline;$('#rchint').textContent=offline?' Required (4+ characters); keep it for supervised offline restarts.':' Used only for supervised offline restarts.'};$('#m').onchange=restartHint;restartHint();const qs=$('#qs');
 const add=(x={type:'mcq',text:'',options:[],answer:'',marks:1})=>{const d=document.createElement('div');d.className='card';
  d.innerHTML=`<div class="row"><select class="ty"><option value="mcq">Multiple choice</option><option value="tf">True/False</option><option value="desc">Descriptive</option></select><input class="mk" type="number" min="0.5" step="0.5" value="${x.marks}" style="width:90px" aria-label="Marks"><button type="button" class="sm bad rm">Remove</button></div>
  <label>Question<textarea class="tx">${h(x.text)}</textarea></label><label class="op">Options (one per line)<textarea class="ops">${h(x.options.join('\n'))}</textarea></label>
  <label class="an">Correct answer (exact option text)<input class="ans" value="${h(x.answer)}"></label>`;
  const ty=d.querySelector('.ty');ty.value=x.type;const f=()=>{d.querySelector('.op').hidden=ty.value!='mcq';d.querySelector('.an').hidden=ty.value=='desc';
   d.querySelector('.ans').placeholder=ty.value=='tf'?'True or False':''};ty.onchange=f;f();d.querySelector('.rm').onclick=()=>{d.remove();sum()};d.querySelector('.mk').oninput=sum;qs.append(d);sum()};
 const sum=()=>$('#tot').textContent='— total '+[...qs.querySelectorAll('.mk')].reduce((a,b)=>a+(+b.value||0),0)+' marks';
 $('#add').onclick=()=>add();(e.questions.length?e.questions:[undefined]).forEach(add);
 const save=async pub=>{const body={title:$('#t').value,instructions:$('#i').value,duration:$('#d').value,start:$('#s').value,end:$('#en').value,mode:$('#m').value,max_violations:$('#mv').value,restart_code:$('#rc').value,
   questions:[...qs.children].map(d=>{const t=d.querySelector('.ty').value;return{type:t,text:d.querySelector('.tx').value,marks:d.querySelector('.mk').value,
    options:t=='mcq'?d.querySelector('.ops').value.split('\n').map(s=>s.trim()).filter(Boolean):t=='tf'?['True','False']:[],answer:d.querySelector('.ans').value.trim()}})};
  const r=await api(id?'/api/exams/'+id:'/api/exams',id?'PUT':'POST',body);if(pub)await api(`/api/exams/${r.id}/publish`,'POST');toast(pub?'Published':'Saved');go('exams')};
 $('#qf').onsubmit=ev=>{ev.preventDefault();save(false)};$('#savepub').onclick=()=>save(true)}

async function monitor(id){const L=(await api('/api/exams')).filter(e=>e.status=='published');if(!L.length){M.innerHTML='<h1>Monitoring</h1><p class="muted">Publish an exam to monitor it.</p>';return}
 sel=id||(L.find(e=>e.joined>e.submitted)||L[0]).id;M.innerHTML=`<h1>Monitoring</h1><p class="muted">Tab switches and focus changes are signals for review, not proof of cheating. Browsers cannot see other apps.</p>${pick(L,sel)}<div id="mb"></div>`;
 $('#pick').onchange=e=>{sel=e.target.value;draw()};
 const draw=async()=>{const r=await api(`/api/exams/${sel}/attempts`);const A=r.attempts;
  $('#mb').innerHTML=`<p><span class="pill">${A.filter(a=>a.status=='in_progress'&&!a.paused).length} attending</span> <span class="pill bad">${A.filter(a=>a.paused).length} paused</span> <span class="pill ok">${A.filter(a=>a.status=='submitted').length} submitted</span></p>
  <div class="tw card"><table><tr><th>Student<th>Status<th>Progress<th>Interruptions<th>Actions</tr>${A.map(a=>`<tr><td>${h(a.name)}<td>${a.paused?'<span class="pill bad">Paused</span>':a.status}<td>${a.answered} answered<td>${a.violations}
  <td>${a.paused?`<button class="sm" data-r="${a.id}">Authorise restart</button>`:''}<details><summary>Activity log (${a.logs.length})</summary>${a.logs.map(l=>`<div class="muted">${h(l.ts.slice(11))} ${h(l.event)}</div>`).join('')||'<div class="muted">No events</div>'}</details></tr>`).join('')}</table></div>`;
  $('#mb').querySelectorAll('[data-r]').forEach(b=>b.onclick=async()=>{await api(`/api/attempts/${b.dataset.r}/resume`,'POST');toast('Restart authorised');draw()})};
 draw();timer=setInterval(draw,5000)}

async function results(){const L=(await api('/api/exams')).filter(e=>e.status=='published');if(!L.length){M.innerHTML='<h1>Results</h1><p class="muted">No published exams yet.</p>';return}
 sel=sel||L[0].id;M.innerHTML=`<h1>Results</h1>${pick(L,sel)}<div id="rb"></div>`;$('#pick').onchange=e=>{sel=e.target.value;draw()};let ch;
 const draw=async()=>{const r=await api(`/api/exams/${sel}/attempts`),A=r.attempts.filter(a=>a.status=='submitted'),T=r.total||0,e=r.exam;
  $('#rb').innerHTML=`<div class="row"><button id="rel" class="${e.released?'alt':''}">${e.released?'Hide results from students':'Release results'}</button></div><div class="card"><canvas id="c" height="110"></canvas></div>
  <div class="tw card"><table><tr><th>Student<th>Score (of ${T})<th>Interruptions</tr>${A.map(a=>`<tr><td>${h(a.name)}<td><input type="number" step="0.5" value="${a.score}" data-s="${a.id}" style="width:100px"><td>${a.violations}</tr>`).join('')}</table><p class="muted">Descriptive answers are not auto-graded: edit the score after reading them.</p></div>`;
  $('#rel').onclick=async()=>{await api(`/api/exams/${sel}/release`,'POST');draw()};
  $('#rb').querySelectorAll('[data-s]').forEach(i=>i.onchange=()=>api(`/api/attempts/${i.dataset.s}/score`,'POST',{score:i.value}).then(()=>toast('Score saved')));
  if(window.Chart){const b=[0,0,0,0,0];A.forEach(a=>b[Math.min(4,Math.floor((a.score/(T||1))*5))]++);new Chart($('#c'),{type:'bar',data:{labels:['0-20%','20-40%','40-60%','60-80%','80-100%'],datasets:[{label:'Students',data:b,backgroundColor:'#2f80ed'}]},options:{scales:{y:{ticks:{precision:0}}}}})}};draw()}

async function offline(){const L=(await api('/api/exams')).filter(e=>e.status=='published'&&e.mode=='offline');
 M.innerHTML=`<h1>Offline exams</h1><div class="card"><p>Offline devices cannot send live warnings or receive remote restarts. Use the <b>restart code</b> instead: after a lock, the supervising teacher enters or tells the student the code you set on the quiz. The code is stored only as a hash in the package.</p></div>
 ${L.length?'':'<p class="muted">Create a quiz with mode “Offline package” and publish it.</p>'}${L.map(e=>`<div class="card row"><b>${h(e.title)}</b><span class="pill">${e.code}</span><a class="btn" href="/api/exams/${e.id}/package" download="${e.code}-package.json">Download package</a></div>`).join('')}
 <div class="card"><h3>Import answer files</h3><p class="muted">Select the .json files students exported. Scores are calculated automatically.</p><input type="file" id="f" accept=".json" multiple></div>`;
 $('#f').onchange=async e=>{const P=[];for(const f of e.target.files)try{P.push(JSON.parse(await f.text()))}catch{toast(f.name+' is not valid')}
  if(P.length){const r=await api('/api/import','POST',P);toast(`Imported ${r.imported}`+(r.skipped.length?`, skipped ${r.skipped.length}`:''))}}}
go('exams');
