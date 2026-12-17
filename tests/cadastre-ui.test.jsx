import './dom-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { act, fireEvent, within } from '@testing-library/react';
import { createMapHost } from '../map-host.js';
import { initOrganization } from '../organization.jsx';
import { validate } from '../domain.js';
import { seedState, testTrace } from './helpers.mjs';

test('Le cadastre permet de créer un contact, puis de réutiliser sa fiche sans dupliquer la parcelle', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalFormData = globalThis.FormData;
  globalThis.FormData = window.FormData;
  document.body.innerHTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(
    /<body[^>]*>([\s\S]*?)<\/body>/i,
  )[1];
  const host = createMapHost();
  const handlers = [];
  const on = host.map.on;
  host.map.on = (...args) => {
    if (args[0] === 'click' && args.length === 2) handlers.push(args[1]);
    on(...args);
  };
  const state = seedState();
  for (const course of state.courses) {
    course.geojson = testTrace();
    delete course.source;
  }
  state.owners = [];
  state.parcels = [];
  state.aidStations = [];
  const repo = {
    admin: true,
    capabilities: [],
    state,
    save: async (next) => {
      validate(next);
      repo.state = next;
    },
  };
  let reference = 'AB001',
    app;
  globalThis.fetch = async (url) => {
    if (url === './data/forms.json')
      return Response.json(JSON.parse(readFileSync(new URL('../data/forms.json', import.meta.url), 'utf8')));
    assert.equal(new URL(url).origin, new URL(state.settings.parcelApi).origin);
    return Response.json({
      features: reference
        ? [
            {
              properties: { id: reference },
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [1, 45],
                    [1, 46],
                    [2, 46],
                    [1, 45],
                  ],
                ],
              },
            },
          ]
        : [],
    });
  };
  t.after(async () => {
    await act(async () => app?.dispose());
    host.dispose();
    globalThis.fetch = originalFetch;
    globalThis.FormData = originalFormData;
    document.body.replaceChildren();
  });
  await act(async () => {
    app = await initOrganization({
      ...host,
      repository: repo,
      onEditionChange() {},
      initTerrain: () => null,
    });
  });
  await act(async () => app.open('owners'));
  const ui = within(document.body);
  const form = () => document.getElementById('entityForm');
  const select = async () => {
    await act(async () => fireEvent.click(ui.getByRole('button', { name: 'Associer une parcelle' })));
    assert.ok(document.getElementById('parcelHint'));
  };
  const clickMap = async (lng = 1, lat = 45) =>
    act(async () => {
      for (const handler of handlers) await handler({ point: { x: 1, y: 2 }, lngLat: { lng, lat } });
    });
  await select();
  await clickMap();
  assert.ok(ui.getByText('Parcelle AB001'));
  fireEvent.change(ui.getByLabelText('Nom ou raison sociale'), { target: { value: 'Martin' } });
  await act(async () => fireEvent.submit(form()));
  assert.equal(document.getElementById('entityError')?.textContent || '', '');
  assert.equal(repo.state.owners.length, 1);
  assert.equal(repo.state.parcels[0].ownerId, repo.state.owners[0].id);
  await select();
  await clickMap();
  assert.equal(form().elements.ownerId.value, repo.state.owners[0].id);
  await act(async () => fireEvent.submit(form()));
  assert.equal(repo.state.parcels.length, 1);
  reference = null;
  await select();
  await clickMap();
  assert.match(document.getElementById('parcelHint').textContent, /Aucune parcelle/);
  reference = 'AB002';
  await clickMap();
  fireEvent.click(within(form()).getByRole('button', { name: 'Martin' }));
  await act(async () => fireEvent.submit(form()));
  assert.equal(repo.state.owners.length, 1);
  assert.equal(repo.state.parcels.length, 2);
  assert.equal(repo.state.parcels[1].ownerId, repo.state.owners[0].id);
  await select();
  await act(async () =>
    fireEvent.click(within(document.querySelector('.org-map-tools')).getByText('Dessiner une parcelle')),
  );
  await clickMap();
  await clickMap(1, 46);
  await clickMap(2, 46);
  fireEvent.click(document.getElementById('finishParcel'));
  fireEvent.click(document.getElementById('entityCancel'));
  assert.equal(repo.state.parcels.length, 2);

  const current = app.getEdition();
  const next = state.editions.find((e) => e.id !== current.id);
  await act(async () =>
    fireEvent.change(ui.getByLabelText('Accord de Martin'), { target: { value: 'approved' } }),
  );
  await act(async () =>
    fireEvent.change(document.getElementById('editionSelect'), { target: { value: next.id } }),
  );
  assert.equal(app.getEdition().id, next.id);
  await select();
  await clickMap();
  assert.equal(form().elements.ownerId, undefined);
  fireEvent.click(within(form()).getByRole('button', { name: 'Choisir Martin · ' + current.name }));
  assert.equal(form().elements.ownerId.value, repo.state.owners[0].id);
  await act(async () => fireEvent.submit(form()));
  assert.equal(repo.state.parcels.length, 3);
  assert.equal(repo.state.parcels[2].editionId, next.id);
  assert.equal(repo.state.owners.length, 1);
  assert.equal(repo.state.owners[0].editionDetails[current.id].agreementStatus, 'approved');
  assert.equal(ui.getByLabelText('Accord de Martin').value, 'to_contact');
});
