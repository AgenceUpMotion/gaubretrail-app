import { eventName } from '../../lib/event-name.mjs';
import React,{useEffect,useState} from 'react';

export function Clubs({repo}) {
  const [clubs,setClubs]=useState([]),[invitation,setInvitation]=useState(null),[error,setError]=useState('');
  useEffect(()=>{repo.request('clubs').then(r=>setClubs(r.clubs)).catch(e=>setError(e.message));},[repo,invitation]);
  async function invite(e){
    e.preventDefault();setError('');
    try{setInvitation(await repo.request('clubs','POST',{slug:new window.FormData(e.currentTarget).get('slug')}));}
    catch(err){setError(err.message);}
  }
  return <section className="dashboard-card"><h2>Inviter une association</h2>
    <p>Le responsable créera son compte sur son propre domaine. Un nouveau lien remplace l’invitation en attente.</p>
    <form className="org-form" onSubmit={invite}><label>Identifiant du club<input name="slug" required placeholder="marche-des-bois" minLength={3} maxLength={41}/></label><button className="primary-button">Générer le lien</button></form>
    {invitation&&<label>Lien privé à usage unique, valable 7 jours<input readOnly value={invitation.url} onFocus={e=>e.target.select()}/></label>}
    {error&&<p role="alert">{error}</p>}
    <h3>Espaces</h3>{clubs.map(c=><p key={c.slug}><strong>{c.name || (c.expires>Date.now()?'En attente':'Expirée')}</strong> · {c.origin}</p>)}</section>;
}

export function ClubSettings({state,editionId,onSave,onNavigate}) {
  const edition=state.editions.find(e=>e.id===editionId),club=state.settings?.association;
  const [notice,setNotice]=useState(''),[error,setError]=useState('');
  async function save(e){
    e.preventDefault();setError('');setNotice('');
    const values=Object.fromEntries(new window.FormData(e.currentTarget)),next=structuredClone(state);
    next.settings ||= {};
    next.settings.eventName=values.eventName.trim();
    if(values.name || values.contact || club)next.settings.association={name:values.name.trim(),contact:values.contact.trim()};
    next.editions.find(e=>e.id===editionId).registration=values.registration;
    try{await onSave(next);setNotice('Espace mis à jour.');}catch(err){setError(err.message);}
  }
  return <section className="dashboard-card"><span className="eyebrow">PORTAIL BÉNÉVOLES</span><h2>{edition.name}</h2>
    <form className="org-form" onSubmit={save}><div className="org-form-grid">
      <label>Nom de l’événement<input name="eventName" required maxLength={100} defaultValue={eventName(state.settings)}/></label>
      <label>Nom public de l’association<input name="name" maxLength={100} defaultValue={club?.name||''}/></label>
      <label>Contact public<input name="contact" type="email" maxLength={100} defaultValue={club?.contact||''}/></label></div>
      <label>Candidatures pour cette édition<select name="registration" defaultValue={edition.registration || 'open'}>
        <option value="draft">Préparation</option><option value="open">Ouvertes</option><option value="closed">Clôturées</option><option value="archived">Édition archivée</option>
      </select></label><p>Ce réglage concerne les nouvelles demandes. Les missions déjà publiées restent consultables.</p>
      <button className="primary-button">Enregistrer</button>
      {error&&<p role="alert">{error}</p>}<p role="status">{notice}</p></form>
      <label>Lien public de l’édition<input readOnly onFocus={e=>e.target.select()} value={location.origin+'/?edition='+encodeURIComponent(editionId)}/></label>
      <div className="race-actions"><button onClick={()=>onNavigate('customization')}>Logo et couleurs</button><button onClick={()=>onNavigate('courses')}>Préparer les parcours</button></div>
  </section>;
}
