import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStorage } from '../server/state-storage.mjs';
import { createApi } from '../server/api.mjs';
import { hashPassword } from '../server/passwords.mjs';
import { coverage, validate } from '../domain.js';
import { planAssignments } from '../features/planning/model.mjs';
import { legacyApplications, reviewState } from '../server/applications.mjs';
import { participates } from '../lib/participation.mjs';
import { removeEdition } from '../lib/editions.mjs';
import { encryptArchive, decryptArchive, writeBackupArchive } from '../server/backup-archive.mjs';
import { missionDocument } from '../features/missions/document.mjs';
import { seedState } from './helpers.mjs';

async function fixture() {
  const storage = createStorage(':memory:', seedState());
  const env = { GAUBRE_ADMIN_USERNAME: 'test', GAUBRE_ADMIN_PASSWORD_HASH: await hashPassword('integration-password'), GAUBRE_APP_ORIGIN: 'http://localhost' };
  const handle = createApi({ storage: () => storage, env }); let cookie = '';
  const request = (route, method = 'GET', body, headers = {}) => handle(new Request(`http://localhost/api/${route}`, { method, headers: { Origin: 'http://localhost', Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }), route.split('?')[0]);
  const login = async (username = 'test', password = 'integration-password') => { const response = await request('login', 'POST', { username, password }); if (response.ok) cookie = response.headers.get('set-cookie').split(';')[0]; return response; };
  return { storage, request, login, anonymous() { cookie = ''; } };
}

test('Disabling, reopening and deleting an edition isolate public applications and private links', async t => {
  const f = await fixture();
  t.after(() => f.storage.close());
  const { state } = f.storage.read();
  const [summer, winter] = state.editions;
  const apply = editionId => f.request('applications', 'POST', { firstName:'A', lastName:'B', email:'a@example.org', consent:true, editionId });
  const save = revision => f.request('state', 'PUT', state, { 'If-Match': String(revision) });
  const visible = async () => (await (await f.request('public')).json()).state.editions.map(e => e.id);
  assert.equal((await apply(summer.id)).status, 201);
  assert.equal((await apply(winter.id)).status, 201);
  await f.login();
  const link = f.storage.createVolunteerLink('v', summer.id);
  const other = f.storage.createVolunteerLink('v', winter.id);
  summer.registration = 'disabled';
  assert.equal((await save(1)).status, 200);
  assert.deepEqual(await visible(), [winter.id]);
  assert.equal((await apply(summer.id)).status, 422);
  assert.ok(f.storage.volunteerLink(link.token));
  assert.equal(f.storage.listApplications().length, 2);
  assert.throws(() => f.storage.submitApplication({editionId:summer.id}, 1), /fermées/);
  summer.registration = 'open';
  assert.equal((await save(2)).status, 200);
  assert.deepEqual(await visible(), [summer.id, winter.id]);
  removeEdition(state, summer.id);
  assert.equal((await save(2)).status, 409);
  assert.equal(f.storage.listApplications().length, 2);
  assert.equal((await save(3)).status, 200);
  assert.deepEqual(await visible(), [winter.id]);
  assert.equal((await apply(summer.id)).status, 422);
  assert.deepEqual(f.storage.listApplications().map(item => item.editionId), [winter.id]);
  assert.equal(f.storage.volunteerLink(link.token), null);
  assert.ok(f.storage.volunteerLink(other.token));
  assert.equal(f.storage.readBackup('revision:3').editions.length, 2);
  assert.throws(() => removeEdition(state, winter.id), /minimum/);
});

test('Edition deletion preserves the shared directory without transferring registrations or consent', () => {
  const state = seedState();
  const [a,b] = state.editions.map(item => item.id);
  const contact = { firstName:'A', lastName:'B', active:true };
  state.volunteers = [
    { ...contact, id:'solo', editionIds:[a], applicationPending:true, application:{editionId:a}, applicationHistory:[{editionId:a}] },
    { ...contact, id:'shared', editionIds:[a,b], publicVisible:true, participations:{[a]:{publicVisible:true},[b]:{status:'accepted'}}, applicationReviews:{[a]:'accepted'} },
    { ...contact, id:'legacy' },
  ];
  const postId = state.posts.find(item => item.editionId === a).id;
  state.assignments = [{id:'shift',editionId:a,volunteerId:'legacy',postId,date:'2026-07-01'}];
  state.messages = [{id:'thread',editionId:a,volunteerId:'legacy',postId,status:'lu',entries:[]}];
  state.operations = {[a]:{},[b]:{signs:[]}};
  state.raceOperations = {[a]:{},[b]:{}};
  state.routeReports = [{editionId:a, sources:[], warnings:[], courseIds:[]}];
  state.owners = [{id:'owner',lastName:'C',referentId:'solo',editionDetails:{[a]:{},[b]:{agreementStatus:'approved'}}}];
  state.parcels = [{id:'parcel',ownerId:'owner',geometry:{type:'Polygon',coordinates:[[[0,0],[1,1],[0,1],[0,0]]]},
    history:[{ownerId:'owner',editionId:a}],editionDetails:{[a]:{},[b]:{excluded:true}}}];
  state.providerTypes = [{id:'food',name:'Restauration'}];
  state.providers = [{id:'provider',typeId:'food',company:'Test',editionDetails:{[a]:{},[b]:{cost:30}}}];
  validate(state);
  removeEdition(state, a);
  validate(state);
  const [solo, shared, legacy] = state.volunteers;
  assert.deepEqual(solo.editionIds, []);
  assert.equal(solo.applicationPending, false);
  assert.equal(participates(legacy,b), false);
  assert.deepEqual(shared.editionIds, [b]);
  assert.equal(shared.publicVisible, false);
  assert.deepEqual(shared.participations, {[b]:{status:'accepted'}});
  for (const key of ['owners','providers','parcels']) assert.deepEqual(Object.keys(state[key][0].editionDetails), [b]);
  for (const key of ['operations','raceOperations']) assert.deepEqual(Object.keys(state[key]), [b]);
  assert.deepEqual(state.parcels[0].history, []);
  for (const key of ['messages','assignments','routeReports']) assert.deepEqual(state[key], []);
});

test('Approving one edition cannot approve another or overwrite existing contact details', async () => {
  const f = await fixture();
  try {
    const doc = f.storage.read(), [summer, winter] = doc.state.editions;
    doc.state.volunteers = [{ id: 'v', firstName: 'Claire', lastName: 'Original', active: true, publicVisible: false, email: 'claire@example.test', phone: 'original', editionIds: [summer.id] }]; f.storage.save(doc.state, doc.revision);
    const submission = { firstName: 'Forged', lastName: 'Name', email: 'claire@example.test', phone: 'forged', consent: true, publicVisible: true, editionId: winter.id };
    assert.equal((await f.request('applications', 'POST', submission)).status, 201);
    assert.equal(f.storage.read().state.volunteers[0].editionIds.length, 1);
    await f.login();
    let data = await (await f.request('applications')).json(); const application = data.applications[0];
    assert.equal((await f.request('applications/review', 'POST', { id: application.id, decision: 'accepted', revision: data.revision - 1 })).status, 409);
    assert.equal((await f.request('applications/review', 'POST', { id: application.id, decision: 'accepted', revision: data.revision })).status, 200);
    const volunteer = f.storage.read().state.volunteers[0];
    assert.equal(volunteer.phone, 'original'); assert.equal(volunteer.firstName, 'Claire'); assert.equal(volunteer.publicVisible, false); assert.deepEqual(volunteer.editionIds, [summer.id, winter.id]);
    data = await (await f.request('applications')).json();
    assert.equal((await f.request('applications/review', 'POST', { id: application.id, decision: 'rejected', revision: data.revision })).status, 409);
    assert.equal(f.storage.listAudit()[0].action, 'application.accepted');
  } finally { f.storage.close(); }
});

test('Legacy pending applications remain independently reviewable by edition', () => {
  const state = seedState(); const [summer, winter] = state.editions;
  state.volunteers = [{ id: 'legacy', firstName: 'A', lastName: 'Legacy', active: false, editionIds: [summer.id, winter.id], applicationPending: true, applicationHistory: [{ editionId: summer.id }, { editionId: winter.id }], application: { editionId: winter.id } }];
  const applications = legacyApplications(state); assert.equal(applications.length, 2);
  const next = reviewState(state, applications.find(a => a.editionId === summer.id), 'accepted');
  assert.equal(legacyApplications(next).length, 1); assert.equal(participates(next.volunteers[0], summer.id), true); assert.equal(participates(next.volunteers[0], winter.id), false);
});

test('Coverage excludes inactive volunteers and measures each required time slot', () => {
  const state = seedState(), post = state.posts[0];
  Object.assign(post, { required: 1, date: '2026-07-01', start: '08:00', end: '12:00', timeSlots: [['08:00','09:00'], ['11:00','12:00']] });
  state.volunteers = [{ id: 'v', active: true }];
  state.assignments = [{ id:'a', volunteerId:'v', postId:post.id, editionId:post.editionId, date:post.date, start:'08:00', end:'09:00' }, { id:'b', volunteerId:'v', postId:post.id, editionId:post.editionId, date:post.date, start:'11:00', end:'12:00' }];
  assert.equal(coverage(state, post).status, 'Complet');
  state.volunteers[0].active = false; assert.equal(coverage(state, post).assigned, 0);
});

test('Automatic assignments respect availability, incompatible friends, and split shifts', () => {
  const state = seedState(), edition = state.editions[0], post = state.posts.find(p => p.editionId === edition.id);
  edition.date = '2026-07-01'; Object.assign(post, { required: 2, postType: 'Commissaire', date: edition.date, start:'08:00', end:'12:00' });
  state.posts = [post]; const slots = [{ date:edition.date, start:'08:00', end:'12:00' }];
  state.volunteers = [{ id:'a', firstName:'A', lastName:'Audit', active:true, editionIds:[edition.id], participations:{ [edition.id]:{ availabilitySlots:slots,missionTypes:['Commissaire'],friend:{volunteerId:'b'} } } }, { id:'b', firstName:'B', lastName:'Audit', active:true, editionIds:[edition.id], participations:{ [edition.id]:{ availabilitySlots:slots,missionTypes:['Ravitaillement'] } } }];
  assert.equal(planAssignments(state, edition.id).planned.length, 0);
  state.volunteers[1].participations[edition.id].missionTypes = ['Commissaire'];
  assert.equal(planAssignments(state, edition.id).planned.length, 2);
  state.volunteers[0].participations[edition.id].availabilitySlots = [{date:edition.date,start:'16:00',end:'18:00'}];
  assert.equal(planAssignments(state, edition.id).planned.length, 0);
  state.volunteers[0].participations[edition.id].availabilitySlots = slots;
  post.timeSlots = [['08:00','09:00'],['11:00','12:00']];
  const planned = planAssignments(state, edition.id).planned; assert.equal(planned.length,4); assert.equal(planned[0].assignment.end,'09:00');
});

test('Les anciens postes et souhaits Barman restent compatibles avec Bar', () => {
  const state = seedState(), { id: editionId } = state.editions[0];
  const slot = { date: '2026-07-01', start: '08:00', end: '12:00' };
  state.posts = [{ id: 'bar', editionId, required: 1, postType: 'Barman', ...slot }];
  const participation = { availabilitySlots: [slot], missionTypes: ['Bar'] };
  state.volunteers = [{ id: 'v', active: true, editionIds: [editionId], participations: { [editionId]: participation } }];
  assert.equal(planAssignments(state, editionId).planned.length, 1);
  state.posts[0].postType = 'Bar';
  participation.missionTypes = ['Barman'];
  assert.equal(planAssignments(state, editionId).planned.length, 1);
});

test('Individual accounts enforce roles, revision checks and session revocation', async () => {
  const f = await fixture();
  try {
    await f.login();
    const created = await f.request('users','POST',{username:'camille',name:'Camille',role:'organizer',active:true,password:'personal-password'});
    assert.equal(created.status,201); const {user} = await created.json(); assert.equal('passwordHash' in user,false);
    await f.login('camille','personal-password');
    assert.equal((await (await f.request('session')).json()).user.name,'Camille');
    assert.equal((await f.request('users')).status,403);
    assert.equal((await f.request('backups/restore','POST',{id:'revision:1',revision:1})).status,403);
    const document = f.storage.read(); document.state.editions[0].name='Par Camille';
    assert.equal((await f.request('state','PUT',document.state,{'If-Match':String(document.revision)})).status,200);
    assert.equal(f.storage.listAudit()[0].actor.name,'Camille');
    assert.equal((await f.request('account','PUT',{currentPassword:'personal-password',password:'another-password'})).status,200);
    assert.equal((await f.request('state')).status,401);
    await f.login();
    const current = f.storage.findUser(user.id);
    assert.equal((await f.request('users','PUT',{...user,name:'Updated',active:false})).status,409);
    assert.equal((await f.request('users','PUT',{...current,active:false,password:''})).status,200);
    assert.equal((await f.login('camille','another-password')).status,401);
  } finally { f.storage.close(); }
});

test('Historical restore keeps the replaced state and rejects stale revisions', async () => {
  const f = await fixture();
  try {
    await f.login(); const document = f.storage.read(); const oldName = document.state.editions[0].name;
    document.state.editions[0].name='Modified'; f.storage.save(document.state,document.revision,{id:'test',name:'Test'});
    const backups = await (await f.request('backups')).json(); assert.ok(backups.backups.some(b=>b.id==='revision:1')); assert.ok(backups.backups.some(b=>b.type==='daily'));
    assert.equal((await f.request('backups/restore','POST',{id:'revision:1',revision:1})).status,409);
    assert.equal((await f.request('backups/restore','POST',{id:'revision:1',revision:2})).status,200);
    assert.equal(f.storage.read().state.editions[0].name,oldName);
    assert.equal(f.storage.readBackup('revision:2').editions[0].name,'Modified');
    assert.equal(f.storage.listAudit()[0].action,'backup.restore');
  } finally { f.storage.close(); }
});

test('Archives are authenticated, encrypted and verified before retention', async () => {
  const key='ab'.repeat(32), bundle={state:seedState(),revision:1,applications:[],users:[]};
  const encrypted=encryptArchive(bundle,key); assert.doesNotMatch(encrypted,/schemaVersion|editions/); assert.deepEqual(decryptArchive(encrypted,key),bundle);
  assert.throws(()=>decryptArchive(encrypted,'cd'.repeat(32)));
  const directory=mkdtempSync(join(tmpdir(),'gaubre-backup-test-')), storage=createStorage(':memory:',bundle.state);
  try { const path=await writeBackupArchive(storage,directory,key,new Date('2026-11-09T12:00:00Z')); assert.equal(decryptArchive(readFileSync(path,'utf8'),key).revision,1); }
  finally { storage.close(); assert.ok(directory.startsWith(join(tmpdir(),'gaubre-backup-test-'))); rmSync(directory,{recursive:true}); }
});

test('Offline mission files exclude private contacts and escape user-supplied markup', () => {
  const state=seedState(),post=state.posts[0],editionId=post.editionId;
  post.publicVisible=true; post.instructions='<script>alert(1)</script>'; post.publicContactName='Public referent';
  state.volunteers=[{id:'v',firstName:'Alice',lastName:'Audit',active:true,publicVisible:true,email:'SECRET_EMAIL',notes:'SECRET_NOTES'}];
  state.assignments=[{id:'a',volunteerId:'v',postId:post.id,editionId,date:'2026-07-01',start:'08:00',end:'10:00'}];
  const html=missionDocument(state,'v',editionId); assert.match(html,/Public referent/); assert.match(html,/&lt;script&gt;/); assert.doesNotMatch(html,/SECRET_EMAIL|SECRET_NOTES|<script>/);
  state.volunteers[0].publicVisible=false; assert.throws(()=>missionDocument(state,'v',editionId));
  state.volunteers[0].participations={[editionId]:{availabilitySlots:[{date:'2026-02-30',start:'08:00',end:'09:00'}]}}; assert.throws(()=>validate(state),/Créneaux/);
});
