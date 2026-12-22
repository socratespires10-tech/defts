const CACHE='trilha-sala-4';
const FILES=["./", "index.html", "online.js", "online.css", "img/painel-bussola.webp", "img/painel-folhas.webp", "manifest.webmanifest", "audio/musica.mp3", "img/08941b8f.webp", "img/11717a80.webp", "img/3807a13c.webp", "img/5a7993c3.webp", "img/739ee81d.webp", "img/75f85549.webp", "img/7c227042.webp", "img/82484ef3.webp", "img/911fe95d.webp", "img/95c89995.webp", "img/a6983031.webp", "img/b750cb15.webp", "img/cce83dfd.webp", "img/e91d152e.webp", "img/ea6b9179.webp", "img/icone-192.png", "img/icone-512.png"];
const FONT="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap";
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  await c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})));
  try{const r=await fetch(FONT);const css=await r.clone().text();await c.put(FONT,r);
    await c.addAll([...css.matchAll(/url\((https:[^)]+)\)/g)].map(m=>m[1]));}catch(_){}
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys()) if(k.startsWith('trilha-')&&k!==CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  e.respondWith((async()=>{
    const hit=await caches.match(e.request,{ignoreSearch:e.request.mode==='navigate',ignoreVary:true});
    if(!hit)return fetch(e.request);
    const range=/bytes=(\d+)-(\d*)/.exec(e.request.headers.get('range')||'');
    if(!range)return hit;
    const b=await hit.blob(),a=+range[1],z=range[2]?Math.min(+range[2],b.size-1):b.size-1;
    return new Response(b.slice(a,z+1),{status:206,headers:{'Content-Type':hit.headers.get('Content-Type')||'audio/mpeg','Content-Range':`bytes ${a}-${z}/${b.size}`,'Content-Length':z-a+1}});
  })());
});
