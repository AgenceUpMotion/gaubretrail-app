import { createHash } from 'node:crypto';
import { HttpError } from './errors.mjs';

// njuko II Front / Back API 1.6.12. All origins and paths are server controlled.
const BACK='https://api.njuko.com';
const FRONT='https://front-api.njuko.com';
const tokenCache=new Map();
const idOf=record=>typeof record==='string'?record:record?._id;
const validId=value=>typeof value==='string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value);
function title(record) {
  const name=record?.name;
  return String((typeof name==='string'?name:Array.isArray(name)?(name.find(t=>t.language==='fr'||t.locale==='fr_FR')||name[0])?.translation:null)||record.reportName||record._id).slice(0,120);
}
export function serverSettings(env,scope,editionId) {
  let settings;
  try {settings=JSON.parse(env.GAUBRE_NJUKO || '{}');}
  catch{throw new HttpError(503,'Configuration Njuko incorrecte.');}
  return settings?.[scope]?.[editionId];
}
export function normalizeSettings(input) {
  const clean={};
  for(const key of ['token','editionId','slug','structure','username','password']){
    const value=input?.[key];
    if(value==null || value==='')continue;
    if(typeof value!=='string' || value.length>8192)throw new HttpError(422,'Paramètre Njuko incorrect.');
    clean[key]=key==='password'?value:value.trim();
  }
  if(!clean.token && !(clean.username && clean.password))throw new HttpError(422,'Précisez le jeton ou les identifiants Njuko.');
  if(clean.token){delete clean.username;delete clean.password;}
  if(Boolean(clean.editionId)===Boolean(clean.slug) || !validId(clean.editionId||clean.slug) || (clean.structure && !validId(clean.structure)))throw new HttpError(422,'Indiquez un seul identifiant ou slug d’édition Njuko valide et vérifiez la structure.');
  return clean;
}
export function feedConfiguration(env,scope,editionId,local) {
  const config=serverSettings(env,scope,editionId)??local;
  if(!config)throw new HttpError(503,'Accès Njuko à configurer pour cette édition.');
  const cfg=normalizeSettings(config);
  return {...cfg,scope:createHash('sha256').update(JSON.stringify([scope,editionId,cfg])).digest('hex')};
}

async function json(fetcher,url,token,body){
  const res=await fetcher(url,{method:body?'POST':'GET',signal:AbortSignal.timeout(20000),cache:'no-store',redirect:'error',
    headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})});
  if(!res.ok){
    await res.body?.cancel();
    throw new HttpError(res.status===401?401:502,'Lecture Njuko refusée (HTTP '+res.status+'). Vérifiez les accès et la structure.');
  }
  const reader=res.body.getReader(),chunks=[];
  let size=0;
  while(true){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>24*1024*1024){await reader.cancel();throw new HttpError(413,'Réponse Njuko supérieure à 24 Mo.');}
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function authenticate(cfg,fetcher){
  const entry=tokenCache.get(cfg.scope);
  if(entry&&entry.until>Date.now())return entry.token;
  let token=cfg.token || (await json(fetcher,BACK+'/user/authenticate',null,{username:cfg.username,password:cfg.password})).token;
  if(!token) throw new HttpError(502,'Jeton Njuko absent.');
  if(cfg.structure)token=(await json(fetcher,BACK+'/user/change-structure',token,{structure:cfg.structure})).token;
  if(!token)throw new HttpError(502,'Structure Njuko inaccessible.');
  if(cfg.scope && !cfg.token){
    if(tokenCache.size>=256)tokenCache.delete(tokenCache.keys().next().value);
    tokenCache.set(cfg.scope,{token,until:Date.now()+4*86400000});
  }
  return token;
}

export function njukoSummary(editionId,competitions,registrations) {
  if(!Array.isArray(competitions)||!Array.isArray(registrations))throw new HttpError(502,'Liste Njuko incomplète ou paginée. Import interrompu.');
  const groups=new Map(), latest=new Map();
  let duplicates=0,skipped=0,missing=0;
  for(const competition of competitions){
    if(!validId(competition._id) || (competition.edition && idOf(competition.edition)!==editionId))throw new HttpError(502,'Épreuve étrangère à cette édition.');
    const { _id:id }=competition;
    groups.set(id,{id,race:title(competition),count:0,team:competition.competitionType==='TEAM'});
  }
  for(const registration of registrations){
    const id=registration._id || registration.code;
    if(!validId(id) || (registration.edition && idOf(registration.edition)!==editionId)){missing++;continue;}
    const old=latest.get(id);
    if(old){duplicates++;if(old.updated_at>registration.updated_at)continue;}
    latest.set(id,registration);
  }
  for(const r of latest.values()){
    if(r.isDeleted===true||r.isDeleted==='true'||r.isRegistered===false||r.isRegistered==='false'){skipped++;continue;}
    if(![false,'false'].includes(r.isDeleted)||![true,'true'].includes(r.isRegistered)){missing++;continue;}
    const group=groups.get(idOf(r.competition));
    if(group)group.count++;else missing++;
  }
  return {groups:[...groups.values()],duplicates,missing,skipped};
}
export async function fetchFeed(cfg,fetcher=fetch){
  try{
    const id=cfg.editionId || (await json(fetcher,FRONT+'/edition/url/'+encodeURIComponent(cfg.slug)))._id;
    if(!validId(id))throw new HttpError(502,'Édition Njuko introuvable.');
    const token=await authenticate(cfg,fetcher);
    const [competitions,registrations]=await Promise.all(['competitions-for-edition','registrations'].map(path=>json(fetcher,BACK+'/'+path+'/'+id,token)));
    return {summary:njukoSummary(id,competitions,registrations),at:new Date().toISOString()};
  }catch(error){
    if(error.status===401){tokenCache.delete(cfg.scope);throw new HttpError(502,error.message);}
    if(error instanceof HttpError)throw error;
    throw new HttpError(502,'Données Njuko indisponibles ou non reconnues.');
  }
}
