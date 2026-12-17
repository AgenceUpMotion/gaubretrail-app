import React, { useState } from 'react';
import { coordinates, label, normalize, scoped } from '../../domain.js';
import AidStationsPage from './AidStationsPage';
import { HeaderButton, WorkActions } from './WorkList';
import { nameOf } from './page-model.mjs';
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

export function FieldPage(props) {
  return props.view === 'aidStations' ? <AidStationsPage key={props.editionId} {...props} /> : <MapElementsPage {...props} />;
}

function MapElementsPage({ state, editionId, view, api, headingActions }) {
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState(''),
    [sort, setSort] = useState('asc'),
    action = usePageAction();
  const all = scoped(state, view, editionId);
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
      <IconButton
        icon="edit"
        className="edit-action"
        data-field-edit={item.id}
        aria-label={`Modifier ${item.name}`}
        onClick={() => api.edit(view, item)}
      />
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
          ['', 'Tous les points'],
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
    <section data-react-feature={view}>
      <WorkActions target={headingActions}>
        <HeaderButton primary icon="plus" id="orgAdd" onClick={() => api.edit(view)}>
          Ajouter un point
        </HeaderButton>
      </WorkActions>
      <Metrics
          className="field-overview"
          items={[
            [all.length, 'points cartographiques'],
            [all.filter((item) => item.visible !== false).length, 'visibles publiquement'],
            [all.filter(coordinates).length, 'positionnés'],
            [new Set(all.map((item) => item.kind).filter(Boolean)).size, 'types de point'],
          ]}
      />

      <PageFeedback action={action} />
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
    </section>
  );
}

export { default as TerrainPage } from './TerrainPage';
