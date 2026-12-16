import './dom-environment.mjs';
import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanup,render,fireEvent,waitFor} from '@testing-library/react';
import {Feeds} from '../features/race/Feeds';
import {Passages} from '../features/race/Passages';
import {seedState} from './helpers.mjs';
import {Preparation} from '../features/race/Views';
import {raceOperations,updateRaceOperations} from '../lib/race-state.mjs';

test('Échéancier · les colonnes enregistrent le démarrage puis la fin d’une tâche',async()=>{
  const initial=seedState(),editionId=initial.editions[0].id;
  let state=updateRaceOperations(initial,editionId,ops=>{ops.tasks=[{id:'task-reference',title:'Préparer les équipes',status:'todo',dueDate:'2026-12-20',responsible:'Organisation',notes:''}];});
  const repo={state};
  const props=()=>({state,editionId,repo,onSave:async next=>{state=next;repo.state=next;},onReload:async()=>{}});
  const screen=render(<Preparation {...props()}/>);
  try{
    fireEvent.click(screen.getByRole('button',{name:'Démarrer'}));
    await waitFor(()=>assert.equal(raceOperations(state,editionId).tasks[0].status,'doing'));
    screen.rerender(<Preparation {...props()}/>);
    fireEvent.click(screen.getByRole('button',{name:'Terminer'}));
    await waitFor(()=>assert.equal(raceOperations(state,editionId).tasks[0].status,'done'));
    screen.rerender(<Preparation {...props()}/>);
    assert.ok(!screen.queryByRole('button',{name:'Terminer'}));
  }finally{cleanup();}
});

test('Connexion Njuko · secret effacé et validation explicite des effectifs',async()=>{
  const state=seedState(),course=state.courses[0],editionId=course.editionId;
  let saved=null;
  const repo={state,user:{role:'admin'},request:async(path,method,payload)=>{
    assert.match(path,/^feeds\/config\?source=njuko/);
    if(!method)return {editable:true,connected:false};
    assert.equal(method,'PUT');
    assert.equal(payload.token,'opaque');
    assert.equal(payload.slug,'club-test');
    return {summary:{groups:[{race:course.name,id:'c',count:81}],missing:0,skipped:0,duplicates:0},at:new Date().toISOString()};
  }};
  try{
    const view=render(<Feeds repo={repo} state={state} editionId={editionId} onSave={async next=>{saved=next;}}/>);
    const token=await view.findByLabelText(/Jeton sans/);
    fireEvent.change(token,{target:{value:'opaque'}});
    fireEvent.change(view.getByLabelText(/Code URL/),{target:{value:'club-test'}});
    fireEvent.click(view.getByText('Vérifier et enregistrer'));
    await view.findByText('81');
    assert.equal(token.value,'');assert.equal(saved,null);
    fireEvent.click(view.getByText('Remplacer les effectifs sélectionnés'));
    await waitFor(()=>assert.equal(saved?.courses[0].participants,81));
    assert.ok(!JSON.stringify(saved).includes('opaque'));
  }finally{cleanup();}
});

test('Frise · la simulation laisse les horaires inchangés et la barrière reste liée au parcours',()=>{
  const state=seedState(),course=state.courses[0],editionId=course.editionId;
  state.courses=[course];state.posts=[];state.aidStations=[];
  Object.assign(course,{departureTime:'09:00',firstDuration:'01:00',lastDuration:'02:00',geojson:{type:'Feature',geometry:{type:'LineString',coordinates:[[0,0],[.1,0]]}}});
  let saved=null;
  try{
    const view=render(<Passages state={state} editionId={editionId} traces={{}} action={{write:next=>{saved=next;}}}/>);
    fireEvent.change(view.getByRole('slider'),{target:{value:'15'}});
    assert.ok(view.getByText('10:15 → 11:15'));assert.equal(saved,null);
    fireEvent.change(view.getByLabelText('Heure limite'),{target:{value:'11:05'}});
    fireEvent.click(view.getByText('Enregistrer'));
    assert.equal(saved.courses[0].departureTime,'09:00');
    assert.deepEqual(saved.raceOperations[editionId].gates,[{courseId:course.id,point:'finish',time:'11:05',day:0}]);
  }finally{cleanup();}
});
