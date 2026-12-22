import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { openRepository } from '../lib/repository.mjs';
import manifest from '../app/manifest.js';
import { volunteerDevice, volunteerSession } from '../features/portal/volunteer-pwa.mjs';

const origin = 'https://kelpost.example';
const token = 'a'.repeat(64);
const record = () => ({
  expires: Date.now() + 2 * 86400000,
  state: { assignments: [{ id: 'a' }] },
  terrain: [{ photos: { before: 'photo' } }],
});

function storage() {
  const values = new Map();
  return {
    get length() { return values.size; },
    key: index => [...values.keys()][index] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

function launch(t, fetch) {
  const globals = {
    location: new URL('/?benevole=1', origin),
    history: { replaceState(_state, _title, url) { globals.location.href = new URL(url, globals.location).href; } },
    localStorage: storage(),
    sessionStorage: storage(),
    fetch,
  };
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old);
      else delete globalThis[key];
    });
  }
}

test('A launch with no valid copy can show the private link form without the public API', async t => {
  launch(t, () => assert.fail('Unexpected request'));
  assert.equal((await openRepository()).volunteerStart, true);
  volunteerDevice().save(token, record());
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 86400001);
  assert.equal((await openRepository()).volunteerStart, true);
  assert.equal(volunteerDevice().record(), null);
});

test('Offline fallback excludes photos and cannot acknowledge a write', async t => {
  launch(t, async () => { throw TypeError('offline'); });
  const original = record();
  volunteerDevice().save(token, original);
  const repo = await openRepository();
  const copy = await repo.personal();
  assert.equal(copy.offline, true);
  assert.deepEqual(copy.state.assignments, original.state.assignments);
  assert.deepEqual(copy.terrain[0].photos, {});
  assert.equal(original.terrain[0].photos.before, 'photo');
  await assert.rejects(repo.personal({ status: 'confirmed' }), /offline/);
});

test('A revoked link clears both the session and the device copy', async t => {
  launch(t, async () => Response.json({ error: 'revoked' }, { status: 403 }));
  volunteerDevice().save(token, record());
  const repo = await openRepository();
  await assert.rejects(repo.personal(), { status: 403 });
  assert.equal(volunteerSession().token(), null);
  assert.equal(volunteerDevice().record(), null);
  assert.equal((await openRepository()).volunteerStart, true);
});

test('The installed app restores a single remembered association with no network', async t => {
  const calls = [];
  launch(t, async (url, options) => { calls.push([url, options.headers.Authorization]); throw TypeError('offline'); });
  const club = 'club-test', clubToken = 'b'.repeat(64);
  volunteerDevice(club).save(clubToken, record());
  location.href = new URL(manifest().start_url, origin);
  const repo = await openRepository();
  assert.equal(repo.remembered(), true);
  assert.equal(location.searchParams.get('association'), club);
  const copy = await repo.personal();
  assert.equal(copy.offline, true);
  assert.deepEqual(calls, [['./api/my-mission?association=club-test', 'Bearer ' + clubToken]]);
  await assert.rejects(repo.personal({ status: 'confirmed' }), /offline/);
});

test('The installed app asks which association to open, including the default', async t => {
  const calls = [];
  launch(t, async (url, options) => { calls.push([url, options.headers.Authorization]); throw TypeError('offline'); });
  volunteerDevice().save(token, record());
  volunteerDevice('club-test').save('b'.repeat(64), record());
  volunteerDevice('club-other').save('c'.repeat(64), record());
  const expired = { ...record(), expires: Date.now() - 1 };
  localStorage.setItem('kelpost-volunteer-device-v1:club-expired', JSON.stringify({ token, record: expired, until: expired.expires }));
  const selection = await openRepository();
  assert.equal(selection.volunteerStart, true);
  assert.deepEqual(selection.associations, ['', 'club-other', 'club-test']);
  assert.deepEqual(calls, []);
  location.href = new URL('/?benevole=1&association=club-test', origin);
  const clubRepo = await openRepository();
  assert.equal((await clubRepo.personal()).offline, true);
  location.href = new URL('/?benevole=1&profil=principal', origin);
  const mainRepo = await openRepository();
  assert.equal((await mainRepo.personal()).offline, true);
  assert.deepEqual(calls, [
    ['./api/my-mission?association=club-test', 'Bearer ' + 'b'.repeat(64)],
    ['./api/my-mission', 'Bearer ' + token],
  ]);
  assert.equal(location.searchParams.get('profil'), 'principal');

  location.href = new URL('/?benevole=1&association=club-missing', origin);
  const missing = await openRepository();
  assert.equal(missing.volunteerStart, true);
  assert.equal(calls.length, 2);
});

test('A direct private link never falls back to another remembered association', async t => {
  const calls = [];
  launch(t, async (url, options) => { calls.push([url, options.headers.Authorization]); return Response.json(record()); });
  volunteerDevice('club-test').save('b'.repeat(64), record());
  location.href = new URL('/#mission='+token, origin);
  const repo = await openRepository();
  await repo.personal();
  assert.deepEqual(calls, [['./api/my-mission', 'Bearer ' + token]]);
  assert.ok(volunteerDevice('club-test').record());
});

test('The worker reports readiness only after the scripts and styles, and never saves API data', async () => {
  const script = await readFile(new URL('../assets/volunteer-sw.js', import.meta.url), 'utf8');
  const handlers = {}, saved = [];
  let failure = true;
  runInNewContext(script, {
    URL,
    self: { location: { origin }, addEventListener: (name, fn) => { handlers[name] = fn; } },
    caches: { open: async () => ({ put: async url => saved.push(url) }) },
    fetch: async url => ({ type: 'basic', ok: !(failure && url.endsWith('.css')) }),
  });
  const js = origin + '/_next/static/app.js', css = origin + '/_next/static/app.css';
  async function prepare() {
    let pending, ready;
    handlers.message({
      data: { type: 'prepare-volunteer', resources: [js, css, origin + '/api/my-mission', 'https://other.example/assets/other.js'] },
      ports: [{ postMessage: result => { ready = result.ready; } }],
      waitUntil: promise => { pending = promise; },
    });
    await pending;
    return ready;
  }
  assert.equal(await prepare(), false);
  assert.deepEqual(saved, [js]);
  saved.length = 0;
  failure = false;
  assert.equal(await prepare(), true);
  assert.equal(saved.at(-1), '/?benevole=1');
  assert.deepEqual(saved.slice(0, -1).sort(), [css, js].sort());
});
