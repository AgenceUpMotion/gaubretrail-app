import { eventName } from '../../lib/event-name.mjs';
import { editionPath } from '../../lib/edition-link.mjs';
import { registrationLabels } from '../../lib/editions.mjs';
import React,{useRef,useState} from 'react';
import { associationPath } from '../../lib/association.mjs';
import Modal from '../../components/ui/Modal';
import { AddMission } from '../../components/ui/MissionOptions';
import { signupMissions, signupMissionTypes } from '../../domain.js';
import { useResource } from './useResource.mjs';
import { HeaderButton, WorkActions } from './WorkList';
import { formattedDate } from './overview/Primitives';

function slugFor(name) {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[^a-z0-9]+/g,'-').slice(0,41).replace(/^-|-$/g,'');
}

export function Clubs({repo,headingActions,onNavigate}) {
  const resource=useResource(repo,'clubs');
  const [creating,setCreating]=useState(false),[busy,setBusy]=useState(false);
  const [invitation,setInvitation]=useState(null),[notice,setNotice]=useState('');
  const [slug,setSlug]=useState(null),[suggestion,setSuggestion]=useState('');
  async function submit(event) {
    event.preventDefault();
    if(busy)return;
    const data=Object.fromEntries(new window.FormData(event.currentTarget));
    setBusy(true);resource.setError('');setNotice('');setInvitation(null);
    try {
      const result=await repo.request('clubs','POST',data);
      if(result.url)setInvitation(result.url);
      else {
        setCreating(false);
        setNotice(data.name+' a été créée. Sa première édition est en préparation.');
      }
      await resource.load();
    } catch(error){resource.setError(error.message);}
    finally{setBusy(false);}
  }
  return <section className="club-manager">
    <WorkActions target={headingActions}><HeaderButton primary icon="plus" disabled={busy}
      onClick={()=>{setSlug(null);setSuggestion('');resource.setError('');setCreating(true);}}>Créer une association</HeaderButton></WorkActions>
    {notice&&<p role="status">{notice}</p>}
    {!creating&&resource.error&&<p role="alert">{resource.error} <button onClick={resource.load}>Réessayer</button></p>}
    {!resource.value&&!resource.error&&<p role="status">Chargement des associations…</p>}
    <div className="club-cards">{resource.value?.clubs.map(club=>{
      const active=club.slug===(repo.association||'');
      return <article className="reference-data-card" key={club.slug}>
        <header><h2>{club.name||club.slug}</h2>
          <p>{club.editions ? club.editions.length+' édition'+(club.editions.length>1?'s':'') : club.unavailable?'Espace indisponible':club.name?'Espace indépendant':club.expires>Date.now()?'Invitation en attente':'Invitation expirée'}</p>
          {active&&<span className="reference-chip mint">Association active</span>}
        </header>
        {club.editions ? <>
          <ul>{club.editions.map(edition=><li key={edition.id}>
            <a href={associationPath('/?admin=1&edition='+encodeURIComponent(edition.id),club.slug)}>
              <strong>{edition.name}</strong><small>{formattedDate(edition.date)||'Date à préciser'}</small>
            </a>
          </li>)}</ul>
          <div className="race-actions">
            {active ? <button className="primary-button" onClick={()=>onNavigate('editions')}>Gérer les éditions</button> :
              <><a className="primary-button" href={associationPath('/?admin=1',club.slug)}>Ouvrir l’association</a>
              <a href={associationPath('/?admin=1&page=editions',club.slug)}>Gérer les éditions</a></>}
          </div>
        </> : club.origin&&<a href={club.origin}>{club.origin}</a>}
      </article>;
    })}</div>
    {creating&&<Modal title="Créer une association" busy={busy} onClose={()=>setCreating(false)}>
      <form className="org-form" onSubmit={submit}><fieldset disabled={busy}>
        <label>Nom de l’association<input name="name" required maxLength={100} onChange={event=>setSuggestion(slugFor(event.target.value))}/></label>
        <label>Identifiant dans les liens<input name="slug" required minLength={3} maxLength={41} value={slug??suggestion}
          pattern="[a-z][a-z0-9\-]{1,39}[a-z0-9]" onChange={event=>setSlug(event.target.value)}/></label>
        <label>Contact public<input name="contact" type="email" required maxLength={100}/></label>
        <h3>Première édition</h3>
        <div className="org-form-grid">
          <label>Nom de l’édition<input name="event" required maxLength={100} placeholder="Été 2027"/></label>
          <label>Saison<select name="season"><option value="summer">Été</option><option value="winter">Hiver</option></select></label>
          <label>Date<input type="date" name="date" required/></label>
          <label>Lieu<input name="site" required maxLength={100}/></label>
        </div>
        <p>Les candidatures restent fermées jusqu’à l’ouverture des inscriptions.</p>
        {resource.error&&<p role="alert">{resource.error}</p>}
        <button className="primary-button" type="submit">{busy?'Création…':'Créer l’association'}</button>
      </fieldset></form>
    </Modal>}
    {resource.value?.invitations&&<details className="reference-data-card"><summary>Inviter une association sur son propre domaine</summary>
      <p>Un nouveau lien remplace l’invitation en attente.</p>
      <form className="org-form" onSubmit={submit}><label>Identifiant du club<input name="slug" required placeholder="marche-des-bois" minLength={3} maxLength={41}/></label><button disabled={busy}>Générer le lien</button></form>
      {invitation&&<label>Lien privé à usage unique, valable 7 jours<input readOnly value={invitation} onFocus={e=>e.target.select()}/></label>}
    </details>}
  </section>;
}

export function ClubSettings({state,editionId,onSave,onNavigate}) {
  const edition=state.editions.find(e=>e.id===editionId),club=state.settings?.association;
  const [notice,setNotice]=useState(''),[error,setError]=useState('');
  const [slug,setSlug]=useState(edition.publicSlug || '');
  const [customMissions, setCustomMissions] = useState(null);
  const missions = customMissions ?? signupMissions(state.settings);
  function changeMissions(types) {
    setCustomMissions(types);
    setNotice('');
  }
  const linkInput=useRef(null);
  const link=location.origin+editionPath(edition);
  const changed=slug.trim()!==(edition.publicSlug || '');
  async function copyLink(){
    try { await navigator.clipboard.writeText(link); setNotice('Lien bénévole copié.'); }
    catch {
      linkInput.current?.focus();
      linkInput.current?.select();
      setNotice('Lien sélectionné. Copiez-le manuellement.');
    }
  }
  async function save(e){
    e.preventDefault();setError('');setNotice('');
    const values=Object.fromEntries(new window.FormData(e.currentTarget)),next=structuredClone(state);
    next.settings ||= {};
    next.settings.eventName=values.eventName.trim();
    if (customMissions) next.settings.signupMissionTypes = customMissions;
    if(values.name || values.contact || club)next.settings.association={name:values.name.trim(),contact:values.contact.trim()};
    const updated=next.editions.find(e=>e.id===editionId);
    updated.registration=values.registration;
    if(slug.trim() && slug.trim()!==editionId) updated.publicSlug=slug.trim();
    else delete updated.publicSlug;
    try{await onSave(next);setSlug(updated.publicSlug || '');setNotice('Espace mis à jour.');}catch(err){setError(err.message);}
  }
  return <section className="dashboard-card"><span className="eyebrow">PORTAIL BÉNÉVOLES</span><h2>{edition.name}</h2>
    <form className="org-form" onSubmit={save}><div className="org-form-grid">
      <label>Nom de l’événement<input name="eventName" required maxLength={100} defaultValue={eventName(state.settings)}/></label>
      <label>Nom public de l’association<input name="name" maxLength={100} defaultValue={club?.name||''}/></label>
      <label>Contact public<input name="contact" type="email" maxLength={100} defaultValue={club?.contact||''}/></label></div>
      <label>Candidatures pour cette édition<select name="registration" defaultValue={edition.registration || 'open'}>
        {Object.entries(registrationLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label><p>Ce réglage concerne les nouvelles demandes. Les missions déjà publiées restent consultables.</p>
      <label>Nom du lien bénévole (facultatif)
        <input value={slug} maxLength={64} placeholder="hiver-3" aria-describedby="editionLinkHelp"
          onChange={e=>{setSlug(e.target.value);setNotice('');setError('');}}/>
      </label>
      <small id="editionLinkHelp">Utilisez des minuscules sans accent, des chiffres et des tirets. Laissez vide pour utiliser le lien d’origine.</small>
      <fieldset className="mission-settings">
        <legend>Missions proposées aux bénévoles</legend>
        <p>Ces choix sont communs à toutes les éditions de l’association. Retirer une mission conserve les souhaits et les affectations déjà enregistrés.</p>
        <div className="mission-chips">
          {missions.map(type => <button key={type} type="button" aria-label={`Retirer la mission ${type}`}
            onClick={() => changeMissions(missions.filter(item => item !== type))}>{type}<span aria-hidden="true">×</span></button>)}
          {!missions.length && <p>Seul le champ libre sera proposé sur le formulaire public.</p>}
        </div>
        <div className="mission-settings-actions">
          <AddMission types={missions} onAdd={type => changeMissions([...missions, type])}/>
          <button type="button" onClick={() => changeMissions(signupMissionTypes)}>Rétablir la liste par défaut</button>
        </div>
      </fieldset>
      <button className="primary-button">Enregistrer</button>
      {error&&<p role="alert">{error}</p>}
      {changed ? <p>Enregistrez pour partager le nouveau lien.{edition.publicSlug && ' L’ancien lien personnalisé cessera de fonctionner.'}</p> :
        <>
          <label>Lien public de l’édition<input ref={linkInput} readOnly onFocus={e=>e.target.select()} value={link}/></label>
          {edition.registration==='disabled' ? <p>Le lien public est désactivé. Choisissez « Ouvertes » pour recevoir des candidatures.</p> :
            edition.registration==='draft' ? <p>Ouvrez les candidatures avant de diffuser ce lien.</p> :
            <div className="race-actions">
              <button type="button" onClick={copyLink}>Copier le lien bénévole</button>
              <a href={link} target="_blank" rel="noopener noreferrer">Ouvrir le portail ↗</a>
            </div>}
        </>}
      <p role="status">{notice}</p></form>
      <div className="race-actions"><button onClick={()=>onNavigate('customization')}>Logo et couleurs</button><button onClick={()=>onNavigate('courses')}>Préparer les parcours</button></div>
  </section>;
}
