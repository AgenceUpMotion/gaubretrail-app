import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { durationMinutes, normalize, scoped } from '../../domain.js';
import { courseColor } from '../../map/kilometers.mjs';
import { coursePreview } from '../../map/course-preview.mjs';
import ActionIcon from '../../components/ui/ActionIcon';
import { PageFeedback, Search, Select, Sort, usePageAction } from './PagePrimitives';

const traceLabel = course => course.traceFile || (course.geojson || course.source ? 'Tracé de l’édition' : 'Trace à importer');
export function CoursePreview({ course, loadTrace }) {
  const [result, setResult] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setResult(null); setError('');
    if (course.geojson || course.source) Promise.resolve().then(() => loadTrace(course)).then(trace => { const preview = coursePreview(trace); if (!preview) throw Error('Trace absente'); if (active) setResult(preview); }).catch(() => { if (active) setError('Aperçu indisponible'); });
    return () => { active = false; };
  }, [course, loadTrace]);
  return <CourseVisual course={course} result={result} error={error}/>;
}

export function CourseVisual({ course, result, error }) {
  return <div className="reference-course-visual" data-course-preview={course.id}>
    {result ? <><div className="course-preview-tiles" aria-hidden="true">{result.tiles.map((tile, index) => <img key={`${tile.url}-${index}`} src={tile.url} onError={event => { event.currentTarget.hidden = true; }} alt="" loading="lazy" decoding="async" referrerPolicy="strict-origin-when-cross-origin" style={{ left: `${tile.left}%`, top: `${tile.top}%`, width: `${tile.width}%`, height: `${tile.height}%` }}/>)}</div><svg viewBox={`0 0 ${result.width} ${result.height}`} preserveAspectRatio="none" role="img" aria-label={`Tracé de ${course.name}`}>{[['#fff', 4.5], [courseColor(course), 2.5]].map(([color, width]) => <g key={color} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">{result.paths.map((points, index) => <polyline key={index} points={points} vectorEffect="non-scaling-stroke"/>)}</g>)}</svg><a className="reference-course-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></> : <span className="course-preview-message">{error || (course.geojson || course.source ? 'Chargement du tracé…' : 'Trace à importer')}</span>}
    <b className="reference-course-distance">{Number(course.distance || 0).toLocaleString('fr-FR')} km</b>
  </div>;
}
function CourseFacts({ course }) {
  const duration = value => Number.isFinite(durationMinutes(value)) ? `${durationMinutes(value)} min` : 'À préciser';
  return <><div className="reference-course-facts"><div><small>Dénivelé positif</small><strong>{course.gain == null ? '—' : `${course.gain} m D+`}</strong></div><div><small>Départ prévu</small><strong>{course.departureTime || 'À définir'}</strong></div></div><div className="reference-chip-row"><span className="reference-chip">Premier : {duration(course.firstDuration)}</span><span className="reference-chip">Dernier : {duration(course.lastDuration)}</span><span className="reference-chip mint">{course.participants == null ? 'Effectif à préciser' : `${course.participants} inscrit${course.participants > 1 ? 's' : ''}`}</span></div></>;
}

export function CourseSheet({ course, canEdit, api, onClose }) {
  const action = usePageAction();
  const act = task => action.run(async () => { onClose(); await task(); });
  return <><header className="modal-header"><h2 id="courseSheetTitle">{course.name}</h2><button type="button" className="modal-close" aria-label="Fermer" onClick={onClose}>×</button></header><div className="course-sheet" data-course-details={course.id}><CoursePreview course={course} loadTrace={api.loadTrace}/><p>{traceLabel(course)} · {api.isVisible(course) ? 'Visible sur la carte' : 'Masqué sur la carte'}</p><CourseFacts course={course}/><PageFeedback action={action}/><div className="course-sheet-actions"><button data-field-map={course.id} disabled={!course.geojson && !course.source} onClick={() => act(() => api.map(course, 'courses'))}><ActionIcon name="map"/>Voir sur la carte</button><button data-field-profile={course.id} onClick={() => act(() => api.profile(course))}><ActionIcon name="mountain"/>Voir le profil</button>{canEdit && <><button data-field-trace={course.id} onClick={() => act(() => api.importTrace(course))}><ActionIcon name="upload"/>{course.geojson || course.source ? 'Remplacer la trace' : 'Importer une trace'}</button><button data-field-visible={course.id} disabled={action.busy} onClick={() => act(() => api.toggleVisible(course, 'courses'))}><ActionIcon name="eye"/>{api.isVisible(course) ? 'Masquer' : 'Afficher'} sur la carte</button><button data-field-delete={course.id} disabled={action.busy} onClick={() => action.run(async () => { if (await api.deleteField(course, 'courses')) onClose(); })}><ActionIcon name="delete"/>Supprimer le parcours</button></>}</div></div></>;
}

export default function CoursesPage({ state, editionId, repo, headingActions, api, onNavigate }) {
  const [query, setQuery] = useState(''), [filter, setFilter] = useState(''), [sort, setSort] = useState('asc'), action = usePageAction(), canEdit = repo.user?.role !== 'viewer';
  const all = scoped(state, 'courses', editionId), search = normalize(query);
  const courses = all.filter(course => (!filter || { visible: api.isVisible(course), hidden: !api.isVisible(course), ready: Boolean(course.geojson || course.source), missing: !course.geojson && !course.source }[filter]) && normalize(`${course.name} ${course.distance} ${course.departureTime} ${course.firstDuration} ${course.lastDuration} ${course.gain} ${course.loss} ${traceLabel(course)}`).includes(search)).sort((a,b) => a.name.localeCompare(b.name, 'fr', { numeric: true }) * (sort === 'asc' ? 1 : -1));
  return <section data-react-feature="courses">
    {headingActions && canEdit && createPortal(<div className="course-page-actions"><button className="course-analysis-button" onClick={() => onNavigate('analysis')}><ActionIcon name="search"/>Analyser les parcours</button><button className="primary-button" onClick={() => api.importTrace()}><ActionIcon name="upload"/>Importer un parcours</button></div>, headingActions)}
    <PageFeedback action={action}/><div className="reference-course-grid">{courses.map(course => <article className="reference-course-card" key={course.id}><CoursePreview course={course} loadTrace={api.loadTrace}/><div className="reference-course-body"><header><div><h2>{course.name}</h2><p>{traceLabel(course)}</p></div><span className="reference-chip">{api.isVisible(course) ? 'Visible' : 'Masqué'}</span></header><CourseFacts course={course}/><footer>{canEdit && <button className="primary-button" data-field-edit={course.id} onClick={() => api.edit('courses', course)}><ActionIcon name="edit"/>Modifier les horaires</button>}<button data-course-sheet={course.id} aria-label={`Fiche de ${course.name}`} onClick={() => api.courseSheet(course, canEdit)}><ActionIcon name="file"/>Fiche</button></footer></div></article>)}
      {!courses.length && <article className="reference-empty"><h2>{all.length ? 'Aucun résultat' : 'Aucun parcours'}</h2><p>{all.length ? 'Modifiez la recherche ou le filtre.' : 'Cette édition ne contient aucun parcours.'}</p></article>}
      {canEdit && <article className="reference-course-card course-import-card"><h2>Nouveau parcours</h2><div className="course-import-body"><span className="reference-icon-tile yellow"><ActionIcon name="info"/></span><h3>GPX ou KML</h3><p>Importez un tracé pour calculer sa distance et son dénivelé.</p><button className="primary-button" data-course-import onClick={() => api.importTrace()}><ActionIcon name="upload"/>Importer</button></div></article>}
    </div><p className="course-page-note"><ActionIcon name="lock"/><span>Les tracés importés sont enregistrés dans l’édition active et utilisés pour l’analyse des parcours.</span></p><details className="course-page-options"><summary>Options des parcours</summary><div className="course-page-tools"><Search value={query} onChange={setQuery} label="Rechercher un parcours" placeholder="Nom, distance, horaire ou trace…"/><Select id="orgFilter" aria-label="Filtrer les parcours" value={filter} onChange={setFilter} options={ [['', 'Tous les parcours'], ['visible', 'Affichés'], ['hidden', 'Masqués'], ['ready', 'Trace disponible'], ['missing', 'Trace à importer']] }/><Sort value={sort} onChange={setSort} label="Trier les parcours"/>{canEdit && <><button id="orgAdd" onClick={() => api.edit('courses')}>Créer sans fichier</button><button id="applyEstimatedSchedules" disabled={action.busy} onClick={() => action.run(api.applySchedules)}>Appliquer les horaires estimés</button></>}</div></details>
  </section>;
}
