// Cache only public application shell and static resources. Never cache API responses.
const CACHE='kelpost-volunteer-v1',ENTRY='/?benevole=1';
const safe=url=>url.origin===self.location.origin&&(url.pathname.startsWith('/_next/static/')||url.pathname.startsWith('/assets/')||url.pathname.startsWith('/benevole-icon/')||url.pathname==='/manifest.webmanifest');
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('kelpost-volunteer-')&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
async function put(cache,url){
 const response=await fetch(url,{credentials:'omit'});
 if(response.ok&&response.type==='basic')await cache.put(url,response);
}
self.addEventListener('message',event=>{
 if(event.data?.type!=='prepare-volunteer')return;
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await put(cache,ENTRY);
  const urls=[...new Set((event.data.resources||[]).filter(v=>typeof v==='string'&&safe(new URL(v))).slice(0,300))];
  await Promise.allSettled(urls.map(url=>put(cache,url)));
 })());
});
async function volunteerNavigation(request) {
  const cached = await caches.match(ENTRY).catch(() => undefined);
  const controller = new AbortController();
  const timer = cached && setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(request, {signal: controller.signal});
    if (cached && (response.status === 408 || response.status >= 500)) return cached;
    return response;
  } catch {
    return cached || new Response('Kelpost : ouvrez votre lien une première fois avec une connexion.', {
      status: 503, headers: {'Content-Type': 'text/plain;charset=utf-8'},
    });
  } finally {
    clearTimeout(timer);
  }
}
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
 if(req.mode==='navigate'&&url.pathname==='/'&&url.searchParams.get('benevole')==='1'&&!url.searchParams.has('admin')){
   event.respondWith(volunteerNavigation(req));
   return;
 }
 if(!safe(url))return;
 event.respondWith((async()=>{const cache=await caches.open(CACHE);const saved=await cache.match(req);if(saved)return saved;const response=await fetch(req);if(response.ok&&response.type==='basic')await cache.put(req,response.clone());return response;})());
});
