import { slotInterval } from './participation.mjs';

export const INCIDENT_STATES = ['open', 'handling', 'closed'];
export const PRESENCE_STATES = ['expected', 'confirmed', 'present', 'absent'];
export const POST_STATES = ['planned', 'ready', 'open', 'closed'];
export function raceOperations(state, editionId) {
  return { incidents: [], attendance: {}, posts: {}, tasks: [], supplyRules: [], logistics: {}, pcContact: {}, ...state.raceOperations?.[editionId] };
}
// Only call on a private copy during a planning save. A check-in belongs to
// one person at one post and time, even when the editor reuses the assignment ID.
export function clearChangedAttendance(previous, next) {
  if (!next.raceOperations) return;
  const before = new Map(previous.assignments.map(a => [a.id, a]));
  const after = new Map(next.assignments.map(a => [a.id, a]));
  for (const ops of Object.values(next.raceOperations)) {
    for (const id of Object.keys(ops.attendance || {})) {
      const old = before.get(id), current = after.get(id);
      if (!old) continue;
      if (!current || ['volunteerId','postId','editionId','date','start','end'].some(key => old[key] !== current[key])
        || (old.endDate || old.date) !== (current.endDate || current.date)) {
        delete ops.attendance[id];
      }
    }
  }
}

export function updateRaceOperations(state, editionId, change) {
  const next = structuredClone(state); next.raceOperations ||= {};
  next.raceOperations[editionId] = raceOperations(next, editionId); change(next.raceOperations[editionId]); return next;
}
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const text = (value, limit, required = false) => (value === undefined && !required) || (typeof value === 'string' && value.length <= limit && (!required || value.trim().length));
const integer = (value, max = 1000000) => Number.isSafeInteger(value) && value >= 0 && value <= max;
export function validateRaceOperations(state) {
  if (state.raceOperations === undefined) return;
  if (!object(state.raceOperations)) throw Error('Suivi de course invalide.');
  for (const [editionId, raw] of Object.entries(state.raceOperations)) {
    if (!state.editions.some(e => e.id === editionId) || !object(raw)) throw Error('Édition du suivi de course invalide.');
    const ops = raceOperations(state, editionId);
    for (const key of ['incidents','tasks','supplyRules']) {
      if (!Array.isArray(ops[key]) || ops[key].length > 5000) throw Error('Liste de suivi de course invalide.');
      const ids = new Set(); for (const record of ops[key]) { if (!object(record) || !text(record.id, 120, true) || ids.has(record.id)) throw Error('Identifiant du suivi invalide.'); ids.add(record.id); }
    }
    for (const incident of ops.incidents) if (!text(incident.title,200,true) || !text(incident.description,4000) || !text(incident.responsible,120) || !INCIDENT_STATES.includes(incident.status) || !['incident','abandon','balisage','logistics'].includes(incident.kind) || !['info','warning','urgent'].includes(incident.severity) || !text(incident.bib,30)) throw Error('Événement de main courante invalide.');
    for(const incident of ops.incidents){
      if(incident.volunteerReportKind!==undefined&&(!['message','incident'].includes(incident.volunteerReportKind)||!text(incident.volunteerId,120,true)))throw Error('Signalement bénévole invalide.');
      if(!text(incident.volunteerReply,2000))throw Error('Réponse au bénévole invalide.');
      const p=incident.position;
      if(p!==undefined&&(!object(p)||!Number.isFinite(p.lat)||Math.abs(p.lat)>90||!Number.isFinite(p.lng)||Math.abs(p.lng)>180||!Number.isFinite(p.accuracy)||p.accuracy<0||p.accuracy>100000))throw Error('Position de signalement invalide.');
    }
    if(ops.gates!==undefined){
      if(!Array.isArray(ops.gates)||ops.gates.length>5000)throw Error('Liste des barrières invalide.');
      const seen=new Set();
      for(const gate of ops.gates){
        const key=JSON.stringify([gate?.courseId,gate?.point]);
        if(!object(gate)||!text(gate.courseId,120,true)||!text(gate.point,150,true)||!text(gate.name,150)||!integer(gate.day,41)||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(gate.time)||seen.has(key))throw Error('Barrière horaire invalide.');
        seen.add(key);
      }
    }
    if(ops.manualShifts!==undefined){
      if(!Array.isArray(ops.manualShifts)||ops.manualShifts.length>5000)throw Error('Liste des relèves invalide.');
      const ids=new Set();
      for(const draft of ops.manualShifts){
        const post=state.posts.find(post=>post.id===draft?.postId),interval=slotInterval(draft);
        if(!object(draft)||!text(draft.id,120,true)||ids.has(draft.id)||!text(draft.postId,120,true)||post&&post.editionId!==editionId||!interval||interval[1]-interval[0]>42*86400000||!integer(draft.required,100)||draft.required<1)throw Error('Brouillon de relève invalide.');
        ids.add(draft.id);
      }
    }
    for (const task of ops.tasks) if (!text(task.title,200,true) || !text(task.responsible,120) || !text(task.notes,2000) || !['todo','doing','done'].includes(task.status) || task.dueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate) || new Date(`${task.dueDate}T12:00:00Z`).toISOString().slice(0,10) !== task.dueDate)) throw Error('Tâche de préparation invalide.');
    for (const rule of ops.supplyRules) if (!text(rule.name,100,true) || !['L','kg','pièce'].includes(rule.unit) || !Number.isFinite(rule.perPassage) || rule.perPassage < 0 || rule.perPassage > 1000 || !Number.isFinite(rule.packSize) || rule.packSize <= 0 || !Number.isFinite(rule.marginPercent) || rule.marginPercent < 0 || rule.marginPercent > 100) throw Error('Règle de ravitaillement invalide.');
    for (const key of ['attendance','posts','logistics','pcContact']) if (!object(ops[key])) throw Error('Détail du suivi de course invalide.');
    for (const [id, item] of Object.entries(ops.attendance)) { if (!object(item) || !PRESENCE_STATES.includes(item.status)) throw Error('Présence invalide.'); const assignment = state.assignments.find(a => a.id === id); if (assignment && assignment.editionId !== editionId) throw Error('La présence appartient à une autre édition.'); }
    for (const [id, item] of Object.entries(ops.posts)) { if (!object(item) || !POST_STATES.includes(item.status)) throw Error('État de poste invalide.'); const post = state.posts.find(p => p.id === id); if (post && post.editionId !== editionId) throw Error('Le poste appartient à une autre édition.'); }
    for (const item of Object.values(ops.logistics)) {
      if (!object(item) || !text(item.driver,120) || !text(item.notes,2000) || !Array.isArray(item.items) || item.items.length > 500) throw Error('Tournée de matériel invalide.');
      const ids = new Set(); for (const material of item.items) { if (!state.equipmentTypes.some(t => t.id === material.typeId) || ids.has(material.typeId) || !integer(material.delivered) || !integer(material.returned) || material.returned > material.delivered) throw Error('Quantités de livraison ou retour invalides.'); ids.add(material.typeId); }
    }
    if (!text(ops.pcContact.name,120) || !text(ops.pcContact.phone,50)) throw Error('Contact PC course invalide.');
  }
}
