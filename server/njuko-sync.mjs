import {applySummary} from '../lib/feeds.mjs';
import {feedConfiguration,fetchFeed,serverSettings} from './feeds.mjs';
import {njukoVault} from './njuko-vault.mjs';

// One execution. The caller schedules runs and handles the non-zero exit code.
export async function syncNjuko(db,env,club=null,read=fetchFeed){
  const scope=club?'club:'+club.slug:'main';
  const results=[];
  const selected=state=>state.courses.filter(c=>c.feeds?.njuko?.scheduled===true);
  const ids=new Set(selected((await db.read()).state).map(c=>c.editionId));
  for(const id of ids){
    try{
      const {state,revision}=await db.read();
      const edition=state.editions.find(e=>e.id===id);
      if(!edition||edition.registration==='archived')continue;
      const courses=selected(state).filter(c=>c.editionId===id);
      if(!courses.length)continue;
      const fixed=serverSettings(env,scope,id);
      const vault=fixed?null:njukoVault(env,club?'club:'+club.dbid:'main',id);
      const cfg=feedConfiguration(env,scope,id,vault?.read());
      const {summary,at}=await read(cfg);
      if(summary.missing)throw Error('Incomplete');
      const mapping=new Map();
      let changed=false;
      for(const course of courses){
        const previous=course.feeds.njuko;
        const match=summary.groups.find(g=>g.id===previous.id);
        if(!previous.id || !match || match.team || mapping.has(match.id) ||
           previous.count!==course.participants || match.count<previous.count)throw Error('Review required');
        mapping.set(match.id,course.id);
        if(match.count!==previous.count)changed=true;
      }
      if(changed){
        const links=Object.fromEntries(summary.groups.map(g=>[g.id,mapping.get(g.id)||'ignore']));
        const next=applySummary(state,id,'njuko',summary,links,at);
        for(const c of next.courses)if(mapping.get(c.feeds?.njuko?.id)===c.id)c.feeds.njuko.scheduled=true;
        if(vault && feedConfiguration(env,scope,id,vault.read()).scope!==cfg.scope)throw Error('Connection changed');
        await db.save(next,revision,{id:'njuko',name:'Njuko'},'njuko.sync');
      }
      results.push({scope,id,status:changed?'updated':'unchanged'});
    }catch{results.push({scope,id,status:'review'});}
  }
  return results;
}
