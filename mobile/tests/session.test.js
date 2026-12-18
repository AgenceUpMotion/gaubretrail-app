import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMissionLink, missionIdentity, shareAllowed, freshPoint, canSend, sharingLabel } from '../src/session.js';
const origin = 'https://kelpost.example';
const token = 'a'.repeat(64), now = 1760000000000;
const session = { startedAt: now - 10000, shareUntil: now + 60000, linkExpires: now + 120000 };
const location = (timestamp, latitude = 46) => ({ timestamp, coords: { latitude, longitude: -1, accuracy: 10 } });

test('only the configured HTTPS server and original private mission link are accepted', () => {
  assert.deepEqual(parseMissionLink(origin + '/#mission=' + token, origin), { origin, token });
  for (const link of ['http://kelpost.example/#mission=' + token, 'https://fake.example/#mission=' + token,
    origin + '/?admin=1#mission=' + token, origin + '/?benevole=1', origin + '/#mission=bad']) {
    assert.throws(() => parseMissionLink(link, origin));
  }
  assert.throws(() => parseMissionLink(origin + '/#mission=' + token, 'http://kelpost.example'));
});
test('application tracking links are not volunteer mission credentials', () => {
  assert.throws(() => missionIdentity({ status:'accepted', expires: now + 1000 }, now));
  assert.deepEqual(missionIdentity({ volunteerId:'v', editionId:'e', editionName:'Trail', expires:now+1000,
    state:{ volunteers:[{ id:'v', firstName:'A', lastName:'B' }] } }, now),
    { name:'A B', editionName:'Trail', linkExpires:now+1000 });
});
test('only newest fresh, valid position is uploaded; no stale batch or expired consent', () => {
  const point = freshPoint([location(now - 2000), location(now - 1000, 47), location(now - 500, 999)], session, now);
  assert.equal(point.lat, 47);
  assert.equal(point.capturedAt, now - 1000);
  assert.equal(point.shareUntil, session.shareUntil);
  assert.equal(freshPoint([location(now - 70000)], session, now), null);
  assert.equal(freshPoint([location(now - 1000)], { ...session, lastCapturedAt: now - 1000 }, now), null);
  assert.equal(freshPoint([location(now)], { ...session, shareUntil: now }, now), null);
  assert.equal(freshPoint([location(now)], { ...session, linkExpires: now }, now), null);
});
test('active consent, send rate, and stale marker status are explicit', () => {
  assert.equal(shareAllowed(session, now), true);
  assert.equal(canSend({ ...session, lastAttempt: now - 14000 }, now), false);
  assert.equal(canSend({ ...session, lastAttempt: now - 15000 }, now), true);
  assert.match(sharingLabel(session, now), /attente/);
  assert.match(sharingLabel({ ...session, lastSentAt: now - 50000 }, now), /Dernière/);
  assert.match(sharingLabel({ ...session, shareUntil: now }, now), /arrêté/);
});
