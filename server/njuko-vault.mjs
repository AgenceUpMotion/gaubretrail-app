import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { resolve, relative, isAbsolute, join } from 'node:path';
import { HttpError } from './errors.mjs';

// The vault is independent of planning snapshots, exports and the public API.
export function njukoVault(env, scope, editionId) {
  const directory=env.GAUBRE_NJUKO_DIRECTORY, secret=env.GAUBRE_NJUKO_KEY;
  if(!directory || !/^[a-f0-9]{64}$/i.test(secret||'') || secret===env.GAUBRE_BACKUP_KEY)return null;
  const dir=resolve(/* turbopackIgnore: true */ directory);
  const rel=relative(resolve('public'),dir);
  if(!isAbsolute(rel) && !rel.startsWith('..'))throw new HttpError(503,'Répertoire privé nécessaire.');
  const key=Buffer.from(secret,'hex');
  const binding=JSON.stringify([scope,editionId]);
  function query(run) {
    mkdirSync(dir,{recursive:true,mode:0o700});
    const db=new DatabaseSync(join(dir,'njuko.sqlite'),{timeout:5000});
    try{
      db.exec('PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS credentials (binding TEXT PRIMARY KEY, iv BLOB, tag BLOB, payload BLOB)');
      return run(db);
    }finally{db.close();}
  }
  return {
    read(){
      const row=query(db=>db.prepare('SELECT * FROM credentials WHERE binding=?').get(binding));
      if(!row)return null;
      try{
        const decoder=createDecipheriv('aes-256-gcm',key,row.iv);
        decoder.setAAD(Buffer.from(binding));
        decoder.setAuthTag(row.tag);
        return JSON.parse(Buffer.concat([decoder.update(row.payload),decoder.final()]).toString('utf8'));
      }catch{throw new HttpError(503,'Clé de déchiffrement Njuko incorrecte ou données altérées.');}
    },
    save(config){
      const iv=randomBytes(12),encoder=createCipheriv('aes-256-gcm',key,iv);
      encoder.setAAD(Buffer.from(binding));
      const payload=Buffer.concat([encoder.update(JSON.stringify(config),'utf8'),encoder.final()]);
      query(db=>db.prepare('INSERT OR REPLACE INTO credentials VALUES (?,?,?,?)').run(binding,iv,encoder.getAuthTag(),payload));
    },
    clear(){query(db=>db.prepare('DELETE FROM credentials WHERE binding=?').run(binding));},
  };
}
