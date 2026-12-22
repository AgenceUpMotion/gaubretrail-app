import { createHash, randomUUID } from 'node:crypto';
import { applicationLinkPrefix, findTrackedApplication, missionScope, personalMap, personalMission, personalPosition, coursePositions } from './missions.mjs';
import { courseTrace, organizerMapAsset } from './geometry.mjs';
import { njukoVault } from './njuko-vault.mjs';
import { feedConfiguration, fetchFeed, normalizeSettings, serverSettings } from './feeds.mjs';
import { clubDirectory, createClubs } from './clubs.mjs';
import { eventName } from '../lib/event-name.mjs';
import { getStorage } from './state-storage.mjs';
import { hashPassword, validPasswordHash, verifyPassword } from './passwords.mjs';
import { publicState } from './public-state.mjs';
import { applicationPayload, legacyApplications, reviewState } from './applications.mjs';
import { HttpError } from './errors.mjs';
import { stampRaceOperations } from './race-operations.mjs';
import { analyzeRoutes } from './route-analysis.mjs';
import { validate } from '../domain.js';
import { MAX_STATE_BYTES, planRestoration, retainParticipations } from '../lib/restoration.mjs';
import { participates } from '../lib/participation.mjs';

const COOKIE = 'gaubretrail_session';
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };
const json = (data, status = 200, extra = {}) => Response.json(data, { status, headers: { ...headers, ...extra } });
const digest = value => createHash('sha256').update(value).digest('hex');
const credentials = user => digest(`${user.username}:${user.passwordHash}:${user.version || 0}:${user.role}`);
const safeUser = user => user ? { id: user.id, username: user.username, name: user.name, role: user.role, active: user.active, version: user.version } : null;
const revisionOf = value => {
  if (!/^\d+$/.test(String(value ?? '')) || !Number.isSafeInteger(Number(value))) throw new HttpError(428, 'La révision des données est nécessaire.');
  return Number(value);
};
const passwordValid = password => typeof password === 'string' && password.length >= 12 && password.length <= 256;

function clubSummary(slug, state) {
  return { slug, name: state.settings?.association?.name || eventName(state.settings),
    editions: state.editions.map(({id,name,date})=>({id,name,date})) };
}

export async function readJson(request, limit = MAX_STATE_BYTES) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new HttpError(415, 'Un corps JSON est nécessaire.');
  if (Number(request.headers.get('content-length')) > limit) throw new HttpError(413, 'Données trop volumineuses.');
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'Corps JSON manquant.');
  let size = 0;
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new HttpError(413, 'Données trop volumineuses.'); }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(400, 'Corps JSON invalide.'); }
}

export function createApi({ storage = getStorage, env = process.env, clubs = null, readNjuko = fetchFeed } = {}) {
  return async function handle(request, route) {
    try {
      const url=new URL(request.url);
      if(env.GAUBRE_CLUB_DOMAIN || env.GAUBRE_CLUB_DIRECTORY || (storage===getStorage && clubDirectory(env))) clubs ||= createClubs(env);
      const hosted=clubs?.resolveHost((request.headers.get('host') || url.host).toLowerCase());
      const scopes=url.searchParams.getAll('association');
      if(scopes.length && (hosted || !clubs || scopes.length!==1)) throw new HttpError(404,'Association introuvable.');
      const club=scopes.length ? clubs.resolveManaged(scopes[0]) : hosted;
      const method = request.method, secure = env.NODE_ENV === 'production';
      if (secure && !hosted && route === 'session' && method === 'GET') {
        const origin = env.GAUBRE_APP_ORIGIN;
        if (!URL.canParse(origin) || !/^https?:\/\//.test(origin) || new URL(origin).origin !== origin) {
          throw new HttpError(503, 'Configurez GAUBRE_APP_ORIGIN avec l’origine du site, sans barre finale.');
        }
      }
      if (!['GET','HEAD'].includes(method)) {
        const expected = club?.origin || env.GAUBRE_APP_ORIGIN || (secure ? '' : new URL(request.url).origin);
        if (!expected || request.headers.get('origin') !== expected) throw new HttpError(403, 'Origine de la requête non autorisée.');
      }
      if (club && !club.dbid) {
        if (route==='session' && method==='GET') return json({activation:true});
        if (route==='activate' && method==='POST') { await clubs.activate(club,await readJson(request,4096));return json({ok:true},201); }
        throw new HttpError(403,'Activez votre espace.');
      }
      const db = club ? clubs.storage(club) : await storage();
      const primary = { id: 'primary', username: env.GAUBRE_ADMIN_USERNAME || 'organisation', name: env.GAUBRE_ADMIN_NAME || 'Organisation', passwordHash: env.GAUBRE_ADMIN_PASSWORD_HASH, role: 'admin', active: true, version: 0 };
      const configured = !hosted && validPasswordHash(primary.passwordHash);
      const token = request.headers.get('cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
      // Only a primary session from the main database may cross association boundaries.
      let sessionDb = db;
      let session = await db.session(token);
      if (!session && club?.managed && configured && token) {
        const main = await storage();
        const candidate = await main.session(token);
        if (candidate?.userId === 'primary') { session = candidate; sessionDb = main; }
      }
      const account = session?.userId === 'primary' ? (configured && (!club || sessionDb!==db) ? primary : null) : session ? await db.findUser(session.userId) : null;
      const user = account?.active && session?.credentialHash === credentials(account) ? account : null;
      const superAdmin = Boolean(clubs && user === primary);
      const actor = user ? { id: user.id, name: user.name } : null;
      const cookie = (value, age) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`;

      if (route === 'session' && method === 'GET') return json({ available: true, ...(club?{independent:true}:{}), configured: Boolean(club || configured), admin: Boolean(user), capabilities: ['state', 'applications', 'accounts', 'backups', 'audit', ...(env.GAUBRE_NJUKO_SYNC==='1'?['njuko-sync']:[]), ...(superAdmin?['clubs']:[])], user: safeUser(user) });
      if (route === 'public' && method === 'GET') {
        const document = await db.read();
        return json({ revision: document.revision, state: publicState(document.state) });
      }
      if (route === 'applications' && method === 'POST') {
        const data = await readJson(request, 16384);
        const { state, revision } = await db.read();
        const application = applicationPayload(data, state);
        if (application.honeypot) return json({ ok: true }, 201);
        await db.consumeRateLimit('applications:global', 300, 15 * 60 * 1000);
        await db.consumeRateLimit(`applications:email:${digest(application.email)}`, 3, 60 * 60 * 1000);
        await db.submitApplication(application, revision);
        // Identical response for existing contacts, new contacts and duplicates.
        return json({ ok: true }, 201);
      }
      if (route === 'login' && method === 'POST') {
        const data = await readJson(request, 4096);
        const username = typeof data?.username === 'string' ? data.username.trim().toLowerCase().slice(0, 200) : '';
        const attemptKey = `account:${digest(username)}`;
        const primaryLogin = configured && username === primary.username.toLowerCase();
        const loginDb = primaryLogin && club ? await storage() : db;
        await loginDb.consumeRateLimit('login:global', 100, 15 * 60 * 1000);
        await loginDb.consumeLoginAttempt(attemptKey);
        const candidate = primaryLogin ? primary : await db.findUserByUsername(username);
        const valid = await verifyPassword(data?.password, candidate?.passwordHash || (club ? undefined : primary.passwordHash));
        if (!candidate?.active || !valid) {
          if (!club && !configured && !candidate) throw new HttpError(503, 'Le compte organisateur doit être configuré sur le serveur.');
          throw new HttpError(401, 'Identifiant ou mot de passe incorrect.');
        }
        await loginDb.clearLoginAttempts(attemptKey);
        await sessionDb.deleteSession(token);
        return json({ ok: true }, 200, { 'Set-Cookie': cookie(await loginDb.createSession(credentials(candidate), candidate.id), 43200) });
      }
      const traceForCourse=course=>courseTrace(course,{allowLegacy:!club,env});
      if(route==='my-mission/position' && ['POST','DELETE'].includes(method)){
        const key=request.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
        if(!key)throw new HttpError(403,'Lien privé nécessaire.');
        if(method==='POST')await db.consumeRateLimit('gps:'+digest(key),12,60000);
        return json(await personalPosition(db,key,method==='DELETE'?null:await readJson(request,1024)));
      }
      if((route==='my-mission' && ['GET','POST'].includes(method)) || (route==='my-mission/map' && method==='GET')){
        const key=request.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
        if(!key)throw new HttpError(403,'Lien privé nécessaire.');
        if(route==='my-mission/map')return json(await personalMap(db,key,url.searchParams.get('editionId'),traceForCourse));
        if(method==='GET')return json(await personalMission(db,key,null));
        await db.consumeRateLimit('reply:'+digest(key),20,60000);
        const reply=await readJson(request,106000);
        if(!reply || typeof reply!=='object' || Array.isArray(reply))throw new HttpError(422,'Réponse invalide.');
        return json(await personalMission(db,key,reply));
      }
      if (!user) throw new HttpError(401, 'Connexion administrateur nécessaire.');
      // Organizer mutations require a write role, regardless of UI visibility.
      if (!['GET','HEAD'].includes(method)&&!['logout','account'].includes(route)&&!['admin','organizer'].includes(user.role)) {
        throw new HttpError(403,'Accès en lecture seule.');
      }
      if(route==='volunteer-positions' && method==='GET'){
        if(!['admin','organizer'].includes(user.role))throw new HttpError(403,'Accès organisateur nécessaire.');
        return json({positions:await coursePositions(db,url.searchParams.get('editionId'))});
      }
      if (route==='route-analysis' && method==='POST') {
        if (!['admin','organizer'].includes(user.role)) throw new HttpError(403,'Accès organisateur nécessaire.');
        const input = await readJson(request,8192);
        await db.consumeRateLimit('route-analysis:'+user.id, input?.position ? 40 : 10, 60000);
        const document = await db.read();
        if (revisionOf(input?.revision)!==document.revision) throw new HttpError(409,'Les parcours ont changé. Rechargez la page.');
        return json(await analyzeRoutes(document.state,input,traceForCourse,env));
      }
      if(route==='course-trace' && method==='GET'){
        const {state}=await db.read();
        const course=state.courses.find(item=>item.editionId===url.searchParams.get('editionId') && item.id===url.searchParams.get('courseId'));
        return json(await traceForCourse(course),200,{'Content-Type':'application/geo+json'});
      }
      if(route.startsWith('map-assets/') && method==='GET'){
        if(club)throw new HttpError(404,'Ressource cartographique indisponible.');
        const name=route.slice('map-assets/'.length);
        return new Response(await organizerMapAsset(name,env),{headers:{...headers,'Content-Type':name==='arrival-plan'?'image/jpeg':'application/geo+json'}});
      }
      if (route === 'volunteer-link' && method === 'GET') {
        const editionId = url.searchParams.get('editionId');
        const { state } = await db.read();
        if (!state.editions.some(edition => edition.id === editionId)) throw new HttpError(404, 'Édition introuvable.');
        const eligible = new Set(state.volunteers.filter(person => participates(person, editionId)).map(person => person.id));
        const links = await db.listVolunteerLinkStatuses(editionId);
        return json({ links: links.filter(link => eligible.has(link.volunteerId) && !link.volunteerId.startsWith(applicationLinkPrefix)) });
      }
      if(route==='volunteer-link' && ['POST','DELETE'].includes(method)){
        const {volunteerId,editionId}=await readJson(request,2048)||{};
        if(typeof volunteerId!=='string'||typeof editionId!=='string'||volunteerId.startsWith(applicationLinkPrefix))throw new HttpError(422,'Sélection invalide.');
        if(method==='DELETE'){await db.revokeVolunteerLinks(volunteerId,editionId,actor);return json({ok:true});}
        missionScope((await db.read()).state,volunteerId,editionId);
        return json(await db.createVolunteerLink(volunteerId,editionId,actor),201);
      }
      if(route==='application-link' && ['POST','DELETE'].includes(method)){
        const {applicationId,editionId}=await readJson(request,2048)||{};
        if(typeof applicationId!=='string'||typeof editionId!=='string')throw new HttpError(422,'Sélection invalide.');
        const subject=applicationLinkPrefix+applicationId;
        if(method==='DELETE'){await db.revokeVolunteerLinks(subject,editionId,actor);return json({ok:true});}
        const {state}=await db.read();
        if(!state.editions.some(edition=>edition.id===editionId) || !await findTrackedApplication(db,state,applicationId,editionId)) {
          throw new HttpError(404,'Candidature indisponible pour cette édition.');
        }
        return json(await db.createVolunteerLink(subject,editionId,actor),201);
      }
      if ((route==='feeds' && method==='GET') || route==='feeds/config') {
        const params=new URL(request.url).searchParams;
        const edition=params.get('edition');
        if(params.get('source')!=='njuko') throw new HttpError(404,'Source inconnue.');
        if(!(await db.read()).state.editions.some(e=>e.id===edition))throw new HttpError(422,'Édition introuvable.');
        const scope=club?'club:'+club.slug:'main';
        const fixed=serverSettings(env,scope,edition);
        const vault=fixed?null:njukoVault(env,club?'club:'+club.dbid:'main',edition);
        if(route==='feeds/config'){
          if(user.role!=='admin')throw new HttpError(403,'Connexion réservée aux administrateurs.');
          if(method==='GET')return json({managed:Boolean(fixed),editable:Boolean(vault),connected:Boolean(fixed||vault?.read())});
          if(!vault)throw new HttpError(403,'Configuration gérée sur le serveur.');
          if(method==='DELETE'){vault.clear();return json({ok:true});}
          if(method!=='PUT')throw new HttpError(405,'Méthode non disponible.');
          await db.consumeRateLimit('connect:njuko:'+user.id,5,60000);
          const input=normalizeSettings(await readJson(request,16384));
          const result=await readNjuko(feedConfiguration(env,scope,edition,input));
          vault.save(input);
          return json(result);
        }
        await db.consumeRateLimit('feed:njuko:'+user.id,12,60000);
        return json(await readNjuko(feedConfiguration(env,scope,edition,vault?.read())));
      }
      if (route==='clubs' && superAdmin) {
        if(method==='GET'){
          const main=await storage();
          const entries=[clubSummary('',(await main.read()).state)];
          for(const entry of clubs.list()){
            if(!entry.managed){entries.push(entry);continue;}
            try {
              const record=clubs.resolveManaged(entry.slug);
              entries.push(clubSummary(entry.slug,clubs.storage(record).read().state));
            } catch (error) {
              if(error.status!==503)throw error;
              entries.push({...entry,unavailable:true});
            }
          }
          return json({clubs:entries,invitations:Boolean(env.GAUBRE_CLUB_DOMAIN)});
        }
        if(method==='POST'){
          const data=await readJson(request,4096);
          return json(data?.name!==undefined ? clubs.createManaged(data) : clubs.invite(data?.slug),201);
        }
      }
      if (route.startsWith('backups/') && user.role!=='admin') throw new HttpError(403,'Sauvegardes privées réservées aux administrateurs.');
      if (route === 'logout' && method === 'POST') {
        await sessionDb.deleteSession(token);
        return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
      }
      if (route === 'state' && method === 'GET') return json(await db.read());
      if (route === 'state' && method === 'PUT') {
        const incoming=await readJson(request),revision=revisionOf(request.headers.get('if-match'));
        const { state } = await db.read();
        const removingEdition = Array.isArray(incoming?.editions) &&
          state.editions.some(previous => !incoming.editions.some(item => item?.id === previous.id));
        return json(await db.save(stampRaceOperations(state,incoming,actor),revision,actor,removingEdition ? 'edition.delete' : 'state.save'));
      }
      if (route === 'applications' && method === 'GET') {
        const editionId = new URL(request.url).searchParams.get('editionId');
        const document = await db.read();
        return json({ applications: [...await db.listApplications(), ...legacyApplications(document.state)].filter(a => !editionId || a.editionId === editionId), revision: document.revision });
      }
      if (route === 'applications/review' && method === 'POST') {
        const data = await readJson(request, 4096), document = await db.read();
        const revision = revisionOf(data?.revision);
        if (revision !== document.revision) throw new HttpError(409, 'Les données ont changé. Rechargez les candidatures.');
        if (!['accepted', 'rejected'].includes(data.decision)) throw new HttpError(422, 'Décision invalide.');
        const application = [...await db.listApplications(), ...legacyApplications(document.state)].find(a => a.id === data.id);
        if (!application || application.status !== 'pending') throw new HttpError(409, 'Cette candidature a déjà été traitée.');
        const next = reviewState(document.state, application, data.decision);
        return json(application.legacyVolunteerId ? await db.save(next, revision, actor, `application.${data.decision}`) : await db.reviewApplication({ ...application, status: data.decision, reviewedAt: new Date().toISOString(), reviewedBy: user.id }, next, revision, actor));
      }
      if (route === 'audit' && method === 'GET') return json({ entries: await db.listAudit() });
      if (route === 'backups' && method === 'GET') return json({ backups: await db.listBackups() });
      if (route.startsWith('backups/') && method === 'GET') return json({ state: await db.readBackup(route.slice(8)) });
      if (route === 'backups/restore' && method === 'POST') {
        if (user.role !== 'admin') throw new HttpError(403, 'Seul un administrateur peut restaurer les données.');
        const importing = url.searchParams.get('import') === '1';
        const data = importing ? null : await readJson(request, 4096);
        const revision = revisionOf(importing ? url.searchParams.get('revision') : data?.revision);
        const retain = importing ? url.searchParams.get('retain') === '1' : data?.retain === true;
        const current = await db.read();
        if (revision !== current.revision) throw new HttpError(409, 'Rechargez les données avant la restauration.');
        let target = importing ? await readJson(request) : await db.readBackup(data?.id);
        try { validate(target); } catch (error) { throw new HttpError(422, error.message); }
        const changes = planRestoration(current.state, target);
        if (changes.some(item => item.reason)) throw new HttpError(409, 'Rapprochement manuel nécessaire. Choisissez une sauvegarde compatible.');
        if (changes.length) {
          if (!retain) throw new HttpError(409, 'Des candidatures acceptées seraient perdues. Confirmez leur conservation.');
          target = retainParticipations(target, changes);
          if (Buffer.byteLength(JSON.stringify(target)) > MAX_STATE_BYTES) throw new HttpError(413, 'Sauvegarde trop volumineuse après rapprochement.');
        }
        return json(await db.save(target, revision, actor, 'backup.restore'));
      }
      if (route === 'users') {
        if (user.role !== 'admin') throw new HttpError(403, 'Accès administrateur nécessaire pour gérer les comptes.');
        if (method === 'GET') return json({ users: [...(club?[]:[safeUser(primary)]), ...(await db.listUsers()).map(safeUser)] });
        if (['POST', 'PUT'].includes(method)) {
          const data = await readJson(request, 8192);
          const existing = method === 'PUT' ? await db.findUser(data?.id) : null;
          if (method === 'PUT' && !existing) throw new HttpError(404, 'Compte nominatif introuvable.');
          const username = String(data?.username || '').trim().toLowerCase(), name = String(data?.name || '').trim();
          if (!/^[a-z0-9@._+\-]{3,200}$/.test(username) || (!hosted && username === primary.username.toLowerCase())) throw new HttpError(422, 'Identifiant indisponible ou invalide.');
          if (!name || name.length > 120 || !['admin', 'organizer'].includes(data.role) || typeof data.active !== 'boolean') throw new HttpError(422, 'Compte invalide.');
          if ((!existing || data.password) && !passwordValid(data.password)) throw new HttpError(422, 'Le mot de passe doit contenir entre 12 et 256 caractères.');
          if(club && existing?.id===user.id && (!data.active || data.role!=='admin'))throw new HttpError(422,'Un autre administrateur doit modifier votre rôle.');
          const record = { id: existing?.id || randomUUID(), username, name, role: data.role, active: data.active, version: data.version, passwordHash: data.password ? await hashPassword(data.password) : existing.passwordHash };
          return json({ user: safeUser(await db.saveUser(record, actor)) }, existing ? 200 : 201);
        }
      }
      if (route === 'account' && method === 'PUT') {
        if (user.id === 'primary') throw new HttpError(422, 'Le compte de secours se configure sur le serveur. Créez un compte nominatif dans Utilisateurs.');
        const data = await readJson(request, 4096);
        if (!await verifyPassword(data?.currentPassword, user.passwordHash)) throw new HttpError(401, 'Mot de passe actuel incorrect.');
        if (!passwordValid(data?.password)) throw new HttpError(422, 'Le mot de passe doit contenir entre 12 et 256 caractères.');
        await db.saveUser({ ...user, passwordHash: await hashPassword(data.password) }, actor);
        return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
      }
      throw new HttpError(['session', 'login', 'logout', 'state', 'public', 'applications', 'users', 'account', 'audit', 'backups'].includes(route) ? 405 : 404, 'Point d’accès ou méthode non disponible.');
    } catch (error) {
      if (!(error instanceof HttpError)) console.error('GaubreTrail API:', error.message);
      return json({ error: error instanceof HttpError ? error.message : 'Le serveur ne peut pas traiter la demande.' }, error instanceof HttpError ? error.status : 500, error?.status === 429 ? { 'Retry-After': '900' } : {});
    }
  };
}

export const handleApi = createApi();
