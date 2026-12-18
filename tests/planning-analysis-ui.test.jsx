import './dom-environment.mjs';
import React, { useEffect, useState } from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render, fireEvent, within } from '@testing-library/react';
import { Matching } from '../features/planning/Matching';
import { Analysis } from '../features/analysis/Analysis';
import { stamp, period } from '../features/analysis/Suggestion';
import { isIntersection, sortSuggestionsByCourse } from '../features/analysis/model.mjs';
import { analyzeRoutes } from '../server/route-analysis.mjs';
import { validate } from '../domain.js';
import { seedState, testTrace } from './helpers.mjs';

const editionId='summer-2026', date='2027-03-06';
function fixture() {
  const state=seedState();
  state.editions[0].date=date;
  state.courses=[{id:'course',editionId,name:'Test',date,geojson:testTrace(),distance:1.36,
    departureTime:'08:00',firstDuration:'00:25',lastDuration:'00:40'}];
  state.posts=[]; state.assignments=[]; state.aidStations=[];
  state.volunteers=[{id:'one',active:true,firstName:'Marie',lastName:'Test',editionIds:[editionId],
    participations:{[editionId]:{availabilitySlots:[{date,start:'07:00',end:'11:00'}]}}}];
  return state;
}

test('Affectation intelligente · la simulation reste privée jusqu’à confirmation',async()=>{
  const state=fixture();
  state.posts=[{id:'post',name:'Départ',editionId,number:'1',date,start:'08:00',end:'09:00',required:1}];
  let saved=null;
  const screen=render(<Matching state={state} editionId={editionId} applications={{value:{applications:[{status:'pending'}]}}} onSave={async next=>{saved=next;}}/>);
  try {
    assert.equal(screen.getByText('Couverture prévue').closest('article').querySelector('strong').textContent,'100%');
    fireEvent.click(screen.getByText('Proposer les affectations'));
    assert.equal(saved,null);
    assert.ok(screen.getByText('Marie Test'));
    fireEvent.click(screen.getByText('Confirmer les affectations'));
    await screen.findByText('Affectations enregistrées dans le planning.');
    assert.equal(saved.assignments.length,1);
    assert.equal(state.assignments.length,0);
  } finally { cleanup(); }
});

test('Analyse · modification, refus persistant, réexamen et validation privée',async()=>{
  const repo={state:fixture(),revision:1,request:async(path,method,input)=>{
    assert.equal(path,'route-analysis');
    assert.equal(method,'POST');
    assert.ok(!input.geojson);
    return analyzeRoutes(repo.state,input,c=>c.geojson,{KELPOST_OVERPASS:'0'});
  }};
  function App() {
    const [state,setState]=useState(repo.state);
    return <Analysis {...{state,editionId,repo}} onSave={async next=>{
      validate(next);
      repo.state=next;
      repo.revision++;
      setState(next);
    }}/>;
  }
  const screen=render(<App/>);
  const analyze=()=>fireEvent.click(screen.getAllByText(/(?:Lancer|Relancer) l’analyse/)[0]);
  const open=()=>fireEvent.click(screen.getByText(/1 · Accueil à l’arrivée/));
  const status=value=>fireEvent.change(screen.getByLabelText('Tous les statuts'),{target:{value}});
  try {
    analyze();
    await screen.findByText(/Analyse terminée/);
    assert.equal(repo.state.posts.length,0);
    open();
    fireEvent.change(screen.getByLabelText('Effectif indicatif'),{target:{value:'4'}});
    fireEvent.click(screen.getByLabelText('Visibilité'));
    fireEvent.click(screen.getByText('Refuser'));
    await screen.findByText('Suggestion refusée.');
    analyze();
    await screen.findByText(/Analyse terminée/);
    assert.equal(repo.state.routeSuggestions.length,1);
    assert.equal(repo.state.routeSuggestions[0].status,'rejected');
    assert.equal(repo.state.posts.length,0);
    status('rejected');
    open();
    fireEvent.click(screen.getByText('Réexaminer'));
    await screen.findByText('Suggestion à réexaminer.');
    status('pending');
    open();
    assert.ok(screen.getByLabelText('Visibilité').checked);
    fireEvent.click(within(screen.getByText('Passages estimés').closest('article')).getByText('Valider et créer le poste'));
    await screen.findByText('Poste créé. Il reste privé.');
    assert.equal(repo.state.posts[0].required,4);
    assert.equal(repo.state.posts[0].publicVisible,false);
    assert.equal(repo.state.routeSuggestions[0].status,'accepted');
  } finally { cleanup(); }
});

test('Analyse · ouvrir une intersection puis valider tous les croisements affichés en une sauvegarde',async()=>{
  const state=fixture();
  const ways=[1.012,1.015,1.018].map(x=>({coords:[[x,45.009],[x,45.021]],source:'Voie '+x,tags:{highway:'secondary'}}));
  const {suggestions}=await analyzeRoutes(state,{editionId,courseIds:['course']},c=>c.geojson,{},async()=>({ways,warnings:[],sources:[]}));
  const ordered=sortSuggestionsByCourse(suggestions.filter(isIntersection),['course']);
  // Store the detections in reverse order to ensure that point numbering follows
  // distance along the course rather than the order in the persisted analysis.
  state.routeSuggestions=suggestions.slice().reverse();
  const {lat,lng}=ordered[0];
  state.posts=[{id:'p',editionId,lat,lng,name:'Existant',number:'1',date,start:'07:00',end:'11:00',required:1}];
  const repo={state,revision:1};
  function App() {
    const [current,setCurrent]=useState(repo.state);
    return <Analysis state={current} {...{editionId,repo}} onSave={async next=>{
      validate(next);
      repo.state=next;
      repo.revision++;
      setCurrent(next);
    }}/>;
  }
  const screen=render(<App/>);
  try {
    fireEvent.click(screen.getByText(/1 · Traversée/));
    const detail=within(screen.getByRole('complementary'));
    assert.ok(detail.getByText(/4 branches/));
    assert.ok(detail.getByText(/Doublon possible/));
    assert.ok(detail.getByText('Premier passage'));
    assert.ok(detail.getByText('Dernier passage'));
    assert.match(detail.getByText('Premier passage').nextElementSibling.textContent,/^\d{2}h\d{2} le 06\/03$/);
    fireEvent.click(detail.getByLabelText('Suggestion suivante'));
    assert.ok(detail.getByText(/2 · Traversée/));
    fireEvent.click(detail.getByLabelText('Fermer la fiche'));
    const preview=()=>fireEvent.click(screen.getByText('Tout valider (3)'));
    preview();
    assert.ok(screen.getByText('1 suggestion reste à examiner'));
    fireEvent.click(screen.getByText('Annuler'));
    preview();
    assert.equal(repo.revision,1);
    fireEvent.click(screen.getByText('Confirmer la création (2)'));
    await screen.findByText(/2 postes privés créés/);
    assert.equal(repo.revision,2);
    assert.equal(repo.state.posts.length,3);
    assert.ok(repo.state.posts.slice(1).every(p=>p.postType==='Commissaire' && !p.publicVisible));
    assert.equal(repo.state.routeSuggestions.find(s=>s.id===ordered[0].id).status,'pending');
    assert.equal(repo.state.routeSuggestions.find(s=>s.type==='Accueil à l’arrivée').status,'pending');
    assert.equal(repo.state.assignments.length,0);
    assert.ok(screen.getByText('Tout valider (1)'));
  } finally { cleanup(); }
});

test('Après un désistement, le PC ouvre le bon poste et Matching propose seulement le créneau libre',async()=>{
  const {RaceControl}=await import('../features/race/Views');
  const state=fixture();
  const post={id:'post',name:'Départ',editionId,number:'4',date,start:'08:00',end:'10:00',required:1};
  state.posts=[post];
  state.volunteers.push({...state.volunteers[0],id:'two',firstName:'Luc'});
  state.assignments=['08:00','09:00'].map((start,i)=>({id:'m'+i,editionId,volunteerId:'two',postId:post.id,date,start,end:i?'10:00':'09:00'}));
  state.raceOperations={[editionId]:{attendance:{m0:{status:'absent'}}}};
  let target,saved;
  const props={state,editionId,repo:{},onNavigate:(...args)=>{target=args},onSave:async next=>{saved=next}};
  const screen=render(<RaceControl {...props}/>);
  try {
    fireEvent.click(screen.getByText('Voir les affectations du poste 4'));
    assert.deepEqual(target,['posts','post']);
    const {default:PostsPage}=await import('../features/organization/PostsPage');
    let draft;
    const api={refreshEstimates(){},summerMissing:()=>false,estimate:()=>null,edit:(key,record)=>{draft=record}};
    screen.rerender(<PostsPage {...props} api={api}/>);
    fireEvent.click(screen.getByText('Affecter un bénévole'));
    assert.deepEqual(draft,{postId:'post',date,start:'08:00',end:'09:00'});
    screen.rerender(<Matching {...props} applications={{value:{applications:[]}}}/>);
    assert.ok(screen.getByText('Absence signalée'));
    fireEvent.click(screen.getByText('Proposer les affectations'));
    fireEvent.click(screen.getByText('Confirmer les affectations'));
    await screen.findByText('Affectations enregistrées dans le planning.');
    assert.equal(saved.assignments.length,3);
    const relief=saved.assignments.at(-1);
    assert.deepEqual([relief.volunteerId,relief.start,relief.end],['one','08:00','09:00']);
    screen.rerender(<RaceControl {...props} state={saved}/>);
    assert.equal(screen.queryByText('Remplacements à trouver'),null);
  } finally {cleanup()}
});


test('Analysis listing orders by selected route and formats days before and after midnight',()=>{
  const points=[
    {id:'b',courseIds:['long','short'],passages:[{courseId:'long',km:15},{courseId:'short',km:1}]},
    {id:'a',courseIds:['long','short'],passages:[{courseId:'long',km:2},{courseId:'short',km:5}]},
    {id:'c',courseIds:['long'],passages:[{courseId:'long',km:20}]},
  ];
  assert.deepEqual(sortSuggestionsByCourse(points,['long']).map(s=>s.id),['a','b','c']);
  assert.deepEqual(sortSuggestionsByCourse(points,['short']).map(s=>s.id),['b','a','c']);
  assert.equal(stamp('2027-11-06',20*60+4),'20h04 le 06/11');
  assert.equal(stamp('2027-11-06',24*60+5),'00h05 le 07/11');
  assert.equal(stamp('2027-11-06',-5),'23h55 le 05/11');
  assert.equal(period({date:'2027-11-06',start:'20:04',end:'21:15'}),'20h04 – 21h15 le 06/11');
  assert.equal(period({date:'2027-11-06',start:'23:55',endDate:'2027-11-07',end:'01:04'}),'23h55 le 06/11 – 01h04 le 07/11');
});

for (const action of ['Refuser','Valider et créer le poste']) {
  const accepted=action==='Valider et créer le poste';
  test(`Analyse · ${action} enchaîne les points filtrés sans recharger la carte, même après clonage`,async()=>{
    const state=fixture();
    const ways=[1.012,1.015,1.018].map(x=>({coords:[[x,45.009],[x,45.021]],source:'Voie '+x,tags:{highway:'secondary'}}));
    const {suggestions}=await analyzeRoutes(state,{editionId,courseIds:['course']},c=>c.geojson,{},async()=>({ways,warnings:[],sources:[]}));
    const ordered=sortSuggestionsByCourse(suggestions.filter(isIntersection),['course']);
    assert.equal(ordered.length,3);
    ordered[1].priority='Basse';
    ordered[0].priority=ordered[2].priority='Haute';
    state.routeSuggestions=suggestions.slice().reverse();
    const repo={state};
    let loads=0, fail=true;
    function MapProbe({edition,courses,loadTrace,activeId,posts}) {
      // Match the dependencies used to initialise MapLibre in analysis mode.
      useEffect(()=>{loads++;},[edition,courses,loadTrace,posts.length>0]);
      return <span data-testid="map-focus">{activeId}</span>;
    }
    function App() {
      const [current,setCurrent]=useState(repo.state);
      return <Analysis state={current} {...{editionId,repo}} MapView={MapProbe} onSave={async next=>{
        if (fail) throw Error('Sauvegarde impossible');
        validate(next);
        repo.state=structuredClone(next);
        setCurrent(repo.state);
      }}/>;
    }
    const screen=render(<App/>);
    try {
      fireEvent.change(screen.getByLabelText('Toutes les priorités'),{target:{value:'Haute'}});
      fireEvent.click(screen.getByText(/1 · Traversée/));
      const initialLoads=loads;
      const decide=()=>fireEvent.click(screen.getByRole('button',{name:action}));
      decide();
      await screen.findByText('Sauvegarde impossible');
      assert.equal(screen.getByTestId('map-focus').textContent,ordered[0].id);
      assert.equal(repo.state.routeSuggestions.find(s=>s.id===ordered[0].id).status,'pending');
      assert.equal(repo.state.posts.length,0);
      fail=false;
      decide();
      await screen.findByText(accepted ? 'Poste créé. Il reste privé.' : 'Point 1 refusé.');
      assert.ok(within(screen.getByRole('complementary')).getByText(/3 · Traversée/));
      assert.equal(screen.getByTestId('map-focus').textContent,ordered[2].id);
      assert.equal(loads,initialLoads);
      assert.equal(screen.getByLabelText('Toutes les priorités').value,'Haute');
      assert.equal(repo.state.routeSuggestions.find(s=>s.id===ordered[0].id).status,accepted ? 'accepted' : 'rejected');
      assert.equal(repo.state.routeSuggestions.find(s=>s.id===ordered[1].id).status,'pending');
      assert.equal(repo.state.posts.length,accepted ? 1 : 0);
      if (accepted) {
        assert.equal(repo.state.posts[0].publicVisible,false);
        assert.equal(repo.state.routeSuggestions.find(s=>s.id===ordered[0].id).postId,repo.state.posts[0].id);
      }
      decide();
      await screen.findByText('Aucune intersection pour ces filtres');
      assert.equal(repo.state.posts.length,accepted ? 2 : 0);
      assert.ok(screen.getByText(accepted ? 'Poste créé. Il reste privé.' : 'Suggestion refusée.'));
      assert.equal(screen.queryByRole('complementary'),null);
      assert.equal(repo.state.routeSuggestions.find(s=>s.id===ordered[1].id).status,'pending');
    } finally {cleanup()}
  });
}

test('Analyse · depuis le dernier point, reprendre le premier à examiner et ignorer les refus visibles',async()=>{
  const state=fixture();
  const ways=[1.012,1.015,1.018].map(x=>({coords:[[x,45.009],[x,45.021]],source:'Voie '+x,tags:{highway:'secondary'}}));
  const {suggestions}=await analyzeRoutes(state,{editionId,courseIds:['course']},c=>c.geojson,{},async()=>({ways,warnings:[],sources:[]}));
  const ordered=sortSuggestionsByCourse(suggestions.filter(isIntersection),['course']);
  ordered[0].status='rejected';
  state.routeSuggestions=suggestions;
  const repo={state};
  function App() {
    const [current,setCurrent]=useState(repo.state);
    return <Analysis state={current} {...{editionId,repo}} onSave={async next=>{
      repo.state=structuredClone(next);
      setCurrent(repo.state);
    }}/>;
  }
  const screen=render(<App/>);
  try {
    fireEvent.change(screen.getByLabelText('Tous les statuts'),{target:{value:''}});
    fireEvent.click(screen.getByText(/3 · Traversée/));
    fireEvent.click(screen.getByRole('button',{name:'Refuser'}));
    await screen.findByText('Point 3 refusé.');
    const detail=within(screen.getByRole('complementary'));
    assert.ok(detail.getByText(/2 · Traversée/));
    assert.ok(detail.getByRole('button',{name:'Refuser'}));
    fireEvent.click(detail.getByRole('button',{name:'Refuser'}));
    await screen.findByText('Suggestion refusée.');
    assert.equal(screen.queryByRole('complementary'),null);
    assert.ok(screen.getByRole('region',{name:'Liste des suggestions'}));
  } finally {cleanup()}
});
