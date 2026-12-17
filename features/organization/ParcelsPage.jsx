import React, { useState } from 'react';
import { label, normalize, scoped } from '../../domain.js';
import { ownerForEdition } from '../../lib/owner-followup.mjs';
import { ownerFields } from './page-model.mjs';
import { PageFeedback, Search, Sort, usePageAction } from './PagePrimitives';
import { EmptyList, HeaderButton, RowButton, WorkActions } from './WorkList';

export default function ParcelsPage({ state, editionId, api, onNavigate, headingActions }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('asc');
  const action = usePageAction();
  const owners = new Map(state.owners.map((owner) => [owner.id, ownerForEdition(owner, editionId)]));
  const parcels = scoped(state, 'parcels', editionId);
  const title = (p) => p.name || p.cadastralId || 'Parcelle sans référence';
  const search = normalize(query.trim());
  const rows = parcels
    .filter((p) =>
      normalize([p.name, p.cadastralId, p.kind, label(owners.get(p.ownerId))].join(' ')).includes(search),
    )
    .sort((a, b) => title(a).localeCompare(title(b), 'fr', { numeric: true }) * (sort === 'asc' ? 1 : -1));

  function remove(parcel) {
    if (!confirm('Supprimer la parcelle « ' + title(parcel) + ' » de cette édition ?')) return;
    action.run(() =>
      api.mutate((next) => {
        next.parcels = next.parcels.filter((p) => p.id !== parcel.id);
      }),
    );
  }

  return (
    <section data-react-feature="parcels" className="work-list">
      <WorkActions target={headingActions}>
        <HeaderButton icon="users" onClick={() => onNavigate('owners')}>
          Propriétaires
        </HeaderButton>
        <HeaderButton
          icon="edit"
          id="drawParcel"
          disabled={action.busy}
          onClick={() => action.run(() => api.drawParcel())}
        >
          Dessiner une parcelle
        </HeaderButton>
        <HeaderButton
          icon="map"
          primary
          id="orgAdd"
          disabled={action.busy}
          onClick={() => action.run(() => api.pickParcel())}
        >
          Choisir au cadastre
        </HeaderButton>
      </WorkActions>
      <PageFeedback action={action} />
      <div className="work-tools">
        <p>
          <strong>{state.editions.find((e) => e.id === editionId)?.name}</strong> · {rows.length} parcelle
          {rows.length > 1 ? 's' : ''}
        </p>
      </div>
      <div className="work-panel" id="orgRows">
        <div className="work-tools">
          <Search value={query} onChange={setQuery} placeholder="Référence, parcelle, propriétaire…" />
          <Sort value={sort} onChange={setSort} />
        </div>
        {rows.map((p) => {
          const owner = owners.get(p.ownerId);
          const status = owner?.agreementStatus || 'to_contact';
          return (
            <article className="work-entry work-row work-parcel" key={p.id}>
              <div className="work-title">
                <button className="work-name" data-edit={p.id} onClick={() => api.edit('parcels', p)}>
                  {title(p)}
                </button>
                <small>
                  {[p.cadastralId !== title(p) && p.cadastralId, p.kind].filter(Boolean).join(' · ')}
                </small>
              </div>
              <div className="work-title">
                <small>Contact</small>
                <span>{label(owner)}</span>
              </div>
              <div className="work-state" data-tone={status}>
                <span>{ownerFields.agreementStatus[1][status]}</span>
              </div>
              <div className="work-actions">
                {p.geometry && (
                  <RowButton
                    icon="map"
                    label={'Voir ' + title(p) + ' sur la carte'}
                    onClick={() => action.run(() => api.map(p, 'parcels'))}
                  />
                )}
                <RowButton
                  icon="edit"
                  label={'Modifier ' + title(p)}
                  onClick={() => api.edit('parcels', p)}
                />
                <RowButton
                  icon="delete"
                  label={'Supprimer ' + title(p)}
                  data-delete={p.id}
                  disabled={action.busy}
                  onClick={() => remove(p)}
                />
              </div>
            </article>
          );
        })}
        {!rows.length && (
          <EmptyList filtered={!!parcels.length} reset={() => setQuery('')}>
            <strong>Aucune parcelle pour cette édition</strong>
            {state.owners.length
              ? 'Choisissez une parcelle au cadastre ou dessinez ses limites.'
              : 'Ajoutez d’abord un contact dans Propriétaires.'}
          </EmptyList>
        )}
      </div>
    </section>
  );
}
