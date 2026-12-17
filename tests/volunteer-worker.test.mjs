import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../assets/volunteer-sw.js', import.meta.url), 'utf8');
const origin = 'https://club.example.test';
const entry = '/?benevole=1';

function worker(fetch, cached = true) {
  const handlers = {};
  runInNewContext(source, {
    URL,
    Response,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch,
    self: {
      location: { origin },
      addEventListener(type, handler) {
        handlers[type] = handler;
      },
    },
    caches: {
      async match(path) {
        assert.equal(path, entry);
        return cached ? new Response('copie publique') : undefined;
      },
    },
  });
  return (path = entry, method = 'GET') => {
    let result;
    handlers.fetch({
      request: { url: new URL(path, origin).href, mode: 'navigate', method },
      respondWith(promise) {
        result = promise;
      },
    });
    return result;
  };
}

test('Démarrage bénévole avec panne réseau, panne serveur ou démarrage sans copie', async () => {
  const disconnected = async () => {
    throw new TypeError('Hors ligne');
  };
  const unavailable = async () => new Response('Maintenance', { status: 503 });
  for (const fetch of [disconnected, unavailable]) {
    const response = await worker(fetch)();
    assert.equal(await response.text(), 'copie publique');
    assert.equal((await worker(fetch, false)()).status, 503);
  }
  for (const status of [200, 401, 403, 404]) {
    const response = await worker(async () => new Response('réseau', { status }))();
    assert.equal(response.status, status);
    assert.equal(await response.text(), 'réseau');
  }
});

test('Le service worker ignore les API, les écritures et les pages organisateur', () => {
  const request = worker(async () => assert.fail('Requête interceptée'));
  assert.equal(request('/api/my-mission'), undefined);
  assert.equal(request('/api/state?benevole=1'), undefined);
  assert.equal(request('/?admin=1&benevole=1'), undefined);
  assert.equal(request('/', 'GET'), undefined);
  assert.equal(request(entry, 'POST'), undefined);
});
