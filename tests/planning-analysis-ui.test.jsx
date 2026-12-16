import './dom-environment.mjs';
import React, { useState } from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render, fireEvent, within } from '@testing-library/react';
import { Matching } from '../features/planning/Matching';
import { Analysis } from '../features/analysis/Analysis';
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
  state.routeSuggestions=suggestions;
  const {lat,lng}=suggestions[0];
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
    assert.equal(repo.state.routeSuggestions[0].status,'pending');
    assert.equal(repo.state.routeSuggestions.find(s=>s.type==='Accueil à l’arrivée').status,'pending');
    assert.equal(repo.state.assignments.length,0);
    assert.ok(screen.getByText('Tout valider (1)'));
  } finally { cleanup(); }
});
