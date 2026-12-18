import React,{lazy,Suspense,useEffect,useMemo,useState} from 'react';
const PositionMap=lazy(()=>import('../portal/MissionMap.jsx').then(m=>({default:m.MapCanvas})));
export default function VolunteerPositions({repo,editionId}){
 const [rows,setRows]=useState([]),[error,setError]=useState(''),[open,setOpen]=useState(false),[focusId,setFocusId]=useState(null);
 useEffect(()=>{
   let active=true,loading=false;
   setRows([]);setFocusId(null);setError('');setOpen(false);
   async function load(){
     if(document.hidden||!repo?.request||loading)return;
     loading=true;
     try{const result=await repo.request('volunteer-positions?'+new URLSearchParams({editionId}));if(active){setRows((result.positions||[]).filter(p=>p.expires>Date.now()));setError('');}}
     catch(e){if(active){setRows([]);setError(e.message);}}
     finally{loading=false;}
   }
   void load();const timer=setInterval(load,15000);
   document.addEventListener('visibilitychange',load);
   return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',load);};
 },[repo,editionId]);
 useEffect(()=>{const timer=setInterval(()=>setRows(old=>old.some(p=>p.expires<=Date.now())?old.filter(p=>p.expires>Date.now()):old),1000);return()=>clearInterval(timer);},[]);
 const focus=rows.find(p=>p.volunteerId===focusId)||null;
 const record=useMemo(()=>({courses:[],posts:rows.map(p=>({id:p.volunteerId,number:p.name,name:p.name,lat:p.lat,lng:p.lng})),terrain:[]}),[rows]);
 return <section className="dashboard-card pc-volunteer-positions">
   <div className="race-section-heading"><h2>Positions partagées · {rows.length}</h2><button disabled={!rows.length} onClick={()=>setOpen(!open)}>{open?'Fermer la carte':'Voir sur la carte'}</button></div>
   <p>Uniquement les positions partagées volontairement. Une position n’est pas une preuve de présence ni un dispositif de secours.</p>
   {error&&<p role="alert">{error}</p>}
   {open&&rows.length>0&&<Suspense fallback={<p>Chargement de la carte…</p>}><PositionMap record={record} position={focus} pc/></Suspense>}
   {rows.map(p=><article key={p.volunteerId} className="pc-position-row"><div><strong>{p.name}</strong><small>{p.mode==='live'?'Partage temporaire':'Position ponctuelle'} · {new Date(p.at).toLocaleTimeString('fr-FR')} · ± {Math.round(p.accuracy)} m</small></div>
      <button onClick={()=>{setOpen(true);setFocusId(p.volunteerId);}}>Localiser</button>
      <a target="_blank" rel="noreferrer" href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.lat+','+p.lng)}>GPS ↗</a></article>)}
   {!rows.length&&!error&&<p>Aucune position active. Les bénévoles peuvent choisir de partager leur GPS dans leur espace privé.</p>}
 </section>;
}
