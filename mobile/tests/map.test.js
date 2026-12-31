import test from 'node:test';
import assert from 'node:assert/strict';
import { makeController } from '../src/controller.js';
import { demoMap, example } from '../src/demo.js';
import { distanceLabel, project, regionFor } from '../src/geo.js';
import { itemsFor, point, routesFor } from '../src/mission.js';
import { sharingStatus } from '../src/session.js';

test('map fits the route, missions and GPS point and can center individual markers', () => {
  const pins = itemsFor(example()), lines = routesFor(demoMap), me = point(46.95,-1.05);
  const all = project(regionFor(pins,lines,me));
  for (const p of [...pins.map(i => i.point),...lines[0].coordinates,me]) {
    const [x,y] = all(p);
    assert.ok(x > 16 && x < 344 && y > 41 && y < 282);
  }
  assert.deepEqual(project(regionFor(pins,lines,me,me))(me),[180,152]);
  const post = pins[0].point;
  assert.deepEqual(project(regionFor(pins,lines,me,post))(post),[180,152]);
  assert.deepEqual(project(regionFor([],[],me))(me),[180,152]);
  assert.equal(distanceLabel(me,me),'0 m');
  assert.equal(distanceLabel(point(0,0),point(0.001,0)),'111 m');
  assert.equal(distanceLabel(point(0,0),point(0,1)),'111,2 km');
});

test('demo follows the actual trace, keeps local fixes separate and removes old or stopped points', async () => {
  let now = Date.now();
  const ctrl = makeController({previewOnly:true}, () => now);
  await ctrl.boot();
  const local = await ctrl.locate();
  assert.equal(ctrl.get().sharedPoint,null);
  assert.equal(sharingStatus(ctrl.get().session,now),'off');
  await ctrl.gps('once');
  const first = ctrl.get().sharedPoint;
  assert.deepEqual(first,local);
  ctrl.moveDemo();
  assert.deepEqual(ctrl.get().sharedPoint,first);
  now += 900000;
  ctrl.tick();
  assert.equal(ctrl.get().sharedPoint,null);
  assert.ok(await ctrl.gps('live'));
  const line = routesFor(demoMap)[0].coordinates;
  now += 16000;
  ctrl.tick();
  const second = ctrl.get().sharedPoint;
  assert.notEqual(first.lng,second.lng);
  assert.ok(line.some(p => p.longitude === second.lng && p.latitude === second.lat));
  ctrl.simulateOffline();
  now += 46000;
  ctrl.tick();
  ctrl.moveDemo();
  assert.equal(sharingStatus(ctrl.get().session,now),'stale');
  assert.equal(ctrl.get().sharedPoint,second);
  now += 74000;
  ctrl.tick();
  assert.equal(sharingStatus(ctrl.get().session,now),'expired');
  assert.equal(ctrl.get().sharedPoint,null);
  ctrl.simulateOffline();
  assert.equal(sharingStatus(ctrl.get().session,now),'live');
  const resumed = ctrl.get().sharedPoint;
  ctrl.moveDemo();
  assert.notDeepEqual(ctrl.get().sharedPoint,resumed);
  await ctrl.gps('stop');
  ctrl.moveDemo();
  assert.equal(ctrl.get().sharedPoint,null);
  assert.equal(sharingStatus(ctrl.get().session,now),'off');
});
