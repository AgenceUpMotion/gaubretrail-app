'use client';
import React, { useEffect, useRef, useState } from 'react';
import Modal from '../../components/ui/Modal';
import AvailabilityEditor from '../../components/ui/AvailabilityEditor';
import VolunteerAppLink from './VolunteerAppLink';
import { AddMission, MissionOptions } from '../../components/ui/MissionOptions';
import { canonicalMissionType, normalize, signupMissions } from '../../domain.js';
import { activeForEdition, participationDetails, setVolunteerActive, validAvailability } from '../../lib/participation.mjs';
import { organizationRole, organizationRoles, assignmentHours, editionIds, matchingVolunteers, saveVolunteer, volunteerContext, volunteerName } from './model.mjs';

const contactFields = [
  { name: 'firstName', label: 'Prénom', type: 'text', required: true },
  { name: 'lastName', label: 'Nom', type: 'text', required: true },
  { name: 'phone', label: 'Téléphone', type: 'tel' },
  { name: 'email', label: 'Adresse e-mail', type: 'email' },
];

export default function VolunteerForm({ initial, state, editionId, onSave, onClose, getSnapshot, organizationMember = false, modalClassName, repository }) {
  const [base] = useState(state);
  const [addedMissions, setAddedMissions] = useState([]);
  const [draft, setDraft] = useState(() => ({
    firstName: '', lastName: '', active: true, publicVisible: false,
    organizationMember,
    ...initial, phone: initial.phone || '', email: initial.email || '', notes: initial.notes || '',
    ...(organizationMember ? { organizationRole: organizationRole(initial) } : { editionIds: initial.id ? editionIds(state, initial) : [editionId] }),
  }));
  const initialDraft = useRef(draft);
  const [prompt, setPrompt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const footerRef = useRef(null);
  useEffect(() => {
    if (error) footerRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);
  const update = (key, value) => setDraft(previous => ({ ...previous, [key]: value }));
  const terms = ['firstName', 'lastName', 'phone', 'email'].map(key => normalize(draft[key].trim())).filter(Boolean);
  const suggestions = !draft.id && terms.some(term => term.length >= 2)
    ? state.volunteers.filter(volunteer => terms.every(term => normalize(`${volunteer.firstName} ${volunteer.lastName} ${volunteer.phone || ''} ${volunteer.email || ''}`).includes(term))).slice(0, 6) : [];
  const assignments = state.assignments.filter(a => a.volunteerId === draft.id).sort((a, b) => b.date.localeCompare(a.date));
  const history = draft.history || [];
  const edition = state.editions.find(item => item.id === editionId);
  const participation = participationDetails(draft, editionId);
  const updateParticipation = (key, value) => update('participations', { ...draft.participations, [editionId]: { ...participation, [key]: value } });
  const publicMissions = [...signupMissions(base.settings), ...addedMissions];
  const selectedMissions = [...new Set((participation.missionTypes || []).map(canonicalMissionType))];
  const editionTypes = state.posts.filter(post => post.editionId === editionId).map(post => post.postType).filter(Boolean);
  const missionTypes = [...new Set([...publicMissions, ...editionTypes.map(canonicalMissionType), ...selectedMissions])];
  function addMission(type) {
    setAddedMissions([...addedMissions, type]);
    if (!selectedMissions.includes(type)) updateParticipation('missionTypes', [...selectedMissions, type]);
  }
  function undoMission(type) {
    setAddedMissions(addedMissions.filter(item => item !== type));
    if (!editionTypes.map(canonicalMissionType).includes(type) && !participationDetails(original || {}, editionId).missionTypes?.includes(type)) {
      updateParticipation('missionTypes', selectedMissions.filter(item => item !== type));
    }
  }
  const slots = participation.availabilitySlots || [];
  const canPublishHere = draft.publicVisible === true && (participation.publicVisible
    ?? !Object.values(draft.participations || {}).some(item => item.publicVisible !== undefined));
  const original = base.volunteers.find(volunteer => volunteer.id === draft.id);
  const title = original ? `Modifier · ${original.firstName} ${original.lastName}` : organizationMember ? 'Ajouter un membre' : 'Ajouter un bénévole';

  function requestClose() {
    if (!addedMissions.length && JSON.stringify(draft) === JSON.stringify(initialDraft.current)) onClose();
    else setPrompt({ discard: true });
  }

  function useExisting(volunteer) {
    setPrompt(null);
    setError('');
    setDraft({
      ...volunteer, phone: volunteer.phone || '', email: volunteer.email || '', notes: volunteer.notes || '',
      ...(organizationMember ? { organizationRole: organizationRole(volunteer) } : { editionIds: [...new Set([...editionIds(state, volunteer), editionId])] }),
    });
  }

  function submit(event) {
    event.preventDefault();
    if (!validAvailability(slots)) {
      setError('Vérifiez les dates et horaires des créneaux. Pour une fin après minuit, précisez la date de fin.');
      return;
    }
    const matches = matchingVolunteers(state, draft);
    if (matches.length) setPrompt({ matches });
    else save();
  }

  async function save() {
    setPrompt(null);
    setBusy(true); setError('');
    try {
      if (getSnapshot() !== base) throw Error('Les données ont changé pendant la saisie. Fermez cette fiche et ouvrez-la à nouveau.');
      const next = saveVolunteer(base, { ...draft, organizationMember });
      if (addedMissions.length) next.settings = { ...next.settings, signupMissionTypes: publicMissions };
      await onSave(next);
      onClose();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <>
  <Modal title={title} onClose={requestClose} busy={busy} className={`join-dialog volunteer-profile-dialog ${modalClassName || ''}`}>
    <form className="org-form volunteer-profile-form" onSubmit={submit}>
      <div className="join-body volunteer-profile-body">
        {original&&edition&&repository?.remote&&repository.user?.role!=='viewer'&&typeof repository.request==='function'&&
          <VolunteerAppLink key={original.id+':'+edition.id} repository={repository} volunteer={original} edition={edition} disabled={busy}/>}
        <fieldset disabled={busy} className="join-fields volunteer-profile-fields">
          <section className="join-section volunteer-profile-section">
            <h3>Coordonnées <span>* Champs obligatoires</span></h3>
            <div className="join-identity">
              {contactFields.map(({ name, label, type, required }) =>
                <label key={name} className={'join-field join-field-' + name}>{label}{required && ' *'}
                  <input name={name} type={type} required={required} maxLength={name === 'email' ? 200 : 100}
                    value={draft[name]} onChange={event => update(name, event.target.value)}/>
                </label>)}
            </div>
            {suggestions.length > 0 && <section className="volunteer-suggestions"><h4>Fiches déjà présentes dans l’annuaire</h4>
              {suggestions.map(volunteer => <button type="button" key={volunteer.id} onClick={() => useExisting(volunteer)}>
                {volunteerName(volunteer)} · {volunteerContext(state, volunteer, editionId)} · Utiliser cette fiche
              </button>)}
            </section>}
          </section>
          {organizationMember && <section className="join-section volunteer-profile-section">
            <h3>Rôle dans l’organisation</h3>
            <label>Rôle<input name="organizationRole" list="organization-role-options" type="text" maxLength={100}
              value={draft.organizationRole || ''} placeholder="Ex. Responsable inscriptions"
              onChange={event => update('organizationRole', event.target.value)}/>
            </label>
            <datalist id="organization-role-options">{[...new Set([...organizationRoles, ...state.volunteers.filter(member => member.organizationMember).map(organizationRole)])].map(role => <option key={role} value={role}/>)}</datalist>
            <p>Choisissez un rôle proposé ou saisissez un autre intitulé.</p>
          </section>}
          <section className="join-section volunteer-profile-section">
            <header className="volunteer-profile-edition"><h3>Missions souhaitées</h3>{edition && <span>{edition.name}</span>}</header>
            <MissionOptions types={missionTypes} selected={selectedMissions} onChange={types => updateParticipation('missionTypes', types)}/>
            <AddMission types={publicMissions} onAdd={addMission} forVolunteer/>
            {addedMissions.length > 0 && <div className="mission-chips" aria-live="polite">
              <p>À publier à l’enregistrement</p>
              {addedMissions.map(type => <button key={type} type="button" aria-label={`Annuler l’ajout de ${type}`}
                onClick={() => undoMission(type)}>{type}<span aria-hidden="true">×</span></button>)}
            </div>}
            <div className="join-identity">
              <label className="join-field">Autre souhait de mission<input maxLength={500} value={participation.preference || ''}
                onChange={event => updateParticipation('preference', event.target.value)}/></label>
              <label className="join-field">Nom du binôme<input placeholder="Prénom et nom" maxLength={200} value={participation.friend?.name || ''}
                onChange={event => updateParticipation('friend', event.target.value ? { name: event.target.value } : null)}/></label>
            </div>
          </section>
          <section className="join-section volunteer-profile-section">
            <h3>Disponibilités</h3>
            <AvailabilityEditor compact date={edition?.date || ''} value={slots} onChange={value => updateParticipation('availabilitySlots', value)}
              description="Ajoutez des créneaux pour permettre l’affectation automatique."/>
          </section>
          <section className="join-section volunteer-profile-section">
            <label className="join-field">Notes privées<textarea name="notes" rows={2} placeholder="Visibles par l’organisation pour toutes les éditions"
              value={draft.notes} onChange={event => update('notes', event.target.value)}/></label>
            <h3>Statut et publication</h3>
            <div className="volunteer-profile-options">
              <label className="org-check"><input type="checkbox" name="active" checked={activeForEdition(draft, editionId)}
                onChange={event => {
                  const next = structuredClone(draft);
                  setVolunteerActive(next, editionId, event.target.checked);
                  setDraft(next);
                }}/>{organizationMember ? 'Actif dans l’équipe organisation' : 'Bénévole actif'}</label>
              <label className="org-check"><input type="checkbox" name="publicVisible" checked={Boolean(draft.publicVisible)}
                onChange={event => update('publicVisible', event.target.checked)}/>Le bénévole autorise la publication de son nom et de ses missions</label>
              <div className="volunteer-profile-edition-permission">
                <label className="org-check"><input type="checkbox" disabled={!draft.publicVisible} checked={canPublishHere}
                  onChange={event => updateParticipation('publicVisible', event.target.checked)}/>Accord de publication pour {edition?.name || 'cette édition'}</label>
                {!draft.publicVisible && <p>Activez d’abord l’autorisation générale ci-dessus.</p>}
              </div>
            </div>
          </section>
        </fieldset>
        {(participation.availability || participation.notes) && <section className="volunteer-profile-section volunteer-application">
          <h3>Demande pour cette édition</h3>
          {participation.availability && <p>{participation.availability}</p>}
          {participation.notes && <p>{participation.notes}</p>}
        </section>}
        {draft.id && <section className="volunteer-profile-section">
          {assignments.length || history.length ? <details className="volunteer-profile-history">
            <summary>Participations et postes <span>{assignments.length + history.length}</span></summary>
            <ul>
              {assignments.map(assignment => <li key={assignment.id}>
                <strong>{state.posts.find(post => post.id === assignment.postId)?.name}</strong>
                <span>{state.editions.find(item => item.id === assignment.editionId)?.name} · {assignment.date.split('-').reverse().join('/')} · {assignmentHours(assignment)}</span>
              </li>)}
              {history.map((entry, index) => <li key={index}><strong>{[entry.role, entry.location].filter(Boolean).join(' · ') || 'Participation'}</strong>
                <span>{entry.year} · Historique importé</span></li>)}
            </ul>
          </details> : <><h3>Participations et postes</h3><p>Aucune participation enregistrée.</p></>}
        </section>}
      </div>
      <footer ref={footerRef} className="join-footer volunteer-profile-footer">
        {error && <p className="org-error" role="alert">{error}</p>}
        <div className="org-form-actions volunteer-profile-actions">
          <button type="button" disabled={busy} onClick={requestClose}>Annuler</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        </div>
      </footer>
    </form>
  </Modal>
  {prompt && <Modal title={prompt.discard ? 'Abandonner la saisie ?' : 'Fiche déjà présente'} className="volunteer-confirm" onClose={() => setPrompt(null)}>
    {prompt.discard ? <>
      <p>Les modifications non enregistrées seront perdues.</p>
      <button type="button" className="primary-button" onClick={() => setPrompt(null)}>Continuer la saisie</button>
      <button type="button" onClick={onClose}>Abandonner</button>
    </> : <>
      <p>Ce nom et cette adresse e-mail figurent déjà dans l’annuaire. Choisissez une fiche ou confirmez qu’il s’agit d’une autre personne.</p>
      {prompt.matches.map(person => <button type="button" key={person.id} className="primary-button" onClick={() => useExisting(person)}>
        Utiliser cette fiche · {volunteerName(person)} · {volunteerContext(state, person, editionId)}
      </button>)}
      <button type="button" onClick={() => setPrompt(null)}>Revenir à la saisie</button>
      <button type="button" onClick={save}>Créer une autre personne</button>
    </>}
  </Modal>}
  </>;
}
