import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../server/api.mjs';
import { createStorage } from '../server/state-storage.mjs';
import { hashPassword } from '../server/passwords.mjs';
import { seedState, testTrace } from './helpers.mjs';

const origin = 'http://localhost';
function client(db,env={}) {
  const api=createApi({storage:()=>db,env:{GAUBRE_APP_ORIGIN:origin,...env}});
  return (path,{method='GET',token,cookie,body}={})=>api(new Request(`${origin}/api/${path}`,{
    method,headers:{Origin:origin,...(token?{Authorization:`Bearer ${token}`} : {}),...(cookie?{Cookie:cookie} : {}),...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined,
  }),path.split('?')[0]);
}

test('A volunteer map requires a current valid assignment and sends only associated courses and assigned markers, including standalone posts',async()=>{
  const state=seedState();
  const [summer,winter]=state.editions;
  const editionId=summer.id;
  const trace=testTrace();
  trace.features[0].properties={note:'metadata kept private'};
  state.courses=[{id:'course',editionId,name:'Course autorisée',distance:5,color:'#abcdef',geojson:trace},
    {id:'other',editionId,name:'Autre course',distance:5,geojson:testTrace()},
    {id:'winter',editionId:winter.id,name:'Course hiver',distance:5,geojson:testTrace()}];
  state.posts=[{id:'post',editionId,name:'Mon poste',number:'1',required:1,lat:45.01,lng:1.01,courseIds:['course']},
    {id:'other-post',editionId,name:'Poste non affecté',number:'2',required:1,lat:45.02,lng:1.02,courseIds:['course']},
    {id:'unlinked',editionId,name:'Poste sans parcours',number:'3',required:1,lat:45.03,lng:1.03}];
  state.aidStations=[];
  state.volunteers=[{id:'person',firstName:'A',lastName:'B',active:true,editionIds:[editionId]}];
  state.assignments=[{id:'assignment',editionId,volunteerId:'person',postId:'post',date:'2026-12-14'},
    {id:'unlinked-assignment',editionId,volunteerId:'person',postId:'unlinked',date:'2026-12-14'}];
  let now=Date.now();
  const db=createStorage(':memory:',state,()=>now);
  const request=client(db);
  const mapPath='my-mission/map?editionId='+editionId;
  try {
    assert.equal((await request(mapPath)).status,403);
    assert.equal((await request(`course-trace?editionId=${editionId}&courseId=course`)).status,401);
    const {token}=db.createVolunteerLink('person',editionId);
    assert.equal((await request('my-mission/map?editionId='+winter.id,{token})).status,403);
    const profile=await (await request('my-mission',{token})).json();
    assert.equal(profile.mapAvailable,true);
    assert.equal(profile.state.courses,undefined);
    const response=await request(mapPath,{token});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    const scope=await response.json();
    assert.deepEqual(scope.courses.map(course=>course.id),['course']);
    assert.deepEqual(scope.posts.map(post=>post.id),['post','unlinked']);
    assert.deepEqual(scope.courses[0].geojson.features[0].properties,{});
    assert.deepEqual(scope.courses[0].geojson.features[0].geometry.coordinates,[[1.01,45.01],[1.02,45.02]]);

    const proposed=structuredClone(state);
    proposed.assignments[0].status='proposed';
    db.save(proposed,1);
    const standalone=await (await request(mapPath,{token})).json();
    assert.deepEqual(standalone.courses,[]);
    assert.deepEqual(standalone.posts.map(post=>post.id),['unlinked']);
    proposed.assignments[1].status='proposed';
    db.save(proposed,2);
    assert.equal((await request(mapPath,{token})).status,404);
    const unassigned={...state,assignments:[]};
    db.save(unassigned,3);
    assert.equal((await (await request('my-mission',{token})).json()).status,'accepted');
    assert.equal((await request(mapPath,{token})).status,404);
    for (const [index,status] of ['pending','rejected'].entries()) {
      const person={...state.volunteers[0],participations:{[editionId]:{status}}};
      db.save({...state,volunteers:[person]},4+index);
      assert.equal((await request(mapPath,{token})).status,404);
    }
    db.save(state,6);
    assert.equal((await request(mapPath,{token})).status,200);
    db.revokeVolunteerLinks('person',editionId);
    assert.equal((await request(mapPath,{token})).status,403);
    const expired=db.createVolunteerLink('person',editionId);
    now=expired.expires;
    assert.equal((await request(mapPath,{token:expired.token})).status,403);
  }finally{db.close();}
});

test('Convocations list only current volunteer links for the selected edition without exposing tokens', async () => {
  const state = seedState();
  const [summer, winter] = state.editions;
  state.volunteers = ['active', 'expired', 'revoked', 'other-edition'].map(id => ({
    id, firstName: 'Test', lastName: id, active: true, editionIds: [summer.id, winter.id],
  }));
  state.assignments = [];
  let now = Date.now();
  const db = createStorage(':memory:', state, () => now);
  const request = client(db, { GAUBRE_ADMIN_USERNAME: 'test', GAUBRE_ADMIN_PASSWORD_HASH: await hashPassword('a-test-password') });
  const path = 'volunteer-link?editionId=' + summer.id;
  try {
    assert.equal((await request(path)).status, 401);
    now = db.createVolunteerLink('expired', summer.id).expires;
    const login = await request('login', { method: 'POST', body: { username: 'test', password: 'a-test-password' } });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    db.createVolunteerLink('revoked', summer.id);
    db.createVolunteerLink('other-edition', winter.id);
    db.createVolunteerLink('application:example', summer.id);
    db.createVolunteerLink('active', summer.id);
    now += 1;
    const body = { volunteerId: 'active', editionId: summer.id };
    const issued = await request('volunteer-link', { method: 'POST', cookie, body });
    assert.equal(issued.status, 201);
    const { expires } = await issued.json();
    assert.equal((await request('volunteer-link', { method: 'DELETE', cookie, body: { ...body, volunteerId: 'revoked' } })).status, 200);
    assert.deepEqual(await (await request(path, { cookie })).json(), { links: [{ volunteerId: 'active', expires }] });
    assert.equal((await request('volunteer-link?editionId=missing', { cookie })).status, 404);
  } finally { db.close(); }
});

test('Organizer-issued application links show pending, accepted or rejected status without granting a mission map',async()=>{
  const db=createStorage(':memory:',seedState());
  const request=client(db,{GAUBRE_ADMIN_USERNAME:'test',GAUBRE_ADMIN_PASSWORD_HASH:await hashPassword('a-test-password')});
  const [summer,winter]=db.read().state.editions;
  try{
    const login=await request('login',{method:'POST',body:{username:'test',password:'a-test-password'}});
    const cookie=login.headers.get('set-cookie').split(';')[0];
    for(const [index,decision] of ['accepted','rejected'].entries()){
      await request('applications',{method:'POST',body:{firstName:'Candidate',lastName:'Privée',email:`candidate${index}@example.test`,editionId:summer.id,consent:true}});
      const application=db.listApplications().find(item=>item.status==='pending');
      const body={applicationId:application.id,editionId:summer.id};
      assert.equal((await request('application-link',{method:'POST',body})).status,401);
      assert.equal((await request('application-link',{method:'POST',cookie,body:{...body,editionId:winter.id}})).status,404);
      const issued=await request('application-link',{method:'POST',cookie,body});
      assert.equal(issued.status,201);
      const {token}=await issued.json();
      const pending=await (await request('my-mission',{token})).json();
      assert.equal(pending.status,'pending');
      assert.equal(pending.state,undefined);
      assert.equal((await request(`my-mission/map?editionId=${summer.id}`,{token})).status,403);
      const review=await request('applications/review',{method:'POST',cookie,body:{id:application.id,decision,revision:db.read().revision}});
      assert.equal(review.status,200);
      assert.equal((await (await request('my-mission',{token})).json()).status,decision);
      assert.equal((await request('application-link',{method:'DELETE',cookie,body})).status,200);
      assert.equal((await request('my-mission',{token})).status,403);
    }
  }finally{db.close();}
});

test('Une mission terrain sans poste donne accès à son parcours et synchronise seulement son intervention', async () => {
  const state = seedState();
  const editionId = state.editions[0].id;
  const [course, other] = state.courses.filter(c => c.editionId === editionId);
  for (const item of [course, other]) {
    item.geojson = testTrace();
    delete item.source;
  }
  state.assignments = [];
  state.volunteers = ['person', 'other'].map(id => ({
    id, firstName: 'Test', lastName: id, active: true, editionIds: [editionId],
  }));
  state.operations = {[editionId]: {signs: [
    {id: 'mine', label: 'Virage', terrainVolunteerId: 'person', courseIds: [course.id],
      terrainEquipment: [{typeId: 'barrier', quantity: 2}]},
    {id: 'theirs', label: 'Départ', terrainVolunteerId: 'other', courseIds: [other.id]},
  ]}};
  const db = createStorage(':memory:', state);
  try {
    const {token} = db.createVolunteerLink('person', editionId);
    const request = client(db);
    const initial = await (await request('my-mission', {token})).json();
    assert.equal(initial.mapAvailable, true);
    assert.deepEqual(initial.terrain.map(t => t.id), ['mine']);
    assert.deepEqual(initial.terrain[0].equipment, [{name: 'Barrière', quantity: 2}]);
    const map = await (await request('my-mission/map?editionId=' + editionId, {token})).json();
    assert.deepEqual(map.courses.map(c => c.id), [course.id]);
    const update = data => request('my-mission', {
      token, method: 'POST', body: {terrainId:'mine', terrainKind:'sign', revision:initial.revision, ...data},
    });
    assert.equal((await update({terrainId:'theirs',status:'done'})).status,409);
    const photo = 'data:image/jpeg;base64,AAAA';
    const uploaded = await (await update({photoSlot:'before', photo})).json();
    assert.equal(uploaded.terrain[0].photos.before, photo);
    assert.equal((await update({status:'done'})).status,409);
    const result = await update({status:'done',revision:uploaded.revision});
    assert.equal(result.status,200);
    const [mine, theirs] = db.read().state.operations[editionId].signs;
    assert.equal(mine.done,true);
    assert.equal(mine.terrainPhotos.before,photo);
    assert.equal(theirs.done,undefined);
  } finally { db.close(); }
});
