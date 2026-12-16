import './dom-environment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {boardGeometry,clipForeground,limitCenter,mountCourseBoard} from '../map/course-board.mjs';

const loop=[[-1.071,46.945],[-1.065,46.953],[-1.052,46.946],[-1.071,46.945]];
const branch=[[-1.094,46.93],[-1.095,46.914]];

test('Contour des tracés visibles, sans mutation ni découpe des segments',()=>{
  assert.equal(boardGeometry([]),null);
  const original=structuredClone([loop,branch]);
  const board=boardGeometry([loop,branch]);
  assert.ok(board.bounds[0][0]<boardGeometry([loop]).bounds[0][0]);
  for(const line of [loop,branch]){
    for(let i=1;i<line.length;i++)for(let j=0;j<=100;j++){
      const point=line[i].map((v,k)=>v+(line[i-1][k]-v)*j/100);
      assert.deepEqual(limitCenter(board,point),point);
    }
  }
  assert.deepEqual([loop,branch],original);
  const inside=limitCenter(board,[0,45]);
  assert.notDeepEqual(inside,[0,45]);
  assert.deepEqual(limitCenter(board,inside),inside);
});

test('Les sommets derrière la caméra sont écartés avant projection',()=>{
  const clipped=clipForeground([[0,0],[1,0],[1,1],[0,1]],{lng:0,lat:.5},{lng:1,lat:.5},{lng:.5,lat:.75});
  assert.equal(clipped.length,4);
  assert.ok(clipped.every(p=>p[1]>=.5));
});

test('Maquette facultative, restauration des calques et de la caméra en quittant le mode',()=>{
  document.body.innerHTML=readFileSync(new URL('../index.html',import.meta.url),'utf8').match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
  const get=id=>document.getElementById(id);
  const camera={center:{lng:-1.07,lat:46.945},pitch:0,bearing:13,zoom:12};
  let view={...camera},labels='visible',lines=[loop];
  const map={
    getCanvas:()=>({clientWidth:900,clientHeight:700}),getContainer:()=>get('map'),getCanvasContainer:()=>get('map'),
    on(){},off(){},stop(){},triggerRepaint(){},getLayer:()=>true,getLayoutProperty:()=>labels,
    setLayoutProperty:(_,key,value)=>{labels=value;},
    getCenter:()=>view.center,getZoom:()=>view.zoom,getPitch:()=>view.pitch,getBearing:()=>view.bearing,
    jumpTo:options=>Object.assign(view,options),cameraForBounds:()=>({zoom:14}),
    project:([x,y])=>({x:x*10000,y:y*10000}),unproject:()=>camera.center,
  };
  get('satelliteToggle').checked=true;get('terrainToggle').checked=false;
  const mode=mountCourseBoard(map,()=>lines,()=>{},[{type:'symbol',id:'places'}]);
  try{
    const button=get('courseBoard');
    button.click();
    assert.equal(labels,'none');
    assert.ok(get('terrainToggle').checked&&!get('satelliteToggle').checked);
    assert.equal(button.getAttribute('aria-pressed'),'true');
    button.click();
    assert.deepEqual(view,camera);
    assert.equal(labels,'visible');
    assert.ok(!get('terrainToggle').checked&&get('satelliteToggle').checked);
    button.click();
    lines=[];
    document.dispatchEvent(new Event('trail-courses'));
    assert.ok(button.hidden&&get('boardReset').hidden);
    assert.deepEqual(view,camera);
  }finally{mode.dispose();}
});
