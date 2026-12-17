import { reconcileOperation } from './operation-conflict.mjs';
import { clearChangedAttendance } from './race-state.mjs';
import { migrate, validate } from '../domain.js';
import { createStateStore } from './state-store.mjs';
import { volunteerDevice } from '../features/portal/volunteer-pwa.mjs';

async function json(url, options = {}) {
  const response = await fetch(url, { cache: 'no-store', ...options });
  let data;
  try { data = await response.json(); }
  catch { throw Object.assign(Error('Le serveur a renvoyé une réponse invalide. Vérifiez que l’application Node.js est démarrée.'), { status: response.status }); }
  if (!response.ok) throw Object.assign(Error(data.error || `Serveur indisponible (${response.status})`), { status: response.status });
  return data;
}

export async function openRepository() {
  const requested = new URLSearchParams(location.search).has('admin');
  const incoming=new URLSearchParams(location.hash.slice(1)).get('mission');
  const device=volunteerDevice();
  const token=incoming||(new URLSearchParams(location.search).has('benevole')?device.token():null);
  if(token){
    if(incoming && device.token()!==incoming)device.clear();
    history.replaceState(null,'','/?benevole=1');
    const authorization = { Authorization: 'Bearer ' + token };
    const position=(data,stop=false)=>json('./api/my-mission/position',{
      method:stop?'DELETE':'POST',headers:{...authorization,'Content-Type':'application/json'},
      ...(stop?{}:{body:JSON.stringify(data)}),
    });
    return {
      remember: record=>device.save(token,record),
      remembered:()=>device.token()===token,
      forget:()=>{if(device.token()===token)device.clear();},
      personal: async (data, signal) => {
        // Only a read may fall back to a previously saved mission.
        const hasCopy = !data && device.token() === token;
        const timeout = hasCopy ? new AbortController() : null;
        const abortRead = () => timeout.abort();
        const timer = timeout && setTimeout(abortRead, 8000);
        if (timeout) signal?.addEventListener('abort', abortRead, { once: true });
        try {
          signal?.throwIfAborted();
          const result = await json('./api/my-mission', data
            ? {method:'POST', headers:{...authorization,'Content-Type':'application/json'}, body:JSON.stringify(data), signal}
            : {headers:authorization, signal:timeout?.signal ?? signal});
          signal?.throwIfAborted();
          if (device.token() === token) {
            try { device.save(token, result); } catch { device.clear(); }
          }
          return result;
        } catch (error) {
          if (signal?.aborted || device.token() !== token) throw error;
          if ([401,403,404].includes(error.status)) device.clear();
          const unavailable = !error.status || error.status === 408 || error.status >= 500;
          const cached = hasCopy && unavailable && device.record();
          if (cached) return {...cached, offline:true};
          throw error;
        } finally {
          clearTimeout(timer);
          if (timeout) signal?.removeEventListener('abort', abortRead);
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
  const persist = (next, expected) => json('./api/state', {
    method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(expected) },
    body: JSON.stringify(next),
  });
  const store = createStateStore(initial.state, async (next, operation) => {
    if (!admin) throw Error('Accès administrateur nécessaire.');
    clearChangedAttendance(store.getSnapshot(), next);
    validate(next);
    try {
      revision = (await persist(next, revision)).revision;
    } catch (error) {
      if (error.status !== 409 || !operation?.collection) throw error;
      const latest = await json(endpoint);
      const merged = reconcileOperation(store.getSnapshot(), next, latest.state, operation);
      if (!merged) throw error;
      validate(merged);
      // One conditional retry. Never advance the local revision after a failed save.
      revision = (await persist(merged, latest.revision)).revision;
      return { snapshot: merged };
    }
  });
  const request = (path, method = 'GET', data) => json(`./api/${path}`, {
    method,
    ...(data !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  });
  return {
    admin, independent:session.independent===true, remote: true, requested, configured: session.configured,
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
