import * as THREE from 'three';

const MAX_TREES = 6500;
const MAX_BUILDINGS = 2200;
const OVERPASS_TIMEOUT_SECONDS = 25;

function randomFactory(seed){
  let value=seed>>>0;
  return ()=>((value=(value*1664525+1013904223)>>>0)/4294967296);
}

function metersBetween(a,b){
  const lat=(a[1]+b[1])*Math.PI/360;
  return Math.hypot((b[0]-a[0])*111320*Math.cos(lat),(b[1]-a[1])*111320);
}

function polygonAreaMeters(points){
  if(points.length<3)return 0;
  const lat0=points.reduce((s,p)=>s+p[1],0)/points.length*Math.PI/180;
  let area=0;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const a=[points[j][0]*111320*Math.cos(lat0),points[j][1]*111320];
    const b=[points[i][0]*111320*Math.cos(lat0),points[i][1]*111320];
    area+=a[0]*b[1]-b[0]*a[1];
  }
  return Math.abs(area/2);
}

function pointInPolygon(point,polygon){
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j];
    if(((a[1]>point[1])!==(b[1]>point[1])) && point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}

function buildingFromWay(way,rand){
  const points=(way.geometry||[]).map(p=>[p.lon,p.lat]);
  if(points.length<4)return null;
  const center=points.reduce((p,v)=>[p[0]+v[0]/points.length,p[1]+v[1]/points.length],[0,0]);
  let edge=[points[0],points[1]],longest=0;
  for(let i=1;i<points.length;i++){
    const length=metersBetween(points[i-1],points[i]);
    if(length>longest){longest=length;edge=[points[i-1],points[i]];}
  }
  const area=polygonAreaMeters(points);
  const width=Math.max(4,Math.min(45,longest));
  const depth=Math.max(4,Math.min(35,area/Math.max(width,1)));
  const taggedHeight=parseFloat(way.tags?.height);
  const levels=parseFloat(way.tags?.['building:levels']);
  const height=Number.isFinite(taggedHeight)?taggedHeight:Number.isFinite(levels)?levels*3:5+rand()*7;
  const rotation=Math.atan2(edge[1][1]-edge[0][1],(edge[1][0]-edge[0][0])*Math.cos(center[1]*Math.PI/180));
  return {id:way.id,name:way.tags?.name||'',lon:center[0],lat:center[1],width,depth,height:Math.max(3,Math.min(35,height)),rotation,footprint:points};
}

function treesFromWood(way,rand,remaining){
  const polygon=(way.geometry||[]).map(p=>[p.lon,p.lat]);
  if(polygon.length<4)return [];
  const xs=polygon.map(p=>p[0]),ys=polygon.map(p=>p[1]);
  const count=Math.min(remaining,Math.max(3,Math.round(polygonAreaMeters(polygon)/850)));
  const left=Math.min(...xs),bottom=Math.min(...ys),width=Math.max(...xs)-left,depth=Math.max(...ys)-bottom;
  const trees=[];
  for(let attempts=0;trees.length<count && attempts<count*12;attempts++){
    const point=[left+rand()*width,bottom+rand()*depth];
    if(pointInPolygon(point,polygon)){
      const height=6+rand()*10;
      trees.push({lon:point[0],lat:point[1],height,radius:height*(.22+rand()*.1),tone:rand()});
    }
  }
  return trees;
}

// Fallback for an unavailable Overpass response. Only use loaded vector
// polygons near the venue, including the holes inside forest multipolygons.
export function vectorLandscape(map,source,focus){
  const trees=[],buildings=[],seen=new Set();
  for(const sourceLayer of ['landcover','building']){
    const wood=sourceLayer==='landcover';
    for(const f of map.querySourceFeatures(source,{sourceLayer})){
      if(wood&&!['wood','forest'].includes(f.properties.class))continue;
      const {type,coordinates}=f.geometry;
      for(const [ring,...holes] of type==='Polygon'?[coordinates]:type==='MultiPolygon'?coordinates:[]){
        if(ring.length<4||metersBetween(focus,ring[0])>2400)continue;
        const key=sourceLayer+ring[0].join(',');
        if(seen.has(key))continue;
        seen.add(key);
        const rand=randomFactory(Math.round((ring[0][0]+ring[0][1])*1e6));
        const geometry=ring.map(([lon,lat])=>({lon,lat}));
        if(wood){
          const group=treesFromWood({geometry},rand,MAX_TREES-trees.length);
          trees.push(...group.filter(t=>!holes.some(h=>pointInPolygon([t.lon,t.lat],h))));
        }else{
          const b=buildingFromWay({geometry,tags:{height:f.properties.render_height}},rand);
          if(b&&metersBetween(focus,[b.lon,b.lat])>55&&metersBetween([-1.0711116,46.9462587],[b.lon,b.lat])>45)buildings.push(b);
        }
      }
      if(wood?trees.length>=MAX_TREES:buildings.length>=MAX_BUILDINGS)break;
    }
  }
  return {trees,buildings,vector:true};
}

export async function fetchLandscape(bounds,focus){
  const [[west,south],[east,north]]=bounds;
  const [focusLon,focusLat]=focus||[(west+east)/2,(south+north)/2];
  const buildingBounds=[Math.max(south,focusLat-.016),Math.max(west,focusLon-.025),Math.min(north,focusLat+.016),Math.min(east,focusLon+.025)];
  const query=`[out:json][timeout:${OVERPASS_TIMEOUT_SECONDS}];(way[building](${buildingBounds.join(',')});node[natural=tree](around:250,${focusLat},${focusLon});way[natural=wood](${south},${west},${north},${east});way[landuse=forest](${south},${west},${north},${east}););out tags geom;`;
  // Allow extra time for the response to travel and for its body to arrive.
  const signal=AbortSignal.timeout((OVERPASS_TIMEOUT_SECONDS+5)*1000);
  try{
    const response=await fetch('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(query),{signal});
    if(!response.ok)throw new Error(`Overpass ${response.status}`);
    const json=await response.json();
    const rand=randomFactory(85130),buildings=[],trees=[];
    for(const way of json.elements||[]){
      if(way.type==='node'&&way.tags?.natural==='tree'&&trees.length<MAX_TREES){
        const height=Number.parseFloat(way.tags.height)||9+rand()*5;
        trees.push({lon:way.lon,lat:way.lat,height,radius:height*(.23+rand()*.08),tone:rand(),mapped:true});
        continue;
      }
      if(way.tags?.building && buildings.length<MAX_BUILDINGS){
        const building=buildingFromWay(way,rand);
        const distance=building?metersBetween([building.lon,building.lat],[focusLon,focusLat]):0;
        const isDetailedLandmark=building && (distance<38 || building.id===76929118 || /Salle polyvalente de Landebaudière/i.test(building.name));
        if(building&&!isDetailedLandmark)buildings.push(building);
      }else if((way.tags?.natural==='wood'||way.tags?.landuse==='forest') && trees.length<MAX_TREES){
        trees.push(...treesFromWood(way,rand,MAX_TREES-trees.length));
      }
    }
    if(!buildings.length&&!trees.length)throw new Error('Aucun élément paysager reçu');
    return {trees,buildings,approximateTrees:true};
  }catch(error){
    if(signal.aborted)return null;
    throw error;
  }
}

export function fallbackLandscape(){
  // Keep the mapped local site, but never invent geographic features on failure.
  return {trees:[],buildings:[],approximateTrees:false,fallback:true};
}

function addBox(group,material,w,d,h,x=0,y=0,z=0,rotation=0){
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,d,h),material);
  mesh.position.set(x,y,z);mesh.rotation.z=rotation;group.add(mesh);return mesh;
}

function offsetMeters(origin,coordinate){
  const meanLat=(origin[1]+coordinate[1])*Math.PI/360;
  return [(coordinate[0]-origin[0])*111320*Math.cos(meanLat),(coordinate[1]-origin[1])*111320];
}

function shapeFromCoordinates(coordinates,origin){
  const shape=new THREE.Shape();
  coordinates.forEach((coordinate,index)=>{
    const [x,y]=offsetMeters(origin,coordinate);
    if(index===0)shape.moveTo(x,y);else shape.lineTo(x,y);
  });
  shape.closePath();return shape;
}

function extrudeFootprint(group,coordinates,origin,height,material,z=0){
  const geometry=new THREE.ExtrudeGeometry(shapeFromCoordinates(coordinates,origin),{depth:height,bevelEnabled:false,steps:1});
  const mesh=new THREE.Mesh(geometry,material);mesh.position.z=z;group.add(mesh);return mesh;
}

function hippedRoofGeometry(w,d,h,inset){
  const x=w/2,y=d/2,tx=Math.max(0.2,x-inset),ty=Math.max(0.2,y-inset);
  const vertices=new Float32Array([-x,-y,0,x,-y,0,x,y,0,-x,y,0,-tx,-ty,h,tx,-ty,h,tx,ty,h,-tx,ty,h]);
  const indices=[0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7,4,5,6,4,6,7,0,3,2,0,2,1];
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(vertices,3));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

function pedimentGeometry(w,d,h){
  const x=w/2,y=d/2;
  const vertices=new Float32Array([-x,-y,0,x,-y,0,0,-y,h,-x,y,0,x,y,0,0,y,h]);
  const indices=[0,1,2,3,5,4,0,3,4,0,4,1,1,4,5,1,5,2,2,5,3,2,3,0];
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(vertices,3));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

function createCastleModel(){
  const group=new THREE.Group();group.name='Château de Landebaudière';group.rotation.z=THREE.MathUtils.degToRad(64.35);
  const wall=new THREE.MeshStandardMaterial({color:0xe5dcc6,roughness:.94,flatShading:true});
  const stone=new THREE.MeshStandardMaterial({color:0xb9aa8e,roughness:1,flatShading:true});
  const slate=new THREE.MeshStandardMaterial({color:0x39454c,roughness:.9,flatShading:true});
  const glass=new THREE.MeshStandardMaterial({color:0x9db6bd,roughness:.35,metalness:.08});
  const door=new THREE.MeshStandardMaterial({color:0xdce8e7,roughness:.55});
  addBox(group,stone,46,14,1.5,0,0,.75);addBox(group,wall,46,14,9.3,0,0,6.15);
  addBox(group,stone,46.6,14.6,.28,0,0,3.25);addBox(group,stone,46.8,14.8,.3,0,0,10.7);
  const lowerRoof=new THREE.Mesh(hippedRoofGeometry(47,15,3.6,2.8),slate);lowerRoof.position.z=10.85;group.add(lowerRoof);
  const upperRoof=new THREE.Mesh(hippedRoofGeometry(41.4,9.4,1.45,3.9),slate);upperRoof.position.z=14.42;group.add(upperRoof);
  const pediment=new THREE.Mesh(pedimentGeometry(10,1.25,2.5),stone);pediment.position.set(0,-7.65,10.9);group.add(pediment);
  const bays=[-20,-15,-10,-5,0,5,10,15,20];
  for(const x of bays){
    for(const y of [-7.08,7.08]){
      if(x!==0)addBox(group,glass,1.65,.16,2.55,x,y,3.05);
      addBox(group,glass,1.65,.16,2.55,x,y,7.25);
      addBox(group,glass,1.35,.17,1.05,x,y,1.0);
    }
  }
  for(const x of [-23,-12.5,0,12.5,23])for(const y of [-7.12,7.12])addBox(group,stone,.5,.24,9.1,x,y,6.1);
  addBox(group,door,2.25,.2,3.45,0,-7.14,3.45);addBox(group,stone,3.0,.32,.35,0,-7.28,5.25);
  for(let step=0;step<6;step++)addBox(group,stone,12.75-step*1.15,1.0,.28,0,-11.6+step*.72,.14+step*.25);
  for(const x of [-18,-12,-6,0,6,12,18]){
    addBox(group,slate,2.25,1.45,2.15,x,-5.72,12.55);addBox(group,glass,1.25,.16,1.45,x,-6.47,12.5);
    addBox(group,slate,2.25,1.45,2.15,x,5.72,12.55);addBox(group,glass,1.25,.16,1.45,x,6.47,12.5);
  }
  for(const x of [-16,-4,9,18])addBox(group,stone,1.2,1.2,3.6,x,0,15.2);
  for(const x of [-21.5,21.5])for(const y of [-5.1,5.1]){
    const spire=new THREE.Mesh(new THREE.ConeGeometry(.28,1.8,8),slate);spire.geometry.rotateX(Math.PI/2);spire.position.set(x,y,16.5);group.add(spire);
  }
  return group;
}

function createLandebaudiereHall(){
  const origin=[-1.0711116,46.9462587];
  const footprint=[
    [-1.0711304,46.9464769],[-1.0713662,46.9462856],[-1.0712925,46.9462433],
    [-1.0712704,46.9462611],[-1.0709113,46.9460563],[-1.0706986,46.9462288]
  ];
  const group=new THREE.Group();group.name='Salle polyvalente de Landebaudière';
  const walls=new THREE.MeshStandardMaterial({color:0xe8e2d6,roughness:.9});
  const roof=new THREE.MeshStandardMaterial({color:0x4d565b,roughness:.85});
  const wood=new THREE.MeshStandardMaterial({color:0xa77b51,roughness:.88});
  const glass=new THREE.MeshStandardMaterial({color:0x78a9b6,roughness:.25,metalness:.1,transparent:true,opacity:.82});
  const paving=new THREE.MeshStandardMaterial({color:0xb7b6ae,roughness:1});
  extrudeFootprint(group,footprint,origin,6.6,walls);
  extrudeFootprint(group,footprint,origin,.65,roof,6.6);
  const angle=THREE.MathUtils.degToRad(-26.09);
  addBox(group,glass,23,.22,2.25,2,-12.5,3.4,angle);
  addBox(group,wood,12,.3,3.4,-13,-5.7,3.1,angle);
  addBox(group,paving,29,9,.12,-2,-20,.08,angle);
  for(let i=-4;i<=4;i++)addBox(group,glass,1.45,.2,2.4,i*2.45+2,-12.7,3.35,angle);
  return group;
}

function createLandebaudiereParking(){
  const origin=[-1.0721457,46.9464085];
  const footprint=[
    [-1.0720818,46.9470579],[-1.0731305,46.9462431],[-1.0721354,46.9457890],[-1.0712349,46.9465439]
  ];
  const group=new THREE.Group();group.name='Parking de Landebaudière';
  const asphalt=new THREE.MeshStandardMaterial({color:0x777b78,roughness:1,side:THREE.DoubleSide});
  const marking=new THREE.MeshStandardMaterial({color:0xf2f0dd,roughness:.9});
  const curb=new THREE.MeshStandardMaterial({color:0xc7c5b9,roughness:1});
  const carColors=[0x32699a,0xdbe2df,0xaa473b,0x343c3e,0xd6b04b];
  const surface=new THREE.Mesh(new THREE.ShapeGeometry(shapeFromCoordinates(footprint,origin)),asphalt);surface.position.z=.12;group.add(surface);
  const angle=THREE.MathUtils.degToRad(45.69),cos=Math.cos(angle),sin=Math.sin(angle);
  const point=(u,v)=>[u*cos-v*sin,u*sin+v*cos];
  for(const v of [-28,0,28]){
    for(let u=-48;u<=48;u+=6){const [x,y]=point(u,v);addBox(group,marking,.16,5,.035,x,y,.17,angle);}
    const [x,y]=point(0,v);addBox(group,curb,104,.16,.14,x,y,.19,angle);
  }
  for(let i=0;i<16;i++){
    const row=i%2===0?-14:14,u=-42+(i%8)*12,[x,y]=point(u,row);
    const car=new THREE.MeshStandardMaterial({color:carColors[i%carColors.length],roughness:.7});
    addBox(group,car,4.2,1.8,1.25,x,y,.85,angle+(i%3===0?Math.PI:0));
    addBox(group,new THREE.MeshStandardMaterial({color:0xa9cbd1,roughness:.3}),2.1,1.5,.45,x,y,1.62,angle+(i%3===0?Math.PI:0));
  }
  return group;
}

function createFinishArchModel(rotation=THREE.MathUtils.degToRad(66),start=false){
  const group=new THREE.Group();group.name=start?'Arche de départ':'Arche d’arrivée';group.rotation.z=rotation;
  const purple=new THREE.MeshStandardMaterial({color:0x252329,roughness:.68,metalness:.08});
  const magenta=new THREE.MeshStandardMaterial({color:start?0xfcfe47:0xfa65a5,roughness:.68,metalness:.08});
  const white=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.72});
  addBox(group,purple,.65,1,5.2,-3.45,0,2.6);
  addBox(group,purple,.65,1,5.2,3.45,0,2.6);
  addBox(group,magenta,7.55,1,.85,0,0,5.25);
  addBox(group,white,4.8,1.04,.42,0,0,5.28);
  addBox(group,magenta,1.15,1.25,.22,-3.45,0,.11);
  addBox(group,magenta,1.15,1.25,.22,3.45,0,.11);
  return group;
}

function createVillageStructureModel(item,origin){
  const group=new THREE.Group();group.name=item.name;
  const [x,y]=offsetMeters(origin,item.coordinate);group.position.set(x,y,.05);group.rotation.z=item.worldRotation;
  const white=new THREE.MeshStandardMaterial({color:0xfffdf7,roughness:.78});
  const dark=new THREE.MeshStandardMaterial({color:0x302b36,roughness:.88});
  const blue=new THREE.MeshStandardMaterial({color:0x2563eb,roughness:.72});
  const magenta=new THREE.MeshStandardMaterial({color:0xd900ae,roughness:.7});
  const red=new THREE.MeshStandardMaterial({color:0xef4444,roughness:.75});
  const wood=new THREE.MeshStandardMaterial({color:0x9b6238,roughness:.95});
  const floor=new THREE.MeshStandardMaterial({color:0x746b79,roughness:.92});
  if(item.category==='arrival'){
    addBox(group,wood,.34,.34,3.4,0,-item.depth/2,1.7);
    addBox(group,wood,.34,.34,3.4,0,item.depth/2,1.7);
    addBox(group,wood,.42,item.depth+.7,.42,0,0,3.45);
    return group;
  }
  if(item.category==='podium'){
    addBox(group,floor,item.width,item.depth,.65,0,0,.33);
    addBox(group,dark,item.width*.82,.35,2.6,0,item.depth/2-.18,1.75);
    addBox(group,magenta,item.width*.7,.4,.55,0,item.depth/2-.4,2.15);
    return group;
  }
  const accent=item.category==='main'?blue:item.category==='medical'?red:item.category==='timing'?magenta:white;
  const eave=2.45,roofHeight=Math.max(.75,Math.min(1.35,item.depth*.25));
  const roof=new THREE.Mesh(hippedRoofGeometry(item.width+.35,item.depth+.35,roofHeight,Math.min(item.width,item.depth)*.32),accent);
  roof.position.z=eave;group.add(roof);
  for(const sx of [-1,1])for(const sy of [-1,1])addBox(group,dark,.13,.13,eave,sx*item.width*.46,sy*item.depth*.46,eave/2);
  if(item.category==='main'){
    addBox(group,accent,item.width*.88,.55,1.05,0,-item.depth*.32,.58);
    for(let x=-item.width*.35;x<=item.width*.35;x+=2.2)addBox(group,white,.65,.65,.08,x,item.depth*.08,.75);
  }else{
    addBox(group,accent,item.width*.72,.18,.42,0,-item.depth*.49,1.45);
  }
  return group;
}

function createCrowdMeshes(crowd,origin){
  const group=new THREE.Group();group.name=`Foule · ${crowd.length} personnes`;
  const torsoGeometry=new THREE.CylinderGeometry(.2,.27,.72,6);torsoGeometry.rotateX(Math.PI/2);
  const limbGeometry=new THREE.CylinderGeometry(.055,.075,.68,5);limbGeometry.rotateX(Math.PI/2);
  const headGeometry=new THREE.SphereGeometry(.17,7,5);
  const torsoMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.82,flatShading:true});
  const limbMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.88,flatShading:true});
  const headMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.9,flatShading:true});
  const torsos=new THREE.InstancedMesh(torsoGeometry,torsoMaterial,crowd.length);
  const limbs=new THREE.InstancedMesh(limbGeometry,limbMaterial,crowd.length*2);
  const heads=new THREE.InstancedMesh(headGeometry,headMaterial,crowd.length);
  const object=new THREE.Object3D();
  const publicColors=[0x333399,0xd900ae,0x2563eb,0xf59e0b,0x0f766e,0x7c3aed,0xdc2626,0x475569];
  const skinColors=[0xf2c9a5,0xdba77d,0xbe805b,0x8d5b42,0xf0bb91];
  crowd.forEach((person,index)=>{
    const [x,y]=offsetMeters(origin,person.coordinate),scale=person.height/1.72;
    const outfit=person.role==='volunteer'?0xfacc15:person.role==='runner'?[0xd900ae,0x333399,0x16a34a,0xef4444][index%4]:publicColors[person.colorIndex%publicColors.length];
    object.rotation.set(0,0,person.heading);object.scale.set(scale,scale,scale);
    object.position.set(x,y,.99*scale);object.updateMatrix();torsos.setMatrixAt(index,object.matrix);torsos.setColorAt(index,new THREE.Color(outfit));
    const sideX=Math.cos(person.heading)*.105,sideY=Math.sin(person.heading)*.105;
    for(let leg=0;leg<2;leg++){
      const direction=leg===0?-1:1;
      object.position.set(x+sideX*direction,y+sideY*direction,.36*scale);object.updateMatrix();limbs.setMatrixAt(index*2+leg,object.matrix);limbs.setColorAt(index*2+leg,new THREE.Color(index%3===0?0x1f2937:0x334155));
    }
    object.rotation.set(0,0,0);object.position.set(x,y,1.55*scale);object.scale.set(scale,scale,scale);object.updateMatrix();heads.setMatrixAt(index,object.matrix);heads.setColorAt(index,new THREE.Color(skinColors[index%skinColors.length]));
  });
  for(const mesh of [torsos,limbs,heads]){mesh.frustumCulled=false;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;group.add(mesh);}
  return group;
}

function createEventVillageModel(village,detailed){
  const group=new THREE.Group();group.name='Village GaubreTrail 3D';
  for(const item of village.structures)group.add(createVillageStructureModel(item,village.origin));
  if(detailed)group.add(createCrowdMeshes(village.crowd,village.origin));
  group.add(createFinishArchModel(village.finishRotation));
  return group;
}

export function createLandscapeLayer(data,maplibregl,landmarks,quality='high'){
  const detailed=quality==='high';
  const crownsPerTree=detailed?3:1;
  const trees=data.trees.slice(0,detailed?MAX_TREES:1200),buildings=data.buildings.slice(0,detailed?MAX_BUILDINGS:750);
  return {
    id:'three-landscape',type:'custom',renderingMode:'3d',treesVisible:true,buildingsVisible:true,eventVisible:true,
    onAdd(map,gl){
      this.map=map;this.camera=new THREE.Camera();this.scene=new THREE.Scene();
      this.origin=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
      this.unit=this.origin.meterInMercatorCoordinateUnits();
      this.ambient=new THREE.HemisphereLight();
      this.sun=new THREE.DirectionalLight();
      this.sun.position.set(-280,-420,700);
      this.scene.add(this.ambient,this.sun);
      this.castle=createCastleModel();this.hall=createLandebaudiereHall();this.parking=createLandebaudiereParking();this.eventVillage=createEventVillageModel(landmarks.village,detailed);
      this.starts=new THREE.Group();this.scene.add(this.starts);
      this.scene.add(this.castle,this.hall,this.parking,this.eventVillage);
      const trunkGeometry=new THREE.CylinderGeometry(.2,.38,1,5);trunkGeometry.rotateX(Math.PI/2);
      const trunkMaterial=new THREE.MeshStandardMaterial({color:0x675040,roughness:1});
      const crownGeometry=new THREE.IcosahedronGeometry(1,detailed?1:0);
      const crownMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true});
      this.trunks=new THREE.InstancedMesh(trunkGeometry,trunkMaterial,trees.length);
      this.crowns=new THREE.InstancedMesh(crownGeometry,crownMaterial,trees.length*crownsPerTree);
      const wallMaterial=new THREE.MeshStandardMaterial({color:0xf3ddbd,roughness:1,flatShading:true});
      const roofMaterial=new THREE.MeshStandardMaterial({color:0xd79278,roughness:1,flatShading:true});
      this.walls=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),wallMaterial,buildings.length);
      const roofGeometry=new THREE.ConeGeometry(1,1,4);roofGeometry.rotateX(Math.PI/2);roofGeometry.rotateZ(Math.PI/4);
      this.roofs=new THREE.InstancedMesh(roofGeometry,roofMaterial,buildings.length);
      for(const mesh of [this.trunks,this.crowns,this.walls,this.roofs]){mesh.frustumCulled=false;this.scene.add(mesh);}
      this.object=new THREE.Object3D();this.lastElevations=[];
      this.invalidate=()=>{this.dirty=true;};
      this.update=()=>{
        if(this.dirty&&map.getTerrain()&&map.getZoom()>=(map.getContainer().dataset.courseBoard?10.5:13.5)){this.dirty=false;this.updateInstances();}
      };
      this.tileUpdate=e=>{if(e.sourceId==='gaubre-terrain')this.invalidate();};
      map.on('sourcedata',this.tileUpdate);map.on('moveend',this.invalidate);
      map.on('idle',this.update);map.on('terrain',this.invalidate);
      this.renderer=new THREE.WebGLRenderer({canvas:map.getCanvas(),context:gl,antialias:true});
      this.renderer.autoClear=false;this.dirty=true;this.update();
    },
    setNight(dark){
      this.ambient.color.setHex(dark?0x9abaff:0xfff9e9);
      this.ambient.groundColor.setHex(dark?0x496580:0x93a67b);
      this.ambient.intensity=dark?0.85:1.85;
      this.sun.color.setHex(dark?0xb5d2ff:0xffefd0);
      this.sun.intensity=dark?0.65:2.45;
    },
    setStarts(pairs){
      const key=JSON.stringify(pairs);
      if(this.startKey===key)return;
      this.startKey=key;
      this.starts.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
      this.starts.clear();
      for(const [a,b] of pairs){
        if(this.starts.children.some(child=>metersBetween(child.userData.point,a)<5))continue;
        const [dx,dy]=offsetMeters(a,b);
        const arch=createFinishArchModel(Math.atan2(dy,dx)+Math.PI/2,true);
        arch.visible=false;
        arch.userData.point=a.slice(0,2);
        this.starts.add(arch);
      }
      this.invalidate();this.map.triggerRepaint();
    },
    localPosition(lon,lat,elevation){
      const at=maplibregl.MercatorCoordinate.fromLngLat([lon,lat],elevation||0);
      return [(at.x-this.origin.x)/this.unit,(this.origin.y-at.y)/this.unit,at.z/this.unit];
    },
    updateInstances(){
      const o=this.object,color=new THREE.Color();let changed=false,index=0;
      // In the overview each retained crown represents a small wooded patch.
      // Keep original positions and return to individual trees at close zoom.
      const overview=this.map.getContainer().dataset.courseBoard;
      const treeScale=overview?Math.min(11,Math.max(1,2**(15.2-this.map.getZoom()))):1;
      if(treeScale!==this.treeScale){changed=true;this.treeScale=treeScale;}
      const stride=Math.ceil(treeScale);
      const count=Math.ceil(trees.length/stride);
      this.trunks.count=count;
      this.crowns.count=count*crownsPerTree;
      for(let i=0;i<count;i++){
        const tree=trees[i*stride];
        const elevation=this.map.queryTerrainElevation([tree.lon,tree.lat]);
        if(this.lastElevations[index]!==elevation){changed=true;this.lastElevations[index]=elevation;}index++;
        const [x,y,z]=this.localPosition(tree.lon,tree.lat,elevation);
        const h=!elevation?0:tree.height*treeScale,r=tree.radius*treeScale;
        o.position.set(x,y,z+h*.28);o.rotation.set(0,0,0);o.scale.set(treeScale,treeScale,h*.56);o.updateMatrix();this.trunks.setMatrixAt(i,o.matrix);
        for(let j=0;j<crownsPerTree;j++){
          const angle=i*2.39996+j*2.094,size=detailed?(j===0?1:.78):1.24;
          const offset=detailed?r*.28:0,instance=i*crownsPerTree+j;
          o.position.set(x+Math.cos(angle)*offset,y+Math.sin(angle)*offset,z+h*(detailed ? .59+j*.11 : .66));o.rotation.set(0,0,angle);o.scale.set(r*size,r*.9*size,h*.25*size);if(!h)o.scale.set(0,0,0);o.updateMatrix();this.crowns.setMatrixAt(instance,o.matrix);
          color.setHSL(.20+tree.tone*.15,.42,.32-tree.tone*.14+j*.025);this.crowns.setColorAt(instance,color);
        }
      }
      buildings.forEach((building,i)=>{
        const elevation=this.map.queryTerrainElevation([building.lon,building.lat]);
        if(this.lastElevations[index]!==elevation){changed=true;this.lastElevations[index]=elevation;}index++;
        const [x,y,z]=this.localPosition(building.lon,building.lat,elevation),h=!elevation?0:building.height;
        o.position.set(x,y,z+h/2);o.rotation.set(0,0,building.rotation);o.scale.set(building.width,building.depth,h);if(!h)o.scale.set(0,0,0);o.updateMatrix();this.walls.setMatrixAt(i,o.matrix);
        const roofH=Math.min(4,Math.max(1.5,h*.28));o.position.set(x,y,z+h+roofH/2);o.rotation.set(0,0,building.rotation);o.scale.set(building.width*.72,building.depth*.72,roofH);if(!h)o.scale.set(0,0,0);o.updateMatrix();this.roofs.setMatrixAt(i,o.matrix);
      });
      const placeLandmark=(group,coordinate)=>{
        const elevation=this.map.queryTerrainElevation(coordinate);
        if(this.lastElevations[index]!==elevation){changed=true;this.lastElevations[index]=elevation;}index++;
        const [x,y,z]=this.localPosition(coordinate[0],coordinate[1],elevation);group.position.set(x,y,z);group.userData.terrainReady=elevation>0;
      };
      for(const arch of this.starts.children){placeLandmark(arch,arch.userData.point);arch.visible=arch.userData.terrainReady;}
      placeLandmark(this.castle,landmarks.castle);
      placeLandmark(this.hall,landmarks.hall);placeLandmark(this.parking,landmarks.parking);
      placeLandmark(this.eventVillage,landmarks.village.origin);
      for(const mesh of [this.trunks,this.crowns,this.walls,this.roofs])mesh.instanceMatrix.needsUpdate=true;
      if(this.crowns.instanceColor)this.crowns.instanceColor.needsUpdate=true;
      if(changed)this.map.triggerRepaint();
    },
    render(gl,args){
      const zoom=this.map.getZoom();
      const overview=this.map.getContainer().dataset.courseBoard;
      if(zoom<(overview?10.5:13.5)||!this.map.getTerrain())return;
      if(!this.lastElevations.length)return;
      this.starts.visible=this.eventVisible&&zoom>=15;
      this.trunks.visible=this.crowns.visible=this.treesVisible&&(overview||zoom>=(detailed?13.5:14.5));
      this.walls.visible=this.buildingsVisible;this.roofs.visible=this.buildingsVisible&&detailed&&zoom>=15;
      this.castle.visible=this.buildingsVisible&&this.castle.userData.terrainReady!==false;
      this.hall.visible=this.buildingsVisible&&this.hall.userData.terrainReady!==false;
      this.parking.visible=detailed&&zoom>=16&&this.buildingsVisible&&this.parking.userData.terrainReady!==false;
      this.eventVillage.visible=zoom>=15&&this.eventVisible&&this.eventVillage.userData.terrainReady!==false;

      const projection=new THREE.Matrix4().fromArray(args.defaultProjectionData?.mainMatrix||args);
      const transform=new THREE.Matrix4().makeTranslation(this.origin.x,this.origin.y,0).scale(new THREE.Vector3(this.unit,-this.unit,this.unit));
      this.camera.projectionMatrix=projection.multiply(transform);
      this.renderer.resetState();this.renderer.render(this.scene,this.camera);
    },
    onRemove(){
      this.map.off('idle',this.update);this.map.off('terrain',this.invalidate);this.map.off('moveend',this.invalidate);this.map.off('sourcedata',this.tileUpdate);
      for(const mesh of [this.trunks,this.crowns,this.walls,this.roofs]){mesh.geometry.dispose();mesh.material.dispose();mesh.dispose();}
      for(const group of [this.castle,this.hall,this.parking,this.eventVillage,this.starts])group.traverse(object=>{if(object.isMesh){object.geometry.dispose();object.material.dispose();}});
      this.renderer.dispose();
    }
  };
}
