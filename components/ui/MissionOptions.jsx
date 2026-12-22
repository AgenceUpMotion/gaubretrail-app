import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { canonicalMissionType, validateMissionTypes } from '../../domain.js';
import Modal from './Modal';

export function MissionOptions({ types, selected, onChange }) {
  return <div className="join-mission-options">
    {types.map(type => <label key={type}>
      <input type="checkbox" checked={selected.includes(type)}
        onChange={event => onChange(event.target.checked ? [...selected, type] : selected.filter(item => item !== type))}/>
      <span>{type}</span>
    </label>)}
  </div>;
}

export function AddMission({ types, onAdd, forVolunteer = false }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  function submit(event) {
    event.preventDefault();
    event.stopPropagation();
    const type = canonicalMissionType(event.currentTarget.elements.mission.value.trim().replace(/\s+/g, ' '));
    try { validateMissionTypes([...types, type]); }
    catch (failure) { setError(failure.message); return; }
    onAdd(type);
    setOpen(false);
  }
  return <>
    <button className="mission-add" type="button" onClick={() => { setOpen(true); setError(''); }}>+ Ajouter une mission</button>
    {open && createPortal(<Modal title="Ajouter une mission" className="mission-add-dialog" onClose={() => setOpen(false)}>
      <form className="org-form" onSubmit={submit}>
        <label>Nom de la mission<input name="mission" required maxLength={100} placeholder="Ex. Accueil des coureurs"
          onChange={() => setError('')}/></label>
        <p>{forVolunteer ? 'La mission sera cochée pour ce bénévole. ' : ''}Après enregistrement, elle sera proposée sur le formulaire public de toutes les éditions de l’association.</p>
        {error && <p role="alert">{error}</p>}
        <div className="mission-add-actions">
          <button type="button" onClick={() => setOpen(false)}>Annuler</button>
          <button type="submit">Ajouter</button>
        </div>
      </form>
    </Modal>, document.body)}
  </>;
}
