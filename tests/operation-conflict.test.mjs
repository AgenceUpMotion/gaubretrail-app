import './dom-environment.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { openRepository } from '../lib/repository.mjs';
import { updateRaceOperations } from '../lib/race-state.mjs';
import { reconcileOperation } from '../lib/operation-conflict.mjs';
import { seedState } from './helpers.mjs';

const editionId = 'summer-2026';
const intervention = { editionId, collection: 'signs', id: 'one' };
function fixture() {
  const state = seedState();
  state.operations = {
    [editionId]: {
      signs: [
        { id: 'one', label: 'Virage', lat: 45, lng: 1 },
        { id: 'two', label: 'Départ', lat: 45, lng: 1.1 },
      ],
    },
  };
  return state;
}
async function organizer(t, initial) {
  const previous = globalThis.fetch;
  const url = location.href;
  history.replaceState(null, '', '/?admin=1');
  t.after(() => {
    globalThis.fetch = previous;
    history.replaceState(null, '', url);
  });
  const server = { state: structuredClone(initial), revision: 1, attempts: [] };
  globalThis.fetch = async (path, options) => {
    if (path === './api/session') return Response.json({ admin: true });
    assert.equal(path, './api/state');
    if (options.method !== 'PUT') return Response.json({ state: server.state, revision: server.revision });
    const expected = Number(options.headers['If-Match']);
    server.attempts.push(expected);
    if (server.failAgain && server.attempts.length === 2) server.revision++;
    if (expected !== server.revision) return Response.json({ error: 'Conflit' }, { status: 409 });
    server.state = JSON.parse(options.body);
    return Response.json({ revision: ++server.revision });
  };
  return { repo: await openRepository(), server };
}

test('Livraison en même temps qu’une intervention, la révision publiée contient les deux écritures', async (t) => {
  const initial = fixture();
  const post = initial.posts.find((p) => p.editionId === editionId);
  post.equipmentNeeds = [{ typeId: 'barrier', quantity: 2 }];
  const { repo, server } = await organizer(t, initial);
  const draft = updateRaceOperations(repo.state, editionId, (ops) => {
    ops.logistics[post.id] = { driver: 'Alice', items: [{ typeId: 'barrier', delivered: 2, returned: 0 }] };
  });
  server.state.operations[editionId].signs[1].done = true;
  server.revision++;
  const publications = [];
  repo.store.subscribe(() => publications.push(repo.state));
  await repo.save(draft, { editionId, collection: 'logistics', id: post.id });
  assert.deepEqual(server.attempts, [1, 2]);
  assert.equal(repo.revision, 3);
  assert.deepEqual(publications, [server.state]);
  assert.equal(repo.state.operations[editionId].signs[1].done, true);
  assert.equal(repo.state.raceOperations[editionId].logistics[post.id].driver, 'Alice');
});

test('Les changements sur une autre intervention sont conservés sans écraser un changement de la même fiche', async (t) => {
  const { repo, server } = await organizer(t, fixture());
  const draft = structuredClone(repo.state);
  draft.operations[editionId].signs[0].label = 'Nouveau virage';
  server.state.operations[editionId].signs[1].done = true;
  server.revision++;
  await repo.save(draft, intervention);
  assert.deepEqual(repo.state, server.state);
  assert.equal(repo.state.operations[editionId].signs[1].done, true);
  server.state.operations[editionId].signs[0].done = true;
  server.revision++;
  draft.operations[editionId].signs[0].label = 'Conflit';
  await assert.rejects(repo.save(draft, intervention), { status: 409 });
  assert.deepEqual(server.attempts, [1, 2, 3]);
  assert.equal(repo.revision, 3);
  assert.equal(server.state.operations[editionId].signs[0].label, 'Nouveau virage');
  assert.equal(server.state.operations[editionId].signs[0].done, true);
});

test('Une seconde collision ou une modification non ciblée ne déclenche pas d’écriture forcée', async (t) => {
  const { repo, server } = await organizer(t, fixture());
  const original = repo.state;
  const draft = structuredClone(original);
  draft.operations[editionId].signs[0].label = 'Test';
  server.revision++;
  server.failAgain = true;
  await assert.rejects(repo.save(draft, intervention), { status: 409 });
  await assert.rejects(repo.save(draft), { status: 409 });
  assert.deepEqual(server.attempts, [1, 2, 1]);
  assert.equal(repo.state, original);
  assert.equal(repo.revision, 1);
});

test('Les conflits de parcours, de matériel et de numérotation des ravitos restent bloquants', () => {
  const base = fixture(),
    draft = structuredClone(base),
    current = structuredClone(base);
  draft.operations[editionId].signs[0].done = true;
  current.courses[0].name = 'Nouveau parcours';
  assert.equal(reconcileOperation(base, draft, current, intervention), null);
  const changed = structuredClone(base);
  changed.equipmentTypes[0].availableQuantity = 100;
  assert.equal(reconcileOperation(base, draft, changed, intervention), null);
  const latest = structuredClone(base);
  draft.aidStations.push({ id: 'local', editionId, number: '101' });
  latest.aidStations.push({ id: 'remote', editionId, number: 101 });
  assert.equal(
    reconcileOperation(base, draft, latest, { editionId, collection: 'aidStations', id: 'local' }),
    null,
  );
});
