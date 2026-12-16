import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempDisposableSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeRoutes } from '../server/route-analysis.mjs';
import { geography } from '../server/analysis-sources.mjs';
import { acceptSuggestions, reconcile, mergeSuggestions, duplicate, previewBatch, reviewRows, isIntersection, matchesPlace } from '../features/analysis/model.mjs';
import { markerOffsets } from '../map/review-markers.mjs';
import { publicData, validate } from '../domain.js';
import { planAssignments } from '../features/planning/model.mjs';
import { seedState } from './helpers.mjs';

const date='2027-03-06', editionId='summer-2026';
const straight=[[0,45],[.01,45]];
const way = (x,tags,source='OpenStreetMap · way/5')=>({source,tags,coords:[[x,44.999],[x,45.001]]});
const road = way(.005,{highway:'secondary',ref:'D 12'});
function scenario(...lines) {
  const state=seedState();
  state.editions.find(e=>e.id===editionId).date=date;
  state.courses=lines.map((coords,i)=>({editionId,id:'c'+i,name:'Parcours '+i,date,distance:1,departureTime:'09:00',
    firstDuration:'01:00',lastDuration:'02:00',geojson:{ type:'FeatureCollection', features:[
      {type:'Feature',properties:{},geometry:{type:'LineString',coordinates:coords}},
    ]}}));
  state.posts=[];state.aidStations=[];state.assignments=[];state.volunteers=[];
  const input={editionId,courseIds:state.courses.map(c=>c.id)};
  return {state,input,analyze:(ways=[],args={})=>analyzeRoutes(state,{...input,...args},c=>c.geojson,{},async()=>({ways,warnings:[],sources:[]}))};
}

test('Croisements routiers et hydrographiques, ouvrages et chemins parallèles',async()=>{
  const {analyze}=scenario(straight);
  const {suggestions}=await analyze([road,way(.001,{highway:'residential',ref:'VC 5'}),
    way(.002,{highway:'primary',bridge:'yes'}),way(.003,{highway:'road',tunnel:'yes'}),
    way(.004,{highway:'path',layer:'1'}),way(.006,{waterway:'stream'}),way(.008,{highway:'track'}),
    {source:'parallèle',tags:{highway:'secondary'},coords:[[0,45.00002],[.01,45.00002]]}]);
  assert.deepEqual(suggestions.map(s=>s.type).sort(),['Traversée de voie communale','Traversée de route départementale',
    'Franchissement d’eau','Carrefour de chemins','Accueil à l’arrivée'].sort());
  const bridge={source:'pont',tags:{highway:'footway',bridge:'yes'},coords:[[.0048,45],[.0052,45]]};
  assert.equal((await analyze([bridge,road])).suggestions.length,1);
});

test('Un giratoire découpé en arcs donne un seul signaleur pour les deux courses, sans inventer de branches',async()=>{
  const ring=[[.0046,45],[.005,45.00028],[.0054,45],[.005,44.99972],[.0046,45]];
  const arcs=ring.slice(1).map((end,i)=>({source:'arc '+i,coords:[ring[i],end],tags:{junction:'roundabout',highway:'secondary',ref:'D 755'}}));
  const {analyze,state}=scenario(straight,straight);
  const {suggestions}=await analyze(arcs);
  const crossings=suggestions.filter(isIntersection);
  assert.equal(crossings.length,1);
  const [s]=crossings;
  assert.equal(s.type,'Rond-point');
  assert.equal(s.passages.length,2);
  assert.equal(s.category,'Sécurité');
  assert.ok(matchesPlace(s,'D755'));
  state.routeSuggestions=suggestions;
  assert.equal(acceptSuggestions(state,editionId,[s.id]).posts[0].postType,'Commissaire');
  assert.equal((await analyze(arcs.map(a=>({...a,tags:{...a.tags,layer:'1'}})))).suggestions.filter(isIntersection).length,0);
  assert.equal((await scenario(straight).analyze([{source:'OSM',tags:{highway:'mini_roundabout'},coords:[[.004,45]]}])).suggestions[0].type,'Rond-point');
});

test('Une rue découpée au niveau du carrefour est reconnue malgré un léger décalage GPS',async()=>{
  const route=[[.001,45],[.00498,45],[.00498,45.003]];
  const street=[0,.005].map(x=>({source:'Rue '+x,tags:{highway:'residential',name:'Rue de l’Aubretière'},coords:[[x,45],[x+.005,45]]}));
  const {suggestions}=await scenario(route).analyze(street);
  assert.equal(suggestions.filter(isIntersection).length,1);
  assert.ok(matchesPlace(suggestions[0],'aubretiere'));
  assert.ok(matchesPlace(suggestions[0],'km 0,31'));
  assert.ok(matchesPlace(suggestions[0],'0.31'));
  assert.ok(!matchesPlace(suggestions[0],'km 0,38'));
  assert.equal(suggestions[0].evidence[0].branches,3);
  assert.equal((await scenario(straight).analyze(street)).suggestions.filter(isIntersection).length,0);
  assert.equal((await scenario(route).analyze(street.map(w=>({...w,tags:{...w.tags,bridge:'yes'}})))).suggestions.filter(isIntersection).length,0);
});

test('Un virage, même partagé ou suivi en sens inverse, ne propose aucun signaleur',async()=>{
  const zigzag=[[0,45],[.003,45],[.003,45.002],[.006,45.002],[.006,45.004],[.009,45.004]];
  const similar=zigzag.map(([x,y])=>[x+.00002,y+.00001]);
  const roadWithTurns={source:'OSM · route',tags:{highway:'secondary'},coords:zigzag};
  for (const lines of [[zigzag],[zigzag,zigzag],[zigzag,similar],[zigzag,[...zigzag].reverse()]]) {
    const {suggestions}=await scenario(...lines).analyze([roadWithTurns]);
    assert.ok(suggestions.every(s=>s.type==='Accueil à l’arrivée'));
    assert.equal(suggestions.some(isIntersection),false);
  }
});

test('Un écart temporaire de deux relevés GPS dans un virage ne crée pas de carrefour',async()=>{
  const line=[[0,45],[.003,45],[.003,45.002]];
  const drift=[[0,45],[.003,45],[.00316,45.00018],[.003,45.00036],[.003,45.002]];
  const {suggestions}=await scenario(line,drift).analyze([{source:'OSM · chemin',tags:{highway:'path'},coords:line}]);
  assert.equal(suggestions.filter(isIntersection).length,0);
});

test('Une troisième branche au coude donne un seul signaleur, une simple pente reste en surveillance',async()=>{
  const line=[[0,45,200],[.003,45,100],[.003,45.002,100]];
  const {state,analyze}=scenario(line);
  const branch={source:'OSM · chemin',tags:{highway:'path'},coords:[[.003,45],[.005,45]]};
  const {suggestions}=await analyze([branch]);
  const crossings=suggestions.filter(isIntersection);
  assert.equal(crossings.length,1);
  assert.equal(crossings[0].type,'Carrefour de chemins');
  assert.equal(crossings[0].evidence[0].branches,3);
  assert.ok(crossings[0].evidence.some(e=>e.type==='Virage marqué'));
  state.routeSuggestions=suggestions;
  const next=acceptSuggestions(state,editionId,suggestions.map(s=>s.id));
  assert.equal(next.posts.filter(p=>p.postType==='Commissaire').length,1);
  assert.equal(next.posts.find(p=>p.name==='Forte descente').postType,'Surveillance');
});

test('Les virages historiques quittent la file de validation sans supprimer les postes validés',async()=>{
  const {state,analyze,input}=scenario(straight);
  const {suggestions}=await analyze([road]);
  const turn={...suggestions[0],id:'old-turn',category:'Orientation',type:'Virage marqué',evidence:[{category:'Orientation',type:'Virage marqué',source:'Traces GeoJSON'}]};
  const accepted={...turn,id:'done',status:'accepted',postId:'existing'};
  const previous=[turn,accepted];
  assert.deepEqual(reviewRows(previous,editionId).map(s=>s.status),['archived','accepted']);
  const rows=reconcile(previous,suggestions,editionId,input.courseIds);
  assert.equal(rows[0].status,'archived');
  assert.deepEqual(rows[1],accepted);
  assert.equal(rows.filter(s=>s.status==='pending' && isIntersection(s)).length,1);
  state.routeSuggestions=previous;
  assert.throws(()=>acceptSuggestions(state,editionId,[turn.id]),/recalculer/);
});

test('Relance partielle · un ancien point partagé ne masque pas un carrefour et les décisions sont prioritaires',async()=>{
  const {input,analyze}=scenario(straight);
  const {suggestions}=await analyze([road]);
  const crossing=suggestions.find(isIntersection);
  const legacy={...crossing,id:'legacy',courseIds:['c0','c1'],edited:true,notes:'Revoir avec la commune',required:4,
    evidence:crossing.evidence.map(e=>({...e,branches:undefined}))};
  const partial=reconcile([legacy],[crossing],editionId,input.courseIds);
  assert.deepEqual(partial,[legacy,crossing]);
  assert.deepEqual(reviewRows(partial,editionId).map(s=>s.status),['archived','pending']);
  const refused={...legacy,id:'declined',status:'rejected'};
  const full=reconcile([legacy,refused],[crossing],editionId,legacy.courseIds,['OpenStreetMap']);
  assert.equal(full.length,2);
  assert.equal(full[0].status,'archived');
  assert.equal(full[0].notes,legacy.notes);
  assert.equal(full[1].status,'rejected');
  assert.equal(full[1].required,4);
  assert.ok(isIntersection(full[1]));
});

test('Validation groupée · prévisualisation sans écriture, doublons et autres éditions exclus',async()=>{
  const {state,analyze}=scenario(straight);
  const {suggestions}=await analyze([road,way(.007,{highway:'path'}),way(.009,{highway:'track'})]);
  const [a,b,c]=suggestions.filter(isIntersection);
  const old={...a,id:'old',status:'accepted'}, refused={...b,id:'no',status:'rejected'};
  const another={...a,id:'other',editionId:'another'};
  const same={...b,id:'same'};
  state.routeSuggestions=[a,b,c,old,refused,another,same];
  state.posts=[{id:'p',editionId,number:'1',name:'Existant',lat:a.lat,lng:a.lng}];
  const preview=previewBatch(state,editionId,state.routeSuggestions.map(s=>s.id));
  assert.deepEqual(preview.eligible,[b,c]);
  assert.deepEqual(preview.skipped.map(s=>s.item.id),[a.id,same.id]);
  const next=acceptSuggestions(state,editionId,preview.eligible.map(s=>s.id));
  assert.equal(state.posts.length,1);
  assert.deepEqual(next.posts.map(s=>s.number),['1','2','3']);
  assert.ok(next.posts.slice(1).every(p=>p.publicVisible===false));
  assert.deepEqual(next.routeSuggestions.slice(3),[old,refused,another,same]);
});

test('Les repères rapprochés sont espacés à l’écran sans modifier les coordonnées',()=>{
  const points=Array.from({length:6},(_,i)=>({x:280+i,y:260+i}));
  const copy=structuredClone(points);
  const offsets=markerOffsets(points,700,460);
  const placed=offsets.map(([x,y],i)=>[points[i].x+x,points[i].y+y]);
  for (const [i,[x,y]] of placed.entries()) for (const [a,b] of placed.slice(i+1)) assert.ok(Math.hypot(x-a,y-b)>32);
  assert.deepEqual(points,copy);
});

test('Mutualisation, boucles et relèves, y compris après minuit',async()=>{
  const {state,analyze}=scenario([...straight,[0,45]],straight);
  for (const c of state.courses) c.departureTime='23:30';
  const {suggestions}=await analyze([road]);
  const s=suggestions.find(s=>s.category==='Sécurité');
  assert.equal(s.passages.length,3);
  assert.deepEqual(s.courseIds,['c0','c1']);
  assert.ok(s.overlaps.length && s.required>=3);
  assert.equal(s.slots[0].endDate,'2027-03-07');
  assert.equal(state.posts.length,0);
  state.routeSuggestions=suggestions;
  const next=acceptSuggestions(state,editionId,[s.id]);
  assert.equal(next.posts.length,1);
  assert.equal(next.posts[0].publicVisible,false);
  assert.equal(next.posts[0].endDate,'2027-03-07');
  assert.deepEqual(next.posts[0].courseIds,s.courseIds);
  assert.equal(publicData(next).routeSuggestions,undefined);
  validate(next);
});

test('Tronçons communs, pentes, virages, photos et altitudes manquantes',async()=>{
  const {analyze}=scenario([[0,45,300],[.01,45,100]],[[.003,45.005],[.003,45],[.008,45],[.008,45.005]]);
  const {suggestions,warnings}=await analyze([{source:'OSM · vue',tags:{tourism:'viewpoint'},coords:[[.005,45]]}]);
  const evidence=suggestions.flatMap(s=>s.evidence);
  for (const type of ['Forte descente','Point de vue','Jonction de parcours','Séparation de parcours','Virage marqué'])
    assert.ok(evidence.some(e=>e.type===type),type);
  assert.ok(warnings.some(w=>w.includes('Altimétrie')));
});

test('Les segments disjoints ne sont pas reliés par une traversée fictive',async()=>{
  const {state,analyze}=scenario([[0,45],[.002,45]]);
  state.courses[0].geojson.features.push({type:'Feature',geometry:{type:'LineString',coordinates:[[.008,45],[.01,45]]}});
  const {suggestions}=await analyze([road]);
  assert.equal(suggestions.length,1);
  assert.ok(suggestions[0].passages[0].km<.35);
  await assert.rejects(analyze([],{courseIds:['autre']}),/introuvable/);
  await assert.rejects(analyze([],{position:{lat:46,lng:1}}),/80 m/);
});

test('Un extrait local IGN complète la trace hors ligne et exclut les ouvrages dénivelés',async()=>{
  const {state,input}=scenario(straight);
  const dir=mkdtempDisposableSync(join(tmpdir(),'kelpost-ign-'));
  try {
    const features=[0,1].map(layer=>({type:'Feature',
      properties:{cleabs:'IGN'+layer,nature:'Route',position_par_rapport_au_sol:layer,cpx_classement_administratif:'Départementale'},
      geometry:{type:'LineString',coordinates:way(.003+layer*.003,{}).coords}}));
    writeFileSync(join(dir.path,'bdtopo-routes.geojson'),JSON.stringify({type:'FeatureCollection',features}));
    const result=await analyzeRoutes(state,input,c=>c.geojson,{KELPOST_BDTOPO:'1',GAUBRE_GEOMETRY_DIRECTORY:dir.path});
    assert.deepEqual(result.sources,['IGN BD TOPO']);
    const roads=result.suggestions.filter(s=>s.category==='Sécurité');
    assert.equal(roads.length,1);
    assert.equal(roads[0].type,'Traversée de route départementale');
    assert.equal(roads[0].evidence[0].source,'IGN BD TOPO · IGN0');
    const refreshed=reconcile(roads,[],editionId,input.courseIds,[]);
    assert.equal(refreshed[0].status,'pending');
  } finally { dir.remove(); }
});

test('Un croisement de boucle donne deux passages, un franchissement dénivelé est écarté',async()=>{
  const loop=[[0,45],[.01,45.01],[0,45.01],[.01,45]];
  const result=await scenario(loop).analyze();
  assert.equal(result.suggestions.find(s=>s.type==='Croisement de boucle').passages.length,2);
  const separated=await scenario(loop.map((p,i)=>[...p,i<2?80:100])).analyze();
  assert.ok(!separated.suggestions.some(s=>s.type==='Croisement de boucle'));
});

test('Refus, points déplacés, fusions et doublons résistent à une nouvelle analyse',async()=>{
  const {state,input,analyze}=scenario(straight);
  const {suggestions}=await analyze([road,way(.0055,{highway:'path'})]);
  const original=suggestions[0];
  const timing=await analyze([],{position:{lat:45,lng:.0052}});
  const moved={...original,origin:{lat:original.lat,lng:original.lng},lng:.0052,edited:true,...timing};
  assert.notEqual(moved.passages[0].km,original.passages[0].km);
  const [a,b,c]=suggestions;
  const merged=mergeSuggestions([moved,b,{...c,status:'rejected'}],[moved,b],timing);
  const second=await analyze([road,way(.0055,{highway:'path'})]);
  const rows=reconcile(merged,second.suggestions,editionId,input.courseIds);
  assert.deepEqual(rows.map(s=>s.status),['pending','merged','rejected']);
  assert.equal(rows[0].lng,moved.lng);
  state.routeSuggestions=rows;
  state.posts=[{id:'p',editionId,number:'1',name:'Poste existant',lat:a.lat,lng:a.lng}];
  assert.ok(duplicate(state.posts,moved));
  assert.throws(()=>acceptSuggestions(state,editionId,[a.id]),/20 m/);
  assert.equal(state.posts.length,1);
  state.posts=[];
  state.routeSuggestions=[a,{...b,lng:a.lng}];
  assert.throws(()=>acceptSuggestions(state,editionId,[a.id,b.id]),/20 m/);
  assert.equal(state.posts.length,0);
});

test('Overpass reçoit une emprise arrondie, sans trace, et partage le cache entre requêtes',async()=>{
  const routes=[{segments:[[[1.023456,45.123456],[1.042345,45.104321]]]}];
  let calls=0, query='';
  const request=async(url,{body})=>{
    calls++;
    query=body.get('data');
    return Response.json({elements:[{type:'way',id:73,tags:{highway:'track'},geometry:[{lat:45.1,lon:1.04},{lat:45.2,lon:1.04}]}]});
  };
  const [a,b]=await Promise.all([geography(routes,true,{},request),geography(routes,true,{},request)]);
  assert.equal(calls,1);
  assert.deepEqual(a.ways,b.ways);
  assert.equal(a.ways.length,1);
  assert.match(query,/bbox:45.1,1,45.15,1.05/);
  assert.doesNotMatch(query,/023456|123456|042345|104321/);
  const fallback=await geography([{segments:[straight]}],true,{KELPOST_IGN_WFS:'0'},request);
  assert.ok(fallback.warnings.length);
  assert.equal((await geography(routes,false,{},request)).ways.length,0);
  assert.equal(calls,1);
});

test('Relais IGN · emprise arrondie, cache, attribution, respect du mode hors ligne',async()=>{
  const routes=[{segments:[[[-1.064321,46.912345],[-1.013456,46.94321]]]}];
  const urls=[];
  const request=async url=>{
    urls.push(url);
    if (!url.startsWith('https://data.geopf.fr/wfs?')) throw new DOMException('timeout','TimeoutError');
    return Response.json({numberMatched:1,features:[{type:'Feature',
      properties:{cleabs:'id',nature:'Rond-point',cpx_numero:'D755',nom_voie_ban_gauche:'Place du test'},
      geometry:{type:'LineString',coordinates:[[-1.06,46.91],[-1.05,46.91]]}}]});
  };
  await geography(routes,false,{},request);
  await geography(routes,true,{KELPOST_OVERPASS:'0'},request);
  assert.equal(urls.length,0);
  const result=await geography(routes,'auto',{},request);
  assert.deepEqual(result.sources,['IGN BD TOPO']);
  assert.equal(result.ways[0].tags.junction,'roundabout');
  assert.equal(result.ways[0].tags.name,'Place du test');
  assert.equal(result.ways[0].tags.ref,'D755');
  const url=new URL(urls.at(-1));
  assert.equal(url.searchParams.get('BBOX'),'46.9,-1.1,46.95,-1,urn:ogc:def:crs:EPSG::4326');
  assert.doesNotMatch(url.href,/064321|912345/);
  const direct=await geography(routes,'ign',{},request);
  assert.deepEqual(direct.sources,['IGN BD TOPO']);
  assert.equal(urls.filter(u=>u.includes('geopf.fr')).length,1);
});

test('La simulation priorise les postes critiques et garde 15 min de trajet entre deux postes',()=>{
  const {state}=scenario(straight);
  state.volunteers=[{id:'v',active:true,editionIds:[editionId],participations:{[editionId]:{availabilitySlots:[{date,start:'07:00',end:'18:00'}]}}}];
  state.posts=[['08:00','10:00'],['08:00','09:00'],['09:10','10:00'],['09:15','10:30'],['12:00','13:00'],['15:00','16:00']]
    .map(([start,end],i)=>({id:'p'+i,editionId,date,start,end,number:String(i+1),name:'Poste',required:1,priority:i===1?'critical':'normal'}));
  const result=planAssignments(state,editionId,{additional:true});
  assert.deepEqual(result.planned.map(p=>p.post.id),['p1','p3','p4']);
  assert.equal(state.assignments.length,0);
  state.assignments=[result.planned[0].assignment];
  assert.deepEqual(planAssignments(state,editionId,{additional:true}).planned.map(p=>p.post.id),['p3','p4']);
});
