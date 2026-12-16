import { normalize, routePosition } from '../domain.js';
import { courseStops } from '../features/race/checkpoints.mjs';
import { kilometerFeatures } from '../map/kilometers.mjs';
import { detectJunctions, isRing, roadNetwork } from './analysis-junctions.mjs';
import { branchCount, cosine, courseArms, diff, forWayEdges, intersection, point, sample, wayArms } from './analysis-geometry.mjs';

const separated = t => Boolean((t.bridge && t.bridge!=='no') || (t.tunnel && t.tunnel!=='no') || Number(t.layer || 0) || ['underground','overground'].includes(t.location));
const path = t => /^(path|footway|bridleway|track|cycleway|steps|pedestrian)$/.test(t.highway);
const technical = t => t.highway==='steps' || (t.sac_scale && t.sac_scale!=='hiking') || /^(very_bad|horrible|very_horrible|impassable)$/.test(t.smoothness);
const roadName = t => {
  const ref = String(t.ref || '').trim();
  const kind = normalize(t.classification);
  if (/^D\s*\d/i.test(ref) || kind.includes('departemental')) return 'route départementale';
  if (/^(VC|C)\s*\d/i.test(ref) || kind.includes('communal')) return 'voie communale';
  return 'voie routière';
};

function detectWays(ways,index,add) {
  const structures = new Set(), hits = [], access = new Map(), technicalZones = new Map();
  const network=roadNetwork(ways.filter(({tags:t})=>t.highway && !path(t) && !separated(t) && t.area!=='yes' &&
    !['construction','proposed','abandoned','service'].includes(t.highway) && !['private','no'].includes(t.access)));
  for (const { tags,coords,source } of ways) {
    if (tags.tourism==='viewpoint' && coords[0] && index.visits(coords[0],15).length)
      add(coords[0],'Photographie','Point de vue','Basse','Moyenne','Point de vue cartographié près du tracé.','Vérifier le cadrage et le recul disponible.',source);
  }
  forWayEdges(ways,index,(way,edge,i) => {
    const t=way.tags;
    if (t.area==='yes' || ['construction','proposed','abandoned'].includes(t.highway)) return;
    const elevated=separated(t);
    const isPath=path(t);
    for (const part of index.nearby(edge.mid,30)) {
      if (index.distance(edge.mid,part.mid)>26) continue;
      const parallel=Math.abs(cosine(part.v,edge.v))>.9;
      if (elevated || (technical(t) && parallel)) {
        const pos=routePosition([edge.a,edge.b],point(part.mid));
        const other=routePosition([part.a,part.b],point(edge.mid));
        if (parallel && Math.min(pos?.distanceKm ?? Infinity,other?.distanceKm ?? Infinity)<.008) {
          if (elevated) structures.add(part);
          else if (!technicalZones.has(way.source)) {
            technicalZones.set(way.source,true);
            add(part.mid,'Surveillance','Passage technique','Haute','Moyenne',
              'Tracé proche d’un tronçon marqué ' + (t.sac_scale || t.smoothness || 'escalier') + '.',
              'Reconnaître le passage et vérifier les possibilités d’assistance.',way.source);
          }
        }
        if (elevated) continue;
      }
      if (!isPath && t.highway && t.access!=='private' && t.access!=='no') {
        if (!access.has(part.line)) access.set(part.line,new Set());
        access.get(part.line).add(Math.floor(part.km*10));
      }
      const hit=intersection(part,edge);
      if (!hit) continue;
      if (isRing(t)) {
        network.rings.get(way)?.hits.push({part,coords:hit.coords});
        continue;
      }
      // Reject a bend touching the road and leaving on the same side.
      const km=part.km-part.line.offset+hit.t*part.span;
      const side = d => {
        const v=diff(index.project(sample(part.line,d).coords),edge.xy);
        return v[0]*edge.v[1]-v[1]*edge.v[0];
      };
      if (km>.012 && km<part.line.distance-.012 && side(km-.012)*side(km+.012)>0) continue;
      const branches=t.highway && branchCount(m=>[
        ...courseArms(index,part.line,km,m),...wayArms(index,way.coords,i,hit.coords,m),
      ]);
      if (t.highway && !branches) continue;
      hits.push({ tags:t, source:way.source, direction:edge.v, coords:hit.coords, part, branches });
    }
  });
  const onStructure = (part,coords) => structures.size>0 && index.nearby(coords,18).some(p=>
    p.line===part.line && Math.abs(p.km-part.km)<.04 && structures.has(p) && index.distance(p.mid,coords)<18);
  const roads = [];
  const rings=detectJunctions(network,index,onStructure,add);
  for (const { tags:t, coords,source,direction,part,branches } of hits) {
    if (onStructure(part,coords)) continue;
    if (t.highway && rings.some(h=>index.distance(h.coords,coords)<12)) continue;
    if (t.waterway) {
      add(coords,'Sécurité','Franchissement d’eau','Haute','Moyenne','Intersection avec un cours d’eau cartographié.',
        'Vérifier le niveau, la présence d’un ouvrage ou d’un gué et les conditions de passage.',source);
    } else if (path(t)) {
      add(coords,'Orientation','Carrefour de chemins','Normale','Moyenne','Intersection transversale avec un chemin.',
        'Vérifier si la direction est lisible pour les coureurs.',source,branches);
    } else if (t.highway) {
      const kind=roadName(t);
      const junction=roads.some(r=>r.source!==source && Math.abs(cosine(direction,r.direction))<.94 && index.distance(r.coords,coords)<12);
      roads.push({source,coords,direction});
      add(coords,'Sécurité',junction?'Intersection routière':'Traversée de ' + kind,'Haute','Moyenne',
        'Intersection en plan avec une ' + kind + (t.ref?' '+t.ref:'') + (t.name?' · '+t.name:'') + '.',
        'Confirmer le niveau de franchissement, la circulation et la visibilité sur place.',source,branches,
        {place:[t.ref,t.name].filter(Boolean).join(' · ')});
    }
  }
  return {access,onStructure};
}

function sharedSections(line,index,add,onStructure) {
  const branchesAt=(km,other,targetKm)=>branchCount(m=>[
    ...courseArms(index,line,km,m),...courseArms(index,other.line,targetKm,m),
  ]);
  const matches = new Map();
  for (const part of line.edges) {
    for (const other of index.nearby(part.mid,22)) {
      const target = other.line.route;
      const repeat=target===line.route;
      if (repeat ? other.km-part.km<.08 : target.course.id<line.route.course.id) continue;
      if (index.distance(part.mid,other.mid)>22) continue;
      const hit=intersection(part,other);
      if (hit) {
        if (onStructure(part,hit.coords) || onStructure(other,hit.coords)) continue;
        const km=part.km-line.offset+hit.t*part.span, targetKm=other.km-other.line.offset+hit.u*other.span;
        const a=sample(line,km).elevation, b=sample(other.line,targetKm).elevation;
        if (a!==null && b!==null && Math.abs(a-b)>6) continue;
        const branches=branchesAt(km,other,targetKm);
        if (!branches) continue;
        add(hit.coords,'Orientation',repeat?'Croisement de boucle':'Croisement de courses','Haute','Moyenne',
          repeat?'Le parcours repasse au même endroit dans une autre direction.':'Deux tracés se coupent en plan.',
          'Confirmer que les flux se rencontrent au même niveau et vérifier le balisage.',undefined,branches);
      } else if (!repeat && Math.abs(cosine(part.v,other.v))>.96) {
        const pos=routePosition([other.a,other.b],point(part.mid));
        if (!pos || pos.distanceKm>.004) continue;
        const a=sample(line,part.km-line.offset+part.span/2).elevation;
        const b=sample(other.line,other.km-other.line.offset+pos.progress*other.span).elevation;
        if (a!==null && b!==null && Math.abs(a-b)>6) continue;
        if (!matches.has(target)) matches.set(target,new Map());
        const parts=matches.get(target);
        if (!parts.has(part) || pos.distanceKm<parts.get(part).distance) parts.set(part,{other,distance:pos.distanceKm});
      }
    }
  }
  for (const [target,parts] of matches) {
    let run=[];
    function flush() {
      if (!run.length) return;
      const start=run[0], end=run.at(-1), span=end.km+end.span-start.km;
      if (span>=.055) {
        const fact='Portion commune probable de ' + Math.round(span*1000) + ' m avec ' + target.course.name + '.';
        const risk='Contrôler les chemins parallèles, le sens de passage et la signalisation.';
        // A gap in GPS matching, a common start or a common finish is not a fork.
        for (const [part,coords,km,joining] of [[start,start.a,start.km-line.offset,true],[end,end.b,end.km+end.span-line.offset,false]]) {
          const {other}=parts.get(part);
          if (onStructure(part,coords) || onStructure(other,coords)) continue;
          const closest=routePosition([other.a,other.b],point(coords));
          if (!closest || closest.distanceKm>.010) continue;
          const targetKm=other.km-other.line.offset+closest.progress*other.span;
          const branches=branchesAt(km,other,targetKm);
          if (branches) add(coords,'Orientation',joining?'Jonction de parcours':'Séparation de parcours',
            joining?'Normale':'Haute','Moyenne',fact,risk,undefined,branches);
        }
      }
      run=[];
    }
    for (const part of parts.keys()) {
      if (run.length && part.km-run.at(-1).km-run.at(-1).span>.012) flush();
      run.push(part);
    }
    flush();
  }
}

export function detect(routes,index,ways,state,add,describeTurn) {
  const {access,onStructure}=detectWays(ways,index,add);
  for (const line of index.lines) sharedSections(line,index,add,onStructure);
  for (const line of index.lines) {
    let lastSlope=-1,lastTurn=-1;
    for (let d=.025;d<line.distance-.025;d+=.0125) {
      const a=sample(line,d-.025), c=sample(line,d+.025);
      if (d-lastTurn>.075 && cosine(...courseArms(index,line,d))>-.1) {
        describeTurn(sample(line,d).coords);
        lastTurn=d;
      }
      if (a.elevation===null || c.elevation===null) continue;
      const grade=Math.round((c.elevation-a.elevation)*2);
      if (Math.abs(grade)>=15 && d-lastSlope>.25) {
        add(sample(line,d).coords,'Surveillance',grade<0?'Forte descente':'Forte montée','Haute','Moyenne',
          'Pente estimée à ' + grade + ' % sur 50 m.','Contrôler le sol et la précision de l’altimétrie.','Altitudes de la trace');
        lastSlope=d;
      }
    }
    const bins=access.get(line);
    if (bins?.size) {
      let previous=null;
      for (const bin of [...bins].sort((a,b)=>a-b)) {
        if (previous!==null && bin-previous>=25) {
          const km=(bin+previous)/20-line.offset;
          add(sample(line,km).coords,'Logistique','Accès à vérifier','Normale','Faible',
            'Plus de 2 km entre deux proximités de voies routières cartographiées.',
            'Rechercher des accès intermédiaires et vérifier leur praticabilité.','Voirie cartographiée');
        }
        previous=bin;
      }
    }
  }
  for (const { course,segments,distance } of routes) {
    const stops = segments.length===1 ? courseStops({posts:[],aidStations:state.aidStations},course,segments[0]).stops : [];
    for (const f of kilometerFeatures(segments,course)) {
      const km=f.properties.km;
      if (km%5 || distance-km<2 || stops.some(s=>Math.abs(s.km-km)<1.5)) continue;
      add(f.geometry.coordinates,'Ravitaillement','Ravitaillement potentiel','Basse','Faible',
        'Repère kilométrique ' + km + ' du parcours ' + course.name + '.',
        'Vérifier les besoins, les ravitaillements voisins et l’accès pour les livraisons.');
    }
    add(segments.at(-1).at(-1),'Animation','Accueil à l’arrivée','Basse','Élevée',
      'Fin de la trace de ' + course.name + '.','Confirmer la ligne d’arrivée et l’espace disponible.');
  }
}
