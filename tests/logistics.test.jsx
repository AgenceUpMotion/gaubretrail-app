import './dom-environment.mjs';
import React from 'react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import assert from 'node:assert/strict';
import test from 'node:test';
import { Logistics } from '../features/race/Views';
import { materialPlan } from '../features/race/model.mjs';
import { validate } from '../domain.js';
import { seedState } from './helpers.mjs';

function example() {
  const state = seedState();
  const editionId = state.editions[0].id;
  const post = state.posts.find((post) => post.editionId === editionId);
  post.equipmentNeeds = [{ typeId: 'barrier', quantity: 4 }];
  state.equipmentTypes.find((item) => item.id === 'barrier').availableQuantity = 3;
  return { state, post, editionId };
}

test('Livraisons et retours restent accessibles après modification des besoins', async (t) => {
  const original = globalThis.FormData;
  globalThis.FormData = window.FormData;
  t.after(() => {
    cleanup();
    globalThis.FormData = original;
  });
  let { state, post, editionId } = example();
  const commit = async (next) => {
    validate(next);
    state = structuredClone(next);
  };
  const page = () => <Logistics state={state} editionId={editionId} repo={{ state }} onSave={commit} />;
  const ui = render(page());
  const fill = (label, value) => fireEvent.change(ui.getByLabelText(label), { target: { value } });
  const save = () =>
    fireEvent.click(ui.getByRole('button', { name: 'Enregistrer la livraison / le retour' }));
  const delivery = () => state.raceOperations?.[editionId]?.logistics?.[post.id];
  assert.equal(materialPlan(state, editionId).materials[0].missing, 1);
  fill('Responsable du transport', 'Alice');
  fill('Livré : Barrière', '3');
  fill('Retourné : Barrière', '4');
  save();
  assert.match(ui.getByRole('alert').textContent, /dépasse/);
  assert.equal(delivery(), undefined);
  fill('Retourné : Barrière', '1');
  save();
  await waitFor(() => assert.equal(delivery()?.driver, 'Alice'));
  state.posts.find((item) => item.id === post.id).equipmentNeeds = [];
  ui.rerender(page());
  assert.equal(ui.getByLabelText('Livré : Barrière').value, '3');
  assert.equal(ui.getByLabelText('Retourné : Barrière').value, '1');
  assert.equal(materialPlan(state, editionId).materials.length, 0);
  assert.equal(materialPlan(state, state.editions[1].id).stops.length, 0);
  fill('Retourné : Barrière', '3');
  save();
  await waitFor(() => assert.equal(delivery().items[0].returned, 3));
});

test('Les fermetures après minuit sont triées sur la date de fin', () => {
  const { state, post, editionId } = example();
  Object.assign(post, { date: '2026-07-12', endDate: '2026-07-13', end: '01:00' });
  state.posts.push({ ...post, id: 'evening', endDate: '', end: '23:00' });
  const plan = materialPlan(state, editionId);
  assert.deepEqual(
    plan.stops.map((stop) => stop.post.id),
    ['evening', post.id],
  );
  assert.equal(plan.materials[0].needed, 8);
});
