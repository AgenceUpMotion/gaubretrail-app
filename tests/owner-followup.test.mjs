import test from 'node:test';
import assert from 'node:assert/strict';
import { seedState } from './helpers.mjs';
import { migrate, validate } from '../domain.js';
import { createStorage } from '../server/state-storage.mjs';
import { terrainParcels } from '../lib/terrain-work.mjs';
import { mapSearch } from '../map/search.mjs';
import { prepareContactImport, exportContacts } from '../contacts.js';
import { ownerForEdition, updateFollowUp } from '../lib/owner-followup.mjs';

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

test('La migration regroupe les fiches cadastrales et préserve les anciens renseignements et parcours', t => {
  const state = seedState();
  const [a, b] = state.editions;
  a.date = '2026-06-01';
  b.date = '2026-12-01';
  const course = id => state.courses.find(c => c.editionId === id).id;
  state.owners = [{ id: 'first', lastName: 'Martin' }, { id: 'second', lastName: 'Dupré' }];
  updateFollowUp(state.owners[0], a.id, {agreementStatus:'approved'});
  const geometry = { type: 'Polygon', coordinates: [[[1,45],[1,46],[2,46],[1,45]]] };
  state.parcels = [
    { id: 'old', editionId: a.id, ownerId: 'first', cadastralId: 'AB002', geometry, notes: 'Portail', courseIds: [course(a.id)] },
    { id: 'latest', editionId: b.id, ownerId: 'second', cadastralId: ' ab002 ', geometry, notes: 'Clôture', courseIds: [course(b.id)] },
    { id: 'drawing', editionId: a.id, ownerId: 'second', geometry },
    { id: 'drawing-copy', editionId: b.id, ownerId: 'second', geometry },
  ];
  const migrated = migrate(state, seedState());
  assert.equal(state.parcels.length, 4);
  assert.equal(migrated.parcels.length, 2);
  const [parcel] = migrated.parcels;
  assert.equal(parcel.ownerId, 'second');
  assert.equal(parcel.history[0].ownerId, 'first');
  assert.equal(parcel.history[0].notes, 'Portail');
  assert.equal(parcel.notes, 'Clôture');
  assert.deepEqual(parcel.editionDetails[a.id].courseIds, [course(a.id)]);
  assert.deepEqual(parcel.editionDetails[b.id].courseIds, [course(b.id)]);
  assert.deepEqual(migrated.owners, state.owners);
  assert.deepEqual(migrate(migrated, seedState()), migrated);
  const db = createStorage(':memory:', state);
  t.after(() => db.close());
  const snapshot = db.read();
  assert.deepEqual(snapshot.state, migrated);
  db.save(snapshot.state, snapshot.revision);
  assert.deepEqual(db.read().state, snapshot.state);
  const details = parcel.editionDetails[a.id];
  details.excluded = true;
  assert.equal(terrainParcels(migrated,a.id).length, 1);
  assert.equal(terrainParcels(migrated,b.id).length, 2);
  assert.equal(mapSearch(migrated,a.id,'AB002').length, 0);
  assert.equal(mapSearch(migrated,b.id,'AB002').length, 1);
  details.courseIds = [course(b.id)];
  assert.throws(() => validate(migrated), /parcours de la parcelle/);
});

test('Un refus de passage est propre à son édition', () => {
  const state = seedState();
  const [a,b] = state.editions.map(e=>e.id);
  const owner = {id:'o',lastName:'Dupont'};
  state.owners=[owner];
  updateFollowUp(owner,a,{agreementStatus:'refused'});
  assert.doesNotThrow(()=>validate(state));
  assert.equal(ownerForEdition(owner,a).agreementStatus,'refused');
  assert.equal(ownerForEdition(owner,b).agreementStatus,'to_contact');
});
