'use client';
import React, { useState } from 'react';
import Modal from '../../components/ui/Modal';
import AvailabilityEditor from '../../components/ui/AvailabilityEditor';
import { participationDetails } from '../../lib/participation.mjs';
import { normalize } from '../../domain.js';
import { assignmentHours, editionIds, saveVolunteer, volunteerName } from './model.mjs';

export default function VolunteerForm({ initial, state, editionId, onSave, onClose, getSnapshot, organizationMember = false, modalClassName }) {
  const [base] = useState(state);
  const [draft, setDraft] = useState(() => ({
    firstName: '', lastName: '', phone: '', email: '', notes: '', active: true, publicVisible: false,
    organizationMember,
    ...initial, ...(!organizationMember ? { editionIds: initial.id ? editionIds(state, initial) : [editionId] } : {}),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const update = (key, value) => setDraft(previous => ({ ...previous, [key]: value }));
  const terms = ['firstName', 'lastName', 'phone', 'email'].map(key => normalize(draft[key].trim())).filter(Boolean);
  const suggestions = !draft.id && terms.some(term => term.length >= 2)
    ? state.volunteers.filter(volunteer => terms.every(term => normalize(`${volunteer.firstName} ${volunteer.lastName} ${volunteer.phone || ''} ${volunteer.email || ''}`).includes(term))).slice(0, 6) : [];
  const assignments = state.assignments.filter(a => a.volunteerId === draft.id).sort((a, b) => b.date.localeCompare(a.date));
  const participation = participationDetails(draft, editionId);
  const updateParticipation = (key, value) => update('participations', { ...draft.participations, [editionId]: { ...participation, [key]: value } });
  const missionTypes = [...new Set(state.posts.filter(post => post.editionId === editionId).map(post => post.postType || 'Commissaire'))];

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      if (getSnapshot() !== base) throw Error('Les données ont changé pendant la saisie. Fermez cette fiche et ouvrez-la à nouveau.');
      await onSave(saveVolunteer(base, { ...draft, organizationMember }));
      onClose();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <Modal title={draft.id ? 'Modifier le bénévole' : 'Ajouter un bénévole'} onClose={onClose} busy={busy} className={modalClassName}>
    <form className="org-form" onSubmit={submit}>
      <p>Annuaire commun aux éditions. Les coordonnées et notes restent privées.</p>
      <fieldset disabled={busy} className="react-form-fields">
        <div className="org-form-grid">
          {[['firstName', 'Prénom', 'text'], ['lastName', 'Nom', 'text'], ['phone', 'Téléphone', 'tel'], ['email', 'Email', 'email']].map(([key, title, type]) =>
            <label key={key}>{title}{['firstName', 'lastName'].includes(key) ? ' *' : ''}
              <input name={key} type={type} required={['firstName', 'lastName'].includes(key)} maxLength={key === 'email' ? 200 : 100}
                value={draft[key]} onChange={event => update(key, event.target.value)} />
            </label>)}
          <label>Notes privées<textarea name="notes" rows={3} value={draft.notes} onChange={event => update('notes', event.target.value)}/></label>
          {[['active', organizationMember ? 'Actif dans l’équipe organisation' : 'Actif'], ['publicVisible', 'Le bénévole autorise la publication de son nom et de ses missions']].map(([key, title]) =>
            <label className="org-check" key={key}><input type="checkbox" name={key} checked={Boolean(draft[key])} onChange={event => update(key, event.target.checked)}/>{title}</label>)}
        </div>
        <label className="org-check"><input type="checkbox" disabled={!draft.publicVisible} checked={draft.publicVisible === true && (participation.publicVisible ?? !Object.values(draft.participations || {}).some(p => p.publicVisible !== undefined))} onChange={event => updateParticipation('publicVisible', event.target.checked)}/>Accord de publication pour cette édition</label>
        <AvailabilityEditor date={state.editions.find(e => e.id === editionId)?.date || ''} value={participation.availabilitySlots || []} onChange={slots => updateParticipation('availabilitySlots', slots)} disabled={busy}/>
        <fieldset><legend>Souhaits pour cette édition</legend>{missionTypes.map(type => <label className="org-check" key={type}><input type="checkbox" checked={(participation.missionTypes || []).includes(type)} onChange={event => updateParticipation('missionTypes', event.target.checked ? [...(participation.missionTypes || []), type] : (participation.missionTypes || []).filter(item => item !== type))}/>{type}</label>)}<label>Nom du binôme<input value={participation.friend?.name || ''} onChange={event => updateParticipation('friend', event.target.value ? { name: event.target.value } : null)}/></label></fieldset>
        {suggestions.length > 0 && <section className="volunteer-suggestions"><h3>Fiches déjà présentes dans l’annuaire</h3>
          {suggestions.map(volunteer => <button type="button" key={volunteer.id} onClick={() => setDraft({ ...volunteer, phone: volunteer.phone || '', email: volunteer.email || '', notes: volunteer.notes || '', ...(!organizationMember ? { editionIds: [...new Set([...editionIds(state, volunteer), editionId])] } : {}) })}>
            {volunteerName(volunteer)} · Utiliser cette fiche
          </button>)}
        </section>}
      </fieldset>
      {(participation.availability || participation.notes) && <section className="volunteer-application"><h3>Demande pour cette édition</h3><p>{participation.availability}</p><p>{participation.notes}</p></section>}
      {draft.id && <section><h3>Participations et postes</h3><ul>
        {assignments.map(assignment => <li key={assignment.id}>{state.editions.find(e => e.id === assignment.editionId)?.name} · {assignment.date} · {assignmentHours(assignment)} → {state.posts.find(p => p.id === assignment.postId)?.name}</li>)}
        {(draft.history || []).map((entry, index) => <li key={index}>{entry.year} · {entry.role} · {entry.location} (historique importé)</li>)}
        {!assignments.length && !draft.history?.length && <li>Aucune participation enregistrée.</li>}
      </ul></section>}
      {error && <p className="org-error" role="alert">{error}</p>}
      <div className="org-form-actions"><button type="button" disabled={busy} onClick={onClose}>Annuler</button><button type="submit" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></div>
    </form>
  </Modal>;
}
