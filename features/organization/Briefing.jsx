import { eventName } from '../../lib/event-name.mjs';
import React,{useState} from 'react';
import {label,normalize} from '../../domain.js';
import {participates} from '../../lib/participation.mjs';
import {communicationTemplates,renderCommunication} from '../race/model.mjs';
import {raceOperations} from '../../lib/race-state.mjs';

export function Briefing({state,editionId,repo}){
  const [id,select]=useState(''), [search,setSearch]=useState(''),[access,setAccess]=useState(null),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [template,setTemplate]=useState('briefing');
  const edition=state.editions.find(e=>e.id===editionId),ops=raceOperations(state,editionId);
  const assignments=state.assignments.filter(a=>a.editionId===editionId);
  const team=state.volunteers.filter(v=>participates(v,editionId)&&assignments.some(a=>a.volunteerId===v.id));
  const person=team.find(v=>v.id===id);
  const choice=communicationTemplates.find(t=>t.id===template);
  const link=access&&access.id===id?location.origin+'/#mission='+access.token:'';
  const date=edition.date?new Date(edition.date+'T12:00:00Z'):null;
  if(date)date.setUTCDate(date.getUTCDate()+choice.offset);
  const message=person&&renderCommunication(choice,state,editionId,person,link,'L’équipe de '+eventName(state.settings));
  async function generate(revoke){
    if(revoke&&!window.confirm('Révoquer tous les liens de cette personne pour cette édition ?'))return;
    setBusy(true);setNotice('');
    try{
      const data=await repo.request('volunteer-link',revoke?'DELETE':'POST',{volunteerId:id,editionId});
      setAccess(revoke?null:{...data,id});setNotice(revoke?'Liens révoqués.':'Lien créé. Copiez le message avant de quitter cette page.');
    }catch(e){setNotice(e.message);}finally{setBusy(false);}
  }
  return <section className="trail-section"><header><span className="eyebrow">COORDINATION · {edition.name}</span><h1>Convocations et réponses</h1>
    <p>{team.length} personnes affectées · {assignments.filter(a=>['present','confirmed'].includes(ops.attendance[a.id]?.status)).length} missions confirmées sur {assignments.length}</p></header>
    <section className="dashboard-card"><div className="org-form-grid"><label>Rechercher<input value={search} disabled={busy} onChange={e=>{setSearch(e.target.value);select('');setAccess(null);setNotice('');}}/></label>
      <label>Bénévole<select value={id} disabled={busy} onChange={e=>{select(e.target.value);setNotice('');setAccess(null);}}><option value="">Choisir une personne</option>
      {team.filter(v=>normalize(label(v)).includes(normalize(search))).map(v=><option key={v.id} value={v.id}>{label(v)} · {v.email||'Sans adresse'}</option>)}</select></label></div>
      {!team.length&&<p>Affectez d’abord un bénévole actif à un poste.</p>}
      {person&&<><h2>{label(person)}</h2>
        <p>Le lien donne accès uniquement à ses missions de cette édition pendant 30 jours. Vérifiez le destinataire avant de le transmettre.</p>
        <div className="race-actions"><button className="primary-button" disabled={busy} onClick={()=>generate(false)}>Créer un lien privé</button><button disabled={busy} onClick={()=>generate(true)}>Révoquer les liens</button></div>
        {link&&<input aria-label="Lien privé" readOnly value={link} onFocus={e=>e.target.select()}/>}
        <label>Modèle<select value={template} onChange={e=>setTemplate(e.target.value)}>{communicationTemplates.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
        <p>{date?'Envoi conseillé le '+date.toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'}):'Renseignez la date de l’édition.'} · Aucun envoi automatique.</p>
        <h3>{message.subject}</h3><textarea readOnly rows="9" value={message.text} onFocus={e=>e.target.select()}/>
        <div className="race-actions">{(!choice.body.includes('{lien}')||link)?<><button onClick={async()=>{try{await navigator.clipboard.writeText(message.text);setNotice('Message copié.');}catch{setNotice('Sélectionnez le texte pour le copier.');}}}>Copier le message</button>
        {person.email&&<a href={'mailto:'+encodeURIComponent(person.email)+'?subject='+encodeURIComponent(message.subject)+'&body='+encodeURIComponent(message.text)}>Ouvrir un brouillon</a>}</>:<span>Créez le lien pour compléter la convocation.</span>}</div>
      </>}<p role="status">{notice}</p></section></section>;
}
