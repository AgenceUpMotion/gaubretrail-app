import { parseCSV } from '../contacts.js';
import { normalize } from '../domain.js';

export const aliases={
  race:['epreuve','parcours','contest','contestname','distance','competition','competitionname','course','race','formname','nomdelepreuve'],
  key:['registrationid','bib','dossard','numerodedossard','bibnumber','idinscription','id','participantid'],
  status:['statut','status','etat','registrationstatus','resultstatus'],
};
const canonical=value=>normalize(value).replace(/[^a-z0-9]/g,'');
const valueOf=(obj,path)=>String(path||'').split('.').reduce((value,k)=>value && Object.hasOwn(value,k)?value[k]:undefined,obj);
const stringValue=value=>typeof value==='number'||typeof value==='string'?String(value).trim().slice(0,120):'';
export function rowsFromText(text,config={}) {
  text=text.replace(/^\uFEFF/,'').trim();
  let rows;
  if (/^[\[{]/.test(text)) {
    const data=JSON.parse(text);
    rows=config.path?valueOf(data,config.path):Array.isArray(data)?data:data?.items??data?.registrations??data?.results??data?.data;
    if(data.next || data.hasMore || data.links?.next || data.meta?.hasNextPage || data.pagination?.next || (Number.isFinite(data.total)&&data.total>rows?.length)) throw Error('Flux paginé. Configurez une liste complète avant import.');
  } else {
    const [header,...entries]=parseCSV(text);
    if(!header || header.length<2 || new Set(header).size!==header.length || entries.some(r=>r.length!==header.length)) throw Error('Colonnes CSV incohérentes.');
    rows=entries.map(r=>Object.fromEntries(header.map((k,i)=>[k.trim(),r[i]])));
  }
  if(!Array.isArray(rows)||!rows.length||rows.length>50000||rows.some(r=>!r||typeof r!=='object'))throw Error('Liste absente, vide ou trop volumineuse.');
  return rows;
}
export function guessColumns(columns) {
  return Object.fromEntries(Object.entries(aliases).map(([field,names])=>[field,names.map(name=>columns.find(c=>canonical(c)===name)).find(Boolean)??'']));
}
export function normalizeRows(rows,fields) {
  const mapping=fields||guessColumns(Object.keys(rows[0]));
  if(!mapping.race||!mapping.key)throw Error('Associez les colonnes épreuve et identifiant.');
  return rows.map(row=>Object.fromEntries(Object.keys(aliases).map(k=>[k,stringValue(valueOf(row,mapping[k]))])));
}
export function summarize(rows,source,excluded=[]) {
  const groups=new Map(),ignored=new Set(['annule','annulee','cancelled','canceled','refunded','rembourse','remboursee','rejected','refuse','unpaid','pending','enattente','impaye',...excluded.map(canonical)]);
  let skipped=0,duplicates=0,missing=0;
  for(const row of rows) {
    if(source==='njuko'&&ignored.has(canonical(row.status))){skipped++;continue;}
    if(!row.race||!row.key){missing++;continue;}
    if(!groups.has(row.race))groups.set(row.race,new Map());
    const entries=groups.get(row.race);
    if(entries.has(row.key))duplicates++;
    entries.set(row.key,row);
  }
  return {skipped,duplicates,missing,groups:[...groups].map(([race,people])=>{
    const list=[...people.values()];
    return {race,count:list.length};
  })};
}
export function applySummary(state,editionId,source,summary,mapping,at) {
  if(summary.missing || !summary.groups.length) throw Error('Corrigez les lignes incomplètes avant de continuer.');
  const used=new Set(),next=structuredClone(state);
  for(const group of summary.groups){
    const id=mapping[group.id??group.race];
    if(id==='ignore')continue;
    if(group.team)throw Error('Effectifs par équipe à vérifier manuellement.');
    const course=next.courses.find(c=>c.id===id&&c.editionId===editionId);
    if(!course || used.has(id))throw Error('Choisissez un parcours distinct pour chaque épreuve ou ignorez-la.');
    used.add(id);
    if(source==='njuko')course.participants=group.count;
    course.feeds={...course.feeds,[source]:{...group,at}};
  }
  if(!used.size)throw Error('Aucun parcours sélectionné.');
  return next;
}
