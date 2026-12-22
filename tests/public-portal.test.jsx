import './dom-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react';
import MapWorkspace from '../components/MapWorkspace';
import { startPortal } from '../portal.js';
import { PublicPortal, VolunteerStart } from '../features/portal/PublicPortal';
import { ClubSettings } from '../features/organization/Club';
import { createStateStore } from '../lib/state-store.mjs';
import { validate } from '../domain.js';
import { publicState } from '../server/public-state.mjs';
import { applicationPayload } from '../server/applications.mjs';
import { seedState, testTrace } from './helpers.mjs';
import { applyBranding, applySeasonTheme, mountColorScheme } from '../theme.js';

test('The volunteer launch screen links to saved associations without requiring a private token again', () => {
  history.replaceState(null, '', '/?benevole=1');
  const screen = render(<VolunteerStart repo={{ associations: ['', 'club-test', 'club-other'] }}/>);
  try {
    const choices = within(screen.getByRole('region', { name: 'Associations mémorisées' }));
    assert.equal(choices.getByRole('link', {name:'Association principale'}).getAttribute('href'), '/?benevole=1&profil=principal');
    assert.equal(choices.getByRole('link', {name:'club-test'}).getAttribute('href'), '/?benevole=1&association=club-test');
    assert.equal(choices.getByRole('link', {name:'club-other'}).getAttribute('href'), '/?benevole=1&association=club-other');
    assert.ok(screen.getByLabelText('Votre lien privé'));
  } finally { screen.unmount(); history.replaceState(null, '', '/'); }
});

test('Public portal requires a private link and never opens the organizer map', async () => {
  history.replaceState(null, '', '/?map=1');
  localStorage.clear();
  const state = seedState();
  state.settings.eventName = 'Les foulées du lac';
  state.settings.association = { name: 'Club du lac', contact: 'club@example.org' };
  const [summer] = state.editions;
  state.volunteers = [
    { id: 'visible', firstName: 'René', lastName: 'Dupont', active: true, publicVisible: true },
    { id: 'private', firstName: 'Secret', lastName: 'Dupont', active: true, publicVisible: false },
  ];
  state.posts = [{ id: 'post', editionId: summer.id, number: '1', name: 'Parking', publicVisible: true }];
  state.assignments = state.volunteers.map(v => ({ id: v.id, volunteerId: v.id, postId: 'post', editionId: summer.id, date: '2026-06-01', start: '08:00', end: '10:00' }));
  const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
  const style = document.createElement('style');
  style.textContent = readFileSync(new URL('../app/next.css', import.meta.url), 'utf8');
  document.head.append(style);
  document.body.className = '';
  document.body.innerHTML = `<div id="next-app-shell">${markup}</div>`;
  const originalFetch = globalThis.fetch;
  let mapLoads = 0;
  globalThis.fetch = async url => {
    if (url === './api/session') return Response.json({ admin: true, configured: true, capabilities: ['state'] });
    if (url === './api/public') return Response.json({ state: publicState(state), revision: 1 });
    throw Error(`Unexpected fetch: ${url}`);
  };
  let portal;
  try {
    await act(async () => { portal = await startPortal({ loadMap: () => { mapLoads++; throw Error('Unexpected map load'); } }); });
    assert.equal(mapLoads, 0);
    assert.equal(document.title, 'Les foulées du lac · Kelpost');
    assert.match(document.querySelector('.portal-brand').textContent, /Kelpost/);
    assert.match(document.querySelector('.public-hero h1').textContent, /Le bon bénévole/);
    assert.match(document.querySelector('.public-hero p').textContent, /Les foulées du lac/);
    assert.equal(document.getElementById('portal').hidden, false);
    assert.equal(window.getComputedStyle(document.querySelector('.workspace')).display, 'none');
    assert.equal(window.getComputedStyle(document.querySelector('.topbar')).display, 'none');
    assert.equal(portal.showMap, undefined);
    assert.ok(document.getElementById('portalPrivateLink'));
    assert.equal(document.getElementById('publicMapButton'),null);
    assert.doesNotMatch(document.getElementById('portal').textContent,/Dupont|Parking/);
    assert.equal(document.getElementById('publicEdition'), null);
    assert.doesNotMatch(document.getElementById('portal').textContent, /Mon édition/);
  } finally {
    await act(async () => portal?.dispose());
    globalThis.fetch = originalFetch;
    style.remove();
    document.body.replaceChildren();
    localStorage.clear();
  }
});

test('Organizers can save and copy a unique public link for the selected edition', async t => {
  const state = seedState();
  const [summer, winter] = state.editions;
  let saved, copied;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async url => { copied = url; } } });
  t.after(() => { delete navigator.clipboard; });
  const props = { editionId: winter.id, onSave: async next => { validate(next); saved = next; } };
  const view = render(<ClubSettings state={state} {...props}/>);
  t.after(() => view.unmount());
  const slug = view.getByLabelText(/Nom du lien bénévole/);
  assert.equal(view.getByLabelText('Lien public de l’édition').value, location.origin+'/?edition='+winter.id);
  for (const invalid of [summer.id, 'hiver/3']) {
    fireEvent.change(slug, {target:{value:invalid}});
    fireEvent.submit(slug.form);
    await view.findByRole('alert');
    assert.equal(saved, undefined);
  }
  fireEvent.change(slug, {target:{value:'hiver-3'}});
  await act(async () => fireEvent.submit(slug.form));
  assert.equal(saved.editions[0].publicSlug, undefined);
  assert.equal(saved.editions[1].publicSlug, 'hiver-3');
  view.rerender(<ClubSettings state={saved} {...props}/>);
  await act(async () => fireEvent.click(view.getByRole('button', {name:'Copier le lien bénévole'})));
  assert.equal(copied, location.origin+'/?edition=hiver-3');
  assert.equal(view.getByRole('link', {name:/Ouvrir le portail/}).href, copied);
  saved.editions[0].publicSlug = 'hiver-3';
  assert.throws(() => validate(saved), /déjà utilisé/);
});

test('Mon événement personnalise les missions sans modifier les anciens souhaits', async t => {
  const state = seedState(), editionId = state.editions[0].id;
  state.volunteers = [{ id: 'a', firstName: 'Alex', lastName: 'Durand', participations: { [editionId]: { missionTypes: ['Parking'] } } }];
  let saved;
  const view = render(<ClubSettings {...{state, editionId}} onSave={async next => { validate(next); saved = next; }}/>);
  t.after(() => view.unmount());
  fireEvent.click(view.getByRole('button', {name:'Retirer la mission Parking'}));
  fireEvent.click(view.getByRole('button', {name:'+ Ajouter une mission'}));
  fireEvent.change(view.getByLabelText('Nom de la mission'), {target:{value:'Navette'}});
  fireEvent.click(view.getByRole('button', {name:'Ajouter'}));
  assert.equal(saved, undefined);
  await act(async () => fireEvent.click(view.getByRole('button', {name:'Enregistrer'})));
  assert.deepEqual(saved.volunteers, state.volunteers);
  const request = {firstName:'Sam', lastName:'Martin', email:'sam@example.test', editionId, consent:true};
  assert.throws(() => applicationPayload({...request, preferredMissionTypes:['Parking']}, saved), /missions invalide/);
  assert.deepEqual(applicationPayload({...request, preferredMissionTypes:['Navette']}, saved).missionTypes, ['Navette']);
  const store = createStateStore(publicState(saved), async () => {});
  const portal = render(<PublicPortal repo={{store, state:store.getSnapshot(), capabilities:['applications']}}/>);
  t.after(() => portal.unmount());
  fireEvent.click(portal.getByRole('button', {name:/Devenir bénévole/}));
  const form = within(portal.getByRole('dialog'));
  assert.ok(form.getByLabelText('Navette'));
  assert.equal(form.queryByLabelText('Parking'), null);
  assert.equal(form.queryByText('+ Ajouter une mission'), null);
  for (const invalid of [['A','a'], [null], ['  '], ['a'.repeat(101)], 'Bar']) {
    assert.throws(() => validate({...state, settings:{signupMissionTypes:invalid}}), /mission/i);
  }
});

test('Edition links bind applications to the selected edition and never fall back to another one', async t => {
  const state = seedState();
  const [summer, winter] = state.editions;
  winter.publicSlug = 'hiver-3';
  localStorage.setItem('gaubretrail-edition', summer.id);
  t.after(() => { history.replaceState(null, '', '/'); localStorage.clear(); });
  let submitted;
  function visit(path) {
    history.replaceState(null, '', path);
    const store = createStateStore(publicState(state), async () => {});
    const repo = {store, state:store.getSnapshot(), capabilities:['applications'],
      request: async (route, method, data) => { submitted = data; }};
    return render(<PublicPortal repo={repo}/>);
  }
  for (const key of [winter.publicSlug, winter.id]) {
    const view = visit('/?edition='+key);
    try {
      assert.equal(document.documentElement.dataset.season, 'winter');
      assert.equal(view.getByRole('link',{name:'Espace bénévoles'}).search, '?edition=hiver-3');
      fireEvent.click(view.getByRole('button',{name:/Devenir bénévole/}));
      const dialog = within(view.getByRole('dialog'));
      assert.equal(dialog.queryByRole('combobox',{name:'Édition'}), null);
      assert.ok(dialog.getByText(winter.name));
      submitted = null;
      await act(async () => fireEvent.submit(dialog.getByText('Envoyer ma candidature').form));
      assert.equal(submitted.editionId, winter.id);
    } finally { view.unmount(); }
  }
  const home = visit('/');
  fireEvent.click(home.getByRole('button',{name:/Devenir bénévole/}));
  assert.equal(home.getByRole('combobox',{name:'Édition'}).options.length, 2);
  home.unmount();
  for (const [key, registration, message] of [
    ['unknown', 'open', /Édition introuvable/],
    ['hiver-3', 'disabled', /Édition introuvable/],
    ['hiver-3', 'draft', /Édition introuvable/],
    ['hiver-3', 'closed', /Inscriptions fermées/],
  ]) {
    winter.registration = registration;
    const view = visit('/?edition='+key);
    try {
      assert.ok(view.getByText(message));
      assert.equal(view.queryByRole('button',{name:/Devenir bénévole/}), null);
      assert.ok(view.getByLabelText('Votre lien privé'));
    } finally { view.unmount(); }
  }
  winter.registration = 'disabled';
  const one = visit('/');
  fireEvent.click(one.getByRole('button',{name:/Devenir bénévole/}));
  assert.ok(within(one.getByRole('dialog')).getByText(summer.name));
  assert.equal(one.queryByText(winter.name), null);
  one.unmount();
  summer.registration = 'disabled';
  const none = visit('/');
  assert.ok(none.getByText(/inscriptions sont fermées/));
  assert.equal(none.queryByRole('button',{name:/Devenir bénévole/}), null);
  assert.ok(none.getByLabelText('Votre lien privé'));
  none.unmount();
  summer.registration = 'draft';
  assert.deepEqual(publicState(state).editions, []);
});

test('The protected map focuses post previews and searches operational points and owners', async () => {
  history.replaceState(null, '', '/?admin=1&edition=summer-2026');
  const workspace = render(<div id="next-app-shell"><MapWorkspace /></div>);
  const container = document.getElementById('map');
  Object.defineProperty(container, 'clientHeight', { value: 500 });
  const canvas = document.createElement('canvas');
  const sources = new Map(), layers = new Map(), camera = [];
  const map = {
    getContainer: () => container,
    getCanvas: () => canvas,
    getSource: id => sources.get(id),
    addSource: (id, { data }) => sources.set(id, { data, setData(value) { this.data = value; } }),
    removeSource: id => sources.delete(id),
    getLayer: id => layers.get(id),
    addLayer: layer => layers.set(layer.id, layer),
    removeLayer: id => layers.delete(id),
    fitBounds: (bounds, options) => camera.push({ bounds, options }),
    easeTo: options => camera.push({ options }),
    flyTo: options => camera.push({ options }),
    moveLayer() {}, on() {}, off() {}, resize() {}, remove() {}, stop() {},
  };
  const state = seedState();
  const post = { id: 'preview', editionId: 'summer-2026', number: '101', name: 'Carrefour des bénévoles', lat: 45.01, lng: 1.01, required: 2, courseIds: ['summer-42'] };
  const empty = { ...post, id: 'empty', number: '102', name: 'Sortie du bois', date: '2026-06-14', start: '08:00', end: '10:00', lng: 1.012 };
  const unpositioned = { ...empty, id: 'unpositioned', number: '103', name: 'Poste à placer', lat: undefined, lng: undefined };
  state.posts.push(post, empty, unpositioned);
  const volunteer = { id: 'search-volunteer', firstName: 'Élodie', lastName: 'Martin' };
  state.volunteers.push(volunteer);
  for (const [index, assignedPost] of [post, post, empty].entries()) {
    state.assignments.push({ id: `search-assignment-${index}`, editionId: post.editionId, volunteerId: volunteer.id,
      postId: assignedPost.id, date: '2026-06-14', start: '08:00', end: '09:00' });
  }
  state.assignments.push({ id: 'search-proposal', editionId: post.editionId, volunteerId: volunteer.id,
    postId: unpositioned.id, status: 'proposed' });
  const aid = { id: 'search-aid', editionId: post.editionId, number: '73', name: 'Fontaine du bois', lat: 45.03, lng: 1.03, visible: false };
  state.aidStations.push(aid);
  state.providers.push({ id: 'search-photo', typeId: 'photographer', company: 'Studio des Pins', editionDetails: { [post.editionId]: { active: true, mapPoints: [
    { name: 'Lisière', lat: 45.04, lng: 1.04 }, { name: 'Étang', lat: 45.05, lng: 1.05 },
  ] } } });
  state.owners.push({ id: 'search-owner', firstName: 'André', lastName: 'Rivière' }, { id: 'other-owner', name: 'Autre contact' });
  const ring = [[1.05, 45.045], [1.052, 45.045], [1.052, 45.048], [1.05, 45.045]];
  state.parcels.push(
    { id: 'search-parcel-1', editionId: post.editionId, ownerId: 'search-owner', geometry: { type: 'Polygon', coordinates: [ring] } },
    { id: 'search-parcel-2', editionId: post.editionId, ownerId: 'search-owner', geometry: { type: 'MultiPolygon', coordinates: [[ring.map(([lng, lat]) => [lng + 0.02, lat])]] } },
    { id: 'other-parcel', editionId: post.editionId, ownerId: 'other-owner', geometry: { type: 'Polygon', coordinates: [ring] } },
    { id: 'older-parcel', editionId: 'winter-2026', ownerId: 'search-owner', geometry: { type: 'Polygon', coordinates: [ring] } },
  );
  const suggestion = {
    ...post, id: 'street', status: 'pending', type: 'Croisement', category: 'Sécurité', priority: 'Haute', confidence: 'Forte',
    evidence: [{ type: 'Croisement', branches: 3, place: 'Chemin de l’Étang', source: 'OpenStreetMap', fact: 'Intersection', check: 'Visibilité', confidence: 'Forte' }],
    passages: [], overlaps: [], slots: [],
  };
  state.routeSuggestions = [suggestion, { ...suggestion, id: 'other-edition', editionId: 'winter-2026', evidence: [{ ...suggestion.evidence[0], place: 'Autre rue' }] }];
  const calls = [];
  const originalFetch = globalThis.fetch;
  const originalFrame = globalThis.requestAnimationFrame;
  const originalMatchMedia = window.matchMedia;
  globalThis.innerWidth = window.innerWidth;
  globalThis.requestAnimationFrame = callback => setTimeout(callback, 0);
  globalThis.fetch = async url => {
    if (url === './api/session') return Response.json({ configured: true, admin: true, user: { role: 'organizer' } });
    if (url === './api/state') return Response.json({ state, revision: 1 });
    if (url === './data/forms.json') {
      return Response.json(JSON.parse(readFileSync(new URL(`../${url.slice(2)}`, import.meta.url), 'utf8')));
    }
    if (url.startsWith('./api/course-trace?')) { calls.push(url);return Response.json(testTrace()); }
    throw Error(`Unexpected fetch: ${url}`);
  };
  let portal;
  try {
    await act(async () => {
      portal = await startPortal({ loadMap: async () => ({ map, connectOrganization() {} }) });
    });
    assert.equal(camera.length, 0);
    await act(async () => document.querySelector('#overview-sidebar [data-nav="posts"]').click());
    const content = within(document.getElementById('orgContent'));
    const card = content.getByRole('heading', { name: post.name }).closest('article');
    const emptyCard = content.getByRole('heading', { name: empty.name }).closest('article');
    const unpositionedCard = content.getByRole('heading', { name: unpositioned.name }).closest('article');
    assert.equal(card.querySelector('.kp-road-name').textContent, 'Chemin de l’Étang');
    assert.match(card.querySelector('.reference-post-map-pin').src, /post-review\.svg$/);
    assert.match(emptyCard.querySelector('.reference-post-map-pin').src, /post-empty\.svg$/);
    assert.match(unpositionedCard.textContent, /Coordonnées à renseigner/);
    assert.equal(unpositionedCard.querySelector('[data-post-map]'), null);
    assert.ok(card.querySelector('img[loading="lazy"][src^="https://tile.openstreetmap.org/16/"]'));
    fireEvent.input(content.getByRole('searchbox'), { target: { value: 'chemin de l’etang' } });
    assert.equal(document.querySelectorAll('.reference-post-card').length, 1);
    const preview = content.getByRole('button', { name: `Agrandir la carte de ${post.name}` });
    await act(async () => fireEvent.click(preview));
    await waitFor(() => assert.deepEqual(camera.at(-1)?.options.center, [post.lng, post.lat]));
    assert.equal(document.getElementById('mapLoadNotice')?.textContent, undefined);
    assert.equal(camera[0].options.padding.bottom, 160);
    assert.equal(camera.at(-1).options.zoom, 16);
    assert.match(document.getElementById('mapDetailPanel').textContent, /Carrefour des bénévoles/);
    assert.ok(layers.has('org-course-summer-42'));
    assert.ok(layers.has('org-course-summer-42-markers-symbols'));
    assert.ok(layers.has('gt-post-icons'));
    const features = sources.get('gt-posts').data.features;
    assert.equal(features.find(feature => feature.properties.id === post.id).properties.marker, 'kelpost-post-review');
    assert.equal(features.find(feature => feature.properties.id === empty.id).properties.marker, 'kelpost-post-empty');
    assert.ok(!features.some(feature => feature.properties.id === unpositioned.id));
    assert.ok(calls.includes('./api/course-trace?editionId=summer-2026&courseId=summer-42'));

    const search = document.getElementById('publicVolunteerSearch');
    const results = within(document.getElementById('publicVolunteerResults'));
    const detail = within(document.getElementById('mapDetailPanel'));
    const find = (value) => fireEvent.input(search, { target: { value } });
    const choose = (name) => act(async () => fireEvent.click(results.getByRole('button', { name })));
    const mobileSearch = document.getElementById('mobileSearch');
    window.matchMedia = query => ({ ...originalMatchMedia(query), matches: query === '(max-width: 800px)' });
    Object.defineProperty(document.getElementById('mapDetailPanel'), 'offsetTop', { value: 160 });
    document.getElementById('staffToggle').checked = false;
    fireEvent.click(mobileSearch);
    assert.equal(mobileSearch.getAttribute('aria-expanded'), 'true');
    assert.equal(document.activeElement, search);
    find('martin elodie');
    assert.equal(results.getAllByRole('button').length, 2);
    await choose(/Élodie Martin.*Poste 101/);
    assert.equal(camera.at(-1).options.zoom, 17);
    assert.deepEqual(camera.at(-1).options.center, [post.lng, post.lat]);
    assert.deepEqual(camera.at(-1).options.offset, [0, -170]);
    assert.equal(document.activeElement, detail.getByRole('button', { name: 'Fermer' }));
    assert.ok(document.getElementById('staffToggle').checked);
    assert.equal(mobileSearch.getAttribute('aria-expanded'), 'false');
    assert.equal(document.getElementById('missionDialog').open, false);
    assert.ok(detail.getByRole('heading', { name: 'Affectation de Élodie Martin' }));

    window.matchMedia = originalMatchMedia;
    find('103');
    assert.ok(results.getByRole('button', { name: /Poste à placer.*Sans position/ }).disabled);
    find('102');
    await act(async () => fireEvent.keyDown(search, { key: 'Enter' }));
    assert.deepEqual(camera.at(-1).options.center, [empty.lng, empty.lat]);
    assert.deepEqual(camera.at(-1).options.offset, [-170, 0]);

    find('ravito 73');
    await choose(/Fontaine du bois/);
    assert.deepEqual(camera.at(-1).options.center, [aid.lng, aid.lat]);
    assert.ok(sources.get('gt-aid-stations').data.features.some(({ properties }) => properties.id === aid.id));

    document.getElementById('photographersToggle').checked = false;
    find('photographe etang');
    await choose(/Studio des Pins/);
    assert.deepEqual(camera.at(-1).bounds, [[1.04, 45.04], [1.05, 45.05]]);
    assert.ok(document.getElementById('photographersToggle').checked);

    document.getElementById('ownersToggle').checked = false;
    find('andre riviere');
    await choose(/André Rivière.*2 parcelles/);
    assert.deepEqual(camera.at(-1).bounds, [[1.05, 45.045], [1.072, 45.048]]);
    const parcels = () => sources.get('org-parcels').data.features;
    assert.deepEqual(parcels().filter(({ properties }) => properties.selected).map(({ properties }) => properties.id), ['search-parcel-1', 'search-parcel-2']);
    assert.ok(parcels().find(({ properties }) => properties.id === 'other-parcel').properties.muted);
    await act(async () => fireEvent.click(detail.getByRole('button', { name: 'Fermer' })));
    assert.ok(parcels().every(({ properties }) => !properties.selected && !properties.muted));

    find('riviere');
    await choose(/André Rivière/);
    await act(async () => fireEvent.change(document.getElementById('editionSelect'), { target: { value: 'winter-2026' } }));
    assert.ok(parcels().every(({ properties }) => !properties.selected && !properties.muted));
    assert.equal(document.getElementById('mapDetailPanel').hidden, true);
    find('elodie martin');
    assert.match(document.getElementById('publicVolunteerResults').textContent, /Aucun résultat/);

    await act(async () => fireEvent.click(document.getElementById('managerButton')));
    const mapButton = within(document.getElementById('orgPageHeading')).getByRole('button', { name: 'Voir la carte' });
    await act(async () => fireEvent.click(mapButton));
    assert.equal(document.getElementById('organization').hidden, true);
  } finally {
    await act(async () => portal?.dispose());
    workspace.unmount();
    window.matchMedia = originalMatchMedia;
    globalThis.fetch = originalFetch;
    if (originalFrame) globalThis.requestAnimationFrame = originalFrame;
    else delete globalThis.requestAnimationFrame;
    delete globalThis.innerWidth;
    document.body.className = '';
    document.body.replaceChildren();
    localStorage.clear();
    history.replaceState(null, '', '/');
  }
});

test('The color scheme is keyboard-accessible and is preserved across editions and reloads',()=>{
  document.body.innerHTML='<button data-theme-toggle aria-label="Mode sombre">Mode sombre</button><img data-brand-logo alt="Kelpost">';
  localStorage.clear();
  let dispose=mountColorScheme(document);
  const control=document.querySelector('[data-theme-toggle]');
  try{
    assert.equal(control.getAttribute('aria-pressed'),'false');
    control.focus();
    assert.equal(document.activeElement,control);
    fireEvent.click(control);
    assert.equal(control.getAttribute('aria-pressed'),'true');
    assert.match(document.querySelector('img').src,/kelpost-logo-sombre\.svg$/);
    const logo='data:image/png;base64,iVBORw0KGgo=';
    applyBranding({branding:{primaryColor:'#123456',secondaryColor:'#123456',logo}});
    assert.equal(document.documentElement.style.getPropertyValue('--gt-yellow'),'#fcfe47');
    assert.equal(document.documentElement.style.getPropertyValue('--gt-magenta'),'#123456');
    assert.equal(document.documentElement.style.getPropertyValue('--gt-on-accent'),'#ffffff');
    assert.equal(document.querySelector('img').src,logo);
    applySeasonTheme('winter');
    assert.equal(document.documentElement.dataset.theme,'dark');
    dispose();dispose=mountColorScheme(document);
    assert.equal(document.documentElement.dataset.theme,'dark');
    fireEvent.click(control);
    assert.equal(control.getAttribute('aria-pressed'),'false');
    assert.equal(document.querySelector('img').src,logo);
  }finally{
    dispose();localStorage.clear();document.body.replaceChildren();delete document.documentElement.dataset.theme;
  }
});
