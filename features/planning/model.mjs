import { canonicalMissionType, label, normalize, uid, conflicts, coverage, coverageWindows } from '../../domain.js';
import { editionMissionAssignments, isMissionAssignment, availableFor, participates, participationDetails, slotInterval } from '../../lib/participation.mjs';

export function postSlots(post, edition) {
  const date = post.date || edition.date;
  const slots = post.timeSlots?.length ? post.timeSlots.map(([start, end]) => ({ date, start, end })) : [{ date, endDate: post.endDate, start: post.start, end: post.end }];
  const valid=slots.filter(slot => slotInterval(slot));
  const sorted=valid.map(slotInterval).sort((a,b)=>a[0]-b[0]);
  if(sorted.some(([start],i)=>i>0 && start<sorted[i-1][1])) return [];
  return valid;
}

// Keep explicit relèves separate, even when two consecutive ones need the same staffing.
export function staffingGaps(state, post, edition, replacementsOnly = false) {
  return postSlots(post,edition).flatMap(slot => {
    const gaps = [];
    for (const {from,to,planned,assigned} of coverageWindows(state,{...post,...slot,endDate:slot.endDate})) {
      const remaining = (replacementsOnly ? Math.min(post.required,planned) : post.required) - assigned;
      if (remaining <= 0) continue;
      const previous = gaps.at(-1);
      if (previous?.to === from && previous.remaining === remaining) previous.to = to;
      else gaps.push({from,to,remaining});
    }
    return gaps.map(({from,to,remaining}) => {
      const start = new Date(from).toISOString(), end = new Date(to).toISOString();
      const date = start.slice(0,10), endDate = end.slice(0,10);
      return {remaining,slot:{date,start:start.slice(11,16),end:end.slice(11,16),...(endDate!==date?{endDate}:{})}};
    });
  });
}

export function staffingTotals(state, editionId) {
  const edition = state.editions.find(e => e.id === editionId);
  let required = 0, assigned = 0;
  for (const post of state.posts.filter(p => p.editionId === editionId)) {
    const slots = postSlots(post,edition);
    // A post awaiting a schedule still counts as a need, never as a filled shift.
    required += post.required * Math.max(1,slots.length);
    for (const slot of slots) {
      const shift = {...post,...slot,endDate:slot.endDate,timeSlots:undefined};
      assigned += Math.min(post.required,coverage(state,shift).assigned);
    }
  }
  return {required,assigned,missing:required-assigned};
}

export function planAssignments(state, editionId, { additional = false } = {}) {
  const edition = state.editions.find(item => item.id === editionId);
  if (!edition) return { planned: [], skipped: [] };
  const posts = state.posts.filter(post => post.editionId === editionId && postSlots(post, edition).length);
  const candidates = state.volunteers.filter(volunteer => !volunteer.organizationMember && participates(volunteer, editionId));
  const preferences = volunteer => participationDetails(volunteer, editionId).missionTypes || [];
  const matches = (volunteer, post) => {
    const types = preferences(volunteer);
    const postType = canonicalMissionType(post.postType || 'Commissaire');
    return !types.length || types.some(type => canonicalMissionType(type) === postType);
  };
  const assigned = new Set(editionMissionAssignments(state, editionId).map(a => a.volunteerId));
  const pending = candidates.filter(v => additional || !assigned.has(v.id))
    .sort((a,b)=>Number(assigned.has(a.id))-Number(assigned.has(b.id)));
  const byName = new Map();
  for (const volunteer of candidates) { const name = normalize(label(volunteer)); byName.set(name, [...(byName.get(name) || []), volunteer]); }
  const shifts = posts.map(post => ({post,slots:staffingGaps(state,post,edition)}));
  const planned = [], skipped = [], done = new Set();
  const occupied = new Map(candidates.map(v=>[v.id,[]]));
  for (const assignment of state.assignments.filter(isMissionAssignment)) occupied.get(assignment.volunteerId)?.push(assignment);
  function compatible(person,post,slot) {
    const assignments=occupied.get(person.id);
    if (!availableFor(person,editionId,[slot]) || conflicts({assignments},{...slot,volunteerId:person.id}).length) return false;
    if (!additional) return true;
    const [start,end]=slotInterval(slot);
    return assignments.every(a=>{
      if (a.postId===post.id) return false;
      const interval=slotInterval(a);
      if (!interval) return a.editionId!==editionId;
      return start>=interval[1]+900000 || end<=interval[0]-900000;
    });
  }
  const presentAssignments = editionMissionAssignments(state, editionId).filter(a =>
    state.raceOperations?.[editionId]?.attendance?.[a.id]?.status !== 'absent');
  const choose = (people, targetPostId, mate) => shifts
    .filter(({post})=>(!targetPostId||post.id===targetPostId)&&people.every(person=>matches(person,post)))
    .map(({post,slots})=>{
      const available=slots.filter(({slot,remaining})=>remaining>=people.length &&
        (!targetPostId || [...presentAssignments,...planned.map(item=>item.assignment)].some(a=>
          a.postId===post.id && a.volunteerId===mate.id && a.date===slot.date && a.start===slot.start && a.end===slot.end &&
          (a.endDate||a.date)===(slot.endDate||slot.date))) &&
        people.every(person=>compatible(person,post,slot)));
      return {post,available,need:available.reduce((total,s)=>total+s.remaining,0)};
    }).filter(item=>item.available.length)
    .sort((a,b)=>Number(b.post.priority==='critical')-Number(a.post.priority==='critical') ||
      b.need-a.need || String(a.post.number).localeCompare(String(b.post.number),'fr',{numeric:true}))[0];
  for (const volunteer of pending) {
    if (done.has(volunteer.id)) continue;
    const friend = participationDetails(volunteer, editionId).friend;
    const friends = friend?.volunteerId ? candidates.filter(v => v.id === friend.volunteerId) : byName.get(normalize(friend?.name || '')) || [];
    if (friend && (friends.length !== 1 || friends[0].id === volunteer.id)) { skipped.push({ volunteer, reason: 'Binôme introuvable ou ambigu. Vérifiez les noms et la participation à cette édition.' }); done.add(volunteer.id); continue; }
    const mate = friends[0];
    const people = mate && mate.id !== volunteer.id && !done.has(mate.id) ? [volunteer, mate] : [volunteer];
    const friendAssignment = mate ? presentAssignments.find(a => a.editionId === editionId && a.volunteerId === mate.id) || planned.find(item => item.volunteer.id === mate.id)?.assignment : null;
    const group = friendAssignment ? [volunteer] : people;
    const count = person => new Set(occupied.get(person.id).filter(a=>a.editionId===editionId).map(a=>a.postId)).size;
    const limit = additional ? 3 - Math.max(...group.map(count)) : 1;
    for (let i=0;i<limit;i++) {
      const placement = choose(group, friendAssignment?.postId,mate);
      if (!placement) break;
      const {post,available}=placement;
      for (const person of group) {
        for (const {slot} of available) {
          const assignment={ id: uid(), editionId, volunteerId: person.id, postId: post.id, ...slot };
          planned.push({ volunteer:person, post, assignment, paired:Boolean(mate) });
          occupied.get(person.id).push(assignment);
        }
      }
      for(const shift of available)shift.remaining-=group.length;
      if (friendAssignment) break;
    }
    for (const person of group) {
      if (!count(person)) skipped.push({ volunteer: person, reason: 'Aucun poste compatible avec les disponibilités, les souhaits et le binôme. Vérifiez les créneaux dans la fiche.' });
      done.add(person.id);
    }
  }
  return { planned, skipped };
}

export function planningOverview(state, editionId) {
  const posts = state.posts.filter(post => post.editionId === editionId);
  const assignments = editionMissionAssignments(state, editionId);
  return {
    posts, uncovered: posts.filter(p => coverage(state, p).status !== 'Complet'),
    conflicts: assignments.filter(a => conflicts(state, a).length),
    missing: posts.filter(p => !postSlots(p, state.editions.find(e => e.id === editionId)).length || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)),
    inactive: assignments.filter(a => !participates(state.volunteers.find(v => v.id === a.volunteerId), editionId)),
  };
}
