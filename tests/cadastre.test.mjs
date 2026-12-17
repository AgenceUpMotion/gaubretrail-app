import test from 'node:test';
import assert from 'node:assert/strict';
import { createCadastreSession } from '../map/cadastre.mjs';

test('Survol cadastral différé, réponse obsolète ignorée et contour réutilisé au clic', async (t) => {
  const sources = new Map(),
    layers = new Map(),
    handlers = new Map();
  const map = {
    on: (name, fn) => handlers.set(name, fn),
    off: (name, fn) => {
      if (handlers.get(name) === fn) handlers.delete(name);
    },
    getLayer: (id) => layers.get(id),
    addLayer: (layer) => layers.set(layer.id, layer),
    moveLayer() {},
    getSource: (id) => sources.get(id),
    addSource(id, { data }) {
      sources.set(id, {
        data,
        setData(value) {
          this.data = value;
        },
      });
    },
    queryRenderedFeatures(point, { layers: ids }) {
      if (!point.hit) return [];
      return ids.flatMap((id) =>
        sources.get(id).data.features.map((f) => ({ ...f, layer: layers.get(id), geometry: null })),
      );
    },
  };
  const geometry = {
    type: 'Polygon',
    coordinates: [
      [
        [1, 45],
        [1, 46],
        [2, 46],
        [1, 45],
      ],
    ],
  };
  const requests = [];
  t.mock.method(
    globalThis,
    'fetch',
    (url, { signal }) =>
      new Promise((resolve) => {
        requests.push({
          url,
          signal,
          respond: (id) => resolve(Response.json({ features: [{ geometry, properties: { id } }] })),
        });
      }),
  );
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const session = createCadastreSession(
    map,
    'https://example.test/parcelle',
    undefined,
    () => true,
    () => null,
  );
  const event = { point: {}, lngLat: { lng: 1.1, lat: 45.8 } };
  const move = handlers.get('mousemove');
  const preview = () => sources.get('org-cadastre-hover')?.data.features || [];
  move(event);
  t.mock.timers.tick(100);
  move(event);
  assert.equal(requests.length, 0);
  t.mock.timers.tick(250);
  assert.equal(requests.length, 1);
  move({ ...event, lngLat: { lng: 1.2, lat: 45.8 } });
  assert.equal(requests[0].signal.aborted, true);
  t.mock.timers.tick(250);
  requests[1].respond('AB02');
  await new Promise((resolve) => setImmediate(resolve));
  requests[0].respond('AB01');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(preview()[0].properties.cadastralId, 'AB02');
  const parcel = await session.lookup({ ...event, point: { hit: true } });
  assert.equal(requests.length, 2);
  assert.deepEqual(parcel.geometry, geometry);
  assert.equal(preview().length, 0);
  session.toggle(parcel);
  const selected = () => sources.get('org-cadastre-selected').data.features;
  assert.equal(selected().length, 1);
  move({ ...event, point: { hit: true } });
  assert.equal(preview().length, 1);
  handlers.get('mouseout')();
  assert.equal(preview().length, 0);
  assert.equal(selected().length, 1);
  move(event);
  t.mock.timers.tick(250);
  const click = session.lookup(event);
  assert.equal(requests.length, 3);
  assert.equal(requests[2].signal.aborted, false);
  requests[2].respond('AB03');
  assert.equal((await click).cadastralId, 'AB03');
  assert.equal(preview().length, 0);
  session.dispose();
  assert.equal(handlers.size, 0);
  assert.equal(selected().length, 0);
});
