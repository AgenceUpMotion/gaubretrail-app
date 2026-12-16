import { coordinates, routePosition } from '../domain.js';
import { branchCount, courseArms, point, sample, wayArms } from './analysis-geometry.mjs';

export const isRing = tags => ['roundabout','circular'].includes(tags.junction) || tags.highway==='mini_roundabout';
const key = c => c[0]+','+c[1];

// IGN and OSM split the same street at junctions. Keep both outgoing
// directions at the shared node, even when the GPX misses it by a few metres.
export function roadNetwork(ways) {
  const nodes=new Map();
  for (const way of ways) {
    way.coords.forEach((coords,i)=>{
      if (!coords || !coordinates(point(coords))) return;
      const id=key(coords);
      if (!nodes.has(id)) nodes.set(id,{coords,edges:[]});
      const {edges}=nodes.get(id);
      if (i>0) edges.push({way,i,side:0});
      if (i+1<way.coords.length) edges.push({way,i:i+1,side:1});
    });
  }
  const rings=new Map();
  for (const way of ways) {
    if (!isRing(way.tags) || rings.has(way)) continue;
    const ring={members:new Set([way]),hits:[],refs:new Set()};
    for (const member of ring.members) {
      rings.set(member,ring);
      if (member.tags.ref) ring.refs.add(member.tags.ref);
      for (const c of member.coords) {
        if (!c) continue;
        const node=nodes.get(key(c));
        if (!node) continue;
        node.ring=ring;
        for (const edge of node.edges) {
          if (isRing(edge.way.tags)) ring.members.add(edge.way);
          if (edge.way.tags.ref) ring.refs.add(edge.way.tags.ref);
        }
      }
    }
  }
  return {nodes,rings};
}

function nearTrace(index,coords,onStructure) {
  const matches=new Map();
  for (const part of index.nearby(coords,15)) {
    if (index.distance(part.mid,coords)>15) continue;
    const pos=routePosition([part.a,part.b],point(coords));
    if (!pos || pos.distanceKm>.004 || onStructure(part,coords)) continue;
    if (matches.get(part.line)?.distance<=pos.distanceKm) continue;
    const km=part.km-part.line.offset+pos.progress*part.span;
    matches.set(part.line,{part,km,coords:sample(part.line,km).coords,distance:pos.distanceKm});
  }
  return matches.values();
}

export function detectJunctions(network,index,onStructure,add) {
  const {nodes,rings}=network;
  for (const {coords,edges,ring} of nodes.values()) {
    if (!ring && (edges.length<2 || edges.every(e=>e.way===edges[0].way))) continue;
    for (const hit of nearTrace(index,coords,onStructure)) {
      if (ring) {
        ring.hits.push(hit);
        continue;
      }
      const line=hit.part.line;
      const outgoing=({way,i,side},m)=>wayArms(index,way.coords,i,coords,m)[side];
      let branches=0;
      for (let i=0;i<edges.length && !branches;i++) for (let j=i+1;j<edges.length && !branches;j++) {
        branches=branchCount(m=>[...courseArms(index,line,hit.km,m),outgoing(edges[i],m),outgoing(edges[j],m)]);
      }
      if (!branches) continue;
      const names=[...new Set(edges.flatMap(({way})=>[way.tags.ref,way.tags.name]).filter(Boolean))];
      add(hit.coords,'Sécurité','Intersection routière','Haute','Moyenne',
        'Tracé à moins de 4 m d’une jonction routière'+(names.length?' · '+names.join(' / '):'')+'.',
        'Vérifier le cheminement, la circulation et la visibilité sur place.',
        [...new Set(edges.map(e=>e.way.source))].join(', '),branches,{place:names.join(' / ')});
      break;
    }
  }
  const detected=[];
  for (const ring of new Set(rings.values())) {
    const hits=ring.hits.filter(h=>!onStructure(h.part,h.coords));
    if (!hits.length) continue;
    // Choose a point on the observed passage, never the central island.
    const center=[0,1].map(k=>hits.reduce((sum,h)=>sum+h.coords[k],0)/hits.length);
    const anchor=hits.reduce((a,b)=>index.distance(a.coords,center)<index.distance(b.coords,center)?a:b);
    const refs=[...ring.refs].join(' / ');
    add(anchor.coords,'Sécurité','Rond-point','Haute','Moyenne',
      'Le tracé coupe ou longe un giratoire cartographié'+(refs?' · '+refs:'')+'.',
      'Repérer les entrées et sorties empruntées, vérifier les traversées et les besoins par accès.',
      [...ring.members].map(way=>way.source).join(', '),0,{junction:'roundabout',place:refs});
    detected.push(...hits);
  }
  return detected;
}
