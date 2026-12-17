import { coordinates, normalize, profile, scoped } from '../../domain.js';
import { traceSegments } from '../../map/kilometers.mjs';
import { aidTeam } from './page-model.mjs';

export const types = {
  sign: ['Panneau', 'Panneaux', 'flag'],
  brush: ['Débroussaillage', 'Débroussaillage', 'tree'],
  marking: ['Balisage', 'Balisage', 'route'],
  aid: ['Ravitaillement', 'Ravitaillements', 'water'],
  danger: ['Danger', 'Dangers', 'alert'],
  barrier: ['Barrière', 'Barrières', 'shield'],
};
export const terrainIcons = {
  sign: 'panneau-terrain',
  brush: 'debroussaillage',
  marking: 'balisage',
  aid: 'ravito',
  danger: 'danger',
  barrier: 'barriere',
};
export const terrainIcon = kind => '/assets/kelpost-map/' + terrainIcons[kind] + '.svg';
export const operations = { sign: 'signs', brush: 'brushZones', marking: 'markingSections' };
export const states = { todo: 'À faire', progress: 'En cours', done: 'Terminé' };
export const stages = { to_mark: 'À baliser', progress: 'En cours', marked: 'Balisé', to_unmark: 'À débaliser', unmarked: 'Débalisé' };
export const colors = { todo: '#FA65A5', progress: '#FCFE47', done: '#91E0C3', remove: '#D8C8F2' };
export const fmt = n => Number(n || 0).toLocaleString('fr-FR', {maximumFractionDigits:2});
export const titleOf = item => item.label || item.name || 'Sans nom';
export const dateOf = item => item.status==='to_unmark' ? item.unmarkDate || item.date || '' : item.deadline || item.date || '';
export const validPoint = p => Array.isArray(p) && coordinates({lng:p[0],lat:p[1]});
export const isShape = kind => kind === 'brush' || kind === 'marking';

export function statusOf(kind,item) {
  if (kind === 'marking') return item.status === 'to_unmark' ? 'remove'
    : ['marked','unmarked'].includes(item.status) ? 'done' : item.inProgress ? 'progress' : 'todo';
  return item.done ? 'done' : item.inProgress ? 'progress' : 'todo';
}

export function statusPatch(kind,value) {
  if (kind === 'marking') return {status:value === 'progress' ? 'to_mark' : value, inProgress:value === 'progress'};
  return {done:value === 'done', inProgress:value === 'progress'};
}

export function terrainRows(state,editionId,data) {
  const rows = [];
  function add(kind,item) {
    const status = statusOf(kind,item);
    const points = isShape(kind) ? (item.coordinates || []).filter(validPoint) :
      coordinates(item) ? [[item.lng,item.lat]] : [];
    rows.push({kind,item,status,points,key:kind+':'+item.id,
      team: (item.terrainVolunteerId && state.volunteers.filter(v=>v.id===item.terrainVolunteerId).map(v=>[v.firstName,v.lastName].filter(Boolean).join(' '))[0]) || (kind === 'aid' && aidTeam(state,editionId,item)) || item.manager || '',
      note: kind === 'aid' ? item.information : operations[kind] ? item.note : item.notes});
  }
  for (const [kind,key] of Object.entries(operations)) for (const item of data[key] || []) add(kind,item);
  for (const item of scoped(state,'aidStations',editionId)) add('aid',item);
  for (const item of scoped(state,'mapElements',editionId)) {
    const label = normalize(item.kind).trim();
    if (label === 'danger' || label === 'barriere') add(label === 'danger' ? 'danger' : 'barrier',item);
  }
  return rows;
}

// Preserve gaps in multi-part traces. Only adjoining segments may form one section.
export function pathsOf(trace) {
  const paths = [];
  for (const line of traceSegments(trace)) {
    if (line.length < 2 || !line.every(validPoint)) continue;
    const points = line.map(p=>p.slice(0,2));
    const last = paths.at(-1)?.at(-1);
    if (last && last[0] === points[0][0] && last[1] === points[0][1])
      paths[paths.length-1] = paths.at(-1).concat(points.slice(1));
    else paths.push(points);
  }
  return paths;
}

// Project onto each edge, not just GPX vertices. This also handles sparse traces.
export function snap(paths,point,limit=100) {
  const scale = Math.cos(point[1]*Math.PI/180);
  let nearest;
  for (const [part,line] of paths.entries()) {
    for (let i=1;i<line.length;i++) {
      const a=line[i-1], b=line[i];
      const dx=(b[0]-a[0])*scale, dy=b[1]-a[1], length=dx*dx+dy*dy;
      if (!length) continue;
      const t=Math.max(0,Math.min(1,((point[0]-a[0])*scale*dx+(point[1]-a[1])*dy)/length));
      const projected=[a[0]+t*(b[0]-a[0]),a[1]+t*dy];
      const metres=111320*Math.hypot((projected[0]-point[0])*scale,projected[1]-point[1]);
      if (!nearest || metres<nearest.metres) nearest={part,index:i-1+t,point:projected,metres};
    }
  }
  if (!nearest || nearest.metres>limit) throw Error('Cliquez plus près du tracé sélectionné.');
  return nearest;
}

export function sectionOf(paths,start,end) {
  if (start.part!==end.part) throw Error('Tracé discontinu. Choisissez deux points sur le même tronçon.');
  const line=paths[start.part];
  let a=start, b=end;
  if (a.index>b.index) [a,b]=[b,a];
  const coordinates=[a.point,...line.slice(Math.floor(a.index)+1,Math.ceil(b.index)),b.point];
  const lengthKm=profile(coordinates).distance;
  if (lengthKm<0.001) throw Error('Choisissez deux points distincts.');
  return {coordinates,lengthKm};
}

export function areaOf(points) {
  if (points.length<3) return 0;
  const xScale=111320*Math.cos(points[0][1]*Math.PI/180);
  const local=points.map(([x,y])=>[(x-points[0][0])*xScale,(y-points[0][1])*111320]);
  let sum=0;
  for (let i=1;i<local.length;i++) sum+=local[i-1][0]*local[i][1]-local[i-1][1]*local[i][0];
  return Math.abs(sum)/2;
}

export function measure(kind,points) {
  if (kind==='brush') return fmt(Math.round(areaOf(points)))+' m²';
  if (kind==='marking') return fmt(profile(points).distance)+' km';
  return '';
}

export function geometryPatch(kind,points) {
  if (!points.length || !points.every(validPoint)) throw Error('Indiquez une position sur la carte.');
  if (kind==='brush') {
    const area=areaOf(points);
    if (points.length<3 || area<1) throw Error('Délimitez une zone avec au moins trois points non alignés.');
    return {coordinates:points,area};
  }
  if (kind==='marking') {
    const lengthKm=profile(points).distance;
    if (lengthKm<0.001) throw Error('Indiquez un début et une fin de secteur.');
    return {coordinates:points,lengthKm};
  }
  return {lng:points[0][0],lat:points[0][1]};
}

export function sectorKm(points,lines){
  if(points.length<2||!lines?.length)return null;
  try{
    const a=snap(lines,points[0]),b=snap(lines,points.at(-1));
    const at=anchor=>lines.slice(0,anchor.part).reduce((sum,line)=>sum+profile(line).distance,0)+profile([...lines[anchor.part].slice(0,Math.floor(anchor.index)+1),anchor.point]).distance;
    return [at(a),at(b)].sort((x,y)=>x-y);
  }catch{return null;}
}
