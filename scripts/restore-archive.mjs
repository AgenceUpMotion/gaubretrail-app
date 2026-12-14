import { DatabaseSync } from 'node:sqlite';
import { closeSync, openSync, existsSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { resolve, relative, isAbsolute } from 'node:path';
import { readBackupArchive } from '../server/backup-archive.mjs';
import { createStorage } from '../server/state-storage.mjs';
import { validPasswordHash } from '../server/passwords.mjs';

// Offline only. Never open the configured live database or overwrite a target.
export async function restoreArchive(file,key,destination){
  const archive=await readBackupArchive(file,key);
  const {revision,state,applications,users}=archive;
  if(archive.format!=='gaubretrail-private-v1'||!Array.isArray(applications)||!Array.isArray(users)||
    !Number.isSafeInteger(revision)||revision<1)throw Error('Archive privée incomplète.');
  const path=resolve(destination),rel=relative(resolve('public'),path);
  if(!/\.sqlite$/i.test(path)||(!isAbsolute(rel)&&!rel.startsWith('..')))throw Error('Choisissez un nouveau fichier .sqlite privé.');
  if(['-wal','-shm','-journal'].some(ext=>existsSync(path+ext)))throw Error('Fichiers SQLite déjà présents.');
  closeSync(openSync(path,'wx',0o600));
  createStorage(path,state).close();
  const db=new DatabaseSync(path);
  try{
    db.exec('BEGIN IMMEDIATE');
    db.prepare('UPDATE state SET revision=? WHERE id=1').run(revision);
    const addUser=db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?,?)');
    for(const user of users){
      if(!validPasswordHash(user.passwordHash)||!['admin','organizer'].includes(user.role)||typeof user.active!=='boolean')throw Error('Compte invalide.');
      addUser.run(user.id,user.username,user.name,user.role,Number(user.active),user.passwordHash,user.version);
    }
    const addApplication=db.prepare('INSERT INTO applications VALUES (?,?,?,?,?,?)');
    for(const a of applications){
      addApplication.run(a.id,a.email,a.editionId,a.status||'pending',Date.parse(a.submittedAt||archive.createdAt),JSON.stringify(a));
    }
    db.exec('COMMIT');
    if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Échec du contrôle SQLite.');
  }finally{db.close();}
  const restored=createStorage(path,state,Date.now,{existing:true});
  try{
    const copy=restored.exportArchive();
    const sorted=items=>items.slice().sort((a,b)=>a.id.localeCompare(b.id));
    if(copy.revision!==revision||!isDeepStrictEqual(copy.state,state)||!isDeepStrictEqual(sorted(copy.applications),sorted(applications))||
      !isDeepStrictEqual(sorted(copy.users),sorted(users)))throw Error('Relecture différente de l’archive.');
  }finally{restored.close();}
  return revision;
}
