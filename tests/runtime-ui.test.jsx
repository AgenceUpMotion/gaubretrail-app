import './dom-environment.mjs';
import {createMapViews} from '../components/mapViews';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { act, fireEvent, within, waitFor } from '@testing-library/react';
import { startPortal } from '../portal.js';
import { seedState, testTrace } from './helpers.mjs';
import { createLiveMarkerElement, liveRunnerPairAt, toggleLiveMarkerDetails } from '../map/live-markers.jsx';

test('Edition actions save visibility, confirm deletion and switch the organizer and map together', async t => {
  let state = seedState(), revision = 1;
  const [first, second] = state.editions;
  history.replaceState(null, '', '/?admin=1&page=editions&edition=' + first.id);
  document.body.innerHTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
  const originalFetch = globalThis.fetch, originalConfirm = window.confirm;
  t.after(() => {
    globalThis.fetch = originalFetch;
    window.confirm = originalConfirm;
    localStorage.clear();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  });
  globalThis.fetch = async (url, options = {}) => {
    if (url === './api/session') return Response.json({admin:true,capabilities:['state'],user:{name:'Test',role:'organizer'}});
    if (url === './api/state') {
      if (options.method === 'PUT') {
        state = JSON.parse(options.body);
        return Response.json({revision:++revision});
      }
      return Response.json({state,revision});
    }
    if (url === './data/forms.json') return Response.json(JSON.parse(readFileSync(new URL('../data/forms.json', import.meta.url), 'utf8')));
    if (url.startsWith('./api/course-trace?')) return Response.json(testTrace());
    throw Error('Unexpected request: ' + url);
  };
  await act(async () => { await startPortal(); });
  const button = action => document.querySelector(`[data-edition-${action}="${first.id}"]`);
  assert.equal(button('toggle').textContent, 'Désactiver');
  await act(async () => button('toggle').click());
  assert.equal(state.editions[0].registration, 'disabled');
  assert.equal(button('toggle').textContent, 'Réactiver');
  await act(async () => button('toggle').click());
  assert.equal(state.editions[0].registration, 'open');
  window.confirm = message => { assert.ok(message.includes(first.name)); return false; };
  await act(async () => button('delete').click());
  assert.equal(revision, 3);
  window.confirm = () => true;
  await act(async () => button('delete').click());
  assert.deepEqual(state.editions, [second]);
  assert.equal(document.querySelector('#overview-sidebar select').value, second.id);
  assert.equal(document.getElementById('editionSelect').value, second.id);
  assert.equal(localStorage.getItem('gaubretrail-edition'), second.id);
  assert.equal(button('delete'), null);
  assert.ok(document.querySelector('[data-edition-delete]').disabled);
});

test('Customization saves branding and terrain options independently and updates the map', async () => {
  history.replaceState(null, '', '/?admin=1');
  const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
  document.body.innerHTML = markup;
  let state = seedState();
  let revision = 1;
  const originalFetch = globalThis.fetch;
  const originalFileReader = globalThis.FileReader;
  globalThis.FileReader = window.FileReader;
  globalThis.fetch = async (url, options = {}) => {
    if (url === './api/session') return Response.json({ available: true, configured: true, admin: true, capabilities: ['state'], user: { name: 'Test', role: 'organizer' } });
    if (url === './api/state') {
      if (options.method === 'PUT') { state = JSON.parse(options.body); revision++; return Response.json({ revision }); }
      return Response.json({ state, revision });
    }
    if (url === './data/forms.json') return Response.json(JSON.parse(readFileSync(new URL('../data/forms.json', import.meta.url), 'utf8')));
    if (url.startsWith('./api/course-trace?')) return Response.json(testTrace());
    throw Error(`Unexpected fetch: ${url}`);
  };
  try {
    await act(async () => { await startPortal(); });
    fireEvent.change(document.querySelector('#overview-sidebar input[type=search]'), {target:{value:'Personnalisation'}});
    await act(async () => document.querySelector('[data-nav="customization"]').click());
    const form = document.getElementById('customizationForm');
    assert.ok(form);
    assert.equal(document.querySelectorAll('.reference-marker-gallery img').length, 27);
    fireEvent.input(form.elements.primaryColor, { target: { value: '#1255aa' } });
    fireEvent.input(form.elements.secondaryColor, { target: { value: '#ee6600' } });
    fireEvent.change(document.getElementById('customizationFile'), { target: { files: [new window.File(['logo'], 'logo.png', { type: 'image/png' })] } });
    await waitFor(() => assert.ok(document.getElementById('customizationLogo').src.startsWith('data:image/png;base64,')));
    assert.equal(document.getElementById('primaryHex').textContent, '#1255AA');
    fireEvent.submit(form);
    await waitFor(() => assert.deepEqual(state.settings.branding, { primaryColor: '#1255aa', secondaryColor: '#ee6600', logo: 'data:image/png;base64,bG9nbw==' }));
    assert.equal(document.documentElement.style.getPropertyValue('--gt-indigo'), '#1255aa');
    assert.equal(document.documentElement.style.getPropertyValue('--gt-magenta'), '#ee6600');
    assert.ok(document.querySelector('[data-brand-logo]').src.startsWith('data:image/png;base64,'));
    const get = id => document.getElementById(id);
    const terrain = () => get('terrainSettings').elements;
    assert.ok(terrain().enabled.checked && terrain().flight.checked);
    fireEvent.click(terrain().flight);
    fireEvent.click(terrain().trees);
    fireEvent.submit(get('terrainSettings'));
    await waitFor(() => assert.ok(get('flyOpen').disabled));
    assert.equal(state.settings.terrainOptions.flight, false);
    assert.equal(state.settings.branding.primaryColor, '#1255aa');
    assert.ok(!get('treesToggle').checked && get('treesToggle').closest('label').hidden);
    assert.equal(get('terrainOptions').hidden, false);
    fireEvent.click(terrain().enabled);
    fireEvent.submit(get('terrainSettings'));
    await waitFor(() => assert.ok(get('terrainOptions').hidden));
    assert.equal(get('terrainToggle').checked, false);
    assert.ok(get('courseBoard').disabled && get('staffToggle').checked);
    fireEvent.click(terrain().enabled);
    fireEvent.submit(get('terrainSettings'));
    await waitFor(() => assert.ok(get('terrainToggle').checked));
    assert.ok(get('flyOpen').disabled && !terrain().trees.checked);
    assert.equal(get('terrainOptions').hidden, false);

    fireEvent.click(get('coursePicker'));
    const picker = get('missionDialog');
    assert.equal(picker.getAttribute('aria-labelledby'), 'coursePickerTitle');
    const check = picker.querySelector('[data-course-check]');
    const before = picker.querySelector('[role="status"]').textContent;
    fireEvent.click(check);
    assert.notEqual(picker.querySelector('[role="status"]').textContent, before);
    fireEvent.click(picker.querySelector('[data-course-profile]'));
    await waitFor(() => assert.ok(get('courseGraph')));
    assert.equal(picker.open, false);
    assert.ok(!get('interactiveProfile').hidden);
    fireEvent.input(get('profileCursor'), {target:{value:get('profileCursor').max}});
    assert.equal(get('profileLine').getAttribute('x1'), '600');
    fireEvent.click(get('profileClose'));
    assert.ok(get('interactiveProfile').hidden);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.FileReader = originalFileReader;
    document.documentElement.style.removeProperty('--gt-indigo');
    document.documentElement.style.removeProperty('--gt-magenta');
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  }
});

test('Live map keeps a visible leader when the first runner has finished and uses distinct readable badges', t => {
  const views=createMapViews();
  t.after(()=>act(()=>{views.dispose()}));
  function marker(...args){
    let result;
    act(()=>{result=createLiveMarkerElement(...args,views)});
    return result;
  }
  const course = { name: 'Trail 20 km', distance: 20, color: '#f8fafc', departureTime: '08:00', firstDuration: '01:00', lastDuration: '02:00' };
  const pair = liveRunnerPairAt(course, 570);
  assert.equal(pair.first.state, 'finished');
  assert.equal(pair.last.state, 'running');
  const first = marker(course, 'first', pair.first);
  const last = marker(course, 'last', pair.last);
  assert.equal(first.style.getPropertyValue('--live-course-color'), '#f8fafc');
  assert.equal(first.style.getPropertyValue('--live-marker-text-color'), '#171535');
  assert.equal(marker({ ...course, color: '#111111' }, 'first', pair.first).style.getPropertyValue('--live-marker-text-color'), '#fff');
  assert.equal(first.querySelector('.live-map-marker-symbol').textContent, '1');
  assert.equal(first.querySelector('.live-map-marker-distance').textContent, '20 km');
  assert.equal(last.querySelector('.live-map-marker-symbol').textContent, 'D');
  assert.equal(last.querySelector('.live-map-marker-detail small').textContent, 'Dernier · 75 %');
  assert.equal(first.querySelector('.live-map-marker-detail strong').textContent, course.name);
  assert.equal(first.getAttribute('aria-label'), 'Premier concurrent · Trail 20 km · arrivé');
  toggleLiveMarkerDetails(first, [first, last]);
  assert.equal(first.getAttribute('aria-expanded'), 'true');
  toggleLiveMarkerDetails(last, [first, last]);
  assert.equal(first.getAttribute('aria-expanded'), 'false');
  assert.equal(last.getAttribute('aria-expanded'), 'true');
  assert.equal(liveRunnerPairAt(course, 610), null);
});

test('Organizer navigation stays mounted across views while forms share the same repository', async () => {
  history.replaceState(null, '', '/?admin=1');
  const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
  document.body.innerHTML = markup;
  let state = seedState();
  state.volunteers = [{ id: 'v', firstName: 'Alice', lastName: 'Martin', active: true, publicVisible: false, editionIds: [state.editions[0].id] }];
  let revision = 1;
  const originalFetch = globalThis.fetch;
  const originalFormData = globalThis.FormData;
  const originalConfirm = globalThis.confirm;
  const originalMatchMedia = window.matchMedia;
  const originalEdition = localStorage.getItem('gaubretrail-edition');
  globalThis.FormData = window.FormData;
  let viewportChanged;
  const viewport = { matches: false, addEventListener(type, listener) { viewportChanged = listener; }, removeEventListener() {} };
  window.matchMedia = query => query === '(min-width: 861px)' ? viewport : originalMatchMedia(query);
  globalThis.fetch = async (url, options = {}) => {
    if (url === './api/session') return Response.json({ available: true, configured: true, admin: true, capabilities: ['state'], user: { name: 'Test', role: 'organizer' } });
    if (url === './api/state') {
      if (options.method === 'PUT') { state = JSON.parse(options.body); revision++; return Response.json({ revision }); }
      return Response.json({ state, revision });
    }
    if (url === './data/forms.json') return Response.json(JSON.parse(readFileSync(new URL('../data/forms.json', import.meta.url), 'utf8')));
    if (url.startsWith('./api/course-trace?')) return Response.json(testTrace());
    throw Error(`Unexpected fetch: ${url}`);
  };
  try {
    let portal; await act(async () => { portal = await startPortal(); });
    assert.equal(document.querySelectorAll('#organization').length, 1);
    const nav = document.getElementById('overview-sidebar');
    const shell = document.querySelector('.org-navigation');
    const sections = nav.querySelector('.kp-side-nav');
    const group = [...nav.querySelectorAll('.kp-group-toggle')].find(button => button.textContent === 'Logistique');
    assert.equal(nav.querySelector('[aria-current="page"]').dataset.nav, 'dashboard');
    assert.equal(nav.querySelector('.kp-profile b').textContent, 'Test');
    assert.equal(nav.querySelector('.kp-profile .kp-muted').textContent, 'Organisateur');
    assert.ok(!nav.querySelector('[data-nav="users"], [data-nav="applications"], [data-nav="backup"]'));
    assert.ok(!nav.querySelector('[data-nav="assignments"]'));
    assert.equal(nav.querySelector('[data-nav="dashboard"] span').textContent, 'Vue d’ensemble');
    fireEvent.click(group);
    fireEvent.click(within(nav).getByRole('button', { name: 'Replier le menu latéral' }));
    assert.equal(nav.hidden, true);
    const expand = within(shell).getByRole('button', { name: 'Afficher le menu latéral' });
    assert.equal(expand.getAttribute('aria-expanded'), 'false');
    fireEvent.click(expand);
    assert.equal(nav.hidden, false);
    sections.scrollTop = 137;
    await act(async () => nav.querySelector('[data-nav="volunteers"]').click());
    assert.equal(group.getAttribute('aria-expanded'), 'false');
    assert.equal(nav.querySelector('[data-nav][aria-current="location"]').dataset.nav, 'volunteers');
    const area = document.querySelector('[data-react-feature="volunteers"]');
    assert.ok(area);
    fireEvent.click(within(area).getByRole('button', { name: 'Modifier Martin Alice' }));
    const dialog = document.querySelector('dialog.react-dialog');
    fireEvent.change(within(dialog).getByLabelText('Nom *'), { target: { value: 'Durand' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => assert.ok(!document.querySelector('dialog.react-dialog')));
    assert.equal(state.volunteers[0].lastName, 'Durand');
    assert.equal(portal.repo.state.volunteers[0].lastName, 'Durand');
    fireEvent.change(nav.querySelector('input[type=search]'), {target:{value:'Équipe organisation'}});
    await act(async () => nav.querySelector('[data-nav="organizationTeam"]').click());
    const team = within(document.querySelector('#kelpost-overview [data-react-feature="organization-team"]'));
    assert.ok(team.getByRole('heading', { name: 'Équipe organisation' }));
    assert.equal(team.queryByRole('button', { name: 'Modifier Durand Alice' }), null);
    assert.ok(team.getByRole('table').classList.contains('kp-directory-table'));
    assert.ok(team.getByRole('button', { name: 'Ajouter un membre' }).closest('.kp-page-title'));
    const header = within(document.getElementById('orgPageActions'));
    await act(async () => nav.querySelector('[data-nav="owners"]').click());
    assert.ok(header.getByRole('button', {name:'Ajouter un propriétaire'}).classList.contains('primary-button'));
    assert.ok(header.getByRole('button', {name:'Associer une parcelle'}));
    assert.equal(nav.querySelector('[data-nav="parcels"]'),null);
    await act(async () => nav.querySelector('[data-nav="terrain"]').click());
    fireEvent.click(header.getByRole('button', {name:'Ajouter un élément'}));
    for (const kind of ['Panneau','Ravitaillement','Débroussaillage','Balisage']) {
      assert.ok(within(document.querySelector('.tf-panel')).getByRole('button', {name:kind}));
    }
    fireEvent.click(within(document.querySelector('.tf-panel')).getByRole('button',{name:'Annuler'}));
    await act(async () => nav.querySelector('[data-nav="aidStations"]').click());
    assert.ok(header.getByRole('button',{name:'Ajouter un ravito'}));
    assert.ok(header.getByRole('button',{name:'Calcul des consommables'}));
    await act(async () => nav.querySelector('[data-nav="posts"]').click());
    assert.equal(document.getElementById('overview-sidebar'), nav);
    assert.equal(sections.scrollTop, 137);
    assert.equal(group.getAttribute('aria-expanded'), 'false');
    assert.ok(!document.querySelector('[data-react-feature="volunteers"]'));
    assert.ok(document.querySelector('.reference-post-card'));
    await act(async () => nav.querySelector('[data-nav="volunteers"]').click());
    assert.ok(within(document.querySelector('[data-react-feature="volunteers"]')).getByRole('button', { name: 'Modifier Durand Alice' }));
    await act(async () => nav.querySelector('[data-nav="posts"]').click());
    assert.ok(document.querySelector('.reference-post-card'));
    const assignments = () => document.querySelector('.reference-post-card [data-post-assignments]');
    const postId = assignments().dataset.postAssignments;
    assignments().open = true;
    const postActions = within(document.getElementById('orgPageActions'));
    const postDialog = document.getElementById('orgDialog');
    const assignmentForm = within(postDialog);
    await act(async () => fireEvent.click(within(assignments()).getByRole('button', { name: 'Affecter un bénévole' })));
    assert.equal(assignmentForm.getByLabelText('Poste *').value, postId);
    fireEvent.change(assignmentForm.getByLabelText('Bénévole *'), { target: { value: 'v' } });
    fireEvent.change(assignmentForm.getByLabelText('Date *'), { target: { value: '2026-07-12' } });
    await act(async () => fireEvent.click(assignmentForm.getByRole('button', { name: 'Enregistrer' })));
    assert.equal(postDialog.open, false);
    assert.equal(state.assignments[0].postId, postId);
    assert.equal(state.assignments[0].volunteerId, 'v');
    assert.match(within(assignments()).getByRole('status').textContent, /Enregistré/);
    assert.equal(document.getElementById('orgStatus').textContent, '');
    assert.equal(assignments().open, true);
    await act(async () => fireEvent.click(within(assignments()).getByRole('button', { name: 'Modifier l’affectation de Alice Durand' })));
    fireEvent.change(assignmentForm.getByLabelText('Instructions visibles par le bénévole'), { target: { value: 'Rendez-vous au PC course' } });
    await act(async () => fireEvent.click(assignmentForm.getByRole('button', { name: 'Enregistrer' })));
    assert.equal(state.assignments[0].instructions, 'Rendez-vous au PC course');
    await act(async () => fireEvent.click(postActions.getByRole('button', { name: 'Créer un poste' })));
    assert.ok(postDialog.open);
    assert.match(within(postDialog).getByRole('heading').textContent, /^Ajouter/);
    postDialog.close();
    await act(async () => fireEvent.click(postActions.getByRole('button', { name: 'Affectation intelligente' })));
    const matching = within(document.getElementById('kelpost-overview'));
    assert.ok(matching.getByRole('heading', { name: 'Affectation intelligente' }));
    assert.equal(postActions.queryAllByRole('button').length, 0);
    await act(async () => fireEvent.click(matching.getByRole('button', { name: 'Gérer le poste' })));
    assert.equal(assignments().open, true);
    assert.equal(assignments().dataset.postAssignments, postId);
    globalThis.confirm = () => true;
    await act(async () => fireEvent.click(within(assignments()).getByRole('button', { name: 'Supprimer l’affectation de Alice Durand' })));
    assert.equal(state.assignments.length, 0);
    assert.equal(state.volunteers[0].id, 'v');
    await act(async () => document.querySelector('.reference-post-card [data-edit-post]').click());
    assert.ok(document.getElementById('orgDialog').open);
    document.getElementById('orgDialog').close();
    fireEvent.click(group);
    await act(async () => nav.querySelector('[data-nav="equipmentTypes"]').click());
    assert.ok(document.querySelector('.equipment-catalog table'));
    await act(async () => document.querySelector('[data-equipment-edit]').click());
    assert.ok(document.getElementById('orgDialog').open);
    document.getElementById('orgDialog').close();
    await act(async () => nav.querySelector('[data-nav="timeline"]').click());
    const heading = within(document.getElementById('orgPageHeading'));
    assert.ok(heading.getByRole('heading', { name: 'Frise des horaires', level: 1 }));
    const gate = heading.getByRole('button', { name: 'Barrière horaire' });
    const simulate = heading.getByRole('button', { name: 'Simuler les horaires' });
    await waitFor(() => assert.equal(simulate.disabled, false));
    fireEvent.click(gate);
    const gateDialog = within(document.body).getByRole('dialog', { name: 'Ajouter une barrière horaire' });
    fireEvent.click(within(gateDialog).getByRole('button', { name: 'Fermer la fiche' }));
    fireEvent.click(simulate);
    const scheduleDialog = within(document.body).getByRole('dialog', { name: 'Prévisualiser les horaires' });
    fireEvent.click(within(scheduleDialog).getByRole('button', { name: 'Fermer la fiche' }));
    await act(async () => nav.querySelector('[data-nav="preparation"]').click());
    assert.ok(heading.getByRole('heading', { name: 'Échéancier', level: 1 }));
    assert.equal(heading.queryByRole('button', { name: 'Simuler les horaires' }), null);
    const addTask = heading.getByRole('button', { name: 'Ajouter une tâche' });
    const tasks = () => state.raceOperations?.[document.getElementById('editionSelect').value]?.tasks;
    const findTask = title => within(document.querySelector('.reference-board')).getByText(title).closest('article');
    const dialogByName = name => within(document.body).getByRole('dialog', { name });
    fireEvent.click(addTask);
    const addForm = within(dialogByName('Ajouter une tâche'));
    fireEvent.change(addForm.getByLabelText('Tâche'), { target: { value: 'Préparer les équipes' } });
    fireEvent.click(addForm.getByRole('button', { name: 'Enregistrer la tâche' }));
    await waitFor(() => assert.equal(within(findTask('Préparer les équipes')).getByRole('button', { name: 'Modifier' }).disabled, false));
    const taskId = tasks().find(task => task.title === 'Préparer les équipes').id;
    fireEvent.click(within(findTask('Préparer les équipes')).getByRole('button', { name: 'Modifier' }));
    const editForm = within(dialogByName('Modifier la tâche'));
    assert.equal(editForm.getByLabelText('Tâche').value, 'Préparer les équipes');
    fireEvent.change(editForm.getByLabelText('Tâche'), { target: { value: 'Confirmer les équipes' } });
    fireEvent.change(editForm.getByLabelText('Responsable'), { target: { value: 'Alice' } });
    fireEvent.change(editForm.getByLabelText('Échéance'), { target: { value: '2026-12-20' } });
    fireEvent.change(editForm.getByLabelText('Statut'), { target: { value: 'done' } });
    fireEvent.change(editForm.getByLabelText('Documents et précisions'), { target: { value: 'Réunir les référents' } });
    fireEvent.click(editForm.getByRole('button', { name: 'Enregistrer la tâche' }));
    await waitFor(() => assert.equal(within(findTask('Confirmer les équipes')).getByRole('button', { name: 'Supprimer' }).disabled, false));
    assert.deepEqual(tasks().find(task => task.id === taskId), { id: taskId, title: 'Confirmer les équipes', responsible: 'Alice', dueDate: '2026-12-20', status: 'done', notes: 'Réunir les référents' });
    const deleteButton = within(findTask('Confirmer les équipes')).getByRole('button', { name: 'Supprimer' });
    fireEvent.click(deleteButton);
    const beforeDelete = revision;
    fireEvent.click(within(dialogByName('Supprimer la tâche')).getByRole('button', { name: 'Annuler' }));
    assert.equal(revision, beforeDelete);
    fireEvent.click(deleteButton);
    fireEvent.click(within(dialogByName('Supprimer la tâche')).getByRole('button', { name: 'Supprimer' }));
    await waitFor(() => assert.equal(Boolean(within(document.querySelector('.reference-board')).queryByText('Confirmer les équipes')), false));
    assert.equal(tasks().some(task => task.id === taskId), false);
    fireEvent.click(group);
    const menu = document.getElementById('overview-menu');
    const opener = within(shell).getByRole('button', { name: 'Ouvrir le menu' });
    fireEvent.click(opener);
    assert.equal(menu.open, true);
    assert.ok(!menu.querySelector('[data-nav="assignments"]'));
    assert.equal(opener.getAttribute('aria-expanded'), 'true');
    await act(async () => menu.querySelector('[data-nav="volunteers"]').click());
    assert.equal(menu.open, false);
    assert.equal(shell.querySelector('.kp-breadcrumb strong').textContent, 'Annuaire');
    fireEvent.click(opener);
    assert.equal(menu.open, true);
    const editionPicker = within(menu).getByRole('combobox', { name: 'Édition active' });
    const otherEdition = state.editions.find(edition => edition.id !== editionPicker.value);
    await act(async () => fireEvent.change(editionPicker, { target: { value: otherEdition.id } }));
    assert.equal(menu.open, false);
    assert.equal(document.getElementById('editionSelect').value, otherEdition.id);
    assert.equal(editionPicker.value, otherEdition.id);
    assert.equal(group.getAttribute('aria-expanded'), 'false');
    fireEvent.click(opener);
    await act(async () => { viewport.matches = true; viewportChanged(viewport); });
    assert.equal(menu.open, false);
    assert.equal(opener.getAttribute('aria-expanded'), 'false');
    assert.equal(document.getElementById('overview-sidebar'), nav);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.FormData = originalFormData;
    globalThis.confirm = originalConfirm;
    window.matchMedia = originalMatchMedia;
    if (originalEdition === null) localStorage.removeItem('gaubretrail-edition');
    else localStorage.setItem('gaubretrail-edition', originalEdition);
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  }
});

test('Course page saves timing points, opens a sheet and imports GPX and KML files', async t => {
  history.replaceState(null, '', '/?admin=1');
  const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
  document.body.innerHTML = markup;
  let state = seedState();
  const courseId = state.courses[0].id;
  let revision = 1;
  const originalFetch = globalThis.fetch;
  const originalFormData = globalThis.FormData;
  const originalDOMParser = globalThis.DOMParser;
  globalThis.FormData = window.FormData;
  globalThis.DOMParser = window.DOMParser;
  let picker;
  t.mock.method(window.HTMLInputElement.prototype, 'click', function () { picker = this; });
  globalThis.fetch = async (url, options = {}) => {
    if (url === './api/session') return Response.json({ available: true, configured: true, admin: true, capabilities: ['state'], user: { name: 'Test', role: 'organizer' } });
    if (url === './api/state') {
      if (options.method === 'PUT') { state = JSON.parse(options.body); revision++; return Response.json({ revision }); }
      return Response.json({ state, revision });
    }
    if (url === './data/forms.json') return Response.json(JSON.parse(readFileSync(new URL('../data/forms.json', import.meta.url), 'utf8')));
    if (url.startsWith('./api/course-trace?')) return Response.json(testTrace());
    throw Error(`Unexpected fetch: ${url}`);
  };
  try {
    await act(async () => { await startPortal(); });
    await act(async () => document.querySelector('[data-nav="courses"]').click());
    assert.ok(document.querySelector('.reference-course-card'));
    await waitFor(() => assert.ok(document.querySelector('[data-course-preview] svg[role="img"]')));
    await act(async () => document.querySelector(`[data-field-edit="${courseId}"]`).click());
    const form = document.getElementById('entityForm');
    assert.ok(form);
    fireEvent.change(form.elements.distance, { target: { value: '20' } });
    fireEvent.input(form.elements.departureTime, { target: { value: '21:00' } });
    fireEvent.input(form.elements.firstDuration, { target: { value: '02:00' } });
    fireEvent.input(form.elements.lastDuration, { target: { value: '04:00' } });
    assert.equal(form.querySelector('output').value, '23:00 – 01:00 (+1 j)');
    fireEvent.input(form.elements.departureTime, { target: { value: '08:00' } });
    const addCheckpoint = within(form).getByRole('button', { name: 'Ajouter un point' });
    fireEvent.click(addCheckpoint);
    fireEvent.click(addCheckpoint);
    const points = form.querySelectorAll('[data-course-checkpoint]');
    assert.equal(points.length, 2);
    assert.equal(addCheckpoint.hidden, true);
    for (const [index, values] of [[5, '00:20', '00:50'], [15, '01:20', '02:40']].entries()) {
      const inputs = points[index].querySelectorAll('input');
      values.forEach((value, position) => fireEvent.input(inputs[position], { target: { value } }));
    }
    fireEvent.input(points[1].querySelector('[name="intermediateLast"]'), { target: { value: '00:40' } });
    fireEvent.submit(form);
    await waitFor(() => assert.match(within(form).getByRole('alert').textContent, /temps intermédiaires/i));
    assert.equal(document.getElementById('orgDialog').open, true);
    fireEvent.input(points[1].querySelector('[name="intermediateLast"]'), { target: { value: '02:40' } });
    fireEvent.submit(form);
    await waitFor(() => assert.equal(document.getElementById('orgDialog').open, false));
    assert.deepEqual(state.courses.find(course => course.id === courseId).intermediateTimes, [
      { km: 5, firstDuration: '00:20', lastDuration: '00:50' },
      { km: 15, firstDuration: '01:20', lastDuration: '02:40' },
    ]);
    fireEvent.click(document.querySelector(`[data-field-edit="${courseId}"]`));
    const reopened = document.getElementById('entityForm');
    fireEvent.click(within(reopened).getByRole('button', { name: 'Retirer le point 1' }));
    assert.equal(within(reopened).getByRole('group', { name: 'Point 1' }).querySelector('input').value, '15');
    fireEvent.submit(reopened);
    await waitFor(() => assert.equal(document.getElementById('orgDialog').open, false));
    assert.deepEqual(state.courses.find(course => course.id === courseId).intermediateTimes, [
      { km: 15, firstDuration: '01:20', lastDuration: '02:40' },
    ]);
    fireEvent.click(document.querySelector(`[data-course-sheet="${courseId}"]`));
    const sheet = document.getElementById('orgDialog');
    assert.equal(sheet.open, true);
    assert.match(sheet.textContent, /Premier : 120 min/);
    assert.ok(within(sheet).getByRole('button', { name: 'Remplacer la trace' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Fermer' }));
    assert.equal(sheet.open, false);

    fireEvent.change(document.querySelector('#overview-sidebar input[type=search]'), {target:{value:'Personnalisation'}});
    await act(async () => document.querySelector('[data-nav="customization"]').click());
    assert.equal(sheet.querySelectorAll('.course-sheet').length, 0);
    assert.equal(sheet.querySelectorAll('#customizationForm').length, 1);
    assert.equal(sheet.querySelectorAll('.modal-header').length, 1);
    await act(async () => document.querySelector('[data-nav="courses"]').click());
    assert.equal(sheet.childElementCount, 0);

    const editionId = state.courses.find(course => course.id === courseId).editionId;
    const importFile = (name, value) => {
      Object.defineProperty(picker, 'files', { value: [{ name, text: async () => value }] });
      fireEvent.change(picker);
    };
    fireEvent.click(within(document.getElementById('orgPageActions')).getByRole('button', { name: 'Importer un parcours' }));
    const count = state.courses.length;
    for (const [name, xml, error] of [
      ['routes.gpx', '<gpx><rte><rtept lat="47" lon="1"/></rte><rte><rtept lat="48" lon="2"/></rte></gpx>', /plusieurs segments/],
      ['point.gpx', '<gpx><trkpt lat="0" lon="1"/><trkpt lat="0" lon="1"/></gpx>', /même endroit/],
      ['altitude.kml', '<kml><LineString><coordinates>1,47,10,5 1,48,20</coordinates></LineString></kml>', /coordonnées invalides/],
    ]) {
      importFile(name, xml);
      await waitFor(() => assert.match(document.getElementById('orgStatus').textContent, error));
      assert.equal(state.courses.length, count);
      fireEvent.click(within(document.getElementById('orgPageActions')).getByRole('button', { name: 'Importer un parcours' }));
    }
    assert.equal(picker.accept, '.gpx,.kml');
    importFile('boucle.gpx', '<gpx><trk><trkseg><trkpt lat="47" lon="-1"><ele>20</ele></trkpt><trkpt lat="47.01" lon="-1"><ele>40</ele></trkpt></trkseg></trk></gpx>');
    await waitFor(() => assert.ok(within(document.querySelector('.reference-course-grid')).getByRole('heading', { name: 'boucle' })));
    const gpx = state.courses.find(course => course.traceFile === 'boucle.gpx');
    assert.ok(gpx.distance > 1);
    assert.equal(gpx.gain, 20);
    assert.equal(gpx.editionId, editionId);

    fireEvent.click(within(document.querySelector('.course-import-card')).getByRole('button', { name: 'Importer' }));
    importFile('forêt.kml', '<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><LineString><coordinates>-1,47,10 -1,47.02,25</coordinates></LineString></Placemark></kml>');
    await waitFor(() => assert.ok(within(document.querySelector('.reference-course-grid')).getByRole('heading', { name: 'forêt' })));
    assert.equal(state.courses.find(course => course.traceFile === 'forêt.kml').gain, 15);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.FormData = originalFormData;
    if (originalDOMParser === undefined) delete globalThis.DOMParser;
    else globalThis.DOMParser = originalDOMParser;
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  }
});

test('Les compteurs ouvrent les mêmes postes que les filtres, y compris les horaires et positions manquants', async () => {
  const state = seedState();
  const editionId = state.editions[0].id;
  const date = '2026-07-12';
  state.editions[0].date = date;
  const slot = { editionId, date, start: '08:00', end: '10:00' };
  const post = { ...slot, required: 2, lat: 46, lng: -1 };
  state.posts = [
    { ...post, id: 'full', number: '1', name: 'Départ', required: 1 },
    { ...post, id: 'partial', number: '2', name: 'Contrôle' },
    { ...post, id: 'empty', number: '3', name: 'Arrivée' },
    { ...post, id: 'time', number: '4', name: 'Ravito', start: '', end: '' },
    { ...post, id: 'location', number: '5', name: 'Croisement', lat: null },
  ];
  state.volunteers = ['a', 'b'].map(id => ({ id, firstName: id, lastName: 'Test', active: true, editionIds: [editionId] }));
  state.assignments = ['full', 'partial'].map((postId, i) => ({
    ...slot, id: 'assignment' + i, volunteerId: state.volunteers[i].id, postId,
  }));
  const originalFetch = globalThis.fetch;
  const previous = localStorage.getItem('gaubretrail-edition');
  localStorage.setItem('gaubretrail-edition', editionId);
  history.replaceState(null, '', '/?admin=1');
  document.body.innerHTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
  globalThis.fetch = async url => {
    if (url === './api/session') return Response.json({ available: true, configured: true, admin: true, capabilities: ['state'], user: { role: 'organizer' } });
    if (url === './api/state') return Response.json({ state, revision: 1 });
    if (url === './data/forms.json') return Response.json(JSON.parse(readFileSync(new URL('../data/forms.json', import.meta.url), 'utf8')));
    if (url.startsWith('./api/course-trace?')) return Response.json(testTrace());
    throw Error(`Unexpected fetch: ${url}`);
  };
  try {
    await act(async () => { await startPortal(); });
    const ids = () => [...document.querySelectorAll('.reference-post-card [data-post-assignments]')].map(el => el.dataset.postAssignments);
    for (const [label, status, expected] of [
      ['1 complet', 'complete', ['full']], ['1 à renforcer', 'needs_people', ['partial']],
      ['1 à affecter', 'empty', ['empty']], ['2 à vérifier', 'review', ['time', 'location']],
    ]) {
      const counters = within(document.querySelector('.kp-status-row'));
      await act(async () => fireEvent.click(counters.getByRole('button', { name: label })));
      assert.equal(document.querySelector('#orgFilter').value, status);
      assert.deepEqual(ids(), expected);
      const posts = within(document.querySelector('[data-react-feature="posts"]'));
      fireEvent.click(posts.getByRole('button', { name: /Filtres/ }));
      fireEvent.change(posts.getByLabelText('Trier les postes'), { target: { value: 'desc' } });
      fireEvent.click(posts.getByRole('button', { name: 'Réinitialiser' }));
      assert.deepEqual(ids(), state.posts.map(item => item.id));
      await act(async () => document.querySelector('#overview-sidebar [data-nav="dashboard"]').click());
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (previous === null) localStorage.removeItem('gaubretrail-edition');
    else localStorage.setItem('gaubretrail-edition', previous);
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  }
});
