import React,{lazy,Suspense,useEffect,useState} from 'react';
import {downloadMission,printMission} from '../missions/document.mjs';
import {Header} from './PublicPortal';
import {applyBranding} from '../../theme.js';
import {terrainStates} from '../../lib/terrain-work.mjs';
import {compressPhoto} from '../../lib/terrain-photo.mjs';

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
  async function sendTerrainPhoto(task,slot,file){
    if(!file||busy)return;
    setBusy(true);setError('');
    try {
      const photo=await compressPhoto(file);
      await load({terrainId:task.id,terrainKind:task.kind,photoSlot:slot,photo,revision:record.revision});
    }catch(e){setError(e.message);setBusy(false);}
  }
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
    {!!record?.terrain?.length&&<section className="mission-terrain" aria-label="Mes interventions terrain">
      <h2>Mes interventions terrain</h2>
      <p>{record.terrain.length} intervention(s) attribuée(s)</p>
      {record.terrain.map(t=><article className="dashboard-card" key={t.kind+':'+t.id}>
        <small>{t.type} · {terrainStates[t.status]}</small><h3>{t.name}</h3>
        <p>{[t.date,t.courses.join(' · '),t.lengthKm?t.lengthKm.toFixed(2)+' km':'',t.area?Math.round(t.area)+' m²':''].filter(Boolean).join(' · ')}</p>
        {t.unmarkDate&&<p>Débalisage : {t.unmarkDate}</p>}
        {t.note&&<p className="mission-terrain-note">{t.note}</p>}
        {t.agreementWarning&&<p className="mission-terrain-warning">Accord de passage à vérifier auprès de l’organisation avant intervention.</p>}
        {!!t.equipment.length&&<p>Matériel : {t.equipment.map(n=>n.name+' × '+n.quantity).join(' · ')}</p>}
        <details><summary>Photos avant / après</summary><div className="mission-terrain-photos">{[['before','Avant'],['after','Après']].map(([slot,title])=><figure key={slot}>
          {t.photos[slot]&&<img src={t.photos[slot]} alt={title+' intervention'}/>}
          <figcaption>{title}</figcaption><label>{t.photos[slot]?'Remplacer la photo':'Ajouter une photo'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const file=event.target.files?.[0];event.target.value='';sendTerrainPhoto(t,slot,file);}}/></label>
        </figure>)}</div></details>
        <div className="race-actions">
          {t.point&&<a href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(t.point[1]+','+t.point[0])} target="_blank" rel="noreferrer">Itinéraire ↗</a>}
          {t.next&&<button type="button" className="primary-button" disabled={busy} onClick={()=>{
            if(t.agreementWarning&&!window.confirm('Un accord de passage est à vérifier. Confirmer la mise à jour de la mission ?'))return;
            load({terrainId:t.id,terrainKind:t.kind,status:t.next,revision:record.revision});
          }}>{t.next==='done'?'Terminer':t.next==='marked'?'Marquer balisé':t.next==='to_unmark'?'Préparer le débalisage':'Marquer dé-balisé'}</button>}
        </div>
      </article>)}
    </section>}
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
