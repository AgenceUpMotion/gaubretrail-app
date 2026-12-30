import test from 'node:test';
import assert from 'node:assert/strict';
import { configuredOrigin, request } from '../src/api.js';
import { makeController } from '../src/controller.js';
import { example, simulate, demoMap, demoPoint } from '../src/demo.js';
import { itemsFor, actionFor, reportFor, snapshot, restoreSnapshot, checkedRecord,
  printHTML, routesFor, slot, featured } from '../src/mission.js';

test('private maps keep the exact association and encode the edition separately', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({url, options});
    return { ok:true, url, json:async () => ({}) };
  });
  const session = { origin:new URL(configuredOrigin).origin, association:'club-trail', token:'d'.repeat(64) };
  await request(session, 'my-mission/map', 'GET', { editionId:'été&association=autre' });
  assert.equal(calls[0].url, session.origin + '/api/my-mission/map?association=club-trail&editionId=%C3%A9t%C3%A9%26association%3Dautre');
  assert.equal(calls[0].options.body, undefined);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer ' + session.token);
  await assert.rejects(request(session, 'my-mission/map', 'POST', {}));
  await assert.rejects(request(session, 'my-mission/map'));
  await assert.rejects(request(session, 'state'));
  assert.equal(calls.length, 1);
});

test('mission scope, schedules, responses and terrain match the server contract', () => {
  const record = example();
  const items = itemsFor(record);
  assert.equal(featured(items).key, 'post:first');
  assert.match(slot({ ...items[0], endDate: '2027-06-14' }), /14/);
  assert.deepEqual(actionFor(record, items[0], 'confirmed'), { revision:1, assignmentId:'first', status:'confirmed' });
  assert.throws(() => actionFor(record, items[0], 'present'));
  assert.deepEqual(actionFor(record, items[2], 'unmarked'), { revision:1, terrainId:'last', terrainKind:'marking', status:'unmarked' });
  assert.throws(() => actionFor(record, items[2], 'done'));
  assert.equal(actionFor(record, items[2], 'after', 'data:image/jpeg;base64,QQ==').photoSlot, 'after');
  assert.throws(() => actionFor(record, items[2], 'before', 'data:image/jpeg;base64,' + 'A'.repeat(100000)));
  const foreign = example();
  foreign.state.assignments[0].volunteerId = 'someoneElse';
  assert.throws(() => checkedRecord(foreign, record));
  assert.throws(() => checkedRecord({ ...record, editionId:'winter' }, record));
  const present = simulate(record, { revision:1, assignmentId:'first', status:'present' });
  assert.throws(() => actionFor(present, itemsFor(present)[0], 'absent'));
  assert.deepEqual(items[2].point, { latitude:46.948, longitude:-1.061 });
  assert.deepEqual(routesFor(demoMap)[0].coordinates[0], { latitude:46.94, longitude:-1.065 });
});

test('incident location must be requested, accurate and fresh', () => {
  const record = example();
  assert.deepEqual(reportFor(record, 'message', '  Texte ').report, { kind:'message', text:'Texte' });
  assert.throws(() => reportFor(record, 'incident', ' '));
  assert.throws(() => reportFor(record, 'incident', 'a'.repeat(2001)));
  assert.throws(() => reportFor(record, 'incident', 'Test', {...demoPoint(), lat:91}));
  assert.throws(() => reportFor(record, 'incident', 'Test', {...demoPoint(), capturedAt:Date.now()-62000}));
  assert.deepEqual(reportFor(record, 'incident', 'Test', demoPoint()).report.position, { lat:46.942, lng:-1.056, accuracy:9 });
});

test('offline copy contains no history, branding, photo or token and never extends its lifetime', () => {
  const now = Date.now(), record = example();
  record.expires = now + 172800000;
  record.state.settings = { secret:'test' };
  record.terrain[0].photos.before = 'photo';
  const copy = snapshot({ ...record, token:'private' }, now);
  assert.equal(copy.until, now+86400000);
  assert.equal(copy.record.token, undefined);
  assert.deepEqual(copy.record.ownMessages, []);
  assert.equal(copy.record.state.settings, undefined);
  assert.deepEqual(copy.record.terrain[0].photos, {});
  const offline = restoreSnapshot(copy, now+1);
  assert.equal(offline.offline, true);
  assert.throws(() => snapshot(offline, now+2));
  assert.equal(restoreSnapshot(copy, copy.until), null);
  const shorter = snapshot({ ...record, expires:now+50 }, now);
  assert.equal(restoreSnapshot(shorter, now+51), null);
  record.state.posts[0].name = '<script>alert(1)</script>';
  const html = printHTML(record);
  assert.doesNotMatch(html, /<script>|data:image|#mission=/);
  assert.match(html, /&lt;script&gt;/);
});

function setup() {
  let record = example(), inactive = false, writes = 0, cached = null, reads = 0;
  let now = Date.now();
  const session = { token:'stub', linkExpires:record.expires };
  const device = {
    readSession: async () => session, reconcile:async () => session,
    read:async () => { reads++; return record; },
    update:async (_session, data) => { writes++; return simulate(record,data); },
    disconnect:async () => { inactive=true; cached=null; },
    saveCopy:async (_session, data, optIn) => {
      if (optIn || cached) cached = snapshot(data, now);
      return !!cached;
    },
    loadCopy:async () => restoreSnapshot(cached, now),
    forgetCopy:async () => { cached=null; },
  };
  return { ctrl:makeController(device, () => now), device, record,
    expire:() => { now = record.expires + 1; }, counts:() => ({ reads, writes, inactive }) };
}

test('demo stays local, supports status changes and prevents writes while offline', async () => {
  const ctrl = makeController({previewOnly:true});
  await ctrl.boot();
  const record = ctrl.get().record;
  const data = actionFor(record, itemsFor(record)[0], 'confirmed');
  assert.equal(await ctrl.send(data, 'OK'), true);
  assert.equal(ctrl.get().record.state.assignments[0].status,'confirmed');
  assert.equal(await ctrl.send(data, 'OK'), false);
  ctrl.simulateOffline();
  assert.equal(await ctrl.send(reportFor(ctrl.get().record, 'incident', 'Test'), 'OK'), false);
  ctrl.simulateOffline();
  assert.equal(ctrl.get().record.revision,2);
  assert.equal(await ctrl.gps('live'),true);
  assert.ok(ctrl.get().session.shareUntil > Date.now());
  await ctrl.gps('stop');
  assert.equal(ctrl.get().session.shareUntil,0);
  ctrl.demo();
  assert.equal(ctrl.get().record.revision,1);
});

test('offline is opt-in and read-only, revocation invalidates the session and copy', async () => {
  const {ctrl, device, record, counts} = setup();
  await ctrl.boot();
  const read=device.read;
  device.read=async () => {throw TypeError('network');};
  await ctrl.reload();
  assert.equal(ctrl.get().record,null);
  device.read=read;
  await ctrl.reload();
  await ctrl.toggleCopy();
  device.read=async () => {throw TypeError('network');};
  await ctrl.reload();
  assert.equal(ctrl.get().record.offline,true);
  assert.equal(await ctrl.send(reportFor(record,'message','Test'),'OK'),false);
  assert.equal(counts().writes,0);
  device.read=async () => {throw Object.assign(Error('revoked'),{status:403});};
  await ctrl.reload();
  assert.equal(counts().inactive,true);
  assert.equal(ctrl.get().session,null);
  assert.equal(ctrl.get().record,null);
  assert.equal(await device.loadCopy(),null);
});

test('one write even on double-tap, conflicts refresh without replay, expiration signs out', async () => {
  const {ctrl, device, record, counts, expire} = setup();
  await ctrl.boot();
  const data=reportFor(record,'incident','Test');
  const results=await Promise.all([ctrl.send(data,'OK'),ctrl.send(data,'OK')]);
  assert.deepEqual(results,[true,false]);
  assert.equal(counts().writes,1);
  let attempts=0;
  device.update=async () => { attempts++;throw Object.assign(Error('conflict'),{status:409}); };
  device.read=async () => ({...record,revision:7});
  assert.equal(await ctrl.send({...data,revision:2},'OK'),false);
  assert.equal(ctrl.get().record.revision,7);
  assert.equal(attempts,1);
  assert.match(ctrl.get().error,/changé/);
  expire();
  await ctrl.tick();
  assert.equal(ctrl.get().session,null);
  assert.equal(counts().inactive,true);
});
