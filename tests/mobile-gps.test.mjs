import test from 'node:test';
import assert from 'node:assert/strict';
import { itemsFor, routesFor } from '../mobile/src/mission.js';
import { sharingStatus, SHARE_MS } from '../mobile/src/session.js';
import { phoneAndPC } from './mobile-gps-fixture.mjs';

test('private map, local fix, opt-in single point and automatic 15 minute removal', async t => {
  const { ctrl, phone, pc, anonymous, advance } = await phoneAndPC(t);
  const map = await ctrl.map();
  assert.deepEqual(map.posts.map(p => p.name), ['Pont']);
  assert.deepEqual(itemsFor(ctrl.get().record).map(i => i.point), [{latitude:45.01,longitude:1.01}]);
  assert.deepEqual(routesFor(map)[0].coordinates, [{latitude:45.01,longitude:1.01},{latitude:45.02,longitude:1.02}]);
  assert.equal((await anonymous()).status, 401);
  assert.equal((await ctrl.locate()).lat,45.013);
  assert.deepEqual(await pc(), []);
  assert.ok(await ctrl.gps('once'), ctrl.get().error);
  assert.equal(phone.running,false);
  const [position] = await pc();
  assert.equal(position.name,'Camille Test');
  assert.equal(position.expires-Date.now(),900000);
  assert.equal(position.mode,'once');
  assert.equal(ctrl.get().sharedPoint.lng,position.lng);
  assert.doesNotMatch(phone.raw,/45\.013|1\.014/);
  assert.equal(await ctrl.gps('live'),false);
  advance(900000);
  await ctrl.tick();
  assert.deepEqual(await pc(),[]);
  assert.equal(ctrl.get().sharedPoint,null);
  assert.equal(sharingStatus(ctrl.get().session),'off');
});

test('native task sends only the newest valid fix, replaces the marker and honors the consent deadline', async t => {
  const { ctrl, phone, pc, advance, push, fix } = await phoneAndPC(t);
  assert.ok(await ctrl.gps('live'),ctrl.get().error);
  assert.equal(phone.running,true);
  assert.equal(phone.options.showsBackgroundLocationIndicator,true);
  await push();
  assert.equal((await pc())[0].lat,45.013);
  advance(10000);
  await push(fix(45.014));
  assert.equal((await pc())[0].lat,45.013);
  advance(10000);
  await push(fix(45.018,1.017,Date.now()-4000),fix(45.019,1.018),fix(120),fix(45.02,1.02,Date.now()-70000));
  const rows = await pc();
  assert.equal(rows.length,1);
  assert.equal(rows[0].lat,45.019);
  assert.equal(rows[0].lng,1.018);
  assert.equal(rows[0].capturedAt,Date.now());
  assert.equal(rows[0].expires-Date.now(),120000);
  assert.equal(ctrl.get().sharedPoint.lat,45.019);
  assert.doesNotMatch(phone.raw,/45\.019|1\.018/);
  advance(SHARE_MS-25000);
  await push(fix(45.021));
  assert.equal((await pc())[0].expires-Date.now(),5000);
  advance(5000);
  await push(fix());
  assert.deepEqual(await pc(),[]);
  assert.equal(phone.running,false);
  assert.equal(ctrl.get().sharedPoint,null);
});

test('offline live point goes stale at 45 s, disappears at 120 s, and returns only on a fresh GPS fix', async t => {
  const { ctrl, phone, pc, advance, push, fix, calls } = await phoneAndPC(t);
  await ctrl.gps('live');
  await push();
  phone.online=false;
  advance(46000);
  const dropped = fix(45.023);
  await push(dropped);
  assert.equal(sharingStatus(ctrl.get().session),'stale');
  assert.equal(ctrl.get().sharedPoint.lat,45.013);
  assert.equal((await pc())[0].lat,45.013);
  phone.online=true;
  advance(20000);
  const count = calls.length;
  await push(dropped);
  assert.equal(calls.length,count);
  advance(54000);
  await ctrl.tick();
  assert.equal(sharingStatus(ctrl.get().session),'expired');
  assert.equal(ctrl.get().sharedPoint,null);
  assert.deepEqual(await pc(),[]);
  await push(fix(45.025));
  assert.equal(sharingStatus(ctrl.get().session),'live');
  assert.equal((await pc())[0].lat,45.025);
  await ctrl.gps('stop');
  await push(fix());
  assert.deepEqual(await pc(),[]);
  assert.equal(phone.running,false);
});

test('stop while offline cancels the phone task and retries DELETE without replaying a position', async t => {
  const { ctrl, phone, pc, advance, push, fix, calls } = await phoneAndPC(t);
  await ctrl.gps('live');
  await push();
  phone.online=false;
  assert.ok(await ctrl.gps('stop'));
  assert.equal(phone.running,false);
  assert.equal(ctrl.get().sharedPoint,null);
  assert.equal((await pc()).length,1);
  const count = calls.length;
  advance(16000);
  phone.online=true;
  await push(fix());
  assert.deepEqual(calls.slice(count).map(c => c.method), ['DELETE']);
  assert.deepEqual(await pc(),[]);
  assert.equal(ctrl.get().session.deleteUntil,0);
});

test('a refresh in flight cannot block a stop or bring back a removed point', async t => {
  const { ctrl, phone, pc, push } = await phoneAndPC(t);
  await ctrl.gps('live');
  await push();
  let resolve;
  phone.delayRead = new Promise(done => { resolve=done; });
  const refresh = ctrl.reload(true);
  try {
    assert.ok(await ctrl.gps('stop'));
    assert.equal(phone.running,false);
    assert.deepEqual(await pc(),[]);
  } finally { resolve(); await refresh; }
  assert.equal(ctrl.get().session.shareUntil,0);
  assert.equal(ctrl.get().sharedPoint,null);
});

test('permission refusal and withdrawal, OS interruption and link revocation never restart GPS', async t => {
  const { ctrl, phone, pc, push, advance, fix, revoke } = await phoneAndPC(t);
  phone.foreground=false;
  assert.equal(await ctrl.gps('once'),false);
  phone.foreground=true;
  phone.background=false;
  assert.equal(await ctrl.gps('live'),false);
  assert.deepEqual(await pc(),[]);
  phone.background=true;
  phone.initial=false;
  await ctrl.gps('live');
  assert.equal(sharingStatus(ctrl.get().session),'waiting');
  await push(fix());
  phone.background=false;
  await ctrl.tick(true);
  assert.equal(phone.running,false);
  assert.deepEqual(await pc(),[]);
  phone.background=true;
  await ctrl.gps('live');
  await push(fix());
  phone.running=false;
  await ctrl.tick(true);
  assert.equal(ctrl.get().session.shareUntil,0);
  assert.deepEqual(await pc(),[]);
  await ctrl.gps('live');
  await push(fix());
  revoke();
  advance(20000);
  await push(fix());
  assert.equal(phone.running,false);
  assert.equal(phone.raw,null);
  assert.equal(ctrl.get().session,null);
  assert.deepEqual(await pc(),[]);
});

test('lost one-shot confirmation triggers cleanup even when the server already received it', async t => {
  const { ctrl, phone, pc, calls } = await phoneAndPC(t);
  phone.loseReceipt=true;
  assert.equal(await ctrl.gps('once'),false);
  assert.deepEqual(calls.slice(-2).map(c => c.method),['POST','DELETE']);
  assert.deepEqual(await pc(),[]);
  assert.equal(ctrl.get().sharedPoint,null);
});

test('Android requires notification permission, then clears the point on logout', async t => {
  const { ctrl, phone, pc, push } = await phoneAndPC(t, 'android');
  phone.notification='denied';
  assert.equal(await ctrl.gps('live'),false);
  assert.equal(phone.running,false);
  phone.notification='yes';
  assert.ok(await ctrl.gps('live'));
  await push();
  assert.ok(phone.options.foregroundService.notificationTitle.includes('Kelpost'));
  assert.equal((await pc()).length,1);
  await ctrl.logout();
  assert.equal(phone.raw,null);
  assert.equal(phone.running,false);
  assert.deepEqual(await pc(),[]);
});
