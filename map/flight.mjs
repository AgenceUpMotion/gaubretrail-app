import {profile} from '../domain.js';

// Arc-length indexing lets the camera track long GPX files without scanning
// the entire trace for every animation frame.
export function flightTrack(coords) {
  const {distance,points}=profile(coords);
  if (!Number.isFinite(distance) || distance<=0) return null;
  function sample(km) {
    const d=Math.min(distance,Math.max(0,km));
    let lo=0, hi=points.length-1;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(points[mid].distance<d)lo=mid;else hi=mid;}
    const a=points[lo],b=points[hi], ratio=(d-a.distance)/(b.distance-a.distance||1);
    const center=[0,1].map(i=>a.coordinate[i]+ratio*(b.coordinate[i]-a.coordinate[i]));
    const elevation=a.elevation===null||b.elevation===null?null:a.elevation+(b.elevation-a.elevation)*ratio;
    return {center,elevation};
  }
  function camera(km) {
    const pos=sample(km), horizon=Math.min(.28,distance/8);
    const [x,y]=sample(km-horizon*.5).center,[u,v]=sample(km+horizon).center;
    return {...pos,bearing:Math.atan2((u-x)*Math.cos(y*Math.PI/180),v-y)*180/Math.PI};
  }
  return {distance,sample,camera};
}

export function mountFlight(map,library,org) {
  const get=id=>document.getElementById(id);
  const dock=get('flight'), select=get('flyCourse'), play=get('flyPlay'), slider=get('flySlider');
  let track=null,km=0,frame=0,last=0,marker=null,bearing=null,generation=0,key='',points=[];
  const bindings=new AbortController();
  const on=(id,type,fn)=>get(id).addEventListener(type,fn,{signal:bindings.signal});
  function stop(){
    cancelAnimationFrame(frame);frame=0;last=0;
    play.textContent='▶ Survol';play.setAttribute('aria-pressed','false');
  }
  function update(){
    if(!track)return;
    const pos=track.camera(km);
    slider.value=String(km);
    const altitude=pos.elevation??points[Math.round(km/track.distance*120)];
    get('flightProgress').textContent=km.toFixed(1).replace('.',',')+' / '+track.distance.toFixed(1).replace('.',',')+' km'+(Number.isFinite(altitude)?' · '+Math.round(altitude)+' m':'');
    return pos;
  }
  function follow(){
    if(!track)return;
    const pos=update();
    if(!marker){
      const el=document.createElement('span');el.className='flight-beacon';
      marker=new library.Marker({element:el}).setLngLat(pos.center).addTo(map);
    }
    marker.setLngLat(pos.center);
    const delta=((pos.bearing-(bearing??pos.bearing)+540)%360)-180;
    bearing=bearing===null?pos.bearing:bearing+delta*.075;
    map.jumpTo({center:pos.center,zoom:15.1,pitch:68,bearing});
  }
  function animate(now){
    if (!track||document.body.classList.contains('dashboard-view')||document.getElementById('interactiveProfile')?.hidden===false)return stop();
    km=Math.min(track.distance,km+(last?Math.min(now-last,100):0)*track.distance/110000*Number(get('flySpeed').value));
    last=now;follow();
    if(km>=track.distance)return stop();
    frame=requestAnimationFrame(animate);
  }
  function draw(){
    if(!track)return;
    points=Array.from({length:121},(_,i)=>{
      const p=track.sample(i/120*track.distance);
      const dem=map.queryTerrainElevation(p.center);
      return p.elevation ?? (dem?dem/(map.getTerrain()?.exaggeration||1):null);
    });
    const data=points.filter(Number.isFinite),min=Math.min(...data),span=Math.max(1,Math.max(...data)-min);
    const line=points.map((y,i)=>Number.isFinite(y)?((i&&Number.isFinite(points[i-1])?'L':'M')+i*5+' '+(34-30*(y-min)/span).toFixed(2)):'').join(' ');
    get('flyGraph').setAttribute('d',line);
    update();
  }
  async function load(){
    const id=++generation;
    stop();marker?.remove();marker=null;track=null;km=0;bearing=null;
    play.disabled=true;slider.disabled=true;get('flyGraph').setAttribute('d','');
    get('flightProgress').textContent='Lecture de la trace…';
    try{
      const coords=await org.courseCoordinates(select.value);
      if(id!==generation)return;
      track=flightTrack(coords);
      if(!track)throw Error('Trace vide');
      slider.max=String(track.distance);play.disabled=false;slider.disabled=false;draw();
    }catch{if(id===generation)get('flightProgress').textContent='Trace indisponible';}
  }
  function refresh(){
    const courses=org.visibleCourses().filter(c=>c.geojson||c.source);
    const newKey=JSON.stringify(courses.map(c=>[c.id,c.name,c.distance,c.source,c.geojson]));
    if(key===newKey)return;
    key=newKey;
    const selected=select.value;
    select.replaceChildren(...courses.map(c=>new Option(c.name,c.id)));
    if(courses.some(c=>c.id===selected))select.value=selected;
    dock.hidden=!courses.length;
    if(courses.length)void load();else{generation++;stop();marker?.remove();marker=null;track=null;}
  }
  on('flyPlay','click',()=>{
    if(frame)return stop();
    if(!track)return;
    if(!get('terrainToggle').checked){
      get('terrainToggle').checked=true;
      get('terrainToggle').dispatchEvent(new Event('change'));
    }
    map.stop();if(km>=track.distance)km=0;
    play.textContent='Ⅱ Pause';play.setAttribute('aria-pressed','true');
    frame=requestAnimationFrame(animate);
  });
  on('flySlider','input',()=>{stop();map.stop();km=Number(slider.value);bearing=null;follow();});
  on('flyCourse','change',load);
  on('flyReset','click',()=>{stop();km=0;bearing=null;marker?.remove();marker=null;update();org.fitCourses();});
  on('flyMin','click',()=>{const small=dock.classList.toggle('compact');get('flyMin').textContent=small?'+':'−';get('flyMin').setAttribute('aria-expanded',String(!small));});
  on('reliefScale','input',()=>{
    const value=Number(get('reliefScale').value);
    get('reliefValue').textContent='×'+value;
    get('terrainToggle').checked=true;
    map.setTerrain({source:'gaubre-terrain',exaggeration:value});
    map.setLayoutProperty('gaubre-hillshade','visibility','visible');
  });
  for(const [id,pitch] of [['flyFlat',0],['flyRelief',64]])on(id,'click',()=>{
    stop();get('terrainToggle').checked=Boolean(pitch);
    get('terrainToggle').dispatchEvent(new Event('change'));
    map.easeTo({pitch,bearing:pitch?-22:0,duration:650});
  });
  on('flySite','click',()=>{
    stop();const edition=org.getEdition();
    const center=Number.isFinite(edition.lng)&&Number.isFinite(edition.lat)?[edition.lng,edition.lat]:track?.sample(0).center;
    if(center)map.flyTo({center,pitch:66,zoom:17.2,bearing:24,duration:1400});
  });
  const interrupt=event=>{if(event.originalEvent)stop();};
  for(const type of ['dragstart','zoomstart','rotatestart','pitchstart'])map.on(type,interrupt);
  map.on('idle',draw);
  document.addEventListener('trail-courses',refresh,{signal:bindings.signal});
  document.addEventListener('visibilitychange',stop,{signal:bindings.signal});
  refresh();
  return ()=>{stop();generation++;bindings.abort();map.off('idle',draw);marker?.remove();for(const type of ['dragstart','zoomstart','rotatestart','pitchstart'])map.off(type,interrupt);};
}
