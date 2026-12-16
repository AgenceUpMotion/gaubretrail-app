export function initialQuality({deviceMemory,hardwareConcurrency}){
  if(deviceMemory<=4||hardwareConcurrency<=4)return 'eco';
  return deviceMemory>=8&&hardwareConcurrency>=8?'high':'standard';
}

export function illustrate(layer,paint){
  const key=layer.id.toLowerCase(),source=layer['source-layer'];
  const set=(name,value)=>paint(layer.id,name,value);
  if(layer.type==='background')set('background-color','#fff2d6');
  if(layer.type==='fill'){
    if(/water|lake|ocean/.test(key))set('fill-color','#97d8e6');
    else if(/wood|forest/.test(key))set('fill-color','#78bf99');
    else if(/building/.test(key))set('fill-color','#eda888');
    else if(/landuse|landcover|park/.test(key)||['landuse','landcover'].includes(source)){
      set('fill-color',['match',['get','class'],
        ['wood','forest'],'#75bd95',['grass','meadow','grassland','park'],'#bde3a1',
        ['farmland','farm','crop'],['match',['get','subclass'],'orchard','#f4bd99','vineyard','#d8c8f2','#ffe29e'],
        ['residential','industrial'],'#f4e3d8','#dfedb4']);
    }
  }
  if(layer.type==='line'){
    if(source==='waterway')set('line-color','#5ba8bf');
    if(source==='transportation'&&/road|path|track|street|highway|motorway|bridge/.test(key)){
      set('line-color',/case|casing|outline/.test(key)?'#625c52':/path|track/.test(key)?'#90583b':'#fffaf0');
    }
  }
}

// Intersections on triangles avoid ambiguous four-edge crossings in saddles.
export function contourLines(rows,interval){
  const lines=[];
  function triangle(a,b,c){
    if(!a||!b||!c)return;
    const min=Math.min(a[2],b[2],c[2]),max=Math.max(a[2],b[2],c[2]);
    for(let z=Math.floor(min/interval)*interval+interval;z<=max;z+=interval){
      const line=[];
      for(const [p,q] of [[a,b],[b,c],[c,a]]){
        if((p[2]<z)===(q[2]<z))continue;
        const t=(z-p[2])/(q[2]-p[2]);
        line.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);
      }
      lines.push(line);
    }
  }
  for(let i=1;i<rows.length;i++)for(let j=1;j<rows[i].length;j++){
    const [a,b]=[rows[i-1],rows[i]];
    triangle(a[j-1],a[j],b[j]);triangle(a[j-1],b[j-1],b[j]);
  }
  return lines;
}

export function installContours(map,[[west,south],[east,north]],before){
  const id='kelpost-contours';
  map.addSource(id,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  map.addLayer({id,source:id,type:'line',minzoom:12,paint:{
    'line-color':'#735638','line-width':1,'line-opacity':.23,
  }},before);
  let dirty=true;
  const invalidate=()=>{dirty=true;};
  map.on('moveend',invalidate);
  map.on('terrain',invalidate);
  map.on('sourcedata',e=>{if(e.sourceId==='gaubre-terrain')invalidate();});
  map.on('idle',()=>{
    if(!dirty||!map.getTerrain()||map.getZoom()<12)return;
    dirty=false;
    const box=map.getBounds(),left=Math.max(west,box.getWest()),bottom=Math.max(south,box.getSouth());
    const right=Math.min(east,box.getEast()),top=Math.min(north,box.getNorth());
    if(left>=right||bottom>=top)return;
    const factor=map.getTerrain().exaggeration||1;
    const grid=Array.from({length:57},(_,i)=>Array.from({length:65},(_,j)=>{
      const x=left+(right-left)*j/64,y=bottom+(top-bottom)*i/56;
      const z=map.queryTerrainElevation([x,y]);
      // Missing DEM tiles report zero. The pilot lies entirely above sea level.
      return z>0?[x,y,z/factor]:null;
    }));
    map.getSource(id).setData({type:'Feature',properties:{},geometry:{
      type:'MultiLineString',coordinates:contourLines(grid,map.getZoom()<14?10:5),
    }});
  });
}
