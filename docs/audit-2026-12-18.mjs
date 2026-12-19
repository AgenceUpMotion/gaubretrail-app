// Observations locales de l'audit du 18 décembre. Aucune connexion externe.
// Lancer depuis la racine avec la commande indiquée dans le rapport.
import '../tests/dom-environment.mjs';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { participates } from '../lib/participation.mjs';
import { roadbookDocument } from '../features/race/documents.mjs';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { act, fireEvent, render, within } from '@testing-library/react';
import { Backups } from '../features/organization/Views.jsx';
import { seedState, testTrace } from '../tests/helpers.mjs';
import { startPortal } from '../portal.js';
import { createStorage } from '../server/state-storage.mjs';
import { createApi } from '../server/api.mjs';
import { hashPassword } from '../server/passwords.mjs';
import { personalMission } from '../server/missions.mjs';
import { coverage, validate } from '../domain.js';
import { staffingTotals } from '../features/planning/model.mjs';
import { courseCoordinates, operationalOverview, communicationTemplates, renderCommunication } from '../features/race/model.mjs';
import { timelinePlan } from '../features/race/timeline.mjs';
import { courseStops } from '../features/race/checkpoints.mjs';
import { routeProfile, traceSegments } from '../map/kilometers.mjs';
import { missionDocument } from '../features/missions/document.mjs';

const day = '2027-06-05';
const editionId = 'summer-2027';
const person = id => ({ id, active: true, firstName: 'Test', lastName: id, editionIds: [editionId] });
const application = { editionId, firstName: 'Exemple', lastName: 'Audit', email: 'audit@example.test', consent: true };
function fixture() {
  const state = seedState();
  state.editions = [{ id: editionId, season: 'summer', year: 2027, name: 'Test été', date: day, registration: 'open' }];
  state.aidStations = [];
  state.courses = [{ id: 'course', editionId, name: 'Boucle', date: day, geojson: testTrace(),
    distance: 2, departureTime: '23:00', firstDuration: '02:00', lastDuration: '03:00' }];
  state.posts = [{ id: 'p', editionId, number: '1', name: 'Arrivée', required: 1, lat: 45.02, lng: 1.02,
    date: day, start: '08:00', end: '10:00', courseIds: ['course'] }];
  state.volunteers = [person('A'), person('B')];
  state.assignments = [{ id: 'a', editionId, volunteerId: 'A', postId: 'p', date: day, start: '08:00', end: '10:00' }];
  return validate(state);
}

async function isolated(state, inspect) {
  const db = createStorage(':memory:', state);
  try {
    const password = randomUUID();
    const env = { GAUBRE_APP_ORIGIN: location.origin, GAUBRE_ADMIN_USERNAME: 'test',
      GAUBRE_ADMIN_PASSWORD_HASH: await hashPassword(password) };
    const handler = createApi({ storage: () => db, env });
    let cookie = '';
    function fetchLocal(url, options = {}) {
      if (url === './data/forms.json') return Promise.resolve(Response.json(JSON.parse(readFileSync('data/forms.json', 'utf8'))));
      assert.ok(url.startsWith('./api/'), 'Seule l’API en mémoire est autorisée');
      const request = new Request(new URL(url, location.origin), {
        ...options, headers: { Origin: location.origin, Cookie: cookie, ...options.headers },
      });
      return handler(request, new URL(request.url).pathname.slice('/api/'.length));
    }
    const post = (path, body) => fetchLocal('./api/' + path, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const login = await post('login', { username: 'test', password });
    assert.equal(login.status, 200);
    cookie = login.headers.get('set-cookie').split(';')[0];
    await inspect(db, post, fetchLocal);
  } finally { db.close(); }
}

function report(title, measurements) {
  console.log(title, JSON.stringify(measurements));
}

test('Duplication, horaires nocturnes, relèves et conflits de saisie au PC', async () => {
  const initial = fixture();
  initial.courses[0].participants = 123;
  initial.courses[0].feeds = { njuko: { scheduled: true } };
  // Le poste d'arrivée est à J+1. Le poste de départ est à J avec deux relèves.
  initial.posts.push({ ...initial.posts[0], id: 'depart', number: '2', name: 'Départ',
    lat: 45.01, lng: 1.01, start: '22:45', end: '23:15', timeSlots: [['22:45', '23:00'], ['23:00', '23:15']] });
  initial.assignments = initial.posts[1].timeSlots.map(([start, end], index) => ({
    id: index ? 'b' : 'a', editionId, volunteerId: index ? 'B' : 'A', postId: 'depart', date: day, start, end,
  }));
  initial.raceOperations = { [editionId]: { attendance: { a: { status: 'confirmed' }, b: { status: 'absent' } } } };

  await isolated(initial, async (db, post, fetchLocal) => {
    const original = { fetch, FormData, confirm: globalThis.confirm };
    history.replaceState(null, '', '/?admin=1');
    document.body.innerHTML = readFileSync('index.html', 'utf8').match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
    Object.assign(globalThis, { fetch: fetchLocal, FormData: window.FormData, confirm: () => true });
    const click = async selector => act(async () => {
      const button = document.querySelector(selector);
      assert.ok(button && !button.disabled, selector);
      fireEvent.click(button);
    });
    let portal;
    try {
      await act(async () => { portal = await startPortal(); });
      fireEvent.change(document.querySelector('#overview-sidebar input[type=search]'), {target:{value:'Éditions'}});
      await click('[data-nav="editions"]');
      await click('[data-edition-duplicate]');
      const { state } = db.read();
      const copy = state.editions[1];
      const submitted = await post('applications', { ...application, editionId: copy.id });
      const publicPage = await (await fetchLocal('./api/public')).json();
      assert.equal(copy.registration, 'draft');
      assert.equal(submitted.status, 422);
      assert.ok(!publicPage.state.editions.some(e => e.id === copy.id));
      assert.ok(!state.posts.find(p => p.editionId === copy.id).date);
      const copiedCourse = state.courses.find(c => c.editionId === copy.id);
      assert.ok(!copiedCourse.date && !copiedCourse.feeds && !copiedCourse.participants);
      report('Duplication', { date: copy.date, inscription: copy.registration,
        visibleSurPortail: publicPage.state.editions.some(e => e.id === copy.id),
        datePoste: state.posts.find(p => p.editionId === copy.id)?.date,
        dateCourse: state.courses.find(c => c.editionId === copy.id)?.date, depotHTTP: submitted.status });
      await click('[data-nav="posts"]');
      const before = db.read().state;
      report('Départ avant calcul', { pointages: Object.keys(before.raceOperations[editionId].attendance).length,
        couverture: coverage(before, before.posts[1]).status,
        modifiableDepuisLaFrise: timelinePlan(before, editionId).comparisons.find(p => p.post.id === 'depart').eligible });
      for (let i = 1; i <= 2; i++) {
        await click('#applyEstimatedSchedules');
        const { state, revision } = db.read();
        assert.equal(revision, 3);
        assert.equal(state.posts[0].date, '2027-06-06');
        assert.deepEqual([state.posts[0].start, state.posts[0].end], ['00:45', '02:15']);
        assert.deepEqual(state.posts[1], before.posts[1]);
        assert.deepEqual(state.assignments, before.assignments);
        assert.deepEqual(state.raceOperations[editionId].attendance, before.raceOperations[editionId].attendance);
        assert.notEqual(coverage(state, state.posts[1]).status, 'Complet');
        report('Horaires estimés, passage ' + i, { revision, dateArrivee: state.posts[0].date,
          plageArrivee: [state.posts[0].start, state.posts[0].end],
          dateArriveeFrise: timelinePlan(state, editionId).comparisons.find(p => p.post.id === 'p').estimate?.date,
          relevesDepart: state.posts[1].timeSlots || [], missionsDepart: state.assignments.map(a => [a.date, a.start, a.end]),
          pointages: Object.keys(state.raceOperations[editionId].attendance).length,
          couvertureDepart: coverage(state, state.posts[1]).status });
      }

      await click('[data-nav="raceControl"]');
      const desk = within(document.querySelector('.race-desk'));
      fireEvent.click(desk.getByText(/Signaler un événement/));
      const modal = document.querySelector('dialog.react-dialog');
      fireEvent.change(modal.querySelector('input[name="title"]'), { target: { value: 'Notes de terrain' } });
      const other = db.read();
      other.state.editions[0].site = 'Changement par un collègue';
      db.save(other.state, other.revision);
      await act(async () => { fireEvent.submit(modal.querySelector('form')); });
      assert.equal(db.read().state.editions[0].site, 'Changement par un collègue');
      assert.deepEqual(db.read().state.raceOperations[editionId].incidents.map(item => item.title), ['Notes de terrain']);
      assert.equal(portal.repo.revision, other.revision + 2);
      assert.equal(modal.isConnected, false);
      report('Signalement', {
        revisionPC: portal.repo.revision, revisionServeur: db.read().revision,
        actualiserDesactive: desk.getByText('Actualiser le PC').closest('button').disabled,
        alerte: modal.querySelector('[role="alert"]')?.textContent,
        incidentsSauves: db.read().state.raceOperations[editionId].incidents?.length || 0,
      });
      fireEvent.click(desk.getByText('Modifier'));
      const edit = document.querySelector('dialog.react-dialog');
      const title = edit.querySelector('input[name="title"]');
      fireEvent.change(title, { target: { value: 'Mon brouillon' } });
      const colleague = db.read();
      colleague.state.raceOperations[editionId].incidents[0].title = 'Version du collègue';
      db.save(colleague.state, colleague.revision);
      await act(async () => { fireEvent.submit(edit.querySelector('form')); });
      assert.equal(db.read().state.raceOperations[editionId].incidents[0].title, 'Version du collègue');
      assert.equal(title.value, 'Mon brouillon');
      assert.ok(edit.textContent.includes('Version du collègue'));
      assert.equal(within(edit).getByText('Enregistrer l’événement').disabled, true);
      fireEvent.click(within(edit).getByText(/Conserver ma saisie/));
      await act(async () => { fireEvent.submit(edit.querySelector('form')); });
      assert.deepEqual(db.read().state.raceOperations[editionId].incidents.map(item => item.title), ['Mon brouillon']);
    } finally {
      await act(async () => { portal?.dispose(); });
      Object.assign(globalThis, original);
    }
  });
});

test('Une proposition ne couvre aucun poste', async () => {
  const proposed = fixture();
  proposed.assignments[0].status = 'proposed';
  await isolated(proposed, async db => {
    const { token } = db.createVolunteerLink('A', editionId);
    const mission = await personalMission(db, token);
    assert.equal(operationalOverview(proposed, editionId).assignments.length, 0);
    assert.equal(mission.state.assignments.length, 0);
    assert.equal(staffingTotals(proposed, editionId).missing, 1);
    assert.notEqual(coverage(proposed, proposed.posts[0]).status, 'Complet');
    report('Mission proposée', {
      couverture: coverage(proposed, proposed.posts[0]).status,
      placesManquantes: staffingTotals(proposed, editionId).missing,
      affectationsPC: operationalOverview(proposed, editionId).active.length,
      missionsSurLaFiche: mission.state.assignments.length,
    });
  });
});

test('Doublons et rapprochement des candidatures à la restauration', async () => {
  await isolated(fixture(), async (db, post) => {
    for (const availability of ['Matin', 'Après-midi']) {
      const response = await post('applications', { ...application, availability });
      assert.equal(response.status, 201);
      assert.deepEqual(db.listApplications().map(a => a.availability), ['Matin']);
      report('Candidature ' + availability, { depotHTTP: response.status, demandes: db.listApplications().map(a => a.availability) });
    }
    const [entry] = db.listApplications();
    const { token } = db.createVolunteerLink('application:' + entry.id, editionId);
    assert.equal((await post('applications/review', { id: entry.id, decision: 'accepted', revision: 1 })).status, 200);
    assert.ok(db.read().state.volunteers.some(v => v.email === entry.email));
    const result = await post('backups/restore', { id: 'revision:1', revision: 2 });
    assert.equal(result.status, 409);
    assert.equal(db.read().revision, 2);
    assert.equal((await post('backups/restore?import=1&revision=2', fixture())).status, 409);
    assert.equal((await post('backups/restore', { id: 'revision:1', revision: 2, retain: true })).status, 200);
    assert.equal((await personalMission(db, token)).status, 'accepted');
    assert.equal(db.read().state.volunteers.find(v => v.email === entry.email).participations[editionId].id, entry.id);
    report('Restauration', { restaurationHTTP: result.status, statutDuLien: (await personalMission(db, token)).status,
      ficheDansEquipe: db.read().state.volunteers.some(v => v.email === entry.email),
      demandesEnAttente: db.listApplications().filter(a => a.status === 'pending').length });
  });
});

test('Désistement sur les fiches et les convocations', async () => {
  const absence = fixture();
  await isolated(absence, async db => {
    const { token } = db.createVolunteerLink('A', editionId);
    const reply = await personalMission(db, token, { assignmentId: 'a', revision: 1, status: 'absent' });
    const doc = missionDocument(reply.state, 'A', editionId, { privateView: true });
    const { state } = db.read();
    const message = renderCommunication(communicationTemplates.find(t => t.id === 'reminder'), state, editionId, state.volunteers[0]);
    assert.match(doc, /Absence signalée/);
    assert.doesNotMatch(message.text, /Poste 1/);
    assert.match(message.text, /absence/i);
    state.posts.push({ ...state.posts[0], id: 'p2', number: '2' });
    state.assignments.push({ ...state.assignments[0], id: 'b', postId: 'p2' });
    const briefing = renderCommunication(communicationTemplates.find(t => t.id === 'briefing'), state, editionId, state.volunteers[0]);
    assert.match(briefing.text, /Poste 2/);
    assert.doesNotMatch(briefing.text, /Poste 1/);
    report('Fiche après désistement', { statut: reply.state.assignments[0].status,
      posteDansFichier: doc.includes('Poste 1'), absenceDansFichier: /absen|indisponible/i.test(doc),
      posteDansRelance: message.text.includes('Poste 1'), absenceDansRelance: /absen|indisponible/i.test(message.text) });
  });
});

test('Tronçons disjoints sur la carte, le roadbook et la frise', async () => {
  const split = fixture();
  const course = split.courses[0];
  course.geojson.features = [0, 0.1].map(offset => ({ type: 'Feature', properties: {}, geometry: {
    type: 'LineString', coordinates: [[1 + offset, 45], [1.01 + offset, 45]],
  } }));
  Object.assign(split.posts[0], { lng: 1.055, lat: 45 });
  validate(split);
  const segments = traceSegments(course.geojson);
  const route = courseStops(split, course, courseCoordinates(course));
  assert.equal(route.stats.distance, routeProfile(segments).distance);
  assert.ok(!route.stops.some(s => s.key === 'posts-p'));
  assert.equal(timelinePlan(split, editionId).comparisons[0].estimate, null);
  assert.equal(roadbookDocument(split, editionId).match(/<polyline /g).length, 2);
  report('Tronçons disjoints', { kmCarte: routeProfile(segments).distance.toFixed(2),
    kmRoadbook: route.stats.distance.toFixed(2), posteDansLeVideRetenu: route.stops.some(s => s.key === 'posts-p') });
});

test('Une acceptation ne réactive pas les missions des autres éditions', async () => {
  const seasons = fixture();
  seasons.editions.push({ id: 'winter', name: 'Hiver', year: 2027, season: 'winter', registration: 'open' });
  Object.assign(seasons.volunteers[0], { active: false, email: application.email });
  await isolated(seasons, async (db, post) => {
    const before = coverage(db.read().state, seasons.posts[0]);
    assert.equal((await post('applications', { ...application, firstName: 'Test', lastName: 'A', editionId: 'winter' })).status, 201);
    const [entry] = db.listApplications();
    assert.equal((await post('applications/review', { id: entry.id, decision: 'accepted', revision: 1 })).status, 200);
    const { state } = db.read();
    assert.equal(participates(state.volunteers[0], 'winter'), true);
    assert.equal(participates(state.volunteers[0], editionId), false);
    assert.equal(coverage(state, state.posts[0]).status, before.status);
    report('Acceptation en hiver', { actif: state.volunteers[0].active, eteAvant: before.status, eteApres: coverage(state, state.posts[0]).status });
  });
});

test('Restauration des exports privés compacts et des anciens fichiers indentés', async () => {
  // Intercepter le téléchargement en mémoire, puis remettre le fichier au formulaire.
  const large = seedState();
  for (const course of large.courses) {
    delete course.source;
    const coordinates = Array.from({ length: 20000 }, (_, i) =>
      [Number((1.123456 + i / 100000).toFixed(6)), 45.123456, 123.4]);
    course.geojson = { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } },
    ] };
  }
  validate(large);
  await isolated(seedState(), async (db, post, fetchLocal) => {
    const body = JSON.stringify(large);
    const result = await fetchLocal('./api/state', { method: 'PUT', body,
      headers: { 'Content-Type': 'application/json', 'If-Match': '1' } });
    assert.equal(result.status, 200);
    const repo = { user: { role: 'admin' }, revision: db.read().revision, migrate: validate,
      request: async (path, method, data) => {
        const response = method === 'POST' ? await post(path, data) : await fetchLocal('./api/' + path);
        assert.equal(response.status, 200);
        return response.json();
      } };
    const create = URL.createObjectURL, click = window.HTMLAnchorElement.prototype.click;
    let exported, screen;
    try {
      URL.createObjectURL = blob => { exported = blob; return create(blob); };
      window.HTMLAnchorElement.prototype.click = () => {};
      await act(async () => { screen = render(createElement(Backups, { repo, state: large, onReload: async () => {} })); });
      fireEvent.click(screen.getByText('Exporter les données privées'));
      const file = new File([exported], 'kelpost-prive.json', { type: 'application/json' });
      await act(async () => { fireEvent.change(screen.container.querySelector('input[type=file]'), { target: { files: [file] } }); });
      assert.ok(file.size <= 12 * 1024 * 1024);
      assert.equal(screen.queryByRole('alert'), null);
      await act(async () => { fireEvent.click(screen.getByText('Confirmer la restauration')); });
      assert.equal(db.read().revision, 3);
      const legacy = new File([JSON.stringify(large, null, 2)], 'ancien.json');
      assert.ok(legacy.size > 12 * 1024 * 1024);
      await act(async () => { fireEvent.change(screen.container.querySelector('input[type=file]'), { target: { files: [legacy] } }); });
      assert.ok(screen.getByText('Confirmer la restauration'));
      report('Aller-retour JSON', { enregistrementHTTP: result.status, octetsRequete: Buffer.byteLength(body),
        octetsExport: file.size, alerte: screen.queryByRole('alert')?.textContent });
    } finally {
      screen?.unmount();
      window.HTMLAnchorElement.prototype.click = click;
      URL.createObjectURL = create;
    }
  });
});

test('Origine manquante en production', async () => {
  const db = createStorage(':memory:', fixture());
  try {
    const env = { NODE_ENV: 'production', GAUBRE_ADMIN_PASSWORD_HASH: await hashPassword(randomUUID()) };
    const handler = createApi({ storage: () => db, env });
    const session = await handler(new Request('https://audit.test/api/session'), 'session');
    const result = await handler(new Request('https://audit.test/api/applications', { method: 'POST',
      headers: { Origin: 'https://audit.test', 'Content-Type': 'application/json' }, body: JSON.stringify(application) }), 'applications');
    assert.equal(session.status, 503);
    assert.equal(result.status, 403);
    report('Production simulée sans origine', { sessionHTTP: session.status, configured: (await session.json()).configured,
      candidatureHTTP: result.status });
  } finally { db.close(); }
});
