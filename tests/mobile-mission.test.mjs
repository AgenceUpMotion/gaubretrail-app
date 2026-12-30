import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../server/api.mjs';
import { createStorage } from '../server/state-storage.mjs';
import { seedState, testTrace } from './helpers.mjs';
import { request, configuredOrigin } from '../mobile/src/api.js';
import { itemsFor, actionFor, reportFor, checkedRecord, routesFor } from '../mobile/src/mission.js';

test('Kelpost mobile uses the private HTTP contract from association link to revocation', async t => {
  const state = seedState(), editionId = state.editions[0].id;
  state.courses = [{ id:'race', editionId, name:'Trail', distance:5, color:'#147C67', geojson:testTrace() }];
  state.posts = [{ id:'p', number:'7A', name:'Poste', editionId, required:1, lat:45.01, lng:1.01, courseIds:['race'] }];
  state.volunteers = [{ id:'v', firstName:'Alex', lastName:'Test', active:true, editionIds:[editionId] }];
  state.assignments = [{ id:'a', postId:'p', volunteerId:'v', editionId, date:'2027-06-13', start:'07:30', end:'10:00' }];
  state.aidStations = [];
  const db = createStorage(':memory:', state);
  t.after(() => db.close());
  const origin = new URL(configuredOrigin).origin;
  const session = { origin, association:'club-test', token:db.createVolunteerLink('v', editionId).token };
  const clubs = {
    resolveHost: () => null,
    resolveManaged: slug => { assert.equal(slug, 'club-test'); return { origin, dbid:'test', managed:true }; },
    storage: () => db,
  };
  const handle = createApi({ clubs, storage:() => { throw Error('Wrong association'); },
    env:{ NODE_ENV:'production', GAUBRE_APP_ORIGIN:origin } });
  // Only the in-memory handler receives these requests. No network or real access links.
  t.mock.method(globalThis, 'fetch', (url, options) => {
    const req = new Request(url,options);
    assert.equal(new URL(url).searchParams.get('association'), 'club-test');
    assert.equal(url.includes(session.token), false);
    return handle(req, new URL(url).pathname.slice('/api/'.length));
  });
  const first = checkedRecord(await request(session, 'my-mission'));
  const [shift] = itemsFor(first);
  assert.equal(shift.status, 'expected');
  const map = await request(session, 'my-mission/map', 'GET', { editionId });
  assert.equal(routesFor(map)[0].coordinates[0].latitude, 45.01);
  const reply = actionFor(first, shift, 'confirmed');
  const confirmed = checkedRecord(await request(session,'my-mission','POST',reply), first);
  assert.equal(itemsFor(confirmed)[0].status,'confirmed');
  await assert.rejects(request(session,'my-mission','POST',reply), { status:409 });
  const position = { lat:45.01, lng:1.01, accuracy:10, capturedAt:Date.now() };
  const message = reportFor(confirmed,'incident','Panneau à redresser',position);
  const updated = checkedRecord(await request(session,'my-mission','POST',message), confirmed);
  assert.equal(updated.ownMessages[0].description, 'Panneau à redresser');
  const once = await request(session, 'my-mission/position', 'POST',{ ...position, mode:'once' });
  assert.equal(once.ok, true);
  assert.equal(db.listVolunteerPositions(editionId).length,1);
  await request(session, 'my-mission/position', 'DELETE');
  assert.equal(db.listVolunteerPositions(editionId).length,0);
  db.revokeVolunteerLinks('v', editionId);
  await assert.rejects(request(session, 'my-mission'), { status:403 });
});
