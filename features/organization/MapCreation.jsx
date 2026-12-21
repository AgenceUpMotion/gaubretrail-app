import React, { useState } from 'react';
import { label, uid } from '../../domain.js';
import ActionIcon from '../../components/ui/ActionIcon';
import { pictograms } from '../../map/pictograms.mjs';
import { courseColor } from '../../map/kilometers.mjs';
import { isPhotographer, photographerPoints, setPhotoLocations } from '../../lib/photographers.mjs';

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

export function MapFormHeader({ id, title, edition, close, busy, icon = 'pin' }) {
  return <header className="map-form-header">
    <span><ActionIcon name={icon} /></span>
    <div><small>{edition.name}</small><h2 id={id}>{title}</h2></div>
    <button type="button" aria-label="Fermer" disabled={busy} onClick={close}><ActionIcon name="x" /></button>
  </header>;
}

export function MapFormFooter({ close, busy, error }) {
  return <footer className="map-form-footer">
    <p id="entityError" className="org-error" role="alert">{error}</p>
    <div>
      <button type="button" id="entityCancel" disabled={busy} onClick={close}>Annuler</button>
      <button type="submit" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    </div>
  </footer>;
}

export function MapPosition({ record, busy, pickCoordinates, required = false }) {
  const positioned = record.lat != null && record.lng != null;
  return <div className="map-form-position">
    <label>Latitude{required && ' *'}
      <input name="lat" type="number" step="any" min="-90" max="90" required={required} defaultValue={record.lat} />
    </label>
    <label>Longitude{required && ' *'}
      <input name="lng" type="number" step="any" min="-180" max="180" required={required} defaultValue={record.lng} />
    </label>
    <button type="button" id="pickCoordinates" disabled={busy} onClick={pickCoordinates}>
      <ActionIcon name="map" />{positioned ? 'Déplacer sur la carte' : 'Choisir sur la carte'}
    </button>
  </div>;
}

export function MapCourses({ courses, record }) {
  if (!courses.length) return null;
  return <fieldset className="map-form-courses">
    <legend>Parcours concernés</legend>
    {courses.map(course => (
      <label key={course.id} className="org-check">
        <input type="checkbox" name="courseIds" value={course.id} defaultChecked={record.courseIds?.includes(course.id)} />
        <i style={{ backgroundColor: courseColor(course) }} />{course.name}
      </label>
    ))}
  </fieldset>;
}

const commonKinds = pictograms.filter(([id]) => ['depart', 'arrivee', 'parking', 'secours'].includes(id));

export function MapPointForm({ record, edition, courses, submit, close, pickCoordinates }) {
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState(record.kind || '');
  return (
    <form id="entityForm" className="org-form map-form" aria-busy={busy} onSubmit={event => submit(event, setBusy)}>
      <MapFormHeader id="mapPointTitle" title={record.id ? 'Modifier le point de terrain' : 'Ajouter un point de terrain'}
        edition={edition} close={close} busy={busy} />
      <div className="map-form-body">
        <label>Nom du point *
          <input name="name" required pattern=".*\S.*" defaultValue={record.name} placeholder="Ex. Parking du moulin" />
        </label>
        <div>
          <label>Type de point *
            <input name="kind" required pattern=".*\S.*" list="pointKinds" placeholder="Choisir ou saisir un type"
              value={kind} onChange={event => setKind(event.target.value)} />
          </label>
          <datalist id="pointKinds">
            {pictograms.map(([id, title]) => <option key={id} value={title} />)}
          </datalist>
          <div className="map-form-kinds">
            {commonKinds.map(([id, title]) => (
              <button key={id} type="button" aria-pressed={kind === title} onClick={() => setKind(title)}>
                <img src={`/assets/kelpost-map/${id}.svg`} alt="" />{title}
              </button>
            ))}
          </div>
        </div>
        <MapPosition record={record} busy={busy} pickCoordinates={pickCoordinates} required />
        <MapCourses courses={courses} record={record} />
        <label className="org-check map-form-visibility">
          <input type="checkbox" name="visible" defaultChecked={record.visible !== false} />
          Afficher publiquement sur la carte
        </label>
        <label><span><ActionIcon name="lock" />Commentaire privé</span>
          <textarea name="notes" rows="2" defaultValue={record.notes} placeholder="Note pour l’organisation" />
        </label>
      </div>
      <MapFormFooter close={close} busy={busy} />
    </form>
  );
}

function addPhotoLocation(state, providerId, company, point, editionId, active) {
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
  const points = photographerPoints(provider, editionId);
  if (points.some(p => p.lat === point.lat && p.lng === point.lng))
    throw Error('Ce photographe est déjà placé à cet endroit.');
  setPhotoLocations(provider, editionId, [...points, point], active);
}

export function MapPhotographerForm({ state, edition, position, save, close }) {
  const [providerId, setProviderId] = useState('');
  const [active, setActive] = useState(true);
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
      await save(next => addPhotoLocation(next, providerId, data.get('company')?.trim(), point, edition.id, active), active);
      close();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  return (
    <form id="entityForm" className="org-form map-form" aria-busy={busy} onSubmit={submit}>
      <MapFormHeader id="photoLocationTitle" title="Ajouter un photographe" edition={edition} close={close} busy={busy} />
      <div className="map-form-body">
        <p>Le contact est commun à toutes les éditions. Cet emplacement est réservé à {edition.name}.</p>
        {photographers.length > 0 && (
          <label>
            Photographe
            <select value={providerId} disabled={busy} onChange={event => {
              const provider = photographers.find(p => p.id === event.target.value);
              setProviderId(event.target.value);
              setActive(provider?.editionDetails?.[edition.id]?.active ?? true);
              setError('');
            }}>
              <option value="">Nouveau photographe</option>
              {photographers.map(p => <option key={p.id} value={p.id}>{label(p)}</option>)}
            </select>
          </label>
        )}
        {!providerId && <label>Nom ou société *<input name="company" required /></label>}
        <label>Nom de l’emplacement<input name="pointName" placeholder="Ex. Virage du moulin" /></label>
        <p className="map-form-gps"><ActionIcon name="map" />GPS · {position.lat.toFixed(6)}, {position.lng.toFixed(6)}</p>
        <label className="org-check map-form-visibility">
          <input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} />
          Actif pour {edition.name}
        </label>
        {!active && <p>Ses emplacements seront conservés et masqués sur la carte de cette édition.</p>}
      </div>
      <MapFormFooter close={close} busy={busy} error={error} />
    </form>
  );
}
