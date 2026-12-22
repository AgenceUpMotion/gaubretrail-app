import { clearChangedAttendance } from './race-state.mjs';
import { associationPath, currentAssociation } from './association.mjs';
import { migrate, validate } from '../domain.js';
import { createStateStore } from './state-store.mjs';
import { rememberedVolunteerAssociations, volunteerDevice, volunteerSession } from '../features/portal/volunteer-pwa.mjs';

async function fetchJson(url, options = {}) {
  const response = await fetch(url, { cache: 'no-store', ...options });
  let data;
  try { data = await response.json(); }
  catch { throw Object.assign(Error('Le serveur a renvoyé une réponse invalide. Vérifiez que l’application Node.js est démarrée.'), { status: response.status }); }
  if (!response.ok) throw Object.assign(Error(data.error || `Serveur indisponible (${response.status})`), { status: response.status });
  return data;
}

export async function openRepository() {
  let association = currentAssociation();
  const params = new URLSearchParams(location.search);
  const requested = params.has('admin');
  const volunteerLaunch = !requested && params.has('benevole');
  const incoming=new URLSearchParams(location.hash.slice(1)).get('mission');
  const explicitDefault = !association && params.get('profil') === 'principal';
  if(volunteerLaunch && params.get('benevole')==='1' && !incoming && !association && !explicitDefault){
    const associations=rememberedVolunteerAssociations();
    if(associations.length>1)return {volunteerStart:true,associations};
    if(associations.length===1)association=associations[0];
  }
  const json = (path, options) => fetchJson(associationPath(path, association), options);
  const device=volunteerDevice(association),tab=volunteerSession(association);
  const token=incoming||(volunteerLaunch?(tab.token()||device.token()):null);
  // An installed copy may start with its own storage or after the 24-hour copy expired.
  if(volunteerLaunch && params.get('benevole')==='1' && !token)return {volunteerStart:true};
  if(token){
    if(incoming && device.token()!==incoming)device.clear();
    tab.save(token);
    // Keep the secret out of the address bar if browser storage is available.
    if(tab.token()===token||device.token()===token)history.replaceState(null,'',associationPath(explicitDefault?'/?benevole=1&profil=principal':'/?benevole=1',association));
    const authorization = { Authorization: 'Bearer ' + token };
    const position=(data,stop=false)=>json('./api/my-mission/position',{
      method:stop?'DELETE':'POST',headers:{...authorization,'Content-Type':'application/json'},
      ...(stop?{}:{body:JSON.stringify(data)}),
    });
    return {
      remember: record=>device.save(token,record),
      remembered:()=>device.token()===token,
      forget:()=>device.clear(),
      endSession:()=>tab.clear(),
      expire:()=>{device.clear();tab.clear();},
      personal: async data=>{
        try{
          const result=await json('./api/my-mission',data?{method:'POST',headers:{...authorization,'Content-Type':'application/json'},body:JSON.stringify(data)}:{headers:authorization});
          if(device.token()===token){try{device.save(token,result);}catch{device.clear();}}
          return result;
        }catch(e){
          if([401,403,404].includes(e.status)){device.clear();tab.clear();}
          const cached=!data&&!e.status&&device.token()===token&&device.record();
          if(cached)return {...cached,offline:true};
          throw e;
        }
      },
      position, stopPosition:()=>position(null,true),
      personalMap: (editionId, signal) => json(`./api/my-mission/map?${new URLSearchParams({ editionId })}`, { headers: authorization, signal }),
    };
  }
  const session = await json('./api/session');
  if(session.activation) return {activation:true,activate:data=>json('./api/activate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})};
  // Never fall back to browser-only administration if the server fails.
  const admin = requested && session.admin === true;
  const endpoint = admin ? './api/state' : './api/public';
  const initial = await json(endpoint);
  let revision = initial.revision;
  const seed = structuredClone(initial.state);
  const store = createStateStore(initial.state, async next => {
    if (!admin) throw Error('Accès administrateur nécessaire.');
    if (session.user?.role==='viewer') throw Error('Accès en lecture seule.');
    clearChangedAttendance(store.getSnapshot(), next);
    validate(next);
    const result = await json('./api/state', {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(revision) },
      body: JSON.stringify(next),
    });
    revision = result.revision;
  });
  const request = (path, method = 'GET', data) => json(`./api/${path}`, {
    method,
    ...(data !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  });
  return {
    admin, association, independent:session.independent===true, remote: true, requested, configured: session.configured,
    user: session.user, capabilities: session.capabilities || [], store,
    get state() { return store.getSnapshot(); },
    get revision() { return revision; },
    request,
    async login(password, username) { await request('login', 'POST', { password, username }); location.reload(); },
    save: store.save,
    reload: () => store.reload(async () => {
      const result = await json(endpoint);
      revision = result.revision;
      return result.state;
    }),
    migrate: raw => migrate(raw, seed),
    courseTemplates: season => seed.courses.filter(course => course.editionId === seed.editions.find(edition => edition.season === season)?.id),
    conversation: token => json('./api/conversations', { headers: { Authorization: `Bearer ${token}` } }),
    send: (token, postId, text) => json('./api/conversations', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ postId, text }) }),
    invitation: (volunteerId, editionId) => request('invitations', 'POST', { volunteerId, editionId }),
  };
}
