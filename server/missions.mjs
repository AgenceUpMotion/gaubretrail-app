import { participates } from '../lib/participation.mjs';
import { updateRaceOperations,raceOperations } from '../lib/race-state.mjs';
import { coordinates, publicData } from '../domain.js';
import { legacyApplications } from './applications.mjs';
import { HttpError } from './errors.mjs';

export const applicationLinkPrefix = 'application:';

export function missionScope(state,volunteerId,editionId){
  const person=state.volunteers.find(v=>v.id===volunteerId);
  const event=state.editions.find(e=>e.id===editionId);
  if(!person || !event || !participates(person,editionId))throw new HttpError(404,'Aucune participation validée pour cette édition.');
  const editionPosts=state.posts.filter(post=>post.editionId===editionId);
  const assignments=state.assignments.filter(a=>a.volunteerId===volunteerId && a.editionId===editionId &&
    (!a.status || ['validated','confirmed'].includes(a.status)) && editionPosts.some(post=>post.id===a.postId));
  const posts=editionPosts.filter(post=>assignments.some(a=>a.postId===post.id));
  return {person,event,assignments,posts};
}
const pick=(item,keys)=>Object.fromEntries(keys.map(k=>[k,item[k]]));
async function privateAccess(db,token){
  const access=await db.volunteerLink(token);
  if(!access)throw new HttpError(403,'Ce lien privé est invalide, expiré ou révoqué.');
  return access;
}

export async function findTrackedApplication(db,state,id,editionId){
  const stored=id.startsWith('legacy:')?null:await db.findApplication(id);
  if(stored?.editionId===editionId)return stored;
  for(const volunteer of state.volunteers){
    if(`legacy:${volunteer.id}:${editionId}`!==id)continue;
    const decision=volunteer.applicationReviews?.[editionId];
    if(decision)return {status:decision,editionId};
    return legacyApplications(state).find(application=>application.id===id);
  }
}

function mappedCourses(state,editionId,posts){
  const ids=new Set(posts.flatMap(post=>post.courseIds||[]));
  return state.courses.filter(course=>course.editionId===editionId && ids.has(course.id) && (course.geojson || course.source));
}

export async function personalMission(db,token,data=null){
  const access=await privateAccess(db,token);
  const {volunteerId,editionId}=access;
  let {state,revision}=await db.read();
  if(volunteerId.startsWith(applicationLinkPrefix)){
    if(data!==null)throw new HttpError(403,'Ce lien permet de consulter votre candidature.');
    const event=state.editions.find(edition=>edition.id===editionId);
    const application=await findTrackedApplication(db,state,volunteerId.slice(applicationLinkPrefix.length),editionId);
    if(!event||!application)throw new HttpError(404,'Candidature indisponible pour cette édition.');
    return {editionId,editionName:event.name,expires:access.expires,status:application.status,settings:publicData(state).settings};
  }
  const {person,event,assignments,posts}=missionScope(state,volunteerId,editionId);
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
  return {editionId,editionName:event.name,volunteerId,revision,expires:access.expires,
    status:assignments.length?'assigned':'accepted',mapAvailable:mappedCourses(state,editionId,posts).length>0,state:{
    settings:publicData(state).settings,
    volunteers:[pick(person,['id','firstName','lastName'])],
    editions:[pick(event,['id','name','date','site'])],
    assignments:publicAssignments,
    posts:posts.map(p=>pick(p,['id','name','number','instructions','lat','lng','publicContactName','publicContactPhone']))
  }};
}

export async function personalMap(db,token,editionId,loadTrace){
  const access=await privateAccess(db,token);
  if(access.editionId!==editionId || access.volunteerId.startsWith(applicationLinkPrefix)) {
    throw new HttpError(403,'Ce lien ne donne pas accès à la carte de cette édition.');
  }
  const {state}=await db.read();
  const {posts}=missionScope(state,access.volunteerId,editionId);
  const courses=mappedCourses(state,editionId,posts);
  if(!courses.length)throw new HttpError(404,'Aucun parcours n’est disponible pour vos missions.');
  const traces=await Promise.all(courses.map(async course=>{
    try {
      const trace=await loadTrace(course);
      const features=trace.features.map(({geometry})=>({
        type:'Feature',properties:{},geometry:{type:'LineString',coordinates:geometry.coordinates.map(([lng,lat])=>[lng,lat])}
      }));
      return {...pick(course,['id','name','color']), geojson:{type:'FeatureCollection',features}};
    } catch(error) {
      if(error instanceof HttpError && error.status===404)return null;
      throw error;
    }
  }));
  const available=traces.filter(Boolean);
  if(!available.length)throw new HttpError(404,'Aucune trace n’est disponible pour vos missions.');
  const availableIds=new Set(available.map(course=>course.id));
  const markers=posts.filter(post=>coordinates(post) && post.courseIds?.some(id=>availableIds.has(id)));
  return {courses:available,posts:markers.map(post=>pick(post,['id','name','number','lat','lng'])),expires:access.expires};
}
