import {terrainRecords,terrainNames} from '../../lib/terrain-work.mjs';
import { eventName } from '../../lib/event-name.mjs';
import { coordinates, coverage, clockMinutes, durationMinutes, formatClock, estimatePresence, label, profile, routePosition } from '../../domain.js';
import { staffingGaps } from '../planning/model.mjs';
import { raceOperations } from '../../lib/race-state.mjs';
import { editionMissionAssignments, participates } from '../../lib/participation.mjs';

export const presenceLabels = { expected:'À confirmer', confirmed:'Confirmé', present:'Sur place', absent:'Absent' };
export const postStateLabels = { planned:'À préparer', ready:'Prêt', open:'Ouvert', closed:'Fermé' };
export const incidentLabels = { open:'Ouvert', handling:'Pris en charge', closed:'Résolu' };
export function operationalOverview(state, editionId) {
  const ops = raceOperations(state,editionId), assignments = state.assignments.filter(a => a.editionId === editionId), posts = state.posts.filter(p => p.editionId === editionId);
  const active = assignments.filter(a => participates(state.volunteers.find(v => v.id === a.volunteerId),editionId));
  const edition=state.editions.find(e=>e.id===editionId);
  const replacements=posts.flatMap(post=>staffingGaps(state,post,edition,true)
    .map(({slot,remaining})=>({post,slot,missing:remaining})));
  const uncovered=posts.filter(p=>coverage(state,p).status!=='Complet');
  return { assignments, posts, active, ops, replacements, uncoveredOnSite:uncovered, present:active.filter(a => ops.attendance[a.id]?.status === 'present').length, confirmed:active.filter(a => ['confirmed','present'].includes(ops.attendance[a.id]?.status)).length, absent:active.filter(a => ops.attendance[a.id]?.status === 'absent').length, incidents:ops.incidents.filter(i => i.status !== 'closed'), uncovered };
}
export function courseCoordinates(course, traces = {}) {
  const geojson = course.geojson || traces[course.id];
  return (geojson?.type === 'FeatureCollection' ? geojson.features : geojson?.type === 'Feature' ? [geojson] : []).filter(f => f.geometry?.type === 'LineString').flatMap(f => f.geometry.coordinates);
}
export async function fetchCourseTrace(course,fetcher=globalThis.fetch){
  const query=new URLSearchParams({editionId:course.editionId,courseId:course.id});
  const response=await fetcher(`./api/course-trace?${query}`,{cache:'no-store'});
  if(!response.ok)throw Error(`Trace indisponible pour ${course.name}.`);
  return response.json();
}
export async function loadEditionTraces(state, editionId, fetcher = globalThis.fetch) {
  const traces = {}, warnings = [];
  await Promise.all(state.courses.filter(c => c.editionId === editionId && !c.geojson && c.source).map(async course => {
    try { traces[course.id] = await fetchCourseTrace(course,fetcher); }
    catch { warnings.push(`Trace indisponible pour ${course.name}.`); }
  })); return { traces, warnings };
}
export function timelineRows(state, editionId, traces = {}) {
  const edition = state.editions.find(e => e.id === editionId);
  const courses = state.courses.filter(c => c.editionId === editionId);
  const rows = courses.map(course => { const start=clockMinutes(course.departureTime), duration=durationMinutes(course.lastDuration);return { id:course.id,kind:'course',label:course.name,date:course.date||edition.date||'',start,end:start+duration,color:course.color||'#181818',estimated:true }; });
  for (const post of state.posts.filter(p => p.editionId === editionId)) {
    const associated = courses.filter(c => !post.courseIds?.length || post.courseIds.includes(c.id)).map(course => ({course,coords:courseCoordinates(course,traces)})).filter(item => item.coords.length > 1 && coordinates(post) && routePosition(item.coords,post)?.distanceKm <= .1);
    const estimate = estimatePresence(associated,post);
    const date = post.date || edition.date || '';
    const slots = post.timeSlots?.length ? post.timeSlots : post.start && post.end ? [[post.start,post.end]] : [];
    if (slots.length) slots.forEach(([start,end],index) => rows.push({id:`${post.id}:${index}`,postId:post.id,kind:'post',label:`${post.number} · ${post.name}`,date,start:clockMinutes(start),end:clockMinutes(end)+(post.endDate&&post.endDate!==date?Math.round((Date.parse(post.endDate)-Date.parse(date))/86400000)*1440:0),estimated:false}));
    else if (estimate) { const toMinutes=value=>clockMinutes(value.time)+value.dayOffset*1440;rows.push({id:post.id,postId:post.id,kind:'post',label:`${post.number} · ${post.name}`,date,start:toMinutes(estimate.start),end:toMinutes(estimate.end),estimated:true}); }
    else rows.push({id:post.id,postId:post.id,kind:'post',label:`${post.number} · ${post.name}`,date,start:NaN,end:NaN,estimated:false});
  }
  return rows.sort((a,b)=>a.date.localeCompare(b.date)||(Number.isFinite(a.start)?a.start:Infinity)-(Number.isFinite(b.start)?b.start:Infinity));
}
export const clockLabel = minutes => { const value=formatClock(minutes);return value?`${value.time}${value.dayOffset?` (+${value.dayOffset} j)`:''}`:'À préciser'; };
export function supplyPlan(state,editionId) {
  const courses=state.courses.filter(c=>c.editionId===editionId),rules=raceOperations(state,editionId).supplyRules;
  const stations=state.aidStations.filter(a=>a.editionId===editionId).map(station=>{
    const linked=courses.filter(c=>station.courseIds?.includes(c.id));
    const complete=linked.length>0&&linked.every(c=>Number.isSafeInteger(c.participants));
    const passages=complete?linked.reduce((sum,c)=>sum+c.participants,0)*(station.passagesPerRunner||1):null;
    return {station,passages,items:rules.map(rule=>({ ...rule,quantity:passages===null?null:passages*rule.perPassage*(1+rule.marginPercent/100) }))};
  });
  const purchases=rules.map(rule=>{const quantity=stations.reduce((sum,station)=>sum+(station.items.find(item=>item.id===rule.id)?.quantity||0),0);return {...rule,quantity,packs:Math.ceil(Number(quantity.toFixed(8))/rule.packSize)};});
  return {stations,purchases,incomplete:stations.some(s=>s.passages===null)};
}
export function materialPlan(state, editionId) {
  const { logistics } = raceOperations(state, editionId);
  const names = new Map(state.equipmentTypes.map(type => [type.id, type.name]));
  const totals = new Map();
  const stops = [];
  for (const post of state.posts) {
    if (post.editionId !== editionId) continue;
    const delivery = logistics[post.id] || { items: [], driver: '', notes: '' };
    const planned = new Map();
    for (const { typeId, quantity } of post.equipmentNeeds || []) {
      planned.set(typeId, (planned.get(typeId) || 0) + quantity);
      totals.set(typeId, (totals.get(typeId) || 0) + quantity);
    }
    // A changed packing list must not erase a delivery or prevent its return.
    const actual = new Map(delivery.items.map(item => [item.typeId, item]));
    for (const { typeId, delivered } of delivery.items) {
      if (delivered && !planned.has(typeId)) planned.set(typeId, 0);
    }
    if (!planned.size) continue;
    const items = Array.from(planned, ([typeId, quantity]) => ({
      typeId, name: names.get(typeId) || typeId, planned: quantity,
      delivered: actual.get(typeId)?.delivered ?? 0,
      returned: actual.get(typeId)?.returned ?? 0,
    }));
    stops.push({ post, delivery, items });
  }
  const materials = state.equipmentTypes.filter(type => totals.has(type.id)).map(type => {
    const needed = totals.get(type.id), available = type.availableQuantity;
    return { type, needed, available, missing: Number.isInteger(available) ? Math.max(0, needed - available) : null };
  });
  const closingTime = ({ post }) => (post.endDate || post.date || '9999-12-31') + 'T' + (post.end || '99:99');
  stops.sort((a, b) => closingTime(a).localeCompare(closingTime(b)));
  return { materials, stops };
}
export const communicationTemplates = [
  {id:'call',title:'Appel à bénévoles',offset:-30,subject:'{edition} · Rejoignez notre équipe',body:'Bonjour {prenom},\n\nNous préparons {edition} le {date}. Merci de nous indiquer vos disponibilités.\n\n{signature}'},
  {id:'briefing',title:'Convocation',offset:-7,subject:'{edition} · Vos missions',body:'Bonjour {prenom},\n\nMerci de rejoindre l’équipe pour {edition} !\n{date}\n\nVos missions :\n{missions}\n\nRetrouvez vos consignes et confirmez votre présence dans votre espace personnel :\n{lien}\n\nÀ très vite,\n{signature}'},
  {id:'reminder',title:'Rappel avant la course',offset:-1,subject:'{edition} · Votre rendez-vous approche',body:'Bonjour {prenom},\n\nRetrouvez vos horaires et consignes :\n{missions}\n\nVotre espace personnel : {lien}\n\n{signature}'},
  {id:'thanks',title:'Remerciements',offset:1,subject:'{edition} · Merci pour votre aide',body:'Bonjour {prenom},\n\nMerci pour votre participation à {edition}. Vos retours nous aideront à préparer la prochaine édition.\n\n{signature}'}
];
export function communicationDateLabel(value) {
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? 'Date à préciser' : date.toLocaleDateString('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
}

export function renderCommunication(template, state, editionId, volunteer, link = '', signature = 'L’équipe de ' + eventName(state.settings)) {
  const edition = state.editions.find(item => item.id === editionId);
  const posts = new Map(state.posts.filter(post => post.editionId === editionId).map(post => [post.id, post]));
  const assignments = editionMissionAssignments(state, editionId).filter(assignment => assignment.volunteerId === volunteer.id)
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.start || '').localeCompare(b.start || ''));
  const postMissions = assignments.map(assignment => {
    const post = posts.get(assignment.postId);
    const title = [post.number && `Poste ${post.number}`, post.name].filter(Boolean).join(' – ');
    const start = assignment.start?.replace(':', 'h') || 'Début à préciser';
    const end = assignment.end?.replace(':', 'h') || 'Fin à préciser';
    const day = assignment.date === edition.date ? '' : communicationDateLabel(assignment.date);
    const nextDay = assignment.endDate && assignment.endDate !== assignment.date ? ` (fin le ${communicationDateLabel(assignment.endDate)})` : '';
    const contact = post.publicContactPhone && `Référent : ${post.publicContactPhone}`;
    const details = [day, `${start} – ${end}${nextDay}`, post.postType, contact].filter(Boolean).join(' · ');
    return `• ${title}\n  ${details}`;
  });
  const terrainMissions=terrainRecords(state,editionId).filter(({item})=>item.terrainVolunteerId===volunteer.id).map(({kind,item})=>{
    const details=[terrainNames[kind],item.deadline||item.date,item.unmarkDate?'Débalisage : '+item.unmarkDate:''].filter(Boolean).join(' · ');
    return '• '+(item.name||item.label||'Intervention terrain')+'\n  '+details;
  });
  const missions=[...postMissions,...terrainMissions].join('\n')||'L’organisation vous communiquera vos missions.';
  const values = {
    prenom: volunteer.firstName || label(volunteer), nom: volunteer.lastName || '', edition: edition.name,
    date: communicationDateLabel(edition.date), missions, lien: link || '[lien personnel]', signature,
  };
  const replace = text => String(text).replace(/\{(prenom|nom|edition|date|missions|lien|signature)\}/g, (_, key) => values[key]);
  return { subject: replace(template.subject), text: replace(template.body) };
}
export function editionContacts(state,editionId) {
  const ids=new Set(state.assignments.filter(a=>a.editionId===editionId).map(a=>a.volunteerId));
  return state.volunteers.filter(v=>participates(v,editionId)&&(ids.has(v.id)||v.organizationMember)).sort((a,b)=>label(a).localeCompare(label(b),'fr'));
}
