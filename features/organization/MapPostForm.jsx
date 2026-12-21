import React, { useState } from 'react';
import ActionIcon from '../../components/ui/ActionIcon';
import { MapCourses, MapFormFooter, MapFormHeader, MapPosition } from './MapCreation';
import { equipmentGroup, postTypes } from './page-model.mjs';

function PostEquipment({ record, equipmentTypes }) {
  const saved = new Map((record.equipmentNeeds || []).map(need => [need.typeId, need.quantity]));
  const [selected, setSelected] = useState(() => new Set(saved.keys()));
  const items = equipmentTypes
    .filter(item => equipmentGroup(item) === 'Commissaire' || saved.has(item.id))
    .sort((a, b) => String(a.name || '').localeCompare(b.name || '', 'fr', { numeric: true }));

  return <details className="post-form-options" open={Boolean(record.equipmentNeeded)}>
    <summary>
      <ActionIcon name="box" />Matériel nécessaire
      {selected.size > 0 && <span>{selected.size}</span>}
      <ActionIcon name="down" />
    </summary>
    <div>
      {record.equipmentNeeded && <p className="legacy-equipment">Ancienne saisie · {record.equipmentNeeded}</p>}
      {!items.length && <p>Ajoutez du matériel au groupe Commissaire dans Logistique → Matériel.</p>}
      {items.map(item => {
        const checked = selected.has(item.id);
        const group = equipmentGroup(item);
        return <div key={item.id} className="post-form-equipment">
          <label>
            <input type="checkbox" name="equipmentNeeds" value={item.id} checked={checked}
              onChange={event => {
                const next = new Set(selected);
                if (event.target.checked) next.add(item.id);
                else next.delete(item.id);
                setSelected(next);
              }} />
            <span>{item.name}
              <small>{group !== 'Commissaire' && group + ' · '}Stock disponible · {item.availableQuantity ?? 0}</small>
            </span>
          </label>
          <input name={'equipmentNeedsQuantity:' + item.id} type="number" min="1" step="1"
            defaultValue={saved.get(item.id) ?? 1} disabled={!checked} required={checked}
            aria-label={'Quantité nécessaire de ' + item.name} />
        </div>;
      })}
    </div>
  </details>;
}

function PostSchedule({ record }) {
  const slots = record.timeSlots;
  const start = slots?.[0]?.[0] || record.start;
  const end = slots?.at(-1)?.[1] || record.end;
  return <fieldset className="post-form-schedule">
    <legend><ActionIcon name="clock" />Horaires estimés</legend>
    <div className="post-form-grid">
      <label>Date de début<input name="date" type="date" defaultValue={record.date} /></label>
      <label>Début<input name="start" type="time" defaultValue={start} /></label>
      <label>Date de fin si différente<input name="endDate" type="date" defaultValue={record.endDate} /></label>
      <label>Fin<input name="end" type="time" defaultValue={end} /></label>
    </div>
    {slots?.length > 1 && <p>
      Créneaux actuels · {slots.map(([from, to]) => from + '–' + to).join(' / ')}.
      Modifier les heures les remplacera par un seul créneau.
    </p>}
  </fieldset>;
}

export default function MapPostForm({ record, edition, courses, equipmentTypes, submit, close, pickCoordinates }) {
  const [busy, setBusy] = useState(false);
  const types = record.postType && !postTypes.includes(record.postType) ? [record.postType, ...postTypes] : postTypes;
  return (
    <form id="entityForm" className="org-form map-form" aria-busy={busy} onSubmit={event => submit(event, setBusy)}>
      <MapFormHeader id="mapPostTitle" icon="users" title={record.id ? 'Modifier la fiche de poste' : 'Ajouter une fiche de poste'}
        edition={edition} close={close} busy={busy} />
      <div className="map-form-body">
        <div className="post-form-grid post-form-identity">
          <label>Numéro *
            <input name="number" required pattern=".*\S.*" defaultValue={record.number} placeholder="Ex. C-12" />
          </label>
          <label>Nom du poste *
            <input name="name" required pattern=".*\S.*" defaultValue={record.name} placeholder="Ex. Pont du moulin" />
          </label>
          <label>Type de poste *
            <select name="postType" required defaultValue={record.postType}>
              {types.map(type => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label>Effectif requis *
            <input name="required" type="number" min="1" step="1" required defaultValue={record.required} />
          </label>
        </div>
        <MapPosition record={record} busy={busy} pickCoordinates={pickCoordinates} />
        <MapCourses courses={courses} record={record} />
        <PostSchedule record={record} />
        <label>Consignes pour les bénévoles
          <textarea name="instructions" rows="2" defaultValue={record.instructions} placeholder="Mission, accès, points de vigilance…" />
        </label>
        <PostEquipment record={record} equipmentTypes={equipmentTypes} />
        <details className="post-form-options" open={Boolean(record.publicContactName || record.publicContactPhone)}>
          <summary><ActionIcon name="phone" />Référent du poste<ActionIcon name="down" /></summary>
          <div>
            <p>Renseignez ces coordonnées avec l’accord du référent. Elles seront communiquées aux bénévoles affectés.</p>
            <div className="post-form-grid">
              <label>Nom du référent<input name="publicContactName" maxLength={200} defaultValue={record.publicContactName} /></label>
              <label>Téléphone<input name="publicContactPhone" type="tel" maxLength={200} defaultValue={record.publicContactPhone} /></label>
            </div>
          </div>
        </details>
        <label className="org-check map-form-visibility">
          <input type="checkbox" name="publicVisible" defaultChecked={record.publicVisible} />
          Afficher le poste publiquement
        </label>
      </div>
      <MapFormFooter close={close} busy={busy} />
    </form>
  );
}
