// The pilot is local to Vendée. Work in metres for the cutout only. The
// underlying routes, markers and DEM always stay in geographic coordinates.
export function boardGeometry(lines){
  let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;
  for(const line of lines)for(const [x,y] of line){
    west=Math.min(west,x);east=Math.max(east,x);
    south=Math.min(south,y);north=Math.max(north,y);
  }
  if(!Number.isFinite(west+south+east+north))return null;
  const cx=(west+east)/2,cy=(south+north)/2;
  const my=111320,mx=my*Math.cos(cy*Math.PI/180);
  const margin=Math.max(200,.095*Math.max((east-west)*mx,(north-south)*my));
  const count=120,step=Math.PI*2/count;
  const radii=new Float64Array(count).fill(margin);
  // Sample each segment independently. Grow a collar around it, then use
  // the outermost intersection on each ray to retain valleys between loops.
  for(const line of lines){
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i];
      const dx=(b[0]-a[0])*mx,dy=(b[1]-a[1])*my;
      const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)*3/margin));
      for(let j=i===1?0:1;j<=n;j++){
        const x=(a[0]-cx)*mx+dx*j/n,y=(a[1]-cy)*my+dy*j/n;
        const radius=Math.hypot(x,y),angle=Math.atan2(y,x);
        const spread=Math.asin(Math.min(1,margin/radius));
        for(let k=Math.ceil((angle-spread)/step);k<=Math.floor((angle+spread)/step);k++){
          const delta=k*step-angle,cross=radius*Math.sin(delta),index=(k+count)%count;
          const outer=radius*Math.cos(delta)+Math.sqrt(Math.max(0,margin**2-cross**2));
          radii[index]=Math.max(radii[index],outer);
        }
      }
    }
  }
  const ring=Array.from(radii,(r,i)=>{
    let sum=0;
    for(let j=-4;j<=4;j++)sum+=(5-Math.abs(j))*radii[(i+j+count)%count];
    const radius=Math.max(r-margin*.18,sum/25);
    return [cx+radius*Math.cos(i*step)/mx,cy+radius*Math.sin(i*step)/my];
  });
  const xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
  return {bounds:[[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],ring,origin:[cx,cy]};
}

// The ring is star-shaped around the origin. A pan past a concave edge
// returns the centre just inside that edge without changing the bearing.
export function limitCenter({ring,origin:[cx,cy]},[lng,lat]){
  const dx=lng-cx,dy=lat-cy;
  let reach=Infinity;
  for(let i=0;i<ring.length;i++){
    const [x,y]=ring[i],[u,v]=ring[(i+1)%ring.length];
    const det=dx*(v-y)-dy*(u-x);
    if(Math.abs(det)<1e-18)continue;
    const t=((x-cx)*(v-y)-(y-cy)*(u-x))/det;
    const k=((x-cx)*dy-(y-cy)*dx)/det;
    if(t>0&&k>=-1e-8&&k<=1+1e-8)reach=Math.min(reach,t);
  }
  return reach<1-1e-7?[cx+dx*reach*.95,cy+dy*reach*.95]:[lng,lat];
}

// At high zoom a corner can pass behind the camera. Clip just beyond the
// lower screen edge before projection to keep the polygon winding stable.
export function clipForeground(ring,a,b,center){
  const side=([x,y])=>(b.lng-a.lng)*(y-a.lat)-(b.lat-a.lat)*(x-a.lng);
  const sign=Math.sign(side([center.lng,center.lat]));
  const clipped=[];
  let prev=ring.at(-1),d=side(prev)*sign;
  for(const point of ring){
    const next=side(point)*sign;
    if((d<0)!==(next<0)){
      const t=d/(d-next);
      clipped.push([prev[0]+t*(point[0]-prev[0]),prev[1]+t*(point[1]-prev[1])]);
    }
    if(next>=0)clipped.push(point);
    prev=point;d=next;
  }
  return clipped;
}

function paintBoard(map,ring,ctx,w,h){
  if(!w||!h)return;
  const front=h+Math.max(100,h*.28);
  const points=clipForeground(ring,map.unproject([0,front]),map.unproject([w,front]),map.getCenter());
  const shape=new Path2D();
  for(const p of points){
    const {x,y}=map.project(p);
    shape.lineTo(x,y);
  }
  shape.closePath();
  const outside=new Path2D(shape);
  outside.rect(0,0,w,h);
  ctx.save();
  ctx.clip(outside,'evenodd');
  ctx.fillStyle=document.documentElement.dataset.theme==='dark'?'#253835':'#a7bfba';
  ctx.fillRect(0,0,w,h);
  const depth=2+5*Math.sin(map.getPitch()*Math.PI/180);
  ctx.save();
  ctx.translate(0,depth);
  ctx.shadowColor='#22423980';ctx.shadowBlur=15;ctx.shadowOffsetX=5;ctx.shadowOffsetY=8;
  ctx.fillStyle='#536b44';ctx.fill(shape);
  ctx.restore();
  ctx.strokeStyle='#7d9655';ctx.lineWidth=3;ctx.stroke(shape);
  ctx.restore();
  return shape;
}

export function mountCourseBoard(map,readLines,closeOptions,baseLayers){
  const button=document.getElementById('courseBoard');
  const reset=document.getElementById('boardReset');
  const terrain=document.getElementById('terrainToggle');
  const satellite=document.getElementById('satelliteToggle');
  const controller=new window.AbortController();
  const on=(target,type,fn,capture=false)=>target.addEventListener(type,fn,{capture,signal:controller.signal});
  let board=null,previous=null,shape=null;
  const labelLayers=baseLayers.filter(layer=>layer.type==='symbol').map(layer=>layer.id);
  const background=baseLayers.find(layer=>layer.type==='background')?.id;
  const savedLabels=new Map();
  function labels(visible){
    if(!visible){
      for(const id of labelLayers)if(map.getLayer(id)){
        savedLabels.set(id,map.getLayoutProperty(id,'visibility')||'visible');
        map.setLayoutProperty(id,'visibility','none');
      }
      if(background){
        previous.background=map.getPaintProperty(background,'background-color');
        map.setPaintProperty(background,'background-color','#c5d998');
      }
    }else{
      for(const [id,value] of savedLabels)if(map.getLayer(id))map.setLayoutProperty(id,'visibility',value);
      savedLabels.clear();
      if(background)map.setPaintProperty(background,'background-color',previous.background);
    }
  }
  function toggle(input,value){
    if(input.disabled)return;
    if(input.checked===value)return;
    input.checked=value;
    input.dispatchEvent(new Event('change'));
  }
  function fit(){
    if(!board)return;
    const {clientWidth:w,clientHeight:h}=map.getCanvas();
    if(!w||!h)return;
    board.minZoom=null;
    const bearing=w<h*.72?-60:-32;
    const camera=map.cameraForBounds(board.bounds,{bearing,padding:Math.min(64,w*.1,h*.14),maxZoom:16});
    if(!camera)return;
    map.stop();
    map.jumpTo({...camera,pitch:42,bearing});
    // A geographic bounding box leaves large empty corners when rotated.
    // Refine against the actual silhouette, including perspective foreshortening.
    for(let i=0;i<3;i++){
      const projected=board.ring.map(p=>map.project(p));
      const xs=projected.map(p=>p.x),ys=projected.map(p=>p.y);
      const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
      const scale=Math.min((w-Math.min(104,w*.19))/(right-left),(h-Math.min(210,h*.32))/(bottom-top));
      if(!Number.isFinite(scale)||scale<=0)break;
      const center=map.unproject([(left+right)/2,(top+bottom)/2]);
      const zoom=Math.min(16,map.getZoom()+Math.max(-.8,Math.min(.8,.82*Math.log2(scale))));
      map.jumpTo({center,zoom});
    }
    board.minZoom=map.getZoom()-1;
  }
  function leave(restore){
    if(!board)return;
    board=null;shape=null;
    reset.hidden=true;
    labels(true);
    button.setAttribute('aria-pressed','false');
    delete map.getContainer().dataset.courseBoard;
    if(restore){
      toggle(terrain,previous.terrain);
      toggle(satellite,previous.satellite);
      map.jumpTo(previous.camera);
    }
    map.triggerRepaint();
  }
  function refresh(){
    const lines=button.disabled?[]:readLines();
    button.hidden=!lines.length;
    if(!lines.length){leave(true);return;}
    if(!board)return;
    const updated=boardGeometry(lines);
    if(!updated){leave(true);return;}
    if(updated.ring.some(([x,y],i)=>x!==board.ring[i][0]||y!==board.ring[i][1])){
      board=updated;
      fit();
    }
  }
  on(button,'click',()=>{
    closeOptions();
    if(board){leave(true);return;}
    const geometry=boardGeometry(readLines());
    if(!geometry)return;
    map.stop();
    previous={terrain:terrain.checked,satellite:satellite.checked,camera:{
      center:map.getCenter(),zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing(),
    }};
    toggle(satellite,false);toggle(terrain,true);
    board=geometry;
    labels(false);
    map.getContainer().dataset.courseBoard='true';
    button.setAttribute('aria-pressed','true');
    reset.hidden=false;
    fit();
  });
  on(reset,'click',fit);

  on(document,'board-fit',fit);
  on(document,'trail-courses',refresh);
  on(satellite,'change',()=>{if(satellite.checked)leave(false);});
  on(terrain,'change',()=>{if(!terrain.checked)leave(false);});
  on(document.getElementById('flyRelief'),'click',()=>leave(false));
  let context;
  function guard(event){
    if(!shape)return;
    const rect=map.getCanvas().getBoundingClientRect();
    const point=event.touches?.[0]||event;
    const x=(point.clientX-rect.left)*context.canvas.width/rect.width;
    const y=(point.clientY-rect.top)*context.canvas.height/rect.height;
    if(!context.isPointInPath(shape,x,y))event.stopImmediatePropagation();
  }
  for(const type of ['touchstart','mousedown','click','dblclick','contextmenu'])on(map.getCanvasContainer(),type,guard,true);
  function constrain(){
    if(!board)return;
    if(board.minZoom==null)return;
    const {lng,lat}=map.getCenter();
    const [x,y]=limitCenter(board,[lng,lat]);
    const zoom=Math.max(map.getZoom(),board.minZoom);
    if(Math.abs(x-lng)+Math.abs(y-lat)>1e-8||zoom>map.getZoom()+1e-7)map.jumpTo({center:[x,y],zoom});
  }
  map.on('moveend',constrain);
  map.on('resize',fit);
  refresh();
  return {
    paint(ctx,w,h){if(board){context=ctx;shape=paintBoard(map,board.ring,ctx,w,h);}},
    dispose(){
      controller.abort();
      map.off('moveend',constrain);map.off('resize',fit);
      leave(true);button.hidden=true;
    },
  };
}
