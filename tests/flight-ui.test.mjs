import { act } from 'react';
import './dom-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountFlight } from '../map/flight.mjs';
import { applyTerrainOptions } from '../map/terrain-controls.mjs';

test('Survol sur demande, fermeture pendant le chargement et retrait du dernier parcours', async () => {
  document.body.innerHTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(
    /<body[^>]*>([\s\S]*?)<\/body>/i,
  )[1];
  const get = (id) => document.getElementById(id);
  const courses = [{ id: 'rose', name: 'Boucle', color: '#fa65a5', source: 'test' }];
  const pending = [];
  const org = {
    visibleCourses: () => courses,
    flightStops: () => [],
    courseSegments: () => new Promise((resolve) => pending.push(resolve)),
  };
  const map = { on() {}, off() {}, getTerrain: () => null };
  const dispose = mountFlight(map, {}, org);
  try {
    assert.equal(get('flight').hidden, true);
    document.dispatchEvent(new Event('trail-courses'));
    assert.equal(pending.length, 0);
    act(() => get('flyOpen').click());
    assert.equal(get('flight').hidden, false);
    act(() => get('flyClose').click());
    assert.equal(get('flight').hidden, true);
    assert.equal(get('flyOpen').getAttribute('aria-expanded'), 'false');
    const segments = [
      [
        [0, 0, 10],
        [0.01, 0, 20],
      ],
    ];
    await act(async () => pending.shift()(segments));
    assert.equal(get('flyPlay').disabled, true);
    act(() => get('flyOpen').click());
    await act(async () => pending.shift()(segments));
    assert.equal(get('flyPlay').disabled, false);
    assert.equal(get('flight').style.getPropertyValue('--course-color'), '#fa65a5');
    act(() => {
      applyTerrainOptions({ relief: false });
      document.dispatchEvent(new Event('trail-courses'));
    });
    assert.ok(get('flight').hidden && get('flyOpen').hidden && get('courseBoard').disabled);
    assert.ok(!get('satelliteToggle').disabled);
    applyTerrainOptions({}, false);
    document.dispatchEvent(new Event('trail-courses'));
    assert.ok(!get('flyOpen').hidden && get('treesToggle').disabled && get('courseBoard').disabled);
    courses.length = 0;
    document.dispatchEvent(new Event('trail-courses'));
    assert.ok(get('flight').hidden && get('flyOpen').hidden);
  } finally {
    act(dispose);
  }
});
