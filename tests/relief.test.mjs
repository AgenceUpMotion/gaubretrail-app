import test from 'node:test';
import assert from 'node:assert/strict';
import {traceSegments,kilometerFeatures,markerStep,badgePosition,courseColor} from '../map/kilometers.mjs';
import {segmentedFlight} from '../map/flight.mjs';
import {contourLines,initialQuality} from '../map/relief.mjs';

const parts=[[[0,0,120],[.005,0,140]],[[2,0,500],[2,0,500],[2,.016,480]]];
test('Kilométrage cumulé sans raccord, couleur et changement de trace',()=>{
  const segments=traceSegments({type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'MultiLineString',coordinates:parts}}]});
  for(const color of ['#ff0077','#124678',undefined]){
    const course={id:'a',color};
    const markers=kilometerFeatures(segments,course);
    assert.deepEqual(markers.map(m=>m.properties.km),[1,2]);
    assert.equal(markers[0].properties.color,courseColor(course));
    const [lon,lat]=markers[0].geometry.coordinates;
    assert.equal(lon,2);
    assert.ok(Math.abs(lat-(180/(6371*Math.PI)-.005))<1e-10);
    assert.equal(kilometerFeatures([parts[0]],course).length,0);
  }
});
test('Badges de quatre parcours au même point et densité',()=>{
  const positions=[];
  for(let i=0;i<4;i++)positions.push(badgePosition(110,100,positions,390,800));
  assert.equal(new Set(positions.map(p=>JSON.stringify(p))).size,4);
  assert.deepEqual([10,12,13,14].map(z=>markerStep(z)),[10,5,2,1]);
});
test('Survol sans saut de D+ et sans postes hors parcours',()=>{
  const flight=segmentedFlight(parts,[{lng:2,lat:.01,label:'Ravito'},{lng:1,lat:0,label:'Hors parcours'}]);
  assert.equal(flight.sample(1).gain,20);
  assert.equal(flight.events.length,1);
  assert.equal(flight.camera(1).center[0],2);
  assert.ok(Math.abs(flight.events[0].km-1.668)<.002);
});
test('Courbes interpolées et tuiles absentes',()=>{
  const lines=contourLines([[[0,0,1],[1,0,9]],[[0,1,1],[1,1,9]]],5);
  assert.equal(lines.length,2);
  assert.ok(lines.flat().every(([x])=>x===.5));
  assert.deepEqual(contourLines([[null,null],[null,null]],5),[]);
  assert.equal(initialQuality({hardwareConcurrency:2}),'eco');
  assert.equal(initialQuality({}),'standard');
  assert.equal(initialQuality({hardwareConcurrency:12,deviceMemory:8}),'high');
});
