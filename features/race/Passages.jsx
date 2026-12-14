import React,{useMemo,useState} from 'react';
import {courseStops,simulatePassages} from './checkpoints.mjs';
import {clockLabel,courseCoordinates} from './model.mjs';
import {raceOperations,updateRaceOperations} from '../../lib/race-state.mjs';

export function Passages({state,editionId,traces,action}){
  const courses=state.courses.filter(c=>c.editionId===editionId);
  const [selected,select]=useState('');
  const course=courses.find(c=>c.id===selected)||courses[0];
  const [delay,setDelay]=useState(0);
  const gates=raceOperations(state,editionId).gates||[];
  const route=useMemo(()=>course&&courseStops(state,course,courseCoordinates(course,traces)),[state,course,traces]);
  if(!course)return null;
  const rows=simulatePassages(course,route.stops,gates,delay);
  function save(key,time,day){
    action.write(updateRaceOperations(state,editionId,ops=>{
      ops.gates=gates.filter(g=>g.courseId!==course.id||g.point!==key);
      if(time)ops.gates.push({courseId:course.id,point:key,time,day});
    }));
  }
  return <section className="dashboard-card passages">
    <div className="race-section-heading"><h2>Passages et barrières horaires</h2>
      <select aria-label="Parcours à simuler" value={course.id} onChange={e=>{select(e.target.value);setDelay(0);}}>
        {courses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </div>
    {!rows.length?<p>Importez un tracé pour classer les postes par kilomètre.</p>:<>
      <p>Départ prévu à {course.departureTime||'préciser'} · {route.stats.distance.toFixed(2)} km mesurés. Les horaires sont estimés. Vérifiez les passages multiples sur les boucles.</p>
      <label className="delay">Retard simulé au départ <strong>+{delay} min</strong>
        <input type="range" min="0" max="120" step="5" value={delay} onChange={e=>setDelay(Number(e.target.value))}/>
        <button type="button" onClick={()=>setDelay(0)}>Réinitialiser</button>
      </label>
      <p role="status">{rows.filter(r=>r.late).length} dépassement(s) estimé(s). Le retard simulé ne change ni les horaires enregistrés ni le roadbook.</p>
      {rows.map(row=>{
        const gate=gates.find(g=>g.courseId===course.id&&g.point===row.key);
        return <article className="stop" key={course.id+row.key}>
          <div><small>KM {row.km.toFixed(1)}</small><h3>{row.name}</h3></div>
          <div><small>Premier → dernier</small><strong>{clockLabel(row.first)} → {clockLabel(row.last)}</strong></div>
          <div><small>Barrière horaire</small><strong>{gate?clockLabel(row.cutoff):'Aucune'}</strong>
            {row.late>0&&<b className="late">+{row.late} min</b>}</div>
          <details key={gate?.time+':'+gate?.day}><summary>{gate?'Modifier':'Définir'}</summary>
            <form onSubmit={e=>{e.preventDefault();const data=new window.FormData(e.currentTarget);save(row.key,data.get('time'),Number(data.get('day')));}}>
              <label>Heure limite<input type="time" required name="time" defaultValue={gate?.time||''}/></label>
              <label>Jours après le départ<input type="number" min="0" max="41" name="day" required defaultValue={gate?.day||0}/></label>
              <button disabled={action.busy}>Enregistrer</button>
              {gate&&<button type="button" disabled={action.busy} onClick={()=>save(row.key,null)}>Retirer</button>}
            </form>
          </details>
        </article>;
      })}
      {!!route.unplaced.length&&<p role="alert">Points liés sans coordonnées ou à plus de 100 m du tracé · {route.unplaced.join(', ')}</p>}
    </>}
  </section>;
}
