import '../docs/audit-2026-12-18.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { seedState, testTrace } from './helpers.mjs';
import { applyTimelineSchedules, timelinePlan } from '../features/race/timeline.mjs';
import { timelineRows } from '../features/race/model.mjs';
import { planRestoration, retainParticipations } from '../lib/restoration.mjs';
import { createStorage } from '../server/state-storage.mjs';
import { createSupabaseStorage } from '../server/supabase-storage.mjs';

test('La veille et les départs à des dates différentes restent ancrés au parcours', () => {
  const state = seedState();
  const editionId = state.editions[0].id;
  state.editions[0].date = '2027-06-05';
  const course = { id: 'a', name: 'Course', editionId, geojson: testTrace(), departureTime: '00:05',
    firstDuration: '01:00', lastDuration: '02:00' };
  state.courses = [course, { ...course, id: 'b', date: '2027-06-06' }];
  const post = { id: 'p', editionId, name: 'Départ', number: '1', lat: 45.01, lng: 1.01, required: 1 };
  state.posts = [post];
  state.assignments = [];
  const plan = timelinePlan(state, editionId);
  const next = applyTimelineSchedules(state, editionId, plan, ['p']);
  assert.deepEqual(next.posts[0], { ...post, date: '2027-06-04', start: '23:50', endDate: '2027-06-06', end: '00:20' });
  assert.deepEqual(timelinePlan(next, editionId).comparisons[0].estimate, plan.comparisons[0].estimate);
  assert.equal(timelineRows(state, editionId).find(row => row.kind === 'post').date, next.posts[0].date);
  post.timeSlots = [['08:00','10:00'], ['10:00','11:00']];
  assert.equal(timelinePlan(state, editionId).comparisons[0].eligible, false);
  assert.throws(() => applyTimelineSchedules(state, editionId, plan, ['p']), /relèves/);
});

test('Une identité ambiguë ou une édition absente interdit le rapprochement automatique', () => {
  const current = seedState(), editionId = current.editions[0].id;
  current.volunteers = [{ id: 'a', firstName: 'Test', lastName: 'A', email: 'a@example.test',
    participations: { [editionId]: { id: 'app', status: 'accepted' } } }];
  const target = structuredClone(current);
  target.volunteers[0].id = 'b';
  let changes = planRestoration(current, target);
  assert.match(changes[0].reason, /Identité/);
  assert.throws(() => retainParticipations(target, changes), /manuel/);
  target.volunteers = [];
  target.editions.shift();
  changes = planRestoration(current, target);
  assert.match(changes[0].reason, /Édition absente/);
  assert.throws(() => retainParticipations(target, changes), /manuel/);
});

test('Une sauvegarde ne crée pas une nouvelle base SQLite ou Supabase', async () => {
  const path = join(tmpdir(), randomUUID() + '.sqlite');
  assert.throws(() => createStorage(path, seedState(), Date.now, { existing: true }), /introuvable/);
  assert.equal(existsSync(path), false);
  const methods = [];
  await assert.rejects(createSupabaseStorage({
    url: 'https://example.test', secretKey: 'test', existing: true,
    fetch: async (_url, init) => { methods.push(init.method || 'GET'); return Response.json([]); },
  }, seedState()), /vide/);
  assert.deepEqual(methods, ['GET']);
});
