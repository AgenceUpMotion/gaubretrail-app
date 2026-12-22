import { createHash, randomBytes } from 'node:crypto';
import { normalizeOrganization, validate } from '../domain.js';
import { HttpError } from './errors.mjs';
import { stateChanges } from './change-log.mjs';

const tokenHash = token => createHash('sha256').update(token).digest('hex');

function configurationError(message) {
  return Error(`Supabase indisponible : ${message}`);
}

function parsePayload(payload) {
  return typeof payload === 'string' ? JSON.parse(payload) : payload;
}

/**
 * Storage backed by Supabase's PostgREST API. The secret key is used only
 * from this server module; it must never be exposed as NEXT_PUBLIC_*.
 */
export async function createSupabaseStorage({ url, secretKey, existing = false, fetch: fetcher = globalThis.fetch }, seed, now = Date.now) {
  validate(seed);
  if (!url || !secretKey) throw configurationError('SUPABASE_URL et SUPABASE_SECRET_KEY sont nécessaires.');
  if (typeof fetcher !== 'function') throw configurationError('l’API fetch de Node.js est nécessaire.');

  let baseUrl;
  try { baseUrl = new URL(url).toString().replace(/\/$/, ''); }
  catch { throw configurationError('SUPABASE_URL doit être une URL valide.'); }

  const headers = {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    'Content-Type': 'application/json',
  };

  async function request(path, init = {}) {
    let response;
    try {
      response = await fetcher(`${baseUrl}${path}`, { signal: AbortSignal.timeout(15000), ...init, headers: { ...headers, ...init.headers } });
    } catch {
      throw configurationError('la requête vers le projet a échoué.');
    }
    const text = await response.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (!response.ok) {
      if(path.endsWith('/delete_gaubretrail_edition') && body?.code === 'PGRST202') throw new HttpError(503, 'Appliquez la migration Supabase 20261222000000 pour supprimer une édition.');
      if(path.includes('gaubretrail_volunteer_positions')&&['42P01','PGRST202','PGRST205'].includes(body?.code))throw new HttpError(503,'Appliquez la migration GPS 20261217000000.');
      if(path.includes('gaubretrail_link') || path.includes('gaubretrail_volunteer_links')){
        if(['42P01','PGRST202','PGRST205'].includes(body?.code))throw new HttpError(503,'Appliquez la migration des accès bénévoles 20261214000000.');
      }
      if (['42703', '42P01', 'PGRST202', 'PGRST204', 'PGRST205'].includes(body?.code)) throw new HttpError(503, 'Exécutez la migration Supabase 20261109000000 avant d’utiliser cette fonctionnalité.');
      const message = typeof body === 'object' && body?.message ? body.message : 'la base a refusé la requête.';
      const error = configurationError(message);
      error.code = typeof body === 'object' ? body?.code : undefined;
      throw error;
    }
    return body;
  }

  async function rpc(name, body) {
    try { return await request(`/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(body) }); }
    catch (error) {
      if (error.code === 'P0001') throw new HttpError(409, 'Les données ont été modifiées ailleurs. Rechargez avant de réessayer.');
      if (error.code === 'P0003') throw new HttpError(503, 'Les inscriptions sont temporairement suspendues. Contactez l’organisation.');
      if (error.code === '23505') throw new HttpError(422, 'Cet identifiant est déjà utilisé.');
      if (error.code === 'PGRST202') throw new HttpError(503, 'Exécutez la migration Supabase 20261109000000 avant d’utiliser cette fonctionnalité.');
      if (/DELETE requires a WHERE clause/i.test(error.message)) {
        throw new HttpError(503, 'La migration corrective Supabase 20260921140000 doit être exécutée avant de modifier les données.');
      }
      throw error;
    }
  }

  // The migration defines the table, while this idempotent insert initializes
  // a new project from the application seed without overwriting existing data.
  if (!existing) await request('/rest/v1/gaubretrail_state?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ id: 1, revision: 1, payload: seed }),
  });

  const read = async () => {
    const rows = await request('/rest/v1/gaubretrail_state?select=revision,payload&id=eq.1');
    const row = rows?.[0];
    if (!row) throw configurationError('la table gaubretrail_state est vide. Vérifiez la migration SQL.');
    return { revision: Number(row.revision), state: normalizeOrganization(parsePayload(row.payload)) };
  };

  if (existing) await read();

  const save = async (state, revision, actor = { id: 'system', name: 'Système' }, action = 'state.save', application = null) => {
    try { state = validate(state); } catch (error) { throw new HttpError(422, error.message); }
    const before = await read();
    const operation = action === 'edition.delete' ? 'delete_gaubretrail_edition' : 'commit_gaubretrail_state';
    const nextRevision = await rpc(operation, { expected_revision: revision, next_payload: state, change_actor: actor, change_action: action, change_details: stateChanges(before.state, state), review_application: application });
    return { revision: Number(nextRevision) };
  };
  const user = row => row ? { id: row.id, username: row.username, name: row.name, role: row.role, active: row.active, passwordHash: row.password_hash, version: row.version } : null;
  const users = async query => (await request(`/rest/v1/gaubretrail_users?select=*&${query}`) || []).map(user);

  return {
    read,
    save,
    async createSession(credentialHash, userId = 'primary') {
      const token = randomBytes(32).toString('hex');
      await request(`/rest/v1/gaubretrail_sessions?expires=lte.${now()}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      await request('/rest/v1/gaubretrail_sessions', {
        method: 'POST', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ token_hash: tokenHash(token), credential_hash: credentialHash, expires: now() + 12 * 60 * 60 * 1000, user_id: userId }),
      });
      return token;
    },
    async session(token) {
      if (!/^[a-f0-9]{64}$/.test(token || '')) return null;
      const query = new URLSearchParams({ select: 'user_id,credential_hash', token_hash: `eq.${tokenHash(token)}`, expires: `gt.${now()}` });
      const rows = await request(`/rest/v1/gaubretrail_sessions?${query}`);
      return rows?.[0] ? { userId: rows[0].user_id, credentialHash: rows[0].credential_hash } : null;
    },
    async hasSession(token, credentialHash) {
      if (!/^[a-f0-9]{64}$/.test(token || '')) return false;
      const query = new URLSearchParams({ select: 'token_hash', token_hash: `eq.${tokenHash(token)}`, credential_hash: `eq.${credentialHash}`, expires: `gt.${now()}` });
      const rows = await request(`/rest/v1/gaubretrail_sessions?${query}`);
      return Boolean(rows?.length);
    },
    async deleteSession(token) {
      if (token) await request(`/rest/v1/gaubretrail_sessions?token_hash=eq.${tokenHash(token)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    },
    async consumeLoginAttempt(key) {
      const attempts = await rpc('consume_gaubretrail_login_attempt', { attempt_key: key });
      if (Number(attempts) > 8) throw new HttpError(429, 'Trop de tentatives. Réessayez dans 15 minutes.');
    },
    async clearLoginAttempts(key) {
      await request(`/rest/v1/gaubretrail_login_limits?id_key=eq.${encodeURIComponent(key)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    },
    async consumeRateLimit(key, limit, duration) {
      if (!await rpc('consume_gaubretrail_request_limit', { limit_key: key, max_attempts: limit, duration_ms: duration })) throw new HttpError(429, 'Trop de demandes. Réessayez plus tard.');
    },
    submitApplication: application => rpc('submit_gaubretrail_application', { application }),
    async listApplications({ all = false } = {}) {
      if (all) {
        const records = [];
        for (let offset = 0; ; offset += 500) {
          const page = await request(`/rest/v1/gaubretrail_applications?select=payload&order=id&offset=${offset}&limit=500`);
          records.push(...page.map(row => row.payload)); if (page.length < 500) return records;
        }
      }
      const records = [];
      for (let offset = 0; offset < 2000; offset += 500) {
        const page = await request(`/rest/v1/gaubretrail_applications?select=payload&status=eq.pending&order=created_at.desc,id&offset=${offset}&limit=500`);
        records.push(...page.map(row => row.payload)); if (page.length < 500) break;
      }
      const recent = await request('/rest/v1/gaubretrail_applications?select=payload&status=neq.pending&order=created_at.desc&limit=200');
      return [...records, ...recent.map(row => row.payload)];
    },
    async findApplication(id) {
      const rows = await request(`/rest/v1/gaubretrail_applications?${new URLSearchParams({ select: 'payload', id: `eq.${id}`, limit: '1' })}`);
      return rows[0]?.payload || null;
    },
    reviewApplication: (application, state, revision, actor) => save(state, revision, actor, `application.${application.status}`, application),
    listUsers: () => users('order=name'),
    async findUser(id) { return (await users(new URLSearchParams({ id: `eq.${id}` })))[0] || null; },
    async findUserByUsername(username) { return (await users(new URLSearchParams({ username: `eq.${username}` })))[0] || null; },
    async saveUser(record, actor) { const version = await rpc('save_gaubretrail_user', { account: record, change_actor: actor }); return { ...record, version: Number(version) }; },
    async listBackups() { return (await request('/rest/v1/gaubretrail_backups?select=id,revision,created_at&order=created_at.desc')).map(row => ({ id: row.id, revision: Number(row.revision), createdAt: Date.parse(row.created_at), type: row.id.startsWith('day:') ? 'daily' : 'revision' })); },
    async readBackup(id) {
      const rows = await request(`/rest/v1/gaubretrail_backups?${new URLSearchParams({ select: 'payload', id: `eq.${id}` })}`);
      if (!rows?.[0]) throw new HttpError(404, 'Sauvegarde introuvable.');
      return validate(parsePayload(rows[0].payload));
    },
    async listAudit() { return (await request('/rest/v1/gaubretrail_audit?select=*&order=created_at.desc&limit=200')).map(row => ({ ...row, createdAt: Date.parse(row.created_at) })); },
    async listVolunteerLinkStatuses(editionId) {
      const query = new URLSearchParams({
        select: 'volunteer_id,expires', edition_id: 'eq.' + editionId, expires: 'gt.' + now(),
        order: 'expires.desc,token_hash.asc',
      });
      const links = new Map();
      let offset = 0;
      while (true) {
        query.set('offset', String(offset));
        const rows = await request('/rest/v1/gaubretrail_volunteer_links?' + query);
        if (!rows.length) break;
        for (const row of rows) {
          if (!links.has(row.volunteer_id)) links.set(row.volunteer_id, Number(row.expires));
        }
        offset += rows.length;
      }
      return Array.from(links, ([volunteerId, expires]) => ({ volunteerId, expires }));
    },
    async createVolunteerLink(volunteerId,editionId,actor){
      const token=randomBytes(32).toString('hex'),expires=now()+30*86400000;
      await rpc('manage_gaubretrail_link',{person:volunteerId,edition:editionId,digest_value:tokenHash(token),expires_at:expires,change_actor:actor});
      return {token,expires};
    },
    async volunteerLink(token){
      const query=new URLSearchParams({select:'edition_id,volunteer_id,expires',token_hash:'eq.'+tokenHash(token),expires:'gt.'+now()});
      const [row]=await request('/rest/v1/gaubretrail_volunteer_links?'+query);
      return row?{volunteerId:row.volunteer_id,editionId:row.edition_id,expires:Number(row.expires)}:null;
    },
    async saveVolunteerPosition(token,p){
      await request('/rest/v1/gaubretrail_volunteer_positions?expires=lte.'+now(),{method:'DELETE'});
      await request('/rest/v1/gaubretrail_volunteer_positions?on_conflict=token_hash',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify({token_hash:tokenHash(token),edition_id:p.editionId,expires:p.expires,payload:p})});
    },
    async clearVolunteerPosition(token){await request('/rest/v1/gaubretrail_volunteer_positions?'+new URLSearchParams({token_hash:'eq.'+tokenHash(token)}),{method:'DELETE'});},
    async listVolunteerPositions(editionId){
      await request('/rest/v1/gaubretrail_volunteer_positions?expires=lte.'+now(),{method:'DELETE'});
      const rows=await request('/rest/v1/gaubretrail_volunteer_positions?'+new URLSearchParams({select:'payload,gaubretrail_volunteer_links!inner(expires)',edition_id:'eq.'+editionId,expires:'gt.'+now(),'gaubretrail_volunteer_links.expires':'gt.'+now()}));
      return rows.map(r=>r.payload);
    },
    revokeVolunteerLinks:(volunteerId,editionId,actor)=>rpc('manage_gaubretrail_link',{person:volunteerId,edition:editionId,digest_value:null,expires_at:null,change_actor:actor}),
    exportArchive: () => rpc('export_gaubretrail_archive', {}),
    async close() {},
  };
}
