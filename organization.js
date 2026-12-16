import {kilometerFeatures,courseColor,traceSegments} from './map/kilometers.mjs';
import {iconSvg} from './lib/ui-icons.mjs';
import {terrainOptions} from './lib/terrain-options.mjs';
import {applyTerrainOptions} from './map/terrain-controls.mjs';
import {organizationPages,OVERVIEW_LABEL} from './lib/organization-pages.mjs';
import {participates} from './lib/participation.mjs';
import { eventName } from './lib/event-name.mjs';
import {mountOrganizer,mountOrganizationView,organizationViews,overviewViewNames} from './features/organization/mount';
import {fetchCourseTrace,supplyPlan} from './features/race/model.mjs';
import {openRepository} from './repository.js';
import {contactToolbar} from './admin-tools.js';
import {uid,scoped,label,normalize,coordinates,coverage,conflicts,inventory,legacyState,acceptLegacy,profile,validate,estimatePresence,routePosition,clockMinutes,durationMinutes,formatClock,runnerPassageAt,runnerProgressAt,coordinateAtProgress} from './domain.js';
import {applyBranding,applySeasonTheme,brandLogoUrl,DEFAULT_BRANDING,eventBranding,syncThemeControls,contrastText} from './theme.js';
import {ensureOperationalLayers,operationalFeatureCollections,setOperationalData} from './map/operational-layers.js';
import {POST_STATUS,postMarkerUrl,postStatus} from './map/post-markers.mjs';
import {postPreviewTiles} from './map/post-preview.mjs';
import {coursePreview} from './map/course-preview.mjs';
import {postPlaceName,reviewRows} from './features/analysis/model.mjs';
import {createLiveMarkerElement,liveRunnerPairAt,toggleLiveMarkerDetails} from './map/live-markers.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function renderPostPreview(post, status) {
  const marker = `<img class="reference-post-map-pin" src="${postMarkerUrl(status)}" alt="">`;
  if (!coordinates(post)) {
    return `<div class="reference-post-map is-unpositioned">${marker}<span>Coordonnées à renseigner</span></div>`;
  }
  const tiles = postPreviewTiles(post).map(tile =>
    `<img src="${tile.url}" alt="" loading="lazy" decoding="async" referrerpolicy="strict-origin-when-cross-origin" style="left:${tile.left}%;top:${tile.top}%">`).join('');
  return `<div class="reference-post-map">
    <button class="reference-post-map-open" type="button" data-post-map="${esc(post.id)}" aria-label="Agrandir la carte de ${esc(post.name)}" title="Agrandir la carte">
      <span class="reference-post-map-tiles" aria-hidden="true">${tiles}</span>${marker}
    </button>
    <a class="reference-post-map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
  </div>`;
}
const actionIcons={
  edit:iconSvg('edit'),
  upload:iconSvg('upload'),
  profile:iconSvg('mountain'),
  active:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/></svg>',
  delete:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>',
  map:iconSvg('map'),
  visible:iconSvg('eye'),
  hidden:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M10.6 6.2A11 11 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-2.1 2.8M6.6 6.6C3.6 8.4 2 12 2 12s3.5 6 10 6a10.5 10.5 0 0 0 4-.8M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>'
};
const mapPopupIcons={
  instructions:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h6M9 9h6M9 13h4"/><path d="M6 3h12v18H6z"/></svg>',
  directions:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 9-9 9-9-9z"/><path d="M9 12h6M13 9l3 3-3 3"/></svg>',
  streetView:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2"/><path d="M8 21l1-7-3-2 2-4 4 2 4-2 2 4-3 2 1 7M12 10v5"/></svg>'
};
const navSvg=content=>`<svg viewBox="0 0 24 24" aria-hidden="true">${content}</svg>`;
const navIcons=Object.fromEntries(Object.entries({
  "dashboard": "dashboard",
  "preparation": "calendar",
  "timeline": "clock",
  "volunteers": "users",
  "applications": "checksquare",
  "posts": "pin",
  "briefing": "mail",
  "organizationTeam": "users",
  "messages": "mail",
  "courses": "route",
  "map": "map",
  "aidStations": "water",
  "mapElements": "pin",
  "terrain": "flag",
  "owners": "shield",
  "parcels": "map",
  "equipmentTypes": "box",
  "equipment": "box",
  "inventory": "box",
  "supplies": "water",
  "logistics": "box",
  "providers": "users",
  "raceControl": "alert",
  "live": "clock",
  "roadbook": "file",
  "flows": "layers",
  "clubs": "home",
  "club": "home",
  "customization": "settings",
  "editions": "calendar",
  "providerTypes": "layers",
  "users": "users",
  "backup": "file",
  "audit": "file",
  "account": "users"
}).map(([view,icon])=>[view,iconSvg(icon)]));
const mapMarkerIcons={
  posts:navIcons.volunteers,
  aidStations:navSvg('<path d="M7 3h10l-1 17H8L7 3Z"/><path d="M8 8h8M10 12h4"/>'),
  providers:navSvg('<rect x="3" y="6" width="18" height="14" rx="3"/><path d="m8 6 1.5-3h5L16 6"/><circle cx="12" cy="13" r="4"/>'),
  equipment:navIcons.equipment,
  departure:navSvg('<path d="M5 21V4M5 5h11l-2 4 2 4H5"/>'),
  warning:navSvg('<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5M12 17h.01"/>'),
  mapElements:navSvg('<path d="M12 21s7-6 7-12A7 7 0 0 0 5 9c0 6 7 12 7 12Z"/><circle cx="12" cy="9" r="2"/>')
};
const byId=id=>document.getElementById(id);
const download=(name,data,type='application/json')=>{const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const globalKeys=['editions','volunteers','owners','equipmentTypes','equipment','providerTypes','providers'];
const ownerAgreementLabels={to_contact:'À contacter',pending:'En attente de retour',approved:'Validé'};
const ownerThankedLabels={todo:'À faire',done:'Fait'};
const ownerRoleLabels={owner:'Propriétaire',operator:'Exploitant'};
const postTypes=['Commissaire','Barman','Retrait des puces','Retrait des dossards','Installation','Ravitaillement','Surveillance','Logistique','Animation','Photographie'];
const inferPostType=post=>{const text=normalize(`${post?.name||''} ${post?.description||''}`);return text.includes('ravito')||text.includes('ravitail')?'Ravitaillement':text.includes('bar')?'Barman':text.includes('dossard')?'Retrait des dossards':text.includes('puce')?'Retrait des puces':text.includes('install')?'Installation':'Commissaire';};
const equipmentGroups=['Sur site','Commissaire','Parcours','Ravitaillement'];
const inferEquipmentGroup=item=>{const text=normalize(item?.name||'');if(/ravito|ravitail|eau|boisson|gobelet/.test(text))return 'Ravitaillement';if(/balai|coureur|balis|flamme|banderole|jalon|piquet|parcours/.test(text))return 'Parcours';if(/gilet|panneau|interdit|radio|sifflet|commissaire/.test(text))return 'Commissaire';return 'Sur site';};
const summer2026PostTemplate=[
  ['A','Départ 4 Courses',6,[['07:25','09:40']]],
  ['B','La Grande Nallière',2,[['07:50','08:15']]],
  ['C','Route de Saint Martin',3,[['08:20','09:05'],['09:15','09:30'],['09:45','10:10']]],
  ['D','Bifurcation 1 - Le Sourdy',2,[['08:20','09:05'],['09:15','09:30'],['09:45','10:10']]],
  ['E','Ravito 1',4,[['08:45','10:10']]],
  ['F','Bifurcation 2 - La Delinière',2,[['08:45','10:15']]],
  ['G','La Combretière',2,[['09:00','10:15']]],
  ['H','La Terrière',2,[['09:15','10:45']]],
  ['I','Ravito 2',3,[['09:15','10:45']]],
  ['J','Route de Chambretaud',3,[['09:22','10:45']]],
  ['K','La Grillière',2,[['09:34','11:05']]],
  ['L','Bas de la Samilière',2,[['09:38','11:15']]],
  ['M','Ravito 3',3,[['09:42','11:23']]],
  ['N',"Pont de l'autoroute",2,[['09:44','11:25']]],
  ['O','Emainjardières',2,[['09:46','11:27']]],
  ['P','La Suzelle',2,[['09:50','11:40']]],
  ['Q','Route des Herbiers',4,[['09:50','11:55']]],
  ['R','Rond-Point des Herbiers',4,[['09:50','11:55']]],
  ['S','Ravito 4',3,[['09:50','12:00']]],
  ['T','Rue du bocage',2,[['09:50','12:05']]],
  ['U','Route de Bazoges',4,[['09:50','12:10']]],
  ['V','Rue du Chêne',2,[['09:55','12:15']]],
  ['W','Rue des Gatolières',2,[['09:55','12:20']]],
  ['X','Rue du Verdien',2,[['09:55','12:25']]],
  ['Y','Rue des bois - arrivée',2,[['09:55','12:30']]],
  ['7A','Route de Saint Martin',2,[['09:50','10:30']]],
  ['7B','Route des Landes - arrivée',3,[['09:55','10:40']]],
  ['14A','Vallée de la Rainetière',2,[['09:42','10:22']]],
  ['14B','Rond-Point de Chambretaud',3,[['09:48','10:37']]],
  ['26A','Route de la Verrie',4,[['08:30','08:45']]],
  ['BAR1','Bar 1',11,[['10:15','13:00']]],
  ['BAR2','Bar 2',11,[['11:15','14:00']]]
].map(([number,name,required,timeSlots])=>({id:`summer-2026-post-${number.toLowerCase()}`,editionId:'summer-2026',number,name,required,timeSlots,start:timeSlots[0][0],end:timeSlots.at(-1)[1],description:'Besoin Été 2026',instructions:`Présence prévue : ${timeSlots.map(([start,end])=>`${start}–${end}`).join(' puis ')}`,courseIds:[],publicVisible:false}));
const postHours=post=>(post.timeSlots?.length?post.timeSlots.map(([start,end])=>`${start}–${end}`).join(' puis '):post.start&&post.end?`${post.start}–${post.end}`:'—');
const assignmentHours=assignment=>assignment.start&&assignment.end?`${assignment.start}–${assignment.end}`:(assignment.scheduleLabel||'Horaire à préciser');
const publicDateLabel=value=>{if(!value)return'Date à préciser';const date=new Date(`${value}T12:00:00`);return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long'}).format(date);};
async function fetchJsonRequired(url,label='fichier JSON'){const response=await fetch(url,{cache:'no-store'}),text=await response.text();if(!response.ok)throw Error(`${label} introuvable : ${url} (${response.status}).`);try{return JSON.parse(text);}catch{throw Error(`${label} invalide : ${url} renvoie du HTML au lieu de JSON.`);}}
export async function initOrganization({map,maplibregl,initLegacy,onEditionChange,personalToken,onMapRequested=()=>{},repository}){
  const repo=repository||await openRepository(),forms=await fetchJsonRequired('./data/forms.json','configuration des formulaires');
  byId('postStatusLegend').innerHTML = Object.entries(POST_STATUS).map(([status, { label }]) =>
    `<span><img src="${postMarkerUrl(status)}" alt="">${label}</span>`).join('');
  const params=new URLSearchParams(location.search);
  let state=repo.state,editionId=state.editions.find(e=>e.id===(params.get('edition')||localStorage.getItem('gaubretrail-edition')))?.id||state.editions[0].id;
  for(const key of ['equipment','providers'])for(const record of state[key]||[])delete record.editionId;
  let tab='dashboard',query='',filter='',sort='asc',zone='',typeFilter='',postTypeFilter='',postVisibilityFilter='',equipmentGroupFilter='',routeLayers=[],liveMarkers=[],legacy=null,editing=null,picking=null,parcelMode=false,profileMarker=null,liveTime=null,liveCourseId='';
  const traces=new Map(),visibility=new Map(),scheduleEstimates=new Map(),scheduleLoads=new Map();let busy=false,renderGeneration=0,courseFocusGeneration=0;let organizationView=null,volunteerCreateRequest=0;
  if(params.get('route'))for(const c of scoped(state,'courses',editionId))visibility.set(c.id,String(c.distance)===params.get('route'));
  const edition=()=>state.editions.find(e=>e.id===editionId),rows=key=>globalKeys.includes(key)?state[key]:scoped(state,key,editionId);
  const volunteerEditionIds=volunteer=>{if(Array.isArray(volunteer.editionIds))return volunteer.editionIds;const assigned=[...new Set(state.assignments.filter(a=>a.volunteerId===volunteer.id).map(a=>a.editionId))];return assigned.length?assigned:state.editions.map(e=>e.id);};
  const volunteerInEdition=(volunteer,id=editionId)=>Boolean(volunteer.organizationMember)||volunteerEditionIds(volunteer).includes(id);
  const editionVolunteers=()=>state.volunteers.filter(volunteer=>!volunteer.organizationMember&&volunteerInEdition(volunteer));
  const providerPoints=provider=>{const points=Array.isArray(provider?.mapPoints)&&provider.mapPoints.length?provider.mapPoints:[provider];return points.filter(coordinates);};
  const providerEditionDetails=provider=>provider?.editionDetails?.[editionId]||{};
  const toggleEnabled=id=>byId(id)?.checked??true;
  const ref=(key,id)=>state[key].find(r=>r.id===id),name=(key,id)=>label(ref(key,id));
  const equipmentGroupOf=item=>item?.equipmentGroup||inferEquipmentGroup(item);
  const postEquipmentText=post=>{const selected=(post.equipmentNeeds||[]).map(need=>`${need.quantity||1} × ${name('equipmentTypes',need.typeId)}`).join('\n');return selected||post.equipmentNeeded||'—';};
  // Landowner information is reserved for organisers: it is neither rendered
  // nor offered as a filter on the public volunteer map.
  if(!repo.admin){byId('ownersToggle').checked=false;byId('ownersToggleControl').hidden=true;}
  const root=document.createElement('section');root.id='organization';root.hidden=true;
  root.innerHTML=`<div class="org-shell"><main class="org-main">${repo.admin&&!repo.remote?'<aside class="org-notice local-storage-notice">Mode local · Vos modifications restent dans ce navigateur. <button id="localBackup">Sauvegarder / publier</button></aside>':''}<header id="orgPageHeading" class="reference-page-heading"><div></div><div id="orgPageActions"></div></header><div id="orgStatus" role="status"></div><div id="orgContent"></div></main></div>`;
  const heading=root.querySelector('#orgPageHeading');
  const [headingText,headingActions]=heading.children;
  const postHeadingActions = document.createElement('div');
  postHeadingActions.className = 'post-page-actions';
  postHeadingActions.innerHTML = `
    ${repo.user?.role === 'viewer' ? '' : `<button type="button" class="post-matching-button">${iconSvg('checksquare')}Affectation intelligente</button>`}
    <button type="button" data-post-open-map>${iconSvg('map')}Voir la carte</button>
    <button type="button" class="primary-button">${iconSvg('plus')}Créer un poste</button>`;
  postHeadingActions.querySelector('.post-matching-button')?.addEventListener('click', () => navigate('matching'));
  postHeadingActions.querySelector('[data-post-open-map]').addEventListener('click', close);
  postHeadingActions.querySelector('.primary-button').addEventListener('click', () => edit('posts'));
  const courseHeadingActions = document.createElement('div');
  courseHeadingActions.className = 'course-page-actions';
  courseHeadingActions.innerHTML = `
    ${repo.user?.role === 'viewer' ? '' : `
      <button type="button" class="course-analysis-button">${iconSvg('search')}Analyser les parcours</button>
      <button type="button" class="primary-button">${iconSvg('upload')}Importer un parcours</button>`}`;
  courseHeadingActions.querySelector('.course-analysis-button')?.addEventListener('click', () => navigate('analysis'));
  courseHeadingActions.querySelector('.primary-button')?.addEventListener('click', () => importTrace());
  document.body.append(root);
  const referenceHost=document.createElement('div');
  referenceHost.id='kelpost-overview';
  referenceHost.className='kelpost-overview';
  referenceHost.hidden=true;
  const navigationHost=document.createElement('div');
  navigationHost.className='kelpost-overview org-navigation';
  navigationHost.hidden=true;
  root.before(navigationHost);
  root.after(referenceHost);
  let organizerView=null;
  const mobileViewport=window.matchMedia('(max-width: 860px)');
  function setSidebarCollapsed(collapsed){
    root.classList.toggle('sidebar-collapsed',collapsed);
    renderShell();
  }
  const dialog=document.createElement('dialog');dialog.id='orgDialog';document.body.append(dialog);
  const publicDialog=document.createElement('dialog');publicDialog.id='missionDialog';document.body.append(publicDialog);
  const closeDialogFromBackdrop=event=>{
    if(event.target===event.currentTarget&&!event.currentTarget.querySelector('.course-edit-form'))event.currentTarget.close();
  };
  dialog.addEventListener('click',closeDialogFromBackdrop);
  dialog.addEventListener('cancel',event=>{
    if(dialog.querySelector('.course-edit-form[aria-busy="true"]'))event.preventDefault();
  });
  dialog.addEventListener('close', () => dialog.removeAttribute('aria-labelledby'));
  publicDialog.addEventListener('click',closeDialogFromBackdrop);
  const profileBox=document.createElement('div');profileBox.id='interactiveProfile';profileBox.hidden=true;document.querySelector('.map-stage').append(profileBox);
  const mapTools=document.createElement('div');mapTools.className='org-map-tools';mapTools.innerHTML=`<button id="coursePicker" aria-haspopup="dialog">${iconSvg('mountain')}Parcours & profils</button>`+(repo.admin?'<button id="cadastreToggle">Afficher le cadastre</button><button id="parcelPick">Associer une parcelle</button>':'');document.querySelector('.map-stage').append(mapTools);
  const mapDetail=document.createElement('aside');mapDetail.id='mapDetailPanel';mapDetail.className='map-detail-panel';mapDetail.hidden=true;document.querySelector('.map-stage').append(mapDetail);
  const liveTrafficPanel=document.createElement('aside');liveTrafficPanel.id='liveTrafficPanel';liveTrafficPanel.hidden=true;document.querySelector('.map-stage').append(liveTrafficPanel);
  const status=(message,error=false)=>{
    const notice=byId('orgStatus');
    notice.className=`kelpost-feedback feedback-toast ${error?'org-error':'org-notice'}`;
    notice.dataset.kind=error?'error':'success';notice.setAttribute('role',error?'alert':'status');
    notice.innerHTML=message?`${iconSvg(error?'alert':'check')}<span>${esc(message)}</span><button type="button" class="feedback-dismiss" aria-label="Fermer la notification">${iconSvg('x')}</button>`:'';
    const dismiss=notice.querySelector('button');if(dismiss)dismiss.onclick=()=>notice.replaceChildren();
  };
  async function commit(next){if(busy)throw Error('Enregistrement en cours.');busy=true;try{await repo.save(next);state=repo.state;scheduleEstimates.clear();scheduleLoads.clear();status(repo.remote?'Enregistré sur le serveur.':'Enregistré sur cet appareil.');render();renderMap();}finally{busy=false;}}
  const mutate=async fn=>{const next=structuredClone(state);fn(next);await commit(next);};
  function setOrganizerVisible(visible){
    root.hidden=!visible;
    document.body.classList.toggle('dashboard-view',visible);
    const mapShell=byId('next-app-shell');
    if(mapShell){
      mapShell.inert=visible;
      if(visible)mapShell.setAttribute('aria-hidden','true');
      else mapShell.removeAttribute('aria-hidden');
    }
  }
  function close(){
    setOrganizerVisible(false);
    renderShell();
    return onMapRequested();
  }
  function open(nextTab=tab){
    const changed=tab!==nextTab;
    tab=nextTab;
    setOrganizerVisible(true);
    render();
    if(changed){root.querySelector('.org-main').scrollTop=0;referenceHost.scrollTop=0;}
  }
  function navigate(destination,postId){
    if(['matching','analysis'].includes(destination)&&repo.user?.role==='viewer')return;
    query='';filter='';postTypeFilter='';postVisibilityFilter='';equipmentGroupFilter='';
    sort='asc';
    if(destination==='map'){close();return;}
    open(destination);
    if(destination==='posts'&&postId)focusPostAssignments(postId);
  }
  function focusPostAssignments(postId){
    const details=byId(`post-assignments-${postId}`);
    if(!details)return;
    details.open=true;
    details.querySelector('summary').focus();
    details.scrollIntoView?.({block:'nearest'});
  }
  if(byId('localBackup'))byId('localBackup').onclick=()=>open('backup');
  byId('managerButton').textContent=repo.admin?'Administration':'Organisation';
  byId('managerButton').onclick=()=>{if(repo.admin)open();else location.href='/?admin=1';};
  function navigationGroups(){
    const groups=[['Pilotage',[['dashboard',OVERVIEW_LABEL],['preparation','Échéancier'],['timeline','Frise des horaires']]],['Équipe',[['volunteers','Bénévoles'],...(repo.remote?[['applications','Candidatures']]:[]),['posts','Postes'],...(repo.user?.role!=='viewer'?[['matching','Affectation intelligente']]:[]),['briefing','Convocations'],['organizationTeam','Équipe organisation'],...(repo.remote?[['messages',`Messages · ${rows('messages').filter(m=>m.status==='nouveau').length}`]]:[])]],['Parcours et terrain',[['courses','Parcours'],...(repo.user?.role!=='viewer'?[['analysis','Analyse des parcours']]:[]),['map','Carte interactive'],['aidStations','Ravitaillements'],['mapElements','Points sur la carte'],['terrain','Balisage / Débroussaillage'],['owners','Propriétaires'],['parcels','Parcelles']]],['Logistique',[['equipmentTypes','Matériel'],['equipment','Matériel placé sur la carte'],['inventory','Besoins matériels'],['supplies','Quantités ravitaillements'],['logistics','Livraisons et retours'],['providers','Prestataires']]],['Jour J',[['raceControl','PC course'],['live','Simulation des passages'],['roadbook','Roadbook']]],['Connecteurs',[['flows','Inscriptions Njuko']]],['Paramètres',[...(repo.capabilities.includes('clubs')?[['clubs','Associations']]:[]),['club','Mon événement'],['customization','Personnalisation'],['editions','Éditions'],['providerTypes','Types de prestataires'],...(repo.user?.role==='admin'?[['users','Utilisateurs']]:[]),['backup','Sauvegardes'],['audit','Journal des changements'],...(repo.remote?[['account','Mon compte']]:[])]]];
    const restricted={applications:'applications',messages:'conversations',account:'accounts',users:'accounts',audit:'audit',backup:'backups'};
    return groups.map(([title,items])=>[title,items.filter(([id])=>!restricted[id]||repo.capabilities.includes(restricted[id]))]).filter(([,items])=>items.length);
  }
  async function logout(){
    try { await repo.request('logout','POST'); location.href='/?admin=1'; }
    catch(error) {
      status(error.message,true);
      renderShell();
    }
  }
  async function reloadOrganization(){
    state=await repo.reload();
    if(!state.editions.some(item=>item.id===editionId)){
      updateEditionOptions();
      selectEdition(state.editions[0].id,false);
      return;
    }
    render();
    renderMap();
  }
  function selectEdition(id,focus=true){if(!state.editions.some(e=>e.id===id))return;if(picking)cancelPick();if(dialog.open)dialog.close();editionId=id;localStorage.setItem('gaubretrail-edition',id);applySeasonTheme(edition().season);byId('publicVolunteerSearch').value='';byId('publicVolunteerResults').innerHTML='';publicDialog.close();profileBox.hidden=true;profileMarker?.remove();byId('editionSelect').value=id;legacy?.replaceState(legacyState(state,id));onEditionChange(edition().season,edition());updateCourseOptions();if(focus&&coordinates(edition()))map.flyTo({center:[edition().lng,edition().lat],zoom:16.7,pitch:58,duration:1100});render();renderMap();}
  function currentPageTitle(){
    return ({matching:'Affectation intelligente',analysis:'Analyse des parcours',briefing:'Convocations',flows:'Inscriptions Njuko',club:'Mon événement',clubs:'Associations',dashboard:OVERVIEW_LABEL,organizationTeam:'Équipe organisation',applications:'Candidatures',users:'Utilisateurs',account:'Mon compte',audit:'Journal des changements',inventory:'Matériel nécessaire',backup:'Sauvegardes',mapElements:'Points sur la carte',terrain:'Balisage / Débroussaillage',live:'Mode Live',customization:'Personnalisation',roadbook:'Roadbook',timeline:'Frise des horaires',raceControl:'PC course',supplies:'Quantités ravitaillements',logistics:'Livraisons et retours',preparation:'Échéancier'})[tab]||forms[tab]?.title||tab;
  }
  function renderShell(){
    const visible=!root.hidden;
    const showReference=visible&&overviewViewNames.includes(tab);
    navigationHost.hidden=!visible;
    referenceHost.hidden=!showReference;
    root.classList.toggle('overview-open',showReference);
    if(!visible&&!organizerView)return;
    organizerView ||= mountOrganizer(navigationHost,referenceHost);
    const notification=byId('orgStatus');
    organizerView.render({
      visible,view:tab,title:currentPageTitle(),repo,state,editionId,groups:navigationGroups(),createRequest:volunteerCreateRequest,
      desktopCollapsed:root.classList.contains('sidebar-collapsed'),onSidebarToggle:setSidebarCollapsed,
      onNavigate:navigate,onEdition:id=>selectEdition(id,!mobileViewport.matches),onLogout:logout,
      onCreate:createEntity,onSave:commit,onEditPost:post=>edit('posts',post),onMap:close,loadTrace:getTrace,visibleCourses:isVisible,
      onReload:reloadOrganization,
      onMapPoint:async (point,key)=>{await close();if(root.hidden)showPoint(point,key);},
      notice:{message:notification.querySelector('span')?.textContent,error:notification.dataset.kind==='error',
        dismiss:()=>{notification.replaceChildren();renderShell();}},
    });
  }
  function render(){
    applyTerrainOptions(state.settings?.terrainOptions,!repo.independent);
    if(!repo.admin)return;
    if(!organizationViews.includes(tab)&&organizationView){organizationView.unmount();organizationView=null;}
    ++renderGeneration;byId('orgContent').onsubmit=null;byId('orgContent').onclick=null;
    applyBranding(state.settings);
    root.dataset.view=tab;
    renderShell();
    const page=organizationPages[tab];
    heading.hidden=!page;
    headingText.innerHTML=page?`<h1>${esc(page[1])}</h1><p>${esc(page[2])}</p>`:'';
    if (tab !== 'posts') postHeadingActions.remove();
    else if (!postHeadingActions.isConnected) headingActions.append(postHeadingActions);
    if (tab !== 'courses') courseHeadingActions.remove();
    else if (courseHeadingActions.childElementCount && !courseHeadingActions.isConnected) headingActions.append(courseHeadingActions);
    if(overviewViewNames.includes(tab))return;
    if(organizationViews.includes(tab)){
      organizationView ||= mountOrganizationView(byId('orgContent'));
      organizationView.render({view:tab,repo,state,editionId,headingActions,onSave:commit,onNavigate:open,onMap:close,onReload:reloadOrganization,onCreate:createEntity});
      return;
    }
    if(tab==='courses')return renderCoursesPage();
    if(tab==='customization')return renderCustomization();if(tab==='terrain')return renderTerrainTable();if(tab==='live')return renderLive();if(tab==='inventory')return renderInventory();if(tab==='messages')return renderMessages();if(['aidStations','mapElements'].includes(tab))return renderFieldTable();renderTable();
  }
  function createEntity(key){
    if(key==='volunteers'){volunteerCreateRequest++;open(key);}
    else {open(key);edit(key);}
  }
  function summary(key,r){if(key==='volunteers')return `${r.active?'Actif':'Inactif'} · `+rows('assignments').filter(a=>a.volunteerId===r.id).map(a=>`${name('posts',a.postId)} ${a.start}–${a.end}`).join(' / ');
    if(key==='posts'){const c=coverage(state,r),assignments=rows('assignments').filter(a=>a.postId===r.id),hours=postHours(r)==='—'?[...new Set(assignments.map(assignmentHours))].join(' puis ')||'—':postHours(r),estimate=scheduleEstimates.get(r.id),estimated=estimate?`Temps de début estimatif calculé : ${clockLabel(estimate.start)} · Temps de fin estimatif calculé : ${clockLabel(estimate.end)}`:scheduleLoads.has(r.id)?'Estimation en cours…':coordinates(r)?'Données de parcours à compléter':'Coordonnées du poste à compléter';return `${c.status} · ${c.assigned}/${c.required} · ${estimated} · Horaire appliqué ${hours} · `+assignments.map(a=>`${name('volunteers',a.volunteerId)} (${assignmentHours(a)})`).join(', ');}
    if(key==='courses')return `${r.distance} km · départ ${r.departureTime||'—'} · premier ${r.firstDuration||'—'} · dernier ${r.lastDuration||'—'} · D+ ${r.gain??'—'} m · D− ${r.loss??'—'} m · ${r.geojson||r.source?'Trace disponible':'Trace à importer'}`;
    if(key==='equipment')return `${name('equipmentTypes',r.typeId)} × ${r.quantity} · ${r.zone||'Sans zone'} · ${r.tables||0} tables / ${r.chairs||0} chaises`;
    if(key==='equipmentTypes')return `${equipmentGroupOf(r)} · ${r.availableQuantity??0} disponible(s)${r.width&&r.depth&&r.height?` · ${r.width} × ${r.depth} × ${r.height} m`:''}`;
    if(key==='parcels')return `${name('owners',r.ownerId)} · ${r.kind||'Parcelle'}`;
    if(key==='owners')return `${r.phone||''} · ${r.email||''} · ${state.parcels.filter(p=>p.ownerId===r.id).length} parcelle(s)`;
    if(key==='aidStations')return `RAV ${r.number} · km ${r.km??'—'} · ${r.start||'—'}–${r.end||'—'} · `+rows('assignments').filter(a=>a.postId===r.postId).map(a=>name('volunteers',a.volunteerId)).join(', ');
    return r.site||r.notes||r.use||r.phone||'';}
  function rowName(key,r){return key==='posts'?`Poste ${r.number} · ${r.name}`:key==='equipment'?(r.name||name('equipmentTypes',r.typeId)):label(r);}
  function filtered(){return rows(tab).filter(r=>!query||normalize(`${rowName(tab,r)} ${summary(tab,r)} ${r.email||''} ${r.phone||''}`).includes(normalize(query))).sort((a,b)=>rowName(tab,a).localeCompare(rowName(tab,b),'fr',{numeric:true})*(sort==='asc'?1:-1));}
  const volunteerSortName=volunteer=>`${volunteer.lastName||''} ${volunteer.firstName||''}`;
  function planningConflictPairs(assignments){
    const pairs=[];
    for(const assignment of assignments){
      for(const other of conflicts(state,assignment)){
        if(assignment.id<other.id||other.editionId!==editionId)pairs.push({assignment,other});
      }
    }
    return pairs;
  }
  function planningConflictAlert(pairs){if(!pairs.length)return '';return `<section class="planning-conflict-alert" role="alert"><strong>Conflit d’affectation · ${pairs.length}</strong><p>Un bénévole ne peut pas être présent à deux endroits sur le même créneau.</p><ul>${pairs.map(({assignment,other})=>`<li><b>${esc(label(ref('volunteers',assignment.volunteerId)))}</b> · ${esc(name('posts',assignment.postId))} (${esc(assignmentHours(assignment))}) et ${esc(name('posts',other.postId))} (${esc(assignmentHours(other))})</li>`).join('')}</ul></section>`;}
  function renderPostTable(){
    const direction = sort === 'desc' ? -1 : 1;
    const suggestions = reviewRows(state.routeSuggestions || [], editionId);
    const assignments = rows('assignments');
    const conflictPairs = planningConflictPairs(assignments);
    const conflictingIds = new Set(conflictPairs.flatMap(({ assignment, other }) => [assignment.id, other.id]));
    const assignmentsByPost = new Map();
    for (const assignment of assignments) {
      if (!assignmentsByPost.has(assignment.postId)) assignmentsByPost.set(assignment.postId, []);
      assignmentsByPost.get(assignment.postId).push(assignment);
    }
    const content = byId('orgContent');
    const expanded = new Set([...content.querySelectorAll('details[data-post-assignments][open]')].map(details => details.dataset.postAssignments));
    const allPosts = rows('posts').map(post => {
      const current = coverage(state, post);
      return { post, current, status: postStatus(post, current), place: postPlaceName(post, suggestions), assignments: assignmentsByPost.get(post.id) || [] };
    });
    const search = normalize(query);
    const posts = allPosts.filter(({ post, status, place, assignments }) => {
      const type = post.postType || inferPostType(post);
      const searchText = `${post.number || ''} ${post.name || ''} ${place} ${type} ${postEquipmentText(post)} ${post.instructions || ''}`;
      const matchesAssignment = assignment => normalize(`${name('volunteers', assignment.volunteerId)} ${assignment.date} ${assignmentHours(assignment)} ${assignment.instructions || ''}`).includes(search);
      return (!search || normalize(searchText).includes(search) || assignments.some(matchesAssignment)) && (!postTypeFilter || type === postTypeFilter) &&
        (!filter || status === filter) && (!postVisibilityFilter || Boolean(post.publicVisible) === (postVisibilityFilter === 'visible'));
    }).sort(({ post: a }, { post: b }) => `${a.number || ''} ${a.name || ''}`.localeCompare(`${b.number || ''} ${b.name || ''}`, 'fr', { numeric: true }) * direction);
    const hasSummerPost=post=>state.posts.some(existing=>existing.id===post.id||(existing.editionId===post.editionId&&String(existing.number)===String(post.number))),summerMissing=editionId==='summer-2026'&&summer2026PostTemplate.some(post=>!hasSummerPost(post));
    const filterOptions = Object.entries(POST_STATUS).map(([key, { label }]) =>
      `<option value="${key}" ${filter === key ? 'selected' : ''}>${label}</option>`).join('');
    content.innerHTML = `
      ${planningConflictAlert(conflictPairs)}
      ${renderPostCoverage(allPosts)}
      <div class="org-toolbar volunteer-toolbar post-toolbar">
        <input id="orgSearch" type="search" placeholder="Poste, lieu ou bénévole…" value="${esc(query)}" aria-label="Rechercher un poste">
        <select id="orgPostTypeFilter" aria-label="Filtrer par type de poste"><option value="">Tous les types</option>${postTypes.map(type => `<option ${postTypeFilter === type ? 'selected' : ''}>${esc(type)}</option>`).join('')}</select>
        <select id="orgFilter" aria-label="Filtrer par état du poste"><option value="">Tous les états</option>${filterOptions}</select>
        <select id="orgPostVisibilityFilter" aria-label="Filtrer par visibilité"><option value="">Toute visibilité</option><option value="visible" ${postVisibilityFilter === 'visible' ? 'selected' : ''}>Visibles</option><option value="hidden" ${postVisibilityFilter === 'hidden' ? 'selected' : ''}>Non visibles</option></select>
        <select id="orgSort" aria-label="Trier les postes"><option value="asc">N° croissant</option><option value="desc" ${sort === 'desc' ? 'selected' : ''}>N° décroissant</option></select>
        <button id="applyEstimatedSchedules">Appliquer les horaires estimés</button>
        ${summerMissing ? '<button id="loadSummerPosts">Charger les 32 besoins Été 2026</button>' : ''}
      </div>
      <p class="org-result-count">${posts.length} poste(s)</p>
      <div class="reference-post-grid">${renderPostCards(posts, expanded, conflictingIds)}</div>`;
    byId('orgSearch').oninput=event=>{const cursor=event.target.selectionStart;query=event.target.value;renderPostTable();const input=byId('orgSearch');input.focus();input.setSelectionRange(cursor,cursor);};byId('orgPostTypeFilter').onchange=event=>{postTypeFilter=event.target.value;renderPostTable();};byId('orgFilter').onchange=event=>{filter=event.target.value;renderPostTable();};byId('orgPostVisibilityFilter').onchange=event=>{postVisibilityFilter=event.target.value;renderPostTable();};byId('orgSort').onchange=event=>{sort=event.target.value;renderPostTable();};byId('applyEstimatedSchedules').onclick=applyEstimatedSchedules;
    if(byId('loadSummerPosts'))byId('loadSummerPosts').onclick=async()=>{const missing=summer2026PostTemplate.filter(post=>!hasSummerPost(post));try{await mutate(s=>s.posts.push(...structuredClone(missing)));status(`${missing.length} besoins Été 2026 ajoutés.`);}catch(error){status(error.message,true);}};
    content.onclick=async event=>{
      const button=event.target.closest('button');
      if(!button)return;
      const {addToPost,editAssignment,deleteAssignment,editPost,postMap,togglePostVisible,deletePost}=button.dataset;
      if(addToPost){
        const post=ref('posts',addToPost);
        if(post)edit('assignments',{postId:post.id,date:post.date||edition().date||'',start:post.start,endDate:post.endDate,end:post.end});
        return;
      }
      if(editAssignment){
        const assignment=ref('assignments',editAssignment);
        if(assignment)edit('assignments',assignment);
        return;
      }
      if(editPost){edit('posts',ref('posts',editPost));return;}
      if(postMap){await close();const post=ref('posts',postMap);if(root.hidden&&post)showPoint(post,'posts',16);return;}
      try{
        if(deleteAssignment&&confirm('Supprimer cette affectation ? La fiche du bénévole sera conservée.')){
          await mutate(s=>s.assignments=s.assignments.filter(assignment=>assignment.id!==deleteAssignment));
        }
        if(togglePostVisible){
          await mutate(s=>{const post=s.posts.find(item=>item.id===togglePostVisible);post.publicVisible=!post.publicVisible;});
        }
        if(deletePost){
          if(rows('assignments').some(assignment=>assignment.postId===deletePost)){
            status('Supprimez d’abord les affectations liées à ce poste.',true);
            return;
          }
          if(confirm('Supprimer définitivement ce poste ?'))await mutate(s=>s.posts=s.posts.filter(post=>post.id!==deletePost));
        }
      }catch(error){status(error.message,true);}
    };
    refreshPostEstimates();
  }
  function renderPostCoverage(posts) {
    const assigned = posts.reduce((total, { current }) => total + current.assigned, 0);
    const required = posts.reduce((total, { current }) => total + current.required, 0);
    const toComplete = posts.filter(({ status }) => status !== 'complete').length;
    return `<section class="reference-post-coverage">
      <div><h2>${assigned} sur ${required} places couvertes</h2><p>${toComplete} poste(s) à compléter ou à vérifier.</p></div>
      <div><progress value="${assigned}" max="${required || 1}" aria-label="Couverture des postes"></progress><b>${required ? Math.round(assigned / required * 100) : 0} %</b></div>
    </section>`;
  }
  function renderPostCards(posts, expanded, conflictingIds) {
    return posts.map(({ post, current, status, place, assignments }) => {
      const estimate = scheduleEstimates.get(post.id);
      const start = estimate ? clockLabel(estimate.start) : post.timeSlots?.[0]?.[0] || post.start || 'À préciser';
      const end = estimate ? clockLabel(estimate.end) : post.timeSlots?.at(-1)?.[1] || post.end || 'À préciser';
      const team = assignments.slice(0, 4).map(assignment => {
        const volunteer = ref('volunteers', assignment.volunteerId);
        const initials = [volunteer?.firstName, volunteer?.lastName].filter(Boolean).map(part => part[0]).join('');
        return `<span class="reference-avatar" title="${esc(label(volunteer))}">${esc(initials)}</span>`;
      }).join('');
      const { label: statusLabel, color } = POST_STATUS[status];
      const statusHint = current.status === 'Horaires à préciser' ? ' title="Horaires à préciser"' : '';
      const postName = esc(post.name);
      const id = esc(post.id);
      return `<article class="reference-post-card">
        <header>
          <div><span class="reference-page-tag">POSTE ${esc(post.number || '—')}</span><h2>${postName}</h2><p>${esc(post.postType || inferPostType(post))}</p></div>
          <span class="reference-chip" style="background:${color}"${statusHint}>${statusLabel}</span>
        </header>
        ${renderPostPreview(post, status)}
        <div class="reference-post-meta">
          ${place ? `<span class="kp-road-name" title="Lieu issu de l’analyse du parcours">${iconSvg('pin')}${esc(place)}</span>` : ''}
          <span>${iconSvg('route')}${esc((post.courseIds || []).map(id => name('courses', id)).join(' · ') || 'Parcours à préciser')}</span>
          <span>${iconSvg('clock')}${esc(start)} – ${esc(end)}</span>
        </div>
        <div class="reference-post-team"><span>Équipe affectée</span><strong>${current.assigned}/${current.required}</strong></div>
        <div class="reference-post-people">${team || '<small>Aucun bénévole affecté</small>'}</div>
        ${renderPostAssignments(post, assignments, expanded.has(post.id), conflictingIds)}
        <details><summary>Consignes & matériel</summary><p>${esc(post.instructions || 'Aucune consigne renseignée.')}</p><small>${esc(postEquipmentText(post))}</small></details>
        <footer>
          <button data-edit-post="${id}">${iconSvg('edit')}Modifier</button>
          <button class="icon-action" ${coordinates(post) ? `data-post-map="${id}"` : 'disabled'} aria-label="Voir ${postName} sur la carte" title="Voir sur la carte">${iconSvg('map')}</button>
          <button class="icon-action ${post.publicVisible ? 'is-visible' : 'is-hidden'}" data-toggle-post-visible="${id}" aria-label="${post.publicVisible ? 'Masquer' : 'Afficher'} ${postName}" title="${post.publicVisible ? 'Masquer' : 'Afficher'}">${iconSvg('eye')}</button>
          <button class="icon-action" data-delete-post="${id}" aria-label="Supprimer ${postName}" title="Supprimer">${actionIcons.delete}</button>
        </footer>
      </article>`;
    }).join('') || '<article class="reference-empty"><h2>Aucun poste</h2><p>Aucun poste ne correspond à ces filtres.</p></article>';
  }
  function renderPostAssignments(post, assignments, expanded, conflictingIds) {
    const editable = repo.user?.role !== 'viewer';
    const sorted = [...assignments].sort((a,b) => `${a.date} ${a.start || ''}`.localeCompare(`${b.date} ${b.start || ''}`));
    const entries = sorted.map(assignment => {
      const volunteer = ref('volunteers', assignment.volunteerId);
      const person = esc(label(volunteer));
      const endDate = assignment.endDate && assignment.endDate !== assignment.date ? ` · Fin le ${assignment.endDate}` : '';
      return `<li>
        <div>
          <strong>${person}</strong>
          <small>${esc(`${assignment.date} · ${assignmentHours(assignment)}${endDate}`)}</small>
          ${assignment.instructions ? `<small>${esc(assignment.instructions)}</small>` : ''}
          ${conflictingIds.has(assignment.id) ? '<span class="assignment-conflict">Chevauchement</span>' : ''}
          ${!participates(volunteer, editionId) ? '<span class="assignment-conflict">Bénévole à remplacer</span>' : ''}
        </div>
        ${editable ? `<div class="org-row-actions">
          <button type="button" class="icon-action edit-action" data-edit-assignment="${esc(assignment.id)}" title="Modifier l’affectation" aria-label="Modifier l’affectation de ${person}">${actionIcons.edit}</button>
          <button type="button" class="icon-action delete-action" data-delete-assignment="${esc(assignment.id)}" title="Supprimer l’affectation" aria-label="Supprimer l’affectation de ${person}">${actionIcons.delete}</button>
        </div>` : ''}
      </li>`;
    }).join('');
    return `<details id="post-assignments-${esc(post.id)}" data-post-assignments="${esc(post.id)}" ${expanded ? 'open' : ''}>
      <summary>Affectations (${assignments.length})</summary>
      ${entries ? `<ul class="reference-post-assignments">${entries}</ul>` : ''}
      ${editable ? `<button type="button" class="assignment-add-button" data-add-to-post="${esc(post.id)}">Affecter un bénévole</button>` : ''}
    </details>`;
  }
  function renderFieldTable(){
    const allItems=rows(tab),direction=sort==='desc'?-1:1;
    const courseLabels=item=>(item.courseIds||[]).map(id=>name('courses',id)).filter(Boolean);
    const matchesFilter=item=>{
      if(!filter)return true;
      if(filter==='visible')return item.visible!==false;
      if(filter==='hidden')return item.visible===false;
      if(filter==='unlinked')return !(item.courseIds||[]).length;
      if(filter==='unpositioned')return !coordinates(item);
      return true;
    };
    const items=allItems.filter(item=>{const searchText=`${rowName(tab,item)} ${summary(tab,item)} ${item.kind||''} ${item.notes||''} ${courseLabels(item).join(' ')}`;return (!query||normalize(searchText).includes(normalize(query)))&&matchesFilter(item);}).sort((a,b)=>rowName(tab,a).localeCompare(rowName(tab,b),'fr',{numeric:true})*direction);
    let note='',cards=[],filterOptions='',placeholder='',addLabel='',head='',body='';
    if(tab==='aidStations'){
      const visible=allItems.filter(item=>item.visible!==false).length,positioned=allItems.filter(coordinates).length,staffed=allItems.filter(item=>item.postId&&rows('assignments').some(assignment=>assignment.postId===item.postId)).length;
      note='Centralisez ici les ravitaillements, leurs horaires, leurs parcours et les équipes associées.';cards=[[allItems.length,'ravitaillements'],[visible,'visibles publiquement'],[positioned,'positionnés'],[staffed,'avec une équipe']];filterOptions=`<option value="">Tous les ravitaillements</option><option value="visible" ${filter==='visible'?'selected':''}>Visibles</option><option value="hidden" ${filter==='hidden'?'selected':''}>Masqués</option><option value="unlinked" ${filter==='unlinked'?'selected':''}>Sans parcours</option><option value="unpositioned" ${filter==='unpositioned'?'selected':''}>Sans position</option>`;placeholder='Numéro, nom, parcours ou information…';addLabel='+ Ajouter un ravitaillement';head='<th>Ravitaillement</th><th>Parcours</th><th>Horaires</th><th>Équipe</th><th>Informations</th><th>Actions</th>';
      body=items.map(item=>{const people=rows('assignments').filter(a=>a.postId===item.postId).map(a=>name('volunteers',a.volunteerId));return `<tr><td data-label="Ravitaillement" class="field-name-cell"><span class="volunteer-post-number">${esc(item.number||'—')}</span><button class="org-link" data-field-edit="${esc(item.id)}">${esc(item.name)}</button><small>km ${item.km??'—'}</small></td><td data-label="Parcours" class="field-tags">${courseLabels(item).map(text=>`<span>${esc(text)}</span>`).join('')||'<span class="org-muted">Aucun parcours</span>'}</td><td data-label="Horaires"><div class="post-time-range"><span><small>Ouverture</small><strong>${esc(item.start||'—')}</strong></span><i>→</i><span><small>Fermeture</small><strong>${esc(item.end||'—')}</strong></span></div></td><td data-label="Équipe" class="field-stack">${people.map(person=>`<span>${esc(person)}</span>`).join('')||'<span class="org-muted">Aucune affectation</span>'}</td><td data-label="Informations" class="post-text-cell">${esc(item.information||'—')}</td><td data-label="Actions" class="org-row-actions volunteer-actions field-actions"><button class="icon-action map-action" data-field-map="${esc(item.id)}" ${coordinates(item)?'':'disabled'} title="Voir sur la carte">${actionIcons.map}</button><button class="icon-action edit-action" data-field-edit="${esc(item.id)}" title="Modifier">${actionIcons.edit}</button><button class="icon-action post-visibility-action ${item.visible!==false?'is-visible':'is-hidden'}" data-field-visible="${esc(item.id)}" title="${item.visible!==false?'Masquer':'Afficher'}">${item.visible!==false?actionIcons.visible:actionIcons.hidden}</button><button class="icon-action delete-action" data-field-delete="${esc(item.id)}" title="Supprimer">${actionIcons.delete}</button></td></tr>`;}).join('');
    }else{
      const visible=allItems.filter(item=>item.visible!==false).length,positioned=allItems.filter(coordinates).length,kinds=new Set(allItems.map(item=>item.kind).filter(Boolean)).size;
      note='Retrouvez dans une seule vue les départs, arrivées, secours et autres repères publics de la carte.';cards=[[allItems.length,'points cartographiques'],[visible,'visibles publiquement'],[positioned,'positionnés'],[kinds,'types de point']];filterOptions=`<option value="">Tous les points</option><option value="visible" ${filter==='visible'?'selected':''}>Visibles</option><option value="hidden" ${filter==='hidden'?'selected':''}>Masqués</option><option value="unlinked" ${filter==='unlinked'?'selected':''}>Sans parcours</option><option value="unpositioned" ${filter==='unpositioned'?'selected':''}>Sans position</option>`;placeholder='Nom, type, parcours ou commentaire…';addLabel='+ Ajouter un point';head='<th>Type</th><th>Point</th><th>Parcours</th><th>Position</th><th>Commentaire</th><th>Actions</th>';
      body=items.map(item=>`<tr><td data-label="Type"><span class="post-type-chip">${esc(item.kind||'Point')}</span></td><td data-label="Point" class="field-name-cell"><button class="org-link" data-field-edit="${esc(item.id)}">${esc(item.name)}</button><small>${item.visible!==false?'Visible publiquement':'Masqué'}</small></td><td data-label="Parcours" class="field-tags">${courseLabels(item).map(text=>`<span>${esc(text)}</span>`).join('')||'<span class="org-muted">Tous / non lié</span>'}</td><td data-label="Position" class="field-coordinates">${coordinates(item)?`${Number(item.lat).toFixed(5)}<br>${Number(item.lng).toFixed(5)}`:'<span class="org-muted">À positionner</span>'}</td><td data-label="Commentaire" class="post-text-cell">${esc(item.notes||'—')}</td><td data-label="Actions" class="org-row-actions volunteer-actions field-actions"><button class="icon-action map-action" data-field-map="${esc(item.id)}" ${coordinates(item)?'':'disabled'} title="Voir sur la carte">${actionIcons.map}</button><button class="icon-action edit-action" data-field-edit="${esc(item.id)}" title="Modifier">${actionIcons.edit}</button><button class="icon-action post-visibility-action ${item.visible!==false?'is-visible':'is-hidden'}" data-field-visible="${esc(item.id)}" title="${item.visible!==false?'Masquer':'Afficher'}">${item.visible!==false?actionIcons.visible:actionIcons.hidden}</button><button class="icon-action delete-action" data-field-delete="${esc(item.id)}" title="Supprimer">${actionIcons.delete}</button></td></tr>`).join('');
    }
    byId('orgContent').innerHTML=`<p class="edition-scope-note"><strong>${esc(forms[tab].title)} · ${esc(edition().name)}</strong> · ${note}</p><div class="volunteer-overview field-overview">${cards.map(([value,label])=>`<article><b>${value}</b><span>${label}</span></article>`).join('')}</div><div class="org-toolbar volunteer-toolbar field-toolbar"><input id="orgSearch" type="search" value="${esc(query)}" placeholder="${placeholder}" aria-label="Rechercher"><select id="orgFilter" aria-label="Filtrer">${filterOptions}</select><select id="orgSort" aria-label="Trier"><option value="asc">Nom A → Z</option><option value="desc" ${sort==='desc'?'selected':''}>Nom Z → A</option></select><button id="orgAdd">${addLabel}</button>${tab==='courses'?'<button id="applyEstimatedSchedules">Appliquer les horaires estimés</button>':''}</div><p class="org-result-count">${items.length} résultat(s)</p><div class="org-table-wrap"><table class="volunteer-table field-table field-table-${tab}"><thead><tr>${head}</tr></thead><tbody>${body||`<tr><td colspan="6">Aucun élément ne correspond à ces filtres.</td></tr>`}</tbody></table></div>`;
    if(tab==='aidStations')renderAidCards(items);
    byId('orgSearch').oninput=event=>{const cursor=event.target.selectionStart;query=event.target.value;renderFieldTable();const input=byId('orgSearch');input.focus();input.setSelectionRange(cursor,cursor);};byId('orgFilter').onchange=event=>{filter=event.target.value;renderFieldTable();};byId('orgSort').onchange=event=>{sort=event.target.value;renderFieldTable();};byId('orgAdd').onclick=()=>edit(tab);
    byId('orgContent').onclick=event=>handleFieldAction(event,tab);
  }
  function renderAidCards(items){
    byId('orgContent').querySelector('.field-overview')?.remove();
    const plan=supplyPlan(state,editionId),grid=document.createElement('div');grid.className='reference-aid-grid';
    grid.innerHTML=items.map(station=>{
      const forecast=plan.stations.find(item=>item.station.id===station.id),water=forecast?.items.find(item=>/eau|water/i.test(item.name));
      const people=rows('assignments').filter(assignment=>assignment.postId===station.postId).map(assignment=>label(ref('volunteers',assignment.volunteerId)));
      return `<article class="reference-data-card reference-aid-card"><header><img src="/assets/kelpost-map/ravito.svg" alt=""><div><span class="reference-page-tag">${esc((station.courseIds||[]).map(id=>name('courses',id)).join(' · ')||'Parcours à préciser')} · KM ${esc(station.km??'—')}</span><h2>${esc(station.name||'Ravitaillement '+station.number)}</h2></div></header><div class="reference-chip-row"><span class="reference-chip mint">${esc(station.start||'À préciser')} – ${esc(station.end||'À préciser')}</span><span class="reference-chip">${forecast?.passages??'—'} passages estimés</span></div><div class="reference-detail-line">${iconSvg('users')}<div><b>${esc(people.join(', ')||'Équipe à affecter')}</b><p>Responsable / équipe</p></div></div><div class="reference-course-facts"><div><strong>${water?.quantity??'—'}</strong><small>${water?esc(water.unit)+' d’eau estimés':'Quantité d’eau à définir'}</small></div><div><strong>${people.length}</strong><small>Bénévoles affectés</small></div></div><p>${esc(station.information||'')}</p><footer><button class="primary-button" data-field-edit="${esc(station.id)}">${iconSvg('edit')}Modifier le ravito</button><button class="icon-action" data-field-map="${esc(station.id)}" ${coordinates(station)?'':'disabled'} aria-label="Voir ${esc(station.name)} sur la carte" title="Voir sur la carte">${iconSvg('map')}</button><button data-destination="supplies">${iconSvg('box')}Consommables</button></footer></article>`;
    }).join('')||'<article class="reference-empty"><h2>Aucun ravitaillement</h2><p>Ajoutez un point et renseignez ses besoins.</p></article>';
    byId('orgContent').querySelector('.org-table-wrap').replaceWith(grid);
  }
  function renderCoursesPage() {
    const content = byId('orgContent');
    const canEdit = repo.user?.role !== 'viewer';
    const allCourses = rows('courses');
    content.innerHTML = `
      <div class="reference-course-grid"></div>
      <p class="course-page-note">${iconSvg('lock')}<span>Les tracés importés sont enregistrés dans l’édition active et utilisés pour l’analyse des parcours.</span></p>
      <details class="course-page-options" ${query || filter || sort === 'desc' ? 'open' : ''}>
        <summary>Options des parcours</summary>
        <div class="course-page-tools">
          <input id="orgSearch" type="search" value="${esc(query)}" placeholder="Nom, distance, horaire ou trace…" aria-label="Rechercher un parcours">
          <select id="orgFilter" aria-label="Filtrer les parcours">
            ${[['', 'Tous les parcours'], ['visible', 'Affichés'], ['hidden', 'Masqués'], ['ready', 'Trace disponible'], ['missing', 'Trace à importer']]
              .map(([value, name]) => `<option value="${value}" ${filter === value ? 'selected' : ''}>${name}</option>`).join('')}
          </select>
          <select id="orgSort" aria-label="Trier les parcours">
            <option value="asc">Nom A → Z</option><option value="desc" ${sort === 'desc' ? 'selected' : ''}>Nom Z → A</option>
          </select>
          ${canEdit ? '<button id="orgAdd" type="button">Créer sans fichier</button><button id="applyEstimatedSchedules" type="button">Appliquer les horaires estimés</button>' : ''}
        </div>
      </details>`;
    const grid = content.querySelector('.reference-course-grid');
    const renderGrid = () => {
      const direction = sort === 'desc' ? -1 : 1;
      const search = normalize(query);
      const items = allCourses.filter(course => {
        const ready = Boolean(course.geojson || course.source);
        const matchesFilter = !filter || { visible: isVisible(course), hidden: !isVisible(course), ready, missing: !ready }[filter];
        const text = `${rowName('courses', course)} ${summary('courses', course)} ${course.traceFile || course.source || ''}`;
        return matchesFilter && (!search || normalize(text).includes(search));
      }).sort((a, b) => direction * rowName('courses', a).localeCompare(rowName('courses', b), 'fr', { numeric: true }));
      grid.innerHTML = items.map(course => `
        <article class="reference-course-card">
          ${courseVisual(course)}
          <div class="reference-course-body">
            <header><div><h2>${esc(course.name)}</h2><p>${esc(courseTraceLabel(course))}</p></div>
              <span class="reference-chip">${isVisible(course) ? 'Visible' : 'Masqué'}</span>
            </header>
            ${courseFacts(course)}
            <footer>
              ${canEdit ? `<button type="button" class="primary-button" data-field-edit="${esc(course.id)}">${iconSvg('edit')}Modifier les horaires</button>` : ''}
              <button type="button" data-course-sheet="${esc(course.id)}" aria-label="Fiche de ${esc(course.name)}">${iconSvg('file')}Fiche</button>
            </footer>
          </div>
        </article>`).join('') || `<article class="reference-empty"><h2>${allCourses.length ? 'Aucun résultat' : 'Aucun parcours'}</h2><p>${allCourses.length ? 'Modifiez la recherche ou le filtre.' : 'Cette édition ne contient aucun parcours.'}</p></article>`;
      if (canEdit) grid.insertAdjacentHTML('beforeend', `
        <article class="reference-course-card course-import-card">
          <h2>Nouveau parcours</h2>
          <div class="course-import-body">
            <span class="reference-icon-tile yellow">${iconSvg('info')}</span>
            <h3>GPX ou KML</h3>
            <p>Importez un tracé pour calculer sa distance et son dénivelé.</p>
            <button type="button" class="primary-button" data-course-import>${iconSvg('upload')}Importer</button>
          </div>
        </article>`);
      grid.querySelectorAll('[data-course-preview]').forEach(preview => loadCoursePreview(preview, ref('courses', preview.dataset.coursePreview)));
    };
    byId('orgSearch').oninput = event => { query = event.target.value; renderGrid(); };
    byId('orgFilter').onchange = event => { filter = event.target.value; renderGrid(); };
    byId('orgSort').onchange = event => { sort = event.target.value; renderGrid(); };
    if (canEdit) {
      byId('orgAdd').onclick = () => edit('courses');
      byId('applyEstimatedSchedules').onclick = applyEstimatedSchedules;
    }
    content.onclick = event => {
      const button = event.target.closest('button');
      if (button?.hasAttribute('data-course-import')) return importTrace();
      if (button?.dataset.courseSheet) return openCourseSheet(ref('courses', button.dataset.courseSheet), canEdit);
      return handleFieldAction(event, 'courses');
    };
    renderGrid();
  }

  function courseTraceLabel(course) {
    return course.traceFile || (course.geojson || course.source ? 'Tracé de l’édition' : 'Trace à importer');
  }

  function courseVisual(course) {
    return `<div class="reference-course-visual" data-course-preview="${esc(course.id)}">
      <span class="course-preview-message">${course.geojson || course.source ? 'Chargement du tracé…' : 'Trace à importer'}</span>
      <b class="reference-course-distance">${Number(course.distance || 0).toLocaleString('fr-FR')} km</b>
    </div>`;
  }

  function courseFacts(course) {
    const duration = value => {
      const minutes = durationMinutes(value);
      return Number.isFinite(minutes) ? `${minutes} min` : 'À préciser';
    };
    return `<div class="reference-course-facts">
        <div><small>Dénivelé positif</small><strong>${course.gain == null ? '—' : `${esc(course.gain)} m D+`}</strong></div>
        <div><small>Départ prévu</small><strong>${esc(course.departureTime || 'À définir')}</strong></div>
      </div>
      <div class="reference-chip-row">
        <span class="reference-chip">Premier : ${duration(course.firstDuration)}</span>
        <span class="reference-chip">Dernier : ${duration(course.lastDuration)}</span>
        <span class="reference-chip mint">${course.participants == null ? 'Effectif à préciser' : `${esc(course.participants)} inscrit${course.participants > 1 ? 's' : ''}`}</span>
      </div>`;
  }

  async function loadCoursePreview(element, course) {
    if (!course.geojson && !course.source) return;
    const message = element.querySelector('.course-preview-message');
    try {
      const preview = coursePreview(await getTrace(course));
      if (!element.isConnected) return;
      if (!preview) throw Error('Trace absente');
      const tiles = preview.tiles.map(tile => `<img src="${tile.url}" alt="" loading="lazy" decoding="async" referrerpolicy="strict-origin-when-cross-origin" style="left:${tile.left}%;top:${tile.top}%;width:${tile.width}%;height:${tile.height}%">`).join('');
      const lines = preview.paths.map(points => `<polyline points="${points}" vector-effect="non-scaling-stroke"/>`).join('');
      const color = esc(courseColor(course));
      message.outerHTML = `<div class="course-preview-tiles" aria-hidden="true">${tiles}</div>
        <svg viewBox="0 0 ${preview.width} ${preview.height}" preserveAspectRatio="none" role="img" aria-label="Tracé de ${esc(course.name)}">
          <g fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${lines}</g>
          <g fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${lines}</g>
        </svg>
        <a class="reference-course-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>`;
    } catch {
      message.textContent = 'Aperçu indisponible';
    }
  }

  function openCourseSheet(course, canEdit) {
    dialog.setAttribute('aria-labelledby', 'courseSheetTitle');
    dialog.innerHTML = `
      <header class="modal-header">
        <div><div class="reference-page-tag">Fiche parcours</div><h2 id="courseSheetTitle">${esc(course.name)}</h2></div>
        <button type="button" class="modal-close" aria-label="Fermer">×</button>
      </header>
      <div class="course-sheet" data-course-details="${esc(course.id)}">
        ${courseVisual(course)}
        <p>${esc(courseTraceLabel(course))} · ${isVisible(course) ? 'Visible sur la carte' : 'Masqué sur la carte'}</p>
        ${courseFacts(course)}
        <div class="course-sheet-actions">
          <button type="button" data-field-map="${esc(course.id)}" ${course.geojson || course.source ? '' : 'disabled'}>${iconSvg('map')}Voir sur la carte</button>
          <button type="button" data-field-profile="${esc(course.id)}">${iconSvg('mountain')}Voir le profil</button>
          ${canEdit ? `
            <button type="button" data-field-trace="${esc(course.id)}">${iconSvg('upload')}${course.geojson || course.source ? 'Remplacer la trace' : 'Importer une trace'}</button>
            <button type="button" data-field-visible="${esc(course.id)}">${iconSvg('eye')}${isVisible(course) ? 'Masquer' : 'Afficher'} sur la carte</button>
            <button type="button" data-field-delete="${esc(course.id)}">${actionIcons.delete}Supprimer le parcours</button>` : ''}
        </div>
      </div>`;
    const sheet = dialog.querySelector('.course-sheet');
    sheet.onclick = event => handleFieldAction(event, 'courses', true);
    dialog.querySelector('.modal-close').onclick = () => dialog.close();
    dialog.showModal();
    loadCoursePreview(sheet.querySelector('[data-course-preview]'), course);
  }

  async function handleFieldAction(event, key, fromSheet = false) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.destination) return open(button.dataset.destination);
    const { fieldEdit, fieldMap, fieldTrace, fieldProfile, fieldVisible, fieldDelete } = button.dataset;
    const id = fieldEdit || fieldMap || fieldTrace || fieldProfile || fieldVisible || fieldDelete;
    const item = id && ref(key, id);
    if (!item) return;
    try {
      if (fieldEdit) edit(key, item);
      else if (fieldMap || fieldProfile) {
        if (fromSheet) dialog.close();
        await close();
        if (fieldProfile) await showProfile(item);
        else if (key === 'courses') await focusCourse(item);
        else showPoint(item, key);
      } else if (fieldTrace) importTrace(item);
      else if (fieldVisible) {
        const nextVisibility = key === 'courses' ? !isVisible(item) : item.visible === false;
        const previousVisibility = visibility.get(id);
        if (key === 'courses') visibility.delete(id);
        try {
          await mutate(next => { next[key].find(value => value.id === id).visible = nextVisibility; });
        } catch (error) {
          if (key === 'courses' && previousVisibility !== undefined) visibility.set(id, previousVisibility);
          throw error;
        }
        if (fromSheet) dialog.close();
      } else if (fieldDelete) {
        if (key === 'courses' && ['posts', 'aidStations', 'mapElements'].some(collection => state[collection].some(point => point.courseIds?.includes(id)))) {
          if (fromSheet) dialog.close();
          status('Retirez d’abord ce parcours des postes et points qui lui sont liés.', true);
          return;
        }
        if (!confirm(`Supprimer définitivement « ${item.name} » ?`)) return;
        await mutate(next => { next[key] = next[key].filter(value => value.id !== id); });
        if (fromSheet) dialog.close();
      }
    } catch (error) {
      if (fromSheet) dialog.close();
      status(error.message, true);
    }
  }

  function renderTerrainTable(){
    const operations=legacy?.getState()?.editions?.[edition().season]||{signs:[],brushZones:[],markingSections:[]},statusLabels={to_mark:'À baliser',marked:'Balisé',to_unmark:'À débaliser',unmarked:'Débalisé'};
    const items=[...operations.signs.map(item=>({kind:'sign',item})),...operations.brushZones.map(item=>({kind:'brush',item})),...operations.markingSections.map(item=>({kind:'marking',item}))];
    const titleOf=entry=>entry.kind==='sign'?'Panneau':entry.kind==='brush'?'Débroussaillage':'Balisage',nameOf=entry=>entry.item.name||entry.item.label||'Sans nom',statusOf=entry=>entry.kind==='sign'?'Positionné':entry.kind==='brush'?(entry.item.done?'Terminé':'À faire'):(statusLabels[entry.item.status]||entry.item.status||'À baliser'),doneOf=entry=>entry.kind==='sign'||entry.item.done||['marked','unmarked'].includes(entry.item.status);
    const filteredItems=items.filter(entry=>{const text=`${titleOf(entry)} ${nameOf(entry)} ${statusOf(entry)} ${entry.item.manager||''} ${entry.item.note||''}`;const matchesType=!filter||filter===entry.kind||(filter==='pending'&&!doneOf(entry))||(filter==='done'&&doneOf(entry));return matchesType&&(!query||normalize(text).includes(normalize(query)));}).sort((a,b)=>nameOf(a).localeCompare(nameOf(b),'fr',{numeric:true})*(sort==='desc'?-1:1));
    const pending=items.filter(entry=>!doneOf(entry)).length,completed=items.filter(doneOf).length,totalLength=operations.markingSections.reduce((sum,item)=>sum+(Number(item.lengthKm)||0),0);
    const rowsHtml=filteredItems.map(entry=>{const item=entry.item,measure=entry.kind==='brush'?`${Math.round(Number(item.area)||0).toLocaleString('fr-FR')} m²`:entry.kind==='marking'?`${(Number(item.lengthKm)||0).toLocaleString('fr-FR',{maximumFractionDigits:2})} km`:'Point GPS',statusClass=doneOf(entry)?'is-complete':'is-incomplete';return `<tr><td data-label="Type"><span class="post-type-chip terrain-type-${entry.kind}">${titleOf(entry)}</span></td><td data-label="Intervention" class="field-name-cell"><strong>${esc(nameOf(entry))}</strong><small>${esc(item.note||'Aucune consigne')}</small></td><td data-label="État"><span class="field-status ${statusClass}">${esc(statusOf(entry))}</span></td><td data-label="Responsable & date" class="field-stack"><span>${esc(item.manager||'Non attribué')}</span><small>${esc(item.deadline||item.date||'—')}</small></td><td data-label="Mesure"><span class="field-count field-count-wide">${measure}</span></td><td data-label="Actions" class="org-row-actions volunteer-actions field-actions"><button class="icon-action map-action" data-terrain-focus="${esc(item.id)}" data-terrain-kind="${entry.kind}" title="Voir sur la carte">${actionIcons.map}</button>${entry.kind==='brush'?`<button class="icon-action active-action ${item.done?'is-enabled':''}" data-terrain-action="done" data-terrain-id="${esc(item.id)}" data-terrain-kind="brush" title="Changer l’état">${actionIcons.active}</button>`:entry.kind==='marking'?`<button class="icon-action field-text-action" data-terrain-action="advance" data-terrain-id="${esc(item.id)}" data-terrain-kind="marking" title="Passer à l’état suivant">SUIV.</button>`:''}<button class="icon-action delete-action" data-terrain-action="delete" data-terrain-id="${esc(item.id)}" data-terrain-kind="${entry.kind}" title="Supprimer">${actionIcons.delete}</button></td></tr>`;}).join('');
    byId('orgContent').innerHTML=`<p class="edition-scope-note"><strong>Balisage / Débroussaillage · ${esc(edition().name)}</strong> · Pilotez les interventions terrain depuis la même vue que les besoins et affectations.</p><div class="volunteer-overview field-overview"><article><b>${items.length}</b><span>interventions</span></article><article><b>${pending}</b><span>à traiter</span></article><article><b>${completed}</b><span>terminées / positionnées</span></article><article><b>${totalLength.toLocaleString('fr-FR',{maximumFractionDigits:2})}</b><span>km de balisage</span></article></div><div class="org-toolbar volunteer-toolbar field-toolbar"><input id="orgSearch" type="search" value="${esc(query)}" placeholder="Zone, responsable, consigne ou état…"><select id="orgFilter"><option value="">Toutes les interventions</option><option value="sign" ${filter==='sign'?'selected':''}>Panneaux</option><option value="brush" ${filter==='brush'?'selected':''}>Débroussaillage</option><option value="marking" ${filter==='marking'?'selected':''}>Balisage</option><option value="pending" ${filter==='pending'?'selected':''}>À traiter</option><option value="done" ${filter==='done'?'selected':''}>Terminées</option></select><select id="orgSort"><option value="asc">Nom A → Z</option><option value="desc" ${sort==='desc'?'selected':''}>Nom Z → A</option></select><button id="terrainManage">+ Ajouter / modifier</button></div><p class="org-result-count">${filteredItems.length} intervention(s)</p><div class="org-table-wrap"><table class="volunteer-table field-table terrain-table"><thead><tr><th>Type</th><th>Intervention</th><th>État</th><th>Responsable & date</th><th>Mesure</th><th>Actions</th></tr></thead><tbody>${rowsHtml||'<tr><td colspan="6">Aucune intervention ne correspond à ces filtres.</td></tr>'}</tbody></table></div>`;
    byId('orgSearch').oninput=event=>{const cursor=event.target.selectionStart;query=event.target.value;renderTerrainTable();const input=byId('orgSearch');input.focus();input.setSelectionRange(cursor,cursor);};byId('orgFilter').onchange=event=>{filter=event.target.value;renderTerrainTable();};byId('orgSort').onchange=event=>{sort=event.target.value;renderTerrainTable();};byId('terrainManage').onclick=()=>legacy?.open('signs');
    byId('orgContent').onclick=event=>{const button=event.target.closest('button');if(!button)return;const kind=button.dataset.terrainKind;if(button.dataset.terrainFocus){close();legacy?.focusOperation(kind,button.dataset.terrainFocus);return;}if(button.dataset.terrainAction){const item=items.find(entry=>entry.kind===kind&&entry.item.id===button.dataset.terrainId);if(!item)return;if(button.dataset.terrainAction==='delete'&&!confirm(`Supprimer « ${nameOf(item)} » ?`))return;legacy?.actionOperation(kind,button.dataset.terrainId,button.dataset.terrainAction);}};
  }
  function renderEquipmentCatalog(){
    const direction=sort==='desc'?-1:1,allItems=state.equipmentTypes,totalAvailable=allItems.reduce((total,item)=>total+(item.availableQuantity||0),0),linkedToPosts=allItems.filter(item=>state.posts.some(post=>(post.equipmentNeeds||[]).some(need=>need.typeId===item.id))).length;
    const matches=allItems.filter(item=>(!query||normalize(`${item.name||''} ${equipmentGroupOf(item)}`).includes(normalize(query)))&&(!equipmentGroupFilter||equipmentGroupOf(item)===equipmentGroupFilter)).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'fr',{numeric:true})*direction);
    const groupsHtml=equipmentGroups.map(group=>{
      const items=matches.filter(item=>equipmentGroupOf(item)===group);
      if((equipmentGroupFilter&&group!==equipmentGroupFilter)||!items.length)return '';
      return `<section class="equipment-catalog-group reference-data-card"><header><div><h3>${esc(group)}</h3><p>${items.length} référence(s) · Stock commun aux éditions</p></div></header><div class="reference-table-scroll"><table><thead><tr><th>Matériel</th><th>Stock</th><th>Postes liés</th><th>Action</th></tr></thead><tbody>${items.map(item=>{
        const dimensions=item.width&&item.depth&&item.height?`${item.width} × ${item.depth} × ${item.height} m`:'Dimensions à renseigner';
        const linked=state.posts.filter(post=>(post.equipmentNeeds||[]).some(need=>need.typeId===item.id)).length;
        return `<tr><td data-label="Matériel"><b>${esc(item.name)}</b><small>${esc(dimensions)}</small></td><td data-label="Stock">${item.availableQuantity??'À renseigner'}</td><td data-label="Postes liés">${linked}</td><td data-label="Action" class="org-row-actions"><button data-equipment-edit="${esc(item.id)}" aria-label="Modifier ${esc(item.name)}">${iconSvg('edit')}Modifier</button><button class="icon-action" data-equipment-delete="${esc(item.id)}" aria-label="Supprimer ${esc(item.name)}" title="Supprimer">${actionIcons.delete}</button></td></tr>`;
      }).join('')}</tbody></table></div></section>`;
    }).join('');
    byId('orgContent').innerHTML=`<p class="edition-scope-note"><strong>Catalogue matériel</strong> · Les références sont communes à toutes les éditions. Le matériel Commissaire peut être rattaché aux besoins de chaque poste.</p><div class="volunteer-overview equipment-overview"><article><b>${allItems.length}</b><span>références</span></article><article><b>${totalAvailable}</b><span>unités disponibles</span></article><article><b>${linkedToPosts}</b><span>références liées aux postes</span></article><article><b>${equipmentGroups.length}</b><span>groupes de matériel</span></article></div><div class="org-toolbar volunteer-toolbar"><input id="orgSearch" type="search" placeholder="Rechercher du matériel…" value="${esc(query)}" aria-label="Rechercher du matériel"><select id="equipmentGroupFilter" aria-label="Filtrer par groupe"><option value="">Tous les groupes</option>${equipmentGroups.map(group=>`<option ${equipmentGroupFilter===group?'selected':''}>${esc(group)}</option>`).join('')}</select><select id="orgSort" aria-label="Trier le matériel"><option value="asc">Nom A → Z</option><option value="desc" ${sort==='desc'?'selected':''}>Nom Z → A</option></select><button id="orgAdd">+ Ajouter du matériel</button></div><p class="org-result-count">${matches.length} résultat(s)</p><div class="equipment-catalog">${groupsHtml||'<p class="org-muted">Aucun matériel ne correspond à ces filtres.</p>'}</div>`;
    byId('orgSearch').oninput=event=>{const cursor=event.target.selectionStart;query=event.target.value;renderEquipmentCatalog();const input=byId('orgSearch');input.focus();input.setSelectionRange(cursor,cursor);};
    byId('equipmentGroupFilter').onchange=event=>{equipmentGroupFilter=event.target.value;renderEquipmentCatalog();};byId('orgSort').onchange=event=>{sort=event.target.value;renderEquipmentCatalog();};byId('orgAdd').onclick=()=>edit('equipmentTypes');
    byId('orgContent').onclick=async event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.equipmentEdit){edit('equipmentTypes',ref('equipmentTypes',button.dataset.equipmentEdit));return;}if(button.dataset.equipmentDelete){const id=button.dataset.equipmentDelete,item=ref('equipmentTypes',id),placed=state.equipment.some(entry=>entry.typeId===id),postLinked=state.posts.some(post=>(post.equipmentNeeds||[]).some(need=>need.typeId===id));if(placed||postLinked){status(`Impossible de supprimer « ${item?.name||'ce matériel'} » : retirez-le d’abord ${placed?'du matériel placé':''}${placed&&postLinked?' et ':''}${postLinked?'des postes':''}.`,true);return;}if(!confirm(`Supprimer définitivement « ${item?.name||'ce matériel'} » ?`))return;try{await mutate(s=>s.equipmentTypes=s.equipmentTypes.filter(entry=>entry.id!==id));}catch(error){status(error.message,true);}}};
  }
  function filteredProviders(){const direction=sort==='desc'?-1:1;return state.providers.filter(provider=>{const type=ref('providerTypes',provider.typeId),searchText=`${provider.company||''} ${type?.name||''} ${provider.firstName||''} ${provider.lastName||''} ${provider.phone||''} ${provider.email||''} ${provider.address||''}`;return (!query||normalize(searchText).includes(normalize(query)))&&(!filter||provider.typeId===filter);}).sort((a,b)=>String(a.company||'').localeCompare(String(b.company||''),'fr',{numeric:true})*direction);}
  function renderProviderTable(){const providers=state.providers,types=[...state.providerTypes].sort((a,b)=>label(a).localeCompare(label(b),'fr')),located=providers.filter(coordinates).length,represented=new Set(providers.map(provider=>provider.typeId).filter(Boolean)).size;
    byId('orgContent').innerHTML=`<p class="edition-scope-note"><strong>Prestataires</strong> · Annuaire commun à toutes les éditions.</p><div class="volunteer-overview provider-overview"><article><b>${providers.length}</b><span>prestataires</span></article><article><b>${represented}</b><span>types représentés</span></article><article><b>${located}</b><span>positionnés sur la carte</span></article></div><div class="org-toolbar volunteer-toolbar"><input id="orgSearch" type="search" placeholder="Société, type, contact ou adresse…" value="${esc(query)}" aria-label="Rechercher un prestataire"><select id="orgFilter" aria-label="Filtrer par type"><option value="">Tous les types</option>${types.map(type=>`<option value="${esc(type.id)}" ${filter===type.id?'selected':''}>${esc(label(type))}</option>`).join('')}</select><select id="orgSort" aria-label="Trier les prestataires"><option value="asc">Société A → Z</option><option value="desc" ${sort==='desc'?'selected':''}>Société Z → A</option></select><button id="orgAdd">+ Ajouter un prestataire</button></div><div id="orgRows"></div>`;
    byId('orgSearch').oninput=event=>{query=event.target.value;renderProviderRows();};byId('orgFilter').onchange=event=>{filter=event.target.value;renderProviderRows();};byId('orgSort').onchange=event=>{sort=event.target.value;renderProviderRows();};byId('orgAdd').onclick=()=>edit('providers');renderProviderRows();
  }
  function renderProviderRows(){const items=filteredProviders();byId('orgRows').innerHTML=`<p class="org-result-count">${items.length} résultat(s)</p><div class="org-table-wrap"><table class="volunteer-table provider-table"><thead><tr><th>Société</th><th>Type</th><th>Contact</th><th>Coordonnées</th><th>Points carte</th><th>Édition · coût</th><th>Statut</th><th>Actions</th></tr></thead><tbody>${items.map(provider=>{const type=ref('providerTypes',provider.typeId),contact=[provider.firstName,provider.lastName].filter(Boolean).join(' '),points=providerPoints(provider),details=providerEditionDetails(provider),cost=Number.isFinite(details.cost)?`${details.cost.toLocaleString('fr-FR',{style:'currency',currency:'EUR'})}`:'—';return `<tr><td data-label="Société" class="provider-name"><button class="org-link" data-provider-edit="${esc(provider.id)}">${esc(provider.company)}</button></td><td data-label="Type"><span class="provider-type-chip">${esc(label(type))}</span></td><td data-label="Contact"><strong>${esc(contact||'—')}</strong></td><td data-label="Coordonnées" class="volunteer-contact">${provider.phone?`<a href="tel:${esc(provider.phone.replace(/[^+\d]/g,''))}">${esc(provider.phone)}</a>`:'<span>—</span>'}${provider.email?`<a href="mailto:${esc(provider.email)}">${esc(provider.email)}</a>`:''}</td><td data-label="Points carte" class="provider-location"><strong>${points.length}</strong><small class="field-status ${points.length?'is-complete':'is-empty'}">${points.length?'point(s) attribué(s)':'À positionner'}</small></td><td data-label="${esc(edition().name)} · coût">${esc(cost)}</td><td data-label="Statut"><span class="field-status ${details.validated?'is-complete':'is-empty'}">${details.validated?'Validé':'À valider'}</span></td><td data-label="Actions" class="org-row-actions volunteer-actions"><button class="icon-action map-action" data-provider-map="${esc(provider.id)}" ${points.length?'':'disabled'} title="Voir sur la carte" aria-label="Voir ${esc(provider.company)} sur la carte">${actionIcons.map}</button><button class="icon-action edit-action" data-provider-edit="${esc(provider.id)}" title="Modifier" aria-label="Modifier ${esc(provider.company)}">${actionIcons.edit}</button><button class="icon-action delete-action" data-provider-delete="${esc(provider.id)}" title="Supprimer" aria-label="Supprimer ${esc(provider.company)}">${actionIcons.delete}</button></td></tr>`;}).join('')||'<tr><td colspan="8">Aucun prestataire ne correspond à ces filtres.</td></tr>'}</tbody></table></div>`;
    byId('orgRows').onclick=async event=>{const button=event.target.closest('button');if(!button)return;try{if(button.dataset.providerEdit)edit('providers',ref('providers',button.dataset.providerEdit));if(button.dataset.providerMap){const provider=ref('providers',button.dataset.providerMap);close();showPoint(provider,'providers');}if(button.dataset.providerDelete){const provider=ref('providers',button.dataset.providerDelete);if(!confirm(`Supprimer le prestataire « ${provider?.company||'sans nom'} » ?`))return;await mutate(s=>s.providers=s.providers.filter(item=>item.id!==button.dataset.providerDelete));}}catch(error){status(error.message,true);}};
  }
  function renderEditionTable(){
    const editions=[...state.editions].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
    const importOptions=editions.filter(item=>item.id!==editionId).map(item=>`<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('');
    byId('orgContent').innerHTML=`<p class="edition-scope-note"><strong>Éditions</strong> · Dupliquez la configuration terrain ou reprenez l’annuaire d’une édition précédente sans copier ses affectations.</p><div class="org-toolbar volunteer-toolbar"><button id="orgAdd">+ Créer une édition</button>${importOptions?`<select id="editionVolunteerSource" aria-label="Édition source des bénévoles">${importOptions}</select><button id="importEditionVolunteers">Importer les bénévoles</button>`:''}</div><section class="reference-data-card"><header><h2>Mes éditions</h2></header><div class="reference-table-scroll"><table class="volunteer-table"><thead><tr><th>Édition</th><th>Date</th><th>Parcours</th><th>Postes</th><th>Bénévoles</th><th>Actions</th></tr></thead><tbody>${editions.map(item=>`<tr><td data-label="Édition"><strong>${esc(item.name)}</strong></td><td data-label="Date">${esc(item.date||'—')}</td><td data-label="Parcours">${state.courses.filter(row=>row.editionId===item.id).length}</td><td data-label="Postes">${state.posts.filter(row=>row.editionId===item.id).length}</td><td data-label="Bénévoles">${state.volunteers.filter(v=>volunteerInEdition(v,item.id)&&!v.organizationMember).length}</td><td data-label="Actions" class="org-row-actions"><button data-edition-edit="${esc(item.id)}">Modifier</button><button data-edition-duplicate="${esc(item.id)}">Dupliquer</button></td></tr>`).join('')}</tbody></table></div></section>`;
    byId('orgAdd').onclick=()=>edit('editions');if(byId('importEditionVolunteers'))byId('importEditionVolunteers').onclick=async()=>{const sourceId=byId('editionVolunteerSource').value;try{await mutate(s=>{for(const volunteer of s.volunteers.filter(v=>!v.organizationMember&&(Array.isArray(v.editionIds)?v.editionIds.includes(sourceId):s.assignments.some(a=>a.volunteerId===v.id&&a.editionId===sourceId)))){volunteer.editionIds=[...new Set([...(volunteer.editionIds||[]),editionId])];}});status('Bénévoles de l’édition précédente ajoutés sans affectation.');}catch(error){status(error.message,true);}};
    byId('orgContent').onclick=event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.editionEdit)edit('editions',ref('editions',button.dataset.editionEdit));if(button.dataset.editionDuplicate){const source=ref('editions',button.dataset.editionDuplicate);if(!source)return;mutate(s=>{const newId=uid(),courseIds=new Map(),postIds=new Map(),copy=item=>({...structuredClone(item),id:uid(),editionId:newId});const duplicate={...structuredClone(source),id:newId,name:`${source.name} – copie`,date:'',year:Number(source.year||0)+1};s.editions.push(duplicate);const courses=s.courses.filter(item=>item.editionId===source.id).map(item=>{const next=copy(item);courseIds.set(item.id,next.id);return next;});const posts=s.posts.filter(item=>item.editionId===source.id).map(item=>{const next=copy(item);postIds.set(item.id,next.id);next.courseIds=(next.courseIds||[]).map(id=>courseIds.get(id)||id);return next;});s.courses.push(...courses);s.posts.push(...posts);for(const key of ['aidStations','parcels','mapElements'])s[key].push(...s[key].filter(item=>item.editionId===source.id).map(item=>{const next=copy(item);next.courseIds=(next.courseIds||[]).map(id=>courseIds.get(id)||id);if(next.postId)next.postId=postIds.get(next.postId)||next.postId;return next;}));if(s.operations?.[source.id]){s.operations||={};s.operations[newId]=structuredClone(s.operations[source.id]);}}).then(()=>status(`Édition « ${source.name} » dupliquée : parcours, postes et configuration repris sans affectation.`)).catch(error=>status(error.message,true));}};
  }
  function renderTable(){if(tab==='posts')return renderPostTable();if(tab==='equipmentTypes')return renderEquipmentCatalog();if(tab==='providers')return renderProviderTable();if(tab==='editions')return renderEditionTable();const filters=[],globalNote=tab==='equipment'?'<p class="edition-scope-note"><strong>Matériel placé</strong> · Ces emplacements sont communs à toutes les éditions.</p>':'';
    const summerMissing=false;
    byId('orgContent').innerHTML=`${globalNote}<div class="org-toolbar"><input id="orgSearch" type="search" placeholder="Rechercher…" value="${esc(query)}" aria-label="Rechercher"><select id="orgFilter" aria-label="Filtrer"><option value="">Tous</option>${filters.map(f=>`<option value="${esc(f)}" ${filter===f?'selected':''}>${esc(({active:'Actifs',inactive:'Inactifs',hidden:'Masqués'})[f]||f)}</option>`).join('')}</select><select id="orgSort" aria-label="Trier"><option value="asc">Nom A → Z</option><option value="desc" ${sort==='desc'?'selected':''}>Nom Z → A</option></select><button id="orgAdd">+ Ajouter</button>${tab==='courses'?'<button id="applyEstimatedSchedules">Appliquer les horaires estimés</button>':''}${summerMissing?'<button id="loadSummerPosts">Charger les 32 besoins Été 2026</button>':''}</div>${tab==='courses'?'<p>Après avoir renseigné les heures et temps de course, appliquez ici les estimations aux postes et aux bénévoles.</p>':''}${tab==='parcels'?'<p>Activez « Associer une parcelle », puis cliquez sur le cadastre ou dessinez une emprise.</p><button id="drawParcel">Dessiner une parcelle</button>':''}<div id="orgRows"></div>`;
    byId('orgSearch').oninput=e=>{query=e.target.value;renderRows();};byId('orgFilter').onchange=e=>{filter=e.target.value;renderRows();};byId('orgSort').onchange=e=>{sort=e.target.value;renderRows();};byId('orgAdd').onclick=()=>tab==='parcels'?drawParcel():edit(tab);if(byId('applyEstimatedSchedules'))byId('applyEstimatedSchedules').onclick=applyEstimatedSchedules;if(byId('drawParcel'))byId('drawParcel').onclick=drawParcel;if(byId('loadSummerPosts'))byId('loadSummerPosts').onclick=async()=>{const missing=summer2026PostTemplate.filter(post=>!hasSummerPost(post));try{await mutate(s=>s.posts.push(...structuredClone(missing)));status(`${missing.length} besoins Été 2026 ajoutés.`);}catch(error){status(error.message,true);}};if(['volunteers','owners'].includes(tab))byId('orgContent').insertBefore(contactToolbar({key:tab,records:rows(tab),state,dialog,commit,status}),byId('orgRows'));renderRows();}
  function renderRows(){const items=filtered(),ownerOptions=(labels,value)=>Object.entries(labels).map(([key,text])=>`<option value="${key}" ${key===value?'selected':''}>${text}</option>`).join(''),referentOptions=value=>'<option value="">Non attribué</option>'+state.volunteers.filter(v=>(v.active&&v.organizationMember)||v.id===value).sort((a,b)=>label(a).localeCompare(label(b),'fr')).map(v=>`<option value="${esc(v.id)}" ${v.id===value?'selected':''}>${esc(label(v))}</option>`).join('');byId('orgRows').innerHTML=`<p>${items.length} résultat(s)</p><section class="reference-data-card"><header><h2>${esc(forms[tab]?.title||'Donn\u00e9es')}</h2></header><div class="reference-table-scroll"><table class="volunteer-table"><thead><tr><th>Nom / repère</th><th>Informations</th>${tab==='owners'?'<th>Statut</th><th>Référent</th><th>Accord</th><th>Remercié</th>':''}<th>Actions</th></tr></thead><tbody>${items.map(r=>`<tr><td data-label="Nom / repère"><button class="org-link" data-edit="${esc(r.id)}">${esc(rowName(tab,r))}</button></td><td data-label="Informations">${esc(summary(tab,r))}</td>${tab==='owners'?`<td data-label="Statut"><select class="owner-status" data-owner-id="${esc(r.id)}" data-owner-field="landRole" aria-label="Statut de ${esc(rowName(tab,r))}">${ownerOptions(ownerRoleLabels,r.landRole||'owner')}</select></td><td data-label="Référent"><select class="owner-status owner-referent" data-owner-id="${esc(r.id)}" data-owner-field="referentId" aria-label="Référent de ${esc(rowName(tab,r))}">${referentOptions(r.referentId||'')}</select></td><td data-label="Accord"><select class="owner-status" data-owner-id="${esc(r.id)}" data-owner-field="agreementStatus" aria-label="Accord de ${esc(rowName(tab,r))}">${ownerOptions(ownerAgreementLabels,r.agreementStatus||'to_contact')}</select></td><td data-label="Remercié"><select class="owner-status" data-owner-id="${esc(r.id)}" data-owner-field="thankedStatus" aria-label="Remerciement de ${esc(rowName(tab,r))}">${ownerOptions(ownerThankedLabels,r.thankedStatus||'todo')}</select></td>`:''}<td data-label="Actions" class="org-row-actions"><button data-edit="${esc(r.id)}">Modifier</button>${coordinates(r)?`<button data-map="${esc(r.id)}">Carte</button>`:''}${tab==='courses'?`<button data-trace="${esc(r.id)}">GPX/KML</button><button data-profile="${esc(r.id)}">Profil</button><button data-visible="${esc(r.id)}">${isVisible(r)?'Masquer':'Afficher'}</button>`:''}<button data-delete="${esc(r.id)}" aria-label="Supprimer ${esc(rowName(tab,r))}">Supprimer</button></td></tr>`).join('')||`<tr><td colspan="${tab==='owners'?7:3}">Aucune donnée pour cette sélection. Ajoutez votre premier élément.</td></tr>`}</tbody></table></div></section>`;
    byId('orgRows').onchange=async e=>{const select=e.target.closest('[data-owner-field]');if(!select)return;select.disabled=true;try{await mutate(s=>{const owner=s.owners.find(r=>r.id===select.dataset.ownerId);if(!owner)throw Error('Propriétaire introuvable.');owner[select.dataset.ownerField]=select.value;});}catch(error){status(error.message,true);renderRows();}};
    byId('orgRows').onclick=async e=>{const b=e.target.closest('button');if(!b)return;try{if(b.dataset.edit)edit(tab,ref(tab,b.dataset.edit));if(b.dataset.map){close();showPoint(ref(tab,b.dataset.map),tab);}if(b.dataset.delete){if(!confirm('Supprimer cet élément ? Les relations existantes empêcheront une suppression incohérente.'))return;await mutate(s=>s[tab]=s[tab].filter(r=>r.id!==b.dataset.delete));}if(b.dataset.visible){const id=b.dataset.visible;await mutate(s=>{const c=s.courses.find(c=>c.id===id);c.visible=!isVisible(c);visibility.delete(id);});}if(b.dataset.trace)importTrace(ref('courses',b.dataset.trace));if(b.dataset.profile){close();await showProfile(ref('courses',b.dataset.profile));}}catch(e){status(e.message,true);}};
  }
  function fieldHtml([key,title,type,required],r){if(type==='editions')return `<fieldset class="edition-checkboxes"><legend>${esc(title)}${required?' *':''}</legend>${state.editions.map(item=>`<label><input name="${key}" type="checkbox" value="${esc(item.id)}" ${(r[key]||[]).includes(item.id)?'checked':''}> ${esc(item.name)}</label>`).join('')}</fieldset>`;if(type==='equipmentNeeds'){const selected=new Map((r[key]||[]).map(need=>[need.typeId,need.quantity])),groups=equipmentGroups.filter(group=>group==='Commissaire'||state.equipmentTypes.some(item=>selected.has(item.id)&&equipmentGroupOf(item)===group)).map(group=>{const items=state.equipmentTypes.filter(item=>equipmentGroupOf(item)===group&&(group==='Commissaire'||selected.has(item.id))).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'fr',{numeric:true}));if(!items.length)return '';const heading=group==='Commissaire'?'Commissaire · lié au poste':`${group} · déjà lié`;return `<section class="equipment-needs-group"><h4>${esc(heading)}</h4>${items.map(item=>`<label><input data-equipment-check type="checkbox" name="${key}" value="${esc(item.id)}" ${selected.has(item.id)?'checked':''}><span>${esc(item.name)}<small>${item.availableQuantity??0} disponible(s)</small></span><input data-equipment-quantity="${esc(item.id)}" name="${key}Quantity:${esc(item.id)}" type="number" min="1" step="1" value="${selected.get(item.id)||1}" ${selected.has(item.id)?'':'disabled'} aria-label="Quantité nécessaire de ${esc(item.name)}"></label>`).join('')}</section>`;}).join('');return `<fieldset class="equipment-needs"><legend>${esc(title)}</legend><p>Sélectionnez le matériel du groupe Commissaire enregistré dans Logistique → Matériel et indiquez la quantité nécessaire.</p>${groups||'<p class="org-muted">Aucun matériel Commissaire enregistré. Ajoutez-le depuis Logistique → Matériel.</p>'}${r.equipmentNeeded?`<small class="legacy-equipment">Ancienne saisie : ${esc(r.equipmentNeeded)}</small>`:''}</fieldset>`;}const value=r[key]??(type==='color'?'#16875f':'');let input;
    if(type==='checkbox')input=`<input name="${key}" type="checkbox" ${value?'checked':''}>`;
    else if(type==='postType')input=`<select name="${key}" ${required?'required':''}>${postTypes.map(option=>`<option ${value===option?'selected':''}>${esc(option)}</option>`).join('')}</select>`;
    else if(type==='equipmentGroup')input=`<select name="${key}" ${required?'required':''}>${equipmentGroups.map(option=>`<option ${value===option?'selected':''}>${esc(option)}</option>`).join('')}</select>`;
    else if(type==='textarea')input=`<textarea name="${key}" rows="3">${esc(value)}</textarea>`;
    else if(type==='duration')input=`<input name="${key}" type="text" pattern="[0-9]{1,3}:[0-5][0-9]" placeholder="0:45" value="${esc(value)}" ${required?'required':''}>`;
    else if(type==='courses')input=`<select name="${key}" multiple>${rows('courses').map(c=>`<option value="${esc(c.id)}" ${(r[key]||[]).includes(c.id)?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`;
    else if(type==='ref:organizationMembers')input=`<select name="${key}"><option value="">Non attribué</option>${state.volunteers.filter(v=>(v.active&&v.organizationMember)||v.id===value).sort((a,b)=>label(a).localeCompare(label(b),'fr')).map(v=>`<option value="${esc(v.id)}" ${value===v.id?'selected':''}>${esc(label(v))}</option>`).join('')}</select>`;
    else if(type.startsWith('ref:')){const collection=type.slice(4),records=collection==='volunteers'?[...editionVolunteers(),...state.volunteers.filter(v=>v.organizationMember)]:rows(collection);input=`<select name="${key}" ${required?'required':''}><option value="">Choisir…</option>${records.filter(v=>collection!=='volunteers'||v.active||v.id===value).map(v=>`<option value="${esc(v.id)}" ${value===v.id?'selected':''}>${esc(collection==='posts'?`Poste ${v.number} · ${v.name}`:label(v))}</option>`).join('')}</select>`;}
    else if(type==='season')input=`<select name="season"><option value="summer">Été</option><option value="winter" ${value==='winter'?'selected':''}>Hiver</option></select>`;
    else if(type==='ownerAgreement')input=`<select name="${key}">${Object.entries(ownerAgreementLabels).map(([v,t])=>`<option value="${v}" ${v===(value||'to_contact')?'selected':''}>${t}</option>`).join('')}</select>`;
    else if(type==='ownerThanked')input=`<select name="${key}">${Object.entries(ownerThankedLabels).map(([v,t])=>`<option value="${v}" ${v===(value||'todo')?'selected':''}>${t}</option>`).join('')}</select>`;
    else if(type==='ownerRole')input=`<select name="${key}">${Object.entries(ownerRoleLabels).map(([v,t])=>`<option value="${v}" ${v===(value||'owner')?'selected':''}>${t}</option>`).join('')}</select>`;
    else input=`<input name="${key}" type="${type==='integer'?'number':type}" ${type==='number'?'step="any"':type==='integer'?'step="1" min="0"':''} ${key==='lat'?'min="-90" max="90"':key==='lng'?'min="-180" max="180"':''} value="${esc(value)}" ${required?'required':''}>`;
    return `<label class="${type==='checkbox'?'org-check':''}">${esc(title)}${required?' *':''}${input}</label>`;
  }
  function courseCheckpointHtml(number, point = {}) {
    return `<div class="course-edit-checkpoint" role="group" aria-label="Point ${number}" data-course-checkpoint>
      <header>
        <strong>Point ${number}</strong>
        <button type="button" class="course-edit-icon-button" data-remove-checkpoint aria-label="Retirer le point ${number}" title="Retirer ce point">${iconSvg('x')}</button>
      </header>
      <div class="course-edit-checkpoint-fields">
        <label>Kilomètre<input name="intermediateKm" type="number" min="0" step="any" inputmode="decimal" placeholder="Ex. 5,5" value="${esc(point.km ?? '')}"></label>
        <label>Premier coureur<input name="intermediateFirst" type="text" pattern="[0-9]{1,3}:[0-5][0-9]" placeholder="0:25" value="${esc(point.firstDuration || '')}"></label>
        <label>Dernier coureur<input name="intermediateLast" type="text" pattern="[0-9]{1,3}:[0-5][0-9]" placeholder="1:10" value="${esc(point.lastDuration || '')}"></label>
      </div>
    </div>`;
  }

  function courseEditHtml(course) {
    const activeEdition = edition();
    const fields = new Map(forms.courses.fields.map(field => [field[0], field]));
    const field = (name, title) => {
      const [, label, type, required] = fields.get(name);
      return fieldHtml([name, title ?? label, type, required], course);
    };
    const points = course.intermediateTimes || [];
    const linked = course.id ? ['posts', 'aidStations', 'mapElements'].flatMap(key => state[key]
      .filter(point => point.courseIds?.includes(course.id))
      .map(point => `${forms[key].title} · ${point.name}`)) : [];
    return `<form id="entityForm" class="org-form course-edit-form">
      <header class="course-edit-header">
        <div>
          <span class="course-edit-edition">${iconSvg('calendar')}${esc(activeEdition.name)}</span>
          <h2 id="courseEditTitle" tabindex="-1">${course.id ? 'Modifier le parcours' : 'Créer un parcours'}</h2>
          ${course.id ? `<p>${esc(course.name)}</p>` : ''}
        </div>
        <button type="button" class="course-edit-icon-button" data-course-edit-close aria-label="Fermer">${iconSvg('x')}</button>
      </header>
      <div class="course-edit-body">
        <section class="course-edit-card" aria-labelledby="courseEditSchedule">
          <h3 id="courseEditSchedule"><span class="reference-icon-tile mint">${iconSvg('clock')}</span>Horaires de course</h3>
          <div class="course-edit-fields">${field('date', 'Date de départ')}${field('departureTime')}</div>
          ${activeEdition.date ? `<p class="course-edit-hint">Date de l’édition · ${esc(publicDateLabel(activeEdition.date))}</p>` : ''}
          <fieldset class="course-edit-durations" aria-describedby="courseEditTimeHint">
            <legend>Temps à l’arrivée</legend>
            <p id="courseEditTimeHint" class="course-edit-hint">Temps écoulé depuis le départ, au format h:mm.</p>
            <div class="course-edit-fields">${field('firstDuration', 'Premier coureur')}${field('lastDuration', 'Dernier coureur')}</div>
          </fieldset>
          <div class="course-edit-arrival" data-course-arrival hidden>
            <span>Arrivées estimées</span><strong><output aria-label="Heures d’arrivée estimées"></output></strong>
          </div>
        </section>
        <section class="course-edit-card" aria-labelledby="courseEditCheckpoints">
          <header class="course-edit-section-heading">
            <h3 id="courseEditCheckpoints"><span class="reference-icon-tile yellow">${iconSvg('pin')}</span>Temps intermédiaires</h3>
            <span data-checkpoint-count class="course-edit-count"></span>
          </header>
          <p class="course-edit-hint">Indiquez le kilomètre du point et les temps écoulés depuis le départ.</p>
          <div class="course-edit-checkpoints">${points.map((point, index) => courseCheckpointHtml(index + 1, point)).join('')}</div>
          <button type="button" class="course-edit-add" data-add-checkpoint>${iconSvg('plus')}Ajouter un point</button>
        </section>
        <section class="course-edit-card" aria-labelledby="courseEditDetails">
          <h3 id="courseEditDetails"><span class="reference-icon-tile pink">${iconSvg('route')}</span>Caractéristiques du parcours</h3>
          <div class="course-edit-metrics">
            <div class="course-edit-name">${field('name', 'Nom du parcours')}</div>
            ${field('participants', 'Coureurs prévus')}
            ${field('distance')}${field('gain')}${field('loss')}
          </div>
        </section>
        <details class="course-edit-settings">
          <summary>${iconSvg('settings')}Présence bénévole et affichage</summary>
          <div class="course-edit-settings-body">
            <div class="course-edit-fields">
              ${field('volunteerLeadMinutes', 'Avant le premier passage (min)')}
              ${field('volunteerTailMinutes', 'Après le dernier passage (min)')}
            </div>
            <div class="course-edit-display">${field('color', 'Couleur du tracé')}${field('visible')}</div>
            ${field('notes', 'Notes sur le parcours')}
          </div>
        </details>
        ${linked.length ? `<details class="course-edit-settings">
          <summary>${iconSvg('pin')}Points liés au parcours <span class="course-edit-count">${linked.length}</span></summary>
          <ul>${linked.map(point => `<li>${esc(point)}</li>`).join('')}</ul>
        </details>` : ''}
      </div>
      <footer class="course-edit-footer">
        <p id="entityError" role="alert" tabindex="-1"></p>
        <div>
          <button type="button" id="entityCancel">Annuler</button>
          <button type="submit">${iconSvg('check')}<span>Enregistrer</span></button>
        </div>
      </footer>
    </form>`;
  }

  function bindCourseEditor(form) {
    const editor = form.querySelector('.course-edit-body');
    const list = form.querySelector('.course-edit-checkpoints');
    const add = form.querySelector('[data-add-checkpoint]');
    const count = form.querySelector('[data-checkpoint-count]');
    const arrival = form.querySelector('[data-course-arrival]');
    const { departureTime, firstDuration, lastDuration } = form.elements;

    function updateArrival() {
      const departure = clockMinutes(departureTime.value);
      const first = durationMinutes(firstDuration.value);
      const last = durationMinutes(lastDuration.value);
      arrival.hidden = !Number.isFinite(departure) || !(first > 0) || !(last >= first);
      const label = duration => {
        const { time, dayOffset } = formatClock(departure + duration);
        return dayOffset ? `${time} (+${dayOffset} j)` : time;
      };
      arrival.querySelector('output').value = arrival.hidden ? '' : `${label(first)} – ${label(last)}`;
    }

    function updateCheckpoints() {
      count.textContent = `${list.children.length} / 2`;
      add.hidden = list.children.length >= 2;
      [...list.children].forEach((row, index) => {
        row.setAttribute('aria-label', `Point ${index + 1}`);
        row.querySelector('strong').textContent = `Point ${index + 1}`;
        row.querySelector('button').setAttribute('aria-label', `Retirer le point ${index + 1}`);
        const inputs = [...row.querySelectorAll('input')];
        const required = inputs.some(input => input.value.trim() || input.validity.badInput);
        for (const input of inputs) input.required = required;
      });
    }

    form.querySelector('[data-course-edit-close]').onclick = () => dialog.close();
    editor.addEventListener('invalid', event => {
      const details = event.target.closest('details');
      if (details) details.open = true;
    }, true);
    for (const input of [departureTime, firstDuration, lastDuration]) input.addEventListener('input', updateArrival);
    list.addEventListener('input', updateCheckpoints);
    add.onclick = () => {
      if (list.children.length >= 2) return;
      list.insertAdjacentHTML('beforeend', courseCheckpointHtml(list.children.length + 1));
      updateCheckpoints();
      list.lastElementChild.querySelector('input').focus();
    };
    list.onclick = event => {
      const button = event.target.closest('[data-remove-checkpoint]');
      if (!button) return;
      const row = button.closest('[data-course-checkpoint]');
      const neighbor = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      updateCheckpoints();
      (neighbor?.querySelector('[data-remove-checkpoint]') || add).focus();
    };
    updateArrival();
    updateCheckpoints();
    return saving => {
      form.setAttribute('aria-busy', String(saving));
      editor.inert = saving;
      for (const button of form.querySelectorAll('.course-edit-footer button, [data-course-edit-close]')) button.disabled = saving;
      form.querySelector('button[type="submit"] span').textContent = saving ? 'Enregistrement…' : 'Enregistrer';
    };
  }

  function edit(key,record={}){editing={key,record:structuredClone(record),editionId};const r={active:true,publicVisible:false,visible:true,quantity:1,availableQuantity:0,required:1,tables:0,chairs:0,orientation:0,color:'#16875f',volunteerLeadMinutes:15,volunteerTailMinutes:15,date:edition().date||'',...(key==='volunteers'?{editionIds:record.id?volunteerEditionIds(record):[editionId]}:{}),...(key==='posts'?{postType:record.postType||inferPostType(record)}:{}),...(key==='equipmentTypes'?{equipmentGroup:record.equipmentGroup||inferEquipmentGroup(record)}:{}),...record};
    const isCourse = key === 'courses';
    if (isCourse) dialog.setAttribute('aria-labelledby', 'courseEditTitle');
    else dialog.removeAttribute('aria-labelledby');
    dialog.innerHTML=isCourse ? courseEditHtml(r) : `<form id="entityForm" class="org-form"><h2>${record.id?'Modifier':'Ajouter'} · ${esc(forms[key].title)}</h2><p>${key==='volunteers'?`Annuaire commun · participation à ${esc(edition().name)} sélectionnée par défaut`:globalKeys.includes(key)?'Fiche commune aux éditions':esc(edition().name)}</p><div class="org-form-grid">${forms[key].fields.map(f=>fieldHtml(f,r)).join('')}</div>${forms[key].fields.some(f=>f[0]==='lat')?'<button id="pickCoordinates" type="button">Choisir sur la carte</button>':''}<div id="entityExtra"></div><p id="entityError" class="org-error" role="alert"></p><div class="org-form-actions"><button type="button" id="entityCancel">Annuler</button><button type="submit">Enregistrer</button></div></form>`;
    byId('entityCancel').onclick=()=>dialog.close();if(byId('pickCoordinates'))byId('pickCoordinates').onclick=()=>pickCoordinates();if(key==='posts')for(const checkbox of dialog.querySelectorAll('[data-equipment-check]'))checkbox.onchange=()=>{const quantity=dialog.querySelector(`[data-equipment-quantity="${CSS.escape(checkbox.value)}"]`);quantity.disabled=!checkbox.checked;if(checkbox.checked)quantity.focus();};
    if(key==='volunteers'&&!r.id){const extra=byId('entityExtra'),form=byId('entityForm'),inputs=['firstName','lastName','email','phone'].map(name=>form.elements[name]);extra.innerHTML='<section class="volunteer-suggestions"><h3>Vérification de l’annuaire</h3><p>Tapez au moins deux lettres : les fiches déjà connues apparaîtront ici.</p><div id="volunteerSuggestionList"></div></section>';const updateSuggestions=()=>{const terms=inputs.map(input=>normalize(input.value.trim())).filter(Boolean),list=byId('volunteerSuggestionList');if(!terms.some(term=>term.length>=2)){list.innerHTML='';return;}const matches=state.volunteers.filter(volunteer=>{const haystack=normalize(`${volunteer.firstName} ${volunteer.lastName} ${volunteer.email||''} ${volunteer.phone||''}`);return terms.every(term=>haystack.includes(term));}).sort((a,b)=>volunteerSortName(a).localeCompare(volunteerSortName(b),'fr')).slice(0,6);list.innerHTML=matches.map(volunteer=>{const editions=volunteerEditionIds(volunteer).map(id=>name('editions',id)).join(' · '),included=volunteerInEdition(volunteer);return `<button type="button" data-existing-volunteer="${esc(volunteer.id)}"><span><strong>${esc(label(volunteer))}</strong><small>${esc([volunteer.email,volunteer.phone].filter(Boolean).join(' · ')||'Coordonnées non renseignées')}</small><small>${esc(editions)}</small></span><b>${included?'Modifier la fiche':`Ajouter à ${esc(edition().name)}`}</b></button>`;}).join('')||'<p class="org-muted">Aucune fiche existante correspondante.</p>';};for(const input of inputs)input.addEventListener('input',updateSuggestions);extra.onclick=async event=>{const button=event.target.closest('[data-existing-volunteer]');if(!button)return;const existing=ref('volunteers',button.dataset.existingVolunteer);if(!existing)return;if(volunteerInEdition(existing)){edit('volunteers',existing);return;}try{await mutate(s=>{const target=s.volunteers.find(v=>v.id===existing.id),ids=new Set(volunteerEditionIds(existing));ids.add(editionId);target.editionIds=[...ids];});dialog.close();status(`${label(existing)} a été ajouté à ${edition().name}.`);}catch(error){byId('entityError').textContent=error.message;}};}
    if(key==='volunteers'&&r.id){const history=state.assignments.filter(a=>a.volunteerId===r.id).sort((a,b)=>b.date.localeCompare(a.date));byId('entityExtra').innerHTML=`<h3>Participations et postes</h3><ul>${history.map(a=>`<li>${esc(name('editions',a.editionId))} · ${esc(a.date)} ${esc(a.start)}–${esc(a.end)} → ${esc(name('posts',a.postId))}</li>`).join('')||'<li>Aucune affectation.</li>'}${(r.history||[]).map(h=>`<li>${esc(h.year)} · ${esc(h.role)} · ${esc(h.location)} (historique importé)</li>`).join('')}</ul>${repo.remote?'<button type="button" id="invitationButton">Créer / renouveler le lien personnel de messagerie</button><p id="invitationLink"></p>':'<p>La messagerie partagée sera disponible avec le serveur.</p>'}`;if(byId('invitationButton'))byId('invitationButton').onclick=async()=>{try{const {token}=await repo.invitation(r.id,editionId);const url=new URL(location.href);url.search='';url.hash=`message=${token}`;byId('invitationLink').textContent=url.href;}catch(e){byId('entityError').textContent=e.message;}};}
    if(key==='volunteers'&&r.id&&!repo.capabilities.includes('conversations')){byId('invitationButton')?.remove();if(byId('invitationLink'))byId('invitationLink').textContent='La messagerie partagée sera ajoutée dans une prochaine étape.';}
    if(key==='owners'&&r.id)byId('entityExtra').innerHTML=`<h3>Parcelles associées</h3><ul>${state.parcels.filter(p=>p.ownerId===r.id).map(p=>`<li>${esc(p.name)} · ${esc(name('editions',p.editionId))}</li>`).join('')||'<li>Aucune parcelle.</li>'}</ul>`;
    if(key==='providers'){const currentDetails=providerEditionDetails(r),history=Object.entries(r.editionDetails||{}).map(([id,details])=>`<li>${esc(name('editions',id))} · ${Number.isFinite(details?.cost)?esc(Number(details.cost).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})):'Coût non renseigné'} · ${details?.validated?'Validé':'À valider'}</li>`).join('')||'<li>Aucun historique d’édition.</li>',points=providerPoints(r),pointRow=point=>`<article class="provider-map-point" data-provider-map-point><input type="hidden" name="providerPointId" value="${esc(point.id||uid())}"><header><span class="provider-point-title"><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12Z"/><circle cx="12" cy="9" r="2.3"/></svg></i><strong>Emplacement</strong></span><button class="provider-point-remove" type="button" data-remove-provider-point aria-label="Retirer ce point" title="Retirer ce point">×</button></header><div class="provider-point-fields"><label class="provider-point-name"><span>Nom du point</span><input name="providerPointLabel" value="${esc(point.label||'')}" placeholder="Ex. Arrivée, km 12…"></label><label><span>Latitude</span><input name="providerPointLat" type="number" step="any" value="${esc(point.lat)}" required></label><label><span>Longitude</span><input name="providerPointLng" type="number" step="any" value="${esc(point.lng)}" required></label></div></article>`;byId('entityExtra').innerHTML=`<section class="provider-edition-details"><h3>${esc(edition().name)} · engagement</h3><label>Coût TTC (€)<input name="providerEditionCost" type="number" min="0" step="0.01" value="${esc(currentDetails.cost??'')}"></label><label>Statut<select name="providerEditionValidated"><option value="pending" ${currentDetails.validated?'':'selected'}>À valider</option><option value="validated" ${currentDetails.validated?'selected':''}>Validé</option></select></label><div class="provider-points-heading"><div><span class="eyebrow">CARTE</span><h3>Points attribués</h3><p>Ajoutez tous les endroits où ce photographe doit intervenir.</p></div><button type="button" id="addProviderMapPoint"><b>+</b> Ajouter un emplacement</button></div><div id="providerMapPoints" class="provider-map-points">${points.map(pointRow).join('')}</div><h3>Historique des éditions</h3><ul>${history}</ul></section>`;byId('addProviderMapPoint').onclick=()=>{byId('providerMapPoints').insertAdjacentHTML('beforeend',pointRow({}));byId('providerMapPoints').lastElementChild?.querySelector('[name="providerPointLabel"]')?.focus();};byId('providerMapPoints').onclick=event=>{const button=event.target.closest('[data-remove-provider-point]');if(button)button.closest('[data-provider-map-point]').remove();};}
    const form = byId('entityForm');
    const setCourseSaving = isCourse ? bindCourseEditor(form) : null;
    if(key==='assignments')byId('entityForm').elements.postId.onchange=async e=>{const p=ref('posts',e.target.value),f=byId('entityForm');if(!p)return;const estimate=await estimatePostSchedule(p),values=estimate?estimatedValues(p,estimate):p;for(const k of ['date','start','endDate','end'])f.elements[k].value=values[k]||'';};
    form.onsubmit=async e=>{e.preventDefault();if(form.getAttribute('aria-busy')==='true')return;const f=e.target,data=new FormData(f),next={...editing.record,id:editing.record.id||uid()};
      const error = form.querySelector('#entityError');
      for(const [name,,type] of forms[key].fields){if(type==='intermediateTimes')continue;if(type==='checkbox')next[name]=data.has(name);else if(['courses','editions'].includes(type))next[name]=data.getAll(name);else if(type==='equipmentNeeds')next[name]=data.getAll(name).map(typeId=>({typeId,quantity:Math.max(1,Number(data.get(`${name}Quantity:${typeId}`))||1)}));else if(['number','integer'].includes(type)){const v=data.get(name);if(v==='')delete next[name];else next[name]=Number(v);}else next[name]=String(data.get(name)||'').trim();}
      if(key==='providers'){const points=[...dialog.querySelectorAll('[data-provider-map-point]')].map(row=>({id:row.querySelector('[name="providerPointId"]').value,label:row.querySelector('[name="providerPointLabel"]').value.trim(),lat:Number(row.querySelector('[name="providerPointLat"]').value),lng:Number(row.querySelector('[name="providerPointLng"]').value)})).filter(coordinates);if(points.length){next.mapPoints=points;next.lat=points[0].lat;next.lng=points[0].lng;}else delete next.mapPoints;const details={...(next.editionDetails||{})},cost=String(data.get('providerEditionCost')||'').trim(),current={...(details[editing.editionId]||{})};if(cost)current.cost=Number(cost);else delete current.cost;current.validated=data.get('providerEditionValidated')==='validated';details[editing.editionId]=current;next.editionDetails=details;}
      if(!globalKeys.includes(key))next.editionId=editing.editionId;else delete next.editionId;
      if(key==='posts'&&next.equipmentNeeds?.length)delete next.equipmentNeeded;
      if(key==='posts'&&next.timeSlots&&(next.start!==next.timeSlots[0][0]||next.end!==next.timeSlots.at(-1)[1]))delete next.timeSlots;
      try{if(key==='courses'){
          const checkpoints=[...form.querySelectorAll('[data-course-checkpoint]')].map(row=>{const [km,firstDuration,lastDuration]=[...row.querySelectorAll('input')].map(input=>input.value.trim());return km||firstDuration||lastDuration?{km:Number(km),firstDuration,lastDuration}:null;}).filter(Boolean);
          if(checkpoints.length)next.intermediateTimes=checkpoints;else delete next.intermediateTimes;
        }
        if(key==='assignments'&&conflicts(state,next).length&&!confirm('Ce bénévole a déjà une mission sur ce créneau. Enregistrer malgré le chevauchement ?'))return;
        error.textContent = '';
        setCourseSaving?.(true);
        await mutate(s=>{const i=s[key].findIndex(v=>v.id===next.id),previousDate=key==='editions'&&i>=0?s.editions[i].date:'';if(key==='editions'&&i>=0&&s.editions[i].season!==next.season&&s.courses.some(c=>c.editionId===next.id))throw Error('Créez une nouvelle édition pour changer de saison sans mélanger les parcours.');if(i<0){if(key==='editions')next.registration='draft';s[key].push(next);if(key==='editions')s.courses.push(...repo.courseTemplates(next.season).map(c=>({id:uid(),editionId:next.id,name:c.name,distance:c.distance,color:c.color,visible:c.visible})));}else s[key][i]=next;if(key==='editions'&&next.date)for(const post of s.posts.filter(post=>post.editionId===next.id&&(!post.date||post.date===previousDate)))post.date=next.date;});
        if (form.isConnected) dialog.close();
        if(key==='editions'){updateEditionOptions();selectEdition(editionId);}
      } catch (failure) {
        error.textContent = failure.message;
        if(isCourse)error.focus();
      } finally {
        setCourseSaving?.(false);
      }
    };
    if(!dialog.open)dialog.showModal();
    if(isCourse)form.querySelector('#courseEditTitle').focus();
  }
  function pickCoordinates(){dialog.close();close();status('Cliquez sur la carte pour choisir la position.');picking={kind:'point'};mapTools.classList.add('is-picking');map.getCanvas().style.cursor='crosshair';mapTools.insertAdjacentHTML('beforeend','<button id="cancelOrgPick">Annuler le placement</button>');byId('cancelOrgPick').onclick=()=>{cancelPick();open();dialog.showModal();};}
  function cancelPick(){picking=null;mapTools.classList.remove('is-picking');map.getCanvas().style.cursor='';byId('cancelOrgPick')?.remove();byId('finishParcel')?.remove();map.doubleClickZoom.enable();map.getSource('org-draft')?.setData({type:'FeatureCollection',features:[]});}
  function drawParcel(){if(!state.owners.length){status('Créez d’abord la fiche du propriétaire.',true);return;}close();picking={kind:'polygon',points:[]};mapTools.classList.add('is-picking');map.doubleClickZoom.disable();map.getCanvas().style.cursor='crosshair';mapTools.insertAdjacentHTML('beforeend','<button id="finishParcel">Terminer la parcelle</button><button id="cancelOrgPick">Annuler</button>');byId('cancelOrgPick').onclick=cancelPick;byId('finishParcel').onclick=()=>{if(picking.points.length<3){alert('Placez au moins trois sommets.');return;}const geometry={type:'Polygon',coordinates:[[...picking.points,picking.points[0]]]};cancelPick();open('parcels');edit('parcels',{geometry});};}
  function links(p){if(!coordinates(p))return '<p>Emplacement à renseigner.</p>';const target=`${p.lat},${p.lng}`;return `<div class="org-location-links"><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&destination=${target}">Itinéraire Google Maps ↗</a><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query=${target}">Voir l’emplacement ↗</a><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${target}">Street View (si disponible) ↗</a></div>`;}
  function postPopup(p){
    const assignments=rows('assignments').filter(assignment=>assignment.postId===p.id).sort((a,b)=>`${a.date||''} ${a.start||''}`.localeCompare(`${b.date||''} ${b.start||''}`));
    const volunteers=[...new Map(assignments.map(assignment=>{const volunteer=ref('volunteers',assignment.volunteerId);return volunteer?[volunteer.id,label(volunteer)]:null;}).filter(Boolean)).values()].sort((a,b)=>a.localeCompare(b,'fr'));
    const assignmentStarts=assignments.map(assignment=>assignment.start).filter(Boolean).sort(),assignmentEnds=assignments.map(assignment=>assignment.end).filter(Boolean).sort();
    const start=p.timeSlots?.[0]?.[0]||p.start||assignmentStarts[0]||'—',end=p.timeSlots?.at(-1)?.[1]||p.end||assignmentEnds.at(-1)||'—';
    const instructions=[p.instructions,...assignments.map(assignment=>assignment.instructions)].filter(Boolean).filter((value,index,all)=>all.indexOf(value)===index);
    const target=`${p.lat},${p.lng}`,postCoverage=coverage(state,p),coverageClass=postCoverage.status==='Complet'?'is-complete':postCoverage.status==='Sans bénévole'?'is-empty':'is-incomplete';
    return `<article class="post-popup ${coverageClass}"><header><span class="post-popup-number">${esc(p.number||'—')}</span><div><small>${esc(p.postType||inferPostType(p))}</small><h3>${esc(p.name||'Poste sans nom')}</h3></div></header><div class="post-popup-hours"><div><span>Heure de début</span><strong>${esc(start)}</strong></div><div><span>Heure de fin</span><strong>${esc(end)}</strong></div></div><section class="post-popup-team"><span>Bénévoles</span>${volunteers.length?`<div>${volunteers.map(person=>`<strong>${esc(person)}</strong>`).join('')}</div>`:'<p>Aucun nom renseigné</p>'}</section><div class="post-popup-actions"><details><summary>${mapPopupIcons.instructions}<span>Consignes</span></summary><div><section><strong>Matériel nécessaire</strong><p>${esc(postEquipmentText(p)==='—'?'Aucun matériel renseigné.':postEquipmentText(p))}</p></section><section><strong>Consigne du poste</strong>${instructions.length?instructions.map(text=>`<p>${esc(text)}</p>`).join(''):'<p>Aucune consigne renseignée.</p>'}</section></div></details><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&destination=${target}">${mapPopupIcons.directions}<span>Itinéraire</span></a><a target="_blank" rel="noopener noreferrer" title="Google Maps affichera Street View lorsqu’une vue est disponible à proximité." href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${target}">${mapPopupIcons.streetView}<span>Street View</span></a></div></article>`;
  }
  function pointPopup(p,key){
    const target=`${p.lat},${p.lng}`,courseNames=(p.courseIds||[]).map(id=>name('courses',id)).filter(Boolean).join(' · '),facts=[];
    let eyebrow='POINT SUR LA CARTE',icon=mapMarkerIcons.mapElements,description=p.information||p.instructions||p.use||(repo.admin?p.notes:'')||'';
    const fact=(title,value)=>{if(value!==undefined&&value!==null&&String(value).trim()&&value!=='—')facts.push([title,value]);};
    if(key==='aidStations'){eyebrow=`RAVITAILLEMENT${p.number?` · ${p.number}`:''}`;icon=mapMarkerIcons.aidStations;fact('Kilomètre',p.km!==undefined?`${p.km} km`:'');fact('Horaires',[p.start,p.end].filter(Boolean).join(' – '));fact('Parcours',courseNames);}
    else if(key==='providers'){const type=ref('providerTypes',p.typeId);eyebrow='PHOTOGRAPHE';icon=mapMarkerIcons.providers;fact('Type',label(type));if(repo.admin){fact('Contact',[p.firstName,p.lastName].filter(Boolean).join(' '));fact('Téléphone',p.phone);}}
    else if(key==='equipment'){eyebrow='MATÉRIEL';icon=mapMarkerIcons.equipment;fact('Type',name('equipmentTypes',p.typeId));fact('Quantité',p.quantity);fact('Zone',p.zone);}
    else if(key==='mapElements'){const kind=normalize(p.kind||'');eyebrow=(p.kind||'POINT SUR LA CARTE').toUpperCase();icon=kind.includes('depart')||kind.includes('arrive')?mapMarkerIcons.departure:kind.includes('panneau')||kind.includes('danger')?mapMarkerIcons.warning:mapMarkerIcons.mapElements;fact('Parcours',courseNames);}
    const factsHtml=facts.length?`<div class="post-popup-hours point-popup-facts">${facts.map(([title,value])=>`<div><span>${esc(title)}</span><strong>${esc(value)}</strong></div>`).join('')}</div>`:'';
    const descriptionHtml=description?`<section class="post-popup-team point-popup-description"><span>Informations</span><p>${esc(description)}</p></section>`:'';
    return `<article class="post-popup point-popup point-popup-${key}"><header><span class="post-popup-number point-popup-icon">${icon}</span><div><small>${esc(eyebrow)}</small><h3>${esc(rowName(key,p))}</h3></div></header>${factsHtml}${descriptionHtml}<div class="post-popup-actions point-popup-actions"><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&destination=${target}">${mapPopupIcons.directions}<span>Itinéraire</span></a><a target="_blank" rel="noopener noreferrer" title="Google Maps affichera Street View lorsqu’une vue est disponible à proximité." href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${target}">${mapPopupIcons.streetView}<span>Street View</span></a></div></article>`;
  }
  function parcelPopup(p,owner){const facts=[['Propriétaire',label(owner)],['Téléphone',owner?.phone],['E-mail',owner?.email]].filter(([,value])=>value),description=p.notes||p.kind||'';return `<article class="post-popup point-popup point-popup-parcel"><header><span class="post-popup-number point-popup-icon">${navIcons.parcels}</span><div><small>PARCELLE</small><h3>${esc(p.name)}</h3></div></header><div class="post-popup-hours point-popup-facts">${facts.map(([title,value])=>`<div><span>${esc(title)}</span><strong>${esc(value)}</strong></div>`).join('')}</div>${description?`<section class="post-popup-team point-popup-description"><span>Informations</span><p>${esc(description)}</p></section>`:''}</article>`;}
  function openMapDetail(p,key){
    if(!p)return;
    const c=key==='posts'?coverage(state,p):null,assigned=key==='posts'?state.assignments.filter(a=>a.postId===p.id).map(a=>ref('volunteers',a.volunteerId)).filter(Boolean):[],owner=key==='parcels'?ref('owners',p.ownerId):null;
    const heading=key==='posts'?`Poste ${p.number}`:key==='aidStations'?`Ravitaillement ${p.number||''}`.trim():key==='parcels'?'Parcelle propriétaire':p.name||p.company||'Point sur la carte';
    const statusText=c?c.status==='Complet'?'Équipe complète':c.status==='Sans bénévole'?'Sans bénévole':'Bénévoles nécessaires':'';
    const afterEvent=edition().date?Date.now()>new Date(`${edition().date}T23:59:59`).getTime():false,emailSubject=eventName(state.settings)+(afterEvent?' · Remerciements':' · Accord de passage'),emailBody=afterEvent?`Bonjour ${label(owner)},\n\nToute l’équipe de ${eventName(state.settings)} vous remercie pour votre accueil et votre accord lors de l’édition ${edition().name}.\n\nBien cordialement,\nL’organisation de ${eventName(state.settings)}`:`Bonjour ${label(owner)},\n\nDans le cadre de l’édition ${edition().name}, nous souhaitons confirmer votre accord pour le passage des coureurs sur votre parcelle.\n\nBien cordialement,\nL’organisation de ${eventName(state.settings)}`;
    mapDetail.innerHTML=`<button class="map-detail-close" aria-label="Fermer">×</button><small>${key==='posts'?'POSTE BÉNÉVOLE':key==='aidStations'?'RAVITAILLEMENT':key==='parcels'?'PROPRIÉTAIRE':'POINT OPÉRATIONNEL'}</small><h2>${esc(heading)}</h2><p class="map-detail-name">${esc(key==='parcels'?p.name||'Parcelle sans référence':p.name||p.company||'')}</p>${owner?`<dl class="map-owner-details"><div><dt>Propriétaire</dt><dd>${esc(label(owner))}</dd></div>${owner.phone?`<div><dt>Téléphone</dt><dd><a href="tel:${esc(owner.phone)}">${esc(owner.phone)}</a></dd></div>`:''}${owner.email?`<div><dt>E-mail</dt><dd><a href="mailto:${esc(owner.email)}">${esc(owner.email)}</a></dd></div>`:''}<div><dt>Accord</dt><dd>${esc(ownerAgreementLabels[owner.agreementStatus||'to_contact']||'À contacter')}</dd></div></dl>${owner.email?`<a class="map-owner-email" href="mailto:${esc(owner.email)}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}">${afterEvent?'Envoyer le remerciement':'Demander l’accord'}</a>`:''}`:''}${statusText?`<p class="map-detail-status ${c.status==='Complet'?'complete':c.status==='Sans bénévole'?'empty':'needs-people'}">${esc(statusText)}</p><dl><div><dt>Bénévoles</dt><dd>${c.assigned} / ${c.required}</dd></div><div><dt>Horaires</dt><dd>${esc(postHours(p))}</dd></div></dl>${assigned.length?`<h3>Équipe</h3><ul>${assigned.map(v=>`<li>${esc(label(v))}</li>`).join('')}</ul>`:''}`:''}${p.instructions?`<p class="map-detail-instructions">${esc(p.instructions)}</p>`:''}${repo.admin&&key==='posts'?`<div class="map-detail-actions"><button data-map-edit="${esc(p.id)}">Modifier</button><button data-map-assignments="${esc(p.id)}">Gérer les bénévoles</button></div>`:''}`;
    const detailContent=document.createElement('div');detailContent.className='map-detail-content';
    for(const child of [...mapDetail.children])if(!child.matches('.map-detail-close,.map-detail-actions'))detailContent.append(child);
    mapDetail.insertBefore(detailContent,mapDetail.querySelector('.map-detail-actions'));
    mapDetail.hidden=false;document.querySelector('.map-stage').classList.add('has-map-detail');mapDetail.querySelector('.map-detail-close').onclick=()=>{mapDetail.hidden=true;document.querySelector('.map-stage').classList.remove('has-map-detail');};
    mapDetail.onclick=event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.mapEdit){mapDetail.hidden=true;document.querySelector('.map-stage').classList.remove('has-map-detail');open('posts');edit('posts',ref('posts',button.dataset.mapEdit));}if(button.dataset.mapAssignments){mapDetail.hidden=true;document.querySelector('.map-stage').classList.remove('has-map-detail');navigate('posts',button.dataset.mapAssignments);}};
  }
  function showPoint(p,key,zoom=15.2){
    if(!coordinates(p))return;
    const compact=window.matchMedia('(max-width: 800px)').matches;
    map.stop();
    map.resize();
    openMapDetail(p,key);
    requestAnimationFrame(()=>map.easeTo({
      center:[Number(p.lng),Number(p.lat)],
      zoom,
      pitch:compact?16:22,
      offset:compact?[0,-90]:[-170,0],
      duration:850,
      essential:true,
    }));
  }
  const liveClockLabel=minutes=>{const value=formatClock(minutes);return value?`${value.time}${value.dayOffset>0?' (lendemain)':''}`:'—';};
  function liveCourseRange(courses){const starts=courses.map(course=>clockMinutes(course.departureTime)).filter(Number.isFinite),ends=courses.map(course=>clockMinutes(course.departureTime)+durationMinutes(course.lastDuration)).filter(Number.isFinite);return starts.length&&ends.length?{start:Math.min(...starts),end:Math.max(...ends)}:null;}
  function liveStateLabel(runner,label){return !runner?'Données incomplètes':runner.state==='before'?`${label} au départ`:runner.state==='finished'?`${label} arrivé`:`${label} · ${Math.round(runner.progress*100)} %`;}
  async function renderLive(){
    const courses=rows('courses').filter(course=>Number.isFinite(clockMinutes(course.departureTime))&&Number.isFinite(durationMinutes(course.firstDuration))&&Number.isFinite(durationMinutes(course.lastDuration))&&durationMinutes(course.lastDuration)>=durationMinutes(course.firstDuration));
    const range=liveCourseRange(courses);
    if(!range){byId('orgContent').innerHTML='<p class="org-notice">Renseignez l’heure de départ ainsi que les temps du premier et du dernier participant sur au moins un parcours pour utiliser la simulation.</p>';return;}
    if(!Number.isFinite(liveTime))liveTime=range.start;
    liveTime=Math.max(range.start,Math.min(range.end,liveTime));
    if(!liveCourseId||!courses.some(course=>course.id===liveCourseId))liveCourseId=courses[0].id;
    const course=ref('courses',liveCourseId),geo=await getTrace(course),coords=traceCoords(geo);
    if(tab!=='live'||root.hidden)return;
    const first=runnerProgressAt(course,liveTime,'firstDuration'),last=runnerProgressAt(course,liveTime,'lastDuration');
    const leaderStates=(await Promise.all(courses.map(async item=>{try{const runner=runnerProgressAt(item,liveTime,'firstDuration'),route=traceCoords(await getTrace(item));if(!runner||runner.state!=='running'||route.length<2)return null;const position=coordinateAtProgress(route,runner.progress);return position?{course:item,runner,position}:null;}catch{return null;}}))).filter(Boolean);
    const metersBetween=(a,b)=>{const radius=6371000,rad=Math.PI/180,dLat=(b[1]-a[1])*rad,dLng=(b[0]-a[0])*rad,x=Math.sin(dLat/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dLng/2)**2;return 2*radius*Math.asin(Math.min(1,Math.sqrt(x)));};
    const trafficRisks=[];for(let i=0;i<leaderStates.length;i++)for(let j=i+1;j<leaderStates.length;j++){const distance=metersBetween(leaderStates[i].position,leaderStates[j].position);if(distance<=150)trafficRisks.push({a:leaderStates[i],b:leaderStates[j],distance});}
    const candidates=rows('posts').filter(coordinates).map(post=>({post,position:routePosition(coords,post)})).filter(item=>item.position&&item.position.distanceKm<=.08&&(item.post.courseIds?.length?item.post.courseIds.includes(course.id):true));
    const nextPosts=candidates.map(({post,position})=>({post,arrival:runnerPassageAt(course,position.progress,'firstDuration')})).filter(item=>item.arrival>=liveTime&&item.arrival<=liveTime+20).sort((a,b)=>a.arrival-b.arrival);
    const runnerHtml=[['Premier',first,'firstDuration'],['Dernier',last,'lastDuration']].map(([title,runner])=>`<article class="live-runner live-${title.toLowerCase()}"><span>${title}</span><b>${liveStateLabel(runner,title.toLowerCase())}</b><small>Temps course : ${esc(course[title==='Premier'?'firstDuration':'lastDuration'])}</small></article>`).join('');
    const contacts=post=>[...new Map(rows('assignments').filter(assignment=>assignment.postId===post.id).map(assignment=>{const volunteer=ref('volunteers',assignment.volunteerId);return volunteer?[volunteer.id,volunteer]:null;}).filter(Boolean)).values()];
    const contactHtml=post=>{const people=contacts(post);if(!people.length)return '<span class="live-no-contact">Aucun commissaire affecté</span>';return people.map(person=>{const text=`Bonjour ${label(person)}, le premier concurrent du ${course.name} est estimé vers ${liveClockLabel(liveTime)} à votre poste ${post.number} · ${post.name}. Merci de vous tenir prêt.`;const links=[person.phone?`<a href="sms:${esc(person.phone.replace(/[^+\d]/g,''))}?body=${encodeURIComponent(text)}">SMS</a>`:'',person.email?`<a href="mailto:${esc(person.email)}?subject=${encodeURIComponent(eventName(state.settings)+' · passage imminent')}&body=${encodeURIComponent(text)}">E-mail</a>`:''].filter(Boolean).join(' ');return `<span class="live-contact"><b>${esc(label(person))}</b>${links}</span>`;}).join('');};
    const leaderHtml=`<section class="live-leaders"><header><div><span class="eyebrow">LEADERS À ${liveClockLabel(liveTime)}</span><h2>Où se trouvent les premiers ?</h2></div><span>${leaderStates.length} en course</span></header><div class="live-leader-list">${leaderStates.map(({course:item,runner})=>`<button data-live-leader="${esc(item.id)}" style="--leader-color:${esc(item.color||'#333399')}"><i></i><span><b>${esc(item.name)}</b><small>${Math.round(runner.progress*100)} % · environ ${((Number(item.distance)||0)*runner.progress).toFixed(1)} km</small></span><em>Voir</em></button>`).join('')||'<p class="live-empty">Aucun premier coureur n’est actuellement en course.</p>'}</div>${trafficRisks.length?`<aside class="live-traffic-risks"><strong>Risque de croisement / bouchon</strong>${trafficRisks.map(({a,b,distance})=>`<button data-live-risk-a="${esc(a.course.id)}" data-live-risk-b="${esc(b.course.id)}">${esc(a.course.name)} et ${esc(b.course.name)} à environ ${Math.round(distance)} m</button>`).join('')}<small>Signalement lorsque deux premiers coureurs sont à moins de 150 m à vol d’oiseau. À vérifier selon le tracé réel.</small></aside>`:'<p class="live-traffic-clear">Aucun rapprochement de leaders à moins de 150 m à cette heure.</p>'}</section>`;
    byId('orgContent').innerHTML=`<section class="live-intro"><div><span class="eyebrow">SIMULATION DE COURSE</span><h1>Anticiper le premier passage.</h1><p>Les repères suivent une progression régulière calculée à partir des temps renseignés. Ce n’est pas du suivi GPS réel.</p></div><button id="liveShowMap">Voir les leaders de chaque course ↗</button></section><section class="live-controls"><label>Parcours<select id="liveCourse">${courses.map(item=>`<option value="${esc(item.id)}" ${item.id===course.id?'selected':''}>${esc(item.name)} · ${esc(item.distance)} km</option>`).join('')}</select></label><label class="live-time">Heure simulée <output>${liveClockLabel(liveTime)}</output><input id="liveTime" type="range" min="${range.start}" max="${range.end}" value="${liveTime}" step="1"></label><div><button id="liveStart">Début</button><button id="liveBack">− 5 min</button><button id="liveForward">+ 5 min</button><button id="liveEnd">Fin</button></div></section>${leaderHtml}${coords.length<2?'<p class="org-notice">La trace de ce parcours est absente : les alertes peuvent être listées mais le repère ne peut pas être placé sur la carte.</p>':`<section class="live-runners">${runnerHtml}</section>`}<section class="live-alerts"><header><div><span class="eyebrow">PROCHAINS PASSAGES</span><h2>Prévenir les commissaires dans les 20 minutes</h2></div><span>${nextPosts.length} poste(s)</span></header>${nextPosts.map(({post,arrival})=>`<article><time>${liveClockLabel(arrival)}</time><div><strong>${esc(post.number)} · ${esc(post.name)}</strong><small>Premier concurrent estimé dans ${Math.max(0,Math.round(arrival-liveTime))} min</small>${contactHtml(post)}</div><button data-live-post="${esc(post.id)}">Voir le poste</button></article>`).join('')||'<p class="live-empty">Aucun premier passage prévu dans les 20 prochaines minutes pour ce parcours.</p>'}</section>`;
    const update=time=>{liveTime=Math.max(range.start,Math.min(range.end,time));renderLive();renderMap();};
    byId('liveCourse').onchange=event=>{liveCourseId=event.target.value;renderLive();renderMap();};byId('liveTime').oninput=event=>update(Number(event.target.value));byId('liveStart').onclick=()=>update(range.start);byId('liveEnd').onclick=()=>update(range.end);byId('liveBack').onclick=()=>update(liveTime-5);byId('liveForward').onclick=()=>update(liveTime+5);byId('liveShowMap').onclick=()=>{for(const item of courses)visibility.set(item.id,true);close();renderMap();focusVisibleCourses().catch(error=>status(error.message,true));};byId('orgContent').onclick=event=>{const button=event.target.closest('[data-live-post],[data-live-leader],[data-live-risk-a]');if(!button)return;if(button.dataset.livePost){const post=ref('posts',button.dataset.livePost);if(post){close();showPoint(post,'posts');}}else {liveCourseId=button.dataset.liveLeader||button.dataset.liveRiskA;renderLive();renderMap();}};
  }
  function renderInventory(){const list=inventory(state,null,zone,typeFilter);byId('orgContent').innerHTML=`<p class="edition-scope-note"><strong>Besoins matériels globaux</strong> · Cette vue est commune à toutes les éditions.</p><div class="org-toolbar"><select id="inventoryZone"><option value="">Toutes les zones</option>${[...new Set(rows('equipment').map(r=>r.zone).filter(Boolean))].map(z=>`<option ${zone===z?'selected':''}>${esc(z)}</option>`).join('')}</select><select id="inventoryType"><option value="">Tous les types</option>${state.equipmentTypes.map(t=>`<option value="${esc(t.id)}" ${typeFilter===t.id?'selected':''}>${esc(t.name)}</option>`).join('')}</select><button id="inventoryCSV">Exporter CSV</button><button id="inventoryPrint">Imprimer</button></div><div id="inventoryPrintArea"><h3>Besoins matériels · ${esc(zone||'Toutes zones')}</h3><table><thead><tr><th>Matériel</th><th>Quantité nécessaire</th></tr></thead><tbody>${list.map(r=>`<tr><td>${esc(r.name)}</td><td>${r.quantity}</td></tr>`).join('')}</tbody></table></div>`;byId('inventoryZone').onchange=e=>{zone=e.target.value;renderInventory();};byId('inventoryType').onchange=e=>{typeFilter=e.target.value;renderInventory();};byId('inventoryPrint').onclick=()=>window.print();byId('inventoryCSV').onclick=()=>{const cell=s=>'"'+String(s).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';download('materiel-global.csv','\ufeff'+[['Périmètre','Zone','Matériel','Quantité'],...list.map(r=>['Global',zone||'Toutes',r.name,r.quantity])].map(r=>r.map(cell).join(';')).join('\r\n'),'text/csv;charset=utf-8');};}
  function renderMessages(){byId('orgContent').innerHTML=`<div class="org-toolbar"><select id="messageFilter"><option value="">Tous les statuts</option>${['nouveau','lu','répondu','clôturé'].map(s=>`<option ${filter===s?'selected':''}>${s}</option>`).join('')}</select><button id="messageReload">Actualiser</button></div>${rows('messages').filter(m=>!filter||filter===m.status).map(m=>`<article class="org-conversation"><h3>${esc(name('volunteers',m.volunteerId))} · ${esc(name('posts',m.postId))}</h3><span>${esc(m.status)}</span>${m.entries.map(x=>`<p><b>${x.author==='admin'?'Organisation':'Bénévole'}</b> · ${esc(new Date(x.at).toLocaleString('fr-FR'))}<br>${esc(x.text)}</p>`).join('')}<form data-reply="${esc(m.id)}"><label>Réponse<textarea name="text" required maxlength="4000"></textarea></label><button>Répondre</button></form><button data-message="${esc(m.id)}" data-status="lu">Marquer lu</button><button data-message="${esc(m.id)}" data-status="clôturé">Clôturer</button></article>`).join('')||'<p>Aucun message pour cette sélection.</p>'}`;
    byId('messageFilter').onchange=e=>{filter=e.target.value;renderMessages();};byId('messageReload').onclick=async()=>{try{state=await repo.reload();render();}catch(e){status(e.message,true);}};
    byId('orgContent').onsubmit=async e=>{if(!e.target.dataset.reply)return;e.preventDefault();const text=new FormData(e.target).get('text').trim();if(!text)return;try{await mutate(s=>{const m=s.messages.find(m=>m.id===e.target.dataset.reply);m.entries.push({author:'admin',text,at:new Date().toISOString()});m.status='répondu';});}catch(e){status(e.message,true);}};
    byId('orgContent').onclick=async e=>{const b=e.target.closest('[data-message]');if(b)try{await mutate(s=>s.messages.find(m=>m.id===b.dataset.message).status=b.dataset.status);}catch(e){status(e.message,true);}};
  }
  function renderTerrainSettings(layout){
    const current=state.settings?.terrainOptions||{};
    const options=terrainOptions.filter(option=>!option.local||!repo.independent);
    const field=(key,label)=>`<label><input type="checkbox" name="${key}" ${current[key]!==false?'checked':''}><span>${label}</span></label>`;
    const form=document.createElement('form');
    form.id='terrainSettings';
    form.className='reference-data-card';
    form.innerHTML=`
      <header><h2>Options de terrain</h2><p>Choisissez les commandes disponibles sur la carte de toutes les éditions.</p></header>
      ${field('enabled','Activer la vue du terrain')}
      <fieldset aria-label="Commandes de la carte">${options.map(({key,label})=>field(key,label)).join('')}</fieldset>
      <p class="terrain-hint"></p>
      <button class="primary-button" type="submit">Enregistrer les options</button>`;
    layout.firstElementChild.after(form);
    const update=()=>{
      const enabled=form.elements.enabled.checked;
      const relief=form.elements.relief.checked;
      form.querySelector('fieldset').disabled=!enabled;
      for(const option of options)form.elements[option.key].disabled=option.needsRelief&&!relief;
      form.querySelector('.terrain-hint').textContent=!enabled
        ?'La carte reste en 2D. Les parcours, les profils et les filtres restent disponibles.'
        :!relief?'Activez le relief 3D pour accéder aux options grisées.':'';
    };
    form.onchange=update;
    update();
    form.onsubmit=async event=>{
      event.preventDefault();
      const values={...current};
      for(const input of form.querySelectorAll('input'))values[input.name]=input.checked;
      try{
        await mutate(next=>{next.settings={...next.settings,terrainOptions:values};});
      }catch(error){status(error.message,true);}
    };
  }
  function renderCustomization(){
    if(dialog.open)dialog.close();dialog.replaceChildren();
    const current=eventBranding(state.settings),primary=current.primaryColor||DEFAULT_BRANDING.primaryColor,secondary=current.secondaryColor||DEFAULT_BRANDING.secondaryColor;
    let draftLogo=current.logo||null;
    const previewMarkup=`<aside id="customizationPreview" class="customization-preview"><span>Aperçu de votre espace</span><div class="brand-preview-shell"><header><img id="customizationPreviewLogo" src="${esc(brandLogoUrl(state.settings))}" alt=""><span>Organisation</span></header><section><strong>Bienvenue dans l’équipe</strong><small>Le bon bénévole. Au bon poste.</small><span class="preview-action">Ouvrir mon espace ${iconSvg('arrow')}</span></section><div class="preview-metrics"><article><b>Équipes</b><small>À organiser</small></article><article><b>Parcours</b><small>À préparer</small></article></div></div></aside>`;
    byId('orgContent').innerHTML=`<div class="customization-layout"><form id="customizationForm" class="customization-card"><span class="eyebrow">IDENTITÉ VISUELLE</span><h2>Personnalisation</h2><p>Ces choix s’appliquent à l’espace organisateur, à l’espace bénévoles et à la carte. Ils sont communs à toutes les éditions.</p><div class="customization-colors"><label>Couleur principale<span><input name="primaryColor" type="color" value="${esc(primary)}"><output id="primaryHex">${esc(primary.toUpperCase())}</output></span></label><label>Couleur secondaire<span><input name="secondaryColor" type="color" value="${esc(secondary)}"><output id="secondaryHex">${esc(secondary.toUpperCase())}</output></span></label></div><div class="customization-logo"><div class="customization-logo-preview"><img id="customizationLogo" src="${esc(brandLogoUrl(state.settings))}" alt="Aperçu du logo"></div><div><strong>Logo</strong><p>Image PNG, JPG ou WebP, jusqu’à 300 Ko. Un fond transparent est conseillé.</p><label class="file-button">Choisir une image<input id="customizationFile" type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"></label><button id="customizationRemoveLogo" type="button" class="customization-remove">Supprimer le logo personnalisé</button></div></div><p id="customizationError" class="org-error" role="alert"></p><div class="customization-actions"><button id="customizationReset" type="button">Valeurs par défaut</button><button class="primary-button" type="submit">Enregistrer la personnalisation</button></div></form>${previewMarkup}</div>`;
    const formNode=byId('customizationForm'),layout=formNode.parentElement;
    dialog.append(formNode);
    dialog.insertAdjacentHTML('afterbegin','<header class="modal-header"><h2>Identité & paramètres</h2><button type="button" class="modal-close" id="customizationClose" aria-label="Fermer la fiche">×</button></header>');
    layout.className='reference-customization';
    const markers=[['depart','Départ'],['arrivee','Arrivée'],['kilometre','Borne km'],['benevole','Bénévole'],['ravito','Ravitaillement'],['secours','Secours'],['parking','Parking'],['camera','Photographe'],['wc','Toilettes'],['balisage','Balisage'],['danger','Danger'],['barriere','Barrière horaire'],['pc','PC course'],['incident','Incident']];
    layout.innerHTML=`<div class="reference-split"><section class="reference-data-card"><header><h2>Mon événement</h2><p>Configuration de votre association</p></header><div class="reference-event-brand"><img src="${esc(brandLogoUrl(state.settings))}" alt="${esc(eventName(state.settings))}"><div><h2>${esc(eventName(state.settings))}</h2><p>${esc(state.settings?.association?.contact||'')}</p></div></div><div class="reference-brand-swatches"><div><span style="background:${esc(primary)}"></span><b>Principale</b><small>${esc(primary.toUpperCase())}</small></div><div><span style="background:${esc(secondary)}"></span><b>Secondaire</b><small>${esc(secondary.toUpperCase())}</small></div></div><button type="button" class="primary-button" id="customizationEdit">${iconSvg('edit')}Modifier les paramètres</button></section><section class="reference-data-card"><header><h2>Préférences d’affichage</h2></header><div class="reference-detail-line">${iconSvg('sun')}<div><b>Thème clair / sombre</b><p>Le mode sombre est disponible sur toutes les vues.</p></div></div><button type="button" class="theme-toggle reference-theme-action" data-theme-toggle aria-label="Changer le thème"><span class="theme-moon">${iconSvg('moon')}Mode sombre</span><span class="theme-sun">${iconSvg('sun')}Mode clair</span></button><div class="reference-detail-line">${iconSvg('file')}<div><b>Usage terrain</b><p>Préparez vos documents pour les consulter hors connexion.</p></div></div><button type="button" id="customizationRoadbook">${iconSvg('file')}Ouvrir le roadbook</button></section></div><div class="reference-split">${previewMarkup}<section class="reference-data-card"><header><h2>Pictogrammes de carte</h2><p>Famille rétro-pop de Kelpost · SVG</p></header><div class="reference-marker-gallery">${markers.map(([file,title])=>`<div><img src="/assets/kelpost-map/${file}.svg" alt=""><span>${title}</span></div>`).join('')}</div></section></div>`;
    byId('customizationEdit').onclick=()=>dialog.showModal();byId('customizationClose').onclick=()=>dialog.close();byId('customizationRoadbook').onclick=()=>open('roadbook');syncThemeControls();
    renderTerrainSettings(layout);
    const form=byId('customizationForm'),preview=byId('customizationPreview'),error=byId('customizationError');
    const update=()=>{const first=form.elements.primaryColor.value,second=form.elements.secondaryColor.value;byId('primaryHex').textContent=first.toUpperCase();byId('secondaryHex').textContent=second.toUpperCase();preview.style.setProperty('--preview-primary',first);preview.style.setProperty('--preview-secondary',second);preview.style.setProperty('--preview-primary-text',contrastText(first));preview.style.setProperty('--preview-secondary-text',contrastText(second));const logo=brandLogoUrl({branding:{logo:draftLogo}});byId('customizationLogo').src=logo;byId('customizationPreviewLogo').src=logo;byId('customizationRemoveLogo').disabled=!draftLogo;};
    for(const input of [form.elements.primaryColor,form.elements.secondaryColor])input.addEventListener('input',update);
    byId('customizationFile').onchange=async event=>{const file=event.target.files?.[0];if(!file)return;error.textContent='';try{if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Choisissez une image PNG, JPG ou WebP.');if(file.size>300000)throw Error('Le logo doit peser moins de 300 Ko.');draftLogo=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Lecture du logo impossible.'));reader.readAsDataURL(file);});update();}catch(cause){error.textContent=cause.message;}event.target.value='';};
    byId('customizationRemoveLogo').onclick=()=>{draftLogo=null;error.textContent='';update();};
    byId('customizationReset').onclick=()=>{form.elements.primaryColor.value=DEFAULT_BRANDING.primaryColor;form.elements.secondaryColor.value=DEFAULT_BRANDING.secondaryColor;draftLogo=null;error.textContent='';update();};
    form.onsubmit=async event=>{event.preventDefault();error.textContent='';const branding={primaryColor:form.elements.primaryColor.value,secondaryColor:form.elements.secondaryColor.value};if(draftLogo)branding.logo=draftLogo;try{await mutate(next=>{next.settings={...(next.settings||{}),branding};});}catch(cause){error.textContent=cause.message;}};
    update();
  }
  function updateCourseOptions(){const courses=rows('courses'),switcher=byId('routeSwitcher');if(!switcher)return;const selected=courses.filter(isVisible);byId('routeCount').textContent=`${selected.length} / ${courses.length} parcours`;byId('routeTitle').textContent=selected.length===1?`${Number(selected[0].distance).toLocaleString('fr-FR')} KM`:selected.length?`${selected.length} PARCOURS`:'PARCOURS';switcher.innerHTML=courses.map(c=>{const ready=Boolean(c.geojson||c.source),active=isVisible(c);return `<button class="route ${active?'active':''}" data-course-id="${esc(c.id)}" style="--route-color:${esc(c.color||'#315c4c')}" aria-pressed="${active}"><i class="dot"></i><span><strong>${esc(c.name)}</strong><small>${Number(c.distance).toLocaleString('fr-FR')} km${ready?'':' · trace à importer'}</small></span></button>`;}).join('')||`<p class="route-empty">Aucun parcours pour cette édition.${repo.admin?' Ajoutez-en un depuis Administration → Parcours.':''}</p>`;}
  function updateEditionOptions(){byId('editionSelect').innerHTML=state.editions.map(e=>`<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('');byId('editionSelect').value=editionId;updateCourseOptions();}
  function isVisible(c){return visibility.has(c.id)?visibility.get(c.id):c.visible!==false;}
  async function getTrace(course){
    if(course.geojson)return course.geojson;
    if(!course.source)return null;
    const key=JSON.stringify([course.editionId,course.id,course.source]);
    if(!traces.has(key))traces.set(key,fetchCourseTrace(course).catch(error=>{traces.delete(key);throw error;}));
    return traces.get(key);
  }
  function traceCoords(geo){return traceSegments(geo).flat();}
  const clockLabel=value=>value?`${value.time}${value.dayOffset<0?' (veille)':value.dayOffset>0?' (lendemain)':''}`:'—';
  function shiftedDate(date,days){if(!date||!days)return date||'';const value=new Date(`${date}T12:00:00Z`);value.setUTCDate(value.getUTCDate()+days);return value.toISOString().slice(0,10);}
  function estimatedValues(post,estimate){const baseDate=post.date||edition().date||'',date=shiftedDate(baseDate,estimate.start.dayOffset),endDate=estimate.end.dayOffset===estimate.start.dayOffset?'':shiftedDate(baseDate,estimate.end.dayOffset);return {date,start:estimate.start.time,endDate,end:estimate.end.time};}
  async function estimatePostSchedule(post){
    if(scheduleEstimates.has(post.id))return scheduleEstimates.get(post.id);
    if(scheduleLoads.has(post.id))return scheduleLoads.get(post.id);
    const load=(async()=>{if(!coordinates(post)){scheduleEstimates.set(post.id,null);return null;}const explicit=Boolean(post.courseIds?.length),candidates=rows('courses').filter(course=>!explicit||post.courseIds.includes(course.id)),withCoords=(await Promise.all(candidates.map(async course=>{try{return {course,coords:traceCoords(await getTrace(course))};}catch{return {course,coords:[]};}}))).filter(item=>item.coords.length>1).filter(item=>explicit||routePosition(item.coords,post)?.distanceKm<=.08),estimate=estimatePresence(withCoords,post);scheduleEstimates.set(post.id,estimate);return estimate;})().finally(()=>scheduleLoads.delete(post.id));
    scheduleLoads.set(post.id,load);return load;
  }
  function refreshPostEstimates(){const pending=rows('posts').filter(post=>!scheduleEstimates.has(post.id)&&!scheduleLoads.has(post.id)).map(estimatePostSchedule);if(pending.length)Promise.allSettled(pending).then(()=>{if(tab==='posts'&&!root.hidden)renderPostTable();});}
  async function applyEstimatedSchedules(){
    const posts=rows('posts'),results=await Promise.all(posts.map(async post=>({post,estimate:await estimatePostSchedule(post)}))),ready=results.filter(item=>item.estimate);
    if(!ready.length){status('Aucun horaire calculable. Vérifiez les parcours associés, les coordonnées, les traces et les trois temps du parcours.',true);return;}
    if(!confirm(`Appliquer les horaires estimés à ${ready.length} poste(s) et à leurs affectations bénévoles ?`))return;
    try{await mutate(s=>{for(const {post,estimate} of ready){const target=s.posts.find(item=>item.id===post.id),values=estimatedValues(target,estimate);Object.assign(target,values);delete target.timeSlots;for(const assignment of s.assignments.filter(item=>item.postId===post.id)){assignment.date=values.date||assignment.date;assignment.start=values.start;assignment.end=values.end;if(values.endDate)assignment.endDate=values.endDate;else delete assignment.endDate;}}});status(`${ready.length} horaire(s) de poste et les affectations correspondantes ont été mis à jour.`);}catch(error){status(error.message,true);}
  }
  async function focusCourse(course){const geo=await getTrace(course),coords=traceCoords(geo);if(coords.length<2)return;const bounds=coords.reduce((box,coord)=>box.extend(coord.slice(0,2)),new maplibregl.LngLatBounds(coords[0].slice(0,2),coords[0].slice(0,2)));map.fitBounds(bounds,{padding:{top:85,bottom:Math.min(Math.round(map.getContainer().clientHeight*.32),225),left:innerWidth>800?70:55,right:55},pitch:54,bearing:-18,duration:900,maxZoom:15});}
  async function focusVisibleCourses(){const generation=++courseFocusGeneration,courses=rows('courses').filter(isVisible),traces=await Promise.all(courses.map(async course=>{try{return traceCoords(await getTrace(course));}catch{return [];}})),coords=traces.flat();if(generation!==courseFocusGeneration||coords.length<2)return;if(map.getContainer()?.dataset.courseBoard){document.dispatchEvent(new window.Event('board-fit'));return;}const bounds=coords.reduce((box,coord)=>box.extend(coord.slice(0,2)),new maplibregl.LngLatBounds(coords[0].slice(0,2),coords[0].slice(0,2)));map.fitBounds(bounds,{padding:{top:85,bottom:Math.min(Math.round(map.getContainer().clientHeight*.32),225),left:innerWidth>800?70:55,right:55},pitch:54,bearing:-18,duration:900,maxZoom:15});}
  let badges=[],starts=[],flightStops=[],boardLines=[];
  function importTrace(course) {
    const targetEdition = course?.editionId || editionId;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.gpx,.kml';
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        const xml = new DOMParser().parseFromString(await file.text(), 'application/xml');
        if (xml.querySelector('parsererror')) throw Error('Fichier XML invalide.');
        const elements = tag => [...xml.getElementsByTagNameNS('*', tag)];
        let coords;
        if (/\.kml$/i.test(file.name)) {
          const segments = elements('LineString');
          if (segments.length !== 1) throw Error('Importez un KML contenant une seule trace continue.');
          const text = segments[0].getElementsByTagNameNS('*', 'coordinates')[0]?.textContent.trim();
          coords = text ? text.split(/\s+/).map(value => value.split(',').map(part => part.trim() ? Number(part) : NaN)) : [];
        } else {
          if (elements('trkseg').length > 1) throw Error('Ce GPX contient plusieurs segments. Exportez une trace continue pour ?viter des liaisons artificielles.');
          const trackPoints = elements('trkpt');
          coords = (trackPoints.length ? trackPoints : elements('rtept')).map(point => {
            const ele = point.getElementsByTagNameNS('*', 'ele')[0]?.textContent.trim();
            const coordinate = attr => point.getAttribute(attr)?.trim() ? Number(point.getAttribute(attr)) : NaN;
            return [coordinate('lon'), coordinate('lat'), ...(ele ? [Number(ele)] : [])];
          });
        }
        if (coords.length < 2 || coords.some(([lng, lat, ...extra]) => !coordinates({ lng, lat }) || extra.some(value => !Number.isFinite(value)))) {
          throw Error('Trace vide ou coordonn?es invalides.');
        }
        const stats = profile(coords);
        const geojson = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }] };
        const trace = { geojson, source: undefined, distance: Number(stats.distance.toFixed(2)), gain: stats.gain, loss: stats.loss, traceFile: file.name };
        const name = course?.name || file.name.replace(/\.(gpx|kml)$/i, '').trim() || 'Nouveau parcours';
        await mutate(next => {
          if (course) {
            const target = next.courses.find(item => item.id === course.id && item.editionId === targetEdition);
            if (!target) throw Error('Ce parcours n?est plus disponible.');
            Object.assign(target, trace);
          } else {
            next.courses.push({ id: uid(), editionId: targetEdition, name, visible: true, ...trace });
          }
        });
        if (course && dialog.querySelector('[data-course-details]')?.dataset.courseDetails === course.id) dialog.close();
        status(`Trace ${file.name} import?e dans ${name}.`);
      } catch (error) {
        if (course && dialog.querySelector('[data-course-details]')?.dataset.courseDetails === course.id) dialog.close();
        status(error.message, true);
      }
    };
    input.click();
  }
  async function showProfile(c,estimate=false){try{const capturedEdition=editionId,geo=await getTrace(c);if(editionId!==capturedEdition)return;let coords=traceCoords(geo);profileBox.hidden=false;
      profileBox.style.setProperty('--course-color',courseColor(c));
      profileBox.setAttribute('role','region');
      profileBox.setAttribute('aria-label','Profil altimétrique · '+c.name);
      profileMarker?.remove();
      if(coords.length<2){profileBox.innerHTML=`<button id="profileClose" aria-label="Fermer le profil">×</button><section class="profile-empty"><span>PROFIL ALTIMÉTRIQUE</span><strong>${esc(c.name)}</strong><p>Importez une trace GPX ou KML pour afficher le profil du parcours.</p></section>`;byId('profileClose').onclick=()=>profileBox.hidden=true;return;}
      if(estimate){const factor=Number(map.getTerrain?.()?.exaggeration)||1;coords=coords.map(c=>{if(Number.isFinite(c[2]))return c;const height=map.queryTerrainElevation(c.slice(0,2));return Number.isFinite(height)?[c[0],c[1],height/factor]:c;});}
      const stats=profile(coords),values=stats.points.filter(p=>p.elevation!==null),all=values.length===coords.length;
      const timingAvailable=Number.isFinite(clockMinutes(c.departureTime))&&Number.isFinite(durationMinutes(c.firstDuration))&&Number.isFinite(durationMinutes(c.lastDuration));
      profileBox.innerHTML=`<button id="profileClose" aria-label="Fermer le profil">×</button><header class="profile-header"><span>PROFIL ALTIMÉTRIQUE</span><strong>${esc(c.name)}</strong><div class="profile-summary"><b>${stats.distance.toFixed(2)} <small>km</small></b><b>+${c.gain??stats.gain??'—'} <small>m D+</small></b><b>−${c.loss??stats.loss??'—'} <small>m D−</small></b></div></header>${all?`<div class="profile-chart">${estimate?'<small class="profile-estimate">Altitudes estimées depuis le relief.</small>':''}<svg id="courseGraph" viewBox="0 0 600 100" preserveAspectRatio="none" role="img" aria-label="Profil altimétrique interactif"></svg></div>`:`<div class="profile-no-elevation"><p>${estimate?'Certaines tuiles de relief ne sont pas encore chargées.':'Altitudes absentes de la trace.'} Importez un GPX avec élévations.</p>${byId('terrainToggle').disabled?'':'<button id="estimateProfile">Estimer depuis le relief</button>'}</div>`}<section class="profile-position"><div><span>POSITION SUR LE PARCOURS</span><output id="profilePosition"></output></div><input id="profileCursor" type="range" min="0" max="${coords.length-1}" value="0" step="1" aria-label="Position sur le parcours"></section>${timingAvailable?'<section class="profile-timings"><span>PASSAGE ESTIMÉ</span><div id="profileTimes"></div></section>':'<p class="profile-missing-time">Renseignez l’heure de départ et les temps du premier et dernier coureur pour obtenir les heures de passage.</p>'}`;
      if(byId('estimateProfile'))byId('estimateProfile').onclick=()=>showProfile(c,true);
      if(all){const min=values.reduce((v,p)=>Math.min(v,p.elevation),Infinity),max=values.reduce((v,p)=>Math.max(v,p.elevation),-Infinity),step=Math.max(1,Math.ceil(stats.points.length/1000)),points=stats.points.filter((_,i)=>i%step===0||i===stats.points.length-1).map(p=>`${p.distance/Math.max(.001,stats.distance)*600},${90-(p.elevation-min)/Math.max(1,max-min)*80}`).join(' ');byId('courseGraph').innerHTML=`<polygon points="0,100 ${points} 600,100"/><polyline points="${points}" fill="none" vector-effect="non-scaling-stroke"/><line id="profileLine" x1="0" x2="0" y1="0" y2="100" vector-effect="non-scaling-stroke"/>`;byId('courseGraph').onpointermove=e=>{const rect=e.currentTarget.getBoundingClientRect(),target=Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))*stats.distance;let index=stats.points.findIndex(p=>p.distance>=target);update(Math.max(0,index));};}
      const update=i=>{const p=stats.points[i],progress=p.distance/Math.max(.001,stats.distance);byId('profileCursor').value=i;byId('profilePosition').textContent=`${p.distance.toFixed(2)} km · ${p.elevation===null?'altitude inconnue':Math.round(p.elevation)+' m'}`;if(timingAvailable){const arrival=field=>{const value=formatClock(runnerPassageAt(c,progress,field));return `${value.time}${value.dayOffset?` (+${value.dayOffset} j)`:''}`;};byId('profileTimes').innerHTML=`<div><small>Premier coureur</small><b>${arrival('firstDuration')}</b></div><div><small>Dernier coureur</small><b>${arrival('lastDuration')}</b></div>`;}profileMarker?.remove();profileMarker=new maplibregl.Marker({color:'#ef7628'}).setLngLat(p.coordinate.slice(0,2)).addTo(map);const x=p.distance/Math.max(.001,stats.distance)*600;byId('profileLine')?.setAttribute('x1',x);byId('profileLine')?.setAttribute('x2',x);};
      byId('profileCursor').oninput=e=>update(Number(e.target.value));byId('profileClose').onclick=()=>{profileBox.hidden=true;profileMarker?.remove();};visibility.set(c.id,true);renderMap();const bounds=coords.reduce((b,p)=>b.extend(p.slice(0,2)),new maplibregl.LngLatBounds(coords[0].slice(0,2),coords[0].slice(0,2)));map.fitBounds(bounds,{padding:{top:100,bottom:240,left:50,right:50},maxZoom:16,pitch:45});update(0);
    }catch(e){status(e.message,true);}}
  byId('coursePicker').onclick=()=>{
    const courses=rows('courses');
    const countLabel=()=>{
      const count=courses.filter(isVisible).length;
      return `${count} parcours affiché${count>1?'s':''}`;
    };
    const metric=(label,value,unit,sign='')=>`<span><small>${label}</small><b>${value==null?'—':sign+esc(value)+' '+unit}</b></span>`;
    const card=course=>`
      <article class="course-picker-card" style="--course-color:${esc(courseColor(course))}">
        <label class="course-picker-visibility">
          <input type="checkbox" data-course-check="${esc(course.id)}" ${isVisible(course)?'checked':''}>
          <span class="course-picker-switch" aria-hidden="true"></span>
          <span><b>${esc(course.name)}</b><small>${isVisible(course)?'Affiché sur la carte':'Masqué sur la carte'}</small></span>
        </label>
        <button class="course-picker-profile" data-course-profile="${esc(course.id)}" aria-label="Voir le profil de ${esc(course.name)}">
          ${iconSvg('mountain')}<span>Voir le profil</span>
        </button>
        <div class="course-picker-metrics">
          ${metric('Distance',course.distance,'km')}
          ${metric('Dénivelé +',course.gain,'m','+')}
          ${metric('Dénivelé −',course.loss,'m','−')}
        </div>
      </article>`;
    publicDialog.classList.add('course-picker-dialog');
    publicDialog.setAttribute('aria-labelledby','coursePickerTitle');
    publicDialog.innerHTML=`
      <header class="course-picker-header">
        <span class="course-picker-eyebrow">${iconSvg('route')}${esc(edition().name)}</span>
        <h2 id="coursePickerTitle">Parcours & profils</h2>
        <button id="coursePickerClose" class="course-picker-close" aria-label="Fermer">×</button>
      </header>
      <div class="course-picker-list">${courses.map(card).join('')||'<p class="course-picker-empty">Aucun parcours pour cette édition.</p>'}</div>
      <footer class="course-picker-footer"><span role="status">${countLabel()}</span><span>La carte se met à jour immédiatement.</span></footer>`;
    publicDialog.showModal();
    publicDialog.addEventListener('close',()=>{
      publicDialog.classList.remove('course-picker-dialog');
      publicDialog.removeAttribute('aria-labelledby');
      publicDialog.onchange=publicDialog.onclick=null;
    },{once:true});
    byId('coursePickerClose').onclick=()=>publicDialog.close();
    publicDialog.onchange=event=>{
      const input=event.target;
      if(!input.dataset.courseCheck)return;
      visibility.set(input.dataset.courseCheck,input.checked);
      input.closest('label').querySelector('small').textContent=input.checked?'Affiché sur la carte':'Masqué sur la carte';
      publicDialog.querySelector('[role="status"]').textContent=countLabel();
      renderMap();
    };
    publicDialog.onclick=event=>{
      const button=event.target.closest('[data-course-profile]');
      if(!button)return;
      publicDialog.close();
      showProfile(ref('courses',button.dataset.courseProfile));
    };
  };
  let mapGeneration=0,operationalMapBound=false;
  async function renderMap(){const generation=++mapGeneration;
    for(const id of routeLayers){if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}routeLayers=[];badges=[];starts=[];boardLines=[];
    ensureOperationalLayers(map);
    if(!operationalMapBound){
      operationalMapBound=true;
      const select=(layer,key)=>{if(map.getLayer(layer))map.on('click',layer,event=>{const id=event.features?.[0]?.properties?.id;const record=ref(key,id);if(record)showPoint(record,key);});};
      const interactive=['gt-post-clusters','gt-post-cluster-count','gt-post-icons','gt-aid-stations','gt-aid-station-icons','gt-aid-station-labels','gt-photographers','gt-photographer-icons','gt-points','gt-point-icons','gt-point-areas-fill','gt-point-areas-outline'];for(const layer of interactive){if(map.getLayer(layer)){map.on('mouseenter',layer,()=>map.getCanvas().style.cursor='pointer');map.on('mouseleave',layer,()=>map.getCanvas().style.cursor='');}}
      const expandCluster=layer=>map.on('click',layer,async event=>{const feature=event.features?.[0],clusterId=feature?.properties?.cluster_id;if(clusterId===undefined)return;const zoom=await map.getSource('gt-posts').getClusterExpansionZoom(clusterId);map.easeTo({center:feature.geometry.coordinates,zoom});});
      expandCluster('gt-post-clusters');expandCluster('gt-post-cluster-count');
      select('gt-post-icons','posts');select('gt-aid-stations','aidStations');select('gt-aid-station-icons','aidStations');select('gt-aid-station-labels','aidStations');select('gt-photographers','providers');select('gt-photographer-icons','providers');select('gt-points','mapElements');select('gt-point-icons','mapElements');select('gt-point-areas-fill','mapElements');select('gt-point-areas-outline','mapElements');
    }
    const visiblePosts = toggleEnabled('staffToggle') ? rows('posts')
      .filter(record => coordinates(record) && (repo.admin || record.publicVisible !== false))
      .map(record => ({ record, ...coverage(state, record) })) : [];
    const visibleAidStations=toggleEnabled('aidToggle')?rows('aidStations').filter(p=>coordinates(p)&&p.visible!==false):[];
    const visiblePhotographers=toggleEnabled('photographersToggle')?rows('providers').filter(p=>{const type=ref('providerTypes',p.typeId);return providerPoints(p).length&&normalize(`${p.typeId} ${type?.name}`).includes('photo');}):[];
    const visiblePoints=toggleEnabled('mapPointsToggle')?rows('mapElements').filter(p=>coordinates(p)&&(repo.admin||p.visible!==false)):[];
    flightStops=[
      ...visiblePosts.map(({record})=>({lng:record.lng,lat:record.lat,courseIds:record.courseIds,label:'Poste '+(record.number||record.name)})),
      ...visibleAidStations.map(p=>({lng:p.lng,lat:p.lat,courseIds:p.courseIds,label:'Ravito '+(p.number||p.name)})),
    ];
    setOperationalData(map,operationalFeatureCollections({posts:visiblePosts,aidStations:visibleAidStations,photographers:visiblePhotographers,points:visiblePoints}));
    source('org-equipment',{type:'FeatureCollection',features:repo.admin?rows('equipment').filter(coordinates).flatMap(p=>{const t=ref('equipmentTypes',p.typeId);if(!t)return [];return Array.from({length:Math.min(p.quantity,100)},(_,i)=>{const a=(p.orientation||0)*Math.PI/180,width=t.width||1,depth=t.depth||1,offset=i*(width+.5),ring=[[-width/2,-depth/2],[width/2,-depth/2],[width/2,depth/2],[-width/2,depth/2],[-width/2,-depth/2]].map(([x,y])=>{x+=offset;return [p.lng+(x*Math.cos(a)-y*Math.sin(a))/(111320*Math.cos(p.lat*Math.PI/180)),p.lat+(x*Math.sin(a)+y*Math.cos(a))/111320];});return {type:'Feature',properties:{id:p.id,height:t.height||1,color:t.color||'#94a3b8'},geometry:{type:'Polygon',coordinates:[ring]}};});}):[]});
    if(!map.getLayer('org-equipment-3d'))map.addLayer({id:'org-equipment-3d',type:'fill-extrusion',source:'org-equipment',paint:{'fill-extrusion-height':['get','height'],'fill-extrusion-color':['get','color'],'fill-extrusion-opacity':.9}});
    source('org-parcels',{type:'FeatureCollection',features:repo.admin&&toggleEnabled('ownersToggle')?rows('parcels').map(p=>({type:'Feature',properties:{id:p.id},geometry:p.geometry})):[]});
    if(!map.getLayer('org-parcels-fill')){map.addLayer({id:'org-parcels-fill',type:'fill',source:'org-parcels',paint:{'fill-color':'#8b5bb7','fill-opacity':.18}});map.addLayer({id:'org-parcels-line',type:'line',source:'org-parcels',paint:{'line-color':'#6e3ea0','line-width':2.4}});map.on('mouseenter','org-parcels-fill',()=>map.getCanvas().style.cursor='pointer');map.on('mouseleave','org-parcels-fill',()=>map.getCanvas().style.cursor='');map.on('click','org-parcels-fill',e=>{if(picking||!repo.admin)return;const p=ref('parcels',e.features?.[0]?.properties.id);if(p){showPoint({lng:e.lngLat.lng,lat:e.lngLat.lat,...p},'parcels');if(parcelMode){open('parcels');edit('parcels',p);}}});}
    for(const course of rows('courses').filter(isVisible)){
      try{
        const geo=await getTrace(course);
        if(generation!==mapGeneration)return;
        if(!geo)continue;
        const id=`org-course-${course.id}`,outline=id+'-halo',markers=id+'-markers',symbols=markers+'-symbols';
        const segments=traceSegments(geo),coords=segments.flat(),kilometers=kilometerFeatures(segments,course);
        boardLines.push(...segments.filter(line=>line.length>=2));
        badges.push(...kilometers);
        if(coords.length>1)starts.push(coords.slice(0,2));
        const terminals=coords.length<2?[]:[['depart',coords[0]],['arrivee',coords.at(-1)]].map(([kind,position])=>({type:'Feature',properties:{marker:'kelpost-'+kind},geometry:{type:'Point',coordinates:position.slice(0,2)}}));
        source(id,geo);
        map.addLayer({id:outline,type:'line',source:id,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#fff7e8','line-width':9,'line-opacity':.86}});
        map.addLayer({id,type:'line',source:id,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':courseColor(course),'line-width':5,'line-opacity':1}});
        source(markers,{type:'FeatureCollection',features:terminals});
        map.addLayer({id:symbols,type:'symbol',source:markers,minzoom:12.5,layout:{'icon-pitch-alignment':'viewport','icon-rotation-alignment':'viewport','icon-image':['get','marker'],'icon-anchor':'bottom','icon-size':['interpolate',['linear'],['zoom'],12,.64,16,.91]}});
        routeLayers.push(outline,id,symbols,markers);
      }catch(error){console.warn('Parcours indisponible',error);}
    }
    // Dynamic course layers are appended during this render. Keep operational
    // points above them, so a trail never hides an actionable post.
    for(const id of ['gt-point-areas-fill','gt-point-areas-outline','gt-post-clusters','gt-post-cluster-count','gt-post-icons','gt-aid-stations','gt-aid-station-icons','gt-aid-station-labels','gt-photographers','gt-photographer-icons','gt-points','gt-point-icons'])if(map.getLayer(id))map.moveLayer(id);
    document.dispatchEvent(new window.Event('trail-courses'));
    await renderLiveMarkers(generation);
    updateCourseOptions();
  }
  async function renderLiveMarkers(generation){
    liveMarkers.forEach(marker=>marker.remove());liveMarkers=[];
    const clearTraffic=()=>{source('org-live-traffic',{type:'FeatureCollection',features:[]});liveTrafficPanel.hidden=true;};
    if(!Number.isFinite(liveTime)){clearTraffic();return;}
    const atTime=liveTime;
    const courses=rows('courses').filter(course=>Number.isFinite(clockMinutes(course.departureTime))&&Number.isFinite(durationMinutes(course.firstDuration))&&Number.isFinite(durationMinutes(course.lastDuration)));
    const states=[];
    for(const course of courses){
      try{
        const coords=traceCoords(await getTrace(course));
        if(generation!==mapGeneration)return;
        if(coords.length<2)continue;
        const pair=liveRunnerPairAt(course,atTime);
        if(!pair)continue;
        states.push({course,coords,...pair});
      }catch(error){console.warn('Repères Live indisponibles pour '+course.name,error);}
    }
    if(generation!==mapGeneration)return;
    const leaders=[];
    const addMarker=(course,kind,coords,runner,offset)=>{
      const position=coordinateAtProgress(coords,runner.progress);
      if(!position)return null;
      const element=createLiveMarkerElement(course,kind,runner);
      element.addEventListener('click',event=>{event.stopPropagation();toggleLiveMarkerDetails(element,liveMarkers.map(marker=>marker.getElement()));});
      element.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();element.click();}});
      liveMarkers.push(new maplibregl.Marker({element,anchor:'bottom',...(offset?{offset}:{})}).setLngLat(position).addTo(map));
      return position;
    };
    // Add trailing runners first so leaders remain visible when two markers overlap.
    for(const {course,coords,first,last} of states)if(last.state==='running')addMarker(course,'last',coords,last,Math.abs(first.progress-last.progress)<.001?[0,-42]:null);
    for(const {course,coords,first} of states){
      const position=addMarker(course,'first',coords,first);
      if(position&&first.state==='running')leaders.push({course,position});
    }
    const metersBetween=(a,b)=>{const radius=6371000,rad=Math.PI/180,dLat=(b[1]-a[1])*rad,dLng=(b[0]-a[0])*rad,x=Math.sin(dLat/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dLng/2)**2;return 2*radius*Math.asin(Math.min(1,Math.sqrt(x)));};
    const risks=[];
    for(let i=0;i<leaders.length;i++)for(let j=i+1;j<leaders.length;j++){
      const distance=metersBetween(leaders[i].position,leaders[j].position);
      if(distance<=150)risks.push({a:leaders[i],b:leaders[j],distance});
    }
    source('org-live-traffic',{type:'FeatureCollection',features:risks.map(({a,b,distance})=>({type:'Feature',properties:{distance:Math.round(distance)},geometry:{type:'LineString',coordinates:[a.position,b.position]}}))});
    if(!map.getLayer('org-live-traffic-line'))map.addLayer({id:'org-live-traffic-line',type:'line',source:'org-live-traffic',paint:{'line-color':'#ff7a00','line-width':5,'line-opacity':.9,'line-dasharray':[1.2,1.2]}});
    if(!map.getLayer('org-live-traffic-glow'))map.addLayer({id:'org-live-traffic-glow',type:'line',source:'org-live-traffic',paint:{'line-color':'#ffb44c','line-width':12,'line-opacity':.28}});
    if(tab!=='live'&&!root.hidden){liveTrafficPanel.hidden=true;return;}
    const range=liveCourseRange(courses);
    liveTrafficPanel.hidden=false;
    liveTrafficPanel.innerHTML='<header><span>SIMULATION LIVE</span><strong>'+liveClockLabel(atTime)+'</strong></header>'
      +'<p><b>'+leaders.length+'</b> premier'+(leaders.length>1?'s':'')+' coureur'+(leaders.length>1?'s':'')+' en course</p>'
      +(risks.length?'<div class="live-traffic-map-warning">⚠ '+risks.length+' rapprochement'+(risks.length>1?'s':'')+' à surveiller</div>':'<div class="live-traffic-map-clear">✓ Aucun rapprochement à moins de 150 m</div>')
      +'<div class="live-map-time-controls"><button data-live-map-shift="-5" aria-label="Reculer de 5 minutes">−5 min</button><input id="liveMapTime" type="range" min="'+(range?.start??atTime)+'" max="'+(range?.end??atTime)+'" value="'+atTime+'" step="1" aria-label="Heure simulée"><button data-live-map-shift="5" aria-label="Avancer de 5 minutes">+5 min</button></div>'
      +'<button class="live-map-dashboard" data-live-map-dashboard>Ouvrir le mode Live</button><button class="live-map-exit" data-live-map-exit>Quitter le mode Live</button>'
      +'<small>1 = premier · D = dernier. Touchez un repère pour voir le détail du parcours.</small>';
    const setMapTime=time=>{liveTime=Math.max(range?.start??time,Math.min(range?.end??time,time));renderMap();};
    liveTrafficPanel.querySelector('#liveMapTime').oninput=event=>setMapTime(Number(event.target.value));
    liveTrafficPanel.onclick=event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.liveMapShift)setMapTime(liveTime+Number(button.dataset.liveMapShift));if(button.dataset.liveMapDashboard)open('live');if(button.dataset.liveMapExit){liveTime=NaN;renderMap();}};
  }
  function source(id,data){if(map.getSource(id))map.getSource(id).setData(data);else map.addSource(id,{type:'geojson',data});}
  function finder(){const q=normalize(byId('publicVolunteerSearch').value.trim()),el=byId('publicVolunteerResults');if(!repo.admin||q.length<2){el.innerHTML='';el.classList.remove('open');return;}const publicState=state;const people=publicState.volunteers.filter(v=>normalize(`${v.firstName} ${v.lastName}`).includes(q)&&publicState.assignments.some(a=>a.volunteerId===v.id&&a.editionId===editionId&&publicState.posts.some(p=>p.id===a.postId)));
    el.classList.add('open');el.innerHTML=people.slice(0,15).map(v=>{const assignments=publicState.assignments.filter(a=>a.volunteerId===v.id&&a.editionId===editionId&&publicState.posts.some(p=>p.id===a.postId)),firstPost=publicState.posts.find(p=>p.id===assignments[0]?.postId),initials=`${v.firstName?.[0]||''}${v.lastName?.[0]||''}`.toUpperCase();return `<button class="finder-person" data-missions="${esc(v.id)}"><span class="finder-avatar">${esc(initials||'?')}</span><span class="finder-person-copy"><strong>${esc(label(v))}</strong><small>${assignments.length} mission${assignments.length>1?'s':''}${firstPost?` · Poste ${esc(firstPost.number)}`:''}</small></span><span class="finder-arrow">→</span></button>`;}).join('')||'<div class="finder-empty"><span>?</span><strong>Aucun poste trouvé</strong><small>Vérifiez l’orthographe ou essayez avec votre prénom.</small></div>';el.onclick=e=>{const b=e.target.closest('[data-missions]');if(b){el.classList.remove('open');missions(publicState,b.dataset.missions);}};}
  function missions(s,id){const volunteer=s.volunteers.find(v=>v.id===id),assignments=s.assignments.filter(a=>a.volunteerId===id&&a.editionId===editionId).sort((a,b)=>(a.date+(a.start||'')).localeCompare(b.date+(b.start||''))),initials=`${volunteer?.firstName?.[0]||''}${volunteer?.lastName?.[0]||''}`.toUpperCase();publicDialog.innerHTML=`<div class="mission-dialog-shell"><header class="mission-dialog-header"><span class="mission-dialog-avatar">${esc(initials||'?')}</span><div><small>MES MISSIONS · ${esc(edition().name)}</small><h2>${esc(label(volunteer))}</h2><p>${assignments.length} poste${assignments.length>1?'s':''} attribué${assignments.length>1?'s':''}</p></div><button id="missionsClose" aria-label="Fermer">×</button></header><div class="mission-dialog-list">${assignments.map(a=>{const p=s.posts.find(p=>p.id===a.postId);if(!p)return '';return `<article class="org-mission"><header><span class="mission-post-number">${esc(p.number||'—')}</span><div><small>POSTE BÉNÉVOLE</small><h3>${esc(p.name)}</h3></div></header><div class="mission-meta"><span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>${esc(publicDateLabel(a.date||p.date))}</span><span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${esc(assignmentHours(a))}</span></div><p class="mission-instructions">${esc(a.instructions||p.instructions||'Les consignes seront communiquées prochainement.')}</p><div class="mission-actions"><button data-mission-map="${esc(p.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12Z"/><circle cx="12" cy="9" r="2"/></svg>Voir sur la carte</button>${links(p)}</div></article>`;}).join('')}</div><footer class="mission-dialog-footer"><span>Besoin d’aide ?</span><p>Utilisez le lien personnel transmis par l’organisation pour poser une question.</p></footer></div>`;publicDialog.showModal();byId('missionsClose').onclick=()=>publicDialog.close();publicDialog.onclick=e=>{const b=e.target.closest('[data-mission-map]');if(!b)return;const post=s.posts.find(p=>p.id===b.dataset.missionMap);if(!post)return;document.activeElement?.blur();publicDialog.close();requestAnimationFrame(()=>showPoint(post,'posts'));};}
  byId('publicVolunteerSearch').oninput=finder;
  async function personalMessages(token){try{const data=await repo.conversation(token);publicDialog.innerHTML=`<h2>Messagerie · ${esc(label(data.volunteer))}</h2>${data.messages.map(m=>`<article><h3>${esc(data.posts.find(p=>p.id===m.postId)?.name||'Poste')} · ${esc(m.status)}</h3>${m.entries.map(x=>`<p><b>${x.author==='admin'?'Organisation':'Vous'}</b> : ${esc(x.text)}</p>`).join('')}</article>`).join('')}<form id="personalMessageForm"><label>Poste<select name="postId" required>${data.posts.map(p=>`<option value="${esc(p.id)}">${esc(p.number)} · ${esc(p.name)}</option>`).join('')}</select></label><label>Votre question<textarea name="text" required maxlength="4000"></textarea></label><button>Envoyer</button></form><p id="personalMessageError" role="alert"></p><button id="personalReload">Actualiser</button><button id="personalClose">Fermer</button>`;if(!publicDialog.open)publicDialog.showModal();byId('personalClose').onclick=()=>publicDialog.close();byId('personalReload').onclick=()=>personalMessages(token);byId('personalMessageForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{await repo.send(token,f.get('postId'),f.get('text'));await personalMessages(token);}catch(e){byId('personalMessageError').textContent=e.message;}};}catch(e){publicDialog.innerHTML=`<h2>Messagerie</h2><p>${esc(e.message)}</p><button id="personalClose">Fermer</button>`;publicDialog.showModal();byId('personalClose').onclick=()=>publicDialog.close();}}
  map.on('click',async e=>{if(!picking&&!parcelMode&&!mapDetail.hidden){mapDetail.hidden=true;document.querySelector('.map-stage').classList.remove('has-map-detail');}if(picking?.kind==='point'){const form=byId('entityForm');form.elements.lat.value=e.lngLat.lat.toFixed(7);form.elements.lng.value=e.lngLat.lng.toFixed(7);cancelPick();open();dialog.showModal();return;}
    if(picking?.kind==='polygon'){picking.points.push([e.lngLat.lng,e.lngLat.lat]);const points=picking.points;source('org-draft',{type:'FeatureCollection',features:points.length>1?[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:points}}]:[]});if(!map.getLayer('org-draft-line'))map.addLayer({id:'org-draft-line',type:'line',source:'org-draft',paint:{'line-color':'#ed762e','line-width':4}});return;}
    if(!parcelMode||!repo.admin)return;if(map.queryRenderedFeatures(e.point,{layers:['org-parcels-fill']}).length)return;
    const capturedEdition=editionId;try{const url=new URL(state.settings.parcelApi);url.searchParams.set('geom',JSON.stringify({type:'Point',coordinates:[e.lngLat.lng,e.lngLat.lat]}));const response=await fetch(url,{signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('Service cadastral indisponible. Vous pouvez dessiner une parcelle.');const data=await response.json(),f=data.features?.[0];if(editionId!==capturedEdition||!parcelMode)return;if(!f)throw Error('Aucune parcelle trouvée ici.');const reference=f.properties.id||`${f.properties.code_insee}-${f.properties.section}-${f.properties.numero}`,existing=rows('parcels').find(p=>p.cadastralId===reference);parcelMode=false;byId('parcelPick').textContent='Associer une parcelle';open('parcels');edit('parcels',existing||{name:reference,cadastralId:reference,geometry:f.geometry});}catch(e){open('parcels');status(e.message,true);}});
  if(repo.admin){byId('cadastreToggle').onclick=()=>{try{if(!map.getSource('org-cadastre')){map.addSource('org-cadastre',{type:'raster',tiles:[state.settings.cadastreUrl],tileSize:256,maxzoom:20,attribution:'© IGN / DGFiP · Parcellaire Express PCI · Licence Ouverte Etalab'});map.addLayer({id:'org-cadastre',type:'raster',source:'org-cadastre',paint:{'raster-opacity':.72}});}else map.setLayoutProperty('org-cadastre','visibility',map.getLayoutProperty('org-cadastre','visibility')==='none'?'visible':'none');byId('cadastreToggle').textContent=map.getLayoutProperty('org-cadastre','visibility')==='none'?'Afficher le cadastre':'Masquer le cadastre';}catch(e){open('parcels');status(e.message,true);}};
    byId('parcelPick').onclick=()=>{if(!state.owners.length){open('owners');status('Créez une fiche propriétaire avant d’associer une parcelle.');return;}parcelMode=!parcelMode;byId('parcelPick').textContent=parcelMode?'Annuler la sélection':'Associer une parcelle';close();};
    legacy=initLegacy({initialState:legacyState(state,editionId),onSave:raw=>{const next=acceptLegacy(state,raw,editionId);commit(next).catch(e=>{legacy?.replaceState(legacyState(state,editionId));status(e.message,true);alert(`Modification terrain non enregistrée : ${e.message}`);});}});
    // Retain the proven terrain tools; organization forms own normalized records.
    document.querySelectorAll('.manager-tab').forEach(b=>b.hidden=b.dataset.tab!=='signs');document.querySelectorAll('.manager-pane').forEach(p=>p.classList.toggle('active',p.dataset.pane==='signs'));byId('aidForm').closest('details').hidden=true;
    byId('managerDrawer').querySelector('h2').textContent='Outils terrain';byId('managerButton').replaceWith(byId('managerButton').cloneNode(true));byId('managerButton').onclick=()=>open();
  }
  // Remove the legacy season listener; this select now uses edition IDs and years.
  byId('editionSelect').replaceWith(byId('editionSelect').cloneNode(true));
  byId('publicVolunteerSearch').replaceWith(byId('publicVolunteerSearch').cloneNode(true));byId('publicVolunteerSearch').oninput=finder;
  updateEditionOptions();byId('editionSelect').onchange=e=>selectEdition(e.target.value);
  for(const id of ['staffToggle','ownersToggle','aidToggle','photographersToggle','mapPointsToggle'])byId(id)?.addEventListener('change',renderMap);
  if(byId('routeSwitcher'))byId('routeSwitcher').onclick=e=>{const button=e.target.closest('[data-course-id]');if(!button)return;const selected=ref('courses',button.dataset.courseId);if(!selected||selected.editionId!==editionId)return;visibility.set(selected.id,!isVisible(selected));updateCourseOptions();renderMap();focusVisibleCourses().catch(error=>status(error.message,true));};
  selectEdition(editionId,false);
  const token=personalToken||new URLSearchParams(location.hash.slice(1)).get('message');if(token){history.replaceState(null,'',location.pathname+location.search);personalMessages(token);}
  if(repo.admin&&!params.has('map'))open('dashboard');
  return {boardLines:()=>boardLines,kilometers:()=>badges,starts:()=>starts,flightStops:()=>flightStops,courseSegments:async id=>traceSegments(await getTrace(ref('courses',id))),visibleCourses:()=>rows('courses').filter(isVisible),courseCoordinates:async id=>traceCoords(await getTrace(ref('courses',id))),fitCourses:focusVisibleCourses,getState:()=>legacyState(state,editionId),getEdition:()=>edition(),open,showPost:post=>showPoint(post,'posts'),setVolunteersVisible:()=>renderMap(),refreshMap:renderMap,dispose(){setOrganizerVisible(false);organizerView?.unmount();organizationView?.unmount();liveMarkers.forEach(marker=>marker.remove());profileMarker?.remove();for(const element of [root,referenceHost,navigationHost,dialog,publicDialog,profileBox,mapTools,mapDetail,liveTrafficPanel])element.remove();}};
}
