import {mountCourseBoard} from './map/course-board.mjs';
import {mountKilometers} from './map/kilometers.mjs';
import {initialQuality,illustrate,installContours} from './map/relief.mjs';
import {mountFlight} from './map/flight.mjs';
import {loadBaseStyle} from './map/base-style.mjs';
import * as maplibregl from 'maplibre-gl';
import {createLandscapeLayer,fetchLandscape,fallbackLandscape,vectorLandscape} from './landscape.js';
import {applySeasonTheme} from './theme.js';
import {createEventVillage3D,installEventVillage,setEventVillageVisibility} from './map/event-village.js';



const baseStyle = await loadBaseStyle();
// Next/Turbopack renames the main bundle. Without this explicit URL, MapLibre
// requests a non-existent worker chunk and Next answers with its HTML 404 page.
maplibregl.setWorkerUrl(new URL('/maplibre-gl-worker.mjs', location.origin).href);
window.__maplibreWorkerUrl=maplibregl.getWorkerUrl();
const SATELLITE_TILES = 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image%2Fjpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';
const EVENT_CENTER = [-1.0715847, 46.9452378];
const FINISH_CENTER = [-1.07138875, 46.9449726];
const CASTLE = [-1.0720354, 46.9452262];
const EVENT_VILLAGE_3D = createEventVillage3D(CASTLE, FINISH_CENTER);
const LANDEBAUDIERE_HALL = [-1.0711116, 46.9462587];
const LANDEBAUDIERE_PARKING = [-1.0721457, 46.9464085];
const COURSE_BOUNDS = [[-1.0995306, 46.9117739], [-0.9960511, 46.9708749]];
const localVenue = !document.body.dataset.independentClub;
const terrainToggle = document.getElementById('terrainToggle');
const map = new maplibregl.Map({
  container:'map',
  style:baseStyle,
  center:localVenue?EVENT_CENTER:[2.35,46.6],
  zoom:localVenue?13.2:5,
  pitch:terrainToggle.disabled?0:62,
  bearing:-28,
  maxPitch:terrainToggle.disabled?0:75,
  maxZoom:19,
  antialias:true,
  hash:true
});
window.__gaubretrailMap=map;

map.on('error', event => {
  const message=event?.error?.message||event?.message;
  if(message)console.warn('Ressource cartographique indisponible :',message);
});

map.addControl(new maplibregl.NavigationControl({visualizePitch:true}), 'bottom-right');
map.addControl(new maplibregl.FullscreenControl(), 'bottom-right');
map.addControl(new maplibregl.ScaleControl({maxWidth:120, unit:'metric'}), 'bottom-left');

let disposeFlight,disposeBadges,organization,courseBoard;
const quality=document.getElementById('reliefQuality');
quality.value=quality.dataset.initialQuality=initialQuality(navigator);
let landscapeData,loading=false;
function refreshStarts(){landscapeLayer?.setStarts(organization?.starts()||[]);}
document.addEventListener('trail-courses',refreshStarts);
let terrainEnabled = terrainToggle.checked;
// The Vendée is naturally gentle: a stronger vertical scale keeps valleys and
// rises readable from the 3D camera without changing the underlying terrain.
let terrainExaggeration = 4;
let landscapeLayer = null;

let activeEdition = 'summer';
let eventVillageVisible = document.getElementById('eventToggle').checked;


let resolveReady,rejectReady;
export const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
export {map,maplibregl};
export function connectOrganization(org){
  disposeFlight?.();
  disposeBadges?.();
  courseBoard?.dispose();
  organization=org;
  if(localVenue)courseBoard=mountCourseBoard(map,org.boardLines,()=>closeMobileMapPanels(false),baseStyle.layers);
  disposeBadges=mountKilometers(map,org.kilometers,courseBoard?.paint);
  refreshStarts();
  applyEdition(org.getEdition().season,org.getEdition());
  disposeFlight=mountFlight(map,maplibregl,org);
}
export function raiseOperationalLayers(){
  for(const layer of map.getStyle().layers||[]){
    if(/^route-|^org-course-/.test(layer.id)){
      try{map.moveLayer(layer.id);}catch(_error){}
    }
  }
}
// Do not wait for every remote tile: the style is enough to install local routes.
map.once('style.load', async () => {
  try{
  // The base style ships with its own 3D buildings. Hide them before adding
  // our controlled Three.js / local layers, otherwise the same buildings stack.
  stylizeDiorama();
  addTerrain();
  map.setSky({'sky-color':'#75b9df','horizon-color':'#f9edcf','fog-color':'#c5dee4','horizon-fog-blend':0.48,'sky-horizon-blend':0.65,'fog-ground-blend':0.15});
  if(localVenue) {
    installContours(map,COURSE_BOUNDS,findFirstLabelLayer());
    await addSiteContext();
    installEventVillage(map,maplibregl,{castle:CASTLE,finish:FINISH_CENTER},findFirstLabelLayer());
    updateQuality();
  } else {
    document.getElementById('planButton').hidden=true;
    document.getElementById('landscapeStatus').textContent='Relief numérique et bâtiments du fond de carte.';
    document.querySelector('.panel-footer small').textContent='';
  }
  raiseOperationalLayers();
  resolveReady();
  console.info('Carte prête : style, relief et parcours initialisés.');
  }catch(error){rejectReady(error);}
});

function applyEdition(edition,details){
  activeEdition=edition;
  applySeasonTheme(edition);
  const routesPanel=document.querySelector('#editionRoutes,#summerRoutes');
  if(routesPanel)routesPanel.hidden=false;
  const editionHint=document.querySelector('#editionHint'),mapHeading=document.querySelector('#mapHeading'),routeTitle=document.querySelector('#routeTitle');
  if(editionHint)editionHint.textContent=edition==='winter'?'Parcours nocturnes de cette édition.':'Parcours estivaux.';
  if(mapHeading)mapHeading.textContent=edition==='winter'?'Édition hiver · nocturne':terrainToggle.disabled?'Les parcours':'Les parcours en relief';
  setEventVillageVisibility(map,eventVillageVisible&&edition==='summer');
  if(landscapeLayer)landscapeLayer.eventVisible=eventVillageVisible&&edition==='summer';
  if(landscapeLayer)map.triggerRepaint();
  if(details?.site&&editionHint)editionHint.textContent=details.site;
}

function updateQuality(){
  if(!localVenue||!map.getLayer('gaubre-hillshade'))return;
  if(landscapeLayer){map.removeLayer(landscapeLayer.id);landscapeLayer=null;}
  const status=document.getElementById('landscapeStatus');
  if(terrainToggle.disabled || quality.value==='eco'){
    status.textContent='Relief et aplats · décors 3D désactivés';
    return;
  }
  const data=landscapeData||fallbackLandscape();
  landscapeLayer=createLandscapeLayer(data,maplibregl,{castle:CASTLE,hall:LANDEBAUDIERE_HALL,parking:LANDEBAUDIERE_PARKING,village:EVENT_VILLAGE_3D},quality.value);
  landscapeLayer.eventVisible=eventVillageVisible&&activeEdition==='summer';
  landscapeLayer.treesVisible=document.querySelector('#treesToggle').checked;
  landscapeLayer.buildingsVisible=document.querySelector('#buildingsToggle').checked;
  map.addLayer(landscapeLayer,findFirstLabelLayer());
  refreshStarts();
  if(!landscapeData&&!loading){
    loading=true;
    loadLandscape().catch(error=>console.warn('Décor 3D indisponible',error));
  }else if(landscapeData){
    status.textContent=data.fallback?'Village · données OSM supplémentaires indisponibles':'Village et décors OSM · détails selon le zoom';
  }
}
quality.addEventListener('change',updateQuality);
const vectorSource=baseStyle.layers.find(l=>l['source-layer']==='landcover')?.source;
let vectorZoom=-1;
function sampleVectorSite(){
  if(!localVenue||quality.value==='eco'||!vectorSource||!map.getTerrain()||map.getZoom()<(map.getContainer().dataset.courseBoard?10.5:13.5))return;
  if(landscapeData&&!landscapeData.fallback&&!landscapeData.vector)return;
  if(!map.getBounds().contains(EVENT_CENTER))return;
  const zoom=Math.min(16,Math.floor(map.getZoom()));
  if(zoom<=vectorZoom)return;
  const data=vectorLandscape(map,vectorSource,EVENT_CENTER);
  if(!data.trees.length&&!data.buildings.length)return;
  vectorZoom=zoom;
  landscapeData=data;
  updateQuality();
}
map.on('idle',sampleVectorSite);

async function loadLandscape(){
  const status=document.querySelector('#landscapeStatus');
  if(status)status.textContent='Chargement des arbres et bâtiments 3D…';
  let data;
  try{
    const cached=JSON.parse(localStorage.getItem('gaubretrail-landscape-v6'));
    if(cached?.savedAt>Date.now()-7*86400000 && cached.data){data=cached.data;}
  }catch(_error){}
  try{
    if(!data){
      data=await fetchLandscape(COURSE_BOUNDS,EVENT_CENTER);
      if(data){
        try{localStorage.setItem('gaubretrail-landscape-v6',JSON.stringify({savedAt:Date.now(),data}));}catch(_error){}
      }
    }
  }catch(error){
    console.warn('Données paysagères OSM indisponibles, conservation du site cartographié localement.',error);
  }
  if(!data&&landscapeData?.vector)return;
  landscapeData=data||fallbackLandscape();
  if(window.__gaubretrailMap===map&&quality.value!=='eco')updateQuality();
}

async function addSiteContext(){
  try{const response=await fetch('./api/map-assets/site-context',{cache:'no-store'});if(!response.ok)return;const data=await response.json();map.addSource('site-context',{type:'geojson',data,attribution:'© OpenStreetMap contributors · ODbL 1.0'});
    map.addLayer({id:'site-surfaces',type:'fill',source:'site-context',filter:['all',['==',['geometry-type'],'Polygon'],['!=',['get','kind'],'building']],paint:{'fill-color':['match',['get','kind'],'parking','#aaa99e','water','#a6d8d1','wood','#89be85','#c4df99'],'fill-opacity':.9}},findFirstLabelLayer());
    map.addLayer({id:'site-roads',type:'line',source:'site-context',filter:['==',['get','kind'],'road'],paint:{'line-color':'#fff7e5','line-width':['interpolate',['linear'],['zoom'],14,2,19,12]}},findFirstLabelLayer());
    map.addLayer({id:'site-hedges',type:'line',source:'site-context',filter:['==',['get','kind'],'hedge'],paint:{'line-color':'#526c3f','line-width':3}},findFirstLabelLayer());
  }catch(e){console.warn('Contexte des Tourelles indisponible',e);}
}

function stylizeDiorama(){
  const layers=map.getStyle().layers || [];
  const paint=(id,property,value)=>{ try{ map.setPaintProperty(id,property,value); }catch(_err){} };
  for(const layer of layers){
    const id=layer.id.toLowerCase();
    if(layer.type==='background') paint(layer.id,'background-color','#dfe9d7');
    if(layer.type==='fill'){
      if(/water|ocean|lake|river/.test(id)){
        paint(layer.id,'fill-color','#a9d4df');
        paint(layer.id,'fill-opacity',0.94);
      }else if(/wood|forest/.test(id)){
        paint(layer.id,'fill-color','#71905f');
        paint(layer.id,'fill-opacity',0.72);
      }else if(/park|grass|meadow|farmland|landcover/.test(id)){
        paint(layer.id,'fill-color','#a8be82');
        paint(layer.id,'fill-opacity',0.68);
      }else if(/residential|industrial|landuse/.test(id)){
        paint(layer.id,'fill-color','#dfe5d4');
        paint(layer.id,'fill-opacity',0.76);
      }else if(/building/.test(id)){
        paint(layer.id,'fill-color','#d9b19d');
        paint(layer.id,'fill-outline-color','#c7947c');
      }
    }
    if(layer.type==='line'){
      if(/water|river|stream/.test(id)) paint(layer.id,'line-color','#85bccb');
      if(/road|street|highway|motorway|path/.test(id)){
        paint(layer.id,'line-color',/motorway|highway/.test(id)?'#fffaf0':'#f8f2e5');
        paint(layer.id,'line-opacity',0.96);
      }
    }
    if(localVenue)illustrate(layer,paint);
    if((localVenue || !document.getElementById('buildingsToggle').checked) && layer.type==='fill-extrusion' && /building/.test(id)){
      try{ map.setLayoutProperty(layer.id,'visibility','none'); }catch(_err){}
    }
    if(layer.type==='symbol' && localVenue){
      if(layer.paint?.['text-color']!==undefined) paint(layer.id,'text-color','#405448');
      if(layer.paint?.['text-halo-color']!==undefined) paint(layer.id,'text-halo-color','#f2f5eb');
      try{const current=map.getFilter(layer.id),withoutTown=['!=',['coalesce',['get','name:fr'],['get','name'],''],'La Gaubretière'];map.setFilter(layer.id,current?['all',current,withoutTown]:withoutTown);}catch(_err){}
    }
  }
}

function addTerrain(){
  if (!map.getSource('gaubre-terrain')) {
    map.addSource('gaubre-terrain', {
      type:'raster-dem',
      tiles:['https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'],
      encoding:'terrarium', tileSize:256, maxzoom:15,
      attribution:'Relief : <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen / sources altimétriques</a>',
    });
  }
  if(terrainEnabled)map.setTerrain({source:'gaubre-terrain', exaggeration:terrainExaggeration});
  map.addSource('trail-shadow',{type:'raster-dem',tiles:['https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'],encoding:'terrarium',tileSize:256,maxzoom:14});
  if (!map.getLayer('gaubre-hillshade')) {
    map.addLayer({
      id:'gaubre-hillshade', type:'hillshade', source:'trail-shadow',
      layout:{visibility:terrainEnabled?'visible':'none'},
      paint:{'hillshade-exaggeration':0.52,'hillshade-shadow-color':'#182016','hillshade-highlight-color':'#ffffff'}
    }, findFirstLabelLayer());
  }
}

function findFirstLabelLayer(){
  const layers = map.getStyle().layers || [];
  const l = layers.find(x=>x.type==='symbol' && x.layout && x.layout['text-field']);
  return l ? l.id : undefined;
}

function setSatelliteVisibility(visible){
  if(!map.getSource('ign-satellite')){
    map.addSource('ign-satellite',{type:'raster',tiles:[SATELLITE_TILES],scheme:'xyz',tileSize:256,minzoom:0,maxzoom:19,bounds:[-5.5,41,9.8,51.5],attribution:'© IGN · Orthophotographies'});
    map.addLayer({id:'ign-satellite',type:'raster',source:'ign-satellite',layout:{visibility:visible?'visible':'none'},paint:{'raster-opacity':1,'raster-fade-duration':150}},findFirstLabelLayer());
  }else map.setLayoutProperty('ign-satellite','visibility',visible?'visible':'none');
  for(const id of ['kelpost-contours','site-surfaces','site-roads','site-hedges']){
    if(map.getLayer(id))map.setLayoutProperty(id,'visibility',visible||(!terrainEnabled&&id==='kelpost-contours')?'none':'visible');
  }
  document.body.classList.toggle('satellite-view',visible);
}

// UI

document.querySelector('#satelliteToggle')?.addEventListener('change',e=>setSatelliteVisibility(e.target.checked));
document.querySelector('#eventToggle')?.addEventListener('change',e=>{eventVillageVisible=e.target.checked;setEventVillageVisibility(map,eventVillageVisible&&activeEdition==='summer');if(landscapeLayer){landscapeLayer.eventVisible=eventVillageVisible&&activeEdition==='summer';map.triggerRepaint();}});
document.querySelector('#treesToggle').addEventListener('change',e=>{if(landscapeLayer){landscapeLayer.treesVisible=e.target.checked;map.triggerRepaint();}});
document.querySelector('#buildingsToggle').addEventListener('change',e=>{if(landscapeLayer){landscapeLayer.buildingsVisible=e.target.checked;map.triggerRepaint();}else if(!localVenue){for(const layer of map.getStyle().layers)if(layer.type==='fill-extrusion'&&/building/.test(layer.id))map.setLayoutProperty(layer.id,'visibility',e.target.checked?'visible':'none');}});
terrainToggle.addEventListener('change',()=>{
  terrainExaggeration=Number(document.querySelector('#reliefScale').value);
  terrainEnabled=terrainToggle.checked;
  map.setMaxPitch(terrainToggle.disabled?0:75);
  if(!map.getSource('gaubre-terrain'))return;
  map.setTerrain(terrainEnabled?{source:'gaubre-terrain',exaggeration:terrainExaggeration}:null);
  if(map.getLayer('gaubre-hillshade'))map.setLayoutProperty('gaubre-hillshade','visibility',terrainEnabled?'visible':'none');
  if(map.getLayer('kelpost-contours'))map.setLayoutProperty('kelpost-contours','visibility',terrainEnabled&&!document.querySelector('#satelliteToggle').checked?'visible':'none');
  if(terrainToggle.disabled || (terrainEnabled&&!landscapeLayer))updateQuality();
  if(landscapeLayer)map.triggerRepaint();
});
const dlg=document.querySelector('#planDialog');
const planImage=dlg.querySelector('img');
const planError=dlg.querySelector('[role="status"]');
planImage.addEventListener('error',()=>{planImage.hidden=true;planError.hidden=false;});
document.querySelector('#planButton').addEventListener('click',()=>{
  planImage.hidden=false;planError.hidden=true;planImage.src='./api/map-assets/arrival-plan';dlg.showModal();
});
dlg.addEventListener('close',()=>planImage.removeAttribute('src'));
document.querySelector('#closePlan').addEventListener('click',()=>dlg.close());
const mapPanel=document.querySelector('#panel');
const mapSearch=document.querySelector('.volunteer-finder');
const mapScrim=document.querySelector('#mobileMapScrim');
const searchButton=document.querySelector('#mobileSearch');
const optionsButton=document.querySelector('#mobileOptions');
let mobileMapTrigger=null;
const updateMobileMapControls=()=>{
  const optionsOpen=!mapPanel.classList.contains('closed');
  const searchOpen=mapSearch.classList.contains('is-open');
  optionsButton.setAttribute('aria-expanded',String(optionsOpen));
  searchButton.setAttribute('aria-expanded',String(searchOpen));
  mapScrim.hidden=!optionsOpen&&!searchOpen;
};
const closeMobileMapPanels=(restoreFocus=true)=>{mapPanel.classList.add('closed');mapSearch.classList.remove('is-open');updateMobileMapControls();if(restoreFocus&&mobileMapTrigger&&matchMedia('(max-width: 800px)').matches)mobileMapTrigger.focus();mobileMapTrigger=null;};
const toggleMapOptions=()=>{const open=mapPanel.classList.contains('closed');closeMobileMapPanels(false);mapPanel.classList.toggle('closed',!open);if(open){mobileMapTrigger=optionsButton;document.querySelector('#closeMapOptions').focus();}updateMobileMapControls();};
document.querySelector('#menuButton').addEventListener('click',toggleMapOptions);
optionsButton.addEventListener('click',toggleMapOptions);
searchButton.addEventListener('click',()=>{const open=!mapSearch.classList.contains('is-open');closeMobileMapPanels(false);mapSearch.classList.toggle('is-open',open);if(open)mobileMapTrigger=searchButton;updateMobileMapControls();if(open)document.querySelector('#publicVolunteerSearch').focus();});
document.querySelector('#flyOpen').addEventListener('click',()=>{
  if(matchMedia('(max-width: 800px)').matches)closeMobileMapPanels(false);
});
document.querySelector('#mobileCourses').addEventListener('click',()=>{closeMobileMapPanels(false);document.querySelector('#coursePicker')?.click();});
document.querySelector('#closeMapOptions').addEventListener('click',closeMobileMapPanels);
document.querySelector('#closeMapSearch').addEventListener('click',closeMobileMapPanels);
mapScrim.addEventListener('click',closeMobileMapPanels);
document.querySelector('#publicVolunteerResults').addEventListener('click',event=>{if(event.target.closest('[data-missions]'))closeMobileMapPanels(false);});
const onMapEscape=event=>{if(event.key==='Escape'&&!mapScrim.hidden)closeMobileMapPanels();};document.addEventListener('keydown',onMapEscape);
updateMobileMapControls();

export function dispose(){document.removeEventListener('trail-courses',refreshStarts);disposeBadges?.();disposeFlight?.();courseBoard?.dispose();document.removeEventListener('keydown',onMapEscape);map.remove();if(window.__gaubretrailMap===map)delete window.__gaubretrailMap;}
