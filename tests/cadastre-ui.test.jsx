import './dom-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { act, fireEvent, within } from '@testing-library/react';
import { createMapHost } from '../map-host.js';
import { initOrganization } from '../organization.jsx';
import { validate } from '../domain.js';
import { seedState, testTrace } from './helpers.mjs';

async function setupCadastre(t) {
  const frame = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame');
  globalThis.requestAnimationFrame = (callback) => callback(0);
  t.after(() => {
    if (frame) Object.defineProperty(globalThis, 'requestAnimationFrame', frame);
    else delete globalThis.requestAnimationFrame;
  });
  const originalFetch = globalThis.fetch;
  const originalFormData = globalThis.FormData;
  globalThis.FormData = window.FormData;
  document.body.innerHTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(
    /<body[^>]*>([\s\S]*?)<\/body>/i,
  )[1];
  const host = createMapHost();
  const handlers = [];
  let parcelClick;
  const on = host.map.on;
  host.map.on = (...args) => {
    if (args[0] === 'click' && args.length === 2) handlers.push(args[1]);
    if (args[0] === 'click' && args[1] === 'org-parcels-fill') parcelClick = args[2];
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
  const tools = within(document.querySelector('.org-map-tools'));
  const checkMap = () => {
    assert.ok(document.getElementById('organization').hidden);
    assert.ok(!document.body.classList.contains('dashboard-view'));
    assert.notEqual(host.map.getLayoutProperty('org-cadastre', 'visibility'), 'none');
  };
  const select = async () => {
    await act(async () => fireEvent.click(ui.getByRole('button', { name: 'Associer une parcelle' })));
    assert.ok(document.getElementById('parcelHint'));
  };
  const clickMap = async (lng = 1, lat = 45) =>
    act(async () => {
      for (const handler of handlers) await handler({ point: { x: 1, y: 2 }, lngLat: { lng, lat } });
    });
  return {
    app,
    repo,
    host,
    ui,
    tools,
    select,
    clickMap,
    checkMap,
    form,
    handlers,
    parcelClick,
    setReference: (value) => {
      reference = value;
    },
  };
}

test('Le cadastre permet de créer un contact, puis de réutiliser sa fiche sans dupliquer la parcelle', async (t) => {
  const { app, repo, host, ui, tools, select, clickMap, checkMap, form, setReference, parcelClick } =
    await setupCadastre(t);
  await select();
  await clickMap();
  assert.ok(ui.getByText('Parcelle AB001'));
  fireEvent.change(ui.getByLabelText('Nom ou raison sociale'), { target: { value: 'Martin' } });
  await act(async () => fireEvent.submit(form()));
  assert.equal(document.getElementById('entityError')?.textContent || '', '');
  assert.equal(repo.state.owners.length, 1);
  assert.equal(repo.state.parcels[0].ownerId, repo.state.owners[0].id);
  checkMap();
  assert.match(document.getElementById('parcelHint').textContent, /Martin/);
  await clickMap();
  assert.equal(form().elements.ownerId.value, repo.state.owners[0].id);
  const accord = () => within(form()).getByLabelText('Accord de passage');
  assert.equal(accord().value, 'to_contact');
  fireEvent.change(accord(), { target: { value: 'pending' } });
  await act(async () => fireEvent.submit(form()));
  assert.equal(repo.state.parcels.length, 1);
  assert.equal(repo.state.owners[0].editionDetails[app.getEdition().id].agreementStatus, 'pending');
  await act(async () => {
    document.getElementById('ownersToggle').checked = true;
    fireEvent.change(document.getElementById('ownersToggle'));
  });
  const parcelFeatures = host.map.getSource('org-parcels').options.data.features;
  assert.equal(parcelFeatures[0].properties.label, 'Martin\nEn attente');
  setReference(null);
  checkMap();
  await clickMap();
  assert.match(document.getElementById('parcelHint').textContent, /Aucune parcelle/);
  setReference('AB002');
  await clickMap();
  assert.equal(form().elements.ownerId.value, repo.state.owners[0].id);
  fireEvent.click(within(form()).getByRole('button', { name: 'Changer de contact' }));
  fireEvent.click(within(form()).getByRole('button', { name: 'Martin' }));
  await act(async () => fireEvent.submit(form()));
  assert.equal(repo.state.owners.length, 1);
  assert.equal(repo.state.parcels.length, 2);
  assert.equal(repo.state.parcels[1].ownerId, repo.state.owners[0].id);
  checkMap();
  await act(async () =>
    fireEvent.click(within(document.querySelector('.org-map-tools')).getByText('Dessiner une parcelle')),
  );
  await clickMap();
  await clickMap(1, 46);
  await clickMap(2, 46);
  fireEvent.click(document.getElementById('finishParcel'));
  fireEvent.click(document.getElementById('entityCancel'));
  assert.equal(repo.state.parcels.length, 2);

  checkMap();
  assert.ok(!document.getElementById('orgDialog').open);
  fireEvent.click(tools.getByRole('button', { name: 'Terminer' }));
  assert.ok(document.getElementById('organization').hidden);
  assert.equal(host.map.getLayoutProperty('org-cadastre', 'visibility'), 'none');
  assert.equal(typeof parcelClick, 'function');
  await act(async () => parcelClick({
    features: [{ properties: { id: repo.state.parcels[0].id } }],
    lngLat: { lng: 1, lat: 45 },
  }));
  const detail = document.getElementById('mapDetailPanel');
  assert.equal(detail.querySelector('h2').textContent, 'Martin');
  assert.ok(!detail.textContent.includes(repo.state.parcels[0].name));
  const agreementBadge = detail.querySelector('.map-owner-agreement');
  assert.equal(agreementBadge.textContent.trim(), 'En attente');
  assert.equal(agreementBadge.dataset.tone, 'pending');
  await act(async () => fireEvent.click(within(detail).getByRole('button', { name: 'Fermer' })));
  await act(async () => app.open('owners'));
  assert.equal(ui.getByLabelText('Accord de Martin').dataset.tone, 'pending');
  const current = app.getEdition();
  const next = repo.state.editions.find((e) => e.id !== current.id);
  await act(async () => fireEvent.click(ui.getByRole('button', { name: 'Modifier Martin' })));
  const ownerForm = within(form());
  assert.ok(ownerForm.getByRole('heading', { name: 'Suivi de l’édition' }));
  assert.ok(ownerForm.getByRole('heading', { name: 'Identité et coordonnées' }));
  assert.ok(ownerForm.getByRole('button', { name: 'Choisir au cadastre' }));
  assert.ok(ownerForm.getByRole('button', { name: 'Dessiner une parcelle' }));
  assert.equal(ownerForm.getAllByRole('button', { name: 'Modifier la parcelle' }).length, 2);
  assert.equal(ui.queryByRole('button', { name: 'Parcelles et suivi de Martin' }), null);
  assert.equal(ownerForm.getByLabelText('Accord').value, 'pending');
  fireEvent.change(ownerForm.getByLabelText('Accord'), { target: { value: 'approved' } });
  assert.equal(ownerForm.getByLabelText('Accord').dataset.tone, 'approved');
  fireEvent.change(ownerForm.getByLabelText('Commentaire'), { target: { value: 'Passage confirmé' } });
  await act(async () => fireEvent.submit(form()));
  assert.equal(repo.state.owners[0].notes, 'Passage confirmé');
  assert.equal(repo.state.owners[0].editionDetails[current.id].agreementStatus, 'approved');
  assert.equal(ui.getByLabelText('Accord de Martin').dataset.tone, 'approved');
  await act(async () =>
    fireEvent.change(document.getElementById('editionSelect'), { target: { value: next.id } }),
  );
  assert.equal(app.getEdition().id, next.id);
  await select();
  await clickMap();
  assert.equal(form().elements.ownerId, undefined);
  fireEvent.click(within(form()).getByRole('button', { name: 'Choisir Martin · ' + current.name }));
  assert.equal(form().elements.ownerId.value, repo.state.owners[0].id);
  assert.equal(accord().value, 'to_contact');
  await act(async () => fireEvent.submit(form()));
  assert.equal(repo.state.parcels.length, 3);
  assert.equal(repo.state.parcels[2].editionId, next.id);
  assert.equal(repo.state.owners.length, 1);
  assert.equal(repo.state.owners[0].editionDetails[current.id].agreementStatus, 'approved');
  checkMap();
  assert.equal(ui.getByLabelText('Accord de Martin').value, 'to_contact');

  fireEvent.click(tools.getByRole('button', { name: 'Sélection multiple' }));
  const selected = () => host.map.getSource('org-cadastre-selected')?.options.data.features || [];
  await clickMap();
  assert.match(document.getElementById('parcelHint').textContent, /déjà associée/);
  assert.equal(selected().length, 0);
  setReference('AB010');
  await clickMap();
  assert.equal(selected().length, 1);
  await clickMap();
  assert.equal(selected().length, 0);
  await clickMap();
  setReference('AB011');
  await clickMap();
  assert.equal(selected().length, 2);
  assert.ok(!document.getElementById('orgDialog').open);
  fireEvent.click(tools.getByRole('button', { name: 'Associer (2)' }));
  fireEvent.click(document.getElementById('entityCancel'));
  assert.equal(selected().length, 2);
  assert.equal(repo.state.parcels.length, 3);
  fireEvent.click(tools.getByRole('button', { name: 'Associer (2)' }));
  fireEvent.click(within(form()).getByRole('button', { name: 'Changer de contact' }));
  fireEvent.click(within(form()).getByRole('button', { name: '+ Créer un contact' }));
  fireEvent.change(ui.getByLabelText('Nom ou raison sociale'), { target: { value: 'Dupré' } });
  const save = repo.save;
  repo.save = async () => {
    throw Error('Enregistrement impossible');
  };
  await act(async () => fireEvent.submit(form()));
  assert.equal(document.getElementById('entityError').textContent, 'Enregistrement impossible');
  assert.equal(selected().length, 2);
  assert.equal(repo.state.owners.length, 1);
  assert.equal(repo.state.parcels.length, 3);
  assert.ok(document.getElementById('orgDialog').open);
  repo.save = save;
  await act(async () => fireEvent.submit(form()));
  checkMap();
  assert.equal(repo.state.owners.length, 2);
  assert.equal(repo.state.parcels.length, 5);
  assert.equal(selected().length, 0);
  assert.deepEqual(
    repo.state.parcels.slice(-2).map((p) => p.name),
    ['AB010', 'AB011'],
  );
  assert.ok(
    repo.state.parcels
      .slice(-2)
      .every((p) => p.ownerId === repo.state.owners[1].id && p.editionId === next.id),
  );
  assert.match(document.getElementById('parcelHint').textContent, /Dupré/);
  await act(async () => app.open('owners'));
  assert.equal(document.getElementById('parcelHint'), null);
});

test('La liste permet de localiser et retirer une parcelle et de conserver le lot en cas de navigation annulée', async (t) => {
  const { app, repo, host, tools, select, clickMap, checkMap, setReference } = await setupCadastre(t);
  const oldConfirm = globalThis.confirm;
  const confirmations = [];
  let discard = false;
  globalThis.confirm = (message) => {
    confirmations.push(message);
    return discard;
  };
  t.after(() => {
    globalThis.confirm = oldConfirm;
  });
  const current = app.getEdition().id;
  const other = repo.state.editions.find((e) => e.id !== current).id;
  const edition = document.getElementById('editionSelect');
  const beforeUnload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  const button = (name) => tools.getByRole('button', { name });
  await select();
  fireEvent.click(button('Sélection multiple'));
  assert.ok(beforeUnload());
  await clickMap();
  setReference('AB003');
  await clickMap();
  assert.equal(beforeUnload(), false);
  await act(async () => fireEvent.change(edition, { target: { value: other } }));
  assert.equal(edition.value, current);
  assert.equal(app.getEdition().id, current);
  fireEvent.click(document.getElementById('managerButton'));
  checkMap();
  assert.equal(confirmations.length, 2);
  assert.ok(button('Associer (2)'));
  const fit = t.mock.method(host.map, 'fitBounds');
  fireEvent.click(tools.getByText('Vérifier la sélection (2)'));
  fireEvent.click(button('Localiser AB001'));
  assert.deepEqual(fit.mock.calls[0].arguments[0].toArray(), [
    [1, 45],
    [2, 46],
  ]);
  fireEvent.click(tools.getByText('Vérifier la sélection (2)'));
  fireEvent.click(button('Retirer AB003 de la sélection'));
  assert.ok(button('Associer (1)'));
  assert.equal(repo.state.parcels.length, 0);
  discard = true;
  await act(async () => fireEvent.change(edition, { target: { value: other } }));
  assert.equal(app.getEdition().id, other);
  assert.equal(document.getElementById('parcelHint'), null);
  assert.equal(host.map.getSource('org-cadastre-selected').options.data.features.length, 0);
  assert.ok(beforeUnload());
});

test('Les résultats désordonnés gardent le message d’échec et la sélection valide', async (t) => {
  const { handlers, tools, select, checkMap } = await setupCadastre(t);
  await select();
  fireEvent.click(tools.getByRole('button', { name: 'Sélection multiple' }));
  const respond = globalThis.fetch;
  const late = Promise.withResolvers();
  globalThis.fetch = (url, options) =>
    JSON.parse(new URL(url).searchParams.get('geom')).coordinates[0] === 2
      ? late.promise.then(() => respond(url, options))
      : Promise.resolve(Response.json({ features: [] }));
  const click = (lng) =>
    Promise.all(handlers.map((handler) => handler({ point: { x: 1, y: 2 }, lngLat: { lng, lat: 45 } })));
  await act(async () => {
    const slow = click(2);
    await click(1);
    assert.ok(tools.getByRole('button', { name: 'Associer (0)' }).disabled);
    late.resolve();
    await slow;
  });
  assert.match(document.getElementById('parcelHint').textContent, /Aucune parcelle/);
  assert.ok(!tools.getByRole('button', { name: 'Associer (1)' }).disabled);
  checkMap();
});
