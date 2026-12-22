export function volunteerSession(association=''){
  const SESSION='kelpost-volunteer-session-v1'+(association?':'+association:'');
  const clear=()=>{try{sessionStorage.removeItem(SESSION);}catch{}};
  return {clear,token:()=>{try{const token=sessionStorage.getItem(SESSION);return /^[a-f0-9]{64}$/.test(token||'')?token:null;}catch{return null;}},
    save:token=>{try{sessionStorage.setItem(SESSION,token);}catch{}}};
}
export function volunteerDevice(association=''){
  const KEY='kelpost-volunteer-device-v1'+(association?':'+association:'');
  const clear=()=>{try{localStorage.removeItem(KEY);}catch{}};
  function read(){
    try{const item=JSON.parse(localStorage.getItem(KEY)||'null');
      if(!item?.record?.state||!Number.isFinite(item.until)||!Number.isFinite(item.record.expires)
        || Math.min(item.until,item.record.expires)<=Date.now()||!/^([a-f0-9]{64})$/.test(item.token)){
        clear();return null;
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
// The installed app has one public launch URL for every association. Discover
// only valid saved mission scopes; never change which scope owns a token.
export function rememberedVolunteerAssociations() {
  const prefix='kelpost-volunteer-device-v1:';
  const scopes=new Set(['']);
  try {
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!key?.startsWith(prefix))continue;
      const scope=key.slice(prefix.length);
      if(/^[a-z][a-z0-9-]{1,39}[a-z0-9]$/.test(scope))scopes.add(scope);
    }
  }catch{ /* Storage may be unavailable on this device. */ }
  return [...scopes].filter(scope=>volunteerDevice(scope).token()||(!scope&&volunteerSession().token())).sort();
}
export function prepareVolunteerApp(onStatus = () => {}) {
  let attempt = 0, timeout, port;
  function cancel() {
    attempt++;
    clearTimeout(timeout);
    port?.close();
  }
  async function prepare() {
    cancel();
    if (navigator.onLine === false) return;
    if (!navigator.serviceWorker || !window.isSecureContext || typeof MessageChannel === 'undefined') {
      onStatus('unavailable');
      return;
    }
    const current = attempt;
    const finish = status => {
      if (current !== attempt) return;
      cancel();
      onStatus(status);
    };
    onStatus('preparing');
    timeout = setTimeout(() => finish('unavailable'), 20000);
    try {
      await navigator.serviceWorker.register('/volunteer-sw.js', {scope:'/'});
      const ready = await navigator.serviceWorker.ready;
      if (current !== attempt) return;
      const candidates = [
        ...Array.from(document.scripts, script => script.src),
        ...Array.from(document.querySelectorAll('link[rel="stylesheet"]'), style => style.href),
        ...performance.getEntriesByType('resource').map(entry => entry.name),
      ];
      const resources = [...new Set(candidates)].filter(name => {
        const url = new URL(name, location.origin);
        return url.origin === location.origin && (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/assets/'));
      });
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = event => finish(event.data?.ready ? 'ready' : 'unavailable');
      ready.active.postMessage({type:'prepare-volunteer', resources}, [channel.port2]);
    } catch { finish('unavailable'); }
  }
  void prepare();
  window.addEventListener('online', prepare);
  navigator.serviceWorker?.addEventListener?.('controllerchange', prepare);
  return () => {
    cancel();
    window.removeEventListener('online', prepare);
    navigator.serviceWorker?.removeEventListener?.('controllerchange', prepare);
  };
}
