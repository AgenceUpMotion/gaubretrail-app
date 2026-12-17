import { OVERVIEW_LABEL } from './organization-pages.mjs';

// Keep existing route IDs. Only the presentation and hierarchy change.
// The caller's capability-filtered navigation remains the authority for access.
const structure = [
  {id:'home',title:OVERVIEW_LABEL,icon:'dashboard',entries:[
    [OVERVIEW_LABEL,'dashboard',[['dashboard',OVERVIEW_LABEL]]],
  ]},
  {id:'team',title:'Équipe & bénévoles',icon:'users',entries:[
    ['Bénévoles','users',[['volunteers','Annuaire'],['organizationTeam','Équipe organisation']]],
    ['Candidatures','checksquare',[['applications','Candidatures']]],
    ['Postes & affectations','pin',[['posts','Postes & affectations'],['matching','Affectation intelligente']]],
    ['Communication','mail',[['briefing','Convocations & relances'],['messages','Messages']]],
  ]},
  {id:'terrain',title:'Parcours & terrain',icon:'route',entries:[
    ['Parcours','route',[['courses','Mes parcours'],['analysis','Analyse des parcours']]],
    ['Gestion du terrain','flag',[['terrain','Interventions'],['mapElements','Points sur la carte']]],
    ['Propriétaires & parcelles','shield',[['owners','Propriétaires & parcelles']]],
    ['Ravitaillements','water',[['aidStations','Emplacements'],['supplies','Quantités & achats']]],
  ]},
  {id:'logistics',title:'Logistique',icon:'box',entries:[
    ['Matériel','box',[['equipmentTypes','Catalogue & stock'],['equipment','Matériel placé'],['inventory','Besoins matériels']]],
    ['Livraisons & retours','transfer',[['logistics','Livraisons & retours']]],
    ['Prestataires','users',[['providers','Répertoire'],['providerTypes','Catégories']]],
  ]},
  {id:'preparation',title:'Préparation',icon:'calendar',entries:[
    ['Échéancier','calendar',[['preparation','Échéancier']]],
    ['Horaires & simulations','clock',[['timeline','Frise des horaires'],['live','Simulation des passages']]],
    ['Roadbook','file',[['roadbook','Roadbook']]],
    ['Inscriptions','external',[['flows','Inscriptions Njuko']]],
  ]},
  {id:'race',title:'PC course',icon:'shield',entries:[
    ['PC course','shield',[['raceControl','PC course']]],
  ]},
  {id:'settings',title:'Paramètres',icon:'settings',entries:[
    ['Mon événement','settings',[['club','Mon événement'],['editions','Éditions'],['customization','Identité visuelle & paramètres']]],
    ['Associations & événements','home',[['clubs','Associations & événements']]],
    ['Comptes & accès','users',[['users','Utilisateurs & rôles'],['account','Mon compte']]],
    ['Données & sauvegardes','lock',[['backup','Sauvegardes'],['audit','Journal des changements']]],
  ]},
  {id:'map',title:'Carte générale',icon:'map',entries:[
    ['Carte générale','map',[['map','Carte générale']]],
  ]},
];

export function organizerNavigation(groups=[]){
  const allowed=new Map(groups.flatMap(([,items])=>items));
  const used=new Set();
  const result=structure.map(group=>({...group,entries:group.entries.map(([title,icon,pages])=>{
    const tabs=pages.filter(([id])=>allowed.has(id)).map(([id,label])=>{
      used.add(id);
      return {id,label,original:allowed.get(id)};
    });
    return {title,icon,tabs,id:tabs[0]?.id};
  }).filter(entry=>entry.tabs.length)})).filter(group=>group.entries.length);
  // Preserve future or club-specific routes even before they receive a dedicated home.
  const extras=[...allowed].filter(([id])=>!used.has(id));
  if(extras.length)result.push({id:'other',title:'Autres outils',icon:'info',entries:extras.map(([id,label])=>({id,title:label,icon:'info',tabs:[{id,label,original:label}]}))});
  return result;
}
export function navigationContext(groups,current){
  for(const group of organizerNavigation(groups)){
    const entry=group.entries.find(e=>e.tabs.some(t=>t.id===current));
    if(entry)return {group,entry,tab:entry.tabs.find(t=>t.id===current)};
  }
  return null;
}
export const searchText=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const aliases={
  terrain:'balisage débalisage débroussaillage entretien panneaux signalétique interventions photos',
  mapElements:'repères points départ arrivée secours',
  owners:'agriculteurs propriétaires cadastre accords autorisations passage',
  equipmentTypes:'inventaire stock catalogue',
  inventory:'quantités besoins matériel',
  raceControl:'jour j supervision présence incidents main courante pc course gps localisation positions bénévoles messages signalements',
  briefing:'bénévoles lien privé convocations relances',
  supplies:'achats boissons nourriture ravito',
  flows:'connecteurs njuko inscriptions',
};
export function searchNavigation(groups,query){
  const terms=searchText(query).split(/\s+/).filter(Boolean);
  if(!terms.length)return [];
  return organizerNavigation(groups).flatMap(group=>group.entries.flatMap(entry=>entry.tabs.map(tab=>({
    ...tab,icon:entry.icon,group:group.title,section:entry.title,
    label:entry.tabs.length===1?entry.title:tab.label,
  })))).filter(tab=>terms.every(term=>searchText([tab.label,tab.original,tab.section,tab.group,aliases[tab.id]].join(' ')).includes(term)));
}
