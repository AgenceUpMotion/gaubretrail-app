import React,{lazy,Suspense,useEffect,useState} from 'react';
import {downloadMission,printMission} from '../missions/document.mjs';
import {Header} from './PublicPortal';
import {applyBranding} from '../../theme.js';

const MissionMap=lazy(()=>import('./MissionMap.jsx'));
const messages={
  pending:'Votre candidature est en cours d’examen.',
  accepted:'Votre participation est validée. Vos missions seront affichées après affectation.',
  rejected:'Votre candidature n’a pas été retenue pour cette édition.',
};

export default function MyMission({ repo }){
  const [record,setRecord]=useState(null), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  const [mapOpen,setMapOpen]=useState(false);
  async function load(data){
    setBusy(true);setError('');setMapOpen(false);
    try{setRecord(await repo.personal(data));}
    catch(e){setError(e.message);if([403,404].includes(e.status))setRecord(null);}
    finally{setBusy(false);}
  }
  useEffect(()=>{void load();},[]);
  const state=record?.state;
  useEffect(()=>{if(record)applyBranding(record.settings||record.state?.settings);},[record]);
  return <><Header settings={record?.settings || state?.settings}/><main className="club-setup trail-section mission-page">
    <a className="mission-back" href="/">← Retour à l’accueil</a>
    {error&&<p role="alert">{error}</p>}
    {busy&&<p role="status">Synchronisation…</p>}
    {record&&<header className="mission-heading"><p className="mission-context">{record.editionName}</p>
      <h1>{state?`Bonjour ${state.volunteers[0].firstName}`:'Suivi de ma candidature'}</h1>
      <p>Ce lien personnel expire le {new Date(record.expires).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'})}.</p></header>}
    {messages[record?.status]&&<p role="status">{record.status==='accepted'&&!state?'Votre candidature est acceptée. L’organisation peut vous transmettre votre lien de mission.':messages[record.status]}</p>}
    {state?.assignments.length>0&&<>
      {state.assignments.map(a=>{
        const post=state.posts.find(p=>p.id===a.postId);
        const reply=status=>load({status,assignmentId:a.id,revision:record.revision});
        return <article className="dashboard-card" key={a.id}><span className="eyebrow">{a.date} · {a.start||'À préciser'} – {a.end||'À préciser'} {a.endDate&&a.endDate!==a.date?a.endDate:''}</span>
          <h2>{post.number} · {post.name}</h2><p>{post.instructions}</p><p>{a.instructions}</p>
          <p>{post.publicContactName} {post.publicContactPhone&&<a href={'tel:'+post.publicContactPhone.replace(/[^+0-9]/g,'')}>{post.publicContactPhone}</a>}</p>
          {Number.isFinite(post.lat)&&Number.isFinite(post.lng)&&<a target="_blank" rel="noreferrer" href={'https://www.google.com/maps/dir/?api=1&destination='+post.lat+','+post.lng}>Itinéraire vers mon poste ↗</a>}
          <p role="status"><strong>{{expected:'À confirmer',confirmed:'Participation confirmée',absent:'Absence signalée',present:'Sur place'}[a.status]}</strong></p>
          {a.status!=='present'&&<div className="race-actions"><button className="primary-button" disabled={busy||a.status==='confirmed'} onClick={()=>reply('confirmed')}>Je confirme</button>
          <button disabled={busy||a.status==='absent'} onClick={()=>{if(window.confirm('Prévenir le PC de votre absence à ce poste ?'))reply('absent');}}>Je suis indisponible</button></div>}
        </article>;
      })}
      <button className="primary-button" onClick={()=>downloadMission(state,record.volunteerId,record.editionId,{privateView:true})}>Garder ma fiche hors connexion</button>
      <button onClick={()=>printMission(state,record.volunteerId,record.editionId,{privateView:true})}>Imprimer ma fiche</button>
    </>}
    {record?.mapAvailable&&<section aria-label="Carte de mes missions">
      <button type="button" aria-expanded={mapOpen} onClick={()=>setMapOpen(open=>!open)}>{mapOpen?'Fermer la carte':'Voir les parcours de mes missions'}</button>
      {mapOpen&&<Suspense fallback={<p role="status">Chargement de la carte…</p>}><MissionMap repo={repo} editionId={record.editionId}/></Suspense>}
    </section>}
    <button disabled={busy} onClick={()=>load()}>Actualiser ma fiche</button>
  </main></>;
}
