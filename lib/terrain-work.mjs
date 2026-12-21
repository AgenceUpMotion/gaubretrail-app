import {ownerForEdition} from './owner-followup.mjs';
import {editionParcels} from './parcels.mjs';
// Shared terrain records, used by the organizer and the private mission endpoint.
export const terrainGroups={sign:'signs',brush:'brushZones',marking:'markingSections',aid:'aidStations',danger:'mapElements',barrier:'mapElements'};
export const terrainNames={sign:'Panneau',brush:'Débroussaillage',marking:'Balisage',aid:'Ravitaillement',danger:'Danger',barrier:'Barrière'};
export const terrainStates={todo:'À faire',progress:'En cours',done:'Terminé',to_mark:'À baliser',marked:'Balisé',to_unmark:'À débaliser',unmarked:'Débalisé'};
export const agreementColors={approved:'#91E0C3',pending:'#FCFE47',to_contact:'#FA65A5',refused:'#B4232D'};
export const agreementNames={approved:'Accord obtenu',pending:'En attente',to_contact:'À contacter',refused:'Refusé'};
export function terrainRecords(state,editionId){
  const ops=state.operations?.[editionId]||{},rows=[];
  for(const kind of ['sign','brush','marking'])for(const item of ops[terrainGroups[kind]]||[])rows.push({kind,item});
  for(const item of state.aidStations||[])if(item.editionId===editionId)rows.push({kind:'aid',item});
  for(const item of state.mapElements||[])if(item.editionId===editionId){
    const value=String(item.kind||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
    if(value==='danger'||value==='barriere')rows.push({kind:value==='danger'?'danger':'barrier',item});
  }
  return rows;
}
export function terrainStage(kind,item){return kind==='marking'?(item.inProgress?'progress':item.status||'to_mark'):item.done?'done':item.inProgress?'progress':'todo';}
export function terrainNext(kind,item){
  const stage=terrainStage(kind,item);
  return kind==='marking'?({to_mark:'marked',progress:'marked',marked:'to_unmark',to_unmark:'unmarked'})[stage]||'':stage==='done'?'':'done';
}
export function terrainPatch(kind,value){return kind==='marking'?{status:value==='progress'?'to_mark':value,inProgress:value==='progress'}:{done:value==='done',inProgress:value==='progress'};}
export function terrainMaterialTotals(state,editionId){
  const totals=new Map();
  for(const {item} of terrainRecords(state,editionId))for(const n of item.terrainEquipment||[])totals.set(n.typeId,(totals.get(n.typeId)||0)+n.quantity);
  return [...totals].map(([typeId,quantity])=>({typeId,quantity,name:state.equipmentTypes.find(t=>t.id===typeId)?.name||typeId}));
}
export const terrainPoints=(kind,item)=>['brush','marking'].includes(kind)?(item.coordinates||[]):Number.isFinite(item.lng)&&Number.isFinite(item.lat)?[[item.lng,item.lat]]:[];
export const validTerrainPhoto=value=>typeof value==='string'&&/^data:image\/jpeg;base64,[a-z0-9+/]+={0,2}$/i.test(value)&&value.length<=100000;
export function validateTerrainWork(state){
  let total=0;
  for(const e of state.editions||[])for(const {item} of terrainRecords(state,e.id)){
    if(item.terrainPhotos!==undefined){
      const p=item.terrainPhotos;
      if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!['before','after'].includes(k))||Object.values(p).some(v=>!validTerrainPhoto(v)))throw Error('Photo terrain invalide ou trop volumineuse.');
      total+=Object.values(p).reduce((n,v)=>n+v.length,0);
    }
    if(item.terrainEquipment!==undefined){
      const n=item.terrainEquipment;
      if(!Array.isArray(n)||n.length>50||new Set(n.map(x=>x?.typeId)).size!==n.length||n.some(x=>!x||!state.equipmentTypes.some(t=>t.id===x.typeId)||!Number.isSafeInteger(x.quantity)||x.quantity<1||x.quantity>100000))throw Error('Besoin matériel terrain invalide.');
    }
    if(item.terrainVolunteerId!==undefined&&(typeof item.terrainVolunteerId!=='string'||(item.terrainVolunteerId&&!state.volunteers.some(v=>v.id===item.terrainVolunteerId))))throw Error('Responsable terrain introuvable.');
    if(item.unmarkDate!==undefined&&item.unmarkDate!==''&&(typeof item.unmarkDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(item.unmarkDate)))throw Error('Date de débalisage invalide.');
  }
  if(total>2000000)throw Error('Limite de stockage des photos terrain atteinte (2 Mo). Supprimez les anciennes photos.');
}
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const on=(a,b,p)=>Math.abs(cross(a,b,p))<1e-12&&p[0]>=Math.min(a[0],b[0])-1e-10&&p[0]<=Math.max(a[0],b[0])+1e-10&&p[1]>=Math.min(a[1],b[1])-1e-10&&p[1]<=Math.max(a[1],b[1])+1e-10;
const intersects=(a,b,c,d)=>on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b)||(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0);
function edges(ring){if(ring.length<2)return [];const closed=same(ring[0],ring.at(-1))?ring:[...ring,ring[0]];return closed.slice(1).map((b,i)=>[closed[i],b]);}
function insideRing(p,ring){
  let inside=false;
  for(const [a,b] of edges(ring)){
    if(on(a,b,p))return true;
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
function insidePolygon(p,rings){return !!rings[0]&&insideRing(p,rings[0])&&!rings.slice(1).some(ring=>insideRing(p,ring));}
export function touchesParcel(kind,points,geometry){
  if(!points?.length||!geometry)return false;
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.type==='MultiPolygon'?geometry.coordinates:[];
  const lines=kind==='brush'?edges(points):points.slice(1).map((p,i)=>[points[i],p]);
  return polygons.some(rings=>{
    if(points.some(p=>insidePolygon(p,rings)))return true;
    if(lines.some(([a,b])=>rings.some(ring=>edges(ring).some(([c,d])=>intersects(a,b,c,d)))))return true;
    return kind==='brush'&&points.length>=3&&rings[0]?.some(p=>insideRing(p,points));
  });
}
export function terrainParcels(state,editionId){
  return editionParcels(state,editionId).map(p=>{
    const owner=state.owners.find(o=>o.id===p.ownerId),status=ownerForEdition(owner||{},editionId).agreementStatus;
    return {...p,agreementStatus:status,agreementColor:agreementColors[status]||agreementColors.to_contact,ownerName:owner?.name||[owner?.firstName,owner?.lastName].filter(Boolean).join(' ')||'Propriétaire inconnu'};
  });
}
export function terrainWarnings(kind,points,parcels){return parcels.filter(p=>p.agreementStatus!=='approved'&&touchesParcel(kind,points,p.geometry));}
