import {openRepository} from './repository.js';

import {createMapHost} from './map-host.js';
import {applyBranding,applySeasonTheme} from './theme.js';
import {mountPortal} from './features/portal/mount';
import {preferredEdition} from './features/portal/PublicPortal';
const $=id=>document.getElementById(id);
export async function startPortal({loadMap=()=>import('./app.js')}={}){
 const repo=await openRepository(),params=new URLSearchParams(location.search),portal=$('portal'),host=createMapHost();let organization=null,mapModule=null,mapTask=null,unmountPublic=null;
 if(repo.personal)return {repo,dispose:mountPortal(portal,{repo})};
 if(repo.activation){
   const token=new URLSearchParams(location.hash.slice(1)).get('activation');
   history.replaceState(null,'',location.pathname);
   const dispose=mountPortal(portal,{repo,token,activate:repo.activate});
   return {repo,dispose};
 }
 if(repo.independent)document.body.dataset.independentClub='true';
 const rememberedEdition=repo.state.editions.find(e=>e.id===preferredEdition(repo.state,params.get('edition'),localStorage.getItem('gaubretrail-edition')));localStorage.setItem('gaubretrail-edition',rememberedEdition.id);applySeasonTheme(rememberedEdition.season);applyBranding(repo.state.settings);
 const personalToken=new URLSearchParams(location.hash.slice(1)).get('message');if(personalToken)history.replaceState(null,'',location.pathname+location.search);
 const bootOrganization=async()=>{if(organization)return organization;const [{initOrganization},{initManagement}]=await Promise.all([import('./organization.js'),import('./management.js')]);organization=await initOrganization({repository:repo,map:host.map,maplibregl:host.maplibregl,personalToken,onMapRequested:()=>showMap(),onEditionChange:()=>{if(mapModule&&organization)mapModule.connectOrganization(organization);},initLegacy:options=>initManagement({map:host.map,maplibregl:host.maplibregl,...options})});return organization;};
 async function showMap(){portal.hidden=true;document.body.classList.remove('portal-view');if(mapTask){try{await mapTask;mapModule?.map.resize();}catch{}return;}
  const notice=document.createElement('div');notice.id='mapLoadNotice';notice.className='map-load-notice';notice.setAttribute('role','status');notice.textContent='Chargement de la carte 3D…';document.body.append(notice);
  mapTask=(async()=>{await bootOrganization();let timeout;try{const module=await Promise.race([(async()=>{const m=await loadMap();await m.ready;return m;})(),new Promise((_,reject)=>timeout=setTimeout(()=>reject(Error('Chargement trop long.')),25000))]);mapModule=module;module.connectOrganization(organization);host.attach(module.map,module.maplibregl);await organization.refreshMap();module.map.resize();await organization.fitCourses();notice.remove();}finally{clearTimeout(timeout);}})();
  try{await mapTask;}catch(e){mapTask=null;notice.textContent=`La carte ne peut pas être chargée : ${e.message} `;const back=document.createElement('button');back.id='mapLoadBack';back.textContent='Revenir à l’accueil';notice.append(back);back.onclick=()=>{notice.remove();if(repo.admin)organization?.open();else {portal.hidden=false;document.body.classList.add('portal-view');}};console.warn('Carte indisponible',e);}
 }
 if(repo.admin){portal.hidden=true;document.body.classList.remove('portal-view');await bootOrganization();if(params.has('map'))await showMap();}
 else{portal.hidden=false;document.body.classList.add('portal-view');unmountPublic=mountPortal(portal,{repo,onMap:showMap,onPost:async post=>{await showMap();organization?.showPost(post);}});if(personalToken)await bootOrganization();if(!repo.requested&&(params.has('map')||params.has('route')))await showMap();}
 return {repo,showMap,dispose(){unmountPublic?.();organization?.dispose?.();host.dispose();if(mapModule?.dispose)mapModule.dispose();else mapModule?.map?.remove();}};
}
