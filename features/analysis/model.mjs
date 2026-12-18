import { coordinates, normalize, profile, uid } from '../../domain.js';
import { slotInterval } from '../../lib/participation.mjs';

export const categories = ['Sécurité','Orientation','Surveillance','Ravitaillement','Logistique','Animation','Photographie'];
export const priorities = ['Haute','Normale','Basse'];
export const statuses = { pending:'À examiner', accepted:'Validée', rejected:'Refusée', merged:'Fusionnée', archived:'Ancienne analyse' };
export const checks = ['Emplacement pertinent','Circulation vérifiée','Visibilité','Accessibilité','Autorisations','Consignes','Effectif','Moyens de communication'];
const distanceBetween = (a,b) => profile([[a.lng,a.lat],[b.lng,b.lat]]).distance;
const postMatchDistance = .02;
const nearby = (a,b) => Math.abs(a.lat-b.lat)<.001 && distanceBetween(a,b)<postMatchDistance;
export const duplicate = (posts,s) => posts.find(p=>p.editionId===s.editionId && coordinates(p) && nearby(p,s));
const origin = s => s.origin || {lat:s.lat,lng:s.lng};
export const isIntersection = s => s.evidence.some(e=>e.junction==='roundabout' || e.branches===3 || e.branches===4);
export const placeName = s => s.evidence.find(e=>typeof e.place==='string' && e.place.trim())?.place.trim() || '';

// Number points by their distance from the start, not by detection priority.
// On a shared intersection, use the first selected course that crosses it.
export function sortSuggestionsByCourse(rows, courseIds) {
  const ranks = new Map(courseIds.map((id, index) => [id, index]));
  const position = suggestion => {
    let course = Infinity, km = Infinity;
    for (const passage of suggestion.passages) {
      const id = passage.courseId || (suggestion.courseIds.length === 1 ? suggestion.courseIds[0] : undefined);
      const rank = ranks.get(id) ?? Infinity;
      if (rank < course || (rank === course && passage.km < km)) {
        course = rank; km = passage.km;
      }
    }
    return { course, km };
  };
  return rows.map(item => ({ item, ...position(item) }))
    .sort((a, b) => a.course - b.course || a.km - b.km || a.item.id.localeCompare(b.item.id))
    .map(({ item }) => item);
}

export function postPlaceName(post, suggestions) {
  if (!coordinates(post)) return '';
  let closestPlace = '', closestDistance = postMatchDistance;
  for (const suggestion of suggestions) {
    if (suggestion.editionId !== post.editionId || !['pending', 'accepted'].includes(suggestion.status)) continue;
    const place = placeName(suggestion);
    const sourceLocation = origin(suggestion);
    if (!place || !coordinates(sourceLocation)) continue;
    if (suggestion.postId === post.id && nearby(post, sourceLocation)) return place;
    if (suggestion.postId || !post.courseIds?.some(id => suggestion.courseIds.includes(id))) continue;
    const distance = distanceBetween(post, sourceLocation);
    if (distance < closestDistance) {
      closestPlace = place;
      closestDistance = distance;
    }
  }
  return closestPlace;
}
const searchText = text => normalize(text).replace(/[^a-z0-9]/g,'');
export function matchesPlace(item,query) {
  const km=query.trim().match(/^(?:km\s*)?(\d+)(?:[,.](\d{0,3}))?$/i);
  if (km) {
    const decimals=km[2]?.length || 0;
    const value=Number(km[1]+(km[2] || ''));
    // Recorded to the metre. Match the rounded value shown in the list.
    return item.passages.some(p=>decimals ? Math.round(Math.round(p.km*1000)/10**(3-decimals))===value : Math.floor(p.km)===value);
  }
  return searchText([item.type,...item.evidence.map(e=>e.place)].join(' ')).includes(searchText(query));
}

// Older analyses treated turns and the ends of coincident lines as crossings.
// Keep their history available, but don't offer unverified points for approval.
const unverified = s => !isIntersection(s) &&
  (s.category==='Orientation' || (s.category==='Sécurité' && s.type!=='Franchissement d’eau'));
export function reviewRows(rows,editionId) {
  return rows.filter(s=>s.editionId===editionId).map(s=>
    s.status==='pending' && unverified(s) ? {...s,status:'archived',needsAnalysis:true} : s);
}

export function reconcile(previous, incoming, editionId, courseIds, sources=[]) {
  const rows = previous.slice();
  const found = new Set();
  const covered = old => old.courseIds.every(id=>courseIds.includes(id));
  const decided = old => !['pending','archived'].includes(old.status);
  const missingSource = old => old.evidence.some(e=>['OpenStreetMap','IGN BD TOPO'].some(source=>
    e.source.startsWith(source) && !sources.includes(source)));
  // Match decisions first. A legacy draft covering more courses must not hide
  // a verified crossing when only one of its courses is analysed again.
  const candidates=previous.filter(s=>s.editionId===editionId && (decided(s) || !unverified(s) || covered(s)))
    .sort((a,b)=>Number(decided(b))-Number(decided(a)) || Number(unverified(a))-Number(unverified(b)));
  for (const item of incoming) {
    const old = candidates.find(old=>!found.has(old.id) &&
      old.courseIds.some(id=>item.courseIds.includes(id)) &&
      (nearby(origin(old),item) || nearby(old,item)) &&
      ((isIntersection(old) && isIntersection(item)) ||
        old.evidence.some(a=>a.type!=='Virage marqué' && item.evidence.some(b=>a.type===b.type))));
    if (!old) {
      rows.push(item);
      continue;
    }
    found.add(old.id);
    if (!covered(old)) continue;
    const index=previous.indexOf(old);
    // Preserve the organizer's decision, notes, location and staff on recheck.
    if (unverified(old) && isIntersection(item) && (old.status==='rejected' || (old.edited && !decided(old)))) {
      rows[index]={...old,type:item.type,category:item.category,evidence:item.evidence,confidence:item.confidence,
        status:old.status==='archived'?'pending':old.status};
      continue;
    }
    if (decided(old) || old.edited || missingSource(old)) continue;
    rows[index]={...item,id:old.id};
  }
  for (const [index,old] of previous.entries()) {
    if (old.editionId===editionId && old.status==='pending' && covered(old) && !found.has(old.id) &&
        (!old.edited || unverified(old)) && !missingSource(old)) rows[index]={...old,status:'archived'};
  }
  return rows;
}

export function mergeSuggestions(rows, selection, timing) {
  const [first,...rest]=selection;
  if (!isIntersection(first) && rest.some(isIntersection)) throw Error('Sélectionnez le croisement en premier pour y placer le poste commun.');
  const main=[...selection].sort((a,b)=>Number(isIntersection(b))-Number(isIntersection(a)) ||
    priorities.indexOf(a.priority)-priorities.indexOf(b.priority))[0];
  const evidence=selection.flatMap(s=>s.evidence);
  const merged={...first,...timing,edited:true,evidence,category:main.category,type:main.type,priority:main.priority,
    confidence:main.confidence,checks:[],instructions:selection.map(s=>s.instructions).filter(Boolean).join('\n'),
    notes:selection.map(s=>s.notes).filter(Boolean).join('\n'),
    required:Math.max(...selection.map(s=>s.required), (main.category==='Sécurité'?2:1)+Math.max(1,...timing.overlaps.map(o=>o.count))-1)};
  return rows.map(s=>s.id===first.id ? merged : rest.some(r=>s.id===r.id) ? {...s,status:'merged',mergedInto:first.id} : s);
}

export function validateDraft(s) {
  if (!coordinates(s) || !Number.isSafeInteger(s.required) || s.required<1) throw Error('Vérifiez les coordonnées et l’effectif.');
  for (const [i,slot] of s.slots.entries()) {
    if (!slotInterval(slot) || (i && slotInterval(s.slots[i-1])[1]>slotInterval(slot)[0]))
      throw Error('Vérifiez les dates et les horaires. Les créneaux doivent être ordonnés et sans chevauchement.');
  }
}

function creationIssue(state,posts,s) {
  if (unverified(s)) return 'Croisement à recalculer. Relancez l’analyse.';
  try { validateDraft(s); } catch (error) { return error.message; }
  if (s.courseIds.some(id=>!state.courses.some(c=>c.id===id && c.editionId===s.editionId))) return 'Parcours supprimé. Relancez l’analyse.';
  const existing=duplicate(posts,s);
  if (existing) return 'Poste à moins de 20 m · '+existing.number+' · '+existing.name+'. Vérifiez ou déplacez la suggestion.';
  if (s.slots.length>1 && s.slots.some(t=>t.date!==s.slots[0].date || (t.endDate || t.date)!==t.date))
    return 'Pour un poste sur plusieurs jours, regroupez les horaires en une plage de présence continue.';
  return '';
}

// Preview the exact batch in the same order used by acceptSuggestions, including
// conflicts between two suggestions in the batch. No id allocation or writes.
export function previewBatch(state,editionId,ids) {
  const selected=new Set(ids), posts=state.posts.slice(), eligible=[], skipped=[];
  for (const s of state.routeSuggestions || []) {
    if (s.editionId!==editionId || s.status!=='pending' || !selected.has(s.id)) continue;
    const reason=creationIssue(state,posts,s);
    if (reason) skipped.push({item:s,reason});
    else {
      eligible.push(s);
      posts.push({...s,number:'même sélection',name:s.type});
    }
  }
  return {eligible,skipped};
}

// Create the posts and record the decisions in a single revision, or leave everything unchanged.
export function acceptSuggestions(state, editionId, selected) {
  const posts=state.posts.slice(), numbers=new Set(posts.filter(p=>p.editionId===editionId).map(p=>String(p.number)));
  let number=1;
  const routeSuggestions=state.routeSuggestions.map(s=>{
    if (s.editionId!==editionId || s.status!=='pending' || !selected.includes(s.id)) return s;
    const reason=creationIssue(state,posts,s);
    if (reason) throw Error(reason);
    while (numbers.has(String(number))) number++;
    const first=s.slots[0],last=s.slots.at(-1);
    const post={ id:uid(), editionId, number:String(number++), name:[s.type,placeName(s)].filter(Boolean).join(' · '), required:s.required, courseIds:s.courseIds,
      lat:s.lat,lng:s.lng,publicVisible:false,instructions:s.instructions || '',category:s.category,
      priority:s.priority==='Haute'?'critical':'normal',
      postType:isIntersection(s)?'Commissaire':s.category==='Sécurité'?'Surveillance':s.category };
    if (first) {
      Object.assign(post,{date:first.date,start:first.start,endDate:last.endDate || last.date,end:last.end});
      if (s.slots.length>1) {
        post.timeSlots=s.slots.map(t=>[t.start,t.end]);
      }
    }
    posts.push(post);
    return {...s,status:'accepted',postId:post.id};
  });
  return {...state,posts,routeSuggestions};
}
