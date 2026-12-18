import React,{useEffect,useRef,useState} from 'react';
function gps(p){return {lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy,capturedAt:p.timestamp};}
export default function VolunteerLocation({repo,enabled,onPosition,onShowMap,compact=false}){
  const [mode,setMode]=useState('off'),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  const watch=useRef(null),timer=useRef(null),heartbeat=useRef(null),last=useRef(0),session=useRef(0),active=useRef('off'),sending=useRef(false),stopping=useRef(false);
  function clear(){
    session.current++;active.current='off';
    if(watch.current!==null)navigator.geolocation?.clearWatch(watch.current);
    watch.current=null;clearTimeout(timer.current);clearInterval(heartbeat.current);
  }
  async function stop(){
    const shared=['live','once'].includes(active.current);
    clear();onPosition(null);setMode('off');setBusy(false);
    if(shared){stopping.current=true;try{await repo.stopPosition();setStatus('Partage arrêté.');}catch{setStatus('Partage arrêté sur ce téléphone. La dernière position expirera automatiquement.');}finally{stopping.current=false;}}
    else setStatus('Localisation arrêtée.');
  }
  useEffect(()=>{
    const hide=()=>{if(document.hidden&&active.current==='live')void stop();};
    const leave=()=>{if(active.current==='live')void stop();else if(active.current==='local'){clear();onPosition(null);setMode('off');setBusy(false);}};
    document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',leave);
    return ()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',leave);clear();};
  },[]);
  useEffect(()=>{if(!enabled&&active.current!=='off')void stop();},[enabled]);
  async function send(point,kind,id){
    if(id!==session.current||sending.current)return;
    sending.current=true;
    try{
      const answer=await repo.position({...point,mode:kind});
      if(id===session.current){
        setStatus('Position transmise à '+new Date(answer.at).toLocaleTimeString('fr-FR')+'.');
        if(kind==='once')timer.current=setTimeout(()=>{clear();setMode('off');setStatus('Partage ponctuel expiré.');},Math.max(0,answer.expires-Date.now()));
      }
      else if(active.current==='off')await repo.stopPosition();
    }catch(e){if(id===session.current){setStatus(e.message);if(kind==='once'){clear();setMode('off');}}}
    finally{sending.current=false;}
  }
  function start(kind){
    if(!navigator.geolocation||!window.isSecureContext){setStatus('GPS indisponible : connexion HTTPS et autorisation nécessaires.');return;}
    if(kind!=='local'&&!enabled)return;
    if(active.current!=='off'||sending.current||stopping.current)return;
    if(kind!=='local'&&!window.confirm(kind==='once'?'Transmettre votre position actuelle au PC course pendant 15 minutes ?':'Partager votre position avec le PC course pendant une heure maximum, uniquement tant que cette page reste visible ?'))return;
    const id=++session.current;active.current=kind;setMode(kind);setBusy(true);setStatus('Recherche de votre position…');last.current=0;
    const success=p=>{
      if(id!==session.current)return;
      const point=gps(p);onPosition(point);setBusy(false);
      if(kind==='local'){setStatus('Position personnelle · non transmise.');onShowMap?.();}
      else if(kind==='once'||Date.now()-last.current>=15000){last.current=Date.now();void send(point,kind,id);}
    };
    const error=e=>{if(id!==session.current)return;const shared=active.current==='live';clear();onPosition(null);setMode('off');setBusy(false);if(shared)repo.stopPosition().catch(()=>{});setStatus(e.code===1?'Autorisation GPS refusée. Vous pouvez continuer sans localisation.':'Position indisponible. Réessayez en extérieur.');};
    const options={enableHighAccuracy:true,maximumAge:5000,timeout:15000};
    if(kind==='live'){
      watch.current=navigator.geolocation.watchPosition(success,error,options);
      heartbeat.current=setInterval(()=>{if(active.current==='live'&&!document.hidden)navigator.geolocation.getCurrentPosition(success,error,options);},20000);
      timer.current=setTimeout(()=>void stop(),3600000);
    }else navigator.geolocation.getCurrentPosition(success,error,options);
  }
  if(compact&&mode==='off')return null;
  if(compact)return <section className="dashboard-card volunteer-location"><p>{mode==='local'?'Localisation personnelle':mode==='live'?'Partage GPS en direct':'Position partagée'}</p><button type="button" onClick={stop}>{mode==='local'?'Arrêter la localisation':'Arrêter le partage'}</button><small role="status">{status}</small></section>;
  return <section className="dashboard-card volunteer-location">
    <h2>Ma localisation</h2><p>Votre GPS n’est jamais transmis sans votre choix.</p>
    {mode==='off'?<div className="volunteer-location-actions"><button type="button" onClick={()=>start('local')}>Me localiser sur la carte</button>
      <button type="button" disabled={!enabled} onClick={()=>start('once')}>Partager ma position</button>
      <button type="button" disabled={!enabled} onClick={()=>start('live')}>Partager en direct</button></div>:<button type="button" onClick={stop}>{mode==='local'?'Arrêter la localisation':'Arrêter le partage'}</button>}
    {mode==='live'&&<small>Partage temporaire · arrêt automatique après 1 h ou lorsque la page est masquée.</small>}
    {mode==='once'&&<small>Position ponctuelle · visible 15 min maximum.</small>}
    <p role="status">{status}</p>
  </section>;
}
