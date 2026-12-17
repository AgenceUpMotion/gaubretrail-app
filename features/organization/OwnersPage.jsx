import React, { useState } from 'react';
import { label, normalize, scoped } from '../../domain.js';
import { exportContacts, prepareContactImport } from '../../contacts.js';
import { downloadFile } from '../../lib/download.mjs';
import { MetricCard } from './overview/Primitives';
import Modal from '../../components/ui/Modal';
import { ownerForEdition, updateFollowUp } from '../../lib/owner-followup.mjs';
import { ownerFields } from './page-model.mjs';
import { PageFeedback, Search, Select, Sort, usePageAction } from './PagePrimitives';
import { Notice, EmptyList, WorkActions, HeaderButton } from './WorkList';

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

export default function OwnersPage({ state, editionId, api, headingActions }) {
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState(''),
    [sort, setSort] = useState('asc'),
    [scope, setScope] = useState('');
  const action = usePageAction();
  const edition = state.editions.find((e) => e.id === editionId);
  const byOwner = new Map(),
    reusable = new Map();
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
  const people = new Map(state.volunteers.map((v) => [v.id, v]));
  const courses = new Map(scoped(state, 'courses', editionId).map((c) => [c.id, c.name]));
  const courseNames = (p) =>
    (p.courseIds || [])
      .map((id) => courses.get(id))
      .filter(Boolean)
      .join(', ');
  const contacts = new Map(state.owners.map((owner) => [owner.id, owner]));
  const owners = state.owners.map((owner) => ownerForEdition(owner, editionId));
  const approved = owners.filter((o) => agreement(o) === 'approved').length;
  const pending = owners.filter((o) => agreement(o) === 'pending').length;
  const base = owners.filter((o) => {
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
      ...parcels.flatMap((p) => [p.name, p.cadastralId, p.kind, p.notes, courseNames(p)]),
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
  function agreementField(o) {
    return (
      <Select
        aria-label={'Accord de ' + label(o)}
        data-owner-id={o.id}
        data-owner-field="agreementStatus"
        data-tone={agreement(o)}
        disabled={action.busy}
        value={agreement(o)}
        options={agreementOptions}
        onChange={(value) =>
          action.run(() =>
            api.mutate((next) => updateFollowUp(next.owners.find((owner) => owner.id === o.id), editionId, { agreementStatus: value })),
          )
        }
      />
    );
  }
  return (
    <section data-react-feature="owners" className="work-list kelpost-overview">
      <WorkActions target={headingActions}>
        <HeaderButton icon="map" disabled={action.busy} onClick={() => action.run(() => api.pickParcel())}>
          Associer une parcelle
        </HeaderButton>
        <HeaderButton icon="plus" primary id="orgAdd" onClick={() => api.edit('owners')}>
          Ajouter un propriétaire
        </HeaderButton>
      </WorkActions>
      <div className="work-metrics">
        <MetricCard
          title="Accords obtenus"
          value={approved}
          description="À conserver"
          icon="shield"
          color="mint"
        />
        <MetricCard title="En attente" value={pending} description="À relancer" icon="clock" color="yellow" />
        <MetricCard
          title="À contacter / refus"
          value={owners.length - approved - pending}
          description="À traiter"
          icon="alert"
          color="pink"
        />
      </div>
      <PageFeedback action={action} />
      <div className="kp-card work-directory">
        <div className="work-tools">
          <div className="work-title">
            <h2>Parcelles et interlocuteurs</h2>
            <small>Données réservées aux organisateurs · {edition.name}</small>
          </div>
          <Search placeholder="Nom, parcelle, parcours…" value={query} onChange={setQuery} />
          <details className="work-transfer">
            <summary>Filtres et import / export{(scope || filter) && ' •'}</summary>
            <div className="work-extra">
              <div className="work-tools">
                <Select
                  aria-label="Filtrer les accords"
                  value={filter}
                  onChange={setFilter}
                  options={[['', 'Tous les accords'], ...agreementOptions]}
                />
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

              <ContactTransfer {...{ state, api, action, editionId }} />
            </div>
          </details>
        </div>
        <table className="work-table">
          <thead>
            <tr>
              {['Lieu / parcelle', 'Contact', 'Parcours', 'Accord', 'Action'].map((t) => (
                <th key={t} scope="col">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const parcels = byOwner.get(o.id) || [];
              const contact = contacts.get(o.id);
              const legacy =
                agreement(contact) !== 'to_contact' || contact.thankedStatus === 'done' || contact.referentId;

              const previous = !parcels.length && reusable.has(o.id);
              return (
                <tr key={o.id}>
                    <td data-label="Lieu / parcelle">
                      {parcels.map((p) => (
                        <div key={p.id} className="work-title">
                          <button
                            className="work-name"
                            data-edit={p.id}
                            onClick={() => api.edit('parcels', p)}
                          >
                            {p.name || p.cadastralId}
                          </button>
                          <small>
                            {[p.cadastralId !== p.name && p.cadastralId, p.notes || p.kind]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </div>
                      ))}
                      {!parcels.length && (
                        <span className="kp-muted">
                          {previous ? 'Parcelle à reprendre' : 'Sans parcelle'}
                        </span>
                      )}
                    </td>
                    <td data-label="Contact">
                      <div className="work-title">
                        <button
                          className="work-name"
                          data-edit={o.id}
                          onClick={() => api.edit('owners', contact)}
                        >
                          {label(o)}
                        </button>
                        {o.email && <a href={'mailto:' + o.email}>{o.email}</a>}
                        {o.phone && <a href={'tel:' + o.phone}>{o.phone}</a>}
                        {legacy && !contact.editionDetails?.[editionId] && (
                          <small>Ancien suivi à vérifier</small>
                        )}
                      </div>
                    </td>
                    <td data-label="Parcours">
                      {[...new Set(parcels.flatMap((p) => p.courseIds || []))]
                        .map((id) => courses.get(id))
                        .filter(Boolean)
                        .join(' / ') || '—'}
                    </td>
                    <td data-label="Accord">{agreementField(o)}</td>
                    <td data-label="Action">
                      <div className="work-actions">
                        <HeaderButton
                          icon="edit"
                          aria-label={'Modifier ' + label(o)}
                          onClick={() => api.edit('owners', contact)}
                        >
                          Modifier
                        </HeaderButton>
                      </div>
                    </td>
                </tr>
              );
            })}
          </tbody>
        </table>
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
      <Notice icon="shield">
        Un accord enregistré n’est pas une autorisation juridique vérifiée. Conservez les justificatifs et
        vérifiez les démarches applicables à votre événement.
      </Notice>
    </section>
  );
}
