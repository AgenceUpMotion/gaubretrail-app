import {profile} from '../domain.js';

export function traceSegments(geo){
  if(geo?.type==='FeatureCollection')return geo.features.flatMap(traceSegments);
  if(geo?.type==='Feature')return traceSegments(geo.geometry);
  if(geo?.type==='LineString')return [geo.coordinates];
  return geo?.type==='MultiLineString'?geo.coordinates:[];
}

export function courseCoordinates(course, traces = {}) {
  return traceSegments(course.geojson || traces[course.id]).filter(segment => segment.length >= 2);
}

export const courseColor=course=>course.color||'#16875f';

export function kilometerFeatures(segments,course){
  const features=[];
  let travelled=0,km=1;
  for(const segment of segments){
    const {points,distance}=profile(segment);
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(b.distance===a.distance)continue;
      while(travelled+b.distance>=km){
        const t=(km-travelled-a.distance)/(b.distance-a.distance);
        const coordinates=[0,1].map(j=>a.coordinate[j]+t*(b.coordinate[j]-a.coordinate[j]));
        features.push({type:'Feature',properties:{km,courseId:course.id,color:courseColor(course)},geometry:{type:'Point',coordinates}});
        km++;
      }
    }
    travelled+=distance;
  }
  return features;
}

export function markerStep(zoom, thresholds=[11,12.5,13.6]){
  return zoom<thresholds[0]?10:zoom<thresholds[1]?5:zoom<thresholds[2]?2:1;
}

export function badgePosition(x,y,occupied,width,height){
  const offsets=[[0,-21],[32,-21],[-32,-21],[0,-55],[32,-55],[-32,-55],[0,22],[32,22],[-32,22]];
  let best,score=Infinity;
  for(const [dx,dy] of offsets){
    const cx=Math.max(16,Math.min(width-16,x+dx)),cy=Math.max(16,Math.min(height-16,y+dy));
    let overlap=0;
    for(const p of occupied)overlap+=Math.max(0,31-Math.abs(cx-p.cx))*Math.max(0,32-Math.abs(cy-p.cy));
    if(overlap<score){score=overlap;best={cx,cy};}
    if(!score)break;
  }
  return best;
}

// Screen-space paint avoids the shared WebGL depth buffer. MapLibre projects
// each original coordinate with the current terrain, pitch and exaggeration.
export function mountKilometers(map,read,paintBoard){
  const canvas=document.createElement('canvas');
  canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  canvas.setAttribute('aria-hidden','true');
  map.getCanvasContainer().append(canvas);
  const ctx=canvas.getContext('2d');
  function paint(){
    const {clientWidth:w,clientHeight:h}=map.getCanvas();
    const scale=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
      canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
      ctx.setTransform(scale,0,0,scale,0,0);
    }
    ctx.clearRect(0,0,w,h);
    paintBoard?.(ctx,w,h);
    const step=markerStep(map.getZoom()),badges=[];
    for(const {geometry,properties:{km,color}} of read()){
      if(km%step)continue;
      const {x,y}=map.project(geometry.coordinates);
      if(!(x>=0&&x<=w&&y>=0&&y<=h))continue;
      const {cx,cy}=badgePosition(x,y,badges,w,h);
      badges.push({cx,cy,km,color});
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(cx,cy);
      ctx.strokeStyle='#151515';ctx.lineWidth=5;ctx.stroke();
      ctx.strokeStyle=color;ctx.lineWidth=2.5;ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,3,0,2*Math.PI);
      ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#151515';ctx.lineWidth=1.5;ctx.stroke();
    }
    for(const {cx,cy,km,color} of badges){
      ctx.beginPath();ctx.roundRect(cx-14,cy-15,28,29,9);
      ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#151515';ctx.lineWidth=1.8;ctx.stroke();
      ctx.beginPath();ctx.roundRect(cx-10,cy-11,20,21,5);
      ctx.fillStyle='#fff7e8';ctx.fill();
      ctx.fillStyle='#151515';ctx.textAlign='center';ctx.font='900 13px Arial';
      ctx.fillText(km,cx,cy+1,19);ctx.font='bold 8px Arial';ctx.fillText('KM',cx,cy+9);
    }
  }
  map.on('render',paint);
  map.triggerRepaint();
  return ()=>{map.off('render',paint);canvas.remove();};
}

// Accumulate distance and ascent only within continuous parts of a route.
export function routeProfile(segments) {
  const points = [];
  let distance = 0, gain = 0, loss = 0;
  for (const segment of segments) {
    const part = profile(segment);
    for (const point of part.points) {
      point.distance += distance;
      points.push(point);
    }
    distance += part.distance;
    gain = gain === null || part.gain === null ? null : gain + part.gain;
    loss = loss === null || part.loss === null ? null : loss + part.loss;
  }
  return { points, distance, gain, loss };
}

export function nearestProfileIndex(points, distance) {
  let lo = 0, hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].distance < distance) lo = mid + 1;
    else hi = mid;
  }
  return lo && distance - points[lo - 1].distance < points[lo].distance - distance ? lo - 1 : lo;
}
