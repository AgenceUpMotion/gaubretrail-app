import React,{useEffect,useState} from 'react';
import {downloadMission} from '../missions/document.mjs';

export default function MyMission({ repo }){
  const [record,setRecord]=useState(null), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  async function load(data){
    setBusy(true);setError('');
    try{setRecord(await repo.personal(data));}
    catch(e){setError(e.message);if([403,404].includes(e.status))setRecord(null);}
    finally{setBusy(false);}
  }
  useEffect(()=>{void load();},[]);
  const state=record?.state;
  return <main className="club-setup trail-section"><span className="eyebrow">MA FICHE PRIVÉE</span>
    {error&&<p role="alert">{error}</p>}
    {busy&&<p role="status">Synchronisation…</p>}
    {state&&<>
      <header><h1>Bonjour {state.volunteers[0].firstName}</h1><h2>{state.editions[0].name}</h2>
      <p>Ce lien est personnel. Conservez-le jusqu’au {new Date(record.expires).toLocaleDateString('fr-FR')}.</p></header>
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
    </>}
    <button disabled={busy} onClick={()=>load()}>Actualiser ma fiche</button><a href="/">Accueil</a>
  </main>;
}
