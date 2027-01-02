// Offline-Motor: App-Dateien aus dem Netz, ohne Netz aus dem Cache. API-Daten speichert die App selbst.
const CACHE='wuppertipp-v27',SHELL=['./','index.html','manifest.json','icon.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
// Nach einem Update: alten Cache löschen und offenen Fenstern Bescheid geben. Ob und wann sie neu laden, entscheidet die App.
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const old=(await caches.keys()).filter(x=>/^(trocken|wupper)tipp-/.test(x)&&x!==CACHE);
  await Promise.all(old.map(x=>caches.delete(x)));await self.clients.claim();
  if(old.length)for(const c of await self.clients.matchAll({type:'window'}))c.postMessage({neu:+CACHE.split('-v')[1]});
})()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith(fetch(e.request.url,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(CACHE).then(x=>x.put(e.request,c)))}return r})
    .catch(()=>caches.open(CACHE).then(c=>c.match(e.request,{ignoreSearch:true}).then(r=>r||c.match('index.html')))));
});
