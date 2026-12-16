import './dom-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { act, fireEvent } from '@testing-library/react';
import { startPortal } from '../portal.js';
import { publicState } from '../server/public-state.mjs';
import { seedState, testTrace } from './helpers.mjs';
import { applyBranding, applySeasonTheme, mountColorScheme } from '../theme.js';

test('Public portal requires a private link and never opens the organizer map', async () => {
  history.replaceState(null, '', '/?map=1');
  localStorage.clear();
  const state = seedState();
  state.settings.eventName = 'Les foulées du lac';
  state.settings.association = { name: 'Club du lac', contact: 'club@example.org' };
  const [summer, winter] = state.editions;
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
    fireEvent.change(document.getElementById('publicEdition'), { target: { value: winter.id } });
    assert.equal(document.getElementById('publicEdition').value,winter.id);
  } finally {
    await act(async () => portal?.dispose());
    globalThis.fetch = originalFetch;
    style.remove();
    document.body.replaceChildren();
    localStorage.clear();
  }
});

test('Opening the organizer map loads a protected trace and frames the visible courses', async () => {
  history.replaceState(null, '', '/?admin=1&map=1&edition=summer-2026');
  const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
  document.body.innerHTML = markup;
  const container = document.getElementById('map');
  Object.defineProperty(container, 'clientHeight', { value: 500 });
  const canvas = document.createElement('canvas');
  const sources = new Map(), layers = new Map(), fits = [];
  const map = {
    getContainer: () => container,
    getCanvas: () => canvas,
    getSource: id => sources.get(id),
    addSource: id => sources.set(id, { setData() {} }),
    removeSource: id => sources.delete(id),
    getLayer: id => layers.get(id),
    addLayer: layer => layers.set(layer.id, layer),
    removeLayer: id => layers.delete(id),
    fitBounds: (bounds, options) => fits.push({ bounds, options }),
    moveLayer() {}, on() {}, off() {}, resize() {}, remove() {},
  };
  const state = seedState();
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.innerWidth = window.innerWidth;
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
    assert.equal(document.getElementById('mapLoadNotice')?.textContent, undefined);
    assert.equal(fits.length, 1);
    assert.equal(fits[0].options.padding.bottom, 160);
    assert.ok(layers.has('org-course-summer-42'));
    assert.ok(layers.has('org-course-summer-42-markers-symbols'));
    assert.ok(layers.has('gt-post-icons'));
    assert.ok(calls.includes('./api/course-trace?editionId=summer-2026&courseId=summer-42'));
  } finally {
    await act(async () => portal?.dispose());
    globalThis.fetch = originalFetch;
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
