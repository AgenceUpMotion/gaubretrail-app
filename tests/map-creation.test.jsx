import './dom-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { act, fireEvent, within } from '@testing-library/react';
import { validate } from '../domain.js';
import { createMapHost } from '../map-host.js';
import { initOrganization } from '../organization.jsx';
import { seedState, testTrace } from './helpers.mjs';

async function setup(t, role = 'organizer') {
  const originalFormData = globalThis.FormData;
  globalThis.FormData = window.FormData;
  history.replaceState(null, '', '/?admin=1&map=1');
  document.body.innerHTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    .match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
  const host = createMapHost();
  const events = {};
  const on = host.map.on;
  host.map.on = (...args) => {
    if (args.length === 2) events[args[0]] = args[1];
    on(...args);
  };
  const state = seedState();
  for (const course of state.courses) course.geojson = testTrace();
  const repo = {
    admin: true, user: { role }, capabilities: [], state,
    async save(next) { repo.state = validate(next); },
  };
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, './data/forms.json');
    return new Response(readFileSync(new URL('../data/forms.json', import.meta.url)));
  });
  let app;
  t.after(async () => {
    await act(async () => app?.dispose());
    host.dispose();
    globalThis.FormData = originalFormData;
    document.body.replaceChildren();
    localStorage.clear();
    history.replaceState(null, '', '/');
  });
  await act(async () => {
    app = await initOrganization({ ...host, repository: repo, onEditionChange() {}, initTerrain: () => null });
  });
  return { repo, events, app, features: id => host.map.getSource(id).options.data.features };
}

test('Clic droit sur la carte générale · poste, point et emplacements photo', async t => {
  const { repo, events, app, features } = await setup(t);
  const position = { lat: 46.9054123, lng: -1.042154 };
  const menu = document.getElementById('mapCreationMenu');
  const dialog = document.getElementById('orgDialog');
  const form = () => dialog.querySelector('form');
  const rightClick = (lngLat = position) => act(async () =>
    events.contextmenu({ lngLat, point: { x: 120, y: 210 } }));
  async function choose(name, point) {
    await rightClick(point);
    fireEvent.click(within(menu).getByRole('button', { name }));
    assert.equal(menu.hidden, true);
    assert.ok(dialog.open);
  }
  const submit = () => act(async () => fireEvent.submit(form()));
  await rightClick();
  fireEvent.keyDown(document, { key: 'Escape' });
  assert.ok(menu.hidden);
  document.getElementById('staffToggle').checked = false;
  await choose('Créer une fiche de poste');
  assert.equal(form().elements.lat.valueAsNumber, position.lat);
  assert.equal(form().elements.lng.valueAsNumber, position.lng);
  form().elements.number.value = 'C-145';
  form().elements.namedItem('name').value = 'Pont du moulin';
  await submit();
  assert.equal(dialog.open, false);
  const post = repo.state.posts.at(-1);
  assert.equal(post.editionId, app.getEdition().id);
  assert.ok(features('gt-posts').some(f => f.properties.id === post.id));
  assert.ok(document.getElementById('organization').hidden);

  await choose('Ajouter un point de terrain');
  form().elements.namedItem('name').value = 'Parking du moulin';
  form().elements.kind.value = 'Parking';
  fireEvent.click(document.getElementById('pickCoordinates'));
  await rightClick();
  assert.ok(menu.hidden);
  await act(async () => events.click({ lngLat: { lat: 46.97, lng: -1.06 } }));
  assert.ok(document.getElementById('organization').hidden);
  await submit();
  assert.equal(repo.state.mapElements.at(-1).editionId, app.getEdition().id);
  assert.deepEqual(features('gt-points').at(-1).geometry.coordinates, [-1.06, 46.97]);

  await choose('Ajouter un photographe');
  form().elements.company.value = 'Studio forêt';
  form().elements.pointName.value = 'Moulin';
  await submit();
  const photographer = repo.state.providers.at(-1);
  assert.equal(photographer.typeId, 'photographer');
  assert.equal(photographer.mapPoints[0].label, 'Moulin');
  await choose('Ajouter un photographe', { lat: 46.95, lng: -1.04 });
  fireEvent.change(within(dialog).getByLabelText('Photographe'), { target: { value: photographer.id } });
  await submit();
  assert.equal(repo.state.providers.length, 1);
  assert.deepEqual(features('gt-photographers').map(f => f.geometry.coordinates),
    [[position.lng, position.lat], [-1.04, 46.95]]);
  await choose('Ajouter un photographe');
  fireEvent.change(within(dialog).getByLabelText('Photographe'), { target: { value: photographer.id } });
  await submit();
  assert.match(within(dialog).getByRole('alert').textContent, /déjà placé/);
  fireEvent.click(within(dialog).getByRole('button', {name:'Annuler'}));
  assert.equal(repo.state.providers[0].mapPoints.length, 2);
});

test('La carte en lecture seule ne propose pas de création au clic droit', async t => {
  const { events } = await setup(t, 'viewer');
  assert.equal(events.contextmenu, undefined);
});
