import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ActionIcon from '../../components/ui/ActionIcon';
import Feedback from '../../components/ui/Feedback';
import Modal from '../../components/ui/Modal';
import { uid } from '../../domain.js';
import { slotInterval } from '../../lib/participation.mjs';
import { raceOperations, updateRaceOperations } from '../../lib/race-state.mjs';
import { courseStops } from './checkpoints.mjs';
import { clockLabel, courseCoordinates } from './model.mjs';
import { useTraces, useWrite } from './hooks';
import { applyTimelineSchedules, delayTimelinePlan, timelinePlan, timelineWindow } from './timeline.mjs';

const dateLabel = value => value ? new Date(`${value}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }) : 'Date à préciser';
function Button({ icon, primary = false, children, ...props }) { return <button type="button" className={`timeline-button ${primary ? 'primary-button' : ''}`} {...props}>{icon && <ActionIcon name={icon}/>}<span>{children}</span></button>; }
function Note({ children }) { return <p className="timeline-note"><ActionIcon name="info"/><span>{children}</span></p>; }
function Chip({ tone = '', children }) { return <span className={`reference-chip ${tone}`}>{children}</span>; }
function Slots({ slots }) { return slots.length ? slots.map((slot, index) => <span className="timeline-slot" key={index}>{dateLabel(slot.date)}<small>{slot.start} – {slot.end}{slot.endDate && slot.endDate !== slot.date ? ` · fin le ${dateLabel(slot.endDate)}` : ''}</small></span>) : 'À préciser'; }
function Empty({ title, children }) { return <div className="timeline-empty"><span className="reference-icon-tile"><ActionIcon name="clock"/></span><h3>{title}</h3><p>{children}</p></div>; }

export default function Timeline(props) {
  const { state, editionId, headingActions } = props, action = useWrite(props), assets = useTraces(state, editionId);
  const [courseId, setCourseId] = useState('all'), [delay, setDelay] = useState(0), [date, setDate] = useState('');
  const [editing, setEditing] = useState(null), [formError, setFormError] = useState(''), [selectedPosts, setSelectedPosts] = useState([]);
  const basePlan = useMemo(() => timelinePlan(state, editionId, assets.traces, { courseId }), [state, editionId, assets.traces, courseId]);
  const plan = useMemo(() => delayTimelinePlan(basePlan, delay), [basePlan, delay]);
  const displayedDate = plan.dates.includes(date) ? date : plan.dates.includes(plan.edition.date) ? plan.edition.date : plan.dates[0] || '';
  const chart = useMemo(() => timelineWindow(plan, displayedDate), [plan, displayedDate]);
  const ops = raceOperations(state, editionId);
  const gates = (ops.gates || []).filter(gate => courseId === 'all' || gate.courseId === courseId);
  const allPosts = state.posts.filter(post => post.editionId === editionId);
  const points = useMemo(() => Object.fromEntries(state.courses.filter(course => course.editionId === editionId).map(course => {
    const result = courseStops(state, course, courseCoordinates(course, assets.traces)).stops;
    const linked = [['posts', 'Poste'], ['aidStations', 'Ravito']].flatMap(([collection, title]) => state[collection].filter(point => point.editionId === editionId && point.courseIds?.includes(course.id)).map(point => ({ key: `${collection}-${point.id}`, name: `${title} ${point.number || ''} · ${point.name || ''}` })));
    return [course.id, [...new Map([...result, ...linked, { key: 'finish', name: 'Arrivée' }].map(point => [point.key, point])).values()]];
  })), [state, editionId, assets.traces]);
  const courseName = id => plan.allCourses.find(course => course.id === id)?.name || 'Parcours retiré';
  const pointName = gate => gate.name || points[gate.courseId]?.find(point => point.key === gate.point)?.name || 'Point à vérifier';
  const openEditor = value => { setEditing(value); setFormError(''); action.setError(''); };
  function openGate(gate = null) {
    const target = gate?.courseId || (courseId !== 'all' ? courseId : plan.allCourses[0]?.id) || '';
    openEditor({ type: 'gate', original: gate, courseId: target, point: gate?.point || 'finish' });
  }
  function openRelay(draft = null) { openEditor({ type: 'relay', draft }); }
  function preview() { setSelectedPosts([]); openEditor({ type: 'schedules' }); }
  async function saveGate(event) {
    event.preventDefault(); setFormError('');
    const values = new FormData(event.currentTarget);
    const gate = { courseId: editing.courseId, point: editing.point, name: String(values.get('name') || '').trim(), time: values.get('time'), day: Number(values.get('day')) };
    if (!plan.allCourses.some(course => course.id === gate.courseId) || !points[gate.courseId]?.some(point => point.key === gate.point)) { setFormError('Choisissez un parcours et un point de contrôle.'); return; }
    if ((ops.gates || []).some(item => item.courseId === gate.courseId && item.point === gate.point && !(editing.original && item.courseId === editing.original.courseId && item.point === editing.original.point))) { setFormError('Une barrière existe déjà à ce point. Modifiez la barrière existante.'); return; }
    const next = updateRaceOperations(state, editionId, ops => {
      ops.gates = (ops.gates || []).filter(item => !(editing.original && item.courseId === editing.original.courseId && item.point === editing.original.point));
      ops.gates.push(gate);
    });
    if (await action.write(next)) setEditing(null);
  }
  async function saveRelay(event) {
    event.preventDefault(); setFormError('');
    const values = new FormData(event.currentTarget);
    const draft = { id: editing.draft?.id || uid(), postId: values.get('postId'), date: values.get('date'), endDate: values.get('endDate') || values.get('date'), start: values.get('start'), end: values.get('end'), required: Number(values.get('required')) };
    if (!allPosts.some(post => post.id === draft.postId) || !slotInterval(draft) || !Number.isInteger(draft.required) || draft.required < 1 || draft.required > 100) { setFormError('Vérifiez le poste, les dates, les heures et l’effectif nécessaire.'); return; }
    const next = updateRaceOperations(state, editionId, ops => {
      const drafts = ops.manualShifts || [], index = drafts.findIndex(item => item.id === draft.id);
      ops.manualShifts = index === -1 ? [...drafts, draft] : drafts.map(item => item.id === draft.id ? draft : item);
    });
    if (await action.write(next)) setEditing(null);
  }
  async function applySelected(event) {
    event.preventDefault(); setFormError('');
    try {
      if (await action.write(applyTimelineSchedules(state, editionId, plan, selectedPosts))) setEditing(null);
    } catch (error) { setFormError(error.message); }
  }
  const feedback = <><Feedback message={formError || action.error} kind="error"/><Feedback message={action.busy ? 'Enregistrement…' : action.notice} kind={action.busy ? 'loading' : 'success'}/></>;
  const pageActions = <div className="timeline-page-actions">
    <Button icon="plus" onClick={() => openGate()} disabled={!plan.allCourses.length}>Barrière horaire</Button>
    <Button icon="clock" primary onClick={preview} disabled={assets.loading}>Simuler les horaires</Button>
  </div>;

  return <section className="kelpost-timeline" aria-label="Frise des horaires">
    {headingActions ? createPortal(pageActions, headingActions) : pageActions}
    {!editing && feedback}
    {assets.loading && <Feedback message="Chargement des parcours et calcul des estimations…" kind="loading"/>}
    <div className="timeline-layout">
      <article className="timeline-card timeline-main-card">
        <header className="timeline-card-heading"><h2>Journée du {dateLabel(displayedDate)}</h2><Chip>Heures locales</Chip></header>
        <div className="timeline-controls">
          <label className="timeline-field">Parcours<select aria-label="Parcours de la frise" value={courseId} onChange={event => setCourseId(event.target.value)}><option value="all">Tous les parcours</option>{plan.allCourses.map(course => <option value={course.id} key={course.id}>{course.name}</option>)}</select></label>
          {plan.dates.length > 1 && <label className="timeline-field">Date<select aria-label="Date de la frise" value={displayedDate} onChange={event => setDate(event.target.value)}>{plan.dates.map(day => <option key={day} value={day}>{dateLabel(day)}</option>)}</select></label>}
          <label className="timeline-field timeline-delay">Retard simulé · <b><output htmlFor="timelineDelay">{delay} min</output></b><span className="timeline-range"><span>0</span><input id="timelineDelay" aria-label="Retard simulé" type="range" min="0" max="60" step="5" value={delay} onChange={event => setDelay(Number(event.target.value))}/><span>60</span></span></label>
        </div>
        {chart.rows.length ? <div className="timeline-chart-scroll" tabIndex="0" aria-label="Frise des parcours et des postes"><div className="timeline-chart">
          <span/>{chart.ticks.map((tick, index) => <span className="timeline-tick" key={index}>{clockLabel(tick)}</span>)}
          {chart.rows.map(row => {
            const valid = Number.isFinite(row.start) && Number.isFinite(row.end) && row.end > row.start;
            return <React.Fragment key={row.id}><div className="timeline-chart-label" title={row.label}>{row.label}</div><div className="timeline-chart-track">{valid ? <div className={`timeline-chart-bar ${row.estimated ? 'estimated' : row.critical ? 'critical' : ''}`} style={{ left: `${Math.max(0, (row.start - chart.min) / (chart.max - chart.min) * 100)}%`, width: `${Math.min(100, (row.end - row.start) / (chart.max - chart.min) * 100)}%` }} title={`${row.label} · ${clockLabel(row.start)} – ${clockLabel(row.end)}${row.estimated ? ' · Estimation' : ' · Présence prévue'}`} data-timeline-row={row.id}>{clockLabel(row.start)} – {clockLabel(row.end)}</div> : <small>Horaires à préciser</small>}</div></React.Fragment>;
          })}
        </div></div> : <Empty title="Aucun horaire à afficher">Ajoutez les parcours et les postes de cette édition.</Empty>}
        <div className="timeline-legend"><Chip tone="pink">Sécurité</Chip><Chip tone="mint">Présence prévue</Chip><Chip tone="yellow">Course estimée</Chip></div>
        <Note>Le curseur modifie uniquement les estimations. Les horaires enregistrés et les affectations validées restent inchangés jusqu’à l’application d’une sélection.</Note>
      </article>
      <aside className="timeline-card timeline-gates" aria-label="Barrières horaires">
        <header className="timeline-card-heading"><div><h2>Barrières horaires</h2><p>Points de contrôle à vérifier sur place.</p></div><Button icon="plus" onClick={() => openGate()} disabled={!plan.allCourses.length}>Ajouter</Button></header>
        {gates.map(gate => <div className="timeline-list-item" key={`${gate.courseId}:${gate.point}`}><div><b>{pointName(gate)}</b><p>{courseName(gate.courseId)}</p></div><strong>{clockLabel(Number(gate.time.slice(0, 2)) * 60 + Number(gate.time.slice(3)) + gate.day * 1440)}</strong><Button icon="edit" onClick={() => openGate(gate)}>Modifier</Button></div>)}
        {!gates.length && <Empty title="Aucune barrière">Ajoutez les points de contrôle de l’épreuve.</Empty>}
      </aside>
    </div>
    {assets.warnings.map(warning => <Feedback key={warning} kind="info" message={warning}/>)}
    <section className="timeline-card" aria-label="Relèves et plages de présence"><header className="timeline-card-heading"><div><h2>Relèves & plages de présence</h2><p>Plan de relèves préparatoire, à valider avant intégration au planning.</p></div><Button icon="plus" primary onClick={() => openRelay()} disabled={!allPosts.length}>Ajouter une relève</Button></header>
      <div className="timeline-table-scroll"><table className="org-detail-table"><thead><tr><th>Poste</th><th>Date et créneau</th><th>Effectif</th><th>État</th><th>Action</th></tr></thead><tbody>{plan.drafts.map(draft => {
        const post = allPosts.find(item => item.id === draft.postId);
        return <tr key={draft.id}><td data-label="Poste"><b>{post?.name || 'Poste retiré'}</b><small>P{post?.number || '—'}</small></td><td data-label="Date et créneau"><Slots slots={[draft]}/></td><td data-label="Effectif">{draft.required}</td><td data-label="État"><Chip tone="yellow">Brouillon de relève</Chip></td><td data-label="Action" className="timeline-row-actions"><Button icon="edit" onClick={() => openRelay(draft)}>Modifier</Button><Button icon="x" disabled={action.busy} onClick={() => action.write(updateRaceOperations(state, editionId, ops => { ops.manualShifts = (ops.manualShifts || []).filter(item => item.id !== draft.id); }))}>Retirer</Button></td></tr>;
      })}{!plan.drafts.length && <tr><td colSpan="5" className="timeline-empty-cell">Aucune relève préparée pour cette sélection.</td></tr>}</tbody></table></div>
      <Note>Ces plages sont des brouillons de planning. Elles ne modifient pas les horaires des postes ni les affectations validées.</Note>
    </section>
    <section className="timeline-card" aria-label="Horaires par poste"><header className="timeline-card-heading"><div><h2>Horaires par poste</h2><p>Comparer les horaires validés avec la suggestion calculée.</p></div><Button primary icon="eye" onClick={preview} disabled={assets.loading}>Prévisualiser</Button></header>
      <div className="timeline-table-scroll"><table className="org-detail-table"><thead><tr><th>Poste</th><th>Validé</th><th>Estimation</th><th>Impact</th></tr></thead><tbody>{plan.comparisons.map(item => <tr key={item.post.id}><td data-label="Poste"><b>P{item.post.number} · {item.post.name}</b><small>{(item.post.courseIds || []).map(courseName).join(' · ') || 'Parcours à préciser'}</small></td><td data-label="Validé"><Slots slots={item.current}/></td><td data-label="Estimation">{item.estimate ? <Slots slots={[{ date: item.estimate.date, endDate: item.estimate.endDate, start: item.estimate.startTime, end: item.estimate.endTime }]}/> : 'À préciser'}</td><td data-label="Impact"><Chip tone={item.assigned ? 'yellow' : ''}>{item.assigned ? `${item.assigned} personne(s) à vérifier` : 'Sans affectation'}</Chip></td></tr>)}{!plan.comparisons.length && <tr><td colSpan="4" className="timeline-empty-cell">Aucun poste pour cette sélection.</td></tr>}</tbody></table></div>
    </section>
    {editing?.type === 'gate' && <Modal title={editing.original ? 'Modifier une barrière horaire' : 'Ajouter une barrière horaire'} busy={action.busy} onClose={() => setEditing(null)}><form className="org-form" onSubmit={saveGate}>
      <label>Parcours<select required value={editing.courseId} onChange={event => setEditing({ ...editing, courseId: event.target.value, point: 'finish' })}>{plan.allCourses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}</select></label>
      <label>Point de contrôle<select required value={editing.point} onChange={event => setEditing({ ...editing, point: event.target.value })}>{points[editing.courseId]?.map(point => <option key={point.key} value={point.key}>{point.name}</option>)}</select></label>
      <label>Nom du contrôle<input key={`${editing.courseId}:${editing.point}`} name="name" required maxLength={150} defaultValue={editing.original?.name || points[editing.courseId]?.find(point => point.key === editing.point)?.name || ''}/></label>
      <div className="org-form-grid"><label>Heure limite<input name="time" type="time" required defaultValue={editing.original?.time || '17:30'}/></label><label>Jours après le départ<input name="day" type="number" min="0" max="41" required defaultValue={editing.original?.day || 0}/></label></div>
      {feedback}<div className="org-form-actions"><Button onClick={() => setEditing(null)} disabled={action.busy}>Annuler</Button><button className="primary-button" disabled={action.busy} type="submit">Enregistrer la barrière</button></div>
      {editing.original && <Button icon="x" disabled={action.busy} onClick={async () => { if (await action.write(updateRaceOperations(state, editionId, ops => { ops.gates = ops.gates.filter(gate => !(gate.courseId === editing.original.courseId && gate.point === editing.original.point)); }))) setEditing(null); }}>Retirer cette barrière</Button>}
    </form></Modal>}
    {editing?.type === 'relay' && <Modal title={editing.draft ? 'Modifier une relève' : 'Préparer une relève'} busy={action.busy} onClose={() => setEditing(null)}><form className="org-form" onSubmit={saveRelay}>
      <p>Définissez une plage distincte de présence pour un poste.</p>
      <label>Poste<select name="postId" required defaultValue={editing.draft?.postId || plan.posts[0]?.id || allPosts[0]?.id}>{allPosts.map(post => <option key={post.id} value={post.id}>P{post.number} · {post.name}</option>)}</select></label>
      <div className="org-form-grid"><label>Date<input name="date" type="date" required defaultValue={editing.draft?.date || displayedDate}/></label><label>Date de fin<input name="endDate" type="date" required defaultValue={editing.draft?.endDate || editing.draft?.date || displayedDate}/></label><label>Début<input name="start" type="time" required defaultValue={editing.draft?.start || '08:00'}/></label><label>Fin<input name="end" type="time" required defaultValue={editing.draft?.end || '10:00'}/></label></div>
      <label>Effectif nécessaire<input type="number" name="required" required min="1" max="100" defaultValue={editing.draft?.required || 1}/></label><Note>Brouillon uniquement. Ne remplace pas un horaire déjà validé.</Note>{feedback}
      <div className="org-form-actions"><Button onClick={() => setEditing(null)} disabled={action.busy}>Annuler</Button><button type="submit" className="primary-button" disabled={action.busy}>Enregistrer la relève</button></div>
    </form></Modal>}
    {editing?.type === 'schedules' && <Modal title="Prévisualiser les horaires" busy={action.busy} onClose={() => setEditing(null)}><form className="org-form" onSubmit={applySelected}>
      <p>Sélectionnez uniquement les postes sans affectation dont les estimations sont à valider.</p>
      {plan.comparisons.map(item => <label className="timeline-proposal" key={item.post.id}><input type="checkbox" name="schedule" value={item.post.id} checked={selectedPosts.includes(item.post.id)} disabled={!item.eligible || action.busy} onChange={event => setSelectedPosts(selected => event.target.checked ? [...selected, item.post.id] : selected.filter(id => id !== item.post.id))}/><span><b>P{item.post.number} · {item.post.name}</b><small>Actuel : {item.current.map(slot => `${slot.start} – ${slot.end}`).join(' / ') || 'À préciser'} → {item.estimate ? `${item.estimate.startTime} – ${item.estimate.endTime}${item.estimate.endDate !== item.estimate.date ? ` · fin le ${dateLabel(item.estimate.endDate)}` : ''}` : 'Estimation indisponible'}</small><Chip tone={item.assigned ? 'yellow' : ''}>{item.assigned ? 'Affecté : revoir manuellement' : item.eligible ? 'Modifiable' : 'Données à compléter'}</Chip>{item.current.length > 1 && <small>L’application remplacera les créneaux existants de ce poste par la plage estimée.</small>}</span></label>)}
      {!plan.comparisons.length && <Empty title="Aucun horaire calculable">Renseignez les parcours et les temps de passage.</Empty>}
      <Note>Aucun horaire déjà affecté ne sera écrasé. Les estimations doivent être vérifiées sur le terrain.</Note>{feedback}
      <div className="org-form-actions"><Button onClick={() => setEditing(null)} disabled={action.busy}>Annuler</Button><button type="submit" className="primary-button" disabled={action.busy || !selectedPosts.length}>Appliquer la sélection ({selectedPosts.length})</button></div>
    </form></Modal>}
  </section>;
}
