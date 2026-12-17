import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Feedback from '../../components/ui/Feedback';
import {useWrite,useTraces} from './hooks';
export {default as Timeline} from './Timeline';
import {preparationTasks} from './checkpoints.mjs';
import Modal from '../../components/ui/Modal';
import ActionIcon from '../../components/ui/ActionIcon';
import { label, uid } from '../../domain.js';
import { participates } from '../../lib/participation.mjs';
import { raceOperations, updateRaceOperations } from '../../lib/race-state.mjs';
import { downloadFile } from '../../lib/download.mjs';
import { operationalOverview, presenceLabels, postStateLabels, incidentLabels, materialPlan, supplyPlan, communicationTemplates, renderCommunication } from './model.mjs';
import { printDocument, roadbookDocument } from './documents.mjs';
import VolunteerPositions from './VolunteerPositions';

function Messages({action}) { return <><Feedback message={action.error} kind="error"/><Feedback message={action.busy?'Enregistrement\u2026':action.notice} kind={action.busy?'loading':'success'}/></>; }

export function Roadbook({state,editionId,repo}) {
  const [includeContacts,setIncludeContacts]=useState(false),[error,setError]=useState('');
  const assets=useTraces(state,editionId),edition=state.editions.find(e=>e.id===editionId),overview=operationalOverview(state,editionId);
  const output=print=>{setError('');try{const html=roadbookDocument(state,editionId,{...assets,includeContacts,revision:repo.revision});if(print)printDocument(html);else downloadFile('kelpost-roadbook.html',html,'text/html;charset=utf-8');}catch(failure){setError(failure.message);}};
  return <section aria-label="Roadbook de l’édition"><div className="race-feature-intro"><span className="eyebrow">DOSSIER ORGANISATEUR</span><h1>Le roadbook de {edition.name}</h1><p>Un document commun : parcours, profils, horaires, postes, équipe, ravitaillements et matériel.</p></div><div className="org-kpis"><article><span>parcours</span><b>{state.courses.filter(c=>c.editionId===editionId).length}</b></article><article><span>postes</span><b>{overview.posts.length}</b></article><article><span>postes à renforcer</span><b>{overview.uncovered.length}</b></article></div><div className="dashboard-card"><h2>Préparer le document</h2><label className="org-check"><input type="checkbox" checked={includeContacts} onChange={event=>setIncludeContacts(event.target.checked)}/>Version PC avec annuaire privé, téléphones et main courante</label><p>La version terrain contient les noms et les consignes. Vérifiez le texte libre avant diffusion à l’équipe.</p><div className="race-actions"><button className="primary-button" disabled={assets.loading} onClick={()=>output(false)}>Télécharger le roadbook hors connexion</button><button disabled={assets.loading} onClick={()=>output(true)}>Imprimer / enregistrer en PDF</button></div>{assets.loading&&<p role="status">Chargement des tracés…</p>}{assets.warnings.map(warning=><p key={warning} role="status">{warning}</p>)}{error&&<p role="alert">{error}</p>}</div></section>;
}

export function RaceControl(props) {
  const {state,editionId,onReload}=props,action=useWrite(props),overview=operationalOverview(state,editionId),ops=overview.ops;
  const [editing,setEditing]=useState(null),[filter,setFilter]=useState('active'),[auto,setAuto]=useState(true),[dirty,setDirty]=useState(false),[synced,setSynced]=useState(new Date());
  const [section,setSection]=useState('overview');
  const messageCount=ops.incidents.filter(i=>i.volunteerReportKind==='message'&&i.status!=='closed').length;
  const incidentCount=ops.incidents.filter(i=>i.volunteerReportKind!=='message'&&i.status!=='closed').length;
  const sections=[['overview','Supervision'],['presence','Présences'],...(props.repo.remote?[['gps','Positions GPS']]:[]),['incidents','Main courante'+(incidentCount?' · '+incidentCount:'')],['messages','Messages'+(messageCount?' · '+messageCount:'')]];
  function selectSection(id){if(!action.busy)setSection(id);}
  const latest=useRef({onReload,busy:false,dirty:false});latest.current={onReload,busy:action.busy,dirty};
  useEffect(()=>{setSynced(new Date());},[state]);
  useEffect(()=>{if(!auto)return;const timer=setInterval(()=>{if(!latest.current.busy&&!latest.current.dirty)latest.current.onReload().catch(error=>action.setError(error.message));},30000);return()=>clearInterval(timer);},[auto,editionId]);
  const change=fn=>action.write(updateRaceOperations(state,editionId,fn));
  async function saveIncident(event) {
    event.preventDefault();const values=new FormData(event.currentTarget),record={...editing,id:editing?.id||uid(),title:values.get('title'),description:values.get('description'),kind:values.get('kind'),severity:values.get('severity'),postId:values.get('postId')||'',bib:values.get('bib')||'',responsible:values.get('responsible')||'',status:editing?.status||'open'};
    if(await change(ops=>{const index=ops.incidents.findIndex(i=>i.id===record.id);if(index>=0)ops.incidents[index]=record;else ops.incidents.unshift(record);})){setEditing(null);setDirty(false);}
  }
  return <section className="race-desk" aria-label="PC course" onInput={event=>{if(event.target.closest('form'))setDirty(true);}}>
    <div className="race-feature-intro">
      <h1>PC course</h1>
      <p>Suivez les présences, les remplacements et les événements de l’édition.</p>
    </div>
    <div className="reference-live-hero"><div><span className="eyebrow">KELPOST LIVE · SUIVI OPÉRATIONNEL</span><h2>Tout le terrain, en un coup d’œil.</h2><p>La couverture distingue les personnes prévues, présentes et absentes. Le pointage se renseigne mission par mission.</p></div><button onClick={()=>props.onNavigate('live')}><ActionIcon name="clock"/>Simulation des passages</button></div>
    <div className="race-actions race-desk-actions">
      <button onClick={()=>props.onNavigate('roadbook')}><ActionIcon name="file"/>Consulter le roadbook</button>
      <button disabled={action.busy||dirty} onClick={()=>onReload().catch(error=>action.setError(error.message))}><ActionIcon name="refresh"/>Actualiser le PC</button>
      <label className="org-check"><input type="checkbox" checked={auto} onChange={event=>setAuto(event.target.checked)}/>Actualisation toutes les 30 secondes</label>
      <small>Dernière synchronisation · {synced.toLocaleTimeString('fr-FR')}{dirty?' · suspendue pendant la saisie':''}</small>
    </div>
    <nav className="kp-section-tabs pc-section-tabs" aria-label="Navigation du PC course">
      {sections.map(([id,title])=><button type="button" key={id} disabled={action.busy} aria-current={section===id?'page':undefined} onClick={()=>selectSection(id)}>{title}</button>)}
    </nav>
    <Messages action={action}/>
    <div className="pc-nav-panel" hidden={section!=='overview'}>
    <div className="org-kpis">{[[`${overview.present} / ${overview.active.length}`,'Affectations sur place'],[overview.confirmed,'Présences confirmées'],[overview.absent,'Absences signalées'],[overview.incidents.length,'Événements ouverts']].map(([value,title])=><article key={title}><span>{title}</span><b>{value}</b></article>)}</div>
    {overview.replacements.length > 0 && <section className="dashboard-card relief-alert">
      <h2>Remplacements à trouver</h2>
      {overview.replacements.map(({post,slot,missing}) => <p key={post.id+slot.date+slot.start}>
        <strong>{post.number} · {post.name}</strong> · {slot.date} · {slot.start}–{slot.endDate && slot.endDate+' '}{slot.end} · {missing} à remplacer{' '}
        <button disabled={dirty || action.busy} onClick={() => props.onNavigate('posts',post.id)}>Voir les affectations du poste {post.number}</button>
      </p>)}
    </section>}
    <form className="org-form dashboard-card" key={JSON.stringify(ops.pcContact)} onSubmit={async event=>{event.preventDefault();const values=new FormData(event.currentTarget);if(await change(ops=>{ops.pcContact={name:values.get('name'),phone:values.get('phone')};}))setDirty(false);}}><h2>Contact du PC</h2><div className="org-form-grid"><label>Nom du responsable<input name="name" maxLength={120} defaultValue={ops.pcContact.name||''}/></label><label>Téléphone<input name="phone" type="tel" maxLength={50} defaultValue={ops.pcContact.phone||''}/></label></div><button disabled={action.busy}>Enregistrer le contact</button></form>
    </div>
    {section==='gps'&&props.repo.remote&&<VolunteerPositions repo={props.repo} editionId={editionId}/>}
    {['incidents','messages'].map(mode=>{
      const isMessage=mode==='messages';
      const entries=ops.incidents.filter(i=>(i.volunteerReportKind==='message')===isMessage);
      return <section key={mode} className="dashboard-card pc-nav-panel" hidden={section!==mode}><div className="race-section-heading"><h2>{isMessage?'Messages des bénévoles':'Main courante'}</h2>{!isMessage&&<button className="primary-button" disabled={action.busy} onClick={()=>{setEditing({kind:'incident',severity:'warning'});setDirty(true);}}>+ Signaler un événement</button>}</div><label>Afficher<select value={filter} onChange={event=>setFilter(event.target.value)}><option value="active">{isMessage?'Messages ouverts':'Événements ouverts'}</option><option value="all">{isMessage?'Tous les messages':'Tous les événements'}</option></select></label>{entries.filter(i=>filter==='all'||i.status!=='closed').map(incident=><article className={`race-incident severity-${incident.severity}`} key={incident.id}><header><strong>{incident.title}</strong><span>{incident.createdAt?new Date(incident.createdAt).toLocaleString('fr-FR'):'En cours de synchronisation'} · {incident.createdBy||'Équipe'}</span></header><p>{incident.description}</p>{incident.position&&<p><a target="_blank" rel="noreferrer" href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(incident.position.lat+','+incident.position.lng)}>Position jointe au signalement ↗</a> · précision {Math.round(incident.position.accuracy)} m</p>}
    {incident.volunteerReportKind&&<details><summary>Répondre au bénévole</summary><form onSubmit={async event=>{
      event.preventDefault();const reply=String(new FormData(event.currentTarget).get('reply')||'').trim();
      if(reply&&await change(ops=>{ops.incidents.find(i=>i.id===incident.id).volunteerReply=reply;}))setDirty(false);
    }}><label>Réponse privée<textarea name="reply" required maxLength={2000} defaultValue={incident.volunteerReply||''}/></label><button disabled={action.busy}>Envoyer la réponse</button></form></details>}
    <p>{state.posts.find(p=>p.id===incident.postId)?.name||'Événement général'}{incident.bib?` · Dossard ${incident.bib}`:''} · Responsable : {incident.responsible||'À attribuer'}</p><div className="race-actions"><label>État<select disabled={action.busy} value={incident.status} onChange={event=>change(ops=>{ops.incidents.find(i=>i.id===incident.id).status=event.target.value;})}>{Object.entries(incidentLabels).map(([value,title])=><option value={value} key={value}>{title}</option>)}</select></label><button disabled={action.busy} onClick={()=>{setEditing(incident);setDirty(true);}}>Modifier</button><details><summary>Historique</summary>{incident.history?.map((entry,i)=><p key={i}>{new Date(entry.at).toLocaleString('fr-FR')} · {entry.by} · {incidentLabels[entry.status]}</p>)}</details></div></article>)}{!entries.filter(i=>filter==='all'||i.status!=='closed').length&&<p>{isMessage?'Aucun message à afficher.':'Aucun événement à afficher.'}</p>}</section>;
    })}
    <section className="dashboard-card pc-nav-panel" hidden={section!=='presence'}><h2>Postes et présence des équipes</h2>{overview.posts.map(post=><article className="race-post" key={post.id}><header><h3>{post.number} · {post.name}</h3><label>État du poste<select disabled={action.busy} value={ops.posts[post.id]?.status||'planned'} onChange={event=>change(ops=>{ops.posts[post.id]={status:event.target.value};})}>{Object.entries(postStateLabels).map(([value,title])=><option value={value} key={value}>{title}</option>)}</select></label></header>{overview.assignments.filter(a=>a.postId===post.id).map(assignment=>{const volunteer=state.volunteers.find(v=>v.id===assignment.volunteerId),active=participates(volunteer,editionId);return <div className="race-attendance" key={assignment.id}><span>{label(volunteer)}<small>{assignment.start||'—'}–{assignment.end||'—'}{!active?' · bénévole inactif':''}</small></span><select aria-label={`Présence de ${label(volunteer)} à ${post.name}`} disabled={action.busy||!active} value={ops.attendance[assignment.id]?.status||'expected'} onChange={event=>change(ops=>{ops.attendance[assignment.id]={status:event.target.value};})}>{Object.entries(presenceLabels).map(([value,title])=><option value={value} key={value}>{title}</option>)}</select></div>;})}</article>)}</section>
    {editing&&<Modal title={editing.id?'Modifier l’événement':'Signaler un événement'} busy={action.busy} onClose={()=>{setEditing(null);setDirty(false);}}><form className="org-form" onSubmit={saveIncident}><fieldset disabled={action.busy}><label>Titre<input name="title" required maxLength={200} defaultValue={editing.title||''}/></label><div className="org-form-grid"><label>Type<select name="kind" defaultValue={editing.kind}><option value="incident">Incident</option><option value="abandon">Abandon</option><option value="balisage">Balisage</option><option value="logistics">Logistique</option></select></label><label>Priorité<select name="severity" defaultValue={editing.severity}><option value="info">Information</option><option value="warning">À traiter</option><option value="urgent">Urgent</option></select></label><label>Poste<select name="postId" defaultValue={editing.postId||''}><option value="">Événement général</option>{overview.posts.map(p=><option key={p.id} value={p.id}>{p.number} · {p.name}</option>)}</select></label><label>Dossard<input name="bib" maxLength={30} defaultValue={editing.bib||''}/></label></div><label>Responsable<input name="responsible" maxLength={120} defaultValue={editing.responsible||''}/></label><label>Description<textarea name="description" maxLength={4000} defaultValue={editing.description||''}/></label></fieldset><Messages action={action}/><button disabled={action.busy}>Enregistrer l’événement</button></form></Modal>}
  </section>;
}

export function Supplies(props) {
  const {state,editionId,onNavigate}=props,action=useWrite(props),plan=supplyPlan(state,editionId),ops=raceOperations(state,editionId),courses=state.courses.filter(c=>c.editionId===editionId);
  const [editing,setEditing]=useState(null);
  async function saveRule(event){event.preventDefault();const data=new FormData(event.currentTarget),rule={id:editing.id||uid(),name:data.get('name'),unit:data.get('unit'),perPassage:Number(data.get('perPassage')),packSize:Number(data.get('packSize')),marginPercent:Number(data.get('marginPercent'))};if(await action.write(updateRaceOperations(state,editionId,ops=>{const index=ops.supplyRules.findIndex(r=>r.id===rule.id);if(index>=0)ops.supplyRules[index]=rule;else ops.supplyRules.push(rule);})))setEditing(null);}
  return <section aria-label="Calcul des ravitaillements"><div className="race-feature-intro"><span className="eyebrow">RAVITAILLEMENTS</span><h1>Passages et liste d’achats</h1><p>Les quantités suivent les parcours associés à chaque ravitaillement. Ratios, marges et conditionnements restent définis par l’organisation.</p></div><Messages action={action}/><form className="org-form dashboard-card" key={JSON.stringify(courses.map(c=>c.participants))} onSubmit={async event=>{event.preventDefault();const values=new FormData(event.currentTarget),next=structuredClone(state);for(const course of next.courses.filter(c=>c.editionId===editionId)){const count=values.get(course.id);if(count==='')delete course.participants;else course.participants=Number(count);}await action.write(next);}}><h2>Effectifs prévus</h2><div className="org-form-grid">{courses.map(course=><label key={course.id}>{course.name}<input name={course.id} type="number" min="0" max="10000000" step="1" defaultValue={course.participants??''} placeholder="À renseigner"/></label>)}</div><button disabled={action.busy}>Enregistrer les effectifs</button></form><section className="dashboard-card"><div className="race-section-heading"><h2>Règles de calcul</h2><button onClick={()=>setEditing({unit:'L',perPassage:0,packSize:1,marginPercent:10})}>+ Ajouter un produit</button></div>{ops.supplyRules.map(rule=><div className="race-attendance" key={rule.id}><span>{rule.name}<small>{rule.perPassage} {rule.unit} / passage · marge {rule.marginPercent} % · lot de {rule.packSize} {rule.unit}</small></span><button disabled={action.busy} onClick={()=>setEditing(rule)}>Modifier</button><button disabled={action.busy} onClick={()=>action.write(updateRaceOperations(state,editionId,ops=>{ops.supplyRules=ops.supplyRules.filter(r=>r.id!==rule.id);}))}>Retirer</button></div>)}</section>{plan.incomplete&&<p role="status" className="org-notice">Estimation incomplète : renseignez les effectifs et associez les parcours aux ravitaillements. Les totaux ci-dessous couvrent uniquement les postes calculables.</p>}<button onClick={()=>onNavigate('aidStations')}>Configurer les ravitaillements et les boucles</button><div className="org-table-wrap"><table><thead><tr><th>Ravitaillement</th><th>Passages prévus</th>{ops.supplyRules.map(r=><th key={r.id}>{r.name}</th>)}</tr></thead><tbody>{plan.stations.map(({station,passages,items})=><tr key={station.id}><td>{station.number} · {station.name}</td><td>{passages??'À préciser'}</td>{items.map(item=><td key={item.id}>{item.quantity===null?'—':`${Number(item.quantity.toFixed(2))} ${item.unit}`}</td>)}</tr>)}</tbody></table></div><section className="dashboard-card"><h2>Achats consolidés</h2>{plan.purchases.map(item=><p key={item.id}><strong>{item.name}</strong> · {Number(item.quantity.toFixed(2))} {item.unit} · {item.packs} lot(s) de {item.packSize} {item.unit}</p>)}</section>
    {editing&&<Modal title="Règle de ravitaillement" onClose={()=>setEditing(null)} busy={action.busy}><form className="org-form" onSubmit={saveRule}><label>Produit<input name="name" required maxLength={100} defaultValue={editing.name||''}/></label><label>Unité<select name="unit" defaultValue={editing.unit}><option value="L">L</option><option value="kg">kg</option><option value="pièce">pièce</option></select></label>{[['perPassage','Quantité par passage',0,1000],['packSize','Taille du conditionnement',.001,1000000],['marginPercent','Marge (%)',0,100]].map(([key,title,min,max])=><label key={key}>{title}<input type="number" name={key} required min={min} max={max} step="any" defaultValue={editing[key]}/></label>)}<Messages action={action}/><button disabled={action.busy}>Enregistrer la règle</button></form></Modal>}
  </section>;
}

export function Logistics(props) {
  const { state, editionId } = props,
    action = useWrite(props),
    plan = materialPlan(state, editionId);
  const [submitted, setSubmitted] = useState(null);
  async function save(event, stop) {
    event.preventDefault();
    if (action.busy) return;
    const data = new FormData(event.currentTarget);
    setSubmitted(stop.post.id);
    const items = stop.items.map(({ typeId }) => ({
      typeId,
      delivered: Number(data.get('delivered:' + typeId)),
      returned: Number(data.get('returned:' + typeId)),
    }));
    const wrong = items.findIndex((line) => line.returned > line.delivered);
    if (wrong !== -1) {
      action.setNotice('');
      action.setError(
        'La quantité retournée dépasse la quantité livrée pour ' + stop.items[wrong].name + '.',
      );
      return;
    }
    await action.write(
      updateRaceOperations(state, editionId, (ops) => {
        ops.logistics[stop.post.id] = { driver: data.get('driver'), notes: data.get('notes'), items };
      }),
      { editionId, collection: 'logistics', id: stop.post.id },
    );
  }
  return (
    <section aria-label="Livraison et retour du matériel">
      <div className="race-feature-intro">
        <span className="eyebrow">LOGISTIQUE</span>
        <h1>Livraisons et récupération</h1>
        <p>
          Besoins de l’édition et stock global. Les arrêts sont présentés par date puis heure de fermeture.
          L’accès routier et l’ordre de tournée restent à valider.
        </p>
      </div>
      <div className="org-table-wrap">
        <table className="volunteer-table logistics-table">
          <thead>
            <tr>
              <th>Matériel</th>
              <th>Besoin</th>
              <th>Stock global</th>
              <th>Manquant</th>
            </tr>
          </thead>
          <tbody>
            {plan.materials.map((item) => (
              <tr key={item.type.id}>
                <td data-label="Matériel">{item.type.name}</td>
                <td data-label="Besoin">{item.needed}</td>
                <td data-label="Stock global">{item.available ?? 'À renseigner'}</td>
                <td data-label="Manquant">{item.missing ?? 'Inconnu'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {plan.stops.map((stop) => (
        <form
          className="org-form dashboard-card logistics-stop"
          key={`${stop.post.id}:${JSON.stringify(stop.delivery)}`}
          onSubmit={(event) => save(event, stop)}
        >
          <h2>
            {stop.post.number} · {stop.post.name}
          </h2>
          <p>
            {stop.post.endDate || stop.post.date || 'Date à préciser'} · fermeture{' '}
            {stop.post.end || 'À préciser'}
          </p>
          <label>
            Responsable du transport
            <input disabled={action.busy} name="driver" maxLength={120} defaultValue={stop.delivery.driver} />
          </label>
          <div className="org-table-wrap">
            <table className="volunteer-table logistics-table">
              <thead>
                <tr>
                  <th>Matériel</th>
                  <th>Prévu</th>
                  <th>Livré</th>
                  <th>Retourné</th>
                  <th>À récupérer</th>
                </tr>
              </thead>
              <tbody>
                {stop.items.map((item) => (
                  <tr key={item.typeId}>
                    <td data-label="Matériel">{item.name}</td>
                    <td data-label="Prévu">{item.planned}</td>
                    <td data-label="Livré">
                      <input
                        type="number"
                        aria-label={`Livré : ${item.name}`}
                        name={`delivered:${item.typeId}`}
                        required
                        min="0"
                        max="1000000"
                        step="1"
                        disabled={action.busy}
                        defaultValue={item.delivered}
                      />
                    </td>
                    <td data-label="Retourné">
                      <input
                        type="number"
                        aria-label={`Retourné : ${item.name}`}
                        name={`returned:${item.typeId}`}
                        required
                        min="0"
                        max="1000000"
                        step="1"
                        disabled={action.busy}
                        defaultValue={item.returned}
                      />
                    </td>
                    <td data-label="À récupérer">{item.delivered - item.returned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label>
            Notes de transport
            <textarea
              disabled={action.busy}
              name="notes"
              maxLength={2000}
              defaultValue={stop.delivery.notes}
            />
          </label>
          {submitted === stop.post.id && <Messages action={action} />}
          <button disabled={action.busy}>Enregistrer la livraison / le retour</button>
        </form>
      ))}
      {!plan.stops.length && (
        <p>Pour préparer une livraison, ouvrez Postes & affectations, modifiez un poste et cochez le matériel nécessaire.</p>
      )}
    </section>
  );
}

const taskColumns = [['todo', 'À faire', 'pink'], ['doing', 'En cours', 'yellow'], ['done', 'Fait', 'mint']];

function TaskAction({ icon, label, disabled, onClick }) {
  return <button type="button" className="icon-action" title={label} aria-label={label} disabled={disabled} onClick={onClick}>
    <ActionIcon name={icon}/>
  </button>;
}

export function Preparation(props) {
  const { state, editionId, headingActions } = props;
  const action = useWrite(props);
  const { tasks } = raceOperations(state, editionId);
  const [dialog, setDialog] = useState(null);
  const date = state.editions.find(edition => edition.id === editionId)?.date;
  const suggestions = preparationTasks(date, tasks);
  const columns = taskColumns.map(([status, title, color]) => ({
    status, title, color,
    tasks: tasks.filter(task => task.status === status).sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999')),
  }));
  const change = update => action.write(updateRaceOperations(state, editionId, update));
  const closeDialog = () => setDialog(null);

  function openDialog(type, task = { status: 'todo' }) {
    action.setError('');
    action.setNotice('');
    setDialog({ type, task });
  }

  async function saveTask(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = data.get('title').trim();
    if (!title) {
      action.setError('Indiquez le titre de la tâche.');
      return;
    }
    const id = dialog.task.id;
    const fields = { title, responsible: data.get('responsible'), dueDate: data.get('dueDate'), status: data.get('status'), notes: data.get('notes') };
    if (id && !tasks.some(task => task.id === id)) {
      action.setError('Cette tâche a été supprimée.');
      return;
    }
    const saved = await change(ops => {
      if (id) ops.tasks = ops.tasks.map(task => task.id === id ? { ...task, ...fields } : task);
      else ops.tasks.push({ id: uid(), ...fields });
    });
    if (saved) closeDialog();
  }

  async function deleteTask() {
    const id = dialog.task.id;
    if (await change(ops => { ops.tasks = ops.tasks.filter(task => task.id !== id); })) closeDialog();
  }

  const addButton = <button type="button" className="primary-button" disabled={action.busy} onClick={() => openDialog('edit')}><ActionIcon name="plus"/>Ajouter une tâche</button>;
  return <section aria-label="Échéancier de préparation">
    <div className="race-feature-intro">
      <span className="eyebrow">PRÉPARATION</span>
      <div className="race-section-heading"><h1>Échéancier et responsables</h1>{!headingActions && addButton}</div>
      <p>Définissez vos tâches, contacts et échéances. Les dates des démarches administratives sont à vérifier auprès des interlocuteurs concernés.</p>
    </div>
    {headingActions && createPortal(addButton, headingActions)}
    {!dialog && <Messages action={action}/>}
    {!date && <p>Renseignez la date de l’édition pour obtenir un calendrier de préparation.</p>}
    {suggestions.length > 0 && <details className="dashboard-card">
      <summary>Calendrier proposé · {suggestions.length} tâches à ajouter</summary>
      {suggestions.map(task => <p key={task.id}>{task.dueDate} · {task.title}</p>)}
      <p>Ces dates sont indicatives. Les tâches existantes seront conservées.</p>
      <button type="button" disabled={action.busy} onClick={() => change(ops => ops.tasks.push(...suggestions))}>Ajouter les tâches proposées</button>
    </details>}
    <div className="reference-metrics">{columns.map(({ status, title, color, tasks }) => <article key={status}>
      <header><span>{title}</span><span className={`reference-icon-tile ${color}`}><ActionIcon name={status === 'done' ? 'check' : 'calendar'}/></span></header>
      <strong>{tasks.length}</strong><small>Tâches</small>
    </article>)}</div>
    <div className="reference-board">{columns.map(({ status, title, tasks }) => <section className="reference-board-column" key={status}>
      <h2>{title} <small>{tasks.length}</small></h2>
      {tasks.map(task => <article className="reference-board-task" key={task.id}>
        <b>{task.title}</b>
        <small>{task.dueDate || 'Échéance à définir'} · {task.responsible || 'Responsable à attribuer'}</small>
        {task.notes && <p>{task.notes}</p>}
        <div className="race-actions">
          <TaskAction icon="edit" label="Modifier" disabled={action.busy} onClick={() => openDialog('edit', task)}/>
          {status !== 'done' && <TaskAction icon="check" label={status === 'todo' ? 'Démarrer' : 'Terminer'} disabled={action.busy} onClick={() => change(ops => {
            ops.tasks.find(item => item.id === task.id).status = status === 'todo' ? 'doing' : 'done';
          })}/>}
          <TaskAction icon="delete" label="Supprimer" disabled={action.busy} onClick={() => openDialog('delete', task)}/>
        </div>
      </article>)}
      {!tasks.length && <p className="reference-board-empty">Rien pour le moment.</p>}
    </section>)}</div>
    {dialog?.type === 'edit' && <Modal title={dialog.task.id ? 'Modifier la tâche' : 'Ajouter une tâche'} onClose={closeDialog} busy={action.busy}>
      <form className="org-form" onSubmit={saveTask}>
        <label>Tâche<input required name="title" maxLength={200} defaultValue={dialog.task.title || ''}/></label>
        <label>Responsable<input name="responsible" maxLength={120} defaultValue={dialog.task.responsible || ''}/></label>
        <label>Échéance<input name="dueDate" type="date" defaultValue={dialog.task.dueDate || ''}/></label>
        <label>Statut<select name="status" defaultValue={dialog.task.status}>
          {taskColumns.map(([status, title]) => <option key={status} value={status}>{title}</option>)}
        </select></label>
        <label>Documents et précisions<textarea name="notes" maxLength={2000} defaultValue={dialog.task.notes || ''}/></label>
        <Messages action={action}/>
        <div className="org-form-actions">
          <button type="button" disabled={action.busy} onClick={closeDialog}>Annuler</button>
          <button type="submit" disabled={action.busy}>Enregistrer la tâche</button>
        </div>
      </form>
    </Modal>}
    {dialog?.type === 'delete' && <Modal title="Supprimer la tâche" onClose={closeDialog} busy={action.busy}>
      <p>Supprimer la tâche « {dialog.task.title} » ?</p>
      <Messages action={action}/>
      <div className="org-form-actions">
        <button type="button" disabled={action.busy} onClick={closeDialog}>Annuler</button>
        <button type="button" disabled={action.busy} onClick={deleteTask}>Supprimer</button>
      </div>
    </Modal>}
  </section>;
}
