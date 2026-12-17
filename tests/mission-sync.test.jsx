import './dom-environment.mjs';
import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import assert from 'node:assert/strict';
import test from 'node:test';
import MyMission from '../features/portal/MyMission';

function mission(revision, status = 'expected') {
  return {
    revision,
    expires: Date.now() + 3600000,
    editionName: 'Été',
    editionId: 'edition',
    status: 'assigned',
    state: {
      volunteers: [{ id: 'v', firstName: 'Alice', lastName: 'Test' }],
      posts: [{ id: 'p', number: '1', name: 'Carrefour' }],
      assignments: [{ id: 'a', postId: 'p', status }],
    },
  };
}

test('Une confirmation interrompt la lecture automatique et une réponse tardive ne la remplace pas', async (t) => {
  t.after(cleanup);
  const old = Object.getOwnPropertyDescriptor(document, 'hidden');
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  t.after(() => {
    if (old) Object.defineProperty(document, 'hidden', old);
    else delete document.hidden;
  });
  let pending,
    signal,
    reads = 0;
  const writes = [];
  const repo = {
    async personal(data, controller) {
      if (data) {
        writes.push(data);
        return mission(2, 'confirmed');
      }
      if (++reads === 1) return mission(1);
      signal = controller;
      return new Promise((resolve) => {
        pending = resolve;
      });
    },
  };
  const page = render(<MyMission repo={repo} />);
  fireEvent.click(await page.findByText('Mes missions'));
  fireEvent(window, new Event('online'));
  assert.ok(pending);
  fireEvent.click(page.getByText('Je confirme'));
  await page.findByText('Participation confirmée');
  assert.equal(signal.aborted, true);
  await act(async () => pending(mission(1)));
  assert.deepEqual(writes, [{ assignmentId: 'a', status: 'confirmed', revision: 1 }]);
  assert.ok(page.getByText('Participation confirmée'));
});

test('Un conflit recharge la mission sans renvoyer le message ni effacer le brouillon', async (t) => {
  t.after(cleanup);
  let reads = 0;
  const writes = [];
  const repo = {
    async personal(data) {
      if (!data) return mission(++reads);
      writes.push(data);
      if (writes.length === 1) throw Object.assign(Error('Conflit'), { status: 409 });
      return mission(3);
    },
  };
  const page = render(<MyMission repo={repo} />);
  fireEvent.click(await page.findByText('Messages'));
  fireEvent.click(page.getByText('Écrire au PC'));
  const box = page.getByLabelText('Votre message');
  fireEvent.change(box, { target: { value: 'Besoin de renfort' } });
  fireEvent.click(page.getByText('Envoyer'));
  assert.match((await page.findByRole('alert')).textContent, /Fiche actualisée/);
  assert.equal(writes.length, 1);
  assert.equal(box.value, 'Besoin de renfort');
  fireEvent.click(page.getByText('Envoyer'));
  await waitFor(() => assert.ok(!page.queryByLabelText('Votre message')));
  assert.deepEqual(
    writes.map((item) => item.revision),
    [1, 2],
  );
});
