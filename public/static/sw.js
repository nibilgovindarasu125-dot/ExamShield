// Caches the student shell so offline exam packages open without a connection.
const C='examshield-v2',URLS=['/student','/static/app.css','/static/student.js','/static/manifest.json','/static/icon.svg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(URLS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin||e.request.url.includes('/api/'))return;
 e.respondWith(fetch(e.request).then(r=>{
  if(r.ok){const copy=r.clone();caches.open(C).then(c=>c.put(e.request,copy))}
  return r;
 }).catch(()=>caches.match(e.request).then(r=>r||(e.request.mode==='navigate'?caches.match('/student'):undefined))));
});
