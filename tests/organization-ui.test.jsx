import './dom-environment.mjs';
import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render, fireEvent, within, waitFor } from '@testing-library/react';
import { PublicPortal } from '../features/portal/PublicPortal';
import { Applications, Backups, Dashboard } from '../features/organization/Views';
import { Briefing } from '../features/organization/Briefing';
import { createStateStore } from '../lib/state-store.mjs';
import { createStorage } from '../server/state-storage.mjs';
import { createApi } from '../server/api.mjs';
import { publicState } from '../server/public-state.mjs';
import { hashPassword } from '../server/passwords.mjs';
import { seedState } from './helpers.mjs';

test('Convocations keeps private links with the right recipient and exports the selected message', async t => {
  const state = seedState();
  const edition = state.editions[0];
  edition.date = '2027-03-06';
  state.volunteers = ['Camille', 'Alex', 'Louise'].map((firstName, index) => ({
    id: String(index), firstName, lastName: 'Martin', active: true, editionIds: [edition.id],
  }));
  state.posts = [{ id: 'post', editionId: edition.id, number: '12', name: 'Carrefour du Bois', postType: 'Signaleur' }];
  state.assignments = state.volunteers.map(person => ({
    id: person.id, editionId: edition.id, volunteerId: person.id, postId: 'post', date: edition.date,
    start: '08:30', end: '11:45', ...(person.id === '2' && { status: 'proposed' }),
  }));
  const expires = Date.now() + 100000;
  const token = 'a'.repeat(64);
  const repo = { request: async (path, method, data) => {
    if (path === 'volunteer-link?editionId=' + edition.id) return { links: [{ volunteerId: '1', expires }] };
    assert.equal(path, 'volunteer-link');
    assert.deepEqual(data, { volunteerId: '0', editionId: edition.id });
    if (method === 'POST') return { token, expires };
    assert.equal(method, 'DELETE');
  } };
  const files = [];
  t.mock.method(URL, 'createObjectURL', blob => { files.push(blob); return 'blob:convocation'; });
  t.mock.method(URL, 'revokeObjectURL', () => {});
  t.mock.method(window.HTMLAnchorElement.prototype, 'click', () => {});
  t.mock.method(window, 'confirm', () => true);
  try {
    const screen = render(<Briefing state={state} editionId={edition.id} repo={repo}/>);
    await screen.findByText('Actif');
    const metric = title => screen.getByText(title).closest('article').querySelector('strong').textContent;
    assert.equal(metric('À convoquer'), '1');
    assert.equal(metric('Réponses attendues'), '1');
    assert.equal(screen.queryByText('Louise Martin'), null);
    assert.ok(screen.getByText(/08h30 – 11h45 · Signaleur/));

    fireEvent.click(screen.getByRole('button', { name: 'Créer un lien privé' }));
    await screen.findByText('Lien privé créé.');
    assert.equal(metric('Liens préparés'), '2');
    fireEvent.click(screen.getByRole('button', { name: 'Préparer la convocation de Alex Martin' }));
    assert.equal(screen.queryByLabelText('Lien privé'), null);
    fireEvent.click(screen.getByRole('button', { name: 'Préparer la convocation de Camille Martin' }));
    assert.match(screen.getByLabelText('Lien privé').value, /#mission=a{64}$/);

    fireEvent.click(screen.getByRole('button', { name: 'Exporter la liste' }));
    fireEvent.click(screen.getByRole('button', { name: 'Modèles de messages' }));
    fireEvent.click(screen.getByRole('button', { name: /Rappel avant la course/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le texte' }));
    assert.match(await files[0].text(), /Camille Martin.*Signaleur.*Actif/);
    assert.doesNotMatch(await files[0].text(), /Louise|#mission/);
    assert.match(await files[1].text(), /Objet : .*Votre rendez-vous approche/);
    assert.match(await files[1].text(), /#mission=a{64}/);

    fireEvent.click(screen.getByRole('button', { name: 'Révoquer' }));
    await screen.findByText('Liens révoqués.');
    assert.equal(metric('Liens préparés'), '1');
    assert.equal(screen.queryByLabelText('Lien privé'), null);
  } finally { cleanup(); }
});

test('Convocations previews terrain duties and the private link despite a post absence', async () => {
  const state = seedState();
  const edition = state.editions[0];
  const volunteer = { id: 'one', firstName: 'Camille', lastName: 'Martin', active: true };
  state.volunteers = [volunteer];
  state.posts = [{ id: 'post', editionId: edition.id, name: 'Carrefour du Bois' }];
  state.assignments = [{ id: 'assignment', editionId: edition.id, postId: 'post', volunteerId: volunteer.id, status: 'validated' }];
  state.raceOperations = { [edition.id]: { attendance: { assignment: { status: 'absent' } } } };
  state.operations = { [edition.id]: { markingSections: [
    { id: 'section', name: 'Balisage du coteau', terrainVolunteerId: volunteer.id, status: 'to_mark' },
  ] } };
  const token = 'a'.repeat(64);
  const repo = { request: async (path, method, data) => {
    if (path === 'volunteer-link?editionId=' + edition.id) return { links: [] };
    assert.equal(path, 'volunteer-link');
    assert.equal(method, 'POST');
    assert.deepEqual(data, { volunteerId: volunteer.id, editionId: edition.id });
    return { token, expires: Date.now() + 100000 };
  } };
  try {
    const screen = render(<Briefing state={state} editionId={edition.id} repo={repo}/>);
    const createLink = screen.getByRole('button', { name: 'Créer un lien privé' });
    await waitFor(() => assert.equal(createLink.disabled, false));
    fireEvent.click(createLink);
    await screen.findByText('Lien privé créé.');
    const checkMessage = subject => {
      const text = screen.getByLabelText(subject).textContent;
      assert.match(text, /Balisage du coteau/);
      assert.ok(text.includes('#mission=' + token));
      assert.doesNotMatch(text, /Carrefour du Bois|Votre absence est enregistrée/);
    };
    checkMessage(/Vos missions/);
    fireEvent.click(screen.getByRole('button', { name: 'Modèles de messages' }));
    fireEvent.click(screen.getByRole('button', { name: /Rappel avant la course/ }));
    checkMessage(/Votre rendez-vous approche/);
  } finally { cleanup(); }
});

test('Candidatures separates requests from the validated team and counts missions by edition', async () => {
  const state = seedState();
  const [summer, winter] = state.editions;
  const volunteer = { id: 'one', firstName: 'Camille', lastName: 'Martin', active: true, editionIds: [summer.id] };
  state.volunteers = [
    volunteer,
    { ...volunteer, id: 'two', editionIds: [winter.id] },
    { ...volunteer, id: 'three', active: false },
    { ...volunteer, id: 'four', applicationPending: true, application: { editionId: summer.id } },
  ];
  state.posts = [summer, winter].map(({ id }) => ({ id: 'post-' + id, editionId: id }));
  state.assignments = [summer, winter].map(({ id }) => ({ editionId: id, postId: 'post-' + id, volunteerId: 'one' }));
  state.assignments.push({ ...state.assignments[0], status: 'proposed' });
  const repo = { request: async () => ({ applications: [
    { id: 'request', status: 'pending', firstName: 'Emma', lastName: 'Thomas', notes: 'Message privé',
      availabilitySlots: [{ date: '2027-03-06', start: '08:00', end: '13:30' }] },
    { id: 'past', status: 'rejected', firstName: 'Paul' },
  ] }) };
  try {
    const screen = render(<Applications repo={repo} state={state} editionId={summer.id}/>);
    await screen.findByText('06/03/2027 08:00–13:30');
    for (const title of ['En attente', 'Acceptées', 'Refusées']) {
      assert.equal(screen.getByText(title, { selector: 'span' }).closest('article').querySelector('strong').textContent, '1');
    }
    const table = screen.getByRole('table', { name: 'Dossiers validés' });
    assert.equal(table.rows.length, 2);
    assert.ok(within(table).getByText('Affecté · 1 mission(s)'));
    assert.equal(screen.queryByText('Message privé'), null);
    const requests = screen.getByText('Demandes à examiner').closest('article');
    fireEvent.click(within(requests).getByRole('button', { name: 'Fiche' }));
    assert.ok(within(screen.getByRole('dialog')).getByText('Message privé'));
  } finally { cleanup(); }
});

test('Dashboard shows active volunteers and coverage for the selected edition only', async () => {
  const state = seedState();
  const [summer, winter] = state.editions;
  const slot = { editionId: summer.id, date: '2026-06-01', start: '08:00', end: '10:00' };
  state.volunteers = [
    { id: 'one', active: true, editionIds: [summer.id] },
    { id: 'two', active: false, editionIds: [summer.id] },
    { id: 'three', active: true, editionIds: [winter.id] },
  ];
  state.posts = [{ ...slot, id: 'start', required: 2 }, { ...slot, editionId: winter.id, id: 'finish', required: 5 }];
  state.assignments = ['one', 'two'].map(id => ({ ...slot, id, volunteerId: id, postId: 'start' }));
  const repo = { capabilities: ['applications'], request: async () => ({ applications: [{ status: 'pending' }] }) };
  try {
    const screen = render(<Dashboard repo={repo} state={state} editionId={summer.id}/>);
    await waitFor(() => assert.equal(screen.getByText('Examiner les candidatures').closest('tr').cells[1].textContent, '1'));
    assert.equal(screen.getByText('Postes terrain').closest('article').querySelector('strong').textContent, '1');
    assert.equal(screen.getByText('Bénévoles').closest('article').querySelector('strong').textContent, '1');
    const progress = screen.getByRole('progressbar', { name: 'Places couvertes' });
    assert.equal(progress.value, 1);
    assert.equal(progress.max, 2);
    assert.ok(screen.getByText('50%'));
  } finally { cleanup(); }
});

test('Public registration collects consent and structured availability without exposing a directory', async () => {
  localStorage.clear(); history.replaceState(null,'','/');
  const seed=seedState(), storage=createStorage(':memory:',seed);
  const api=createApi({storage:()=>storage,env:{GAUBRE_APP_ORIGIN:'http://localhost'}});
  const store=createStateStore(publicState(seed),async()=>{});
  const repo={store,state:store.getSnapshot(),capabilities:['applications'],request:async(route,method,body)=>{
    const response=await api(new Request(`http://localhost/api/${route}`,{method,headers:{Origin:'http://localhost','Content-Type':'application/json'},body:JSON.stringify(body)}),route);
    const result=await response.json();if(!response.ok)throw Error(result.error);return result;
  }};
  try {
    const screen=render(<PublicPortal repo={repo}/>);
    fireEvent.click(screen.getByRole('button',{name:'Devenir bénévole →'}));
    const dialog=screen.getByRole('dialog',{name:'Devenir bénévole'});
    const body = dialog.querySelector('.join-body');
    const footer = dialog.querySelector('.join-footer');
    const submit = within(dialog).getByRole('button', { name: 'Envoyer ma candidature' });
    assert.ok(body?.contains(within(dialog).getByLabelText('Prénom *')));
    assert.ok(body.contains(within(dialog).getByLabelText(/J’accepte que l’organisation/)));
    assert.ok(footer?.contains(submit) && !body.contains(footer));
    assert.equal(within(dialog).queryByLabelText('Bénévole déjà inscrit'),null);
    fireEvent.change(within(dialog).getByLabelText('Prénom *'),{target:{value:'Claire'}});
    fireEvent.change(within(dialog).getByLabelText('Nom *'),{target:{value:'Martin'}});
    fireEvent.change(within(dialog).getByLabelText('Email *'),{target:{value:'claire@example.test'}});
    fireEvent.click(within(dialog).getByRole('button',{name:'+ Ajouter un créneau'}));
    fireEvent.change(within(dialog).getByLabelText('Date du créneau 1'),{target:{value:'2026-12-01'}});
    const overnight = within(dialog).getByLabelText('Se termine un autre jour');
    fireEvent.click(overnight);
    assert.equal(within(dialog).getByLabelText('Date de fin du créneau 1').value, '2026-12-02');
    fireEvent.click(overnight);
    assert.equal(within(dialog).queryByLabelText('Date de fin du créneau 1'), null);
    fireEvent.change(within(dialog).getByLabelText('Début du créneau 1'),{target:{value:'07:00'}});
    fireEvent.change(within(dialog).getByLabelText('Fin du créneau 1'),{target:{value:'12:00'}});
    const missions = ['Commissaire', 'Bar', 'Retrait des puces', 'Retrait des dossards', 'Installation', 'Démontage', 'Parking', 'Consigne', 'Ravitaillement'];
    assert.equal(within(dialog).queryByLabelText('Barman'), null);
    for (const mission of missions) fireEvent.click(within(dialog).getByLabelText(mission));
    fireEvent.change(within(dialog).getByLabelText('Avec qui souhaitez-vous faire équipe ?'), {target:{value:'Camille Durand'}});
    fireEvent.click(within(dialog).getByLabelText(/J’accepte que l’organisation/));
    assert.equal(within(dialog).queryByLabelText(/J’autorise la publication/),null);
    fireEvent.submit(submit.form);
    await waitFor(()=>assert.equal(storage.listApplications().length,1));
    assert.equal(storage.listApplications()[0].publicVisible,false);
    assert.deepEqual(storage.listApplications()[0].missionTypes, missions);
    assert.equal(storage.listApplications()[0].friend.name, 'Camille Durand');
    assert.deepEqual(storage.listApplications()[0].availabilitySlots,[{date:'2026-12-01',start:'07:00',end:'12:00'}]);
    assert.equal(storage.read().state.volunteers.length,0);assert.equal(storage.read().revision,1);
    await waitFor(()=>assert.ok(screen.getByRole('dialog',{name:'Votre demande a bien été reçue'})));
    assert.ok(screen.getByText(/elle reste inchangée/));
  } finally {cleanup();storage.close();localStorage.clear();}
});

test('React application review confirms one edition and reloads persisted state', async () => {
  const storage=createStorage(':memory:',seedState());
  const env={GAUBRE_APP_ORIGIN:'http://localhost',GAUBRE_ADMIN_USERNAME:'test',GAUBRE_ADMIN_PASSWORD_HASH:await hashPassword('test-password')};
  const api=createApi({storage:()=>storage,env});let cookie='';
  const request=async(route,method='GET',body)=>{const response=await api(new Request(`http://localhost/api/${route}`,{method,headers:{Origin:'http://localhost',Cookie:cookie,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})}),route.split('?')[0]);if(route==='login')cookie=response.headers.get('set-cookie').split(';')[0];const result=await response.json();if(!response.ok)throw Error(result.error);return result;};
  const [summer,winter]=storage.read().state.editions;
  const application={firstName:'Claire',lastName:'Martin',email:'claire@example.test',consent:true};
  await request('applications','POST',{...application,editionId:summer.id});await request('applications','POST',{...application,editionId:winter.id});await request('login','POST',{username:'test',password:'test-password'});
  let reloads=0;const repo={request};
  try {
    const screen=render(<Applications repo={repo} state={storage.read().state} editionId={summer.id} onReload={async()=>{reloads++;}}/>);
    const accept=await screen.findByRole('button',{name:'Accepter la candidature'});fireEvent.click(accept);
    assert.equal(storage.read().state.volunteers.length,0);
    fireEvent.click(within(screen.getByRole('dialog',{name:'Valider cette participation'})).getByRole('button',{name:'Confirmer la décision'}));
    await waitFor(()=>assert.equal(reloads,1));
    assert.deepEqual(storage.read().state.volunteers[0].editionIds,[summer.id]);assert.equal(storage.listApplications().find(a=>a.editionId===winter.id).status,'pending');
  } finally {cleanup();storage.close();}
});

test('Backup UI exposes restoration only for administrators', async () => {
  const repo={user:{id:'u',role:'organizer'},request:async()=>({backups:[{id:'revision:1',revision:1,type:'revision',createdAt:Date.now()}]})};
  try {const screen=render(<Backups repo={repo} state={seedState()}/>);await screen.findByText(/Version · révision 1/);assert.equal(screen.queryByRole('button',{name:'Télécharger'}),null);assert.equal(screen.queryByRole('button',{name:'Restaurer'}),null);assert.equal(screen.queryByText('Importer une sauvegarde'),null);}
  finally{cleanup();}
});
