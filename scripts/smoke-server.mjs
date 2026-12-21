import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { hashPassword } from '../server/passwords.mjs';

// Real Next production server, isolated database and throwaway credentials.
const socket = createServer();
socket.listen(0, '127.0.0.1');
await once(socket, 'listening');
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const directory = mkdtempSync(join(tmpdir(), 'gaubre-http-test-'));
const geometry = join(directory, 'geometry');
mkdirSync(join(geometry,'routes'),{recursive:true});
const trace={type:'FeatureCollection',features:[{type:'Feature',properties:{note:'private-smoke-trace'},geometry:{type:'LineString',coordinates:[[1.01,45.01,100],[1.02,45.02,150]]}}]};
writeFileSync(join(geometry,'routes','42.geojson'),JSON.stringify(trace));
writeFileSync(join(geometry,'sites.geojson'),JSON.stringify({type:'FeatureCollection',features:[]}));
writeFileSync(join(geometry,'plan-gaubretrail-2026.jpg'),Buffer.from([0xff,0xd8,0xff,0xd9]));
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
  env: { ...process.env, GAUBRE_NJUKO: '', GAUBRE_NJUKO_DIRECTORY: '', GAUBRE_NJUKO_KEY: '', GAUBRE_CLUB_DOMAIN: '', GAUBRE_CLUB_DIRECTORY: '', GAUBRE_STORAGE_DRIVER: 'sqlite', GAUBRE_BACKUP_DIRECTORY: '', GAUBRE_BACKUP_KEY: '', GAUBRE_DATABASE_PATH: join(directory, 'test.sqlite'), GAUBRE_GEOMETRY_DIRECTORY:geometry, GAUBRE_ADMIN_USERNAME: 'test', GAUBRE_ADMIN_PASSWORD_HASH: await hashPassword('http-test-password'), GAUBRE_APP_ORIGIN: origin },
  stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
});
let output = '';
child.stdout.on('data', chunk => { output += chunk; });
child.stderr.on('data', chunk => { output += chunk; });
let cookie = '';
async function api(route, method = 'GET', body, extra = {}) {
  return fetch(`${origin}/api/${route}`, { method, headers: { Origin: origin, Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}), ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw Error(`Next stopped: ${output}`);
    try { const response = await api('session'); if (response.ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, `Server failed to start: ${output}`);
  const home = await fetch(origin);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal(home.headers.get('x-frame-options'),'DENY');
  assert.equal((await api('feeds?source=njuko&edition=sample')).status,401);
  const html = await home.text();
  assert.match(html, /next-app-shell/);
  const scripts = [...html.matchAll(/src="([^" ]+\.js[^" ]*)"/g)].map(match => match[1]);
  assert.ok(scripts.length);
  for (const script of scripts) assert.equal((await fetch(new URL(script, origin))).status, 200);
  for(const path of ['/data/organization.json','/data/public.json','/data/routes/42.geojson','/data/sites.geojson','/assets/plan-gaubretrail-2026.jpg','/Parcours%20hiver%202026.kml']){
    assert.equal((await fetch(origin+path)).status,404,path);
  }
  assert.ok(readdirSync('public',{recursive:true}).every(path=>!/\.(geojson|gpx|kml|kmz)$/i.test(path)));
  assert.doesNotMatch(html,/private-smoke-trace|plan-gaubretrail-2026|\/data\/routes\//);
  assert.equal((await fetch(`${origin}/data/forms.json`)).status, 200);
  for (const asset of ['kelpost-logo.svg','kelpost-logo-sombre.svg','kelpost-favicon.svg','kelpost-map/benevole.svg','kelpost-map/kilometre-dynamique.svg']) {
    const response=await fetch(`${origin}/assets/${asset}`);
    assert.equal(response.status,200,asset);
    assert.match(response.headers.get('content-type'),/image\/svg\+xml/);
  }
  assert.equal((await fetch(`${origin}/maplibre-gl-worker.mjs`)).status, 200);
  assert.equal((await api('state')).status, 401);
  assert.equal((await api('course-trace?editionId=summer-2026&courseId=summer-42')).status,401);
  assert.equal((await api('route-analysis','POST',{})).status,401);
  assert.equal((await api('my-mission/map?editionId=summer-2026')).status,403);
  assert.equal((await api('map-assets/site-context')).status,401);
  const login = await api('login', 'POST', { username: 'test', password: 'http-test-password' });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /Secure/);
  cookie = login.headers.get('set-cookie').split(';')[0];
  const initial = await (await api('state')).json();
  assert.ok((await (await api('session')).json()).capabilities.includes('clubs'));
  const marsi={slug:'la-marsi',name:'La Marsi',event:'Été',season:'summer',date:'2027-06-06',site:'Parc',contact:'contact@example.test'};
  assert.equal((await api('clubs','POST',marsi)).status,201);
  assert.equal((await api('clubs','POST',marsi)).status,409);
  const target='state?association=la-marsi';
  const other=await (await api(target)).json();
  assert.equal(other.state.settings.association.name,marsi.name);
  assert.equal(other.state.volunteers.length,0);
  assert.equal(other.state.editions[0].registration,'draft');
  other.state.editions.push({...other.state.editions[0],id:'second',name:'Hiver',season:'winter'});
  assert.equal((await api(target,'PUT',other.state,{'If-Match':String(other.revision)})).status,200);
  assert.equal((await (await api('clubs?association=la-marsi')).json()).clubs[1].editions.length,2);
  assert.deepEqual(await (await api('state')).json(),initial);
  assert.equal((await api('state?association=inconnu')).status,404);
  assert.equal((await api(target+'&association=inconnu')).status,404);
  const analysisInput = { revision:initial.revision, editionId:'summer-2026', courseIds:['summer-42'], useOsm:false };
  const analysis = await api('route-analysis','POST',analysisInput);
  assert.equal(analysis.status,200);
  assert.equal((await analysis.json()).suggestions[0].status,'pending');
  assert.equal((await api('route-analysis','POST',{...analysisInput, revision:initial.revision+1})).status,409);
  assert.equal((await (await api('state')).json()).revision,initial.revision);
  const protectedTrace=await api('course-trace?editionId=summer-2026&courseId=summer-42');
  assert.equal(protectedTrace.headers.get('cache-control'),'no-store');
  assert.deepEqual(await protectedTrace.json(),trace);
  const arrival=await api('map-assets/arrival-plan');
  assert.equal(arrival.headers.get('content-type'),'image/jpeg');
  assert.equal(arrival.headers.get('cache-control'),'no-store');
  const config=await api('feeds/config?source=njuko&edition='+encodeURIComponent(initial.state.editions[0].id));
  assert.deepEqual(await config.json(),{managed:false,editable:false,connected:false});
  const next = structuredClone(initial.state);
  next.editions[0].publicSlug = 'ete-2026';
  next.volunteers.push({ id: 'smoke', firstName: 'Test', lastName: 'Migration', active: true, publicVisible: false, editionIds: [next.editions[0].id], email: 'private@example.test' });
  const post=next.posts.find(post=>post.editionId==='summer-2026');
  post.courseIds=['summer-42'];
  next.assignments.push({id:'smoke-assignment',volunteerId:'smoke',editionId:'summer-2026',postId:post.id,date:'2026-12-01'});
  assert.equal((await api('state', 'PUT', next, { 'If-Match': String(initial.revision) })).status, 200);
  assert.equal((await (await api('state')).json()).state.volunteers.at(-1).lastName, 'Migration');
  assert.equal((await api('state', 'PUT', initial.state, { 'If-Match': String(initial.revision) })).status, 409);
  const publicResponse=await api('public');
  const publicState=await publicResponse.json();
  assert.equal(publicState.state.editions[0].publicSlug, 'ete-2026');
  assert.deepEqual(Object.keys(publicState.state).sort(),['editions','schemaVersion','settings']);
  assert.doesNotMatch(JSON.stringify(publicState),/private@example.test|private-smoke-trace|\.geojson/);
  const subject={volunteerId:'smoke',editionId:'summer-2026'};
  const issue=await api('volunteer-link','POST',subject);
  assert.equal(issue.status,201);
  const {token}=await issue.json();
  const bearer={Authorization:`Bearer ${token}`,Cookie:''};
  const mapPath='my-mission/map?editionId=summer-2026';
  const volunteerMap=await api(mapPath,'GET',undefined,bearer);
  assert.equal(volunteerMap.status,200);
  assert.equal(volunteerMap.headers.get('cache-control'),'no-store');
  assert.doesNotMatch(JSON.stringify(await volunteerMap.json()),/private-smoke-trace/);
  assert.equal((await api('my-mission/map?editionId=winter-2026','GET',undefined,bearer)).status,403);
  assert.equal((await api('volunteer-link','DELETE',subject)).status,200);
  assert.equal((await api(mapPath,'GET',undefined,bearer)).status,403);
  const beforeApplication = await (await api('state')).json();
  assert.equal((await api('applications', 'POST', { firstName: 'Candidate', lastName: 'HTTP', email: 'candidate@example.test', consent: true, editionId: initial.state.editions[0].id, availabilitySlots: [{ date: '2026-12-01', start: '08:00', end: '12:00' }] })).status, 201);
  assert.equal((await (await api('state')).json()).revision, beforeApplication.revision);
  const applications = await (await api('applications')).json();
  assert.equal(applications.applications.length, 1);
  assert.equal((await api('applications/review', 'POST', { id: applications.applications[0].id, decision: 'accepted', revision: applications.revision })).status, 200);
  assert.equal((await (await api('state')).json()).state.volunteers.some(v => v.email === 'candidate@example.test'), true);
  assert.equal((await (await api('users')).json()).users[0].role, 'admin');
  assert.ok((await (await api('backups')).json()).backups.length);
  assert.ok((await (await api('audit')).json()).entries.some(entry => entry.action === 'application.accepted'));
  assert.equal((await api('logout', 'POST')).status, 200);
  assert.equal((await api('state')).status, 401);
  console.log('HTTP production OK: HTML, chunks, assets, privacy, login, persistence, conflicts, application approval, accounts, backups, audit, logout.');
} finally {
  if (child.exitCode === null) { const closed = once(child, 'exit'); child.kill(); await closed; }
  assert.ok(directory.startsWith(join(tmpdir(), 'gaubre-http-test-')));
  rmSync(directory, { recursive: true, maxRetries: 5, retryDelay: 100 });
}
