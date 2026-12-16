import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStorage } from '../server/state-storage.mjs';
import { hashPassword } from '../server/passwords.mjs';
import { createApi, readJson } from '../server/api.mjs';
import { seedState, testTrace } from './helpers.mjs';

test('API: authentication, origin, validation, revision conflicts and revoked sessions', async () => {
  const storage = createStorage(':memory:', seedState());
  const env = { GAUBRE_ADMIN_USERNAME: 'test', GAUBRE_ADMIN_PASSWORD_HASH: await hashPassword('integration-password'), GAUBRE_APP_ORIGIN: 'http://localhost' };
  const handle = createApi({ storage: () => storage, env });
  let cookie = '';
  const request = (route, method = 'GET', body, extra = {}) => handle(new Request(`http://localhost/api/${route}`, {
    method, headers: { Origin: 'http://localhost', Cookie: cookie, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extra },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }), route);
  try {
    assert.equal((await request('state')).status, 401);
    assert.equal((await request('state', 'PUT', seedState(), { 'If-Match': '1' })).status, 401);
    assert.equal((await request('login', 'POST', { username: 'test', password: 'wrong' })).status, 401);
    assert.equal((await request('login', 'POST', {}, { Origin: 'http://other.test' })).status, 403);
    const login = await request('login', 'POST', { username: 'test', password: 'integration-password' });
    assert.equal(login.status, 200);
    assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
    cookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await (await request('session')).json()).admin, true);
    const original = await (await request('state')).json();
    const next = structuredClone(original.state);
    next.editions[0].name = 'Édition modifiée';
    assert.equal((await request('state', 'PUT', next)).status, 428);
    assert.equal((await request('state', 'PUT', { ...next, volunteers: null }, { 'If-Match': '1' })).status, 422);
    assert.equal((await request('state', 'PUT', next, { 'If-Match': '1' })).status, 200);
    assert.equal((await request('state', 'PUT', original.state, { 'If-Match': '1' })).status, 409);
    assert.equal(storage.read().state.editions[0].name, 'Édition modifiée');
    assert.equal((await request('logout', 'POST')).status, 200);
    assert.equal((await request('state')).status, 401);
    assert.equal((await request('users')).status, 401);
  } finally { storage.close(); }
});

test('Public API exposes edition information without traces, operational points or volunteer identities', async () => {
  const seed = seedState();
  const editionId = seed.editions[0].id;
  const post = seed.posts.find(item => item.editionId === editionId);
  Object.assign(post, { publicVisible: true, required: 2, date: '2026-07-01', start: '08:00', end: '10:00' });
  seed.volunteers = [
    { id: 'visible', firstName: 'Alice', lastName: 'Visible', active: true, publicVisible: true, phone: 'SECRET_PHONE', email: 'SECRET_EMAIL', notes: 'SECRET_NOTES' },
    { id: 'private', firstName: 'Bob', lastName: 'PRIVATE_NAME', active: true, publicVisible: false },
    { id: 'inactive', firstName: 'C', lastName: 'INACTIVE_NAME', active: false, publicVisible: true },
  ];
  seed.assignments = seed.volunteers.map(volunteer => ({ id: volunteer.id, volunteerId: volunteer.id, postId: post.id, editionId, date: '2026-07-01', notes: 'PRIVATE_ASSIGNMENT' }));
  seed.owners = [{ id: 'owner', lastName: 'PRIVATE_OWNER' }];
  seed.courses[0].geojson = testTrace();
  seed.courses[0].visible = false;
  seed.mapElements = [{ id: 'secret-point', editionId, name: 'PRIVATE_MARKER', lat: 45, lng: 1, visible: true }];
  const storage = createStorage(':memory:', seed);
  try {
    const response = await createApi({ storage: () => storage, env: {} })(new Request('http://localhost/api/public'), 'public');
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.deepEqual(Object.keys(data.state).sort(), ['editions', 'schemaVersion', 'settings']);
    assert.equal(data.state.editions[0].id, editionId);
    assert.equal(data.state.editions[0].lat, undefined);
    assert.doesNotMatch(JSON.stringify(data), /Alice|SECRET_PHONE|SECRET_EMAIL|SECRET_NOTES|PRIVATE_MARKER|PRIVATE_NAME|LineString|\.geojson/);
  } finally { storage.close(); }
});

test('Public applications stay separate from contacts and do not change the state revision', async () => {
  const seed = seedState();
  const post = seed.posts.find(post => post.editionId === seed.editions[0].id); post.publicVisible = true;
  seed.volunteers = [{ id: 'existing', firstName: 'Claire', lastName: 'Original', email: 'claire@example.test', active: true, phone: '', editionIds: [seed.editions[0].id], publicVisible: false }];
  const storage = createStorage(':memory:', seed);
  const handle = createApi({ storage: () => storage, env: { GAUBRE_APP_ORIGIN: 'http://localhost' } });
  const request = body => handle(new Request('http://localhost/api/applications', { method: 'POST', headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), 'applications');
  const application = { firstName: 'Claire', lastName: 'Martin', email: 'claire@example.test', phone: '0000000000', editionId: seed.editions[0].id, consent: true, preferredMissionTypes: [post.postType || 'Commissaire'], friendName: 'Camille Durand', publicVisible: true };
  try {
    assert.equal((await request(application)).status, 201);
    assert.equal((await request(application)).status, 201);
    assert.equal((await request({ ...application, editionId: seed.editions[1].id, preferredMissionTypes: [] })).status, 201);
    assert.equal(storage.listApplications().length, 2);
    assert.deepEqual(storage.read(), { revision: 1, state: seed });
    assert.equal((await request(application)).status, 429);
    assert.equal((await request({ ...application, email: 'no-consent@example.test', consent: false })).status, 422);
    assert.equal((await request({ ...application, email: 'bot@example.test', website: 'spam' })).status, 201);
    assert.equal(storage.listApplications().length, 2);
    assert.equal((await handle(new Request('http://localhost/api/applications'), 'applications')).status, 401);
  } finally { storage.close(); }
});

test('SQLite persistence and competing connections never overwrite a newer revision', () => {
  const directory = mkdtempSync(join(tmpdir(), 'gaubre-test-'));
  const path = join(directory, 'state.sqlite');
  const first = createStorage(path, seedState());
  const second = createStorage(path, seedState());
  try {
    const original = second.read();
    const next = structuredClone(original.state);
    next.editions[0].name = 'Persistée';
    first.save(next, original.revision);
    assert.throws(() => second.save(original.state, original.revision), error => error.status === 409);
    assert.equal(second.read().state.editions[0].name, 'Persistée');
  } finally { first.close(); second.close(); }
  const reopened = createStorage(path, seedState());
  try { assert.equal(reopened.read().revision, 2); }
  finally {
    reopened.close();
    assert.ok(directory.startsWith(join(tmpdir(), 'gaubre-test-')));
    rmSync(directory, { recursive: true });
  }
});

test('Sessions expire, password changes invalidate sessions, login rate limit expires', () => {
  let time = 1000;
  const storage = createStorage(':memory:', seedState(), () => time);
  try {
    const token = storage.createSession('credential');
    assert.equal(storage.hasSession(token, 'credential'), true);
    assert.equal(storage.hasSession(token, 'new-password'), false);
    for (let i = 0; i < 8; i++) storage.consumeLoginAttempt('organizer');
    assert.throws(() => storage.consumeLoginAttempt('organizer'), error => error.status === 429);
    time += 16 * 60 * 1000;
    storage.consumeLoginAttempt('organizer');
    time += 12 * 60 * 60 * 1000;
    assert.equal(storage.hasSession(token, 'credential'), false);
  } finally { storage.close(); }
});

test('Streaming JSON limit is enforced even without Content-Length', async () => {
  await assert.rejects(readJson(new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: 'x'.repeat(100) }) }), 20), error => error.status === 413);
});

test('Unconfigured server never enables local administrator access', async () => {
  const storage = createStorage(':memory:', seedState());
  try {
    const handle = createApi({ storage: () => storage, env: {} });
    const response = await handle(new Request('http://localhost/api/session'), 'session');
    assert.deepEqual(await response.json(), { available: true, configured: false, admin: false, capabilities: ['state', 'applications', 'accounts', 'backups', 'audit'], user: null });
  } finally { storage.close(); }
});
