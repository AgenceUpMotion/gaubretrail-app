const KEY='kelpost-volunteer-device-v1';
export function volunteerDevice(){
  const clear=()=>{try{localStorage.removeItem(KEY);}catch{}};
  function read(){
    try {
      const item = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!item?.record?.state || !Number.isFinite(item.until) || !Number.isFinite(item.record.expires)
          || Math.min(item.until,item.record.expires) <= Date.now() || !/^[a-f0-9]{64}$/.test(item.token)) {
        clear();
        return null;
      }
      return item;
    }catch{clear();return null;}
  }
  return {clear,token:()=>read()?.token,record:()=>{const item=read();return item?{...item.record,offlineUntil:item.until}:null;},
    save(token,record){
      if(!record?.state||record.offline||!Number.isFinite(record.expires)||record.expires<=Date.now())throw Error('Une mission privée valide est nécessaire.');
      const copy=structuredClone(record);
      for(const task of copy.terrain||[])task.photos={};
      const until=Math.min(record.expires,Date.now()+86400000);
      localStorage.setItem(KEY,JSON.stringify({token,record:copy,until}));
    }};
}
export function prepareVolunteerApp(){
  const link=document.createElement('link');link.rel='manifest';link.href='/manifest.webmanifest';document.head.append(link);
  const apple=document.createElement('link');apple.rel='apple-touch-icon';apple.href='/benevole-icon/192';document.head.append(apple);
  if('serviceWorker' in navigator&&window.isSecureContext){
    navigator.serviceWorker.register('/volunteer-sw.js',{scope:'/'}).then(async registration=>{
      const ready=await navigator.serviceWorker.ready;
      const resources=performance.getEntriesByType('resource').map(e=>e.name).filter(url=>new URL(url,location.origin).origin===location.origin);
      (ready.active||registration.active)?.postMessage({type:'prepare-volunteer',resources});
    }).catch(()=>{});
  }
  return ()=>{link.remove();apple.remove();};
}
