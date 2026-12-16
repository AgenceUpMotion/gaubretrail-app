import { coordinates, estimatePresence, formatClock, uid } from '../domain.js';
import { shiftDate } from '../features/race/timeline.mjs';
import { timelineRows } from '../features/race/model.mjs';
import { traceSegments } from '../map/kilometers.mjs';
import { geography } from './analysis-sources.mjs';
import { point, pair, spatialIndex } from './analysis-geometry.mjs';
import { detect } from './analysis-detections.mjs';
import { HttpError } from './errors.mjs';

const priority = ['Haute','Normale','Basse'];
const day = date => Date.parse(date+'T00:00:00Z') / 60000;

function schedule(hits, anchor) {
  const passages = hits.map(({route,km}) => {
    const { course, distance, date } = route;
    const entry = { courseId:course.id, name:course.name, km:+km.toFixed(3) };
    const estimate = estimatePresence([{ course, progress:km/distance }]);
    if (!estimate) return entry;
    const {first,last,leadMinutes,tailMinutes} = estimate.passages[0];
    const offset=date && anchor ? day(date)-day(anchor) : 0;
    return { ...entry, first:Math.round(first+offset), last:Math.round(last+offset), leadMinutes, tailMinutes };
  });
  const timed = passages.filter(p=>Number.isFinite(p.first));
  const periods = [];
  for (const p of timed.sort((a,b)=>(a.first-a.leadMinutes)-(b.first-b.leadMinutes))) {
    const start=p.first-p.leadMinutes, end=p.last+p.tailMinutes;
    if (periods.length && periods.at(-1).end>=start) periods.at(-1).end=Math.max(periods.at(-1).end,end);
    else periods.push({start,end});
  }
  const moments = [...new Set(timed.flatMap(p=>[p.first,p.last]))].sort((a,b)=>a-b);
  const overlaps = [];
  for (let i=1;i<moments.length;i++) {
    const start=moments[i-1],end=moments[i];
    const count=timed.filter(p=>p.first<=start && p.last>=end).length;
    if (count>1) overlaps.push({start,end,count});
  }
  const stamp = value => {
    const clock=formatClock(value);
    return { date:shiftDate(anchor,clock.dayOffset), time:clock.time };
  };
  const slots=anchor ? periods.map(p=>({date:stamp(p.start).date,start:stamp(p.start).time,endDate:stamp(p.end).date,end:stamp(p.end).time})) : [];
  return { anchor, passages, overlaps, slots, courseIds:[...new Set(passages.map(p=>p.courseId))] };
}

export async function analyzeRoutes(state, input, traceForCourse, env={}, loadGeography=geography) {
  const { editionId, courseIds, position } = input || {};
  const edition=state.editions.find(e=>e.id===editionId);
  if (!edition || !Array.isArray(courseIds) || !courseIds.length || courseIds.length>25 ||
      new Set(courseIds).size!==courseIds.length || (position!==undefined && !coordinates(position || {})))
    throw new HttpError(422,'Sélectionnez entre 1 et 25 parcours de la même édition et un emplacement valide.');
  const dates=new Map(timelineRows({...state,posts:[]},editionId).map(row=>[row.id,row.date]));
  const routes=[];
  let size=0;
  for (const id of courseIds) {
    const course=state.courses.find(c=>c.id===id && c.editionId===editionId);
    if (!course) throw new HttpError(422,'Parcours introuvable pour cette édition.');
    const segments=traceSegments(await traceForCourse(course));
    if (!segments.length || segments.some(line=>!Array.isArray(line) || line.length<2 ||
        line.some(c=>!Array.isArray(c)||!coordinates(point(c))))) throw new HttpError(422,'Trace invalide · '+course.name);
    for (const line of segments) size+=line.length;
    if (size>120000) throw new HttpError(422,'Trop de points. Réduisez la sélection.');
    routes.push({ course, segments, date:dates.get(course.id) });
  }
  const anchor=edition.date || routes.map(r=>r.date).filter(Boolean).sort()[0] || '';
  const index=spatialIndex(routes);
  if (position) {
    const hits=index.visits(pair(position),80);
    if (routes.some(r=>!hits.some(h=>h.route===r)))
      throw new HttpError(422,'Position à plus de 80 m d’un parcours concerné. Rapprochez le repère du tracé.');
    return schedule(hits,anchor);
  }
  const mode=input.roadSource ?? (input.useOsm===true?'auto':'offline');
  const { ways,warnings,sources }=await loadGeography(routes,mode,env);
  if (!anchor) warnings.push('Date de course inconnue. Renseignez les dates avant de planifier les présences.');
  if (routes.some(r=>r.segments.some(s=>s.some(c=>!Number.isFinite(c[2])))))
    warnings.push('Altimétrie incomplète. Certaines pentes ne peuvent pas être évaluées.');
  const groups=[];
  const groupAt=coords=>groups.find(g=>index.distance(coords,g.coords)<20);
  function add(coords,category,type,level,confidence,fact,check,source='Traces GeoJSON',branches=0,details={}) {
    let group=groupAt(coords);
    if (!group) {
      if (groups.length>=1200) throw new HttpError(422,'Trop de suggestions. Analysez moins de parcours à la fois.');
      group={coords,evidence:[]};
      groups.push(group);
    }
    if (details.junction || (branches && !group.evidence.some(e=>e.branches || e.junction))) group.coords=coords;
    if (!group.evidence.some(e=>e.type===type && e.source===source && e.fact===fact))
      group.evidence.push({category,type,priority:level,confidence,fact,check,source,branches,...details});
  }
  // A turn is context for an existing junction, never a site in its own right.
  function describeTurn(coords) {
    const group=groupAt(coords);
    if (group?.evidence.some(e=>e.branches))
      add(group.coords,'Orientation','Virage marqué','Normale','Faible','Changement de direction supérieur à 84° près du croisement.',
        'Vérifier si une autre direction peut prêter à confusion.');
  }
  detect(routes,index,ways,state,add,describeTurn);
  const suggestions=[];
  for (const {coords,evidence} of groups) {
    const main=evidence.sort((a,b)=>Number(Boolean(b.junction))-Number(Boolean(a.junction)) ||
      Number(Boolean(b.branches))-Number(Boolean(a.branches)) ||
      priority.indexOf(a.priority)-priority.indexOf(b.priority) ||
      Number(b.category==='Sécurité')-Number(a.category==='Sécurité'))[0];
    const timing=schedule(index.visits(coords),anchor);
    if (!timing.passages.length) continue;
    const { category,type,confidence }=main;
    const required=(category==='Sécurité'?2:1)+Math.max(1,...timing.overlaps.map(o=>o.count))-1;
    suggestions.push({ id:uid(),editionId,...point(coords),category,type,priority:main.priority,confidence,
      evidence,required,status:'pending', ...timing });
  }
  suggestions.sort((a,b)=>priority.indexOf(a.priority)-priority.indexOf(b.priority) || a.passages[0].km-b.passages[0].km);
  return { suggestions,warnings,sources };
}
