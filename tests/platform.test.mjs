import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreArchive} from '../scripts/restore-archive.mjs';
import {roadbookDocument} from '../features/race/documents.mjs';
import {syncNjuko} from '../server/njuko-sync.mjs';
import {njukoVault} from '../server/njuko-vault.mjs';
import {hashPassword} from '../server/passwords.mjs';
import {HttpError} from '../server/errors.mjs';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seedState,testTrace} from './helpers.mjs';
import {createClubs} from '../server/clubs.mjs';
import {createStorage} from '../server/state-storage.mjs';
import {createApi} from '../server/api.mjs';
import {fetchFeed,feedConfiguration,njukoSummary} from '../server/feeds.mjs';
import {applySummary} from '../lib/feeds.mjs';
import {flightTrack} from '../map/flight.mjs';
import {coverage,publicData} from '../domain.js';
import {personalMission} from '../server/missions.mjs';
import {canPublish} from '../lib/participation.mjs';
import {courseStops,simulatePassages,preparationTasks} from '../features/race/checkpoints.mjs';
import {operationalOverview} from '../features/race/model.mjs';
import {planAssignments} from '../features/planning/model.mjs';
import {applicationPayload,reviewState} from '../server/applications.mjs';
import {writeBackupArchive,readBackupArchive} from '../server/backup-archive.mjs';

test('Seul le super admin peut changer d’association et sa déconnexion vaut partout',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'trail-managed-'));
  const password='test-super-admin-only',passwordHash=await hashPassword(password);
  const env={GAUBRE_ADMIN_USERNAME:'super',GAUBRE_ADMIN_PASSWORD_HASH:passwordHash,GAUBRE_CLUB_DIRECTORY:directory};
  const clubs=createClubs(env),main=createStorage(':memory:',seedState());
  const api=createApi({env,clubs,storage:()=>main});
  const marsi='?association=la-marsi';
  const request=(path,cookie='',data)=>api(new Request('http://localhost/api/'+path,{
    method:data?'POST':'GET',headers:{Origin:'http://localhost',Cookie:cookie,'Content-Type':'application/json'},
    body:data?JSON.stringify(data):undefined}),path.split('?')[0]);
  async function login(username,scope=''){
    const reply=await request('login'+scope,'',{username,password});
    assert.equal(reply.status,200);
    return reply.headers.get('set-cookie').split(';')[0];
  }
  try{
    const data={slug:'la-marsi',name:'La Marsi',event:'Été',season:'summer',date:'2027-06-06',site:'Parc',contact:'contact@example.test'};
    clubs.createManaged(data);
    const db=clubs.storage(clubs.resolveManaged(data.slug));
    for(const storage of [main,db])storage.saveUser({id:'local',username:'local',name:'Local',passwordHash,role:'admin',active:true});
    for(const scope of ['',marsi]){
      const local=await login('local',scope);
      assert.equal((await request('state'+scope,local)).status,200);
      assert.equal((await request('state'+(scope?'':marsi),local)).status,401);
      assert.equal((await request('clubs'+scope,local)).status,404);
      assert.equal((await request('clubs'+scope,local,{...data,slug:'autre'})).status,404);
      const root=await login('super',scope);
      assert.equal((await request('state',root)).status,200);
      assert.equal((await request('state'+marsi,root)).status,200);
      assert.equal((await request('logout'+marsi,root,{})).status,200);
      assert.equal((await request('state',root)).status,401);
      assert.equal((await request('state'+marsi,root)).status,401);
    }
  }finally{main.close();clubs.close();rmSync(directory,{recursive:true,force:true});}
});

test('Deux associations ont des bases, comptes, candidatures et sessions séparés',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'trail-clubs-'));
  const env={GAUBRE_APP_ORIGIN:'https://main.test',GAUBRE_CLUB_DOMAIN:'clubs.test',GAUBRE_CLUB_DIRECTORY:directory,NODE_ENV:'production'};
  const clubs=createClubs(env);
  const api=createApi({env,clubs,storage:()=>{throw Error('main database should not open');}});
  function request(slug,path,body,cookie='',token=''){
    const origin='https://'+slug+'.clubs.test';
    return api(new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined}),path.split('?')[0]);
  }
  try{
    assert.equal((await request('absent','session')).status,404);
    for(const slug of ['marche','trail']){
      const token=clubs.invite(slug).url.split('=')[1];
      assert.deepEqual(await (await request(slug,'session')).json(),{activation:true});
      const data={token,name:slug,username:'club',password:'MotDePasseTest'+slug,event:slug+' 2027',site:'Parc',date:'2027-05-01',contact:'contact@example.test',season:'summer'};
      assert.equal((await request(slug,'activate',data)).status,201);
      assert.throws(()=>clubs.invite(slug));
      assert.equal((await request(slug,'activate',data)).status,401);
      const pub=await (await request(slug,'public')).json();
      assert.equal(pub.state.settings.association.name,slug);
      assert.equal(pub.state.posts,undefined);assert.equal(pub.state.courses,undefined);
      assert.equal(pub.state.editions[0].registration,'draft');
    }
    const body={username:'club',password:'MotDePasseTestmarche'};
    const login=await request('marche','login',body);
    assert.equal(login.status,200);
    const cookie=login.headers.get('set-cookie').split(';')[0];
    assert.equal((await request('marche','state',null,cookie)).status,200);
    assert.equal((await request('trail','state',null,cookie)).status,401);
    assert.equal((await request('trail','login',body)).status,401);
    assert.equal((await request('marche','clubs',null,cookie)).status,404);
    const db=clubs.storage(clubs.resolveHost('marche.clubs.test'));
    db.submitApplication({id:'a',editionId:'1',email:'test@example.test'});
    assert.equal(clubs.storage(clubs.resolveHost('trail.clubs.test')).listApplications().length,0);
    const {state,revision}=db.read();
    const editionId=state.editions[0].id;
    state.volunteers.push({id:'volunteer',firstName:'A',lastName:'B',active:true,editionIds:[editionId]});
    state.courses.push({id:'course',editionId,name:'Course',distance:2,geojson:testTrace()},
      {id:'legacy',editionId,name:'Trace héritée',distance:42,source:'./data/routes/42.geojson'});
    state.posts.push({id:'post',editionId,number:'1',name:'Poste',required:1,courseIds:['course']});
    state.assignments.push({id:'assignment',editionId,volunteerId:'volunteer',postId:'post',date:'2027-05-01'});
    state.owners.push({id:'owner',lastName:'Contact',editionDetails:{[editionId]:{agreementStatus:'approved'}}});
    db.save(state,revision);
    assert.equal(db.read().state.owners[0].editionDetails[editionId].agreementStatus,'approved');
    assert.deepEqual(clubs.storage(clubs.resolveHost('trail.clubs.test')).read().state.owners,[]);
    const {token}=db.createVolunteerLink('volunteer',editionId);
    const map=`my-mission/map?editionId=${editionId}`;
    assert.equal((await request('marche',map,null,'',token)).status,200);
    assert.equal((await request('trail',map,null,'',token)).status,403);
    assert.equal((await request('marche',`course-trace?editionId=${editionId}&courseId=legacy`,null,cookie)).status,404);
    assert.equal((await request('marche','map-assets/site-context',null,cookie)).status,404);
  }finally{clubs.close();rmSync(directory,{recursive:true,force:true});}
});

test('Njuko II v1.6.12 · slug public, authentification, structure et agrégats sans identité',async()=>{
  const calls=[];
  const cfg=feedConfiguration({GAUBRE_NJUKO:JSON.stringify({main:{ete:{slug:'test-trail',username:'demo',password:'test',structure:'club'}}})},'main','ete');
  const output=await fetchFeed(cfg,async(url,init)=>{
    calls.push(url);
    if(url==='https://front-api.njuko.com/edition/url/test-trail'){assert.equal(init.headers.Authorization,undefined);return Response.json({_id:'event'});}
    if(url==='https://api.njuko.com/user/authenticate'){assert.deepEqual(JSON.parse(init.body),{username:'demo',password:'test'});return Response.json({token:'auth'});}
    if(url.endsWith('/user/change-structure')){assert.equal(init.headers.Authorization,'Bearer auth');return Response.json({token:'second'});}
    assert.equal(init.headers.Authorization,'Bearer second');
    assert.equal(init.method,'GET');assert.equal(init.body,undefined);
    if(url.endsWith('/competitions-for-edition/event'))return Response.json([{_id:'c',name:[{language:'fr',translation:'Circuit'}]}]);
    if(url.endsWith('/registrations/event')){
      const row={_id:'1',competition:{_id:'c'},isDeleted:false,isRegistered:true,email:'secret@example.test'};
      return Response.json([row,row,{...row,_id:'2',isDeleted:true},{...row,_id:'3',isRegistered:false}]);
    }
    throw Error('route');
  });
  assert.equal(calls.length,5);assert.doesNotMatch(JSON.stringify(output),/secret|@/);
  assert.deepEqual(output.summary,{duplicates:1,skipped:2,missing:0,groups:[{id:'c',race:'Circuit',team:false,count:1}]});
  const state=seedState(),course=state.courses[0];
  const next=applySummary(state,course.editionId,'njuko',output.summary,{c:course.id},output.at);
  assert.equal(next.courses[0].participants,1);assert.equal(publicData(next).courses,undefined);
  assert.throws(()=>njukoSummary('id',[],{results:[]}));
  assert.throws(()=>feedConfiguration({GAUBRE_NJUKO:'{}'},'club:a','ete'));
});

test('Vault Njuko · accès privés par édition et par association, remplacement vérifié',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'trail-vault-')),db=createStorage(':memory:',seedState());
  const env={GAUBRE_NJUKO_KEY:'a'.repeat(64),GAUBRE_NJUKO_DIRECTORY:dir,GAUBRE_APP_ORIGIN:'https://main.test'};
  const edition=db.read().state.editions[0].id;
  const path='?source=njuko&edition='+edition;
  const token='test-private-credential';
  const api=createApi({env,storage:()=>db,readNjuko:async config=>{
    if(config.token!==token)throw new HttpError(502,'Accès refusé.');
    return {summary:{groups:[]}};
  }});
  let cookie='';
  async function call(route,method='GET',body){
    return api(new Request(env.GAUBRE_APP_ORIGIN+'/api/'+route+path,{method,headers:{Origin:env.GAUBRE_APP_ORIGIN,Cookie:cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),route);
  }
  try{
    const password='test-account-2026', passwordHash=await hashPassword(password);
    for(const role of ['organizer','admin']){
      db.saveUser({id:role,username:role,name:role,role,active:true,passwordHash});
      cookie=(await call('login','POST',{username:role,password})).headers.get('set-cookie').split(';')[0];
      assert.equal((await call('feeds/config')).status,role==='admin'?200:403);
    }
    const reply=await call('feeds/config','PUT',{editionId:'event',token});
    assert.equal(reply.status,200);assert.ok(!(await reply.text()).includes(token));
    assert.equal((await call('feeds/config','PUT',{editionId:'event',token:'bad'})).status,502);
    assert.equal((await call('feeds')).status,200);
    assert.equal(njukoVault(env,'main',edition).read().token,token);
    assert.equal(njukoVault(env,'club:test',edition).read(),null);
    assert.equal(njukoVault(env,'main','other').read(),null);
    assert.throws(()=>njukoVault({...env,GAUBRE_NJUKO_KEY:'b'.repeat(64)},'main',edition).read());
    assert.ok(!readFileSync(join(dir,'njuko.sqlite')).includes(token));
    assert.ok(!JSON.stringify(db.exportArchive()).includes(token));
    assert.equal((await call('feeds/config','DELETE')).status,200);
    assert.equal((await call('feeds')).status,503);
  }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('Restauration hors ligne · relecture, candidature, compte et refus d’écrasement',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'trail-restore-')),db=createStorage(':memory:',seedState());
  const destination=join(dir,'copy.sqlite'),key='f'.repeat(64);
  try{
    db.saveUser({id:'club',username:'club',name:'Club',active:true,role:'admin',passwordHash:await hashPassword('test-password-2026')});
    db.submitApplication({id:'a',editionId:'1',email:'test@example.test',status:'pending'});
    db.save(seedState(),1);
    const file=await writeBackupArchive(db,dir,key);
    assert.equal(await restoreArchive(file,key,destination),2);
    await assert.rejects(restoreArchive(file,key,destination),{code:'EEXIST'});
  }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('Roadbook terrain · annuaire et incidents réservés au PC',()=>{
  const {s,summer}=scenario();
  s.raceOperations={[summer.id]:{incidents:[{title:'Incident confidentiel',status:'open'}]}};
  assert.doesNotMatch(roadbookDocument(s,summer.id),/Incident confidentiel|private@example/);
  assert.match(roadbookDocument(s,summer.id,{includeContacts:true}),/Incident confidentiel/);
});

test('Estimation de nuit · parcours ordonné, retard et barrière au lendemain',()=>{
  const course={editionId:'event',id:'trail',departureTime:'23:00',firstDuration:'02:00',lastDuration:'04:00'};
  const state={posts:[{id:'p',editionId:'event',lat:0,lng:.02},{id:'far',editionId:'event',lat:0,lng:2,courseIds:['trail']}],aidStations:[{id:'a',editionId:'event',lat:0,lng:.01}]};
  const {stops,unplaced}=courseStops(state,course,[[0,0],[.04,0]]);
  assert.equal(unplaced.length,1);
  assert.deepEqual(stops.map(p=>p.key),['aidStations-a','posts-p','finish']);
  const gates=[{courseId:'trail',point:'posts-p',time:'01:10',day:1}];
  assert.equal(simulatePassages(course,stops,gates)[1].late,0);
  assert.equal(simulatePassages(course,stops,gates,15)[1].late,5);
  const tasks=preparationTasks('2028-03-01',[]);
  assert.equal(tasks.at(-3).dueDate,'2028-02-29');
  assert.equal(preparationTasks('2028-03-01',tasks).length,0);
});

test('Attribution par relève · seul le créneau libre et compatible est proposé',()=>{
  const {s,summer,date}=scenario();
  s.volunteers.push({...s.volunteers[0],id:'second',participations:{[summer.id]:{availabilitySlots:[{date,start:'12:00',end:'14:00'}]}}});
  const result=planAssignments(s,summer.id);
  assert.equal(result.planned.length,1);
  assert.equal(result.planned[0].assignment.start,'12:00');
});

test('Traitement Njuko · consentement par course, hausses, stabilité et arrêt sur baisse',async()=>{
  const state=seedState(),course=state.courses[0],id=course.editionId;
  course.participants=8;course.feeds={njuko:{count:8,id:'competition',scheduled:true}};
  const db=createStorage(':memory:',state),env={GAUBRE_NJUKO:JSON.stringify({main:{[id]:{token:'test',editionId:'event'}}})};
  const run=count=>syncNjuko(db,env,null,async()=>({summary:{groups:[{id:'competition',race:'Marche',count},{id:'other',count:40}]},at:'2027-01-01T00:00:00Z'}));
  try{
    assert.equal((await run(10))[0].status,'updated');
    assert.equal((await run(10))[0].status,'unchanged');
    assert.equal((await run(7))[0].status,'review');
    const {state:next,revision}=db.read();
    assert.equal(revision,2);assert.equal(next.courses[0].participants,10);
    next.courses[0].feeds.njuko.scheduled=false;db.save(next,revision);
    assert.deepEqual(await run(12),[]);
  }finally{db.close();}
});

function scenario(){
  const s=seedState(),[summer,winter]=s.editions;
  const date='2027-05-01'; summer.date=date;
  s.volunteers=[{id:'person',firstName:'Test',lastName:'Un',active:true,email:'private@example.test',publicVisible:true,editionIds:[summer.id]}];
  s.posts=[{id:'p',editionId:summer.id,name:'Départ',publicVisible:true,number:'1',required:1,timeSlots:[['08:00','10:00'],['12:00','14:00']]}];
  s.assignments=[{id:'a',volunteerId:'person',postId:'p',editionId:summer.id,date,start:'08:00',end:'10:00'}];
  s.aidStations=[];
  return {s,summer,winter,date};
}
test('Un refus par édition prévaut et les panneaux de balisage restent privés',()=>{
  const {s,summer,winter}=scenario();
  s.volunteers[0].participations={[summer.id]:{publicVisible:true}};
  const next=reviewState(s,{email:s.volunteers[0].email,publicVisible:false,editionId:winter.id},'accepted');
  next.posts.push({...s.posts[0],id:'w',editionId:winter.id});
  next.assignments.push({...s.assignments[0],id:'b',editionId:winter.id,postId:'w'});
  next.operations={[summer.id]:{signs:[{id:'sg',lat:46,lng:1,label:'Privé'}]}};
  const pub=publicData(next);
  assert.equal(canPublish(next.volunteers[0],summer.id),true);
  assert.equal(canPublish(next.volunteers[0],winter.id),false);
  assert.equal(pub.assignments,undefined);assert.equal(pub.volunteers,undefined);assert.equal(pub.mapElements,undefined);
  summer.registration='closed';
  assert.throws(()=>applicationPayload({email:'a@example.test',consent:true,firstName:'A',lastName:'B',editionId:summer.id},s),/fermées/);
});
test('Créneaux hérités et incompatibilités internes',()=>{
  const {s,summer,date}=scenario();
  assert.notEqual(coverage(s,s.posts[0]).status,'Complet');
  s.assignments=[];s.posts[0].timeSlots=[['08:00','11:00'],['10:00','12:00']];
  s.volunteers[0].participations={[summer.id]:{availabilitySlots:[{date,start:'06:00',end:'18:00'}]}};
  assert.equal(planAssignments(s,summer.id).planned.length,0);
});
test('Mission privée, confirmation, remplacement sur absence et révocation',async()=>{
  const {s,summer}=scenario();
  s.volunteers[0].publicVisible=false;s.posts[0].publicVisible=false;
  s.posts[0].timeSlots=[['08:00','10:00']];
  const db=createStorage(':memory:',s);
  try{
    const {token}=db.createVolunteerLink('person',summer.id);
    const page=await personalMission(db,token);
    assert.ok(page.expires>Date.now());assert.equal(page.state.assignments.length,1);assert.doesNotMatch(JSON.stringify(page),/@example/);
    const reply=await personalMission(db,token,{assignmentId:'a',status:'confirmed',revision:page.revision});
    await assert.rejects(personalMission(db,token,{assignmentId:'x',status:'absent',revision:reply.revision}));
    await personalMission(db,token,{assignmentId:'a',status:'absent',revision:reply.revision});
    assert.equal(operationalOverview(db.read().state,summer.id).replacements.length,1);
    db.revokeVolunteerLinks('person',summer.id);
    await assert.rejects(personalMission(db,token),/révoqué/);
  }finally{db.close();}
});
test('Deux archives manuelles le même jour gardent les deux révisions',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'trail-archives-')),key='0'.repeat(64),db=createStorage(':memory:',seedState());
  try{
    const first=await writeBackupArchive(db,dir,key);
    db.save(seedState(),1);
    const second=await writeBackupArchive(db,dir,key);
    assert.notEqual(first,second);assert.equal((await readBackupArchive(second,key)).revision,2);
  }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test('Survol · interpolation selon la distance et altitude du GPX',()=>{
  const track=flightTrack([[0,0,100],[.01,0,120],[.04,0,180]]);
  assert.ok(Math.abs(track.sample(track.distance/2).elevation-140)<.1);
  assert.equal(track.camera(0).bearing,90);assert.equal(flightTrack([[0,0],[0,0]]),null);
});

test('Une absence libère uniquement la plage concernée et le renfort résout l’alerte', () => {
  const {s,summer,date}=scenario();
  const editionId=summer.id;
  s.posts[0].timeSlots=[['08:00','12:00']];
  s.assignments.push({...s.assignments[0],id:'b',start:'10:00',end:'12:00',volunteerId:'relay'});
  s.volunteers.push({...s.volunteers[0],id:'relay'}, {...s.volunteers[0],id:'backup',
    participations:{[editionId]:{availabilitySlots:[{date,start:'08:00',end:'10:00'}]}}});
  s.raceOperations={[editionId]:{attendance:{a:{status:'absent'}}}};
  assert.equal(coverage(s,s.posts[0]).assigned,0);
  const [alert]=operationalOverview(s,editionId).replacements;
  assert.equal(alert.slot.end,'10:00');
  const {planned}=planAssignments(s,editionId,{additional:true});
  assert.deepEqual(planned.map(({assignment:a})=>[a.volunteerId,a.start,a.end]),[['backup','08:00','10:00']]);
  s.assignments.push(planned[0].assignment);
  const pc=operationalOverview(s,editionId);
  assert.equal(pc.replacements.length,0);
  assert.equal(pc.present,0);
  assert.equal(pc.absent,1);
  assert.equal(coverage(s,s.posts[0]).status,'Complet');
});

test('Le planning complète la fin de nuit sans doubler une mission déjà couverte', () => {
  const {s,summer,date}=scenario();
  const endDate='2027-05-02';
  delete s.posts[0].timeSlots;
  Object.assign(s.posts[0],{date,start:'23:00',endDate,end:'02:00'});
  Object.assign(s.assignments[0],{start:'23:00',endDate,end:'00:30'});
  s.volunteers.push({...s.volunteers[0],id:'night',
    participations:{[summer.id]:{availabilitySlots:[{date,start:'22:00',endDate,end:'03:00'}]}}});
  const result=planAssignments(s,summer.id,{additional:true});
  assert.deepEqual(result.planned.map(({assignment:a})=>[a.date,a.start,a.end]),[[endDate,'00:30','02:00']]);
});

test('Le pointage reste lié à la personne, au poste et aux horaires validés',async()=>{
  const {stampRaceOperations}=await import('../server/race-operations.mjs');
  const {s,summer}=scenario();
  s.raceOperations={[summer.id]:{attendance:{a:{status:'present',source:'pc'}}}};
  const next=structuredClone(s);
  const read=()=>stampRaceOperations(s,next,{name:'PC'}).raceOperations[summer.id].attendance.a;
  next.assignments[0].instructions='Prendre un gilet';
  assert.equal(read().status,'present');
  next.assignments[0].endDate=next.assignments[0].date;
  assert.equal(read().status,'present');
  for(const [key,value] of Object.entries({volunteerId:'relief',postId:'other',start:'09:00'})){
    next.assignments[0]={...s.assignments[0],[key]:value};
    assert.equal(read(),undefined);
  }
  next.assignments=[];
  assert.equal(read(),undefined);
  assert.equal(s.raceOperations[summer.id].attendance.a.status,'present');
});
