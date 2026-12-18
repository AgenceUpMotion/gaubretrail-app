import { clearChangedAttendance, raceOperations } from '../lib/race-state.mjs';

export function stampRaceOperations(previous, incoming, actor, now = new Date().toISOString()) {
  if (!incoming.raceOperations) return incoming;
  const next=structuredClone(incoming);
  clearChangedAttendance(previous, next);
  for(const [editionId,ops] of Object.entries(next.raceOperations)) {
    const before=raceOperations(previous,editionId);
    if(Array.isArray(ops.incidents)) for(const incident of ops.incidents) {
      const old=before.incidents.find(item=>item.id===incident.id);
      const keys=['title','description','postId','kind','severity','status','responsible','bib','volunteerReply'];
      const changed=!old||keys.some(key=>incident[key]!==old[key]);
      incident.createdAt=old?.createdAt||now;incident.createdBy=old?.createdBy||actor.name;
      incident.updatedAt=changed?now:old.updatedAt;
      incident.history=changed?[...(old?.history||[]),{at:now,by:actor.name,status:incident.status}].slice(-50):(old.history||[]);
    }
    for(const key of ['attendance','posts']) if(ops[key]&&typeof ops[key]==='object') for(const [id,item] of Object.entries(ops[key])) {
      const old=before[key][id];
      if(key==='attendance')item.source=old?.status===item.status?old.source:'pc';
      item.at=old?.status===item.status?old.at:now;item.by=old?.status===item.status?old.by:actor.name;
    }
  }
  return next;
}
