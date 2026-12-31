import assert from 'node:assert/strict';
import { createApi } from '../server/api.mjs';
import { createStorage } from '../server/state-storage.mjs';
import { hashPassword } from '../server/passwords.mjs';
import { seedState, testTrace } from './helpers.mjs';
import { makeController } from '../mobile/src/controller.js';
import { createTracker } from '../mobile/src/tracker.js';
import { configuredOrigin, request } from '../mobile/src/api.js';

// The only simulated boundaries are the clock, the phone services and the
// transport. Both clients use the actual API handler and one isolated SQLite DB.
export async function phoneAndPC(t, os = 'ios') {
  const state = seedState(), editionId = state.editions[0].id;
  state.courses = [{ id:'loop', editionId, name:'Trail', distance:5, color:'#147C67', geojson:testTrace() }];
  state.posts = [{ id:'a', number:'7', name:'Pont', editionId, required:1, lat:45.01, lng:1.01, courseIds:['loop'] },
    { id:'b', number:'8', name:'Parc', editionId, required:1, lat:45.08, lng:1.08, courseIds:[] }];
  state.volunteers = ['v','w'].map(id => ({ id, firstName:id === 'v' ? 'Camille' : 'Robin',
    lastName:'Test', active:true, editionIds:[editionId] }));
  state.assignments = ['a','b'].map((postId, i) => ({ id:postId, postId, volunteerId:i ? 'w':'v',
    editionId, date:'2027-06-13', start:'07:30', end:'10:00' }));
  state.aidStations = [];
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const db = createStorage(':memory:', state);
  t.after(() => db.close());
  const origin = new URL(configuredOrigin).origin;
  const {token} = db.createVolunteerLink('v', editionId);
  const password = 'isolated-test-only';
  const handle = createApi({ storage:() => db, env:{ NODE_ENV:'production', GAUBRE_APP_ORIGIN:origin,
    GAUBRE_ADMIN_USERNAME:'pc-test', GAUBRE_ADMIN_PASSWORD_HASH:await hashPassword(password) } });
  const calls = [];
  const phone = { online:true, foreground:true, background:true, running:false, initial:true, raw:null };
  const path = 'volunteer-positions?editionId=' + encodeURIComponent(editionId);
  function api(route, opts) {
    return handle(new Request(origin + '/api/' + route, opts), route.split('?')[0]);
  }
  const login = await api('login', {method:'POST', headers:{Origin:origin, 'Content-Type':'application/json'},
    body:JSON.stringify({username:'pc-test', password})});
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const repo = { async request(route) {
    const response = await api(route, { headers:{Cookie:cookie} });
    assert.equal(response.status, 200);
    return response.json();
  } };
  const pc = async () => (await repo.request(path)).positions;
  const anonymous = () => api(path, { headers:{Authorization:'Bearer ' + token} });
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const dest = new URL(url);
    assert.equal(dest.origin, origin);
    assert.equal(opts.headers.Authorization, 'Bearer ' + token);
    assert.equal(opts.credentials, 'omit');
    const route = dest.pathname.slice('/api/'.length) + dest.search;
    calls.push({route, method:opts.method});
    if (!phone.online) throw TypeError('no network');
    if (phone.delayRead && route === 'my-mission') await phone.delayRead;
    const response = await api(route, opts);
    if (phone.loseReceipt && opts.method === 'POST') throw TypeError('response lost');
    return response;
  });

  function fix(latitude=45.013, longitude=1.014, timestamp=now, accuracy=8) {
    return { timestamp, coords:{latitude, longitude, accuracy} };
  }
  let task;
  const platform = {
    Platform:{OS:os, Version:35}, forgetCopy:async () => {},
    PermissionsAndroid:{ PERMISSIONS:{POST_NOTIFICATIONS:'notify'}, RESULTS:{GRANTED:'yes'},
      request:async () => phone.notification || 'yes' },
    SecureStore:{
      getItemAsync:async () => phone.raw,
      setItemAsync:async (_, value) => { phone.raw=value; },
      deleteItemAsync:async () => { phone.raw=null; },
    },
    TaskManager:{ isAvailableAsync:async () => true, defineTask:(key, fn) => { task=fn; } },
    Location:{
      Accuracy:{High:4}, ActivityType:{Other:1},
      requestForegroundPermissionsAsync:async () => ({ granted:phone.foreground }),
      requestBackgroundPermissionsAsync:async () => ({ granted:phone.background }),
      getBackgroundPermissionsAsync:async () => ({ granted:phone.background }),
      hasServicesEnabledAsync:async () => true, isBackgroundLocationAvailableAsync:async () => true,
      getCurrentPositionAsync:async () => {
        if (!phone.initial) throw Error('unavailable');
        return fix();
      },
      hasStartedLocationUpdatesAsync:async () => phone.running,
      stopLocationUpdatesAsync:async () => { phone.running=false; },
      startLocationUpdatesAsync:async (_, options) => { phone.running=true; phone.options=options; },
    },
  };
  const device = { ...createTracker(platform),
    read:s => request(s,'my-mission'), map:(s,editionId) => request(s,'my-mission/map','GET',{editionId}),
    saveCopy:async () => false, loadCopy:async () => null };
  const ctrl = makeController(device);
  await ctrl.boot();
  assert.ok(await ctrl.connect(origin + '/#mission=' + token), ctrl.get().error);
  // A task event is also a barrier for the immediate foreground fix.
  const push = async (...locations) => {
    await task({ data:{locations} });
    await ctrl.tick();
  };
  return { ctrl, device, phone, calls, pc, repo, anonymous, editionId, fix, push,
    advance:ms => { now += ms; }, revoke:() => db.revokeVolunteerLinks('v',editionId) };
}
