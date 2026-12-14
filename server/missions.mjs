import { participates } from '../lib/participation.mjs';
import { updateRaceOperations,raceOperations } from '../lib/race-state.mjs';
import { HttpError } from './errors.mjs';

export function missionScope(state,volunteerId,editionId){
  const person=state.volunteers.find(v=>v.id===volunteerId);
  const event=state.editions.find(e=>e.id===editionId);
  const assignments=state.assignments.filter(a=>a.volunteerId===volunteerId && a.editionId===editionId);
  if(!person || !event || !participates(person,editionId) || !assignments.length)throw new HttpError(404,'Aucune mission disponible pour cette édition.');
  return {person,event,assignments};
}
const pick=(item,keys)=>Object.fromEntries(keys.map(k=>[k,item[k]]));
export async function personalMission(db,token,data){
  const access=await db.volunteerLink(token);
  if(!access)throw new HttpError(403,'Ce lien privé est invalide, expiré ou révoqué.');
  const {volunteerId,editionId}=access;
  let {state,revision}=await db.read();
  const {person,event,assignments}=missionScope(state,volunteerId,editionId);
  if(data){
    const assignment=assignments.find(a=>a.id===data.assignmentId);
    if(!assignment || data.revision!==revision)throw new HttpError(409,'Le programme a changé. Actualisez votre fiche.');
    const previous=raceOperations(state,editionId).attendance[assignment.id];
    if(previous?.status==='present'||(previous?.status==='absent'&&previous.source!=='volunteer'))throw new HttpError(409,'Présence déjà relevée par le PC. Contactez l’organisation.');
    if(!['confirmed','absent'].includes(data.status))throw new HttpError(422,'Réponse invalide.');
    const actor={id:'volunteer:'+person.id,name:person.firstName+' '+person.lastName};
    state=updateRaceOperations(state,editionId,ops=>{
      ops.attendance[assignment.id]={status:data.status,source:'volunteer',by:actor.name,at:new Date().toISOString()};
    });
    ({revision}=await db.save(state,revision,actor,'attendance.reply'));
  }
  const ops=raceOperations(state,editionId);
  const publicAssignments=assignments.map(a=>({...pick(a,['id','volunteerId','postId','editionId','date','start','end','endDate','instructions']),status:ops.attendance[a.id]?.status||'expected'}));
  const postIds=new Set(assignments.map(a=>a.postId));
  return {editionId,volunteerId,revision,expires:access.expires,state:{
    settings:{association:state.settings?.association?{name:state.settings.association.name}:undefined},
    volunteers:[pick(person,['id','firstName','lastName'])],
    editions:[pick(event,['id','name','date','site'])],
    assignments:publicAssignments,
    posts:state.posts.filter(p=>postIds.has(p.id)&&p.editionId===editionId).map(p=>pick(p,['id','name','number','instructions','lat','lng','publicContactName','publicContactPhone']))
  }};
}
