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
  globalThis.fetch = async () => {
    throw new TypeError('Hors connexion');
  };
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
  globalThis.fetch = async () => {
    throw new TypeError('Hors connexion');
  };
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

test('Une indisponibilité temporaire permet uniquement la lecture d’une copie valide', async (t) => {
  const { repo, current } = await openMission(t);
  for (const status of [408, 500, 502, 503, 504]) {
    globalThis.fetch = async () => new Response('Indisponible', { status });
    const cached = await repo.personal();
    assert.equal(cached.offline, true);
    assert.deepEqual(cached.state, current.state);
    await assert.rejects(repo.personal({ status: 'confirmed' }), { status });
  }
  globalThis.fetch = async () => Response.json({ error: 'Lien révoqué' }, { status: 403 });
  await assert.rejects(repo.personal(), { status: 403 });
  assert.equal(repo.remembered(), false);
  globalThis.fetch = async () => new Response('Indisponible', { status: 503 });
  await assert.rejects(repo.personal(), { status: 503 });
});

test('Une ancienne session ne peut pas effacer la mission enregistrée depuis un autre lien', async (t) => {
  const { repo, current } = await openMission(t);
  history.replaceState(null, '', '/#mission=' + 'b'.repeat(64));
  const other = await openRepository();
  other.remember(current);
  globalThis.fetch = async () => Response.json({ error: 'Lien révoqué' }, { status: 403 });
  await assert.rejects(repo.personal(), { status: 403 });
  repo.forget();
  assert.ok(other.remembered());
});

test('Un chargement annulé ne ressort pas la copie, un serveur silencieux finit en lecture seule', async (t) => {
  const { repo } = await openMission(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.fetch = (_, { signal }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  const controller = new AbortController();
  const request = repo.personal(undefined, controller.signal);
  controller.abort();
  await assert.rejects(request, { name: 'AbortError' });
  const delayed = repo.personal();
  t.mock.timers.tick(8000);
  assert.equal((await delayed).offline, true);
});
