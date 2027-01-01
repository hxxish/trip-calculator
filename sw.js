const C='trips-v39';
const F=['./','./NotoSans_Faruma_U18.ttf','./index.html','./auth.js','./manifest.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'];
const ROOT=new URL('./',self.registration.scope).pathname;
const ASSETS=new Set(F.map(path=>new URL(path,self.registration.scope).pathname));

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(C).then(cache=>cache.addAll(F)).then(()=>self.skipWaiting()));
});

self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(keys.filter(key=>/^trips-v\d+$/.test(key)&&key!==C).map(key=>caches.delete(key))))
      .then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||!url.pathname.startsWith(ROOT))return;

  if(request.mode==='navigate'){
    event.respondWith(
      fetch(request).then(response=>{
        if(response.ok){
          const copy=response.clone();
          caches.open(C).then(cache=>cache.put(new URL('index.html',self.registration.scope).toString(),copy));
        }
        return response;
      }).catch(()=>caches.match(new URL('index.html',self.registration.scope).toString()))
    );
    return;
  }

  if(!ASSETS.has(url.pathname))return;
  event.respondWith(
    caches.match(request).then(cached=>cached||fetch(request).then(response=>{
      if(response.ok&&response.type==='basic'){
        const copy=response.clone();
        caches.open(C).then(cache=>cache.put(request,copy));
      }
      return response;
    }))
  );
});
