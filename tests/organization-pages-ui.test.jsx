import './dom-environment.mjs';
import { schedulingWarnings } from '../features/organization/page-model.mjs';
import React, { useRef, useState } from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import MapWorkspace from '../components/MapWorkspace';
import { organizationPages } from '../lib/organization-pages.mjs';
import { organizationViews, overviewViewNames } from '../features/organization/mount';
import { RecordsPage, EquipmentPage, ProvidersPage, EditionsPage } from '../features/organization/DirectoryPages';
import { FieldPage, TerrainPage } from '../features/organization/FieldPages';
import { InventoryPage, MessagesPage } from '../features/organization/OperationsPages';
import { RaceControl } from '../features/race/Views';
import LivePage from '../features/organization/LivePage';
import { seedState, testTrace } from './helpers.mjs';

const editionId = 'summer-2026';
function fixture() {
  const state = seedState();
  state.courses = [{ id:'course',editionId,name:'Boucle forêt',geojson:testTrace(),departureTime:'08:00',firstDuration:'01:00',lastDuration:'02:00',distance:20 }];
  state.posts = [{ id:'post',editionId,name:'Carrefour',number:'1',courseIds:['course'],equipmentNeeds:[{typeId:'radio',quantity:1}] }];
  state.assignments = [{id:'assignment',editionId,postId:'post',volunteerId:'person',date:'2027-03-06',start:'08:00',end:'10:00'}];
  state.volunteers = [{id:'person',firstName:'Alice',lastName:'Martin',active:true,editionIds:[editionId]}];
  state.equipmentTypes = [{id:'radio',name:'Radio',equipmentGroup:'Commissaire',availableQuantity:5},{id:'table',name:'Table',equipmentGroup:'Sur site',availableQuantity:10}];
  state.equipment = [{id:'placed',typeId:'table',quantity:2,zone:'Départ'}];
  state.owners = [{id:'owner',firstName:'Jean',lastName:'Dupont',email:'jean@example.test'}];
  state.providerTypes = [{id:'medic',name:'Secours'},{id:'food',name:'Restauration'}];
  state.providers = [{id:'provider',company:'Secours Trail',typeId:'medic',editionDetails:{[editionId]:{cost:120,validated:true}}},{id:'food-provider',company:'Boulangerie',typeId:'food'}];
  state.parcels = [{id:'parcel',name:'Prairie',ownerId:'owner'}];
  state.mapElements = [{id:'point',editionId,name:'Départ',kind:'Départ',courseIds:['course'],visible:true}];
  state.aidStations = [{id:'aid',editionId,name:'Ravito forêt',courseIds:['course'],postId:'post'}];
  state.messages = [{id:'conversation',editionId,volunteerId:'person',postId:'post',status:'nouveau',entries:[{author:'volunteer',text:'Quelle entrée ?',at:'2027-01-01T10:00:00Z'}]}];
  return state;
}
function Harness({ View, initial = fixture(), onState = () => {}, ...props }) {
  const [state,setState] = useState(initial), latest = useRef(state); latest.current = state;
  const save = async next => { latest.current = next; onState(next); setState(next); };
  const api = { save, getState:()=>latest.current, mutate:async change=>{const next=structuredClone(latest.current);change(next);await save(next);}, edit:()=>{},map:async()=>{},loadTrace:async course=>course.geojson };
  return <View {...{state,editionId,api}} {...props}/>;
}

test('Every organizer page is registered as a React view', () => {
  const views = new Set([...organizationViews,...overviewViewNames]);
  for (const page of Object.keys(organizationPages)) assert.ok(views.has(page),`Missing React page: ${page}`);
});

test('React map workspace preserves the map runtime controls and initial values', () => {
  const before = new JSDOM(readFileSync(new URL('../index.html',import.meta.url),'utf8')).window.document;
  const screen = render(<MapWorkspace/>);
  try {
    const ids = root => [...root.querySelectorAll('[id]')].map(element=>element.id).sort();
    assert.deepEqual(ids(screen.container),ids(before.body));
    for (const control of before.querySelectorAll('input,select,textarea')) {
      const after = screen.container.querySelector(`[id="${control.id}"]`);
      assert.equal(after.value,control.value,control.id);
      if(control.type === 'checkbox') assert.equal(after.checked,control.checked,control.id);
    }
  } finally { cleanup(); }
});

test('Owners update their agreement without losing contact data or search focus', async () => {
  const initial = fixture(); initial.volunteers.push({id:'lead',firstName:'Louise',lastName:'Durand',active:true,organizationMember:true});
  let saved;
  const screen = render(<Harness View={RecordsPage} view="owners" forms={{owners:{title:'Propriétaires'}}} initial={initial} onState={next=>saved=next}/>);
  try {
    const search=screen.getByRole('searchbox'); search.focus();
    fireEvent.change(search,{target:{value:'Dupont'}});
    assert.equal(document.activeElement,search);
    fireEvent.change(screen.getByLabelText('Accord de Jean Dupont'),{target:{value:'approved'}});
    await waitFor(()=>assert.equal(saved.owners[0].editionDetails[editionId].agreementStatus,'approved'));
    assert.equal(screen.queryByLabelText('Référent de Jean Dupont'), null);
    assert.equal(saved.owners[0].email,'jean@example.test');
  } finally { cleanup(); }
});

test('Equipment filters by group and refuses removal while linked to a post', async () => {
  const screen=render(<Harness View={EquipmentPage}/>);
  try {
    fireEvent.change(screen.getByLabelText('Filtrer par groupe'),{target:{value:'Commissaire'}});
    assert.equal(screen.queryByText('Table'),null);
    fireEvent.click(screen.getByRole('button',{name:'Supprimer Radio'}));
    assert.match((await screen.findByRole('alert')).textContent,/retirez-le d’abord/);
    assert.ok(screen.getByText('Radio'));
  } finally { cleanup(); }
});

test('Providers combine type and contact searches with edition-specific costs', () => {
  const screen=render(<Harness View={ProvidersPage}/>);
  try {
    fireEvent.change(screen.getByLabelText('Filtrer par type'),{target:{value:'medic'}});
    assert.ok(screen.getByText('Secours Trail'));
    assert.equal(screen.queryByText('Boulangerie'),null);
    assert.match(screen.getByRole('table').textContent,/120,00/);
    fireEvent.change(screen.getByRole('searchbox'),{target:{value:'introuvable'}});
    assert.ok(screen.getByText('Aucun élément ne correspond à ces filtres.'));
  } finally { cleanup(); }
});

test('Duplicating an edition remaps courses, posts and stations without copying assignments', async () => {
  let saved;
  const initial=fixture();
  initial.parcels[0].editionDetails={[editionId]:{courseIds:['course']}};
  initial.owners[0].editionDetails={[editionId]:{agreementStatus:'approved'}};
  const screen=render(<Harness View={EditionsPage} initial={initial} onState={next=>saved=next}/>);
  try {
    const row=screen.getByText(initial.editions.find(item=>item.id===editionId).name).closest('tr');
    fireEvent.click(within(row).getByRole('button',{name:'Dupliquer'}));
    await waitFor(()=>assert.equal(saved.editions.length,initial.editions.length+1));
    const copy=saved.editions.at(-1),course=saved.courses.find(item=>item.editionId===copy.id),post=saved.posts.find(item=>item.editionId===copy.id),aid=saved.aidStations.find(item=>item.editionId===copy.id);
    assert.notEqual(course.id,'course'); assert.deepEqual(post.courseIds,[course.id]);
    assert.equal(aid.postId,post.id); assert.deepEqual(aid.courseIds,[course.id]);
    assert.equal(saved.parcels.length,1);
    assert.deepEqual(saved.parcels[0].editionDetails[copy.id].courseIds,[course.id]);
    assert.deepEqual(saved.parcels[0].editionDetails[editionId].courseIds,['course']);
    assert.equal(saved.owners[0].editionDetails[copy.id],undefined);
    assert.equal(saved.assignments.some(item=>item.editionId===copy.id),false);
  } finally { cleanup(); }
});

test('Map points keep their filters and dispatch visibility changes through the shared repository', async () => {
  let saved;
  const api={edit:()=>{},map:async()=>{},toggleVisible:async item=>{saved=item.id;},deleteField:async()=>{}};
  const screen=render(<FieldPage state={fixture()} editionId={editionId} view="mapElements" api={api} onNavigate={()=>{}}/>);
  try {
    fireEvent.change(screen.getByLabelText('Filtrer'),{target:{value:'unpositioned'}});
    assert.ok(screen.getByRole('button',{name:'Masquer Départ'}));
    fireEvent.click(screen.getByRole('button',{name:'Masquer Départ'}));
    await waitFor(()=>assert.equal(saved,'point'));
  } finally { cleanup(); }
});

test('Terrain filters pending operations and calls the existing map operation controller', async () => {
  let changed;
  const api={operations:()=>({signs:[],brushZones:[{id:'brush',name:'Sentier',done:false,area:25}],markingSections:[{id:'mark',name:'Forêt',status:'marked',lengthKm:2}]}),operation:async(...args)=>{changed=args;}};
  const screen=render(<TerrainPage state={fixture()} editionId={editionId} api={api}/>);
  try {
    fireEvent.change(screen.getByLabelText('Filtrer les interventions'),{target:{value:'pending'}});
    assert.equal(screen.queryByText('Forêt'),null);
    fireEvent.click(screen.getByRole('button',{name:'Changer l’état de Sentier'}));
    await waitFor(()=>assert.deepEqual(changed,['brush','brush','done']));
  } finally { cleanup(); }
});

test('Inventory uses the global stock and keeps export and print available after filtering', () => {
  const screen=render(<InventoryPage state={fixture()}/>);
  try {
    fireEvent.change(screen.getByLabelText('Zone'),{target:{value:'Départ'}});
    assert.match(screen.getByRole('table').textContent,/Table2/);
    assert.ok(screen.getByRole('button',{name:'Exporter CSV'}));
    assert.ok(screen.getByRole('button',{name:'Imprimer'}));
  } finally { cleanup(); }
});

test('Messages append an organizer reply and persist the conversation status', async () => {
  const original=globalThis.FormData; globalThis.FormData=window.FormData;
  let saved;
  const screen=render(<Harness View={MessagesPage} onState={next=>saved=next} onReload={async()=>{}}/>);
  try {
    fireEvent.change(screen.getByLabelText('Réponse'),{target:{value:'Entrée nord'}});
    fireEvent.click(screen.getByRole('button',{name:'Répondre'}));
    await waitFor(()=>assert.equal(saved.messages[0].status,'répondu'));
    assert.equal(saved.messages[0].entries.at(-1).text,'Entrée nord');
    assert.equal(screen.getByLabelText('Réponse').value,'');
  } finally { globalThis.FormData=original;cleanup(); }
});

test('Live simulation keeps the selected time in sync with the map', async () => {
  const state=fixture();let live;
  const api={getLive:()=>({time:null,courseId:''}),setLive:(time,courseId)=>{live={time,courseId};},loadTrace:async()=>testTrace(),showLeaders:async()=>{}};
  const screen=render(<LivePage state={state} editionId={editionId} api={api}/>);
  try {
    await waitFor(()=>assert.ok(!screen.queryByText('Chargement des tracés…')));
    fireEvent.click(screen.getByRole('button',{name:'+ 5 min'}));
    await waitFor(()=>assert.deepEqual(live,{time:485,courseId:'course'}));
    assert.match(screen.container.querySelector('.live-time output').textContent,/08:05/);
    assert.ok(screen.getByText('Boucle forêt'));
  } finally { cleanup(); }
});

test('Simulation shows every course and keeps the selected course, preview and map in sync', async () => {
  const state = fixture();
  state.courses.push({ ...state.courses[0], id: 'late', name: 'Grand trail', departureTime: '08:30' });
  let live, mapped;
  const api = {
    getLive: () => ({}), setLive: (time, courseId) => { live = { time, courseId }; },
    loadTrace: async course => course.geojson, showLeaders: async courses => { mapped = courses; },
  };
  const screen = render(<LivePage state={state} editionId={editionId} api={api}/>);
  try {
    const late = await screen.findByRole('button', { name: /Grand trail.*Avant départ/ });
    fireEvent.click(late);
    assert.equal(late.getAttribute('aria-pressed'), 'true');
    assert.equal(screen.getByRole('combobox', { name: 'Parcours' }).value, 'late');
    assert.ok(await screen.findByRole('img', { name: 'Tracé de Grand trail' }));
    fireEvent.change(screen.getByRole('slider', { name: 'Heure simulée' }), { target: { value: '525' } });
    assert.deepEqual(live, { time: 525, courseId: 'late' });
    assert.match(late.textContent, /Premier à 25 %/);
    fireEvent.click(screen.getByRole('button', { name: 'Fin' }));
    assert.match(late.textContent, /Premier arrivé/);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les leaders sur la carte' }));
    await waitFor(() => assert.deepEqual(mapped, state.courses));
  } finally { cleanup(); }
});

for (const overnight of [false, true]) {
  test(`Live drafts target the shift at the estimated passage${overnight ? ' across midnight' : ''}`, async () => {
    const state = fixture();
    const date = '2027-03-06', nextDay = '2027-03-07';
    state.editions.find(edition => edition.id === editionId).date = overnight ? '2027-03-05' : date;
    const departureTime = overnight ? '23:55' : '20:00';
    const arrivalTime = overnight ? '00:10' : '20:15';
    const handoffDate = overnight ? nextDay : date;
    const trace = { type: 'LineString', coordinates: [[0, 0], [0.04, 0]] };
    Object.assign(state.courses[0], { departureTime, ...(overnight && { date }), geojson: trace });
    Object.assign(state.posts[0], { lng: 0.01, lat: 0 });
    const shift = { editionId, postId: 'post', status: 'confirmed', date: handoffDate, start: arrivalTime, end: overnight ? '02:00' : '22:00' };
    state.assignments = [
      { ...shift, id: 'old', volunteerId: 'old', date, start: departureTime, end: arrivalTime, ...(overnight && { endDate: nextDay }) },
      { ...shift, id: 'relief', volunteerId: 'relief' },
      { ...shift, id: 'duplicate', volunteerId: 'relief' },
      { ...shift, id: 'proposed', volunteerId: 'proposed', status: 'proposed' },
      { ...shift, id: 'absent', volunteerId: 'absent' },
      { ...shift, id: 'wrong-date', volunteerId: 'wrong-date', date: overnight ? date : nextDay },
    ];
    state.volunteers = ['old','relief','proposed','absent','wrong-date'].map(id => ({
      id, firstName: id, active: true, phone: '+33123456789', email: id + '@example.test',
    }));
    state.raceOperations = { [editionId]: { attendance: { absent: { status: 'absent' } } } };
    const api = { getLive: () => ({}), setLive: () => {}, loadTrace: async () => trace };
    const view = current => <LivePage state={current} editionId={editionId} api={api}/>;
    const screen = render(view(state));
    try {
      const row = (await screen.findByText('1 · Carrefour')).closest('article');
      const assertDraft = (name, destination) => {
        const links = within(row).getAllByRole('link', { name });
        assert.equal(links.length, 1);
        const url = new URL(links[0].getAttribute('href'));
        assert.equal(url.pathname, destination);
        assert.ok(url.searchParams.get('body').includes(`Bonjour relief, le premier concurrent du Boucle forêt est estimé vers ${arrivalTime}`));
      };
      assertDraft('SMS', '+33123456789');
      assertDraft('E-mail', 'relief@example.test');

      const uncovered = structuredClone(state);
      uncovered.raceOperations[editionId].attendance.relief = { status: 'absent' };
      uncovered.raceOperations[editionId].attendance.duplicate = { status: 'absent' };
      screen.rerender(view(uncovered));
      if (overnight) {
        const overlapping = structuredClone(uncovered);
        overlapping.assignments.find(assignment => assignment.id === 'old').end = '00:11';
        screen.rerender(view(overlapping));
        assert.match(within(row).getByRole('link', { name: 'E-mail' }).getAttribute('href'), /^mailto:old@example[.]test/);
        screen.rerender(view(uncovered));
      }
      assert.ok(within(row).getByText('Aucun commissaire affecté à l’heure estimée'));
      assert.equal(within(row).queryAllByRole('link').length, 0);
    } finally { cleanup(); }
  });
}

test('Un contact et sa parcelle sont communs, les parcours et les suivis restent séparés',async()=>{
  const state=fixture();
  const prior=state.editions.find(e=>e.id!==editionId).id;
  state.owners[0].agreementStatus='approved';
  state.owners[0].editionDetails={[prior]:{agreementStatus:'approved',thankedStatus:'done'}};
  state.parcels[0].cadastralId='AB0123';
  state.parcels[0].editionDetails={[prior]:{courseIds:['old']}};
  let edit,saved;
  const api={edit:(...args)=>{edit=args},mutate:async change=>{saved=structuredClone(state);change(saved)}};
  const screen=render(<RecordsPage state={state} view="owners" editionId={editionId} api={api}/>);
  try{
    fireEvent.change(screen.getByRole('searchbox'),{target:{value:'AB0123'}});
    assert.ok(screen.getByRole('button',{name:'Prairie'}));
    const agreement=screen.getByLabelText('Accord de Jean Dupont');
    assert.equal(agreement.value,'to_contact');
    fireEvent.click(screen.getByRole('button',{name:'Modifier Jean Dupont'}));
    assert.equal(edit[0],'owners');
    assert.equal(edit[1].id,'owner');
    assert.equal(screen.queryByText('Reprendre et vérifier'),null);
    fireEvent.change(agreement,{target:{value:'pending'}});
    await waitFor(()=>assert.equal(saved.owners[0].editionDetails[editionId].agreementStatus,'pending'));
    assert.equal(saved.owners[0].editionDetails[prior].agreementStatus,'approved');
    assert.equal(saved.owners[0].agreementStatus,'approved');
    assert.equal(saved.owners[0].editionDetails[editionId].thankedStatus,'todo');
  } finally {cleanup()}
});

test('Une seule ligne et un seul accord par propriétaire pour plusieurs parcelles', async () => {
  const state = fixture();
  state.parcels.push({...state.parcels[0],id:'bois',name:'Bois',cadastralId:'XY123',editionDetails:{[editionId]:{courseIds:['course']}}});
  let saved;
  const screen = render(<Harness View={RecordsPage} view="owners" initial={state} onState={next=>saved=next}/>);
  try {
    assert.equal(screen.getAllByLabelText('Accord de Jean Dupont').length,1);
    fireEvent.change(screen.getByRole('searchbox'),{target:{value:'XY123'}});
    assert.ok(screen.getByRole('button',{name:'Prairie'}));
    assert.ok(screen.getByRole('button',{name:'Bois'}));
    assert.ok(screen.getByText('Boucle forêt',{selector:'td'}));
    assert.equal(screen.queryByRole('button',{name:'Parcelles et suivi de Jean Dupont'}),null);
    assert.equal(screen.queryByRole('button',{name:'Supprimer Bois'}),null);
    assert.equal(screen.container.querySelectorAll('.work-table tbody tr').length,1);
    fireEvent.change(screen.getByLabelText('Accord de Jean Dupont'),{target:{value:'refused'}});
    await waitFor(()=>assert.equal(saved.owners[0].editionDetails[editionId].agreementStatus,'refused'));
  } finally {cleanup()}
});

test('Les ravitaillements affichent les besoins du calcul des consommables et restent éditables depuis le terrain', async () => {
  const state=fixture();
  state.courses[0].participants=120;
  state.raceOperations={[editionId]:{supplyRules:[
    {name:'Eau plate',unit:'L',perPassage:0.25,marginPercent:10,packSize:1},
    {name:'Gobelets',unit:'pièce',perPassage:1,marginPercent:10,packSize:10},
  ]}};
  let destination, edited;
  const api={operations:()=>({}),edit:(key,item)=>edited=[key,item.id]};
  const screen=render(<FieldPage state={state} editionId={editionId} view="aidStations" api={api} onNavigate={id=>destination=id}/>);
  try {
    assert.ok(screen.getByText('33'));
    assert.ok(screen.getByText('132'));
    assert.ok(screen.getByText('Alice Martin'));
    fireEvent.click(screen.getByRole('button',{name:'Calcul des consommables'}));
    assert.equal(destination,'supplies');
    screen.rerender(<TerrainPage state={state} editionId={editionId} api={api}/>);
    fireEvent.change(screen.getByLabelText('Type d’intervention'),{target:{value:'aid'}});
    fireEvent.click(screen.getByRole('button',{name:'Modifier Ravito forêt'}));
    assert.deepEqual(edited,['aidStations','aid']);
  } finally {cleanup()}
});

test('Le ravitaillement se place, se déplace et se sauvegarde depuis la carte sans perdre la fiche', async () => {
  const state = fixture();
  state.courses.push({ ...state.courses[0], id:'course-2', name:'Grande boucle' });
  state.aidStations[0] = { ...state.aidStations[0], number:'1', lat:46.8, lng:-0.9, notes:'Note historique' };
  let saved = state, saves = 0;
  function MapStub({ aidStations, onMapClick, onPoint, previewPoint, thumbnail, courses }) {
    if (thumbnail) return <div data-testid="station-preview">{thumbnail.name} · {courses.map(course=>course.name).join(', ')}</div>;
    return <div>
      <button onClick={()=>onMapClick?.({lat:46.81,lng:-0.91})}>Cliquer sur la carte</button>
      <button onClick={()=>onMapClick?.({lat:46.82,lng:-0.92})}>Deuxième position</button>
      {previewPoint && <output aria-label="Position provisoire">{previewPoint.lat}, {previewPoint.lng}</output>}
      {aidStations.map(station=><button key={station.id} onClick={()=>onPoint(station)}>Repère {station.name}</button>)}
    </div>;
  }
  const screen = render(<Harness View={FieldPage} initial={state} view="aidStations" MapView={MapStub} onState={next=>{saved=next;saves++;}}/>);
  try {
    const first = screen.getByRole('article');
    assert.equal(within(first).getByTestId('station-preview').textContent,'Ravito forêt · Boucle forêt');
    assert.ok(within(first).getByText('Litres d’eau estimés'));
    assert.equal(screen.queryByRole('button',{name:'Cliquer sur la carte'}),null);
    fireEvent.click(screen.getByRole('button',{name:'Ajouter un ravito'}));
    fireEvent.click(screen.getByRole('button',{name:'Cliquer sur la carte'}));
    assert.equal(saves,0);
    assert.ok(screen.getByText('Position sélectionnée'));
    const form = screen.getByRole('form',{name:'Nouveau ravitaillement'});
    fireEvent.change(within(form).getByLabelText('Nom du ravitaillement'),{target:{value:'Ravito du pont'}});
    fireEvent.click(within(form).getByLabelText('Grande boucle'));
    fireEvent.click(within(form).getByRole('button',{name:'Déplacer'}));
    fireEvent.click(screen.getByRole('button',{name:'Deuxième position'}));
    assert.equal(within(form).getByLabelText('Nom du ravitaillement').value,'Ravito du pont');
    assert.equal(saves,0);
    fireEvent.click(within(form).getByRole('button',{name:'Ajouter le ravitaillement'}));
    await waitFor(()=>assert.equal(saved.aidStations.length,2));
    const made = saved.aidStations.find(station=>station.name==='Ravito du pont');
    assert.equal(made.editionId,editionId);
    assert.equal(made.number,'2');
    assert.equal(made.lat,46.82);
    assert.equal(made.lng,-0.92);
    assert.deepEqual(made.courseIds,['course-2']);
    assert.equal(made.visible,true);
    await waitFor(()=>assert.ok(screen.getByText('Ravitaillement ajouté')));
    assert.equal(screen.getAllByTestId('station-preview').length,2);
    assert.ok(screen.getByText('Ravito du pont · Grande boucle'));
    fireEvent.click(screen.getByRole('button',{name:'Agrandir la carte de Ravito forêt'}));
    const edit = screen.getByRole('form',{name:'Modifier le ravitaillement'});
    fireEvent.change(within(edit).getByLabelText('Nom du ravitaillement'),{target:{value:'Ravito forêt modifié'}});
    fireEvent.click(within(edit).getByRole('button',{name:'Déplacer'}));
    fireEvent.click(screen.getByRole('button',{name:'Cliquer sur la carte'}));
    fireEvent.click(within(edit).getByRole('button',{name:'Enregistrer les modifications'}));
    await waitFor(()=>assert.equal(saved.aidStations[0].name,'Ravito forêt modifié'));
    assert.equal(saved.aidStations[0].lat,46.81);
    assert.equal(saved.aidStations[0].notes,'Note historique');
    assert.equal(saved.aidStations[0].postId,'post');
    assert.equal(saved.aidStations.length,2);
    await waitFor(()=>assert.ok(screen.getByText('Modifications enregistrées')));
    fireEvent.click(screen.getByRole('button',{name:'Ajouter un ravito'}));
    fireEvent.click(screen.getByRole('button',{name:'Annuler'}));
    assert.equal(saves,2);
    assert.equal(screen.queryByRole('form',{name:'Nouveau ravitaillement'}),null);
  } finally {cleanup()}
});

test('Un ravito sans coordonnées propose un placement direct et la première création reste accessible', async () => {
  const state = fixture();
  let saved = state;
  function MapStub({ thumbnail, onMapClick }) {
    return thumbnail ? <span>Carte centrée sur {thumbnail.name}</span> :
      <button onClick={()=>onMapClick?.({lat:46.87,lng:-1.01})}>Positionner ici</button>;
  }
  const screen = render(<Harness View={FieldPage} initial={state} view="aidStations" MapView={MapStub} onState={next=>{saved=next;}}/>);
  try {
    fireEvent.click(screen.getByRole('button',{name:'Placer Ravito forêt sur la carte'}));
    fireEvent.click(screen.getByRole('button',{name:'Positionner ici'}));
    fireEvent.click(screen.getByRole('button',{name:'Enregistrer les modifications'}));
    await waitFor(()=>assert.ok(screen.getByText('Carte centrée sur Ravito forêt')));
    assert.equal(saved.aidStations.length,1);
    assert.equal(saved.aidStations[0].id,'aid');
    assert.equal(saved.aidStations[0].lng,-1.01);
    screen.rerender(<Harness key="empty" View={FieldPage} initial={{...state,aidStations:[]}} view="aidStations" MapView={MapStub}/>);
    fireEvent.click(screen.getByRole('button',{name:'Positionner ici'}));
    assert.ok(screen.getByRole('form',{name:'Nouveau ravitaillement'}));
    assert.equal(screen.getByLabelText('Boucle forêt').checked,true);
  } finally {cleanup()}
});

test('PC course · signaler depuis la supervision, annuler sans écrire et conserver le brouillon de contact', () => {
  const state = seedState();
  let writes = 0;
  const props = { state, editionId, repo: { user: { role: 'organizer' } }, onSave: () => { writes++; } };
  const screen = render(<RaceControl {...props}/>);
  try {
    const report = () => screen.getByRole('button', { name: 'Signaler un événement' });
    const refresh = () => screen.getByRole('button', { name: 'Actualiser le PC' });
    assert.equal(screen.getByRole('button', { name: 'Supervision' }).getAttribute('aria-current'), 'page');
    fireEvent.click(report());
    assert.equal(refresh().disabled, true);
    const dialog = screen.getByRole('dialog');
    fireEvent.input(within(dialog).getByLabelText('Titre'), { target: { value: 'Essai' } });
    fireEvent.click(within(dialog).getByLabelText('Fermer la fiche'));
    assert.equal(refresh().disabled, false);
    const contact = screen.getByLabelText('Nom du responsable');
    fireEvent.input(contact, { target: { value: 'Camille' } });
    fireEvent.click(report());
    fireEvent.click(screen.getByLabelText('Fermer la fiche'));
    assert.equal(contact.value, 'Camille');
    assert.equal(refresh().disabled, true);
    assert.equal(writes, 0);
    screen.rerender(<RaceControl {...props} repo={{ user: { role: 'viewer' } }}/>);
    assert.equal(screen.queryByRole('button', { name: 'Signaler un événement' }), null);
  } finally { cleanup(); }
});

test('PC course · les positions expirées restent masquées après une erreur et un nouvel essai', async () => {
  const visibility = Object.getOwnPropertyDescriptor(document, 'hidden');
  Object.defineProperty(document, 'hidden', { configurable:true, value:false });
  let attempts = 0;
  const repo = { remote:true, user:{ role:'organizer' }, request:async url => {
    assert.equal(url, 'volunteer-positions?editionId=' + editionId);
    if (!attempts++) throw Error('Connexion perdue');
    return { positions:[{ volunteerId:'person', name:'Alice Martin', expires:Date.now() - 1 }] };
  }};
  const screen = render(<RaceControl state={fixture()} editionId={editionId} repo={repo}/>);
  try {
    fireEvent.click(screen.getByRole('button', { name:'Positions GPS' }));
    await screen.findByText('Connexion perdue');
    fireEvent.click(screen.getByRole('button', { name:'Réessayer' }));
    await screen.findByText('Aucune position active');
    assert.equal(screen.queryByText('Alice Martin'), null);
    assert.equal(attempts, 2);
  } finally {
    cleanup();
    if (visibility) Object.defineProperty(document, 'hidden', visibility);
    else delete document.hidden;
  }
});

test('PC course · retrouver une affectation et changer la présence ou l’état du poste', async () => {
  const state = fixture();
  state.posts.push({ id:'empty', editionId, name:'Départ', number:'2' });
  state.volunteers.push({ ...state.volunteers[0], id:'inactive', active:false, firstName:'Élodie' });
  state.assignments.push({ ...state.assignments[0], id:'second', volunteerId:'inactive' });
  let saved;
  const props = { state, editionId, repo:{}, onSave:async next => { saved = next; } };
  const screen = render(<RaceControl {...props}/>);
  try {
    const click = name => fireEvent.click(screen.getByRole('button', { name }));
    click('Présences');
    const search = screen.getByRole('searchbox');
    const find = value => fireEvent.change(search, { target:{ value } });
    find('depart');
    assert.ok(screen.getByText('Aucun bénévole affecté à ce poste.'));
    find('elodie');
    assert.equal(screen.getByLabelText('Présence de Élodie Martin à Carrefour').disabled, true);
    find('alice');
    click('À confirmer 1');
    fireEvent.change(screen.getByLabelText('Présence de Alice Martin à Carrefour'), { target:{ value:'present' } });
    await waitFor(() => assert.equal(saved.raceOperations[editionId].attendance.assignment.status, 'present'));
    screen.rerender(<RaceControl {...props} state={saved}/>);
    assert.ok(screen.getByText('Aucun résultat pour cette sélection.'));
    click('Sur place 1');
    assert.equal(screen.getByLabelText('Présence de Alice Martin à Carrefour').value, 'present');
    fireEvent.change(screen.getByLabelText('État du poste Carrefour'), { target:{ value:'open' } });
    await waitFor(() => assert.equal(saved.raceOperations[editionId].posts.post.status, 'open'));
    assert.equal(saved.raceOperations[editionId].attendance.assignment.status, 'present');
  } finally { cleanup(); }
});

test('PC course · filtrer les urgences par dossard, puis retrouver un événement résolu', async () => {
  const state = fixture();
  const incident = { id:'i1', status:'open', kind:'abandon', severity:'urgent', title:'Arrêt au ravitaillement', bib:'482' };
  state.raceOperations = { [editionId]:{ incidents:[incident, { ...incident, id:'i2', title:'Retour au stade', severity:'info' }] } };
  let saved;
  const props = { state, editionId, repo:{}, onSave:async next => { saved = next; } };
  const screen = render(<RaceControl {...props}/>);
  try {
    fireEvent.click(screen.getByRole('button', { name:'Main courante · 2' }));
    const change = (field, value) => fireEvent.change(field, { target:{ value } });
    change(screen.getByLabelText('Afficher'), 'urgent');
    change(screen.getByRole('searchbox'), '482');
    assert.ok(screen.getByText('Urgent'));
    assert.ok(screen.getByText('Abandon'));
    assert.equal(screen.queryByText('Retour au stade'), null);
    assert.equal(screen.queryByRole('button', { name:'Répondre' }), null);
    change(screen.getByLabelText('État de l’événement Arrêt au ravitaillement'), 'closed');
    await waitFor(() => assert.equal(saved.raceOperations[editionId].incidents[0].status, 'closed'));
    screen.rerender(<RaceControl {...props} state={saved}/>);
    assert.equal(screen.queryByText(incident.title), null);
    change(screen.getByLabelText('Afficher'), 'closed');
    assert.ok(screen.getByText(incident.title));
  } finally { cleanup(); }
});

function MessageDesk({ onSave, role = 'organizer' }) {
  const [state, setState] = useState(() => {
    const initial = fixture();
    const message = {
      id:'m1', volunteerReportKind:'message', volunteerId:'person', title:'Message bénévole',
      kind:'incident', severity:'info', status:'open', description:'Je suis en place', createdBy:'Alice Martin',
      createdAt:'2026-12-18T09:06:06Z', postId:'post', position:{lat:45,lng:1,accuracy:16},
      history:[{ at:'2026-12-18T09:09:00Z', by:'Équipe PC', status:'open' }],
    };
    initial.raceOperations = { [editionId]: { incidents: [
      message,
      { ...message, id:'m2', status:'closed', description:'Mission terminée', volunteerReply:'Merci !' },
      { ...message, id:'i1', volunteerReportKind:'incident', description:'Barrière cassée' },
    ] } };
    return initial;
  });
  return <RaceControl state={state} editionId={editionId} repo={{ user:{ role } }} onSave={async next => {
    await onSave?.(next);
    setState(next);
  }}/>;
}

test('PC course · les messages ont leurs propres filtres, une position, un historique et un état modifiable', async () => {
  const screen = render(<MessageDesk/>);
  try {
    const click = name => fireEvent.click(screen.getByRole('button', { name }));
    click('Messages · 1');
    const panel = within(screen.getByRole('region', { name:'Messages des bénévoles' }));
    assert.ok(panel.getByText('Je suis en place'));
    assert.ok(panel.getByText('Carrefour'));
    assert.equal(panel.queryByText('Mission terminée'), null);
    assert.match(panel.getByRole('link', {name:/Voir la position/}).href, /query=45%2C1$/);
    click('Historique');
    assert.ok(panel.getByText('Équipe PC'));
    click('Modifier le message');
    assert.equal(within(screen.getByRole('dialog')).getByLabelText('Description').value, 'Je suis en place');
    fireEvent.click(screen.getByLabelText('Fermer la fiche'));
    fireEvent.change(panel.getByRole('combobox'), { target:{ value:'closed' } });
    await waitFor(() => assert.ok(panel.getByText('Tous les messages sont résolus.')));
    click('Résolus 2');
    assert.ok(panel.getByText('Merci !'));
    click('Tous 2');
    assert.equal(panel.getAllByRole('article').length, 2);
    assert.equal(panel.queryByText('Barrière cassée'), null);
    click('Main courante · 1');
    assert.equal(screen.getByRole('combobox', { name:'Afficher' }).value, 'active');
  } finally { cleanup(); }
});

test('PC course · en lecture seule, les messages restent consultables sans action d’écriture', () => {
  const screen = render(<MessageDesk role="viewer"/>);
  try {
    fireEvent.click(screen.getByRole('button', { name:'Messages · 1' }));
    const panel = within(screen.getByRole('region', { name:'Messages des bénévoles' }));
    assert.equal(panel.getByRole('combobox').disabled, true);
    assert.equal(panel.queryByRole('button', { name:/Répondre|Modifier/ }), null);
    fireEvent.click(panel.getByRole('button', { name:'Historique' }));
    assert.ok(panel.getByText('Équipe PC'));
  } finally { cleanup(); }
});

test('PC course · le brouillon privé survit aux filtres et aux erreurs, puis la réponse peut être modifiée', async () => {
  let attempts = 0;
  const screen = render(<MessageDesk onSave={() => { if (!attempts++) throw Error('Envoi impossible'); }}/>);
  try {
    const click = name => fireEvent.click(screen.getByRole('button', { name }));
    const reply = () => screen.getByRole('textbox', { name:'Réponse privée à Alice Martin' });
    const refresh = () => screen.getByRole('button', { name:'Actualiser le PC' });
    click('Messages · 1');
    click('Répondre');
    assert.equal(screen.getByRole('button', { name:'Envoyer la réponse' }).disabled, true);
    fireEvent.input(reply(), { target:{ value:' Bien reçu ' } });
    click('Résolus 1');
    click('Supervision');
    assert.equal(refresh().disabled, true);
    click('Messages · 1');
    click('Ouverts 1');
    assert.equal(reply().value, ' Bien reçu ');
    click('Envoyer la réponse');
    await screen.findByText('Envoi impossible');
    assert.equal(reply().value, ' Bien reçu ');
    click('Envoyer la réponse');
    await screen.findByText('Bien reçu');
    assert.equal(refresh().disabled, false);
    click('Modifier la réponse');
    assert.equal(reply().value, 'Bien reçu');
    fireEvent.input(reply(), { target:{ value:'Bien reçu Alice' } });
    click('Mettre à jour la réponse');
    await screen.findByText('Bien reçu Alice');
    click('Modifier la réponse');
    click('Annuler');
    assert.equal(refresh().disabled, false);
    assert.equal(attempts, 3);
  } finally { cleanup(); }
});

test('Assignment warning gives the actual overlap and ignores self, adjacent and unconfirmed shifts', () => {
  const other = { id: 'a', volunteerId: 'v', postId: 'b', date: '2026-06-07', start: '09:55', end: '10:40' };
  const state = { posts: [{ id: 'b', name: 'Poste 7B' }], assignments: [other] };
  const draft = { ...other, id: 'new', postId: 'a', start: '09:50', end: '10:30' };
  assert.match(schedulingWarnings(state, draft)[0], /35 min.*Poste 7B.*09:55.*10:40/);
  for (const change of [{ id: 'a' }, { end: '09:55' }, { volunteerId: 'other' }, { end: '' }]) {
    assert.deepEqual(schedulingWarnings(state, { ...draft, ...change }), []);
  }
  other.status = 'pending';
  assert.deepEqual(schedulingWarnings(state, draft), []);
  Object.assign(other, { status: 'confirmed', date: '2026-06-06', start: '23:50', endDate: draft.date, end: '10:10' });
  assert.match(schedulingWarnings(state, draft)[0], /20 min.*06\/06\/2026.*07\/06\/2026/);
});
