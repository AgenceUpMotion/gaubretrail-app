import {kilometerFeatures,courseColor,traceSegments} from './map/kilometers.mjs';
import {iconSvg} from './lib/ui-icons.mjs';
import {applyTerrainOptions} from './map/terrain-controls.mjs';
import {OVERVIEW_LABEL} from './lib/organization-pages.mjs';
import { eventName } from './lib/event-name.mjs';
import {mountOrganizer,mountOrganizationView,mountCourseSheet,organizationViews,overviewViewNames} from './features/organization/mount';
import {globalCollections as globalKeys,postTypes,inferPostType,equipmentGroups,equipmentGroup as inferEquipmentGroup,ownerFields} from './features/organization/page-model.mjs';
import {fetchCourseTrace} from './features/race/model.mjs';
import {openRepository} from './repository.js';
import {uid,scoped,label,normalize,coordinates,coverage,conflicts,legacyState,acceptLegacy,profile,validate,estimatePresence,routePosition,clockMinutes,durationMinutes,formatClock,runnerPassageAt,runnerProgressAt,coordinateAtProgress} from './domain.js';
import {applyBranding,applySeasonTheme} from './theme.js';
import {ensureOperationalLayers,operationalFeatureCollections,setOperationalData} from './map/operational-layers.js';
import {POST_STATUS,postMarkerUrl} from './map/post-markers.mjs';
import {createLiveMarkerElement,liveRunnerPairAt,toggleLiveMarkerDetails} from './map/live-markers.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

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
const ownerAgreementLabels=ownerFields.agreementStatus[1];
const ownerThankedLabels=ownerFields.thankedStatus[1];
const ownerRoleLabels=ownerFields.landRole[1];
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
  let tab='dashboard',routeLayers=[],liveMarkers=[],legacy=null,editing=null,picking=null,parcelMode=false,profileMarker=null,liveTime=null,liveCourseId='';
  const traces=new Map(),visibility=new Map(),scheduleEstimates=new Map(),scheduleLoads=new Map();let busy=false,courseFocusGeneration=0;let organizationView=null,courseSheetView=null,volunteerCreateRequest=0;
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
  root.innerHTML=`<div class="org-shell"><main class="org-main">${repo.admin&&!repo.remote?'<aside class="org-notice local-storage-notice">Mode local · Vos modifications restent dans ce navigateur. <button id="localBackup">Sauvegarder / publier</button></aside>':''}<div id="orgPageHeading" class="reference-page-heading"><div></div><div id="orgPageActions"></div></div><div id="orgStatus" role="status"></div><div id="orgContent"></div></main></div>`;
  const heading=root.querySelector('#orgPageHeading');
  const [headingText,headingActions]=heading.children;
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
    if(changed){courseSheetView?.unmount();courseSheetView=null;dialog.close();}
    tab=nextTab;
    setOrganizerVisible(true);
    render();
    if(changed){root.querySelector('.org-main').scrollTop=0;referenceHost.scrollTop=0;}
  }
  function navigate(destination,postId){
    if(['matching','analysis'].includes(destination)&&repo.user?.role==='viewer')return;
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
    applyBranding(state.settings);
    root.dataset.view=tab;
    heading.hidden=overviewViewNames.includes(tab);
    renderShell();
    if(overviewViewNames.includes(tab))return;
    organizationView ||= mountOrganizationView(byId('orgContent'),headingText);
    organizationView.render({view:tab,title:currentPageTitle(),repo,state,editionId,forms,api:pageApi(),headingActions,onSave:commit,onNavigate:navigate,onMap:close,onReload:reloadOrganization,onCreate:createEntity});
  }
  function pageApi(){
    return {
      edit,save:commit,mutate,getState:()=>state,dialog,loadTrace:getTrace,isVisible,
      closeMap:close,drawParcel,importTrace,applySchedules:applyEstimatedSchedules,
      estimate:id=>scheduleEstimates.get(id),refreshEstimates:refreshPostEstimates,
      courseSheet:(course,canEdit)=>{
        courseSheetView?.unmount();
        courseSheetView=mountCourseSheet(dialog,{course,canEdit,api:pageApi()});
      },
      map:async(item,key)=>{await close();if(key==='courses')await focusCourse(item);else showPoint(item,key,key==='posts'?16:undefined);},
      profile:async course=>{await close();await showProfile(course);},
      toggleVisible:async(item,key)=>{
        const nextVisibility=key==='courses'?!isVisible(item):item.visible===false;
        const previous=visibility.get(item.id);
        if(key==='courses')visibility.delete(item.id);
        try{await mutate(next=>{next[key].find(value=>value.id===item.id).visible=nextVisibility;});}
        catch(error){if(key==='courses'&&previous!==undefined)visibility.set(item.id,previous);throw error;}
      },
      deleteField:async(item,key)=>{
        if(key==='courses'&&['posts','aidStations','mapElements'].some(collection=>state[collection].some(point=>point.courseIds?.includes(item.id))))throw Error('Retirez d’abord ce parcours des postes et points qui lui sont liés.');
        if(!confirm(`Supprimer définitivement « ${item.name} » ?`))return false;
        await mutate(next=>{next[key]=next[key].filter(value=>value.id!==item.id);});return true;
      },
      summerMissing:()=>editionId==='summer-2026'&&summer2026PostTemplate.some(post=>!state.posts.some(existing=>existing.id===post.id||(existing.editionId===post.editionId&&String(existing.number)===String(post.number)))),
      loadSummerPosts:()=>mutate(next=>{const missing=summer2026PostTemplate.filter(post=>!next.posts.some(existing=>existing.id===post.id||(existing.editionId===post.editionId&&String(existing.number)===String(post.number))));next.posts.push(...structuredClone(missing));}),
      operations:()=>legacy?.getState()?.editions?.[edition().season]||{signs:[],brushZones:[],markingSections:[]},
      manageTerrain:()=>legacy?.open('signs'),
      focusOperation:async(kind,id)=>{await close();legacy?.focusOperation(kind,id);},
      operation:(kind,id,action)=>legacy?.actionOperation(kind,id,action),
      getLive:()=>({time:liveTime,courseId:liveCourseId}),
      setLive:(time,id)=>{liveTime=time;liveCourseId=id;renderMap();},
      showLeaders:async courses=>{for(const course of courses)visibility.set(course.id,true);await close();await renderMap();await focusVisibleCourses();},
    };
  }
  function createEntity(key){
    if(key==='volunteers'){volunteerCreateRequest++;open(key);}
    else {open(key);edit(key);}
  }
  const volunteerSortName=volunteer=>`${volunteer.lastName||''} ${volunteer.firstName||''}`;
  function rowName(key,record){return key==='posts'?`Poste ${record.number} · ${record.name}`:key==='equipment'?(record.name||name('equipmentTypes',record.typeId)):label(record);}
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

  function edit(key,record={}){courseSheetView?.unmount();courseSheetView=null;editing={key,record:structuredClone(record),editionId};const r={active:true,publicVisible:false,visible:true,quantity:1,availableQuantity:0,required:1,tables:0,chairs:0,orientation:0,color:'#16875f',volunteerLeadMinutes:15,volunteerTailMinutes:15,date:edition().date||'',...(key==='volunteers'?{editionIds:record.id?volunteerEditionIds(record):[editionId]}:{}),...(key==='posts'?{postType:record.postType||inferPostType(record)}:{}),...(key==='equipmentTypes'?{equipmentGroup:record.equipmentGroup||inferEquipmentGroup(record)}:{}),...record};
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
  function refreshPostEstimates(){const pending=rows('posts').filter(post=>!scheduleEstimates.has(post.id)&&!scheduleLoads.has(post.id)).map(estimatePostSchedule);if(pending.length)Promise.allSettled(pending).then(()=>{if(tab==='posts'&&!root.hidden)render();});}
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
  return {boardLines:()=>boardLines,kilometers:()=>badges,starts:()=>starts,flightStops:()=>flightStops,courseSegments:async id=>traceSegments(await getTrace(ref('courses',id))),visibleCourses:()=>rows('courses').filter(isVisible),courseCoordinates:async id=>traceCoords(await getTrace(ref('courses',id))),fitCourses:focusVisibleCourses,getState:()=>legacyState(state,editionId),getEdition:()=>edition(),open,showPost:post=>showPoint(post,'posts'),setVolunteersVisible:()=>renderMap(),refreshMap:renderMap,dispose(){setOrganizerVisible(false);organizerView?.unmount();organizationView?.unmount();courseSheetView?.unmount();liveMarkers.forEach(marker=>marker.remove());profileMarker?.remove();for(const element of [root,referenceHost,navigationHost,dialog,publicDialog,profileBox,mapTools,mapDetail,liveTrafficPanel])element.remove();}};
}
