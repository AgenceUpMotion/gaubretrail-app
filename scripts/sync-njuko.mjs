import {clubDirectory,createClubs} from '../server/clubs.mjs';
import {getStorage} from '../server/state-storage.mjs';
import {syncNjuko} from '../server/njuko-sync.mjs';

if(process.env.GAUBRE_NJUKO_SYNC!=='1')throw Error('Synchronisation désactivée sur ce serveur.');
process.env.GAUBRE_BACKUP_DIRECTORY='';
async function run(db,club){
  const results=await syncNjuko(db,process.env,club);
  for(const result of results){
    console.log(JSON.stringify(result));
    if(result.status==='review')process.exitCode=1;
  }
}
let main;
try{
  if (process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.RAILWAY_SERVICE_ID) await import('./railway-env.mjs');
  main=await getStorage({ existing: true });
  await run(main,null);
}catch{console.error('Espace principal indisponible.');process.exitCode=1;}
finally{await main?.close();}
if(clubDirectory(process.env)){
  const clubs=createClubs(process.env);
  try{
    for(const entry of clubs.list().filter(r=>r.name)){
      try{
        const club=entry.managed?clubs.resolveManaged(entry.slug):clubs.resolveHost(new URL(entry.origin).host);
        await run(clubs.storage(club),club);
      }catch{console.error('Espace indisponible',entry.slug);process.exitCode=1;}
    }
  }finally{clubs.close();}
}
