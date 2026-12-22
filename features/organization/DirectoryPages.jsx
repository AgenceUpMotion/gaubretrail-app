import { HeaderButton, WorkActions } from './WorkList';
import React, { useState } from 'react';
import { coordinates, label, normalize, scoped, uid } from '../../domain.js';
import OwnersPage from './OwnersPage';
import { isPhotographer, photographerActive, photographerPoints, setPhotoLocations } from '../../lib/photographers.mjs';
import { parcelCourses, parcelIncluded, setParcelEdition } from '../../lib/parcels.mjs';
import { openEdition, registrationLabels, removeEdition } from '../../lib/editions.mjs';
import {terrainRecords} from '../../lib/terrain-work.mjs';
import { equipmentGroup, equipmentGroups, globalCollections, nameOf, volunteerInEdition } from './page-model.mjs';
import { EmptyRow, IconButton, Metrics, PageFeedback, Search, Select, Sort, Table, usePageAction } from './PagePrimitives';

export function RecordsPage(props) {
  if (props.view === 'owners') return <OwnersPage {...props}/>;
  return <RecordList {...props}/>;
}

function RecordList({ state, editionId, view, forms, api, headingActions }) {
  const [query, setQuery] = useState(''), [sort, setSort] = useState('asc'), action = usePageAction();
  const records = globalCollections.includes(view) ? state[view] : scoped(state, view, editionId);
  const summary = item => view === 'equipment' ? `${nameOf(state, 'equipmentTypes', item.typeId)} × ${item.quantity} · ${item.zone || 'Sans zone'} · ${item.tables || 0} tables / ${item.chairs || 0} chaises` : item.site || item.notes || item.use || item.phone || '';
  const titleOf = item => view === 'equipment' ? item.name || nameOf(state, 'equipmentTypes', item.typeId) : label(item);
  const items = records.filter(item => normalize(`${titleOf(item)} ${summary(item)} ${item.email || ''}`).includes(normalize(query))).sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'fr', { numeric: true }) * (sort === 'asc' ? 1 : -1));
  return <section data-react-feature={view}><WorkActions target={headingActions}><HeaderButton primary icon="plus" id="orgAdd" onClick={() => api.edit(view)}>Ajouter</HeaderButton></WorkActions>
    {view === 'equipment' && <p className="edition-scope-note"><strong>Matériel placé</strong> · Ces emplacements sont communs à toutes les éditions.</p>}
    <PageFeedback action={action}/><div className="org-toolbar"><Search value={query} onChange={setQuery}/><Sort value={sort} onChange={setSort}/></div>
    <div id="orgRows"><p>{items.length} résultat(s)</p><section className="reference-data-card"><header><h2>{forms[view]?.title || 'Données'}</h2></header>
      <Table headings={['Nom / repère', 'Informations', 'Actions']}>
        {items.map(item => <tr key={item.id}><td data-label="Nom / repère"><button className="org-link" data-edit={item.id} onClick={() => api.edit(view, item)}>{titleOf(item)}</button></td><td data-label="Informations">{summary(item)}</td>
          <td data-label="Actions" className="org-row-actions"><button onClick={() => api.edit(view, item)}>Modifier</button>{coordinates(item) && <button onClick={() => action.run(() => api.map(item, view))}>Carte</button>}<button disabled={action.busy} data-delete={item.id} aria-label={`Supprimer ${titleOf(item)}`} onClick={() => { if (confirm('Supprimer cet élément ? Les relations existantes empêcheront une suppression incohérente.')) action.run(() => api.mutate(next => { next[view] = next[view].filter(record => record.id !== item.id); })); }}>Supprimer</button></td></tr>)}
        {!items.length && <EmptyRow columns={3}/>}
      </Table></section></div>
  </section>;
}

export function EquipmentPage({ state, api, headingActions }) {
  const [query, setQuery] = useState(''), [group, setGroup] = useState(''), [sort, setSort] = useState('asc'), action = usePageAction();
  const all = state.equipmentTypes, linked = item => state.posts.filter(post => post.equipmentNeeds?.some(need => need.typeId === item.id)).length;
  const items = all.filter(item => normalize(`${item.name} ${equipmentGroup(item)}`).includes(normalize(query)) && (!group || equipmentGroup(item) === group)).sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }) * (sort === 'asc' ? 1 : -1));
  async function remove(item) {
    if (state.editions.some(e=>terrainRecords(state,e.id).some(({item:entry})=>entry.terrainEquipment?.some(n=>n.typeId===item.id)))) throw Error('Ce matériel est utilisé dans une intervention terrain. Retirez-le d’abord de sa fiche.');
    if (state.equipment.some(entry => entry.typeId === item.id) || linked(item)) throw Error(`Impossible de supprimer « ${item.name} » : retirez-le d’abord du matériel placé et des postes.`);
    if (confirm(`Supprimer définitivement « ${item.name} » ?`)) await api.mutate(next => { next.equipmentTypes = next.equipmentTypes.filter(entry => entry.id !== item.id); });
  }
  return <section data-react-feature="equipmentTypes"><WorkActions target={headingActions}><HeaderButton primary icon="plus" id="orgAdd" onClick={() => api.edit('equipmentTypes')}>Ajouter du matériel</HeaderButton></WorkActions><p className="edition-scope-note"><strong>Catalogue matériel</strong> · Les références sont communes à toutes les éditions.</p><Metrics items={[[all.length, 'références'], [all.reduce((total, item) => total + (item.availableQuantity || 0), 0), 'unités disponibles'], [all.filter(linked).length, 'références liées aux postes'], [equipmentGroups.length, 'groupes de matériel']]}/><PageFeedback action={action}/>
    <div className="org-toolbar volunteer-toolbar"><Search value={query} onChange={setQuery} label="Rechercher du matériel"/><Select id="equipmentGroupFilter" aria-label="Filtrer par groupe" value={group} onChange={setGroup} options={ [['', 'Tous les groupes'], ...equipmentGroups.map(name => [name, name])] }/><Sort value={sort} onChange={setSort}/></div><p>{items.length} résultat(s)</p>
    <div className="equipment-catalog">{equipmentGroups.map(name => { const entries = items.filter(item => equipmentGroup(item) === name); return entries.length > 0 && <section key={name} className="equipment-catalog-group reference-data-card"><header><h3>{name}</h3><p>{entries.length} référence(s) · Stock commun aux éditions</p></header><Table headings={['Matériel', 'Stock', 'Postes liés', 'Action']}>{entries.map(item => <tr key={item.id}><td data-label="Matériel"><b>{item.name}</b><small>{item.width && item.depth && item.height ? `${item.width} × ${item.depth} × ${item.height} m` : 'Dimensions à renseigner'}</small></td><td data-label="Stock">{item.availableQuantity ?? 'À renseigner'}</td><td data-label="Postes liés">{linked(item)}</td><td data-label="Action" className="org-row-actions"><button data-equipment-edit={item.id} onClick={() => api.edit('equipmentTypes', item)} aria-label={`Modifier ${item.name}`}>Modifier</button><IconButton icon="delete" data-equipment-delete={item.id} aria-label={`Supprimer ${item.name}`} disabled={action.busy} onClick={() => action.run(() => remove(item))}/></td></tr>)}</Table></section>; })}{!items.length && <p>Aucun matériel ne correspond à ces filtres.</p>}</div>
  </section>;
}

export function ProvidersPage({ state, editionId, api, headingActions }) {
  const [query, setQuery] = useState(''), [filter, setFilter] = useState(''), [sort, setSort] = useState('asc'), action = usePageAction();
  const photo = item => isPhotographer(item, state.providerTypes.find(type => type.id === item.typeId));
  const points = item => photo(item) ? photographerPoints(item, editionId) : (item.mapPoints?.length ? item.mapPoints : [item]).filter(coordinates);
  const onMap = item => points(item).length > 0 && (!photo(item) || photographerActive(item, editionId));
  const edition = nameOf(state, 'editions', editionId);
  const items = state.providers.filter(item => (!filter || item.typeId === filter) && normalize(`${item.company} ${nameOf(state, 'providerTypes', item.typeId)} ${item.firstName} ${item.lastName} ${item.phone} ${item.email} ${item.address}`).includes(normalize(query))).sort((a, b) => String(a.company || '').localeCompare(String(b.company || ''), 'fr', { numeric: true }) * (sort === 'asc' ? 1 : -1));
  return <section data-react-feature="providers"><WorkActions target={headingActions}><HeaderButton primary icon="plus" id="orgAdd" onClick={() => api.edit('providers')}>Ajouter un prestataire</HeaderButton></WorkActions><p className="edition-scope-note">Annuaire commun à toutes les éditions. Les emplacements des photographes concernent uniquement {edition}.</p><Metrics items={[[state.providers.length, 'prestataires'], [new Set(state.providers.map(item => item.typeId).filter(Boolean)).size, 'types représentés'], [state.providers.filter(onMap).length, 'positionnés sur la carte']]}/><PageFeedback action={action}/><div className="org-toolbar volunteer-toolbar"><Search value={query} onChange={setQuery} label="Rechercher un prestataire"/><Select id="orgFilter" aria-label="Filtrer par type" value={filter} onChange={setFilter} options={ [['', 'Tous les types'], ...[...state.providerTypes].sort((a,b) => label(a).localeCompare(label(b),'fr')).map(item => [item.id, label(item)])] }/><Sort value={sort} onChange={setSort}/></div><div id="orgRows"><p>{items.length} résultat(s)</p>
    <Table headings={['Société', 'Type', 'Contact', 'Coordonnées', 'Points carte', 'Édition · coût', 'Statut', 'Actions']} className="volunteer-table provider-table">
      {items.map(item => {
        const details = item.editionDetails?.[editionId] || {};
        const count = points(item).length;
        const active = photographerActive(item, editionId);
        return <tr key={item.id}>
          <td data-label="Société"><button className="org-link" data-provider-edit={item.id} onClick={() => api.edit('providers', item)}>{item.company}</button></td>
          <td data-label="Type">{nameOf(state, 'providerTypes', item.typeId)}</td>
          <td data-label="Contact">{[item.firstName, item.lastName].filter(Boolean).join(' ') || '—'}</td>
          <td data-label="Coordonnées" className="volunteer-contact">
            {item.phone && <a href={`tel:${item.phone.replace(/[^+\d]/g, '')}`}>{item.phone}</a>}
            {item.email && <a href={`mailto:${item.email}`}>{item.email}</a>}
          </td>
          <td data-label="Points carte">{count}<small>{count ? 'point(s) attribué(s)' : 'À positionner'}</small></td>
          <td data-label="Édition · coût">{Number.isFinite(details.cost) ? details.cost.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }) : '—'}</td>
          <td data-label="Statut">
            {details.validated ? 'Validé' : 'À valider'}
            {photo(item) && <label className="org-check">
              <input type="checkbox" checked={active} disabled={action.busy} aria-label={`Activer ${item.company} pour ${edition}`}
                onChange={() => action.run(() => api.mutate(next => {
                  const provider = next.providers.find(p => p.id === item.id);
                  setPhotoLocations(provider, editionId, photographerPoints(provider, editionId), !active);
                }))} />
              {active ? 'Actif' : 'Inactif'}
            </label>}
          </td>
          <td data-label="Actions" className="org-row-actions">
            <IconButton icon="map" data-provider-map={item.id} aria-label={`Voir ${item.company} sur la carte`} disabled={!onMap(item)} onClick={() => action.run(() => api.map(item, 'providers'))}/>
            <IconButton icon="edit" data-provider-edit={item.id} aria-label={`Modifier ${item.company}`} onClick={() => api.edit('providers', item)}/>
            <IconButton icon="delete" data-provider-delete={item.id} aria-label={`Supprimer ${item.company}`} disabled={action.busy} onClick={() => { if (confirm(`Supprimer le prestataire « ${item.company} » de toutes les éditions ?`)) action.run(() => api.mutate(next => { next.providers = next.providers.filter(entry => entry.id !== item.id); })); }}/>
          </td>
        </tr>;
      })}
      {!items.length && <EmptyRow columns={8}/>}
    </Table></div></section>;
}

export function EditionsPage({ state, editionId, api, headingActions, repo }) {
  const editions = [...state.editions].sort((a,b) => String(b.date || '').localeCompare(String(a.date || ''))), sources = editions.filter(item => item.id !== editionId);
  const [selection, setSource] = useState(''), action = usePageAction();
  const source = sources.find(item => item.id === selection)?.id || sources[0]?.id;
  const readOnly = repo?.user?.role === 'viewer';
  const disabled = action.busy || readOnly;

  function toggleRegistration(item) {
    return api.mutate(next => {
      const current = next.editions.find(edition => edition.id === item.id);
      current.registration = openEdition(item) ? 'disabled' : 'open';
    });
  }

  function confirmRemoval(item) {
    const warning = [
      `Supprimer définitivement l’édition « ${item.name} » ?`,
      'Ses parcours, postes, affectations, candidatures, messages, liens privés et données de suivi seront supprimés. Les contacts et les autres éditions seront conservés.',
    ];
    if (openEdition(item)) warning.push('Pour la masquer du formulaire sans perdre ces données, choisissez « Désactiver ».');
    if (!window.confirm(warning.join('\n\n'))) return;
    action.run(() => api.mutate(next => removeEdition(next, item.id)));
  }

  function importVolunteers() {
    return api.mutate(next => {
      for (const person of next.volunteers) {
        if (person.organizationMember) continue;
        const included = Array.isArray(person.editionIds) ? person.editionIds.includes(source)
          : next.assignments.some(assignment => assignment.volunteerId === person.id && assignment.editionId === source);
        if (included) person.editionIds = [...new Set([...(person.editionIds || []), editionId])];
      }
    });
  }
  function duplicate(record) {
    return api.mutate(next => {
      const newId = uid(), courseIds = new Map(), postIds = new Map(), copy = item => {
        const entry = { ...structuredClone(item), id: uid(), editionId: newId };
        if (entry.endDate && entry.endDate !== entry.date) {
          delete entry.start;
          delete entry.end;
        }
        delete entry.date;
        delete entry.endDate;
        return entry;
      };
      const newEdition = { ...structuredClone(record), id: newId, name: `${record.name} – copie`, date: '', registration: 'draft', year: Number(record.year || 0) + 1 };
      delete newEdition.publicSlug;
      next.editions.push(newEdition);
      const courses = next.courses.filter(item => item.editionId === record.id).map(item => {
        const entry = copy(item);
        delete entry.participants;
        delete entry.feeds;
        courseIds.set(item.id, entry.id);
        return entry;
      });
      const posts = next.posts.filter(item => item.editionId === record.id).map(item => { const entry = copy(item); postIds.set(item.id, entry.id); entry.courseIds = (entry.courseIds || []).map(id => courseIds.get(id) || id); return entry; });
      next.courses.push(...courses); next.posts.push(...posts);
      for (const parcel of next.parcels) {
        const links = parcelCourses(parcel, record.id).map(id => courseIds.get(id)).filter(Boolean);
        if (links.length && parcelIncluded(parcel, record.id))
          setParcelEdition(parcel, newId, { courseIds: links });
      }
      for (const key of ['aidStations', 'mapElements']) next[key].push(...next[key].filter(item => item.editionId === record.id).map(item => { const entry = copy(item); entry.courseIds = (entry.courseIds || []).map(id => courseIds.get(id) || id); if (key === 'aidStations') delete entry.done; if (entry.postId) entry.postId = postIds.get(entry.postId) || entry.postId; return entry; }));
      if (next.operations?.[record.id]) {
        const operations = structuredClone(next.operations[record.id]);
        for (const item of [...(operations.signs || []), ...(operations.brushZones || [])]) item.done = false;
        for (const item of operations.markingSections || []) item.status = 'to_mark';
        next.operations[newId] = operations;
      }
    });
  }
  return <section data-react-feature="editions">
    <WorkActions target={headingActions}>
      <HeaderButton primary icon="plus" id="orgAdd" disabled={disabled} onClick={() => api.edit('editions')}>Créer une édition</HeaderButton>
    </WorkActions>
    <p className="edition-scope-note">Désactiver une édition la masque du formulaire bénévole sans modifier les missions existantes. La réactiver ouvre les candidatures.</p>
    <PageFeedback action={action}/>
    {sources.length > 0 && <div className="org-toolbar volunteer-toolbar">
      <Select id="editionVolunteerSource" aria-label="Édition source des bénévoles" value={source} onChange={setSource} options={sources.map(item => [item.id, item.name])}/>
      <button id="importEditionVolunteers" disabled={disabled} onClick={() => action.run(importVolunteers)}>Importer les bénévoles</button>
    </div>}
    <section className="reference-data-card"><header><h2>Mes éditions</h2></header>
      <Table headings={['Édition', 'Date', 'Parcours', 'Postes', 'Bénévoles', 'Candidatures', 'Actions']}>
        {editions.map(item => {
          const toggle = openEdition(item) ? 'Désactiver' : item.registration === 'disabled' ? 'Réactiver' : 'Ouvrir les candidatures';
          return <tr key={item.id}>
            <td data-label="Édition"><strong>{item.name}</strong></td>
            <td data-label="Date">{item.date || '—'}</td>
            <td data-label="Parcours">{scoped(state, 'courses', item.id).length}</td>
            <td data-label="Postes">{scoped(state, 'posts', item.id).length}</td>
            <td data-label="Bénévoles">{state.volunteers.filter(person => !person.organizationMember && volunteerInEdition(state, person, item.id)).length}</td>
            <td data-label="Candidatures">
              <span>{registrationLabels[item.registration || 'open']}</span>
              <div><button data-edition-toggle={item.id} disabled={disabled} onClick={() => action.run(() => toggleRegistration(item))}>{toggle}</button></div>
            </td>
            <td data-label="Actions" className="org-row-actions">
              <button data-edition-edit={item.id} disabled={disabled} onClick={() => api.edit('editions', item)}>Modifier</button>
              <button data-edition-duplicate={item.id} disabled={disabled} onClick={() => action.run(() => duplicate(item))}>Dupliquer</button>
              <button data-edition-delete={item.id} disabled={disabled || editions.length === 1} onClick={() => confirmRemoval(item)}>Supprimer</button>
            </td>
          </tr>;
        })}
      </Table>
      {editions.length === 1 && <p className="edition-scope-note">Créez une autre édition avant de supprimer la dernière.</p>}
    </section>
  </section>;
}
