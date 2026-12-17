import test from 'node:test';
import assert from 'node:assert/strict';
import { seedState } from './helpers.mjs';
import { validate } from '../domain.js';
import { prepareContactImport, exportContacts } from '../contacts.js';
import { ownerForEdition, parcelContactHistory, updateFollowUp } from '../lib/owner-followup.mjs';

test('CSV et JSON ne transfèrent pas les accords sur une autre édition', () => {
  const state = seedState();
  const [a, b] = state.editions.map((e) => e.id);
  const owner = { id: 'o', lastName: 'Dupont', email: 'old@example.test' };
  updateFollowUp(owner, b, { agreementStatus: 'pending' });
  state.owners = [owner];
  for (const format of ['csv', 'json']) {
    const text = exportContacts(
      [
        {
          id: 'o',
          lastName: 'Dupont',
          email: 'new@example.test',
          agreementStatus: 'approved',
          followUpEditionId: a,
        },
      ],
      'owners',
      format,
    );
    const read = (id) => prepareContactImport(text, 'owners.' + format, 'owners', state, id);
    const { next, warnings } = read(b);
    assert.equal(warnings.length, 1);
    assert.equal(next.owners[0].email, 'new@example.test');
    assert.equal(ownerForEdition(next.owners[0], b).agreementStatus, 'pending');
    const imported = read(a).next.owners[0];
    assert.equal(ownerForEdition(imported, a).agreementStatus, 'approved');
    assert.equal(ownerForEdition(imported, b).agreementStatus, 'pending');
    assert.equal(imported.agreementStatus, undefined);
  }
});
test('Les accords référencent des éditions et des référents existants', () => {
  const state = seedState();
  const id = state.editions[0].id;
  const owner = { id: 'o', lastName: 'Dupont' };
  state.owners = [owner];
  for (const [key, details] of [
    ['absent', {}],
    [id, { referentId: 'absent' }],
    [id, { agreementStatus: 'ok' }],
    [id, { thankedStatus: 'oui' }],
    [id, { lastName: 'autre' }],
  ]) {
    owner.editionDetails = { [key]: details };
    assert.throws(() => validate(state));
  }
});

test('La référence cadastrale propose uniquement des contacts connus des autres éditions du club', () => {
  const owners = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const state = {
    owners,
    editions: ['2024', '2025', '2026'].map((id) => ({ id, year: Number(id) })),
    parcels: [
      { editionId: '2025', ownerId: 'a', cadastralId: 'ABC' },
      { editionId: '2024', ownerId: 'a', cadastralId: 'ABC' },
      { editionId: '2024', ownerId: 'b', cadastralId: 'ABC' },
      { editionId: '2026', ownerId: 'c', cadastralId: 'ABC' },
      { editionId: '2025', ownerId: 'c' },
    ],
  };
  const history = parcelContactHistory(state, '2026');
  assert.deepEqual(
    history.get('ABC').map((entry) => entry.owner),
    owners.slice(0, 2),
  );
  assert.deepEqual(
    history.get('ABC').map((entry) => entry.edition.id),
    ['2025', '2024'],
  );
  assert.equal(history.has('DEF'), false);
  assert.equal(history.has(undefined), false);
});

test('Un refus de passage est propre à son édition', () => {
  const state = seedState();
  const [a, b] = state.editions.map((e) => e.id);
  const owner = { id: 'o', lastName: 'Dupont' };
  state.owners = [owner];
  updateFollowUp(owner, a, { agreementStatus: 'refused' });
  assert.doesNotThrow(() => validate(state));
  assert.equal(ownerForEdition(owner, a).agreementStatus, 'refused');
  assert.equal(ownerForEdition(owner, b).agreementStatus, 'to_contact');
});
