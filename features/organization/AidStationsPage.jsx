import React, { useEffect, useMemo, useRef, useState } from 'react';
import { coordinates, label, normalize, scoped, uid } from '../../domain.js';
import { supplyPlan } from '../race/model.mjs';
import ActionIcon from '../../components/ui/ActionIcon';
import { HeaderButton, Notice, WorkActions, EmptyList } from './WorkList';
import { StatusBadge } from './overview/Primitives';
import MapContainer from './overview/MapContainer';
import { nameOf, aidTeam } from './page-model.mjs';
import { IconButton, PageFeedback, Search, Select, Sort, usePageAction } from './PagePrimitives';

const emptyMarkers = [];
const asNumber = (value) => value == null || String(value).trim() === '' ? undefined : Number(value);
const toPoint = (draft) => ({ lat: asNumber(draft.lat), lng: asNumber(draft.lng) });

function estimate(forecast, pattern, unit) {
  const rules = forecast.items.filter((rule) => rule.unit === unit && pattern.test(normalize(rule.name)));
  if (forecast.passages === null || !rules.length) return '—';
  const total = rules.reduce((sum, rule) => sum + rule.quantity, 0);
  return (unit === 'pièce' ? Math.ceil(Number(total.toFixed(8))) : total).toLocaleString('fr-FR', {
    maximumFractionDigits: 2,
  });
}

function initialDraft(station, all, courses) {
  const numbers = new Set(all.map((item) => String(item.number)));
  let number = 1;
  while (numbers.has(String(number))) number++;
  return {
    number: String(number),
    name: station ? station.name : 'Ravitaillement ' + number,
    visible: true,
    ...station,
    courseIds: station ? station.courseIds || [] : courses.length === 1 ? [courses[0].id] : [],
  };
}

function StationPreview({ item, courses, loadTrace, onOpen, disabled, MapView }) {
  const panel = useRef(null);
  const [nearby, setNearby] = useState(typeof IntersectionObserver === 'undefined');
  const linked = useMemo(() => courses.filter((course) => item.courseIds?.includes(course.id)), [courses, item]);
  const located = coordinates(item);

  // Release off-screen MapLibre contexts on editions with many stations.
  useEffect(() => {
    if (!located || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setNearby(entry.isIntersecting), {
      rootMargin: '180px 0px',
    });
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, [located]);

  if (!located) {
    return (
      <button type="button" className="aid-map-empty" disabled={disabled} onClick={onOpen}
        aria-label={`Placer ${item.name} sur la carte`}>
        <ActionIcon name="pin" /> Placer sur la carte
      </button>
    );
  }
  return (
    <div className="aid-preview" ref={panel}>
      {nearby && (
        <MapView thumbnail={item} edition={item} courses={linked} posts={emptyMarkers}
          aidStations={emptyMarkers} loadTrace={loadTrace} />
      )}
      <button type="button" className="aid-preview-open" disabled={disabled} onClick={onOpen}
        aria-label={`Agrandir la carte de ${item.name}`}>
        <span><ActionIcon name="arrowUpRight" /> Agrandir</span>
      </button>
    </div>
  );
}

function AidEditor({ draft, setDraft, courses, posts, picking, setPicking, save, cancel, busy, error, editorRef }) {
  const position = toPoint(draft);
  const located = coordinates(position);
  const field = (key) => ({ value: draft[key] ?? '', onChange: (event) => { const value = event.target.value; setDraft((current) => ({ ...current, [key]: value })); } });
  const toggleCourse = (id) => setDraft((current) => ({
    ...current,
    courseIds: current.courseIds.includes(id) ? current.courseIds.filter((value) => value !== id) : [...current.courseIds, id],
  }));
  return (
    <form className="kp-card aid-editor" ref={editorRef} onSubmit={save} aria-label={draft.id ? 'Modifier le ravitaillement' : 'Nouveau ravitaillement'}>
      <div className="aid-editor-heading">
        <h2>{draft.id ? 'Modifier le ravitaillement' : 'Nouveau ravitaillement'}</h2>
        <button type="button" className="aid-cancel" onClick={cancel} disabled={busy}>Annuler</button>
      </div>
      <fieldset disabled={busy} className="aid-fields">
        <div className="aid-position" data-located={located}>
          <div><strong>{located ? 'Position sélectionnée' : 'Position à définir'}</strong>
            <small>{located ? position.lat.toFixed(5) + ', ' + position.lng.toFixed(5) : 'Cliquez sur la carte pour placer le repère.'}</small></div>
          <button type="button" aria-pressed={picking} onClick={() => setPicking(!picking)}>{picking ? 'Arrêter' : located ? 'Déplacer' : 'Placer'}</button>
        </div>
        <div className="aid-name-row">
          <label>N°<input required {...field('number')} /></label>
          <label>Nom du ravitaillement<input required {...field('name')} /></label>
        </div>
        <fieldset className="aid-courses">
          <legend>Parcours concernés</legend>
          {courses.length ? <div className="aid-course-options">
            {courses.map((course) => <label key={course.id} className="aid-course" data-selected={draft.courseIds.includes(course.id)}>
              <input type="checkbox" checked={draft.courseIds.includes(course.id)} onChange={() => toggleCourse(course.id)} />
              <i style={{ background: /^#[0-9a-f]{6}$/i.test(course.color) ? course.color : '#27886f' }} />
              <span>{course.name}</span>
            </label>)}
          </div> : <small>Aucun parcours dans cette édition.</small>}
        </fieldset>
        <div className="aid-time-row">
          <label>Ouverture<input type="time" {...field('start')} /></label>
          <label>Fermeture<input type="time" {...field('end')} /></label>
        </div>
        <details className="aid-details">
          <summary>Options complémentaires</summary>
          <div className="aid-detail-fields">
            <div className="aid-time-row">
              <label>Km approximatif<input type="number" min="0" step="any" {...field('km')} /></label>
              <label>Passages / coureur<input type="number" min="1" max="100" step="1" placeholder="1" {...field('passagesPerRunner')} /></label>
            </div>
            <label>Poste pour les bénévoles<select {...field('postId')}>
              <option value="">Aucun poste associé</option>
              {posts.map((post) => <option key={post.id} value={post.id}>{post.number ? post.number + ' · ' : ''}{post.name}</option>)}
            </select></label>
            <label>Informations publiques<textarea rows="3" {...field('information')} /></label>
            <label className="aid-checkbox"><input type="checkbox" checked={draft.visible !== false} onChange={(event) => { const visible = event.target.checked; setDraft((current) => ({ ...current, visible })); }} /> Afficher sur la carte publique</label>
            <div className="aid-time-row">
              <label>Latitude<input type="number" step="any" min="-90" max="90" {...field('lat')} /></label>
              <label>Longitude<input type="number" step="any" min="-180" max="180" {...field('lng')} /></label>
            </div>
            <button type="button" onClick={() => setDraft((current) => ({ ...current, lat: '', lng: '' }))}>Effacer la position</button>
          </div>
        </details>
      </fieldset>
      {error && <p className="org-error" role="alert">{error}</p>}
      <button type="submit" className="primary-button aid-save" disabled={busy}>{busy ? 'Enregistrement…' : located ? (draft.id ? 'Enregistrer les modifications' : 'Ajouter le ravitaillement') : 'Enregistrer sans position'}</button>
    </form>
  );
}

export default function AidStationsPage({ state, editionId, api, onNavigate, headingActions, MapView = MapContainer }) {
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState(''),
    [sort, setSort] = useState('asc'),
    action = usePageAction();
  const all = useMemo(() => scoped(state, 'aidStations', editionId), [state, editionId]);
  const courseList = useMemo(() => scoped(state, 'courses', editionId), [state, editionId]);
  const posts = scoped(state, 'posts', editionId);
  const edition = state.editions.find((item) => item.id === editionId);
  const plan = supplyPlan(state, editionId);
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

  const [draft, setDraft] = useState(null);
  const [picking, setPicking] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const workspace = useRef(null), editor = useRef(null);
  const editing = !!draft;
  useEffect(() => {
    if (!editing) return;
    const mobile = window.matchMedia?.('(max-width: 900px)')?.matches;
    const target = mobile && !picking ? editor : workspace;
    target.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [editing, picking]);

  const openEditor = (item) => {
    if (draft || action.busy || saving) return;
    setFeedback('');
    setError('');
    setDraft(initialDraft(item, all, courseList));
    setPicking(!item || !coordinates(item));
  };
  const cancel = () => { setDraft(null); setPicking(false); setError(''); };
  const handleMapClick = (point) => {
    if (saving || action.busy || (draft && !picking)) return;
    setFeedback('');
    setError('');
    setDraft((current) => ({ ...(current || initialDraft(null, all, courseList)), lat: Number(point.lat.toFixed(6)), lng: Number(point.lng.toFixed(6)) }));
    setPicking(false);
  };
  const save = async (event) => {
    event.preventDefault();
    if (!draft || saving) return;
    const position = toPoint(draft);
    if ((position.lat !== undefined || position.lng !== undefined) && !coordinates(position)) {
      setError('Renseignez une latitude et une longitude valides.'); return;
    }
    const number = String(draft.number ?? '').trim(), name = String(draft.name ?? '').trim();
    if (!number || !name) { setError('Renseignez le numéro et le nom du ravitaillement.'); return; }
    const km = asNumber(draft.km), passagesPerRunner = asNumber(draft.passagesPerRunner);
    if (km !== undefined && (!Number.isFinite(km) || km < 0)) { setError('Le kilométrage doit être positif.'); return; }
    if (passagesPerRunner !== undefined && (!Number.isSafeInteger(passagesPerRunner) || passagesPerRunner < 1 || passagesPerRunner > 100)) { setError('Le nombre de passages doit être compris entre 1 et 100.'); return; }
    const changes = {
      number, name, ...position,
      courseIds: draft.courseIds, km, passagesPerRunner,
      start: draft.start || '', end: draft.end || '', postId: draft.postId || '',
      information: draft.information || '', visible: draft.visible !== false,
    };
    setSaving(true); setError('');
    try {
      await api.mutate((next) => {
        if (draft.id) {
          const index = next.aidStations.findIndex((item) => item.id === draft.id && item.editionId === editionId);
          if (index < 0) throw Error('Ce ravitaillement n’existe plus.');
          next.aidStations[index] = { ...next.aidStations[index], ...changes };
        } else {
          next.aidStations.push({ id: uid(), editionId, active: true, ...changes });
        }
      });
      setFeedback(draft.id ? 'Modifications enregistrées' : 'Ravitaillement ajouté');
      if (!draft.id) { setFilter(''); setQuery(''); }
      cancel();
    } catch (failure) { setError(failure.message || 'Impossible d’enregistrer le ravitaillement.'); }
    finally { setSaving(false); }
  };
  const original = draft?.id ? all.find((item) => item.id === draft.id) : null;
  const draftPoint = draft ? toPoint(draft) : null;
  const preview = draftPoint && coordinates(draftPoint) && (!original || original.lat !== draftPoint.lat || original.lng !== draftPoint.lng) ? draftPoint : null;
  const hideOriginal = original && (!draftPoint || !coordinates(draftPoint) || !!preview) ? original.id : null;
  const editorStations = useMemo(() => hideOriginal ? all.filter((item) => item.id !== hideOriginal) : all, [all, hideOriginal]);
  const controls = (item) => (
    <>
      <IconButton
        icon="eye"
        className={`post-visibility-action ${item.visible !== false ? 'is-visible' : 'is-hidden'}`}
        data-field-visible={item.id}
        aria-label={`${item.visible !== false ? 'Masquer' : 'Afficher'} ${item.name}`}
        disabled={action.busy || !!draft}
        onClick={() => action.run(() => api.toggleVisible(item, 'aidStations'))}
      />
      <IconButton
        icon="delete"
        className="delete-action"
        data-field-delete={item.id}
        aria-label={`Supprimer ${item.name}`}
        disabled={action.busy || !!draft}
        onClick={() => action.run(() => api.deleteField(item, 'aidStations'))}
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
          ['', 'Tous les ravitaillements'],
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
    <section data-react-feature="aidStations" className="work-list kelpost-overview aid-stations-page">
      <WorkActions target={headingActions}>
        <HeaderButton primary icon="plus" id="orgAdd" disabled={!!draft || action.busy} onClick={() => openEditor(null)}>Ajouter un ravito</HeaderButton>
        <HeaderButton className="work-mint" icon="box" data-destination="supplies" onClick={() => onNavigate('supplies')}>Calcul des consommables</HeaderButton>
      </WorkActions>
      <PageFeedback action={action} />
      {feedback && <div className="aid-success" role="status"><ActionIcon name="mission" />{feedback}</div>}
      {(draft || !all.length) && (
        <div ref={workspace} className={'aid-workspace' + (draft ? ' is-editing' : '')}>
          <div className="kp-card aid-map-panel">
            <div className="aid-map-heading">
              <h2>{draft?.id ? 'Position du ravitaillement' : 'Placer un ravitaillement'}</h2>
              <span>{all.filter(coordinates).length} / {all.length} positionnés</span>
            </div>
            <div className={'aid-map-hint' + (picking ? ' is-picking' : '')}>
              <ActionIcon name="map" />
              <span>{picking || !draft ? 'Cliquez sur la carte pour placer le ravitaillement.' : 'Utilisez « Déplacer » pour changer la position.'}</span>
            </div>
            <MapView edition={edition} courses={courseList} posts={emptyMarkers} aidStations={editorStations}
              loadTrace={api.loadTrace} placement picking={picking || !draft} previewPoint={preview}
              activeId={draft?.id} onPoint={picking ? handleMapClick : undefined}
              onMapClick={!draft || picking ? handleMapClick : undefined} />
            {picking && <p className="aid-map-help">Vous pouvez aussi saisir les coordonnées GPS dans les options complémentaires.</p>}
          </div>
          {draft && <AidEditor draft={draft} setDraft={setDraft} courses={courseList} posts={posts}
            picking={picking} setPicking={setPicking} save={save} cancel={cancel} busy={saving}
            error={error} editorRef={editor} />}
        </div>
      )}
      {!draft && all.length > 0 && (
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
                  <div className="aid-summary">
                    <div className="aid-info">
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
                        {item.visible === false && <StatusBadge tone="neutral">Masqué</StatusBadge>}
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
                    </div>
                    <StationPreview item={item} courses={courseList} loadTrace={api.loadTrace}
                      onOpen={() => openEditor(item)} disabled={action.busy} MapView={MapView} />
                  </div>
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
                    disabled={!!draft || action.busy}
                    onClick={() => openEditor(item)}
                  >
                    Modifier le ravito
                  </HeaderButton>
                </article>
              );
            })}
          </div>
          {!items.length && (
            <EmptyList
              filtered
              reset={() => {
                setFilter('');
                setQuery('');
              }}
            />
          )}
          <Notice>
            Les volumes sont calculés à partir des ratios choisis par l’organisateur. Ajustez-les selon les
            conditions réelles et les passages. Un tiret indique un effectif ou un ratio manquant.
          </Notice>
        </>
      )}
    </section>
  );
}
