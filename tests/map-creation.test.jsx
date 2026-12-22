import './dom-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { act, fireEvent, within } from '@testing-library/react';
import { validate } from '../domain.js';
import { createMapHost } from '../map-host.js';
import { mapSearch } from '../map/search.mjs';
import { initOrganization } from '../organization.jsx';
import { seedState, testTrace } from './helpers.mjs';

async function setup(t, role = 'organizer', prepare = () => {}) {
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
  prepare(state);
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

test('Lecture de la simulation entre la page et la carte, pause, vitesse et fin de course', async t => {
  const { app } = await setup(t, 'organizer', state => {
    for (const course of state.courses) {
      Object.assign(course, { departureTime: '23:55', firstDuration: '00:20', lastDuration: '00:30' });
    }
  });
  await act(async () => app.open('live'));
  const page = within(document.getElementById('orgContent'));
  const panel = document.getElementById('liveTrafficPanel'), map = within(panel);
  const time = () => Number(document.getElementById('liveTime').value);
  const mapTime = () => Number(document.getElementById('liveMapTime').value);
  const speed = view => view.getByRole('combobox', { name: 'Vitesse de lecture' });
  const click = (view, name) => act(async () => { fireEvent.click(view.getByRole('button', { name })); });
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const advance = ms => act(async () => { t.mock.timers.tick(ms); });

  assert.equal(time(), 1435);
  await click(page, 'Lecture');
  await advance(1000);
  assert.equal(time(), 1436);
  fireEvent.change(speed(page), { target: { value: '1.5' } });
  await advance(2000);
  assert.equal(time(), 1439);
  await click(page, 'Voir les leaders sur la carte');
  assert.equal(panel.hidden, false);
  assert.equal(speed(map).value, '1.5');
  await advance(2000);
  assert.equal(mapTime(), 1442);
  await click(map, 'Pause');
  await advance(5000);
  assert.equal(mapTime(), 1442);
  await click(map, 'Avancer de 5 minutes');
  fireEvent.change(speed(map), { target: { value: '2' } });
  await click(map, 'Lecture');
  await click(map, 'Ouvrir le mode Live');
  assert.equal(time(), 1447);
  assert.equal(speed(page).value, '2');
  await advance(1000);
  assert.equal(time(), 1449);
  await advance(10000);
  assert.equal(time(), 1465);
  await click(page, 'Rejouer');
  assert.equal(time(), 1435);
  fireEvent.change(speed(page), { target: { value: '5' } });
  await advance(1000);
  assert.equal(time(), 1440);
  await click(page, 'Voir les leaders sur la carte');
  fireEvent.change(speed(map), { target: { value: '10' } });
  await advance(1000);
  assert.equal(mapTime(), 1450);
  await click(map, 'Quitter le mode Live');
  await advance(2000);
  assert.equal(panel.hidden, true);
  await act(async () => app.open('live'));
  assert.equal(time(), 1435);
  assert.ok(page.getByRole('button', { name: 'Lecture' }));
});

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
  assert.equal(dialog.getAttribute('aria-labelledby'), 'mapPointTitle');
  assert.equal(document.activeElement, form().elements.namedItem('name'));
  form().elements.namedItem('name').value = 'Parking du moulin';
  fireEvent.click(within(dialog).getByRole('button', { name: 'Parking' }));
  assert.equal(form().elements.kind.value, 'Parking');
  assert.ok(form().checkValidity());
  const courses = within(dialog).getByRole('group', { name: 'Parcours concernés' });
  const selected = within(courses).getAllByRole('checkbox').slice(0, 2);
  for (const box of selected) fireEvent.click(box);
  fireEvent.click(form().elements.visible);
  form().elements.notes.value = 'Accès équipe';
  fireEvent.click(document.getElementById('pickCoordinates'));
  await rightClick();
  assert.ok(menu.hidden);
  await act(async () => events.click({ lngLat: { lat: 46.97, lng: -1.06 } }));
  assert.ok(document.getElementById('organization').hidden);
  await submit();
  const point = repo.state.mapElements.at(-1);
  assert.equal(point.kind, 'Parking');
  assert.equal(point.visible, false);
  assert.equal(point.notes, 'Accès équipe');
  assert.deepEqual(point.courseIds, selected.map(box => box.value));
  assert.equal(repo.state.mapElements.at(-1).editionId, app.getEdition().id);
  assert.deepEqual(features('gt-points').at(-1).geometry.coordinates, [-1.06, 46.97]);

  await choose('Ajouter un photographe');
  form().elements.company.value = 'Studio forêt';
  form().elements.pointName.value = 'Moulin';
  await submit();
  const photographer = repo.state.providers.at(-1);
  assert.equal(photographer.typeId, 'photographer');
  assert.equal(photographer.editionDetails[app.getEdition().id].mapPoints[0].label, 'Moulin');
  assert.equal(photographer.mapPoints, undefined);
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
  assert.equal(repo.state.providers[0].editionDetails[app.getEdition().id].mapPoints.length, 2);
});

test('La carte en lecture seule ne propose pas de création au clic droit', async t => {
  const { events } = await setup(t, 'viewer');
  assert.equal(events.contextmenu, undefined);
});

test('Les filtres des postes se combinent avant le regroupement et le survol de la carte', async t => {
  const { repo, app, features } = await setup(t, 'viewer');
  const editionId = app.getEdition().id;
  const shift = { editionId, date: '2027-03-06', start: '08:00', end: '10:00' };
  repo.state.posts = ['complete', 'needs_people', 'empty', 'review'].map((id, i) => ({
    ...shift, id, number: String(i + 1), name: id, required: i === 1 ? 2 : 1,
    start: i === 3 ? '' : shift.start, lat: 46.9, lng: -1.02 + i / 1000,
  }));
  repo.state.volunteers = [{ id: 'alice', active: true }, { id: 'bob', active: true }];
  repo.state.assignments = repo.state.volunteers.map(({ id }, index) => ({
    ...shift, id, volunteerId: id, postId: repo.state.posts[index].id,
  }));
  await act(async () => app.refreshMap());
  const all = document.getElementById('staffToggle');
  const legend = within(document.getElementById('postStatusLegend'));
  const box = name => legend.getByRole('checkbox', { name });
  const statuses = () => features('gt-posts').map(f => f.properties.status);
  const labels = ['Complet', 'À renforcer', 'À affecter', 'À vérifier'];
  assert.ok(labels.every(name => box(name).checked));
  assert.deepEqual(statuses(), ['complete', 'needs_people', 'empty', 'review']);
  fireEvent.click(box('Complet'));
  fireEvent.click(box('À vérifier'));
  assert.deepEqual(statuses(), ['needs_people', 'empty']);
  assert.deepEqual(app.flightStops().filter(s => s.label.startsWith('Poste ')).map(s => s.label), ['Poste 2', 'Poste 3']);
  fireEvent.click(all);
  assert.deepEqual(statuses(), []);
  assert.ok(labels.every(name => !box(name).checked));
  fireEvent.click(box('À vérifier'));
  assert.equal(all.checked, true);
  assert.deepEqual(statuses(), ['review']);
  await act(async () => app.refreshMap());
  assert.deepEqual(statuses(), ['review']);
  await act(async () => app.showPost(repo.state.posts[1]));
  assert.deepEqual(statuses(), ['needs_people', 'review']);
  fireEvent.click(box('À renforcer'));
  fireEvent.click(box('À vérifier'));
  assert.equal(all.checked, false);
  fireEvent.click(all);
  assert.deepEqual(statuses(), ['complete', 'needs_people', 'empty', 'review']);
});

test('Les bornes calculées et importées se masquent sans toucher aux tracés ni aux autres points', async t => {
  const { repo, app, features } = await setup(t);
  const editionId = app.getEdition().id;
  repo.state.mapElements = ['Repère kilométrique', 'Borne km', 'Parking'].map((kind, index) => ({
    id: String(index), kind, editionId, lat: 46.91, lng: -1.02,
  }));
  await act(async () => app.refreshMap());
  const toggle = document.getElementById('kilometersToggle');
  const points = () => features('gt-points').map(f => f.properties.kind);
  const lines = app.boardLines();
  const badges = app.kilometers();
  assert.ok(toggle.checked && badges.length);
  fireEvent.click(toggle);
  assert.deepEqual(app.kilometers(), []);
  assert.deepEqual(points(), ['Parking']);
  assert.equal(app.boardLines(), lines);
  assert.equal(features('org-course-summer-42-markers').length, 2);
  fireEvent.click(document.getElementById('mapPointsToggle'));
  assert.deepEqual(points(), []);
  fireEvent.click(toggle);
  assert.deepEqual(points(), ['Repère kilométrique', 'Borne km']);
  assert.equal(app.kilometers(), badges);
  fireEvent.click(toggle);
  await act(async () => fireEvent.change(document.getElementById('editionSelect'), { target: { value: 'winter-2026' } }));
  assert.deepEqual(app.kilometers(), []);
  fireEvent.click(toggle);
  assert.ok(app.kilometers().length);
  assert.ok(app.kilometers().every(b => b.properties.courseId.startsWith('winter-')));
});

test('La fiche de poste garde les saisies lors du placement et enregistre le matériel et les horaires de nuit', async t => {
  const { repo, events, app } = await setup(t);
  repo.state.equipmentTypes.push({ id: 'walkie', name: 'Radio de piste', equipmentGroup: 'Commissaire', availableQuantity: 4 });
  const dialog = document.getElementById('orgDialog');
  await act(async () => events.contextmenu({ lngLat: { lat: 46.91, lng: -1.02 }, point: { x: 120, y: 210 } }));
  fireEvent.click(within(document.getElementById('mapCreationMenu')).getByRole('button', { name: 'Créer une fiche de poste' }));
  assert.equal(dialog.getAttribute('aria-labelledby'), 'mapPostTitle');
  const form = dialog.querySelector('form');
  const fields = form.elements;
  assert.equal(document.activeElement, fields.number);
  assert.equal(fields.publicVisible.checked, false);
  assert.equal(fields.required.value, '1');
  fields.number.value = 'C-92';
  fields.namedItem('name').value = 'Pont du moulin';
  fields.postType.value = 'Surveillance';
  fields.required.value = '2';
  fields.date.value = '2027-03-06';
  fields.start.value = '22:30';
  fields.endDate.value = '2027-03-07';
  fields.end.value = '00:30';
  fields.instructions.value = 'Guider les coureurs';
  const courses = within(form).getByRole('group', { name: 'Parcours concernés' });
  const boxes = within(courses).getAllByRole('checkbox').slice(0, 2);
  boxes.forEach(box => fireEvent.click(box));
  fireEvent.click(within(form).getByText('Matériel nécessaire'));
  const quantity = within(form).getByLabelText('Quantité nécessaire de Radio de piste');
  assert.ok(quantity.disabled);
  fireEvent.click(within(form).getByLabelText(/^Radio de piste/));
  assert.equal(quantity.disabled, false);
  quantity.value = '2';
  fireEvent.click(within(form).getByText('Référent du poste'));
  fields.publicContactName.value = 'Alex';
  fields.publicContactPhone.value = '0102030405';
  fireEvent.click(fields.publicVisible);
  fireEvent.click(form.querySelector('#pickCoordinates'));
  await act(async () => events.click({ lngLat: { lat: 46.97, lng: -1.06 } }));
  assert.equal(form.checkValidity(), true);
  await act(async () => fireEvent.submit(form));
  assert.equal(dialog.open, false);
  const post = repo.state.posts.at(-1);
  assert.equal(post.editionId, app.getEdition().id);
  assert.equal(post.name, 'Pont du moulin');
  assert.equal(post.postType, 'Surveillance');
  assert.equal(post.required, 2);
  assert.deepEqual([post.lat, post.lng], [46.97, -1.06]);
  assert.deepEqual([post.date, post.start, post.endDate, post.end], ['2027-03-06', '22:30', '2027-03-07', '00:30']);
  assert.deepEqual(post.courseIds, boxes.map(box => box.value));
  assert.deepEqual(post.equipmentNeeds, [{ typeId: 'walkie', quantity: 2 }]);
  assert.equal(post.instructions, 'Guider les coureurs');
  assert.equal(post.publicVisible, true);
  assert.equal(post.publicContactName, 'Alex');
  assert.equal(post.publicContactPhone, '0102030405');
});

test('Modifier une consigne depuis les postes conserve les relèves, les affectations et les besoins déjà liés', async t => {
  const { repo, app } = await setup(t);
  const editionId = app.getEdition().id;
  const post = {
    id: 'bridge', editionId, number: 'C-80', name: 'Passerelle', required: 1, postType: 'Signaleur',
    date: '2027-03-06', timeSlots: [['08:00', '09:00'], ['10:00', '12:00']],
    equipmentNeeds: [{ typeId: 'barrier', quantity: 2 }], publicContactName: 'Alex',
  };
  repo.state.posts.push(post);
  repo.state.volunteers.push({ id: 'helper', firstName: 'Anne', lastName: 'Test' });
  const assignment = { id: 'shift', editionId, volunteerId: 'helper', postId: post.id, date: post.date, start: '08:00', end: '09:00' };
  repo.state.assignments.push(assignment);
  await act(async () => app.open('posts'));
  fireEvent.click(document.querySelector('[data-edit-post="bridge"]'));
  const form = document.getElementById('entityForm');
  assert.equal(form.elements.postType.value, 'Signaleur');
  assert.equal(form.elements.start.value, '08:00');
  assert.equal(form.elements.end.value, '12:00');
  assert.equal(form.elements.lat.required, false);
  form.elements.instructions.value = 'Attendre la relève';
  assert.equal(form.checkValidity(), true);
  await act(async () => fireEvent.submit(form));
  assert.equal(document.getElementById('orgDialog').open, false);
  const edited = repo.state.posts.find(p => p.id === post.id);
  assert.equal(edited.instructions, 'Attendre la relève');
  assert.equal(edited.postType, post.postType);
  assert.equal(edited.publicContactName, post.publicContactName);
  assert.deepEqual(edited.timeSlots, post.timeSlots);
  assert.deepEqual(edited.equipmentNeeds, post.equipmentNeeds);
  assert.deepEqual(repo.state.assignments.at(-1), assignment);
});

test('Un point accepte un type libre et reste modifiable depuis la liste', async t => {
  const { repo, events, app } = await setup(t);
  const dialog = document.getElementById('orgDialog');
  await act(async () => events.contextmenu({ lngLat: { lat: 46.91, lng: -1.02 }, point: { x: 120, y: 210 } }));
  fireEvent.click(within(document.getElementById('mapCreationMenu')).getByRole('button', { name: 'Ajouter un point de terrain' }));
  const form = dialog.querySelector('form');
  form.elements.namedItem('name').value = 'Salle du village';
  fireEvent.change(form.elements.kind, { target: { value: 'Consigne sacs' } });
  assert.equal(form.elements.visible.checked, true);
  assert.equal(form.checkValidity(), true);
  await act(async () => fireEvent.submit(form));
  const saved = repo.state.mapElements.at(-1);
  assert.deepEqual(saved.courseIds, []);
  await act(async () => app.open('mapElements'));
  fireEvent.click(document.querySelector(`[data-field-edit="${saved.id}"]`));
  const edit = dialog.querySelector('form');
  assert.equal(edit.elements.kind.value, 'Consigne sacs');
  edit.elements.notes.value = 'Contacter la mairie';
  fireEvent.click(edit.querySelector('#pickCoordinates'));
  fireEvent.click(document.getElementById('cancelOrgPick'));
  assert.equal(edit.elements.lat.valueAsNumber, 46.91);
  await act(async () => fireEvent.submit(edit));
  assert.deepEqual(repo.state.mapElements.at(-1), { ...saved, notes: 'Contacter la mairie' });
});

test('Un photographe commun conserve ses positions et son activation par édition', async t => {
  const { repo, events, app, features } = await setup(t);
  const dialog = document.getElementById('orgDialog');
  const selectEdition = id => act(async () => fireEvent.change(document.getElementById('editionSelect'), { target: { value: id } }));
  const [summer, winter] = repo.state.editions;
  const position = { lat: 46.9054123, lng: -1.042154 };
  const markers = () => features('gt-photographers').map(f => f.properties.pointLabel);
  async function add(name, id) {
    await act(async () => events.contextmenu({ lngLat: position, point: { x: 120, y: 210 } }));
    fireEvent.click(within(document.getElementById('mapCreationMenu')).getByRole('button', { name: 'Ajouter un photographe' }));
    const form = dialog.querySelector('form');
    assert.ok(dialog.textContent.includes(app.getEdition().name));
    if (id) fireEvent.change(within(dialog).getByLabelText('Photographe'), { target: { value: id } });
    else form.elements.company.value = 'Studio forêt';
    form.elements.pointName.value = name;
    await act(async () => fireEvent.submit(form));
    assert.equal(dialog.open, false);
  }
  await add('Moulin');
  const id = repo.state.providers[0].id;
  await selectEdition(winter.id);
  assert.deepEqual(markers(), []);
  assert.equal(mapSearch(repo.state, winter.id, 'Studio forêt').length, 0);
  await add('Pont', id);
  assert.equal(repo.state.providers.length, 1);
  assert.deepEqual(markers(), ['Pont']);
  assert.equal(mapSearch(repo.state, winter.id, 'photographe Moulin').length, 0);
  assert.equal(mapSearch(repo.state, winter.id, 'photographe Pont').length, 1);
  await selectEdition(summer.id);
  assert.deepEqual(markers(), ['Moulin']);

  await act(async () => app.open('providers'));
  const directory = within(document.getElementById('orgContent'));
  const toggle = () => directory.getByRole('checkbox', { name: 'Activer Studio forêt pour ' + summer.name });
  await act(async () => fireEvent.click(toggle()));
  assert.equal(toggle().checked, false);
  assert.deepEqual(markers(), []);
  assert.equal(mapSearch(repo.state, summer.id, 'Studio forêt').length, 0);
  assert.equal(mapSearch(repo.state, winter.id, 'photographe Pont').length, 1);
  await act(async () => fireEvent.click(toggle()));
  assert.deepEqual(markers(), ['Moulin']);
  fireEvent.click(directory.getByRole('button', { name: 'Modifier Studio forêt' }));
  const form = dialog.querySelector('form');
  assert.equal(form.elements.providerPointLabel.value, 'Moulin');
  assert.equal(form.elements.lat, undefined);
  form.elements.providerEditionCost.value = '150';
  fireEvent.click(within(dialog).getByRole('button', { name: 'Retirer ce point' }));
  await act(async () => fireEvent.submit(form));
  assert.equal(dialog.open, false);
  assert.deepEqual(markers(), []);
  assert.equal(repo.state.providers[0].editionDetails[summer.id].cost, 150);
  await selectEdition(winter.id);
  assert.deepEqual(markers(), ['Pont']);
  fireEvent.click(directory.getByRole('button', { name: 'Modifier Studio forêt' }));
  const winterForm = dialog.querySelector('form');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter sur la carte' }));
  await act(async () => events.click({ lngLat: { lat: 46.97, lng: -1.06 } }));
  assert.equal(winterForm.elements.providerPointLabel.length, 2);
  winterForm.elements.providerPointLabel[1].value = 'Bois';
  await act(async () => fireEvent.submit(winterForm));
  assert.deepEqual(markers(), ['Pont', 'Bois']);
  await selectEdition(summer.id);
  assert.deepEqual(markers(), []);
});

test('Les anciennes positions photo sont rattachées uniquement à Hiver #3 et une seule fois', () => {
  const state = seedState();
  const [summer, winter] = state.editions;
  winter.name = 'HIVER #3';
  state.providerTypes.push({ id: 'camera', name: 'Photographe' });
  const point = { lat: 46.1, lng: -1.2 };
  const provider = { id: 'p', typeId: 'camera', company: 'Studio', ...point };
  state.providers.push(
    { ...provider, mapPoints: [{ ...point, id: 'spot', label: 'Moulin' }], editionDetails: {
      [winter.id]: { cost: 120, validated: true, active: false },
      [summer.id]: { active: true, mapPoints: [{ ...point, label: 'Pont' }] },
    } },
    { ...provider, id: 'legacy' },
    { ...provider, id: 'food', typeId: 'food' },
  );
  const migrated = validate(state);
  const [studio, legacy, other] = migrated.providers;
  assert.deepEqual(studio.editionDetails[winter.id], {
    cost: 120, validated: true, active: false, mapPoints: [{ ...point, id: 'spot', label: 'Moulin' }],
  });
  assert.equal(studio.editionDetails[summer.id].mapPoints[0].label, 'Pont');
  assert.equal(studio.mapPoints, undefined);
  assert.equal(studio.lat, undefined);
  assert.deepEqual(legacy.editionDetails, { [winter.id]: { active: true, mapPoints: [point] } });
  assert.equal(other.lat, point.lat);
  assert.deepEqual(validate(structuredClone(migrated)), migrated);
  legacy.editionDetails[winter.id].mapPoints[0].lat = 91;
  assert.throws(() => validate(migrated), /coordonnées valides/);
});
