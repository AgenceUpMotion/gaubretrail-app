import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { formatClock, label, runnerProgressAt } from '../../domain.js';
import { eventName } from '../../lib/event-name.mjs';
import { coursePreview } from '../../map/course-preview.mjs';
import { courseColor } from '../../map/kilometers.mjs';
import ActionIcon from '../../components/ui/ActionIcon';
import { CourseVisual } from './CoursesPage';
import { passageContacts, simulationAt, simulationCourses, simulationRange, simulationRoute } from './live-model.mjs';
import { PageFeedback, usePageAction } from './PagePrimitives';
import { createLivePlayback } from './live-playback.mjs';
import PlaybackControls from './PlaybackControls';

function clock(value) {
  const result = formatClock(value);
  return `${result.time}${result.dayOffset ? ` (+${result.dayOffset} j)` : ''}`;
}

function runnerLabel(runner) {
  if (!runner) return 'Temps incomplet';
  if (runner.state === 'before') return 'Avant départ';
  if (runner.state === 'finished') return 'Arrivé';
  return `${Math.round(runner.progress * 100)} %`;
}

function TimeControls({ at, range, playback }) {
  const update = playback.seek;
  return <div className="live-time">
    <label htmlFor="liveTime">Heure simulée</label>
    <output htmlFor="liveTime">{clock(at)}</output>
    <div className="timeline-range">
      <span>{clock(range.start)}</span>
      <input id="liveTime" type="range" min={range.start} max={range.end} value={at} step="1"
        aria-valuetext={clock(at)} onChange={event => update(Number(event.target.value))}/>
      <span>{clock(range.end)}</span>
    </div>
    <PlaybackControls playback={playback} range={range}/>
    <div className="live-steps">
      <button id="liveStart" onClick={() => update(range.start)}>Début</button>
      <button id="liveBack" onClick={() => update(at - 5)}>− 5 min</button>
      <button id="liveForward" onClick={() => update(at + 5)}>+ 5 min</button>
      <button id="liveEnd" onClick={() => update(range.end)}>Fin</button>
    </div>
  </div>;
}

function CourseProgress({ course, at, selected, onSelect }) {
  const first = runnerProgressAt(course, at, 'firstDuration');
  const progress = first?.progress ?? 0;
  const km = (Number(course.distance) * progress).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  return <button className="live-course" data-live-leader={course.id} aria-pressed={selected} onClick={onSelect}>
    <span><b>{course.name}</b> · {course.distance} km</span>
    <span className={`reference-chip${selected ? ' mint' : ''}`}>
      {selected && <ActionIcon name="check"/>}{selected ? 'Sélectionné' : 'Voir le détail'}
    </span>
    <small>Départ {course.departureTime} · {first?.state === 'running'
      ? <>Premier à {runnerLabel(first)} · <span>≈ {km} km</span></>
      : first?.state === 'finished' ? 'Premier arrivé' : runnerLabel(first)}</small>
    <span className="live-progress" aria-hidden="true">
      <span style={{ width: `${progress * 100}%`, backgroundColor: courseColor(course) }}/>
    </span>
  </button>;
}

function Proximity({ model, selectCourse }) {
  if (!model.leaders.length) return <p className="timeline-note"><ActionIcon name="info"/>Aucun premier coureur à situer sur la carte à cette heure.</p>;
  if (!model.risks.length) return <p className="timeline-note"><ActionIcon name="check"/>Aucun rapprochement de leaders à moins de 150 m à cette heure.</p>;
  return <aside className="live-risks">
    <strong><ActionIcon name="alert"/>Risque de croisement</strong>
    {model.risks.map(({ a, b, distance }) =>
      <button key={`${a.course.id}:${b.course.id}`} data-live-risk-a={a.course.id} data-live-risk-b={b.course.id}
        onClick={() => selectCourse(a.course.id)}>
        {a.course.name} et {b.course.name} à environ {Math.round(distance)} m
      </button>
    )}
    <small>Les premiers sont à moins de 150 m à vol d’oiseau. Vérifiez le tracé sur la carte.</small>
  </aside>;
}

function PostAlert({ state, editionId, course, post, arrival, at, onMap }) {
  const people = passageContacts(state, editionId, course, post, arrival);
  return <article className="live-post">
    <header>
      <time className="reference-chip yellow">{clock(arrival)}</time>
      <strong>{post.number} · {post.name}</strong>
    </header>
    <small>Premier concurrent estimé dans {Math.max(0, Math.round(arrival - at))} min</small>
    {people.map(person => {
      const text = `Bonjour ${label(person)}, le premier concurrent du ${course.name} est estimé vers ${clock(arrival)} à votre poste ${post.number} · ${post.name}. Merci de vous tenir prêt.`;
      return <div className="live-contact" key={person.id}>
        <b>{label(person)}</b>
        {person.phone && <a href={`sms:${person.phone.replace(/[^+\d]/g,'')}?body=${encodeURIComponent(text)}`}><ActionIcon name="message"/>SMS</a>}
        {person.email && <a href={`mailto:${person.email}?subject=${encodeURIComponent(eventName(state.settings)+' · passage imminent')}&body=${encodeURIComponent(text)}`}><ActionIcon name="mail"/>E-mail</a>}
      </div>;
    })}
    {!people.length && <small>Aucun commissaire affecté à l’heure estimée</small>}
    <button data-live-post={post.id} onClick={onMap}><ActionIcon name="pin"/>Voir le poste</button>
  </article>;
}

export default function LivePage({ state, editionId, api }) {
  const courses = useMemo(() => simulationCourses(state, editionId), [state, editionId]);
  const range = simulationRange(courses), saved = api.getLive();
  const [playback] = useState(() => api.playback ?? createLivePlayback(saved.time));
  const { time } = useSyncExternalStore(playback.subscribe, playback.getSnapshot);
  const [courseId, setCourseId] = useState(saved.courseId);
  const [traces, setTraces] = useState({}), [loading, setLoading] = useState(true);
  const action = usePageAction();
  const course = courses.find(item => item.id === courseId) || courses[0];
  const trace = traces[course?.id];
  const preview = useMemo(() => coursePreview(trace), [trace]);
  const route = useMemo(() => simulationRoute(state, editionId, course, trace), [state, editionId, course, trace]);
  const at = range ? Math.max(range.start, Math.min(range.end, Number.isFinite(time) ? time : range.start)) : 0;
  const model = useMemo(() => simulationAt(courses, traces, route, at), [courses, traces, route, at]);

  useEffect(() => { playback.setRange(range); }, [playback, range?.start, range?.end]);
  useEffect(() => () => { if (!api.playback) playback.pause(); }, [playback, api.playback]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all(courses.map(async item => {
      try { return [item.id, await api.loadTrace(item)]; }
      catch { return [item.id, null]; }
    })).then(entries => {
      if (active) {
        setTraces(Object.fromEntries(entries));
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [courses, api.loadTrace]);
  useEffect(() => { if (course) api.setLive(at, course.id); }, [at, course?.id]);

  if (!range) return <section data-react-feature="live">
    <div className="timeline-card timeline-empty">
      <span className="reference-icon-tile"><ActionIcon name="clock"/></span>
      <h3>Aucun parcours à simuler</h3>
      <p>Renseignez l’heure de départ ainsi que les temps du premier et du dernier participant sur au moins un parcours pour utiliser la simulation.</p>
    </div>
  </section>;

  const hasTrace = model.coords.length >= 2;

  return <section data-react-feature="live" className="live-page">
    <PageFeedback action={action}/>
    <div className="reference-live-hero">
      <div>
        <span className="eyebrow">KELPOST LIVE · SIMULATION</span>
        <h2>Où en sont les courses ?</h2>
        <p>Les positions sont estimées à partir des horaires renseignés, sans suivi GPS en direct.</p>
      </div>
      <button className="primary-button" id="liveShowMap" disabled={action.busy} onClick={() => action.run(() => api.showLeaders(courses))}>
        <ActionIcon name="map"/>Voir les leaders sur la carte
      </button>
    </div>
    <div className="timeline-layout">
      <section className="timeline-card">
        <header className="timeline-card-heading">
          <div><h2>Progression estimée</h2><p>Sélectionnez un parcours pour voir ses prochains passages.</p></div>
          {!loading && <span className="reference-chip">{model.leaders.length} sur la carte</span>}
        </header>
        <TimeControls at={at} range={range} playback={playback}/>
        <div className="live-courses">
          {courses.map(item => <CourseProgress key={item.id} course={item} at={at}
            selected={item.id === course.id} onSelect={() => setCourseId(item.id)}/>)}
        </div>
        {!loading && <Proximity model={model} selectCourse={setCourseId}/>}
        {preview && <CourseVisual course={course} result={preview}/>}
      </section>
      <section className="timeline-card">
        <header className="timeline-card-heading">
          <div><h2>Prochains passages</h2><p>Commissaires à prévenir dans les 20 prochaines minutes.</p></div>
        </header>
        <label className="timeline-field">Parcours
          <select id="liveCourse" value={course.id} onChange={event => setCourseId(event.target.value)}>
            {courses.map(item => <option key={item.id} value={item.id}>{item.name} · {item.distance} km</option>)}
          </select>
        </label>
        <div className="live-pair">
          {[['Premier', 'firstDuration'], ['Dernier', 'lastDuration']].map(([title, field]) =>
            <div key={field}>
              <span className={`reference-chip ${field === 'firstDuration' ? 'mint' : 'pink'}`}>{title}</span>
              <b>{runnerLabel(runnerProgressAt(course, at, field))}</b>
              <small>Temps prévu · {course[field]}</small>
            </div>
          )}
        </div>
        {loading && !hasTrace ? <p className="timeline-note" role="status">Chargement des tracés…</p>
          : !hasTrace ? <p className="timeline-note"><ActionIcon name="info"/>La trace de ce parcours est absente. Impossible de situer les coureurs et les postes sur la carte.</p>
          : model.posts.length ? <>
            <h3>{model.posts.length} poste{model.posts.length > 1 ? 's' : ''} à prévenir</h3>
            {model.posts.map(({ post, arrival }) => <PostAlert key={post.id} {...{state, editionId, course, post, arrival, at}}
              onMap={() => action.run(() => api.map(post, 'posts'))}/>)}
          </> : <div className="timeline-empty">
            <span className="reference-icon-tile yellow"><ActionIcon name="info"/></span>
            <h3>Aucun passage imminent</h3>
            <p>Aucun premier passage prévu dans les 20 prochaines minutes pour ce parcours.</p>
          </div>}
      </section>
    </div>
  </section>;
}
