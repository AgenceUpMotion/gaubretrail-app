// Cache only public application shell and static resources. Never cache API responses.
const CACHE='kelpost-volunteer-v2',ENTRY='/?benevole=1';
const safe=url=>url.origin===self.location.origin&&(url.pathname.startsWith('/_next/static/')||url.pathname.startsWith('/assets/')||url.pathname.startsWith('/benevole-icon/')||url.pathname==='/manifest.webmanifest');
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('kelpost-volunteer-')&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
async function put(cache,url){
 const response=await fetch(url,{credentials:'omit',redirect:'error'});
 if(!response.ok||response.type!=='basic')throw Error('Ressource indisponible');
 await cache.put(url,response);
}
self.addEventListener('message',event=>{
 if(event.data?.type!=='prepare-volunteer')return;
 event.waitUntil((async()=>{
  let ready=false;
  try {
   const cache=await caches.open(CACHE);
   const urls=[...new Set(event.data.resources.filter(v=>typeof v==='string'&&safe(new URL(v))))];
   if(urls.length>300||!urls.some(url=>/\.m?js$/.test(new URL(url).pathname)))return;
   // Publish the launch page only after its scripts and styles have been saved.
   const results=await Promise.allSettled(urls.map(url=>put(cache,url)));
   const required=urls.map(url=>/\.(?:js|mjs|css)$/.test(new URL(url).pathname));
   if(results.some((r,i)=>required[i]&&r.status==='rejected'))return;
   await put(cache,ENTRY);
   ready=true;
  } catch { /* Keep the last working shell if this refresh fails. */ }
  finally { event.ports?.[0]?.postMessage({ready}); }
 })());
});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
 if(req.mode==='navigate'&&url.pathname==='/'&&url.searchParams.get('benevole')==='1'&&!url.searchParams.has('admin')){
   event.respondWith(fetch(req).catch(async()=>await caches.match(ENTRY)||new Response('Kelpost : ouvrez votre lien une première fois avec une connexion.',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}})));return;
 }
 if(!safe(url))return;
 event.respondWith((async()=>{const cache=await caches.open(CACHE);const saved=await cache.match(req);if(saved&&url.pathname.startsWith('/_next/static/'))return saved;try{const response=await fetch(req);if(response.ok&&response.type==='basic')await cache.put(req,response.clone());return response;}catch(error){if(saved)return saved;throw error;}})());
});
