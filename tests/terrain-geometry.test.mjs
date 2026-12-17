import test from 'node:test';
import assert from 'node:assert/strict';
import {profile} from '../domain.js';
import {areaOf,geometryPatch,pathsOf,sectionOf,snap,statusOf,statusPatch,terrainRows} from '../features/organization/terrain-model.mjs';

test('Balisage · deux clics entre sommets suivent les virages dans l’ordre du GPX',()=>{
  const paths=pathsOf({type:'LineString',coordinates:[[1,45,20],[1.01,45,32],[1.01,45.01,48],[1.02,45.01,50]]});
  const first=snap(paths,[1.005,45.00001]), last=snap(paths,[1.015,45.00999]);
  const section=sectionOf(paths,last,first);
  assert.deepEqual(section.coordinates,[[1.005,45],[1.01,45],[1.01,45.01],[1.015,45.01]]);
  assert.ok(section.lengthKm>profile([first.point,last.point]).distance);
  assert.deepEqual(geometryPatch('marking',section.coordinates),section);
  assert.throws(()=>sectionOf(paths,first,first),/distincts/);
  assert.throws(()=>snap(paths,[2,46]),/près du tracé/);
});

test('Balisage · jonctions continues autorisées, sauts entre segments interdits',()=>{
  const paths=pathsOf({type:'MultiLineString',coordinates:[
    [[1,45],[1.01,45]],[[1.01,45],[1.03,45]],[[1.06,45],[1.09,45]],
  ]});
  assert.equal(paths.length,2);
  assert.equal(sectionOf(paths,snap(paths,[1,45]),snap(paths,[1.03,45])).coordinates.length,3);
  assert.throws(()=>sectionOf(paths,snap(paths,[1,45]),snap(paths,[1.08,45])),/discontinu/);
});

test('Débroussaillage · aire indépendante du sens de dessin et refus des contours dégénérés',()=>{
  const points=[[-1,46],[-1.001,46],[-1.001,46.001],[-1,46.001]];
  assert.ok(areaOf(points)>8500 && areaOf(points)<8700);
  assert.ok(Math.abs(areaOf(points)-areaOf([...points].reverse()))<1);
  assert.throws(()=>geometryPatch('brush',points.slice(0,2)),/trois points/);
  assert.throws(()=>geometryPatch('brush',[[1,45],[2,45],[3,45]]),/alignés/);
  assert.throws(()=>geometryPatch('sign',[[182,45]]),/position/);
});

test('Terrain · conserver les données existantes et isoler les éditions',()=>{
  const state={aidStations:[{id:'a',editionId:'summer',name:'Ravito'},{id:'b',editionId:'winter'}],
    mapElements:[{id:'c',editionId:'summer',kind:'Barrière'},{id:'d',editionId:'summer',kind:'Départ'}]};
  const rows=terrainRows(state,'summer',{markingSections:[{id:'m',status:'marked'}],signs:[{id:'s',done:true}]});
  assert.deepEqual(rows.map(row=>row.kind),['sign','marking','aid','barrier']);
  assert.deepEqual(rows.map(row=>row.status),['done','done','todo','todo']);
  assert.equal(statusOf('marking',statusPatch('marking','progress')),'progress');
  assert.equal(statusOf('marking',statusPatch('marking','to_unmark')),'remove');
  assert.equal(statusOf('marking',statusPatch('marking','unmarked')),'done');
});
