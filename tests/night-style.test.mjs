import './dom-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountMapTheme } from '../map/night-style.mjs';

test('La carte suit le thème sans modifier les tracés et restaure le style de jour', async () => {
  const container = document.createElement('div');
  const root = document.documentElement;
  const dayWater = ['match', ['get', 'class'], 'lake', '#87cdef', '#bbddff'];
  const day = {
    background: { 'background-color': '#fff2d6' },
    water: { 'fill-color': dayWater },
    label_town: { 'text-color': '#405448' },
    'org-course-1': { 'line-color': '#fa65a5' },
    satellite: {},
  };
  const paint = structuredClone(day);
  let remove;
  const map = {
    getContainer: () => container,
    getPaintProperty: (id, key) => paint[id][key],
    setPaintProperty(id, key, value) {
      if (value === null) delete paint[id][key];
      else paint[id][key] = value;
    },
    once(event, callback) {
      assert.equal(event, 'remove');
      remove = callback;
    },
  };
  root.dataset.theme = 'dark';
  try {
    const register = mountMapTheme(map, [
      { id: 'background', type: 'background' },
      { id: 'water', type: 'fill' },
      { id: 'label_town', type: 'symbol', layout: { 'text-field': '{name}' } },
    ]);
    register('satellite', { 'raster-brightness-max': 0.65 });
    const night = structuredClone(paint);
    assert.notEqual(night.background['background-color'], day.background['background-color']);
    assert.notDeepEqual(night.water, day.water);
    assert.ok(night.label_town['text-halo-color']);
    assert.deepEqual(night['org-course-1'], day['org-course-1']);
    assert.equal(night.satellite['raster-brightness-max'], 0.65);

    container.dataset.courseBoard = 'true';
    await Promise.resolve();
    const darkBoard = paint.background['background-color'];
    root.dataset.theme = 'light';
    await Promise.resolve();
    assert.notEqual(paint.background['background-color'], darkBoard);
    delete container.dataset.courseBoard;
    await Promise.resolve();
    assert.deepEqual(paint, day);

    root.dataset.theme = 'dark';
    await Promise.resolve();
    assert.deepEqual(paint, night);
    remove();
    root.dataset.theme = 'light';
    await Promise.resolve();
    assert.deepEqual(paint, night);
  } finally {
    remove?.();
    delete root.dataset.theme;
  }
});
