import { coordinates, coordinateAtProgress, profile, routePosition } from '../domain.js';
import { HttpError } from './errors.mjs';

export const point = ([lng,lat]) => ({ lng,lat });
export const pair = ({ lng,lat }) => [lng,lat];
export const length = v => Math.hypot(...v);
export const diff = (a,b) => [a[0]-b[0], a[1]-b[1]];
const cross = (a,b) => a[0]*b[1]-a[1]*b[0];
export const cosine = (a,b) => (a[0]*b[0]+a[1]*b[1])/(length(a)*length(b));
const mix = (a,b,t) => a.slice(0,2).map((v,i) => v + (b[i]-v)*t);
const tooLarge = () => { throw new HttpError(422,'Zone trop dense ou trop étendue. Réduisez la sélection de parcours.'); };

export function intersection(a,b) {
  const den = cross(a.v,b.v);
  // Shallow angles are frequently GPS oscillation along a road.
  if (!den || Math.abs(den) < .34 * length(a.v) * length(b.v)) return null;
  const delta = diff(b.xy,a.xy);
  const t = cross(delta,b.v)/den, u = cross(delta,a.v)/den;
  if (Math.min(t,u) < -1e-7 || Math.max(t,u) > 1.0000001) return null;
  return { coords: mix(a.a,a.b,t), t, u };
}

export function spatialIndex(routes) {
  const [lon,lat] = routes[0].segments[0][0];
  const scale = 111320 * Math.cos(lat*Math.PI/180);
  const project = ([x,y]) => [(x-lon)*scale,(y-lat)*111320];
  const distance = (a,b) => length(diff(project(a),project(b)));
  const cells = new Map(), lines = [];
  let budget = 4000000, edgeCount = 0;
  function nearby(coords, radius = 30) {
    const [x,y] = project(coords), result = [];
    for (let i=Math.floor((x-radius)/50); i<=Math.floor((x+radius)/50); i++)
      for (let j=Math.floor((y-radius)/50); j<=Math.floor((y+radius)/50); j++) {
        const cell = cells.get(i+','+j);
        if (!cell) continue;
        budget -= cell.length;
        if (budget < 0) tooLarge();
        for (const edge of cell) result.push(edge);
      }
    return result;
  }
  function edge(a,b) {
    const xy = project(a);
    return { a,b,xy,v:diff(project(b),xy),mid:mix(a,b,.5) };
  }
  // Subdivide long edges for a bounded midpoint grid. Never join separate GPX segments.
  for (const route of routes) {
    route.distance = 0;
    for (const coords of route.segments) {
      const stats = profile(coords);
      if (!stats.distance) continue;
      const line = { route, coords, ...stats, offset:route.distance, edges:[] };
      lines.push(line);
      route.distance += stats.distance;
      if (route.distance > 500) tooLarge();
      for (let i=1;i<coords.length;i++) {
        const start = stats.points[i-1].distance, span = stats.points[i].distance-start;
        const count = Math.ceil(span*1000/20);
        edgeCount += count;
        if (edgeCount>180000) tooLarge();
        for (let j=0;j<count;j++) {
          const a = mix(coords[i-1],coords[i],j/count), b = mix(coords[i-1],coords[i],(j+1)/count);
          const part = { ...edge(a,b), line, km:line.offset+start+span*j/count, span:span/count };
          const key = project(part.mid).map(n=>Math.floor(n/50)).join(',');
          if (!cells.has(key)) cells.set(key,[]);
          cells.get(key).push(part);
          line.edges.push(part);
        }
      }
    }
    if (!route.distance) throw new HttpError(422,'Trace sans longueur mesurable · ' + route.course.name);
  }

  function visits(coords, radius = 20) {
    const hits = [];
    for (const edge of nearby(coords,radius+12)) {
      const location = routePosition([edge.a,edge.b],point(coords));
      if (!location || location.distanceKm*1000 > radius) continue;
      const km = edge.km + location.progress*edge.span;
      hits.push({ route:edge.line.route, km, distance:location.distanceKm });
    }
    hits.sort((a,b) => a.distance-b.distance);
    const closest = [];
    for (const h of hits) {
      if (!closest.some(p=>p.route===h.route && Math.abs(p.km-h.km)<Math.max(.06,radius*.0025))) closest.push(h);
      if (closest.length>100) tooLarge();
    }
    return closest.sort((a,b)=>a.km-b.km);
  }
  return { lines, visits, nearby, project, distance, edge };
}

// Interpolate inside the original segment using the shared GPS distance model.
export function sample(line,km) {
  const pts = line.points;
  let lo=0, hi=pts.length-1;
  while (hi-lo>1) {
    const mid=(lo+hi)>>1;
    if (pts[mid].distance<km) lo=mid;
    else hi=mid;
  }
  const a=pts[lo], b=pts[hi], ratio=Math.max(0,Math.min(1,(km-a.distance)/(b.distance-a.distance||1)));
  const elevation = a.elevation!==null && b.elevation!==null ? a.elevation+(b.elevation-a.elevation)*ratio : null;
  return { coords:coordinateAtProgress([a.coordinate,b.coordinate],ratio), elevation };
}

// Look beyond the segments that happen to touch. Two copies of the same
// bend (including the reverse direction) still only have two distinct arms.
export function courseArms(index,line,km,meters=25) {
  const center=index.project(sample(line,km).coords);
  return [-1,1].map(side=>diff(index.project(sample(line,km+side*meters/1000).coords),center));
}

// Walk the original way on both sides, including around a vertex. The short
// edges in the spatial index are only for finding candidates.
export function wayArms(index,coords,i,hit,meters) {
  const center=index.project(hit);
  return [-1,1].map(side=>{
    let arm=[0,0], left=meters;
    for (let j=side===1?i:i-1; j>=0 && j<coords.length && left>0; j+=side) {
      if (!coords[j] || !coordinates(point(coords[j]))) break;
      const next=diff(index.project(coords[j]),center);
      const delta=diff(next,arm), step=length(delta);
      if (step>=left) return arm.map((value,k)=>value+delta[k]*left/step);
      arm=next;
      left-=step;
    }
    return arm;
  });
}

export function branchCount(armsAt) {
  // Keep the same directions at both scales. A single GPS deviation in a
  // bend can look like a fork at 25 m and disappear again at 45 m.
  const near=armsAt(25);
  let far;
  const distinct=(i,j)=>{
    if (length(near[i])<5 || length(near[j])<5 || cosine(near[i],near[j])>=.9) return false;
    far ??= armsAt(45);
    return cosine(far[i],far[j])<.9;
  };
  // At most four arms (two per line). Check for three distinct directions to include T junctions.
  const triple=(a,b,c)=>distinct(a,b) && distinct(a,c) && distinct(b,c);
  if (triple(0,1,2)) return distinct(0,3) && distinct(1,3) && distinct(2,3) ? 4 : 3;
  return triple(0,1,3) || triple(0,2,3) || triple(1,2,3) ? 3 : 0;
}

export function forWayEdges(ways, index, visit) {
  let count = 0;
  for (const way of ways) for (let i=1;i<way.coords.length;i++) {
    const a=way.coords[i-1], b=way.coords[i];
    if (!a || !b || !coordinates(point(a)) || !coordinates(point(b))) continue;
    const steps=Math.ceil(index.distance(a,b)/30);
    if (steps>2000) continue;
    count += steps;
    if (count>400000) tooLarge();
    for (let j=0;j<steps;j++) visit(way,index.edge(mix(a,b,j/steps),mix(a,b,(j+1)/steps)),i);
  }
}
