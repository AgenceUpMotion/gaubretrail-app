import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { normalizeOrganization, validate } from '../domain.js';
import { openEdition } from '../lib/editions.mjs';
import { HttpError } from './errors.mjs';
import { stateChanges } from './change-log.mjs';
import { startAutomaticBackups } from './backup-archive.mjs';
import { privateResourcePath } from './geometry.mjs';

const tokenHash = token => createHash('sha256').update(token).digest('hex');

// Storage is isolated from HTTP and UI. Transactions protect the shared document
// and its previous revision, including writes from separate database connections.
export function createStorage(path, seed, now = Date.now, {existing=false} = {}) {
  validate(seed);
  if (existing && !existsSync(path)) throw new HttpError(503, 'Base SQLite introuvable. Vérifiez GAUBRE_DATABASE_PATH.');
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 5000 });
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS state (
      id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, payload TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS previous_state (
      id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, payload TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, credential_hash TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS login_limits (
      key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS applications (id TEXT PRIMARY KEY, email TEXT NOT NULL, edition_id TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS pending_application ON applications(email, edition_id) WHERE status = 'pending';
    CREATE TABLE IF NOT EXISTS request_limits (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL, password_hash TEXT NOT NULL, version INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS state_versions (revision INTEGER PRIMARY KEY, created_at INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS daily_backups (day TEXT PRIMARY KEY, revision INTEGER NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit_log (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, details TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS volunteer_links (token_hash TEXT PRIMARY KEY, volunteer_id TEXT NOT NULL, edition_id TEXT NOT NULL, expires INTEGER NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS volunteer_positions (token_hash TEXT PRIMARY KEY, volunteer_id TEXT NOT NULL, edition_id TEXT NOT NULL, expires INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS volunteer_positions_expiry ON volunteer_positions(expires);
    CREATE TABLE IF NOT EXISTS communications (id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL, volunteer_id TEXT NOT NULL, edition_id TEXT NOT NULL, email TEXT NOT NULL, status TEXT NOT NULL, scheduled_at INTEGER NOT NULL, created_at INTEGER NOT NULL, lease_id TEXT, lease_until INTEGER, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL, UNIQUE(campaign_id,volunteer_id));
  `);
  if (!db.prepare('PRAGMA table_info(sessions)').all().some(column => column.name === 'user_id')) db.exec("ALTER TABLE sessions ADD COLUMN user_id TEXT NOT NULL DEFAULT 'primary'");
  if (existing && !db.prepare('SELECT id FROM state WHERE id=1').get()) {db.close();throw new HttpError(503,'État indisponible.');}
  if (!existing) db.prepare('INSERT OR IGNORE INTO state VALUES (1, 1, ?)').run(JSON.stringify(seed));

  const read = () => {
    const row = db.prepare('SELECT revision, payload FROM state WHERE id = 1').get();
    return { revision: row.revision, state: normalizeOrganization(JSON.parse(row.payload)) };
  };

  const audit = (actor, action, details = []) => {
    db.prepare('INSERT INTO audit_log VALUES (?, ?, ?, ?, ?)').run(randomUUID(), now(), JSON.stringify(actor || { id: 'system', name: 'Système' }), action, JSON.stringify(details));
    db.exec('DELETE FROM audit_log WHERE id NOT IN (SELECT id FROM audit_log ORDER BY created_at DESC LIMIT 1000)');
  };
  const save = (state, revision, actor, action = 'state.save', application) => {
      try { state = validate(state); } catch (error) { throw new HttpError(422, error.message); }
      const payload = JSON.stringify(state);
      db.exec('BEGIN IMMEDIATE');
      try {
        const current = db.prepare('SELECT revision, payload FROM state WHERE id = 1').get();
        if (current.revision !== revision) throw new HttpError(409, 'Les données ont été modifiées ailleurs. Rechargez avant de réessayer.');
        if (application && !db.prepare("SELECT 1 FROM applications WHERE id = ? AND status = 'pending'").get(application.id)) throw new HttpError(409, 'Cette candidature a déjà été traitée. Rechargez la liste.');
        db.prepare('INSERT OR REPLACE INTO previous_state VALUES (1, ?, ?)').run(current.revision, current.payload);
        db.prepare('INSERT OR IGNORE INTO state_versions VALUES (?, ?, ?)').run(current.revision, now(), current.payload);
        db.prepare('INSERT OR IGNORE INTO daily_backups VALUES (?, ?, ?, ?)').run(new Date(now()).toISOString().slice(0, 10), current.revision, now(), current.payload);
        db.exec('DELETE FROM state_versions WHERE revision NOT IN (SELECT revision FROM state_versions ORDER BY revision DESC LIMIT 100)');
        db.exec('DELETE FROM daily_backups WHERE day NOT IN (SELECT day FROM daily_backups ORDER BY day DESC LIMIT 30)');
        db.prepare('UPDATE state SET revision = ?, payload = ? WHERE id = 1').run(revision + 1, payload);
        if (application) db.prepare('UPDATE applications SET status = ?, payload = ? WHERE id = ?').run(application.status, JSON.stringify(application), application.id);
        const previous = JSON.parse(current.payload);
        if (action === 'edition.delete') {
          for (const edition of previous.editions) {
            if (state.editions.some(item => item.id === edition.id)) continue;
            db.prepare('DELETE FROM applications WHERE edition_id = ?').run(edition.id);
            db.prepare('DELETE FROM volunteer_positions WHERE edition_id = ?').run(edition.id);
            db.prepare('DELETE FROM volunteer_links WHERE edition_id = ?').run(edition.id);
            db.prepare('DELETE FROM communications WHERE edition_id = ?').run(edition.id);
          }
        }
        audit(actor, action, stateChanges(previous, state));
        db.exec('COMMIT');
        return { revision: revision + 1 };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
  };
  const user = row => row ? { id: row.id, username: row.username, name: row.name, role: row.role, active: Boolean(row.active), passwordHash: row.password_hash, version: row.version } : null;
  return {
    read, save,
    createSession(credentialHash, userId = 'primary') {
      const token = randomBytes(32).toString('hex');
      db.prepare('DELETE FROM sessions WHERE expires <= ?').run(now());
      db.prepare('INSERT INTO sessions (token_hash, credential_hash, expires, user_id) VALUES (?, ?, ?, ?)').run(tokenHash(token), credentialHash, now() + 12 * 60 * 60 * 1000, userId);
      return token;
    },
    session(token) {
      if (!/^[a-f0-9]{64}$/.test(token || '')) return null;
      const row = db.prepare('SELECT user_id, credential_hash FROM sessions WHERE token_hash = ? AND expires > ?').get(tokenHash(token), now());
      return row ? { userId: row.user_id, credentialHash: row.credential_hash } : null;
    },
    hasSession(token, credentialHash) {
      if (!/^[a-f0-9]{64}$/.test(token || '')) return false;
      return Boolean(db.prepare('SELECT 1 FROM sessions WHERE token_hash = ? AND credential_hash = ? AND expires > ?').get(tokenHash(token), credentialHash, now()));
    },
    deleteSession(token) {
      if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
    },
    consumeLoginAttempt(key) {
      // Account-wide limit: cannot be bypassed with a new cookie or forged IP.
      db.prepare('DELETE FROM login_limits WHERE expires <= ?').run(now());
      db.prepare(`INSERT INTO login_limits VALUES (?, 1, ?)
        ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1`).run(key, now() + 15 * 60 * 1000);
      const row = db.prepare('SELECT attempts FROM login_limits WHERE key = ?').get(key);
      if (row.attempts > 8) throw new HttpError(429, 'Trop de tentatives. Réessayez dans 15 minutes.');
    },
    clearLoginAttempts(key) { db.prepare('DELETE FROM login_limits WHERE key = ?').run(key); },
    consumeRateLimit(key, limit, duration) {
      db.prepare('DELETE FROM request_limits WHERE expires <= ?').run(now());
      db.prepare('INSERT INTO request_limits VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1').run(key, now() + duration);
      if (db.prepare('SELECT attempts FROM request_limits WHERE key = ?').get(key).attempts > limit) throw new HttpError(429, 'Trop de demandes. Réessayez plus tard.');
    },
    submitApplication(application, checkedRevision) {
      db.exec('BEGIN IMMEDIATE');
      try {
        if (checkedRevision !== undefined && db.prepare('SELECT revision FROM state WHERE id = 1').get().revision !== checkedRevision) {
          const edition = read().state.editions.find(item => item.id === application.editionId);
          if (!edition || !openEdition(edition)) throw new HttpError(422, 'Les candidatures sont fermées pour cette édition.');
        }
        if (db.prepare("SELECT COUNT(*) AS count FROM applications WHERE status = 'pending'").get().count >= 2000) throw new HttpError(503, 'Les inscriptions sont temporairement suspendues. Contactez l’organisation.');
        db.prepare("INSERT OR IGNORE INTO applications VALUES (?, ?, ?, 'pending', ?, ?)").run(application.id, application.email, application.editionId, now(), JSON.stringify(application));
        db.prepare("DELETE FROM applications WHERE status <> 'pending' AND created_at < ?").run(now() - 90 * 86400000);
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    listApplications({ all = false } = {}) { return db.prepare(all ? 'SELECT payload FROM applications ORDER BY created_at DESC' : "SELECT payload FROM applications WHERE status = 'pending' OR id IN (SELECT id FROM applications WHERE status <> 'pending' ORDER BY created_at DESC LIMIT 200) ORDER BY created_at DESC").all().map(row => JSON.parse(row.payload)); },
    findApplication(id) { const row=db.prepare('SELECT payload FROM applications WHERE id = ?').get(id);return row?JSON.parse(row.payload):null; },
    reviewApplication(application, state, revision, actor) { return save(state, revision, actor, `application.${application.status}`, application); },
    listUsers() { return db.prepare('SELECT * FROM users ORDER BY name').all().map(user); },
    findUser(id) { return user(db.prepare('SELECT * FROM users WHERE id = ?').get(id)); },
    findUserByUsername(username) { return user(db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username)); },
    saveUser(record, actor) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const existing = db.prepare('SELECT version FROM users WHERE id = ?').get(record.id);
        if (existing && existing.version !== record.version) throw new HttpError(409, 'Ce compte a changé. Rechargez la liste.');
        const version = (existing?.version || 0) + 1;
        db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET username=excluded.username,name=excluded.name,role=excluded.role,active=excluded.active,password_hash=excluded.password_hash,version=excluded.version').run(record.id, record.username, record.name, record.role, Number(record.active), record.passwordHash, version);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(record.id);
        audit(actor, existing ? 'user.updated' : 'user.created', [{ id: record.id, label: record.name }]);
        db.exec('COMMIT');
        return { ...record, version };
      } catch (error) { db.exec('ROLLBACK'); if (String(error.message).includes('UNIQUE')) throw new HttpError(422, 'Cet identifiant est déjà utilisé.'); throw error; }
    },
    listBackups() {
      return [...db.prepare('SELECT revision, created_at FROM state_versions ORDER BY revision DESC').all().map(row => ({ id: `revision:${row.revision}`, revision: row.revision, createdAt: row.created_at, type: 'revision' })), ...db.prepare('SELECT day, revision, created_at FROM daily_backups ORDER BY day DESC').all().map(row => ({ id: `day:${row.day}`, revision: row.revision, createdAt: row.created_at, type: 'daily' }))];
    },
    readBackup(id) {
      const [type, key] = String(id).split(':');
      const row = type === 'revision' ? db.prepare('SELECT payload FROM state_versions WHERE revision = ?').get(key) : type === 'day' ? db.prepare('SELECT payload FROM daily_backups WHERE day = ?').get(key) : null;
      if (!row) throw new HttpError(404, 'Sauvegarde introuvable.');
      return validate(JSON.parse(row.payload));
    },
    listAudit() { return db.prepare('SELECT * FROM audit_log ORDER BY created_at DESC, rowid DESC LIMIT 200').all().map(row => ({ id: row.id, createdAt: row.created_at, actor: JSON.parse(row.actor), action: row.action, details: JSON.parse(row.details) })); },
    exportArchive() {
      db.exec('BEGIN');
      try {
        const bundle = { ...read(), applications: db.prepare('SELECT payload FROM applications').all().map(row => JSON.parse(row.payload)), users: db.prepare('SELECT * FROM users').all().map(user) };
        db.exec('COMMIT'); return bundle;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    listVolunteerLinkStatuses(editionId) {
      return db.prepare('SELECT volunteer_id AS volunteerId, MAX(expires) AS expires FROM volunteer_links WHERE edition_id=? AND expires>? GROUP BY volunteer_id').all(editionId,now());
    },
    createVolunteerLink(volunteerId,editionId,actor) {
      const token=randomBytes(32).toString('hex'),expires=now()+30*86400000;
      db.prepare('DELETE FROM volunteer_links WHERE expires <= ?').run(now());
      db.prepare('INSERT INTO volunteer_links VALUES (?, ?, ?, ?, ?)').run(tokenHash(token),volunteerId,editionId,expires,now());
      db.prepare('DELETE FROM volunteer_links WHERE token_hash IN (SELECT token_hash FROM volunteer_links WHERE volunteer_id=? AND edition_id=? ORDER BY created_at DESC,rowid DESC LIMIT -1 OFFSET 10)').run(volunteerId,editionId);
      audit(actor,'access.created',[{id:volunteerId,label:'Lien bénévole créé'}]); return {token,expires};
    },
    volunteerLink(token) { if(!/^[a-f0-9]{64}$/.test(token||''))return null;const row=db.prepare('SELECT volunteer_id,edition_id,expires FROM volunteer_links WHERE token_hash=? AND expires>?').get(tokenHash(token),now());return row?{volunteerId:row.volunteer_id,editionId:row.edition_id,expires:row.expires}:null; },
    saveVolunteerPosition(token,p) {
      db.prepare('DELETE FROM volunteer_positions WHERE expires<=? OR token_hash NOT IN (SELECT token_hash FROM volunteer_links WHERE expires>?)').run(now(),now());
      const hash=tokenHash(token);
      if(!db.prepare('SELECT token_hash FROM volunteer_links WHERE token_hash=? AND expires>?').get(hash,now()))throw new HttpError(403,'Lien privé révoqué.');
      db.prepare('INSERT OR REPLACE INTO volunteer_positions VALUES (?,?,?,?,?)').run(hash,p.volunteerId,p.editionId,p.expires,JSON.stringify(p));
    },
    clearVolunteerPosition(token){db.prepare('DELETE FROM volunteer_positions WHERE token_hash=?').run(tokenHash(token));},
    listVolunteerPositions(editionId){
      db.prepare('DELETE FROM volunteer_positions WHERE expires<=? OR token_hash NOT IN (SELECT token_hash FROM volunteer_links WHERE expires>?)').run(now(),now());
      return db.prepare('SELECT p.payload FROM volunteer_positions p JOIN volunteer_links l ON l.token_hash=p.token_hash WHERE p.edition_id=? AND p.expires>? AND l.expires>?').all(editionId,now(),now()).map(r=>JSON.parse(r.payload));
    },
    revokeVolunteerLinks(volunteerId,editionId,actor) {db.prepare('DELETE FROM volunteer_positions WHERE volunteer_id=? AND edition_id=?').run(volunteerId,editionId);db.prepare('DELETE FROM volunteer_links WHERE volunteer_id=? AND edition_id=?').run(volunteerId,editionId);audit(actor,'access.revoked',[{id:volunteerId,label:'Liens bénévoles révoqués'}]);},
    listCommunications(editionId) {return db.prepare('SELECT * FROM communications WHERE edition_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1000').all().map(row=>({...JSON.parse(row.payload),id:row.id,volunteerId:row.volunteer_id,editionId:row.edition_id,email:row.email,status:row.status,scheduledAt:row.scheduled_at,attempts:row.attempts,lastError:row.last_error,leaseUntil:row.lease_until}));},
    enqueueCommunications(jobs,actor) {
      db.exec('BEGIN IMMEDIATE');try{
        if(db.prepare("SELECT COUNT(*) AS count FROM communications WHERE status IN ('draft','scheduled','sending')").get().count+jobs.length>5000)throw new HttpError(422,'La file contient trop de messages en attente.');
        for(const job of jobs)db.prepare('INSERT OR IGNORE INTO communications (id,campaign_id,volunteer_id,edition_id,email,status,scheduled_at,created_at,payload) VALUES (?,?,?,?,?,?,?,?,?)').run(job.id,job.campaignId,job.volunteerId,job.editionId,job.email,job.status,job.scheduledAt,now(),JSON.stringify(job));
        audit(actor,'communication.prepared',[{id:jobs[0]?.campaignId||'',label:`${jobs.length} message(s) préparé(s)`}]);db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    changeCommunication(id,status,actor) {
      const result=db.prepare("UPDATE communications SET status=?,lease_id=NULL,lease_until=NULL,last_error='' WHERE id=? AND (status IN ('draft','scheduled','error') OR (status='sending' AND lease_until<?))").run(status,id,now());
      if(!result.changes)throw new HttpError(409,'Ce message est déjà envoyé, annulé ou en cours de traitement.');audit(actor,`communication.${status}`,[{id,label:'État du message modifié'}]);
    },
    claimCommunication() {
      db.exec('BEGIN IMMEDIATE');try{
        const row=db.prepare("SELECT * FROM communications WHERE status='scheduled' AND scheduled_at<=? ORDER BY scheduled_at LIMIT 1").get(now());
        if(!row){db.exec('COMMIT');return null;}
        const leaseId=randomUUID();db.prepare("UPDATE communications SET status='sending',lease_id=?,lease_until=?,attempts=attempts+1 WHERE id=?").run(leaseId,now()+5*60000,row.id);db.exec('COMMIT');
        return {...JSON.parse(row.payload),id:row.id,volunteerId:row.volunteer_id,editionId:row.edition_id,email:row.email,leaseId};
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    finishCommunication(id,leaseId,status,error='') {db.prepare('UPDATE communications SET status=?,last_error=?,lease_until=NULL WHERE id=? AND lease_id=? AND status=\'sending\'').run(status,error.slice(0,500),id,leaseId);},
    close() { db.close(); },
  };
}

let storage;
export function readInitialState(env=process.env) {
  let path;
  try { path=privateResourcePath(env,'organization.json'); }
  catch(error) {
    if(!(error instanceof HttpError)||error.status!==404)throw error;
    path=resolve('data/organization.json');
  }
  return JSON.parse(readFileSync(/* turbopackIgnore: true */ path,'utf8'));
}

export function getStorage({ existing = false } = {}) {
  if (!storage) {
    const seed = readInitialState();
    const driver = process.env.GAUBRE_STORAGE_DRIVER || 'sqlite';
    if (driver === 'supabase') {
      storage = import('./supabase-storage.mjs').then(({ createSupabaseStorage }) => createSupabaseStorage({
        existing, url: process.env.SUPABASE_URL,
        secretKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
      }, seed)).then(db => { if (!existing) startAutomaticBackups(db); return db; }).catch(error => { storage = undefined; throw error; });
      return storage;
    }
    if (driver !== 'sqlite') throw Error('GAUBRE_STORAGE_DRIVER doit être « sqlite » ou « supabase ».');
    // Runtime database files are never build assets and must not be traced.
    const path = resolve(/* turbopackIgnore: true */ process.env.GAUBRE_DATABASE_PATH || '.storage/gaubretrail.sqlite');
    const publicPath = resolve('public');
    if (path === publicPath || path.startsWith(publicPath + sep)) throw Error('La base doit être stockée hors du dossier public.');
    const database = createStorage(path, seed, Date.now, { existing });
    if (!existing) startAutomaticBackups(database);
    storage = Promise.resolve(database);
  }
  return storage;
}
