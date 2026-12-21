import './dom-environment.mjs';
import React, {useState} from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanup,fireEvent,render,waitFor,within} from '@testing-library/react';
import TerrainPage from '../features/organization/TerrainPage';
import {seedState} from './helpers.mjs';
import {operations} from '../features/organization/terrain-model.mjs';

const editionId='summer-2026';
function MapProbe({rows,onPlace,onSelect,focus,draft,posts,plots}) {
  return <section aria-label="Carte de test">
    {[[1,45],[1.01,45.01],[1.01,45]].map((p,i)=>
      <button key={i} onClick={()=>onPlace(p,100)}>Clic {i+1}</button>)}
    {rows.map(row=><button key={row.key} onClick={()=>onSelect(row.key)}>Repère {row.item.name || row.item.label}</button>)}
    <output data-testid="focus">{focus?.key}</output>
    <output data-testid="points">{draft?.points.length}</output>
    <output data-testid="layers">{posts.length}/{plots.length}</output>
  </section>;
}
function setup({traceUnavailable=false,markingSections=[]}={}) {
  let saved=seedState();
  saved.courses=[{id:'course',editionId,name:'Forêt',geojson:{type:'FeatureCollection',features:[
    {type:'Feature',geometry:{type:'LineString',coordinates:[[1,45],[1.01,45],[1.01,45.01]]}}
  ]}}];
  saved.operations={[editionId]:{signs:[],brushZones:[],markingSections}};
  saved.aidStations=[];saved.mapElements=[];saved.posts=[{id:'p',editionId}];saved.parcels=[{id:'plot',editionId}];
  if (traceUnavailable) {
    saved.courses[0].geojson=null;
    saved.courses[0].source='unavailable.gpx';
    saved.operations[editionId].markingSections.push({id:'sector',name:'Secteur Est',courseId:'course',
      coordinates:[[1,45],[1.01,45]],status:'to_mark'});
  }
  const loadTrace=async()=>{throw Error('Tracé indisponible');};
  let fail=false;
  function App() {
    const [state,setState]=useState(saved);
    async function mutate(fn) {
      const next=structuredClone(saved);
      fn(next);
      if (fail) throw Error('Échec de sauvegarde');
      saved=next;
      setState(next);
    }
    const api={mutate,loadTrace,operations:()=>state.operations[editionId],operation:(kind,id,op,patch)=>mutate(next=>{
      const list=next.operations[editionId][operations[kind]];
      if (op==='create') list.push({...patch,id});
      else Object.assign(list.find(row=>row.id===id),patch);
    })};
    return <TerrainPage {...{state,editionId,api}} MapView={MapProbe}/>;
  }
  const screen=render(<App/>);
  const click=name=>fireEvent.click(screen.getByRole('button',{name}));
  const fill=(label,value)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
  return {screen,click,fill,read:()=>saved,fail:value=>{fail=value;}};
}

test('Terrain · tracer un secteur GPX et le piloter depuis la liste ou la carte',async()=>{
  const {screen,click,fill,read}=setup();
  try {
    click('Ajouter un élément');
    await waitFor(()=>assert.equal(screen.getByRole('button',{name:'Balisage'}).disabled,false));
    click('Balisage');
    assert.equal(screen.getByLabelText('Tracé à suivre').value,'course');
    click('Clic 1');click('Clic 2');
    assert.equal(screen.getByTestId('points').textContent,'3');
    fill('Nom','Secteur Est');
    click('Enregistrer');
    await screen.findByText('Intervention ajoutée');
    const sector=read().operations[editionId].markingSections[0];
    assert.deepEqual(sector.coordinates,[[1,45],[1.01,45],[1.01,45.01]]);
    assert.equal(sector.courseId,'course');
    assert.ok(sector.lengthKm>1.8);
    fill('État de Secteur Est','marked');
    await waitFor(()=>assert.equal(read().operations[editionId].markingSections[0].status,'marked'));
    fill('Filtrer les interventions','pending');
    assert.equal(screen.queryByText('Secteur Est'),null);
    assert.equal(screen.queryByText('Repère Secteur Est'),null);
    fill('Filtrer les interventions','done');
    click('Repère Secteur Est');
    assert.equal(screen.getByTestId('focus').textContent,'marking:'+sector.id);
    assert.equal(screen.getByText('Secteur Est').closest('button').getAttribute('aria-pressed'),'true');
    fireEvent.click(screen.getByText('Calques'));
    fireEvent.click(screen.getByLabelText('Postes bénévoles'));
    fireEvent.click(screen.getByLabelText('Parcelles'));
    assert.equal(screen.getByTestId('layers').textContent,'1/1');
  } finally {cleanup();}
});

test('Terrain · dessiner une zone, corriger son contour et réessayer après une erreur',async()=>{
  const {screen,click,fill,read,fail}=setup();
  try {
    click('Clic 1');click('Débroussaillage');
    fill('Nom','Haie');click('Clic 2');click('Clic 3');
    click('Retirer le dernier point');click('Enregistrer');
    await screen.findByText(/Délimitez une zone avec au moins trois points/);
    assert.equal(read().operations[editionId].brushZones.length,0);
    click('Clic 3');fail(true);click('Enregistrer');
    await screen.findByText('Échec de sauvegarde');
    assert.equal(screen.getByLabelText('Nom').value,'Haie');
    fail(false);click('Enregistrer');
    await screen.findByText('Intervention ajoutée');
    const zones=read().operations[editionId].brushZones;
    assert.equal(zones.length,1);
    assert.ok(zones[0].area>0);
    assert.equal(zones[0].coordinates.length,3);
  } finally {cleanup();}
});

test('Terrain · annulation sans écriture, repères privés et ravitaillement partagé',async()=>{
  const {screen,click,fill,read}=setup();
  try {
    click('Clic 1');click('Panneau');click('Annuler');
    assert.equal(read().operations[editionId].signs.length,0);
    click('Clic 2');click('Danger');fill('Nom','Virage');
    click('Enregistrer');
    await screen.findByText('Intervention ajoutée');
    assert.equal(read().mapElements[0].visible,false);
    assert.equal(read().mapElements[0].lat,45.01);
    click('Clic 1');click('Ravitaillement');fill('Nom','Ravito du pont');
    fireEvent.click(screen.getByLabelText('Forêt'));
    click('Enregistrer');
    await screen.findByText('Intervention ajoutée');
    assert.equal(read().aidStations.length,1);
    assert.deepEqual(read().aidStations[0].courseIds,['course']);
    assert.equal(read().aidStations[0].visible,false);
    fill('Type d’intervention','aid');
    assert.ok(within(screen.getByRole('region',{name:'Carte de test'})).getByText('Repère Ravito du pont'));
    assert.equal(screen.queryByText('Repère Virage'),null);
    click('Changer l’état de Ravito du pont');
    await waitFor(()=>assert.equal(read().aidStations[0].done,true));
  } finally {cleanup();}
});

test('Terrain · renommer un secteur sans tracé conserve son parcours et ses points',async()=>{
  const {screen,click,fill,read}=setup({traceUnavailable:true});
  try {
    await screen.findByText('Tracé indisponible · Forêt');
    fill('Filtrer par parcours','course');
    click('Modifier Secteur Est');
    fill('Nom','Secteur Est renommé');
    click('Enregistrer');
    await screen.findByText('Modifications enregistrées');
    const sector=read().operations[editionId].markingSections[0];
    assert.equal(sector.courseId,'course');
    assert.deepEqual(sector.coordinates,[[1,45],[1.01,45]]);
    assert.ok(screen.getByText('Repère Secteur Est renommé'));
  } finally {cleanup();}
});

test('Terrain · renommer un secteur en dessin libre ne le rattache pas au parcours chargé',async()=>{
  const coordinates=[[1,45],[1.01,45]];
  const {screen,click,fill,read}=setup({markingSections:[
    {id:'free',name:'Secteur libre',courseId:'',coordinates,status:'to_mark'},
  ]});
  try {
    click('Ajouter un élément');
    await waitFor(()=>assert.equal(screen.getByRole('button',{name:'Balisage'}).disabled,false));
    click('Annuler');
    click('Modifier Secteur libre');
    fill('Nom','Secteur libre renommé');
    click('Enregistrer');
    await screen.findByText('Modifications enregistrées');
    const sector=read().operations[editionId].markingSections[0];
    assert.equal(sector.courseId,'');
    assert.deepEqual(sector.coordinates,coordinates);
    assert.ok(screen.getByText('Repère Secteur libre renommé'));
    fill('Filtrer par parcours','course');
    assert.equal(screen.queryByText('Repère Secteur libre renommé'),null);
  } finally {cleanup();}
});
