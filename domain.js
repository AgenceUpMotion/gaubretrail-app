// Shared by the browser and server. No DOM, storage or network dependencies.
import { isMissionAssignment, participates, validAvailability } from './lib/participation.mjs';
import { validateRaceOperations } from './lib/race-state.mjs';
import { terrainKeys } from './lib/terrain-options.mjs';
import { validateTerrainWork } from './lib/terrain-work.mjs';
import { parcelReference, shareParcels } from './lib/parcels.mjs';
import { migratePhotoLocations } from './lib/photographers.mjs';
import { registrationLabels } from './lib/editions.mjs';
export const normalizeOrganization = state => migratePhotoLocations(shareParcels(state));
export const collections=['editions','courses','volunteers','assignments','posts','aidStations','owners','parcels','equipmentTypes','equipment','providerTypes','providers','messages','mapElements'];
export const uid=()=>crypto.randomUUID();
export const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export const label=v=>v?.name||v?.company||[v?.firstName,v?.lastName].filter(Boolean).join(' ')||'—';
export const scoped=(s,key,e)=>s[key].filter(r=>r.editionId===e);
export const coordinates=r=>Number.isFinite(r.lat)&&Number.isFinite(r.lng)&&Math.abs(r.lat)<=90&&Math.abs(r.lng)<=180;
// Compare event wall-clock slots consistently on every device, irrespective of its timezone.
// Date.parse is deliberately guarded: some engines interpret strings containing
// "undefined" as a valid date around the year 2000.
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);
const validTime=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const validDuration=value=>typeof value==='string'&&/^\d{1,3}:[0-5]\d$/.test(value)&&durationMinutes(value)>0;
const validBrandColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const validBrandLogo=value=>{
  if(typeof value!=='string')return false;
  const match=/^data:image\/(?:png|jpeg|webp);base64,([a-z0-9+/]+={0,2})$/i.exec(value);
  return !!match&&match[1].length%4===0&&match[1].length*3/4-(match[1].match(/=+$/)?.[0].length||0)<=300000;
};
export function durationMinutes(value){const match=String(value??'').match(/^(\d{1,3}):([0-5]\d)$/);return match?Number(match[1])*60+Number(match[2]):NaN;}
export function clockMinutes(value){if(!validTime(value))return NaN;const [hours,minutes]=value.split(':').map(Number);return hours*60+minutes;}
export function formatClock(totalMinutes){if(!Number.isFinite(totalMinutes))return '';const rounded=Math.round(totalMinutes),dayOffset=Math.floor(rounded/1440),withinDay=((rounded%1440)+1440)%1440;return {time:`${String(Math.floor(withinDay/60)).padStart(2,'0')}:${String(withinDay%60).padStart(2,'0')}`,dayOffset};}
// Timing checkpoints describe elapsed durations since the start. Between two
// checkpoints the simulated runner keeps a constant pace for that segment.
function timingPoints(course,durationField){
  const duration=durationMinutes(course?.[durationField]);
  if(!Number.isFinite(duration))return null;
  const distance=Number(course?.distance);
  const checkpoints=Array.isArray(course?.intermediateTimes)&&distance>0?course.intermediateTimes
    .map(point=>({progress:Number(point.km)/distance,elapsed:durationMinutes(point[durationField])}))
    .filter(point=>point.progress>0&&point.progress<1&&point.elapsed>0&&point.elapsed<duration)
    .sort((a,b)=>a.progress-b.progress):[];
  return [{progress:0,elapsed:0},...checkpoints,{progress:1,elapsed:duration}];
}
export function runnerPassageAt(course,progress,durationField){
  const departure=clockMinutes(course?.departureTime),points=timingPoints(course,durationField);
  if(!Number.isFinite(departure)||!Number.isFinite(progress)||!points)return NaN;
  const target=Math.max(0,Math.min(1,progress));
  for(let i=1;i<points.length;i++)if(target<=points[i].progress){const a=points[i-1],b=points[i],ratio=(target-a.progress)/(b.progress-a.progress);return departure+a.elapsed+(b.elapsed-a.elapsed)*ratio;}
  return departure+points.at(-1).elapsed;
}
export function runnerProgressAt(course,atMinutes,durationField){
  const departure=clockMinutes(course?.departureTime),points=timingPoints(course,durationField);
  if(!Number.isFinite(atMinutes)||!Number.isFinite(departure)||!points)return null;
  const duration=points.at(-1).elapsed,elapsed=atMinutes-departure;
  if(elapsed<0)return {state:'before',progress:0,departure,duration};
  if(elapsed>duration)return {state:'finished',progress:1,departure,duration};
  for(let i=1;i<points.length;i++)if(elapsed<=points[i].elapsed){const a=points[i-1],b=points[i],ratio=(elapsed-a.elapsed)/(b.elapsed-a.elapsed);return {state:'running',progress:a.progress+(b.progress-a.progress)*ratio,departure,duration};}
  return {state:'running',progress:1,departure,duration};
}
const segmentKm=(a,b)=>{const rad=Math.PI/180,h=Math.sin((b[1]-a[1])*rad/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin((b[0]-a[0])*rad/2)**2;return 12742*Math.asin(Math.min(1,Math.sqrt(h)));};
export function coordinateAtProgress(coords,progress){
  if(!Array.isArray(coords)||coords.length<2||!Number.isFinite(progress))return null;
  const lengths=[];let total=0;
  for(let i=1;i<coords.length;i++){const length=segmentKm(coords[i-1],coords[i]);lengths.push(length);total+=length;}
  if(!total)return coords[0]?.slice(0,2)||null;
  let target=Math.max(0,Math.min(1,progress))*total;
  for(let i=1;i<coords.length;i++){const length=lengths[i-1];if(target<=length||i===coords.length-1){const ratio=length?target/length:0,a=coords[i-1],b=coords[i];return [a[0]+(b[0]-a[0])*ratio,a[1]+(b[1]-a[1])*ratio];}target-=length;}
  return coords.at(-1)?.slice(0,2)||null;
}
// Return the progress (0..1) and distance of the closest point on a course trace.
export function routePosition(coords,point){
  if (!Array.isArray(coords) || !coordinates(point)) return null;
  const segments = Array.isArray(coords[0]?.[0]) ? coords : [coords];
  const scaleX = Math.cos(point.lat * Math.PI / 180), px = point.lng * scaleX, py = point.lat;
  let total = 0, bestDistance = Infinity, bestTravelled = 0;
  for (const segment of segments) {
    for (let i = 1; i < segment.length; i++) {
      const a = segment[i - 1], b = segment[i], length = segmentKm(a, b);
      if (!length) continue;
      const ax = a[0] * scaleX, ay = a[1], dx = b[0] * scaleX - ax, dy = b[1] - ay;
      const ratio = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
      const distance = (px - (ax + dx * ratio)) ** 2 + (py - (ay + dy * ratio)) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestTravelled = total + length * ratio;
      }
      total += length;
    }
  }
  return total ? { progress: bestTravelled / total, distanceKm: Math.sqrt(bestDistance) * 111.32 } : null;
}
export function routeProgress(coords,point){return routePosition(coords,point)?.progress??NaN;}
export function estimatePresence(coursesWithCoords,point,{leadMinutes=15,tailMinutes=15}={}){
  const passages=[];
  for(const {course,coords,progress=routeProgress(coords,point)} of coursesWithCoords||[]){
    const departure=clockMinutes(course?.departureTime),first=durationMinutes(course?.firstDuration),last=durationMinutes(course?.lastDuration);
    if(!Number.isFinite(progress)||!Number.isFinite(departure)||!Number.isFinite(first)||!Number.isFinite(last)||last<first)continue;
    passages.push({courseId:course.id,name:course.name,progress,first:runnerPassageAt(course,progress,'firstDuration'),last:runnerPassageAt(course,progress,'lastDuration'),leadMinutes:Number.isInteger(course.volunteerLeadMinutes)?course.volunteerLeadMinutes:leadMinutes,tailMinutes:Number.isInteger(course.volunteerTailMinutes)?course.volunteerTailMinutes:tailMinutes});
  }
  if(!passages.length)return null;
  const starts=passages.map(p=>p.first-p.leadMinutes);
  const ends=passages.map(p=>p.last+p.tailMinutes);
  return {start:formatClock(Math.min(...starts)),end:formatClock(Math.max(...ends)),passages};
}
export function interval(a){if(!validDate(a?.date)||!validTime(a?.start)||!validTime(a?.end)||a.endDate&&!validDate(a.endDate))return [NaN,NaN];return [Date.parse(`${a.date}T${a.start}:00Z`),Date.parse(`${a.endDate||a.date}T${a.end}:00Z`)];}
export function conflicts(s,a){const [start,end]=interval(a);return s.assignments.filter(b=>{const [bs,be]=interval(b);return isMissionAssignment(a)&&isMissionAssignment(b)&&b.id!==a.id&&b.volunteerId===a.volunteerId&&start<be&&bs<end;});}
// Within one shift, only assignment boundaries can change the number of people available.
export function coverageWindows(state, post) {
  const [start,end] = interval(post);
  if (!(start < end)) return [];
  const attendance = state.raceOperations?.[post.editionId]?.attendance;
  const rows = state.assignments
    .filter(a => isMissionAssignment(a) && a.postId === post.id && a.editionId === post.editionId &&
      participates(state.volunteers.find(v => v.id === a.volunteerId), post.editionId))
    .map(a => ({id:a.volunteerId, absent:attendance?.[a.id]?.status === 'absent', times:interval(a)}))
    .filter(({times:[from,to]}) => from < end && to > start && from < to);
  const boundaries = new Set([start,end]);
  for (const {times} of rows) for (const t of times) if (start < t && t < end) boundaries.add(t);
  const times = [...boundaries].sort((a,b) => a-b);
  return times.slice(1).map((to,i) => {
    const from = times[i];
    const active = rows.filter(({times:[a,b]}) => a <= from && b >= to);
    const planned = new Set(active.map(row => row.id)).size;
    const assigned = new Set(active.filter(row => !row.absent).map(row => row.id)).size;
    return {from,to,planned,assigned};
  });
}

export function coverage(state, post) {
  const date = post.date || state.editions?.find(e => e.id === post.editionId)?.date;
  const shifts = post.timeSlots?.length
    ? post.timeSlots.map(([start,end]) => ({...post,date,start,end,endDate:undefined}))
    : [{...post,date}];
  const required = post.required || 0;
  let assigned = Infinity;
  for (const shift of shifts) {
    const windows = coverageWindows(state,shift);
    if (!windows.length) return {assigned:0,required,status:'Horaires à préciser'};
    for (const window of windows) assigned = Math.min(assigned,window.assigned);
  }
  return {assigned,required,status:assigned>=required?'Complet':assigned?'Incomplet':'Sans bénévole'};
}
export function inventory(s,editionId,zone='',typeId=''){
  const totals=new Map();let tables=0,chairs=0;
  for(const r of s.equipment.filter(r=>(!zone||r.zone===zone)&&(!typeId||r.typeId===typeId))){const name=s.equipmentTypes.find(t=>t.id===r.typeId)?.name||r.typeId;totals.set(name,(totals.get(name)||0)+r.quantity);tables+=r.tables||0;chairs+=r.chairs||0;}
  return [...totals].map(([name,quantity])=>({name,quantity})).concat([{name:'Tables',quantity:tables},{name:'Chaises',quantity:chairs}]);
}
export function validate(s){
  if(s?.schemaVersion!==3)throw Error('Version de données non reconnue.');
  validateRaceOperations(s);
  validateAnalysis(s);
  if(s.settings!==undefined&&(!s.settings||typeof s.settings!=='object'||Array.isArray(s.settings)))throw Error('Paramètres invalides.');
  if (s.settings?.signupMissionTypes !== undefined) validateMissionTypes(s.settings.signupMissionTypes);
  const eventName=s.settings?.eventName;
  if(eventName!==undefined && (typeof eventName!=='string'||!eventName.trim()||eventName.length>100))throw Error('Nom de l’événement invalide.');
  if(s.settings?.association!==undefined){
    const {name,contact}=s.settings.association || {};
    if(typeof name!=='string'||!name.trim()||name.length>100||typeof contact!=='string'||contact.length>160||!/^\S+@\S+\.\S+$/.test(contact))throw Error('Nom ou contact de l’association invalide.');
  }
  if(s.settings?.terrainOptions!==undefined){
    const options=s.settings.terrainOptions;
    if(!options||typeof options!=='object'||Array.isArray(options)||
      Object.entries(options).some(([key,value])=>!terrainKeys.includes(key)||typeof value!=='boolean')){
      throw Error('Options de terrain invalides.');
    }
  }
  if(s.settings?.branding!==undefined){
    const branding=s.settings.branding;
    if(!branding||typeof branding!=='object'||Array.isArray(branding))throw Error('Personnalisation invalide.');
    for(const key of ['primaryColor','secondaryColor'])if(branding[key]!==undefined&&!validBrandColor(branding[key]))throw Error('Les couleurs de personnalisation doivent être au format #RRGGBB.');
    if(branding.logo!==undefined&&!validBrandLogo(branding.logo))throw Error('Logo invalide : utilisez une image PNG, JPEG ou WebP de 300 Ko maximum.');
  }
  for(const key of collections){if(!Array.isArray(s[key]))throw Error(`Collection manquante : ${key}`);const ids=new Set();for(const r of s[key]){if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id))throw Error(`Identifiant absent ou dupliqué : ${key}`);ids.add(r.id);}}
  if(!s.editions.length)throw Error('Une édition au minimum est nécessaire.');
  const editionLinks = new Set(s.editions.map(edition => edition.id));
  for (const { publicSlug } of s.editions) {
    if (publicSlug === undefined) continue;
    if (typeof publicSlug !== 'string' || publicSlug.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(publicSlug))
      throw Error('Pour le lien bénévole, utilisez des lettres minuscules sans accent, des chiffres et des tirets (64 caractères maximum).');
    if (editionLinks.has(publicSlug)) throw Error('Ce lien bénévole est déjà utilisé. Choisissez un autre nom.');
    editionLinks.add(publicSlug);
  }
  const ref=(key,id)=>{if(!s[key].some(r=>r.id===id))throw Error(`Relation introuvable : ${key} / ${id}`);};
  const required=(r,fields)=>{for(const f of fields)if(r[f]===undefined||r[f]===null||r[f]==='')throw Error(`Champ obligatoire : ${f}`);};
  const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
  const time=r=>{const [a,b]=interval(r);if(!date(r.date)||(r.endDate&&!date(r.endDate))||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.end)||!Number.isFinite(a)||!Number.isFinite(b)||b<=a)throw Error('Les horaires doivent former un intervalle valide (date de fin pour la nuit).');};
  const geometry=g=>{if(!g||!['LineString','Polygon','MultiPolygon'].includes(g.type))throw Error('Géométrie non reconnue.');const lines=g.type==='LineString'?[g.coordinates]:g.type==='Polygon'?g.coordinates:g.coordinates?.flat();if(!Array.isArray(lines)||!lines.length)throw Error('Géométrie vide.');for(const line of lines){if(!Array.isArray(line)||line.length<(g.type==='LineString'?2:4)||line.some(c=>!Array.isArray(c)||!coordinates({lng:c[0],lat:c[1]})||c.slice(2).some(n=>!Number.isFinite(n))))throw Error('Coordonnées de géométrie invalides.');if(g.type!=='LineString'&&(line[0][0]!==line.at(-1)[0]||line[0][1]!==line.at(-1)[1]))throw Error('Le contour de parcelle doit être fermé.');}};
  const parcelReferences = new Set();
  for(const key of collections)for(const r of s[key]){
    if(['courses','assignments','posts','aidStations','messages','mapElements'].includes(key)){required(r,['editionId']);ref('editions',r.editionId);}
    if(r.lat!==undefined&&r.lat!==null&&r.lat!==''||r.lng!==undefined&&r.lng!==null&&r.lng!==''){if(!coordinates(r))throw Error('Coordonnées GPS invalides.');}
    if(r.color&&!/^#[0-9a-f]{6}$/i.test(r.color))throw Error('Couleur hexadécimale invalide.');
    if(r.geometry)geometry(r.geometry);
    if(r.geojson){if(r.geojson.type!=='FeatureCollection'||!Array.isArray(r.geojson.features)||!r.geojson.features.length)throw Error('Trace GeoJSON invalide.');for(const f of r.geojson.features){geometry(f.geometry);if(f.geometry.type!=='LineString')throw Error('Une trace doit être une ligne.');}}
    if(key==='courses'){
      if(!Number.isFinite(r.distance)||r.distance<0)throw Error('Distance invalide.');
      if(r.participants!==undefined&&(!Number.isSafeInteger(r.participants)||r.participants<0||r.participants>10000000))throw Error('Le nombre de coureurs doit être un entier positif ou nul.');
      if(r.date&&!date(r.date))throw Error('Date du parcours invalide.');
      if(r.source&&!/^\.\/data\/routes\/\d+\.geojson$/.test(r.source))throw Error('Source de parcours non autorisée.');
      if(r.departureTime&&!validTime(r.departureTime))throw Error('Heure de départ invalide.');
      if(r.firstDuration&&!validDuration(r.firstDuration)||r.lastDuration&&!validDuration(r.lastDuration))throw Error('Les temps de parcours doivent être saisis au format HH:MM.');
      const first=durationMinutes(r.firstDuration),last=durationMinutes(r.lastDuration);
      if(r.firstDuration&&r.lastDuration&&last<first)throw Error('Le temps du dernier participant doit être supérieur au temps du premier.');
      if(r.intermediateTimes!==undefined){
        if(!Array.isArray(r.intermediateTimes)||r.intermediateTimes.length>2)throw Error('Deux temps intermédiaires maximum par parcours.');
        if(r.intermediateTimes.length&&(!validDuration(r.firstDuration)||!validDuration(r.lastDuration)))throw Error('Renseignez les temps totaux avant les temps intermédiaires.');
        let previousKm=0,previousFirst=0,previousLast=0;
        for(const point of r.intermediateTimes){
          if(!point||typeof point!=='object'||Array.isArray(point)||!Number.isFinite(point.km)||point.km<=previousKm||point.km>=r.distance)throw Error('Les kilomètres intermédiaires doivent être croissants et situés sur le parcours.');
          if(!validDuration(point.firstDuration)||!validDuration(point.lastDuration))throw Error('Renseignez les deux temps intermédiaires au format HH:MM.');
          const atFirst=durationMinutes(point.firstDuration),atLast=durationMinutes(point.lastDuration);
          if(atFirst<=previousFirst||atLast<=previousLast||atFirst>=first||atLast>=last||atLast<atFirst)throw Error('Les temps intermédiaires doivent progresser entre le départ et l’arrivée, le dernier après le premier.');
          previousKm=point.km;previousFirst=atFirst;previousLast=atLast;
        }
      }
      for(const field of ['volunteerLeadMinutes','volunteerTailMinutes'])if(r[field]!==undefined&&(!Number.isInteger(r[field])||r[field]<0))throw Error('Les marges de présence doivent être des minutes entières positives.');
    }
    if(r.courseIds){if(!Array.isArray(r.courseIds))throw Error('Liste de parcours invalide.');for(const id of r.courseIds){ref('courses',id);if(s.courses.find(c=>c.id===id).editionId!==r.editionId)throw Error('Le parcours appartient à une autre édition.');}}
    if(['courses','posts','aidStations','equipmentTypes','providerTypes','editions'].includes(key))required(r,['name']);
    if(key==='editions' && r.registration !== undefined && (typeof r.registration !== 'string' || !Object.hasOwn(registrationLabels,r.registration)))throw Error('État des inscriptions invalide.');
    if(key==='editions'&&!['summer','winter'].includes(r.season))throw Error('Saison invalide.');
    // An empty list keeps the shared contact without enrolling them in another edition.
    if(key==='volunteers'){required(r,['firstName','lastName']);if(r.editionIds!==undefined){if(!Array.isArray(r.editionIds))throw Error('Liste des éditions invalide.');for(const id of r.editionIds)ref('editions',id);}}
    if(key==='volunteers'){
      if(r.organizationRole!==undefined&&(typeof r.organizationRole!=='string'||r.organizationRole.length>100))throw Error('Le rôle dans l’organisation est invalide (100 caractères maximum).');
      if(r.publicVisible!==undefined&&typeof r.publicVisible!=='boolean')throw Error('La visibilité du bénévole doit être un choix oui/non.');
      if(r.participations!==undefined){if(!r.participations||typeof r.participations!=='object'||Array.isArray(r.participations))throw Error('Participations invalides.');for(const [editionId,details] of Object.entries(r.participations)){ref('editions',editionId);if(!details||typeof details!=='object'||Array.isArray(details))throw Error('Participation invalide.');if(details.active!==undefined&&typeof details.active!=='boolean')throw Error('Activation de la participation invalide.');if(details.publicVisible!==undefined&&typeof details.publicVisible!=='boolean')throw Error('Autorisation de publication invalide.');if(details.availabilitySlots!==undefined&&!validAvailability(details.availabilitySlots))throw Error('Créneaux de disponibilité invalides.');if(details.status&&!['accepted','pending','rejected'].includes(details.status))throw Error('Statut de participation invalide.');}}
    }
    if(key==='posts')for(const field of ['publicContactName','publicContactPhone'])if(r[field]!==undefined&&(typeof r[field]!=='string'||r[field].length>200))throw Error('Contact public du poste invalide.');
    if(key==='owners'){
      required(r,['lastName']);
      if(r.landRole&&!['owner','operator'].includes(r.landRole))throw Error('Statut foncier invalide.');
      const checkFollowUp = details => {
        if(details.referentId)ref('volunteers',details.referentId);
        if(details.agreementStatus&&!['to_contact','pending','approved','refused'].includes(details.agreementStatus))throw Error('Statut d’accord propriétaire invalide.');
        if(details.thankedStatus&&!['todo','done'].includes(details.thankedStatus))throw Error('Statut de remerciement propriétaire invalide.');
      };
      checkFollowUp(r);
      if(r.editionDetails!==undefined){
        if(!r.editionDetails||typeof r.editionDetails!=='object'||Array.isArray(r.editionDetails))throw Error('Historique propriétaire invalide.');
        for(const [id,details] of Object.entries(r.editionDetails)){
          ref('editions',id);
          if(!details||typeof details!=='object'||Array.isArray(details)||
            Object.keys(details).some(key=>!['referentId','agreementStatus','thankedStatus'].includes(key)||typeof details[key]!=='string'))
            throw Error('Suivi propriétaire invalide.');
          checkFollowUp(details);
        }
      }
    }
    if(key==='providers'){
      required(r,['company','typeId']);
      ref('providerTypes',r.typeId);
      const checkPoints = points => {
        if(points !== undefined && (!Array.isArray(points) || points.some(point => !point || !coordinates(point))))
          throw Error('Les points prestataire doivent contenir des coordonnées valides.');
      };
      checkPoints(r.mapPoints);
      if(r.editionDetails!==undefined){
        if(!r.editionDetails||typeof r.editionDetails!=='object'||Array.isArray(r.editionDetails))throw Error('Historique prestataire invalide.');
        for(const [editionId,details] of Object.entries(r.editionDetails)){
          ref('editions',editionId);
          if(!details||typeof details!=='object'||Array.isArray(details))throw Error('Détail d’édition prestataire invalide.');
          if(details.cost!==undefined&&(!Number.isFinite(details.cost)||details.cost<0))throw Error('Le coût prestataire doit être positif.');
          if(details.validated!==undefined&&typeof details.validated!=='boolean')throw Error('Le statut prestataire doit être booléen.');
          if(details.active!==undefined&&typeof details.active!=='boolean')throw Error('L’activation du photographe doit être booléenne.');
          checkPoints(details.mapPoints);
        }
      }
    }
    if(key==='equipment'){ref('equipmentTypes',r.typeId);for(const f of ['quantity','tables','chairs'])if(!Number.isInteger(r[f]??0)||(r[f]??0)<(f==='quantity'?1:0))throw Error('Quantités entières positives attendues.');}
    if(key==='equipmentTypes'){if(r.equipmentGroup!==undefined&&!['Sur site','Commissaire','Parcours','Ravitaillement'].includes(r.equipmentGroup))throw Error('Groupe de matériel invalide.');for(const f of ['width','depth','height'])if(r[f]!==undefined&&(!Number.isFinite(r[f])||r[f]<=0))throw Error('Dimensions positives attendues.');if(r.availableQuantity!==undefined&&(!Number.isInteger(r.availableQuantity)||r.availableQuantity<0))throw Error('La quantité disponible doit être un entier positif.');}
    if(key==='parcels'){
      ref('owners',r.ownerId);
      if(!['Polygon','MultiPolygon'].includes(r.geometry?.type))throw Error('Une géométrie de parcelle est nécessaire.');
      if(r.editionId !== undefined){
        ref('editions',r.editionId);
        if(r.editionDetails !== undefined)throw Error('Format de parcelle ambigu.');
        continue;
      }
      const reference = parcelReference(r);
      if(reference && parcelReferences.has(reference))throw Error('Cette parcelle existe déjà dans l’association.');
      parcelReferences.add(reference);
      const details = r.editionDetails;
      if(r.courseIds !== undefined || (details !== undefined && (!details || typeof details !== 'object' || Array.isArray(details))))
        throw Error('Affectation de parcelle invalide.');
      for(const [id, usage] of Object.entries(details || {})){
        ref('editions',id);
        if(!usage || typeof usage !== 'object' || Array.isArray(usage) ||
          (usage.excluded !== undefined && typeof usage.excluded !== 'boolean') ||
          (usage.courseIds !== undefined && !Array.isArray(usage.courseIds)))
          throw Error('Affectation de parcelle invalide.');
        for(const courseId of usage.courseIds || []){
          if(!s.courses.some(course => course.id === courseId && course.editionId === id))
            throw Error('Le parcours de la parcelle est absent de cette édition.');
        }
      }
      if(r.history !== undefined){
        if(!Array.isArray(r.history))throw Error('Historique de parcelle invalide.');
        for(const entry of r.history){
          ref('editions',entry?.editionId);
          ref('owners',entry.ownerId);
          if(entry.geometry)geometry(entry.geometry);
        }
      }
    }
    if(key==='posts'){required(r,['number']);if(!Number.isInteger(r.required)||r.required<1)throw Error('Effectif requis : entier supérieur à zéro.');if(r.equipmentNeeds!==undefined){if(!Array.isArray(r.equipmentNeeds))throw Error('Liste de matériel invalide.');for(const need of r.equipmentNeeds){ref('equipmentTypes',need.typeId);if(!Number.isInteger(need.quantity)||need.quantity<1)throw Error('Quantité de matériel invalide.');}}if(r.date&&(r.start||r.end))time(r);else if(r.date&&!date(r.date))throw Error('La date du poste est invalide.');else if(r.start||r.end){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.end)||r.end<=r.start)throw Error('Les horaires du poste sont invalides.');}if(r.timeSlots!==undefined&&(!Array.isArray(r.timeSlots)||!r.timeSlots.length||r.timeSlots.some(slot=>!Array.isArray(slot)||slot.length!==2||!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot[0])||!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot[1])||slot[1]<=slot[0])))throw Error('Les créneaux du poste sont invalides.');}
    if(key==='assignments'){required(r,['volunteerId','postId','date']);ref('volunteers',r.volunteerId);ref('posts',r.postId);const volunteer=s.volunteers.find(v=>v.id===r.volunteerId);if(!volunteer.organizationMember&&Array.isArray(volunteer.editionIds)&&!volunteer.editionIds.includes(r.editionId))throw Error('Le bénévole ne participe pas à cette édition.');if(s.posts.find(p=>p.id===r.postId).editionId!==r.editionId)throw Error('Le poste appartient à une autre édition.');if(r.start||r.end)time(r);else if(!date(r.date))throw Error('La date de l’affectation est invalide.');}
    if(key==='aidStations'&&r.passagesPerRunner!==undefined&&(!Number.isSafeInteger(r.passagesPerRunner)||r.passagesPerRunner<1||r.passagesPerRunner>100))throw Error('Nombre de passages par coureur invalide.');
    if(key==='aidStations'&&r.postId){ref('posts',r.postId);if(s.posts.find(p=>p.id===r.postId).editionId!==r.editionId)throw Error('Le poste appartient à une autre édition.');}
    if(key==='messages'){ref('volunteers',r.volunteerId);ref('posts',r.postId);if(s.posts.find(p=>p.id===r.postId).editionId!==r.editionId)throw Error('Conversation et poste : éditions différentes.');if(!['nouveau','lu','répondu','clôturé'].includes(r.status)||!Array.isArray(r.entries))throw Error('Conversation invalide.');}
  }
  validateTerrainWork(s);
  for(const e of s.editions){const numbers=new Set();for(const p of scoped(s,'posts',e.id)){if(numbers.has(String(p.number)))throw Error('Numéro de poste déjà utilisé dans cette édition.');numbers.add(String(p.number));}}
  return normalizeOrganization(s);
}
export const signupMissionTypes = ['Commissaire', 'Bar', 'Retrait des puces', 'Retrait des dossards', 'Installation', 'Démontage', 'Parking', 'Consigne', 'Ravitaillement'];
export const canonicalMissionType = type => type === 'Barman' ? 'Bar' : type;
export const signupMissions = settings => settings?.signupMissionTypes ?? signupMissionTypes;

export function validateMissionTypes(types) {
  if (!Array.isArray(types) || types.some(type => typeof type !== 'string' || !type.trim() ||
    type !== type.trim() || type.length > 100 || canonicalMissionType(type) !== type)) {
    throw Error('Chaque mission doit avoir un nom de 1 à 100 caractères.');
  }
  if (new Set(types.map(normalize)).size !== types.length) throw Error('Cette mission existe déjà.');
}

// Optional for archives predating route analysis. Historical decisions can outlive a trace.
function validateAnalysis(state) {
  const rows=state.routeSuggestions ?? [], reports=state.routeReports ?? [];
  const strings=items=>Array.isArray(items) && items.every(item=>typeof item==='string');
  if (!Array.isArray(rows) || !Array.isArray(reports)) throw Error('Historique d’analyse invalide.');
  const ids=new Set();
  for (const item of rows) {
    if (!item || !item.id || typeof item.id!=='string' || ids.has(item.id) || !coordinates(item) ||
        typeof item.editionId!=='string' || !strings(item.courseIds) || !item.courseIds.length ||
        !['pending','accepted','rejected','merged','archived'].includes(item.status) ||
        !Number.isSafeInteger(item.required) || item.required<1 || !strings([item.type,item.category,item.priority,item.confidence]) ||
        !Array.isArray(item.evidence) || !item.evidence.length || item.evidence.some(e=>!e || !strings([e.type,e.fact,e.check,e.source,e.confidence])) ||
        !Array.isArray(item.passages) || item.passages.some(p=>!p || !Number.isFinite(p.km) || typeof p.name!=='string') ||
        !Array.isArray(item.overlaps) || item.overlaps.some(o=>!o || !Number.isInteger(o.count)) ||
        !Array.isArray(item.slots) || item.slots.some(t=>!t || !validTime(t.start) || !validTime(t.end)) ||
        !strings(item.checks || [])) throw Error('Suggestion de poste invalide.');
    ids.add(item.id);
  }
  for (const r of reports) if (!r || !strings(r.sources) || !strings(r.warnings) || !strings(r.courseIds))
    throw Error('Rapport d’analyse invalide.');
}

export function publicData(state) {
  const pick = (record, keys) => Object.fromEntries(keys.filter(key => record[key] !== undefined).map(key => [key, record[key]]));
  const settings = {};
  const branding = state.settings?.branding || {};
  const publicBranding = Object.fromEntries(['primaryColor', 'secondaryColor'].filter(key => validBrandColor(branding[key])).map(key => [key, branding[key]]));
  if (validBrandLogo(branding.logo)) publicBranding.logo = branding.logo;
  if (Object.keys(publicBranding).length) settings.branding = publicBranding;
  const terrain = state.settings?.terrainOptions;
  if (terrain) settings.terrainOptions = pick(terrain, terrainKeys.filter(key => typeof terrain[key] === 'boolean'));
  if (state.settings?.eventName) settings.eventName = state.settings.eventName;
  if (state.settings?.signupMissionTypes) settings.signupMissionTypes = [...state.settings.signupMissionTypes];
  if (state.settings?.association?.name) settings.association = pick(state.settings.association, ['name', 'contact']);
  const draftsOnly = state.editions.every(e => e.registration === 'draft');
  const visible = state.editions.filter(e => e.registration !== 'disabled' && (draftsOnly || e.registration !== 'draft'));
  return {
    schemaVersion: 3,
    editions: visible.map(edition => pick(edition, ['id', 'season', 'year', 'name', 'date', 'site', 'registration', 'publicSlug'])),
    settings,
  };
}
export function migrate(raw,seed){
  if(raw?.schemaVersion===3){const next=structuredClone(raw);for(const key of ['equipment','providers'])for(const record of next[key]||[])delete record.editionId;return validate(next);}
  const s=structuredClone(seed);if(!raw)return s;
  if(!raw.editions?.summer||!raw.editions?.winter)throw Error('Sauvegarde historique non reconnue.');
  s.legacy=structuredClone(raw);s.migrationNotes=[];s.operations={};
  for(const season of ['summer','winter']){const old=raw.editions[season],e=s.editions.find(e=>e.season===season);if(old.name)e.name=old.name;const year=Number(old.name?.match(/\b(20\d{2})\b/)?.[1]);if(year){const previousId=e.id;e.year=year;e.id=`${season}-${year}`;for(const c of s.courses)if(c.editionId===previousId)c.editionId=e.id;}
    s.operations[e.id]={};for(const k of ['signs','brushZones','markingSections'])s.operations[e.id][k]=structuredClone(old[k]||[]);
    for(const [i,v] of (old.volunteers||[]).entries()){
      // Never merge homonyms automatically. Historical records are kept verbatim.
      const name=String(v.name||'Bénévole').trim().split(/\s+/),id=`legacy-${season}-${v.id||i}`,postId=`post-${id}`;
      s.volunteers.push({id,firstName:name.shift(),lastName:name.join(' ')||'À compléter',editionIds:[e.id],phone:v.phone||'',email:v.email||'',notes:[v.instruction,v.equipment].filter(Boolean).join('\n'),active:true,publicVisible:false,history:v.history||[]});
      s.posts.push({id:postId,editionId:e.id,number:`L${i+1}`,name:v.role||'Poste historique',lat:Number(v.lat),lng:Number(v.lng),required:1,instructions:v.instruction||'',courseIds:[],publicVisible:false,legacyVolunteerId:id});
      s.migrationNotes.push(`${label(s.volunteers.at(-1))} : poste conservé ; date et horaires à compléter avant affectation.`);
    }
    for(const [i,r] of (old.routes||[]).entries())s.courses.push({id:`legacy-${season}-route-${r.id||i}`,editionId:e.id,name:r.name||'Parcours importé',distance:r.distanceKm||0,color:/^#[0-9a-f]{6}$/i.test(r.color)?r.color:'#16875f',geojson:r.geojson,visible:true});
    for(const [i,a] of (old.aidStations||[]).entries())s.aidStations.push({id:`legacy-${season}-aid-${a.id||i}`,editionId:e.id,name:a.name||'Ravitaillement',number:String(i+1),lat:Number(a.lat),lng:Number(a.lng),start:a.open||'',end:a.close||'',information:a.supplies||'',notes:a.manager||'',courseIds:[],visible:true});
  }
  return validate(s);
}
export function legacyState(s,editionId){
  const base=structuredClone(s.legacy||{version:2,settings:{volunteersVisible:true},editions:{summer:{},winter:{}}});
  const selected=s.editions.find(e=>e.id===editionId)||s.editions[0];base.activeEdition=selected.season;
  for(const season of ['summer','winter']){const e=season===selected.season?selected:s.editions.find(e=>e.season===season);const target=base.editions[season]||{};target.name=e?.name||season;
    for(const key of ['volunteers','routes','aidStations'])target[key]=[];
    for(const key of ['signs','brushZones','markingSections'])target[key]=(s.operations?.[e?.id]?.[key]||[]);
    base.editions[season]=target;
  }return base;
}
export function acceptLegacy(s,raw,editionId){const next=structuredClone(s);next.operations||={};const e=s.editions.find(e=>e.id===editionId);next.operations[e.id]={};for(const k of ['signs','brushZones','markingSections'])next.operations[e.id][k]=structuredClone(raw.editions[e.season][k]);return next;}
export function profile(coords){let distance=0,gain=0,loss=0;const points=coords.map((c,i)=>{if(i){const a=coords[i-1],rad=Math.PI/180,h=Math.sin((c[1]-a[1])*rad/2)**2+Math.cos(a[1]*rad)*Math.cos(c[1]*rad)*Math.sin((c[0]-a[0])*rad/2)**2;distance+=12742*Math.asin(Math.min(1,Math.sqrt(h)));if(Number.isFinite(c[2])&&Number.isFinite(a[2])){const d=c[2]-a[2];gain+=Math.max(0,d);loss+=Math.max(0,-d);}}return {distance,elevation:Number.isFinite(c[2])?c[2]:null,coordinate:c};});return {points,distance,gain:points.every(p=>p.elevation!==null)?Math.round(gain):null,loss:points.every(p=>p.elevation!==null)?Math.round(loss):null};}
