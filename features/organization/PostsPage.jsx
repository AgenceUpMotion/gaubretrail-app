import { staffingGaps, staffingTotals } from '../planning/model.mjs';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { conflicts, coordinates, coverage, label, normalize, scoped } from '../../domain.js';
import { isMissionAssignment, participates } from '../../lib/participation.mjs';
import { POST_STATUS, postMarkerUrl, postStatus } from '../../map/post-markers.mjs';
import { postPreviewTiles } from '../../map/post-preview.mjs';
import { postPlaceName, reviewRows } from '../analysis/model.mjs';
import ActionIcon from '../../components/ui/ActionIcon';
import { assignmentHours, inferPostType, nameOf, postTypes } from './page-model.mjs';
import { IconButton, PageFeedback, Search, Select, usePageAction } from './PagePrimitives';

function PostPreview({ post, status, api, action }) {
  const marker = <img className="reference-post-map-pin" src={postMarkerUrl(status)} alt=""/>;
  if (!coordinates(post)) return <div className="reference-post-map is-unpositioned">{marker}<span>Coordonnées à renseigner</span></div>;
  return <div className="reference-post-map"><button className="reference-post-map-open" type="button" data-post-map={post.id} aria-label={`Agrandir la carte de ${post.name}`} title="Agrandir la carte" onClick={() => action.run(() => api.map(post, 'posts'))}><span className="reference-post-map-tiles" aria-hidden="true">{postPreviewTiles(post).map((tile, index) => <img key={index} src={tile.url} alt="" loading="lazy" decoding="async" referrerPolicy="strict-origin-when-cross-origin" style={{ left: `${tile.left}%`, top: `${tile.top}%` }}/>)}</span>{marker}</button><a className="reference-post-map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></div>;
}

function PostAssignments({ post, assignments, state, editionId, conflicting, editable, api, action }) {
  const edition = state.editions.find(item => item.id === editionId);
  const gaps = staffingGaps(state,post,edition);
  const defaultSlot = gaps[0]?.slot ?? {
    date:post.date || edition?.date || '', start:post.start, endDate:post.endDate, end:post.end,
  };
  return <details id={`post-assignments-${post.id}`} data-post-assignments={post.id}>
    <summary>Affectations ({assignments.length})</summary>
    {gaps.map(({slot,remaining}) => <p key={slot.date+slot.start}>
      {slot.date} · {slot.start}–{slot.endDate && slot.endDate+' '}{slot.end} · {remaining} {remaining===1?'place libre':'places libres'}{' '}
      {editable && gaps.length > 1 && <button type="button" onClick={()=>api.edit('assignments',{postId:post.id,...slot})}>Affecter sur ce créneau</button>}
    </p>)}
    {assignments.length > 0 && <ul className="reference-post-assignments">{[...assignments].sort((a,b) => `${a.date} ${a.start || ''}`.localeCompare(`${b.date} ${b.start || ''}`)).map(item => {
      const person = state.volunteers.find(person => person.id === item.volunteerId);
      return <li key={item.id}><div><strong>{label(person)}</strong><small>{item.date} · {assignmentHours(item)}{item.endDate && item.endDate !== item.date ? ` · Fin le ${item.endDate}` : ''}</small>{item.instructions && <small>{item.instructions}</small>}{!isMissionAssignment(item) && <span className="assignment-conflict">Affectation non validée</span>}{conflicting.has(item.id) && <span className="assignment-conflict">Chevauchement</span>} {state.raceOperations?.[editionId]?.attendance?.[item.id]?.status==='absent' && <span className="assignment-conflict">Absence signalée</span>}{!participates(person, editionId) && <span className="assignment-conflict">Bénévole à remplacer</span>}</div>
        {editable && <div className="org-row-actions"><IconButton icon="edit" className="edit-action" data-edit-assignment={item.id} aria-label={`Modifier l’affectation de ${label(person)}`} onClick={() => api.edit('assignments', item)}/><IconButton icon="delete" className="delete-action" data-delete-assignment={item.id} aria-label={`Supprimer l’affectation de ${label(person)}`} disabled={action.busy} onClick={() => { if (confirm('Supprimer cette affectation ? La fiche du bénévole sera conservée.')) action.run(() => api.mutate(next => { next.assignments = next.assignments.filter(entry => entry.id !== item.id); }, { savedPostId: post.id })); }}/></div>}
      </li>;
    })}</ul>}
    <div role="status" className="assignment-saved">{api.postNotice?.postId === post.id && api.postNotice.message}</div>
    {editable && <button type="button" className="assignment-add-button" data-add-to-post={post.id} onClick={() => api.edit('assignments', { postId: post.id, ...defaultSlot })}>Affecter un bénévole</button>}
  </details>;
}

export default function PostsPage({ state, editionId, repo, headingActions, api, onNavigate, initialPostStatus = '' }) {
  const [query, setQuery] = useState(''), [type, setType] = useState(''), [filter, setFilter] = useState(initialPostStatus), [visibility, setVisibility] = useState(''), [sort, setSort] = useState('asc'), action = usePageAction();
  const [advanced, setAdvanced] = useState(false);
  const extraFilters = Boolean(type || visibility || sort !== 'asc');
  const filtered = Boolean(query || filter || extraFilters);
  function resetFilters() {
    setQuery('');
    setFilter('');
    setType('');
    setVisibility('');
    setSort('asc');
  }
  const editable = repo.user?.role !== 'viewer', suggestions = reviewRows(state.routeSuggestions || [], editionId), assignments = scoped(state, 'assignments', editionId);
  useEffect(() => { api.refreshEstimates(); }, [state, editionId]);
  const pairs = assignments.filter(isMissionAssignment).flatMap(assignment => conflicts(state, assignment).filter(other => assignment.id < other.id || other.editionId !== editionId).map(other => ({ assignment, other })));
  const conflicting = new Set(pairs.flatMap(({ assignment, other }) => [assignment.id, other.id]));
  const equipment = post => (post.equipmentNeeds || []).map(need => `${need.quantity || 1} × ${nameOf(state, 'equipmentTypes', need.typeId)}`).join('\n') || post.equipmentNeeded || '—';
  const all = scoped(state, 'posts', editionId).map(post => { const current = coverage(state, post); return { post, current, status: postStatus(post, current), place: postPlaceName(post, suggestions), assignments: assignments.filter(item => item.postId === post.id) }; });
  const search = normalize(query);
  const posts = all.filter(({ post, status, place, assignments }) => (!type || inferPostType(post) === type) && (!filter || status === filter) && (!visibility || Boolean(post.publicVisible) === (visibility === 'visible')) && (!search || normalize(`${post.number} ${post.name} ${place} ${inferPostType(post)} ${equipment(post)} ${post.instructions || ''}`).includes(search) || assignments.some(item => normalize(`${nameOf(state, 'volunteers', item.volunteerId)} ${item.date} ${assignmentHours(item)} ${item.instructions || ''}`).includes(search)))).sort((a,b) => `${a.post.number || ''} ${a.post.name || ''}`.localeCompare(`${b.post.number || ''} ${b.post.name || ''}`, 'fr', { numeric: true }) * (sort === 'asc' ? 1 : -1));
  const { assigned, required } = staffingTotals(state,editionId);
  async function remove(post) {
    if (assignments.some(item => item.postId === post.id)) throw Error('Supprimez d’abord les affectations liées à ce poste.');
    if (confirm('Supprimer définitivement ce poste ?')) await api.mutate(next => { next.posts = next.posts.filter(item => item.id !== post.id); });
  }
  return <section data-react-feature="posts">
    {headingActions && createPortal(<div className="post-page-actions">{editable && <button className="post-matching-button" onClick={() => onNavigate('matching')}><ActionIcon name="checksquare"/>Affectation intelligente</button>}<button data-post-open-map onClick={api.closeMap}><ActionIcon name="map"/>Voir la carte</button>{editable && <button className="primary-button" onClick={() => api.edit('posts')}><ActionIcon name="plus"/>Créer un poste</button>}</div>, headingActions)}
    <PageFeedback action={action}/>{pairs.length > 0 && <section className="planning-conflict-alert" role="alert">
      <header><span className="conflict-alert-icon"><ActionIcon name="alert"/></span><h2>Conflit d’affectation <span className="conflict-alert-count">{pairs.length}</span></h2></header>
      <p>Un bénévole ne peut pas être présent à deux endroits sur le même créneau.</p>
      <ul>{pairs.map(({ assignment, other }) => <li key={`${assignment.id}:${other.id}`}><b>{nameOf(state, 'volunteers', assignment.volunteerId)}</b><span>{nameOf(state, 'posts', assignment.postId)} ({assignmentHours(assignment)}) et {nameOf(state, 'posts', other.postId)} ({assignmentHours(other)})</span></li>)}</ul>
    </section>}
    <section className="reference-post-coverage"><div><h2>{assigned} sur {required} places couvertes</h2><p>{all.filter(item => item.status !== 'complete').length} poste(s) à compléter ou à vérifier.</p></div><div><progress value={assigned} max={required || 1} aria-label="Couverture des postes"/><b>{required ? Math.round(assigned / required * 100) : 0} %</b></div></section>
    <div className="org-toolbar post-toolbar">
      <Search value={query} onChange={setQuery} label="Rechercher un poste" placeholder="Poste, lieu ou bénévole…"/>
      <Select id="orgFilter" aria-label="Filtrer par état du poste" value={filter} onChange={setFilter}
        options={[['', 'Tous les états'], ...Object.entries(POST_STATUS).map(([id, value]) => [id, value.label])]}/>
      <button type="button" className="post-filter-toggle" aria-expanded={advanced} aria-controls="post-options"
        onClick={() => setAdvanced(!advanced)}>Filtres{extraFilters ? ' actifs' : ''} {advanced ? '−' : '+'}</button>
      <div id="post-options" className={advanced ? 'is-open' : ''}>
        <Select id="orgPostTypeFilter" aria-label="Filtrer par type de poste" value={type} onChange={setType}
          options={[['', 'Tous les types'], ...postTypes(state.settings, all.map(({post}) => inferPostType(post))).map(type => [type, type])]}/>
        <Select id="orgPostVisibilityFilter" aria-label="Filtrer par visibilité" value={visibility} onChange={setVisibility}
          options={[['', 'Toute visibilité'], ['visible', 'Visibles'], ['hidden', 'Non visibles']]}/>
        <Select id="orgSort" aria-label="Trier les postes" value={sort} onChange={setSort}
          options={[['asc', 'N° croissant'], ['desc', 'N° décroissant']]}/>
      </div>
      {editable && <details className="kelpost-filter-options">
        <summary>Planification</summary>
        <div className="directory-tool-actions">
          <button id="applyEstimatedSchedules" disabled={action.busy} onClick={() => action.run(api.applySchedules)}>Appliquer les horaires estimés</button>
          {api.summerMissing() && <button id="loadSummerPosts" disabled={action.busy} onClick={() => action.run(api.loadSummerPosts)}>Charger les 32 besoins Été 2026</button>}
        </div>
      </details>}
    </div>
    <div className="post-results">
      <span role="status">{posts.length} {posts.length === 1 ? 'poste' : 'postes'}{filter && ` · ${POST_STATUS[filter].label}`}</span>
      {filtered && <button type="button" onClick={resetFilters}>Réinitialiser</button>}
    </div>
    <div className="reference-post-grid">{posts.map(({ post, current, status, place, assignments }) => {
      const team = assignments.filter(isMissionAssignment);
      const estimate = api.estimate(post.id);
      const start = post.timeSlots?.[0]?.[0] || post.start || estimate?.startTime || 'À préciser';
      const end = post.timeSlots?.at(-1)?.[1] || post.end || estimate?.endTime || 'À préciser';
      return <article className="reference-post-card" key={post.id}><header><div><span className="reference-page-tag">POSTE {post.number || '—'}</span><h2>{post.name}</h2><p>{inferPostType(post)}</p></div><span className="reference-chip" style={{ background: POST_STATUS[status].color }} title={current.status === 'Horaires à préciser' ? current.status : undefined}>{POST_STATUS[status].label}</span></header>
        <PostPreview {...{ post, status, api, action }}/><div className="reference-post-meta">{place && <span className="kp-road-name" title="Lieu issu de l’analyse du parcours"><ActionIcon name="pin"/>{place}</span>}<span><ActionIcon name="route"/>{post.courseIds?.map(id => nameOf(state, 'courses', id)).join(' · ') || 'Parcours à préciser'}</span><span><ActionIcon name="clock"/>{start} – {end}</span></div><div className="reference-post-team"><span>Équipe affectée</span><strong>{current.assigned}/{current.required}</strong></div><div className="reference-post-people">{team.length ? team.slice(0,4).map(item => { const person = state.volunteers.find(person => person.id === item.volunteerId); return <span className="reference-avatar" key={item.id} title={label(person)}>{[person?.firstName, person?.lastName].filter(Boolean).map(part => part[0]).join('')}</span>; }) : <small>Aucun bénévole affecté</small>}</div>
        <PostAssignments {...{ post, assignments, state, editionId, conflicting, editable, api, action }}/><details><summary>Consignes & matériel</summary><p>{post.instructions || 'Aucune consigne renseignée.'}</p><small>{equipment(post)}</small></details>
        <footer>
          {editable && <button data-edit-post={post.id} onClick={() => api.edit('posts', post)}><ActionIcon name="edit"/>Modifier</button>}
          <IconButton icon="map" data-post-map={coordinates(post) ? post.id : undefined} disabled={!coordinates(post)} aria-label={`Voir ${post.name} sur la carte`} onClick={() => action.run(() => api.map(post, 'posts'))}/>
          {editable && <>
            <IconButton icon="eye" className={post.publicVisible ? 'is-visible' : 'is-hidden'} data-toggle-post-visible={post.id} disabled={action.busy} aria-label={`${post.publicVisible ? 'Masquer' : 'Afficher'} ${post.name}`} onClick={() => action.run(() => api.mutate(next => { const item = next.posts.find(item => item.id === post.id); item.publicVisible = !item.publicVisible; }))}/>
            <IconButton icon="delete" data-delete-post={post.id} disabled={action.busy} aria-label={`Supprimer ${post.name}`} onClick={() => action.run(() => remove(post))}/>
          </>}
        </footer>
      </article>;
    })}{!posts.length && <article className="reference-empty"><h2>Aucun poste</h2><p>Aucun poste ne correspond à ces filtres.</p></article>}</div>
  </section>;
}
