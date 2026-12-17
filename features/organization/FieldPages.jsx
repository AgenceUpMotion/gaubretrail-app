import React, { useState } from 'react';
import { coordinates, label, normalize, scoped } from '../../domain.js';
import { supplyPlan } from '../race/model.mjs';
import ActionIcon from '../../components/ui/ActionIcon';
import { HeaderButton, Notice, WorkActions, EmptyList } from './WorkList';
import { StatusBadge } from './overview/Primitives';
import { nameOf, aidTeam } from './page-model.mjs';
import {
  EmptyRow,
  IconButton,
  Metrics,
  PageFeedback,
  Search,
  Select,
  Sort,
  Table,
  usePageAction,
} from './PagePrimitives';

function estimate(forecast, pattern, unit) {
  const rules = forecast.items.filter((rule) => rule.unit === unit && pattern.test(normalize(rule.name)));
  if (forecast.passages === null || !rules.length) return '—';
  const total = rules.reduce((sum, rule) => sum + rule.quantity, 0);
  return (unit === 'pièce' ? Math.ceil(Number(total.toFixed(8))) : total).toLocaleString('fr-FR', {
    maximumFractionDigits: 2,
  });
}

export function FieldPage({ state, editionId, view, api, onNavigate, headingActions }) {
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState(''),
    [sort, setSort] = useState('asc'),
    action = usePageAction();
  const all = scoped(state, view, editionId),
    aid = view === 'aidStations',
    plan = aid ? supplyPlan(state, editionId) : null;
  const courses = (item) => (item.courseIds || []).map((id) => nameOf(state, 'courses', id)).join(' · ');
  const items = all
    .filter(
      (item) =>
        (!filter ||
          {
            visible: item.visible !== false,
            hidden: item.visible === false,
            unlinked: !item.courseIds?.length,
            unpositioned: !coordinates(item),
          }[filter]) &&
        normalize(
          `${item.number || ''} ${item.name} ${item.kind || ''} ${item.information || ''} ${item.notes || ''} ${courses(item)}`,
        ).includes(normalize(query)),
    )
    .sort((a, b) => label(a).localeCompare(label(b), 'fr', { numeric: true }) * (sort === 'asc' ? 1 : -1));
  const controls = (item) => (
    <>
      <IconButton
        icon="map"
        className="map-action"
        data-field-map={item.id}
        aria-label={`Voir ${item.name} sur la carte`}
        disabled={!coordinates(item)}
        onClick={() => action.run(() => api.map(item, view))}
      />
      {!aid && (
        <IconButton
          icon="edit"
          className="edit-action"
          data-field-edit={item.id}
          aria-label={`Modifier ${item.name}`}
          onClick={() => api.edit(view, item)}
        />
      )}
      <IconButton
        icon="eye"
        className={`post-visibility-action ${item.visible !== false ? 'is-visible' : 'is-hidden'}`}
        data-field-visible={item.id}
        aria-label={`${item.visible !== false ? 'Masquer' : 'Afficher'} ${item.name}`}
        disabled={action.busy}
        onClick={() => action.run(() => api.toggleVisible(item, view))}
      />
      <IconButton
        icon="delete"
        className="delete-action"
        data-field-delete={item.id}
        aria-label={`Supprimer ${item.name}`}
        disabled={action.busy}
        onClick={() => action.run(() => api.deleteField(item, view))}
      />
    </>
  );
  const filters = (
    <div className="work-tools">
      <Search value={query} onChange={setQuery} placeholder="Nom, type, parcours ou commentaire…" />
      <Select
        id="orgFilter"
        aria-label="Filtrer"
        value={filter}
        onChange={setFilter}
        options={[
          ['', aid ? 'Tous les ravitaillements' : 'Tous les points'],
          ['visible', 'Visibles'],
          ['hidden', 'Masqués'],
          ['unlinked', 'Sans parcours'],
          ['unpositioned', 'Sans position'],
        ]}
      />
      <Sort value={sort} onChange={setSort} />
    </div>
  );
  return (
    <section data-react-feature={view} className={aid ? 'work-list kelpost-overview' : undefined}>
      <WorkActions target={headingActions}>
        <HeaderButton primary icon="plus" id="orgAdd" onClick={() => api.edit(view)}>
          {aid ? 'Ajouter un ravito' : 'Ajouter un point'}
        </HeaderButton>
        {aid && (
          <HeaderButton
            className="work-mint"
            icon="box"
            data-destination="supplies"
            onClick={() => onNavigate('supplies')}
          >
            Calcul des consommables
          </HeaderButton>
        )}
      </WorkActions>
      {!aid && (
        <Metrics
          className="field-overview"
          items={[
            [all.length, 'points cartographiques'],
            [all.filter((item) => item.visible !== false).length, 'visibles publiquement'],
            [all.filter(coordinates).length, 'positionnés'],
            [new Set(all.map((item) => item.kind).filter(Boolean)).size, 'types de point'],
          ]}
        />
      )}

      <PageFeedback action={action} />
      {aid ? (
        <>
          {(all.length > 1 || filter || query) && (
            <details className="work-transfer">
              <summary>Rechercher et filtrer ({items.length})</summary>
              {filters}
            </details>
          )}
          <div className="work-aid-grid">
            {items.map((item) => {
              const forecast = plan.stations.find((entry) => entry.station.id === item.id);
              const water = estimate(forecast, /\b(eau|water)\b/, 'L');
              const cups = estimate(forecast, /\b(gobelets?|cups?)\b/, 'pièce');
              const team = aidTeam(state, editionId, item);
              return (
                <article className="kp-card work-aid" key={item.id}>
                  <div className="work-element">
                    <img src="/assets/kelpost-map/ravito.svg" alt="" width="52" height="62" />
                    <div>
                      <span className="kp-eyebrow">
                        {courses(item) || 'Parcours à préciser'}
                        {item.km != null && ' · KM ' + item.km}
                      </span>
                      <h2>{item.name || 'Ravitaillement ' + item.number}</h2>
                    </div>
                  </div>
                  <div className="work-tools">
                    <StatusBadge tone={item.start && item.end ? 'ok' : 'warn'}>
                      {item.start || item.end
                        ? [item.start || '…', item.end || '…'].join(' – ')
                        : 'Horaires à préciser'}
                    </StatusBadge>
                    <StatusBadge tone="neutral">{forecast.passages ?? '—'} passages estimés</StatusBadge>
                  </div>
                  <div className="work-element">
                    <ActionIcon name="users" />
                    <div className="work-title">
                      <strong>{team || 'Équipe à affecter'}</strong>
                      <small>Responsable / équipe</small>
                    </div>
                    <details className="work-transfer">
                      <summary>Actions</summary>
                      <div className="work-actions">{controls(item)}</div>
                    </details>
                  </div>
                  {item.information && <p>{item.information}</p>}
                  <div className="work-estimates">
                    <div>
                      <strong>{water}</strong>
                      <small>Litres d’eau estimés</small>
                    </div>
                    <div>
                      <strong>{cups}</strong>
                      <small>Gobelets estimés</small>
                    </div>
                  </div>
                  <HeaderButton
                    primary
                    icon="edit"
                    data-field-edit={item.id}
                    onClick={() => api.edit(view, item)}
                  >
                    Modifier le ravito
                  </HeaderButton>
                </article>
              );
            })}
          </div>
          {!items.length && (
            <EmptyList
              filtered={!!all.length}
              reset={() => {
                setFilter('');
                setQuery('');
              }}
            >
              <strong>Aucun ravitaillement</strong>Ajoutez un point et renseignez ses besoins.
            </EmptyList>
          )}
          <Notice>
            Les volumes sont calculés à partir des ratios choisis par l’organisateur. Ajustez-les selon les
            conditions réelles et les passages. Un tiret indique un effectif ou un ratio manquant.
          </Notice>
        </>
      ) : (
        <>
          {filters}
          <p className="org-result-count">{items.length} résultat(s)</p>
          <Table
            className="volunteer-table field-table field-table-mapElements"
            headings={['Type', 'Point', 'Parcours', 'Position', 'Commentaire', 'Actions']}
          >
            {items.map((item) => (
              <tr key={item.id}>
                <td data-label="Type">
                  <span className="post-type-chip">{item.kind || 'Point'}</span>
                </td>
                <td data-label="Point" className="field-name-cell">
                  <button className="org-link" data-field-edit={item.id} onClick={() => api.edit(view, item)}>
                    {item.name}
                  </button>
                  <small>{item.visible !== false ? 'Visible publiquement' : 'Masqué'}</small>
                </td>
                <td data-label="Parcours" className="field-tags">
                  {courses(item) || 'Tous / non lié'}
                </td>
                <td data-label="Position" className="field-coordinates">
                  {coordinates(item) ? (
                    <>
                      {Number(item.lat).toFixed(5)}
                      <br />
                      {Number(item.lng).toFixed(5)}
                    </>
                  ) : (
                    'À positionner'
                  )}
                </td>
                <td data-label="Commentaire" className="post-text-cell">
                  {item.notes || '—'}
                </td>
                <td data-label="Actions" className="org-row-actions volunteer-actions field-actions">
                  {controls(item)}
                </td>
              </tr>
            ))}
            {!items.length && <EmptyRow columns={6} />}
          </Table>
        </>
      )}
    </section>
  );
}

export { default as TerrainPage } from './TerrainPage';
