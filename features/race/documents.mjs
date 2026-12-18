import { editionMissionAssignments } from '../../lib/participation.mjs';
import { eventName } from '../../lib/event-name.mjs';
import {courseStops,simulatePassages} from './checkpoints.mjs';
import { routeProfile } from '../../map/kilometers.mjs';
import { label } from '../../domain.js';
import { raceOperations } from '../../lib/race-state.mjs';
import { courseCoordinates, editionContacts, materialPlan, supplyPlan, timelineRows, clockLabel, presenceLabels, postStateLabels, incidentLabels } from './model.mjs';

export const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const e=escapeHtml;
const table=(head,rows)=>`<table><thead><tr>${head.map(h=>`<th>${e(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${e(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
export function documentShell(title,body) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none';form-action 'none'"><title>${e(title)}</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{max-width:1040px;margin:24px auto;padding:0 18px;font:14px/1.5 system-ui,sans-serif;color:#181818;background:#fff}h1{font-size:30px}h2{margin-top:32px;border-bottom:3px solid #ffcc00;padding-bottom:8px}h3{margin:20px 0 10px}header{border-bottom:7px solid #181818}table{width:100%;border-collapse:collapse;margin:12px 0 22px;font-size:12px}th,td{border:1px solid #aaa;text-align:left;padding:7px;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}thead{display:table-header-group}tr,article{break-inside:avoid}th{background:#eee}small{color:#555}.note{padding:12px;border-left:4px solid #181818;background:#f5f5f1}svg{display:block;width:100%;max-height:260px;border:1px solid #ddd;margin:12px 0}article p{white-space:pre-wrap}.page{break-before:page}@media print{body{margin:0;padding:0;font-size:11px}h2{font-size:19px}table{font-size:10px}.screen-only{display:none}a{color:inherit;text-decoration:none}}</style></head><body>${body}</body></html>`;
}
export function printDocument(html) {
  const frame=document.createElement('iframe');frame.title='Document à imprimer';frame.style.cssText='position:fixed;width:1px;height:1px;bottom:0;border:0';
  frame.onload=()=>{frame.contentWindow.addEventListener('afterprint',()=>frame.remove(),{once:true});frame.contentWindow.print();};frame.srcdoc=html;document.body.append(frame);setTimeout(()=>frame.remove(),60000);
}
function routeMap(coords,color) {
  const points=coords.flat().filter(c=>Number.isFinite(c[0])&&Number.isFinite(c[1]));if(points.length<2)return '<p>Trace indisponible.</p>';
  const lng=points.map(c=>c[0]),lat=points.map(c=>c[1]),minX=Math.min(...lng),maxX=Math.max(...lng),minY=Math.min(...lat),maxY=Math.max(...lat);
  const project=c=>[20+(c[0]-minX)/Math.max(maxX-minX,.00001)*860,240-(c[1]-minY)/Math.max(maxY-minY,.00001)*220];
  return `<svg viewBox="0 0 900 260" role="img" aria-label="Tracé schématique du parcours">${coords.map(segment => `<polyline points="${segment.map(c=>project(c).map(n=>n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${/^#[0-9a-f]{6}$/i.test(color)?color:'#181818'}" stroke-width="3"/>`).join('')}<circle cx="${project(points[0])[0]}" cy="${project(points[0])[1]}" r="6" fill="#181818"/></svg><small>Tracé schématique sans fond de carte ; se référer aux coordonnées pour l’accès aux postes.</small>`;
}
function elevationProfile(coords) {
  if(!coords.length||coords.flat().some(c=>!Number.isFinite(c[2])))return '<p>Profil altimétrique indisponible.</p>';
  const stats=routeProfile(coords),elevations=stats.points.map(p=>p.elevation),min=Math.min(...elevations),max=Math.max(...elevations);
  let index = 0;
  const lines = coords.map(segment => {
    const points = stats.points.slice(index, index + segment.length).map(p=>`${(25+p.distance/Math.max(stats.distance,.001)*850).toFixed(1)},${(180-(p.elevation-min)/Math.max(max-min,1)*150).toFixed(1)}`).join(' ');
    index += segment.length;
    return `<polyline points="${points}" fill="none" stroke="#181818" stroke-width="2"/>`;
  }).join('');
  return `<svg viewBox="0 0 900 210" role="img" aria-label="Profil altimétrique">${lines}<text x="25" y="203" font-size="12">0 km · ${Math.round(min)} m</text><text x="680" y="203" font-size="12">${stats.distance.toFixed(1)} km · max ${Math.round(max)} m</text></svg>`;
}
export function roadbookDocument(state,editionId,{traces={},warnings=[],includeContacts=false,revision=''}={}) {
  const edition=state.editions.find(e=>e.id===editionId);if(!edition)throw Error('Édition introuvable.');
  const ops=raceOperations(state,editionId),courses=state.courses.filter(c=>c.editionId===editionId),posts=state.posts.filter(p=>p.editionId===editionId).sort((a,b)=>String(a.number).localeCompare(String(b.number),'fr',{numeric:true}));
  const assignments=editionMissionAssignments(state,editionId),contacts=editionContacts(state,editionId),materials=materialPlan(state,editionId),supplies=supplyPlan(state,editionId);
  let body=`<header><small>${e(eventName(state.settings))} · ORGANISATION</small><h1>Roadbook · ${e(edition.name)}</h1><p>${e(edition.site)} · ${e(edition.date||'Date à préciser')}</p></header><p class="note">Document réservé à l’organisation${includeContacts?' — version PC avec coordonnées et incidents':' — version terrain avec les noms des équipes'}. Export du ${e(new Date().toLocaleString('fr-FR'))}${revision!==''?` · Révision ${e(revision)}`:''}. Les horaires calculés sont des estimations ; cette copie ne se met pas à jour hors connexion.</p><p class="screen-only">Pour un PDF : utilisez Imprimer puis Enregistrer au format PDF dans votre navigateur.</p>`;
  if(warnings.length)body+=`<p class="note">${warnings.map(e).join('<br>')}</p>`;
  body+=`<h2>PC course</h2><p>${e(ops.pcContact.name||'Responsable à préciser')}${includeContacts&&ops.pcContact.phone?` · ${e(ops.pcContact.phone)}`:''}</p><h2>Programme et ouverture des postes</h2>`;
  body+=table(['Date','Parcours / poste','Début','Fin','Nature'],timelineRows(state,editionId,traces).map(row=>[row.date||'À préciser',row.label,clockLabel(row.start),clockLabel(row.end),row.estimated?'Estimé':'Renseigné']));
  for(const course of courses){const coords=courseCoordinates(course,traces);body+=`<section class="page"><h2>${e(course.name)}</h2><p>${e(course.distance)} km · D+ ${e(course.gain??'—')} m · Départ ${e(course.departureTime||'À préciser')} · ${e(course.participants??'Effectif à renseigner')} coureurs</p>${routeMap(coords,course.color)}${elevationProfile(coords)}${table(['Km','Point','Premier estimé','Dernier estimé','Barrière'],simulatePassages(course,courseStops(state,course,coords).stops,ops.gates).map(r=>[r.km.toFixed(1),r.name,clockLabel(r.first),clockLabel(r.last),r.cutoff===null?'—':clockLabel(r.cutoff)]))}</section>`;}
  body+='<section class="page"><h2>Fiches de poste</h2>';
  for(const post of posts){const team=assignments.filter(a=>a.postId===post.id);body+=`<article><h3>Poste ${e(post.number)} · ${e(post.name)}</h3><p>${e(post.date||edition.date||'Date à préciser')} · ${e(post.start||post.timeSlots?.[0]?.[0]||'À préciser')}–${e(post.end||post.timeSlots?.at(-1)?.[1]||'À préciser')} · État : ${e(postStateLabels[ops.posts[post.id]?.status||'planned'])}</p><p>${e(post.instructions||'Consignes à compléter.')}</p><p>GPS : ${Number.isFinite(post.lat)&&Number.isFinite(post.lng)?`${e(post.lat)}, ${e(post.lng)}`:'À préciser'}</p>${includeContacts?`<p>Référent : ${e(post.publicContactName||'À préciser')} ${e(post.publicContactPhone||'')}</p>`:''}${table(['Bénévole','Horaires','Présence',...(includeContacts?['Téléphone']:[])],team.map(a=>{const v=state.volunteers.find(v=>v.id===a.volunteerId);return [label(v),`${a.start||'—'}–${a.end||'—'}`,presenceLabels[ops.attendance[a.id]?.status||'expected'],...(includeContacts?[v?.phone||'—']:[])];}))}<p>Matériel : ${e((post.equipmentNeeds||[]).map(n=>`${n.quantity} × ${state.equipmentTypes.find(t=>t.id===n.typeId)?.name||n.typeId}`).join(', ')||'À préciser')}</p></article>`;}
  body+='</section>';
  if(includeContacts)body+=`<section class="page"><h2>Annuaire réservé au PC</h2>${table(['Nom','Téléphone','Email'],contacts.map(v=>[label(v),v.phone||'—',v.email||'—']))}</section>`;
  body+=`<section class="page"><h2>Préparation et retour du matériel</h2>${table(['Référence','Besoin de cette édition','Stock global','Manquant'],materials.materials.map(m=>[m.type.name,m.needed,m.available??'À renseigner',m.missing??'Inconnu']))}${materials.stops.map(stop=>`<h3>${e(stop.post.number)} · ${e(stop.post.name)}</h3><p>Transport : ${e(stop.delivery.driver||'À attribuer')}</p>${table(['Matériel','Prévu','Livré','Retourné','À récupérer'],stop.items.map(item=>[item.name,item.planned,item.delivered,item.returned,Math.max(0,item.delivered-item.returned)]))}`).join('')}</section>`;
  body+=`<section class="page"><h2>Liste d’achats ravitaillements</h2>${supplies.incomplete?'<p class="note">Estimation incomplète : renseigner les effectifs et les parcours des ravitaillements.</p>':''}${table(['Produit','Quantité estimée','Conditionnements'],supplies.purchases.map(item=>[item.name,`${Number(item.quantity.toFixed(2))} ${item.unit}`,`${item.packs} × ${item.packSize} ${item.unit}`]))}<small>Ratios et marges définis par l’organisation.</small><h2>Échéancier</h2>${table(['Tâche','Échéance','Responsable','État'],ops.tasks.map(t=>[t.title,t.dueDate||'À préciser',t.responsible||'À attribuer',({todo:'À faire',doing:'En cours',done:'Terminé'})[t.status]]))}</section>`;
  if(includeContacts)body+=`<section class="page"><h2>Main courante</h2>${table(['Date','Événement','Poste / dossard','Responsable','État'],ops.incidents.map(i=>[i.createdAt?new Date(i.createdAt).toLocaleString('fr-FR'):'—',i.title,`${posts.find(p=>p.id===i.postId)?.name||'—'}${i.bib?` / ${i.bib}`:''}`,i.responsible||'À attribuer',incidentLabels[i.status]]))}</section>`;
  return documentShell(`Roadbook · ${edition.name}`,body);
}
