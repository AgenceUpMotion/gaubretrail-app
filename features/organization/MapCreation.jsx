import React, { useState } from 'react';
import { label, uid } from '../../domain.js';
import { isPhotographer, photographerPoints } from '../../map/search.mjs';

const choices = [
  ['posts', 'benevole', 'Créer une fiche de poste', 'Bénévoles, horaires et consignes'],
  ['mapElements', 'parking', 'Ajouter un point de terrain', 'Départ, parking, secours, accès…'],
  ['providers', 'camera', 'Ajouter un photographe', 'Nouveau ou déjà enregistré'],
];

export function MapCreationMenu({ onChoose }) {
  return choices.map(([key, icon, title, description]) => (
    <button key={key} type="button" onClick={() => onChoose(key)} aria-label={title}>
      <img src={`/assets/kelpost-map/${icon}.svg`} alt="" />
      <span>{title}<small>{description}</small></span>
    </button>
  ));
}

function addPhotoLocation(state, providerId, company, point) {
  let provider = state.providers.find(item => item.id === providerId);
  if (providerId && !provider) throw Error('Ce photographe est introuvable.');
  if (!provider) {
    if (!company) throw Error('Indiquez le nom du photographe.');
    let type = state.providerTypes.find(item => isPhotographer({ typeId: item.id }, item));
    if (!type) {
      type = { id: 'photographer', name: 'Photographe' };
      state.providerTypes.push(type);
    }
    provider = { id: uid(), typeId: type.id, company };
    state.providers.push(provider);
  }
  const points = photographerPoints(provider);
  if (points.some(p => p.lat === point.lat && p.lng === point.lng))
    throw Error('Ce photographe est déjà placé à cet endroit.');
  // Older providers store their only location directly on the contact.
  if (!provider.mapPoints?.length) {
    provider.mapPoints = points.map(({ lat, lng }) => ({ id: uid(), lat, lng }));
  }
  provider.mapPoints.push(point);
}

export function MapPhotographerForm({ state, position, save, close }) {
  const [providerId, setProviderId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const photographers = state.providers.filter(provider =>
    isPhotographer(provider, state.providerTypes.find(type => type.id === provider.typeId)),
  ).sort((a, b) => label(a).localeCompare(label(b), 'fr'));

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const point = { id: uid(), ...position, label: data.get('pointName').trim() };
    setBusy(true);
    setError('');
    try {
      await save(next => addPhotoLocation(next, providerId, data.get('company')?.trim(), point));
      close();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  return (
    <form id="entityForm" className="org-form" aria-busy={busy} onSubmit={submit}>
      <h2 id="photoLocationTitle">Ajouter un photographe</h2>
      <p>Les emplacements du photographe sont communs aux éditions.</p>
      {photographers.length > 0 && (
        <label>
          Photographe
          <select value={providerId} disabled={busy} onChange={event => setProviderId(event.target.value)}>
            <option value="">Nouveau photographe</option>
            {photographers.map(p => <option key={p.id} value={p.id}>{label(p)}</option>)}
          </select>
        </label>
      )}
      {!providerId && <label>Nom ou société<input name="company" required /></label>}
      <label>Nom de l’emplacement<input name="pointName" placeholder="Ex. Virage du moulin" /></label>
      <p>GPS · {position.lat.toFixed(6)}, {position.lng.toFixed(6)}</p>
      {error && <p className="org-error" role="alert">{error}</p>}
      <div className="org-form-actions">
        <button type="button" disabled={busy} onClick={close}>Annuler</button>
        <button type="submit" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
      </div>
    </form>
  );
}
