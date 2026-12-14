import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, join, relative, isAbsolute } from 'node:path';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { createStorage } from './state-storage.mjs';
import { hashPassword } from './passwords.mjs';
import { startAutomaticBackups } from './backup-archive.mjs';
import { HttpError } from './errors.mjs';
import { collections } from '../domain.js';

const digest = value => createHash('sha256').update(value).digest('hex');
const validSlug = slug => typeof slug === 'string' && /^[a-z][a-z0-9-]{1,39}[a-z0-9]$/.test(slug);
const week = 7 * 86400000;

function emptyState({ name, contact, event, date, site, season }) {
  const template = JSON.parse(readFileSync(resolve('data/organization.json'), 'utf8'));
  const empty = Object.fromEntries(collections.map(key=>[key, []]));
  return { ...empty, schemaVersion: 3, equipmentTypes: template.equipmentTypes, providerTypes: template.providerTypes,
    settings: { association: { name, contact } },
    editions: [{ id: randomUUID(), season, name:event, date, site, year:Number(date.slice(0,4)), registration:'draft' }] };
}

// Each host has a separate cookie jar, database, users, throttles and archives.
// No database name, host override or filesystem path can be supplied by a client.
export function createClubs(env) {
  const domain = env.GAUBRE_CLUB_DOMAIN?.toLowerCase();
  if (!domain || !/^[a-z0-9.-]+(:\d+)?$/.test(domain) || !env.GAUBRE_APP_ORIGIN || !env.GAUBRE_CLUB_DIRECTORY) throw Error('Configuration des associations incomplète.');
  const main = new URL(env.GAUBRE_APP_ORIGIN);
  if (env.NODE_ENV === 'production' && main.protocol !== 'https:') throw Error('HTTPS requis.');
  const dir = resolve(/* turbopackIgnore: true */ env.GAUBRE_CLUB_DIRECTORY);
  const rel = relative(resolve('public'),dir);
  if (!isAbsolute(rel) && !rel.startsWith('..')) throw Error('Répertoire des clubs public interdit.');
  mkdirSync(dir, {recursive:true, mode:0o700});
  const registry = new DatabaseSync(join(dir,'registry.sqlite'), {timeout:5000});
  registry.exec("CREATE TABLE IF NOT EXISTS clubs(slug TEXT PRIMARY KEY, token TEXT UNIQUE, expires INTEGER NOT NULL, dbid TEXT UNIQUE, name TEXT)");
  const open = new Map();
  const origin = slug => main.protocol+'//'+slug+'.'+domain;
  const row = slug => registry.prepare('SELECT * FROM clubs WHERE slug=?').get(slug);
  function resolveHost(host) {
    if (host === main.host) return null;
    const slug = host?.split('.')[0];
    if (!validSlug(slug) || host !== slug+'.'+domain) throw new HttpError(404,'Espace inconnu.');
    const record = row(slug);
    if (!record || (!record.dbid && record.expires <= Date.now())) throw new HttpError(404,'Espace inconnu ou invitation expirée.');
    return { ...record, origin:origin(slug) };
  }
  function invite(slug) {
    if (!validSlug(slug) || ['www','admin','api','mail','app'].includes(slug) || origin(slug)===main.origin) throw new HttpError(422,'Identifiant indisponible. Utilisez 3 à 41 caractères minuscules.');
    const token = randomBytes(32).toString('hex'), expires = Date.now()+week;
    const result = registry.prepare('INSERT INTO clubs(slug,token,expires) VALUES (?,?,?) ON CONFLICT(slug) DO UPDATE SET token=excluded.token,expires=excluded.expires WHERE clubs.dbid IS NULL').run(slug,digest(token),expires);
    if (!result.changes) throw new HttpError(409,'Cette association existe déjà.');
    return { url:origin(slug)+'/#activation='+token,expires };
  }
  async function activate(record, data) {
    const { token, name, contact, event, date, site, season, username, password } = data || {};
    if (record.dbid || typeof token!=='string' || record.token!==digest(token) || record.expires<=Date.now()) throw new HttpError(403,'Invitation invalide ou expirée.');
    if (![name,site,event,contact].every(s=>typeof s==='string' && s.trim() && s.length<=100) ||
        !/^\S+@\S+\.\S+$/.test(contact) || !['summer','winter'].includes(season) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date ||
        typeof username!=='string'|| !/^[a-z0-9._+@-]{3,100}$/.test(username) ||
        typeof password!=='string' || password.length<12 || password.length>256) throw new HttpError(422,'Vérifiez les coordonnées, la date et les identifiants.');
    const passwordHash = await hashPassword(password);
    registry.exec('BEGIN IMMEDIATE');
    try {
      const current=row(record.slug);
      if (current?.token!==record.token || current.expires<=Date.now()) throw new HttpError(409,'Invitation périmée ou déjà utilisée.');
      const dbid=randomUUID(), db=createStorage(join(dir,dbid+'.sqlite'),emptyState(data));
      try {
        db.saveUser({id:randomUUID(),username,passwordHash,name,role:'admin',active:true},{id:'setup',name:'Activation'});
      } finally {db.close();}
      registry.prepare('UPDATE clubs SET token=NULL, dbid=?, name=? WHERE slug=?').run(dbid,name,record.slug);
      registry.exec('COMMIT');
    } catch (error) {registry.exec('ROLLBACK');throw error;}
  }
  function storage(record) {
    if (!record.dbid) throw new HttpError(403,'Activation nécessaire.');
    if (!open.has(record.dbid)) {
      const path=join(dir,record.dbid+'.sqlite');
      if(!existsSync(path))throw new HttpError(503,'Base de l’association indisponible.');
      const db=createStorage(path,JSON.parse(readFileSync(resolve('data/organization.json'),'utf8')),Date.now,{existing:true});
      if (env.GAUBRE_BACKUP_DIRECTORY) startAutomaticBackups(db,{...env,GAUBRE_BACKUP_DIRECTORY:join(env.GAUBRE_BACKUP_DIRECTORY,record.dbid)});
      open.set(record.dbid,db);
    }
    return open.get(record.dbid);
  }
  return {resolveHost,invite,activate,storage,
    list:()=>registry.prepare('SELECT slug,name,expires FROM clubs ORDER BY slug').all().map(r=>({...r,origin:origin(r.slug)})),
    close(){for(const db of open.values())db.close();registry.close();}};
}
