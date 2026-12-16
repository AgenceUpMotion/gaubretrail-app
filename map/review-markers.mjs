// Spread overlapping labels in screen space only. The map and the saved post
// always use the original geographic point. Recalculate after a zoom or pan.
const spacing = 38;
const offsets = [spacing,2*spacing].flatMap(radius=>{
  const count=radius===spacing?6:12;
  return Array.from({length:count},(_,i)=>{
    const angle=i*2*Math.PI/count;
    return [Math.round(radius*Math.cos(angle)),Math.round(radius*Math.sin(angle))];
  });
});

function grid() {
  const cells=new Map();
  const key=(x,y)=>Math.floor(x/spacing)+','+Math.floor(y/spacing);
  return {
    add(p) {
      const cell=key(p.x,p.y);
      if (!cells.has(cell)) cells.set(cell,[]);
      cells.get(cell).push(p);
    },
    close(x,y,except) {
      for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) {
        const points=cells.get(key(x+i*spacing,y+j*spacing));
        if (points?.some(p=>p!==except && (p.x-x)**2+(p.y-y)**2<spacing**2)) return true;
      }
      return false;
    },
  };
}

export function markerOffsets(points,width,height) {
  const anchors=grid(), labels=grid();
  for (const p of points) anchors.add(p);
  return points.map(p=>{
    if (p.x<0 || p.y<0 || p.x>width || p.y>height) return [0,0];
    const inside=(x,y)=>x>=20 && x<=width-20 && y>=20 && y<=height-20 &&
      !(x<130 && y<70) && !(x>width-68 && y<106) && y<height-55;
    const free=([dx,dy])=>inside(p.x+dx,p.y+dy) && !labels.close(p.x+dx,p.y+dy);
    let offset=[0,0];
    if (anchors.close(p.x,p.y,p) || !free(offset)) {
      offset=offsets.find(d=>free(d) && !anchors.close(p.x+d[0],p.y+d[1],p)) ||
        offsets.find(free) || offset;
    }
    labels.add({x:p.x+offset[0],y:p.y+offset[1]});
    return offset;
  });
}

export function spreadMarkers(map,markers) {
  const items=Array.from(markers.values());
  const points=items.map(marker=>map.project(marker.getLngLat()));
  const {clientWidth,clientHeight}=map.getContainer();
  markerOffsets(points,clientWidth,clientHeight).forEach(([dx,dy],i)=>{
    const marker=items[i];
    const old=marker.getOffset();
    if (old.x===dx && old.y===dy) return;
    marker.setOffset([dx,dy]);
    const button=marker.getElement();
    button.classList.toggle('has-offset',Boolean(dx || dy));
    // Keep long connectors behind the labels closest to their anchors.
    button.style.setProperty('--marker-layer',String(3-Math.round(Math.hypot(dx,dy)/spacing)));
    button.style.setProperty('--leader-length',Math.max(0,Math.hypot(dx,dy)-16)+'px');
    button.style.setProperty('--leader-angle',Math.atan2(-dy,-dx)+'rad');
  });
}
