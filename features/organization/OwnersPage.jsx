import React, { useState } from 'react';
import { label, normalize, scoped } from '../../domain.js';
import { exportContacts, prepareContactImport } from '../../contacts.js';
import { downloadFile } from '../../lib/download.mjs';
import Modal from '../../components/ui/Modal';
import { ownerForEdition, updateFollowUp } from '../../lib/owner-followup.mjs';
import { ownerFields } from './page-model.mjs';
import { PageFeedback, Search, Select, Sort, usePageAction } from './PagePrimitives';
import { FilterBar, EmptyList, RowButton, WorkActions, HeaderButton } from './WorkList';

function ContactTransfer({ state, api, action, editionId }) {
  const [preview, setPreview] = useState(null);
  const save = (format) => {
    const rows = state.owners.map((owner) => {
      const row = ownerForEdition(owner, editionId);
      delete row.editionDetails;
      return { ...row, followUpEditionId: editionId };
    });
    downloadFile(
      `owners-${editionId}.${format}`,
      exportContacts(rows, 'owners', format),
      format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
    );
  };
  return (
    <div className="contact-tools">
      <span>Contacts et suivi de l’édition active</span>
      <button onClick={() => save('csv')}>Exporter CSV</button>
      <button onClick={() => save('json')}>Exporter JSON</button>
      <label className="file-button">
        Importer CSV / JSON
        <input
          type="file"
          accept=".csv,.json"
          aria-label="Importer cet annuaire"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file)
              action.run(async () => {
                if (file.size > 10 * 1024 * 1024) throw Error('Fichier trop volumineux (10 Mo maximum).');
                setPreview({
                  ...prepareContactImport(await file.text(), file.name, 'owners', state, editionId),
                  base: state,
                });
              });
          }}
        />
      </label>
      {preview && (
        <Modal title="Vérifier l’import" busy={action.busy} onClose={() => setPreview(null)}>
          <div className="import-totals">
            <strong>{preview.added} nouvelles fiches</strong>
            <strong>{preview.updated} mises à jour</strong>
          </div>
          <p>Aucune fiche n’est supprimée.</p>
          {preview.warnings.map((warning, index) => (
            <p key={index}>{warning}</p>
          ))}
          <PageFeedback action={action} />
          <button
            disabled={action.busy}
            onClick={() =>
              action.run(async () => {
                if (api.getState() !== preview.base)
                  throw Error('Les données ont changé. Sélectionnez à nouveau le fichier.');
                await api.save(preview.next);
                setPreview(null);
              })
            }
          >
            Valider l’import
          </button>
        </Modal>
      )}
    </div>
  );
}

const agreement = (item) => item.agreementStatus || 'to_contact';
const agreementOptions = Object.entries(ownerFields.agreementStatus[1]);

export default function OwnersPage({ state, editionId, api, onNavigate, headingActions }) {
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState(''),
    [sort, setSort] = useState('asc'),
    [scope, setScope] = useState('');
  const action = usePageAction();
  const edition = state.editions.find((e) => e.id === editionId);
  const byOwner = new Map(),
    reusable = new Map();
  const editionNames = new Map(state.editions.map((e) => [e.id, e.name]));
  const currentIds = new Set(
    scoped(state, 'parcels', editionId)
      .map((p) => p.cadastralId)
      .filter(Boolean),
  );
  for (const parcel of state.parcels) {
    if (parcel.editionId === editionId || currentIds.has(parcel.cadastralId)) continue;
    if (!reusable.has(parcel.ownerId)) reusable.set(parcel.ownerId, new Map());
    reusable.get(parcel.ownerId).set(parcel.cadastralId || parcel.id, parcel);
  }
  for (const parcel of scoped(state, 'parcels', editionId)) {
    if (!byOwner.has(parcel.ownerId)) byOwner.set(parcel.ownerId, []);
    byOwner.get(parcel.ownerId).push(parcel);
  }
  const members = state.volunteers
    .filter((person) => person.active && person.organizationMember)
    .sort((a, b) => label(a).localeCompare(label(b), 'fr'));
  const people = new Map(state.volunteers.map((v) => [v.id, v]));
  const courses = new Map(scoped(state, 'courses', editionId).map((c) => [c.id, c.name]));
  const courseNames = (p) =>
    (p.courseIds || [])
      .map((id) => courses.get(id))
      .filter(Boolean)
      .join(', ');
  const contacts = new Map(state.owners.map((owner) => [owner.id, owner]));
  const base = state.owners
    .map((owner) => ownerForEdition(owner, editionId))
    .filter((o) => {
      const parcels = byOwner.get(o.id) || [];
      if (
        (scope === 'linked' && !parcels.length) ||
        (scope === 'missing' && parcels.length) ||
        (scope === 'unassigned' && o.referentId) ||
        (scope === 'thanks' && o.thankedStatus === 'done')
      )
        return false;
      const text = [
        label(o),
        o.lastName + ' ' + (o.firstName || ''),
        o.email,
        o.phone,
        o.notes,
        label(people.get(o.referentId)),
        ...parcels.flatMap((p) => [p.name, p.cadastralId, p.kind, courseNames(p)]),
        ...Array.from(reusable.get(o.id)?.values() || []).flatMap((p) => [p.name, p.cadastralId]),
      ].join(' ');
      return normalize(text).includes(normalize(query.trim()));
    });
  const rows = base
    .filter((o) => !filter || agreement(o) === filter)
    .sort(
      (a, b) =>
        (a.lastName.localeCompare(b.lastName, 'fr') || label(a).localeCompare(label(b), 'fr')) *
        (sort === 'asc' ? 1 : -1),
    );
  function field(o, key) {
    const [title, values, fallback] = ownerFields[key] || ['Référent', null, ''];
    const assigned = people.get(o.referentId);
    const options = values
      ? Object.entries(values)
      : [['', 'Non attribué'], ...members.map((v) => [v.id, label(v)])];
    if (!values && assigned && !members.includes(assigned)) options.push([assigned.id, label(assigned)]);
    return (
      <label>
        <span>{title}</span>
        <Select
          aria-label={title + ' de ' + label(o)}
          data-owner-id={o.id}
          data-owner-field={key}
          data-tone={key === 'agreementStatus' ? agreement(o) : undefined}
          disabled={action.busy}
          value={o[key] || fallback}
          options={options}
          onChange={(value) =>
            action.run(() =>
              api.mutate((next) => {
                const owner = next.owners.find((owner) => owner.id === o.id);
                if (key === 'landRole') owner.landRole = value;
                else updateFollowUp(owner, editionId, { [key]: value });
              }),
            )
          }
        />
      </label>
    );
  }
  return (
    <section data-react-feature="owners" className="work-list">
      <WorkActions target={headingActions}>
        <HeaderButton icon="layers" onClick={() => onNavigate('parcels')}>
          Voir les parcelles
        </HeaderButton>
        <HeaderButton icon="plus" primary id="orgAdd" onClick={() => api.edit('owners')}>
          Ajouter un contact
        </HeaderButton>
      </WorkActions>
      <div className="work-tools">
        <p>
          Annuaire commun à l’association · Accords et parcelles de l’édition <strong>{edition.name}</strong>
        </p>
        <details className="work-transfer">
          <summary>Importer ou exporter les contacts</summary>
          <ContactTransfer {...{ state, api, action, editionId }} />
        </details>
      </div>
      <PageFeedback action={action} />
      <div className="work-panel">
        <div className="work-tools">
          <Search placeholder="Nom, téléphone, parcelle, parcours…" value={query} onChange={setQuery} />
          <Select
            aria-label="Filtrer les contacts"
            value={scope}
            onChange={setScope}
            options={[
              ['', 'Tous les contacts'],
              ['linked', 'Avec parcelle'],
              ['missing', 'Sans parcelle'],
              ['unassigned', 'Sans référent'],
              ['thanks', 'À remercier'],
            ]}
          />
          <Sort value={sort} onChange={setSort} />
        </div>
        <FilterBar
          label="Accord de passage"
          value={filter}
          onChange={setFilter}
          options={[
            ['', 'Tous', base.length],
            ...agreementOptions.map(([id, text]) => [
              id,
              text,
              base.filter((o) => agreement(o) === id).length,
            ]),
          ]}
        />
        {rows.map((o) => {
          const parcels = byOwner.get(o.id) || [];
          const contact = contacts.get(o.id);
          const history = state.editions.filter((e) => e.id !== editionId && contact.editionDetails?.[e.id]);
          const legacy =
            contact.agreementStatus === 'approved' ||
            contact.agreementStatus === 'pending' ||
            contact.thankedStatus === 'done' ||
            contact.referentId;
          return (
            <article className="work-entry" key={o.id}>
              <div className="work-row">
                <div className="work-title">
                  <button className="work-name" data-edit={o.id} onClick={() => api.edit('owners', contact)}>
                    {label(o)}
                  </button>
                  <small>
                    {ownerFields.landRole[1][o.landRole || 'owner']} · {parcels.length} parcelle
                    {parcels.length > 1 ? 's' : ''}
                  </small>
                  {o.phone && <a href={'tel:' + o.phone}>{o.phone}</a>}
                  {o.email && <a href={'mailto:' + o.email}>{o.email}</a>}
                </div>
                {field(o, 'agreementStatus')}
                {field(o, 'referentId')}
                <RowButton
                  icon="edit"
                  label={'Modifier ' + label(o)}
                  onClick={() => api.edit('owners', contact)}
                />
              </div>
              <details>
                <summary>
                  Parcelles et suivi de {label(o)}{' '}
                  {legacy && !contact.editionDetails?.[editionId] && '· Ancien suivi à vérifier'}
                </summary>
                <div className="work-extra">
                  <div className="work-tools">
                    {field(o, 'landRole')}
                    {field(o, 'thankedStatus')}
                    <button onClick={() => action.run(() => api.pickParcel(o.id))}>
                      Choisir au cadastre
                    </button>
                    <button onClick={() => action.run(() => api.drawParcel(o.id))}>
                      Dessiner une parcelle
                    </button>
                  </div>
                  {legacy && (
                    <div className="work-tools">
                      <p>
                        Ancien suivi sans édition · {ownerFields.agreementStatus[1][agreement(contact)]} ·
                        Remerciement {ownerFields.thankedStatus[1][contact.thankedStatus || 'todo']}{' '}
                        {contact.referentId && '· ' + label(people.get(contact.referentId))}
                      </p>
                      {!contact.editionDetails?.[editionId] && (
                        <button
                          disabled={action.busy}
                          onClick={() => {
                            if (confirm('Confirmer que ce suivi concerne ' + edition.name + ' ?'))
                              action.run(() =>
                                api.mutate((next) =>
                                  updateFollowUp(
                                    next.owners.find((v) => v.id === o.id),
                                    editionId,
                                    contact,
                                  ),
                                ),
                              );
                          }}
                        >
                          Rattacher à cette édition
                        </button>
                      )}
                    </div>
                  )}
                  {history.map((e) => {
                    const previous = contact.editionDetails[e.id];
                    return (
                      <p key={e.id}>
                        {e.name} · {ownerFields.agreementStatus[1][agreement(previous)]} · Remerciement{' '}
                        {ownerFields.thankedStatus[1][previous.thankedStatus || 'todo']}{' '}
                        {previous.referentId && '· ' + label(people.get(previous.referentId))}
                      </p>
                    );
                  })}
                  {o.notes && <p>{o.notes}</p>}
                  {!parcels.length && <p>Aucune parcelle pour cette édition.</p>}
                  {parcels.map((p) => (
                    <div className="work-tools" key={p.id}>
                      <div className="work-title">
                        <strong>{p.name}</strong>
                        <small>
                          {[p.cadastralId !== p.name && p.cadastralId, p.kind, courseNames(p)]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </div>
                      {p.geometry && (
                        <button onClick={() => action.run(() => api.map(p, 'parcels'))}>Carte</button>
                      )}
                      <button onClick={() => api.edit('parcels', p)}>Modifier la parcelle</button>
                    </div>
                  ))}
                  {reusable.has(o.id) && (
                    <details>
                      <summary>Reprendre une parcelle d’une autre édition</summary>
                      {Array.from(reusable.get(o.id).values()).map((p) => (
                        <div key={p.id} className="work-tools">
                          <p>
                            {p.name} · {editionNames.get(p.editionId)}
                          </p>
                          <button
                            onClick={() =>
                              api.edit('parcels', {
                                name: p.name,
                                ownerId: o.id,
                                cadastralId: p.cadastralId,
                                kind: p.kind,
                                geometry: p.geometry,
                                courseIds: [],
                              })
                            }
                          >
                            Reprendre et vérifier
                          </button>
                        </div>
                      ))}
                    </details>
                  )}
                  <button
                    className="work-remove"
                    disabled={action.busy}
                    onClick={() =>
                      action.run(async () => {
                        if (state.parcels.some((p) => p.ownerId === o.id))
                          throw Error(
                            'Réattribuez les parcelles de ce contact dans chaque édition avant de le supprimer.',
                          );
                        if (confirm('Supprimer la fiche de ' + label(o) + ' pour toutes les éditions ?'))
                          await api.mutate((next) => {
                            next.owners = next.owners.filter((v) => v.id !== o.id);
                          });
                      })
                    }
                  >
                    Supprimer le contact
                  </button>
                </div>
              </details>
            </article>
          );
        })}
        {!rows.length && (
          <EmptyList
            filtered={!!state.owners.length}
            reset={() => {
              setFilter('');
              setQuery('');
              setScope('');
            }}
          >
            <strong>Aucun propriétaire enregistré</strong>Ajoutez un contact ou importez votre annuaire pour
            commencer.
          </EmptyList>
        )}
      </div>
    </section>
  );
}
