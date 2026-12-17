import './dom-environment.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { openRepository } from '../lib/repository.mjs';

async function openMission(t) {
  const originalFetch = globalThis.fetch;
  const previousURL = location.href;
  t.after(() => {
    globalThis.fetch = originalFetch;
    localStorage.clear();
    history.replaceState(null, '', previousURL);
  });
  const record = {
    state: { posts: [{ id: 'ravito' }] },
    expires: Date.now() + 2 * 86400000,
    terrain: [{ photos: { before: 'photo' } }],
  };
  history.replaceState(null, '', '/#mission=' + 'a'.repeat(64));
  globalThis.fetch = async () => Response.json(record);
  const repo = await openRepository();
  assert.equal(location.hash, '');
  const current = await repo.personal();
  assert.equal(repo.remembered(), false);
  repo.remember(current);
  return { repo, current };
}

test('Mission mémorisée sur demande, sans photos et en lecture seule hors connexion', async (t) => {
  const { current } = await openMission(t);
  const repo = await openRepository();
  globalThis.fetch = async () => { throw new TypeError('Hors connexion'); };
  const saved = await repo.personal();
  assert.equal(saved.offline, true);
  assert.deepEqual(saved.state, current.state);
  assert.deepEqual(saved.terrain[0].photos, {});
  assert.equal(current.terrain[0].photos.before, 'photo');
  assert.ok(saved.offlineUntil <= Date.now() + 86400000);
  await assert.rejects(repo.personal({ action: 'confirm' }), /Hors connexion/);
  repo.forget();
  assert.equal(repo.remembered(), false);
  await assert.rejects(repo.personal(), /Hors connexion/);
});

test('Une mission expirée ou révoquée ne peut plus être relue depuis cet appareil', async (t) => {
  const { repo, current } = await openMission(t);
  const expires = Date.now() + 60000;
  repo.remember({ ...current, expires });
  globalThis.fetch = async () => { throw new TypeError('Hors connexion'); };
  assert.equal((await repo.personal()).offlineUntil, expires);
  const clock = t.mock.method(Date, 'now', () => expires);
  assert.equal(repo.remembered(), false);
  clock.mock.restore();
  assert.equal(repo.remembered(), false);
  repo.remember(current);
  globalThis.fetch = async () => Response.json({ error: 'Accès révoqué' }, { status: 403 });
  await assert.rejects(repo.personal(), /Accès révoqué/);
  assert.equal(repo.remembered(), false);
});
