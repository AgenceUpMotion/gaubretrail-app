import { routeProfile } from '../../map/kilometers.mjs';
import {routePosition,runnerPassageAt,clockMinutes} from '../../domain.js';

export function courseStops(state,course,coords){
  const stats = routeProfile(Array.isArray(coords[0]?.[0]) ? coords : [coords]);
  const stops=[],unplaced=[];
  for(const [collection,kind] of [['posts','Poste'],['aidStations','Ravito']]){
    for(const entry of state[collection]){
      if(entry.editionId!==course.editionId || (entry.courseIds?.length&&!entry.courseIds.includes(course.id)))continue;
      const name=[kind,entry.number,entry.name].filter(Boolean).join(' · ');
      const position=routePosition(coords,entry);
      if(!position||position.distanceKm>.1){
        if(entry.courseIds?.includes(course.id))unplaced.push(name);
        continue;
      }
      stops.push({key:collection+'-'+entry.id,name,progress:position.progress,km:position.progress*stats.distance});
    }
  }
  stops.sort((a,b)=>a.progress-b.progress);
  if(stats.distance>0)stops.push({key:'finish',name:'Arrivée',progress:1,km:stats.distance});
  return {stops,stats,unplaced};
}

export function simulatePassages(course,stops,gates=[],delay=0){
  return stops.map(stop=>{
    const gate=gates.find(g=>g.courseId===course.id&&g.point===stop.key);
    const cutoff=gate?clockMinutes(gate.time)+1440*gate.day:null;
    const first=runnerPassageAt(course,stop.progress,'firstDuration')+delay;
    const last=runnerPassageAt(course,stop.progress,'lastDuration')+delay;
    return {...stop,first,last,cutoff,late:gate&&last>cutoff?Math.ceil(last-cutoff):0};
  });
}

const milestones=[
  [-120,'Reconnaître les parcours et recenser les accès','Vérifier sur place les passages, les interlocuteurs et les démarches applicables.'],
  [-60,'Ouvrir les candidatures bénévoles','Préparer les créneaux, les effectifs et les contacts utiles.'],
  [-30,'Valider les parcours et leurs horaires','Importer les traces puis contrôler les postes et les barrières horaires.'],
  [-21,'Répartir les équipes et les relèves','Vérifier les disponibilités et préparer les remplacements.'],
  [-7,'Faire confirmer les missions','Envoyer les liens individuels et relancer les personnes sans réponse.'],
  [-3,'Actualiser les effectifs Njuko et les achats','Revoir les marges, les conditionnements et les livraisons.'],
  [-1,'Distribuer le roadbook et préparer le PC','Vérifier les consignes, les contacts et les copies hors connexion.'],
  [0,'Pointer les équipes et ouvrir les postes','Signaler les absences et suivre les remplacements au PC.'],
  [1,'Organiser le retour du matériel et le bilan','Rapprocher le matériel livré et récupéré. Recueillir les retours des équipes.']
];
export function preparationTasks(date,tasks){
  const day=Date.parse(date+'T12:00:00Z');
  if(!Number.isFinite(day))return [];
  return milestones.map(([offset,title,notes])=>({
    id:'preparation-'+offset,title,notes,status:'todo',responsible:'',
    dueDate:new Date(day+offset*86400000).toISOString().slice(0,10)
  })).filter(item=>!tasks.some(t=>t.id===item.id||t.title===item.title));
}
