import './dom-environment.mjs';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React, { StrictMode } from 'react';
import VolunteersPage from '../features/volunteers/VolunteersPage.jsx';
import { mountVolunteers } from '../features/volunteers/mount.jsx';
import { createStateStore } from '../lib/state-store.mjs';
import { participates } from '../lib/participation.mjs';
import { publicData, signupMissions, validate } from '../domain.js';
import { applicationPayload } from '../server/applications.mjs';
import { postTypes } from '../features/organization/page-model.mjs';
import { seedState } from './helpers.mjs';

afterEach(cleanup);

function fixture() {
  const state = seedState();
  const editionId = state.editions[0].id;
  state.volunteers = [{ id: 'v', firstName: 'Élodie', lastName: 'Martin', active: true, editionIds: [editionId], email: 'elodie@example.test', history: [{ year: 2025, role: 'Accueil' }] }];
  let saved;
  const store = createStateStore(state, async next => { validate(next); saved = next; });
  const repository = { store, get state() { return store.getSnapshot(); } };
  return { repository, editionId, onSave: store.save, onReload: async () => {}, get saved() { return saved; } };
}

test('React form edits and saves, keeps search/focus and preserves history', async () => {
  const props = fixture();
  render(<StrictMode><VolunteersPage {...props}/></StrictMode>);
  const search = screen.getByRole('searchbox');
  search.focus();
  fireEvent.change(search, { target: { value: 'elodie' } });
  assert.equal(document.activeElement, search);
  fireEvent.click(screen.getByRole('button', { name: 'Modifier Martin Élodie' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Nom *'), { target: { value: 'Durand' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  await waitFor(() => assert.ok(!screen.queryByRole('dialog')));
  assert.equal(props.saved.volunteers[0].lastName, 'Durand');
  assert.deepEqual(props.saved.volunteers[0].history, [{ year: 2025, role: 'Accueil' }]);
  assert.equal(search.value, 'elodie');
  assert.ok(screen.getByRole('button', { name: 'Modifier Durand Élodie' }));
});

test('Volunteer profile edits availability and publication for the selected edition', async () => {
  const props = fixture();
  const { editionId } = props;
  const next = structuredClone(props.repository.state);
  const winter = next.editions[1].id;
  next.volunteers[0].editionIds.push(winter);
  next.volunteers[0].participations = { [winter]: { publicVisible: false, friend: { name: 'Camille' } } };
  await props.repository.store.save(next);
  render(<VolunteersPage {...props}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Modifier Martin Élodie' }));
  const form = within(screen.getByRole('dialog', { name: 'Modifier · Élodie Martin' }));
  const editionConsent = form.getByRole('checkbox', { name: /Accord de publication pour/ });
  assert.equal(editionConsent.disabled, true);
  fireEvent.click(form.getByRole('checkbox', { name: /autorise la publication/ }));
  assert.equal(editionConsent.checked, false);
  fireEvent.click(editionConsent);
  fireEvent.click(form.getByRole('button', { name: '+ Ajouter un créneau' }));
  fireEvent.change(form.getByLabelText('Date du créneau 1'), { target: { value: '2026-07-01' } });
  fireEvent.change(form.getByLabelText('Début du créneau 1'), { target: { value: '07:30' } });
  fireEvent.change(form.getByLabelText('Fin du créneau 1', { exact: true }), { target: { value: '10:00' } });
  fireEvent.change(form.getByLabelText('Nom du binôme'), { target: { value: 'Morgan' } });
  fireEvent.click(form.getByRole('button', { name: 'Enregistrer' }));
  await waitFor(() => assert.ok(!screen.queryByRole('dialog')));
  const saved = props.saved.volunteers[0];
  assert.equal(saved.publicVisible, true);
  assert.deepEqual(saved.participations[editionId], {
    publicVisible: true, availabilitySlots: [{ date: '2026-07-01', start: '07:30', end: '10:00' }], friend: { name: 'Morgan' },
  });
  assert.deepEqual(saved.participations[winter], next.volunteers[0].participations[winter]);
});

test('React create, status filter, toggle and edition switch use the shared snapshot', async () => {
  const props = fixture();
  const view = render(<VolunteersPage key={props.editionId} {...props}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter un bénévole' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Prénom *'), { target: { value: 'Paul' } });
  fireEvent.change(within(dialog).getByLabelText('Nom *'), { target: { value: 'Bernard' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  await waitFor(() => assert.ok(!screen.queryByRole('dialog')));
  assert.equal(props.repository.state.volunteers.length, 2);
  fireEvent.click(screen.getByLabelText('Autres actions de Bernard Paul'));
  fireEvent.click(screen.getByRole('button', { name: 'Désactiver Bernard Paul' }));
  await waitFor(() => assert.equal(props.repository.state.volunteers.find(v => v.firstName === 'Paul').active, false));
  fireEvent.change(screen.getByLabelText('Filtrer par statut'), { target: { value: 'inactive' } });
  assert.equal(screen.queryByRole('button', { name: 'Modifier Martin Élodie' }), null);
  assert.ok(screen.getByRole('button', { name: 'Modifier Bernard Paul' }));
  const winter = props.repository.state.editions[1].id;
  view.rerender(<VolunteersPage key={winter} {...props} editionId={winter}/>);
  assert.equal(screen.getByLabelText('Filtrer par statut').value, '');
  assert.equal(screen.queryByRole('button', { name: 'Modifier Bernard Paul' }), null);
});

test('La fiche ajoute une mission au formulaire public et au bénévole en un seul enregistrement', async () => {
  const props = fixture();
  render(<VolunteersPage {...props}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter un bénévole' }));
  const form = within(screen.getByRole('dialog'));
  fireEvent.change(form.getByLabelText('Prénom *'), { target: { value: 'Paul' } });
  fireEvent.change(form.getByLabelText('Nom *'), { target: { value: 'Bernard' } });
  fireEvent.click(form.getByLabelText('Parking'));
  const open = () => fireEvent.click(form.getByRole('button', { name: '+ Ajouter une mission' }));
  function add(value) {
    const dialog = within(screen.getByRole('dialog', { name: 'Ajouter une mission' }));
    fireEvent.change(dialog.getByLabelText('Nom de la mission'), { target: { value } });
    fireEvent.click(dialog.getByRole('button', { name: 'Ajouter' }));
  }
  open();
  add('  demontage  ');
  assert.match(screen.getByRole('alert').textContent, /existe déjà/);
  add('Essai');
  fireEvent.click(form.getByRole('button', { name: 'Annuler l’ajout de Essai' }));
  assert.equal(form.queryByLabelText('Essai'), null);
  open();
  add('  Accueil   VIP  ');
  assert.equal(form.getByLabelText('Accueil VIP').checked, true);
  assert.equal(props.saved, undefined);
  fireEvent.click(form.getByRole('button', { name: 'Enregistrer' }));
  await waitFor(() => assert.ok(!screen.queryByRole('dialog')));
  const state = props.saved;
  assert.deepEqual(state.volunteers.at(-1).participations[props.editionId].missionTypes, ['Parking', 'Accueil VIP']);
  assert.ok(postTypes(state.settings).includes('Accueil VIP'));
  assert.ok(signupMissions(publicData(state).settings).includes('Accueil VIP'));
  const request = { firstName: 'Ali', lastName: 'Martin', email: 'ali@example.test', consent: true,
    editionId: state.editions[1].id, preferredMissionTypes: ['Accueil VIP'] };
  assert.deepEqual(applicationPayload(request, state).missionTypes, ['Accueil VIP']);
  assert.throws(() => applicationPayload(request, seedState()), /missions invalide/);
});

test('Organization team stays visible across editions and new members have no edition link', async () => {
  const props = fixture();
  const next = structuredClone(props.repository.state);
  next.volunteers[0].organizationMember = true;
  const winter = next.editions[1].id;
  next.posts.push({ ...next.posts[0], id: 'winter-team-post', editionId: winter, courseIds: [] });
  next.assignments.push({ id: 'winter-team-assignment', editionId: winter, volunteerId: 'v', postId: 'winter-team-post', date: '2026-12-01' });
  await props.repository.store.save(next);
  const view = render(<VolunteersPage {...props} organizationOnly/>);
  assert.ok(screen.getByRole('button', { name: 'Modifier Martin Élodie' }));
  view.rerender(<VolunteersPage {...props} editionId={winter} organizationOnly/>);
  assert.ok(screen.getByRole('button', { name: 'Modifier Martin Élodie' }));
  assert.match(screen.getByText(/Équipe commune à toutes les éditions/).textContent, /Équipe commune/);
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter un membre' }));
  const dialog = screen.getByRole('dialog', { name: 'Ajouter un membre' });
  fireEvent.change(within(dialog).getByLabelText('Prénom *'), { target: { value: 'Paul' } });
  fireEvent.change(within(dialog).getByLabelText('Nom *'), { target: { value: 'Durand' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  await waitFor(() => assert.ok(!screen.queryByRole('dialog')));
  const member = props.repository.state.volunteers.find(volunteer => volunteer.firstName === 'Paul');
  assert.equal(member.organizationMember, true);
  assert.equal(member.editionIds, undefined);
  view.rerender(<VolunteersPage {...props} editionId={props.editionId} organizationOnly/>);
  assert.ok(screen.getByRole('button', { name: 'Modifier Durand Paul' }));
  fireEvent.click(screen.getByLabelText('Autres actions de Martin Élodie'));
  fireEvent.click(screen.getByRole('button', { name: 'Transférer vers les bénévoles Martin Élodie' }));
  await waitFor(() => assert.equal(props.repository.state.volunteers.find(volunteer => volunteer.id === 'v').organizationMember, false));
  assert.deepEqual(props.repository.state.volunteers.find(volunteer => volunteer.id === 'v').editionIds, [props.editionId, winter]);
  view.rerender(<VolunteersPage {...props} editionId={winter} organizationOnly={false}/>);
  assert.ok(screen.getByRole('button', { name: 'Modifier Martin Élodie' }));
});

test('Failed saves retain the open form and draft; linked volunteers cannot be deleted', async () => {
  const props = fixture();
  render(<VolunteersPage {...props} onSave={async () => { throw Error('Serveur indisponible'); }}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Modifier Martin Élodie' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Nom *'), { target: { value: 'Brouillon' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  await waitFor(() => assert.match(within(dialog).getByRole('alert').textContent, /Serveur indisponible/));
  assert.equal(within(dialog).getByLabelText('Nom *').value, 'Brouillon');
  assert.equal(props.repository.state.volunteers[0].lastName, 'Martin');
  cleanup();
  const linked = structuredClone(props.repository.state);
  linked.assignments.push({ id: 'a', editionId: props.editionId, volunteerId: 'v', postId: linked.posts.find(p => p.editionId === props.editionId).id, date: '2026-07-01' });
  await props.repository.store.save(linked);
  render(<VolunteersPage {...props}/>);
  fireEvent.click(screen.getByLabelText('Autres actions de Martin Élodie'));
  fireEvent.click(screen.getByRole('button', { name: 'Supprimer Martin Élodie' }));
  const confirmation = screen.getByRole('dialog');
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Supprimer', exact: true }));
  await waitFor(() => assert.match(within(confirmation).getByRole('alert').textContent, /Relation introuvable/));
  assert.equal(props.repository.state.volunteers.length, 1);
});

test('Bulk validation accepts visible pending volunteers in the current edition in one save', async () => {
  const props = fixture();
  const { editionId } = props;
  const next = structuredClone(props.repository.state);
  const winter = next.editions[1].id;
  next.volunteers.push(
    { id: 'legacy', firstName: 'Paul', lastName: 'Bernard', active: false, editionIds: [editionId, winter],
      applicationPending: true, applicationHistory: [{ editionId, availability: 'Dimanche' }], application: { editionId: winter } },
    { id: 'scoped', firstName: 'Léa', lastName: 'Petit', active: true, editionIds: [editionId],
      participations: { [editionId]: { status: 'pending', publicVisible: false, availability: 'Samedi' } } },
    { id: 'winter', firstName: 'Luc', lastName: 'Hiver', active: false, editionIds: [editionId, winter],
      applicationPending: true, application: { editionId: winter } },
  );
  await props.repository.store.save(next);
  let saves = 0;
  render(<VolunteersPage {...props} onSave={async state => { saves++; await props.onSave(state); }}/>);
  const all = screen.getByRole('checkbox', { name: 'Sélectionner tous les bénévoles affichés' });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Sélectionner Martin Élodie' }));
  assert.equal(all.indeterminate, true);
  fireEvent.change(screen.getByLabelText('Filtrer par statut'), { target: { value: 'pending' } });
  assert.equal(all.indeterminate, false);
  assert.equal(screen.getAllByRole('checkbox').length, 3);
  fireEvent.click(all);
  fireEvent.click(screen.getByRole('button', { name: 'Valider (2)' }));
  await waitFor(() => assert.ok(screen.getByText('2 inscriptions validées.')));
  const [, legacy, scoped, winterOnly] = props.repository.state.volunteers;
  assert.equal(saves, 1);
  assert.equal(participates(legacy, editionId), true);
  assert.equal(participates(legacy, winter), false);
  assert.equal(legacy.applicationReviews[editionId], 'accepted');
  assert.equal(legacy.participations[editionId].availability, 'Dimanche');
  assert.deepEqual(scoped.participations[editionId], { status: 'accepted', publicVisible: false, availability: 'Samedi' });
  assert.deepEqual(winterOnly, next.volunteers[3]);
  assert.equal(all.disabled, true);
});

test('Bulk deletion requires confirmation and leaves every fiche intact when one is linked', async () => {
  const props = fixture();
  const next = structuredClone(props.repository.state);
  next.volunteers.push(
    { id: 'other', firstName: 'Paul', lastName: 'Bernard', active: true, editionIds: [props.editionId] },
    { id: 'third', firstName: 'Léa', lastName: 'Petit', active: true, editionIds: [props.editionId] },
  );
  next.assignments.push({ id: 'a', editionId: props.editionId, volunteerId: 'v', postId: next.posts.find(p => p.editionId === props.editionId).id, date: '2026-07-01' });
  await props.repository.store.save(next);
  render(<VolunteersPage {...props}/>);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Sélectionner tous les bénévoles affichés' }));
  const remove = screen.getByRole('button', { name: 'Supprimer', exact: true });
  fireEvent.click(remove);
  const confirmation = screen.getByRole('dialog', { name: 'Supprimer 3 bénévoles' });
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Annuler' }));
  assert.equal(props.repository.state.volunteers.length, 3);
  fireEvent.click(remove);
  const retry = screen.getByRole('dialog');
  fireEvent.click(within(retry).getByRole('button', { name: 'Supprimer', exact: true }));
  await waitFor(() => assert.match(within(retry).getByRole('alert').textContent, /Relation introuvable/));
  assert.equal(props.repository.state.volunteers.length, 3);
  fireEvent.click(within(retry).getByRole('button', { name: 'Annuler' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Sélectionner Martin Élodie' }));
  fireEvent.click(remove);
  const finalConfirmation = screen.getByRole('dialog', { name: 'Supprimer 2 bénévoles' });
  fireEvent.click(within(finalConfirmation).getByRole('button', { name: 'Supprimer', exact: true }));
  await waitFor(() => assert.deepEqual(props.repository.state.volunteers.map(person => person.id), ['v']));
});

test('Legacy adapter rerenders without resetting filters, then releases its DOM on navigation', async () => {
  const props = fixture();
  const container = document.createElement('div');
  document.body.append(container);
  const adapter = mountVolunteers(container);
  try {
    await act(async () => adapter.render(props));
    fireEvent.change(within(container).getByRole('searchbox'), { target: { value: 'elodie' } });
    await act(async () => adapter.render({ ...props }));
    assert.equal(within(container).getByRole('searchbox').value, 'elodie');
    await act(async () => adapter.unmount());
    container.textContent = 'Écran historique';
    assert.equal(container.querySelector('[data-react-feature]'), null);
    assert.equal(container.textContent, 'Écran historique');
  } finally { container.remove(); }
});


test('Organization roles can be suggested or customized, searched and saved; inactive rows remain editable', async () => {
  const props = fixture();
  const next = structuredClone(props.repository.state);
  next.volunteers[0].organizationMember = true;
  await props.repository.store.save(next);
  render(<VolunteersPage {...props} organizationOnly/>);
  const oldRow = screen.getByRole('button', { name: 'Modifier Martin Élodie' }).closest('tr');
  assert.equal(oldRow.querySelector('[data-label="Rôle"]').textContent, 'Membre');
  assert.ok(oldRow.querySelector('[data-label="Statut"] .kp-ok'));
  fireEvent.click(screen.getByRole('button', { name: 'Modifier Martin Élodie' }));
  const dialog = within(screen.getByRole('dialog'));
  const role = dialog.getByLabelText('Rôle');
  assert.ok(document.getElementById(role.getAttribute('list')).querySelector('option[value="Président"]'));
  fireEvent.change(role, { target: { value: ' Responsable de la signalétique ' } });
  fireEvent.click(dialog.getByRole('checkbox', { name: 'Actif dans l’équipe organisation' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Enregistrer' }));
  await screen.findByText('Modifications enregistrées.');
  assert.equal(props.repository.state.volunteers[0].organizationRole, 'Responsable de la signalétique');
  const row = screen.getByRole('button', { name: 'Modifier Martin Élodie' }).closest('tr');
  assert.ok(row.classList.contains('kp-directory-inactive'));
  assert.ok(row.querySelector('[data-label="Statut"] .kp-empty'));
  assert.equal(row.querySelector('[data-label="Statut"]').textContent, 'Désactivé');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'signaletique' } });
  assert.ok(screen.getByRole('button', { name: 'Modifier Martin Élodie' }));
});

test('Closing a modified volunteer form preserves the draft until discard is explicit', async () => {
  const props = fixture();
  render(<VolunteersPage {...props}/>);
  const trigger = screen.getByRole('button', { name: 'Ajouter un bénévole' });
  trigger.focus();
  fireEvent.click(trigger);
  const form = screen.getByRole('dialog');
  const firstName = within(form).getByLabelText('Prénom *');
  firstName.focus();
  fireEvent.change(firstName, { target: { value: 'Lucile' } });
  fireEvent(form, new window.Event('cancel', { cancelable: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Continuer la saisie' }));
  assert.equal(firstName.value, 'Lucile');
  fireEvent.click(within(form).getByRole('button', { name: 'Annuler' }));
  fireEvent.click(screen.getByRole('button', { name: 'Abandonner' }));
  await waitFor(() => assert.ok(document.activeElement === trigger));
  assert.ok(!screen.queryByRole('dialog'));
  assert.equal(props.saved, undefined);
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name: 'Fermer la fiche' }));
  assert.ok(!screen.queryByRole('dialog'));
});

test('Duplicate volunteer creation requires choosing reuse or an intentional second person', async () => {
  const props = fixture();
  render(<VolunteersPage {...props}/>);
  function submitSamePerson() {
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un bénévole' }));
    const form = within(screen.getByRole('dialog'));
    fireEvent.change(form.getByLabelText('Prénom *'), { target: { value: 'Elodie' } });
    fireEvent.change(form.getByLabelText('Nom *'), { target: { value: ' MARTIN ' } });
    fireEvent.change(form.getByLabelText('Adresse e-mail'), { target: { value: 'ELODIE@example.test' } });
    fireEvent.click(form.getByRole('button', { name: 'Enregistrer' }));
    return within(screen.getByRole('dialog', { name: 'Fiche déjà présente' }));
  }
  const prompt = submitSamePerson();
  assert.equal(props.saved, undefined);
  fireEvent.click(prompt.getByRole('button', { name: /^Utiliser cette fiche/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
  await waitFor(() => assert.ok(!screen.queryByRole('dialog')));
  assert.equal(props.saved.volunteers.length, 1);
  assert.equal(props.saved.volunteers[0].id, 'v');
  assert.equal(props.saved.volunteers[0].history[0].year, 2025);
  fireEvent.click(submitSamePerson().getByRole('button', { name: 'Créer une autre personne' }));
  await waitFor(() => assert.equal(props.saved.volunteers.length, 2));
  assert.notEqual(props.saved.volunteers[1].id, 'v');
});
