import './dom-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { act, fireEvent, render } from '@testing-library/react';
import MapWorkspace from '../components/MapWorkspace';
import { initManagement } from '../management.jsx';
import { createMapHost } from '../map-host.js';
import { legacyState } from '../domain.js';
import { seedState } from './helpers.mjs';

test('Terrain drawer saves signs, escapes labels and advances marking status without mutating its input', () => {
  const workspace = render(<MapWorkspace />);
  const host = createMapHost();
  const state = seedState();
  const initialState = legacyState(state, state.editions[0].id);
  const edition = initialState.editions[initialState.activeEdition];
  edition.signs = [];
  edition.markingSections = [
    {
      id: 'one',
      name: 'Secteur 1',
      status: 'to_mark',
      coordinates: [
        [1, 2],
        [2, 3],
      ],
    },
  ];
  let tools, saved;
  const get = (id) => document.getElementById(id);
  try {
    act(() => {
      tools = initManagement({
        ...host,
        initialState,
        onSave: (next) => {
          saved = next.editions[next.activeEdition];
        },
      });
      tools.open();
    });
    assert.equal(get('managerDrawer').getAttribute('aria-hidden'), 'false');
    fireEvent.change(get('signLabel'), { target: { value: '<b>Virage</b>' } });
    fireEvent.submit(get('signForm'));
    assert.equal(saved.signs.length, 1);
    assert.equal(edition.signs.length, 0);
    assert.equal(get('signList').querySelector('strong').textContent, '<b>Virage</b>');
    assert.equal(get('signList').querySelector('b'), null);
    fireEvent.click(get('markingList').querySelector('[data-action="advance"]'));
    assert.equal(saved.markingSections[0].status, 'marked');
    assert.match(get('markingList').textContent, /Balisé/);
    act(() => tools.replaceState(initialState));
    assert.equal(get('signList').querySelector('article'), null);
    fireEvent.submit(get('brushForm'));
    assert.equal(get('drawingToolbar').hidden, false);
    assert.match(get('drawingHelp').textContent, /3 minimum/);
    fireEvent.click(get('cancelDrawing'));
    assert.equal(get('drawingToolbar').hidden, true);
    assert.equal(get('managerDrawer').getAttribute('aria-hidden'), 'false');
    fireEvent.click(get('closeManager'));
    assert.equal(get('managerDrawer').getAttribute('aria-hidden'), 'true');
  } finally {
    act(() => tools?.dispose());
    host.dispose();
    workspace.unmount();
  }
});

test('Mobile search follows the visible viewport while the keyboard is open and releases focus on close', () => {
  const workspace = render(<MapWorkspace />);
  const originalViewport = window.visualViewport;
  const viewport = new window.EventTarget();
  window.visualViewport = Object.assign(viewport, { height: 760, offsetTop: 0 });
  const sheet = document.getElementById('mobileMapSearch');
  const search = document.getElementById('publicVolunteerSearch');
  const availableHeight = () => sheet.style.getPropertyValue('--search-height');
  sheet.getBoundingClientRect = () => ({ top: 70 });
  try {
    fireEvent.click(document.getElementById('mobileSearch'));
    assert.equal(document.activeElement, search);
    assert.equal(availableHeight(), '690px');
    viewport.height = 380;
    viewport.dispatchEvent(new window.Event('resize'));
    assert.equal(availableHeight(), '310px');
    viewport.offsetTop = 20;
    viewport.dispatchEvent(new window.Event('scroll'));
    assert.equal(availableHeight(), '330px');
    fireEvent.click(document.getElementById('mobileMapScrim'));
    assert.notEqual(document.activeElement, search);
    viewport.height = 760;
    viewport.dispatchEvent(new window.Event('resize'));
    assert.equal(availableHeight(), '');
  } finally {
    workspace.unmount();
    window.visualViewport = originalViewport;
  }
});

test('React map panels switch focus, close on Escape and show a plan loading error', () => {
  const workspace = render(<MapWorkspace />);
  const get = (id) => document.getElementById(id);
  try {
    fireEvent.click(get('mobileOptions'));
    assert.equal(get('mobileOptions').getAttribute('aria-expanded'), 'true');
    assert.equal(document.activeElement, get('closeMapOptions'));
    fireEvent.click(get('mobileSearch'));
    assert.equal(get('mobileOptions').getAttribute('aria-expanded'), 'false');
    assert.equal(document.activeElement, get('publicVolunteerSearch'));
    fireEvent.keyDown(document, { key: 'Escape' });
    assert.ok(get('mobileMapScrim').hidden);
    fireEvent.click(get('planButton'));
    const dialog = get('planDialog'),
      image = dialog.querySelector('img');
    assert.ok(dialog.open);
    assert.equal(image.getAttribute('src'), './api/map-assets/arrival-plan');
    fireEvent.error(image);
    assert.ok(image.hidden);
    assert.equal(dialog.querySelector('[role="status"]').hidden, false);
    fireEvent.click(get('closePlan'));
    assert.equal(dialog.open, false);
  } finally {
    workspace.unmount();
  }
});
