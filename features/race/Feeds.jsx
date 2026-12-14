import React,{useEffect,useRef,useState} from 'react';
import {aliases,applySummary,guessColumns,normalizeRows,rowsFromText,summarize} from '../../lib/feeds.mjs';
import {normalize} from '../../domain.js';

const labels={race:'Épreuve',key:'Identifiant ou dossard',status:'Statut'};
export function Feeds({editionId,state,repo,onSave}){
  const source='njuko';
  const courses=state.courses.filter(c=>c.editionId===editionId);
  const [preview,setPreview]=useState(null), [error,setError]=useState(''), [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const [rows,setRows]=useState(null),[fields,setFields]=useState({}),[mapping,setMapping]=useState({}),[auto,setAuto]=useState(false);
  const busyRef=useRef(false);
  const [config,setConfig]=useState(null),[mode,setMode]=useState('token');
  const configPath='feeds/config?source=njuko&edition='+encodeURIComponent(editionId);
  useEffect(()=>{
    if(repo.user?.role!=='admin')return;
    let active=true;
    repo.request(configPath).then(value=>{if(active)setConfig(value);}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[repo,configPath]);
  async function connect(event){
    event.preventDefault();
    if(busyRef.current)return;
    const form=event.currentTarget;
    const input=Object.fromEntries(new window.FormData(form));
    form.reset();
    busyRef.current=true;setBusy(true);setError('');setAuto(false);setPreview(null);setRows(null);setNotice('');
    try{
      const data=await repo.request(configPath,'PUT',input);
      setConfig({...config,connected:true});
      show(data);setNotice('Connexion vérifiée et enregistrée. Vérifiez les effectifs avant de les appliquer.');
    }catch(e){setError(e.message+' La configuration précédente reste inchangée.');}
    finally{busyRef.current=false;setBusy(false);}
  }
  async function disconnect(){
    if(busyRef.current||!window.confirm('Retirer les accès Njuko de cette édition et conserver les effectifs déjà enregistrés ?'))return;
    busyRef.current=true;setBusy(true);setAuto(false);setPreview(null);setError('');
    try{
      await repo.request(configPath,'DELETE');
      setConfig({...config,connected:false});setNotice('Accès retirés de cette application. Les effectifs restent enregistrés.');
    }catch(e){setError(e.message);}
    finally{busyRef.current=false;setBusy(false);}
  }
  function show(data){
    setMapping(previous=>Object.fromEntries(data.summary.groups.map(g=>[g.id??g.race,g.team?'ignore':Object.hasOwn(previous,g.id??g.race)?previous[g.id??g.race]:courses.find(c=>(g.id&&c.feeds?.njuko?.id===g.id)||normalize(c.name)===normalize(g.race))?.id||''])));
    setPreview({...data,base:state});setError('');setNotice('');
  }
  async function refresh(){
    if(busyRef.current)return;
    busyRef.current=true;setBusy(true);setError('');setRows(null);
    try{show(await repo.request('feeds?source='+source+'&edition='+encodeURIComponent(editionId)));}
    catch(e){setError(e.message);setAuto(false);setPreview(null);}
    finally{busyRef.current=false;setBusy(false);}
  }
  useEffect(()=>{
    if(!auto)return;
    const id=setInterval(()=>{if(!document.hidden)void refresh();},60000);
    return ()=>clearInterval(id);
  },[auto,state]);
  async function read(file){
    if(!file)return;
    setPreview(null);setError('');setRows(null);setAuto(false);setNotice('');
    try{
      if(file.size>8388608)throw Error('Fichier trop volumineux (8 Mo maximum).');
      const list=rowsFromText(await file.text());
      setFields(guessColumns(Object.keys(list[0])));setRows(list);
    }catch{setError('Fichier illisible. Utilisez une liste complète CSV ou JSON de moins de 8 Mo.');}
  }
  function analyze(){
    try{const readings=normalizeRows(rows,fields);show({summary:summarize(readings,source),at:new Date().toISOString()});}
    catch(e){setError(e.message);}
  }
  async function schedule(course,enabled){
    if(busyRef.current)return;
    const next=structuredClone(state);
    next.courses.find(c=>c.id===course.id).feeds.njuko.scheduled=enabled;
    busyRef.current=true;setBusy(true);setError('');setPreview(null);
    try{
      if(repo.state!==state)throw Error('Le planning a changé. Rechargez la page.');
      await onSave(next);
      setNotice(enabled?'Mises à jour autorisées pour ce parcours.':'Mises à jour suspendues pour ce parcours.');
    }catch(e){setError(e.message);}
    finally{busyRef.current=false;setBusy(false);}
  }
  async function save(){
    setBusy(true);setError('');
    try{
      if(repo.state!==preview.base)throw Error('Le planning a changé. Relancez l’aperçu.');
      await onSave(applySummary(state,editionId,source,preview.summary,mapping,preview.at));
      setPreview(null);setRows(null);setNotice('Synthèse enregistrée. Les lignes individuelles restent hors du planning.');
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="trail-section"><header><span className="eyebrow">INSCRIPTIONS · NJUKO II</span><h1>Effectifs par parcours</h1></header>
    <section className="dashboard-card"><h2>Synchroniser les inscriptions</h2><p>Seules les inscriptions confirmées et non supprimées de l’API sont comptées. Les inscriptions par équipe restent à vérifier à part. Les noms et les coordonnées des coureurs ne sont pas importés.</p>
    <small>Édition locale · {editionId}</small>
    {config?.editable?<details open={!config.connected}><summary>{config.connected?'Connexion enregistrée · modifier ou retirer':'Connecter mon édition Njuko'}</summary>
      <form onSubmit={connect} autoComplete="off">
        <p>Indiquez le code de l’édition dans l’adresse publique Njuko ou son identifiant interne. Les accès seront vérifiés auprès de Njuko puis chiffrés sur le serveur.</p>
        <div className="org-form-grid">
          <label>Code URL de l’édition<input name="slug" placeholder="trail-du-lac-2027" maxLength="120"/></label>
          <label>Ou identifiant interne<input name="editionId" maxLength="120"/></label>
          <label>Identifiant de structure (facultatif)<input name="structure" maxLength="120"/></label>
          <label>Accès Njuko<select value={mode} onChange={e=>setMode(e.target.value)}><option value="token">Jeton API</option><option value="login">Compte dédié</option></select></label>
          {mode==='token'?<label>Jeton sans préfixe Bearer<input type="password" autoComplete="off" name="token" required maxLength="8192"/></label>:<>
            <label>Identifiant Njuko<input name="username" required maxLength="200" autoComplete="off"/></label>
            <label>Mot de passe Njuko<input type="password" name="password" required maxLength="500" autoComplete="new-password"/></label></>}
        </div><div className="race-actions"><button className="primary-button" disabled={busy}>Vérifier et enregistrer</button>
        {config.connected&&<button type="button" disabled={busy} onClick={disconnect}>Retirer la connexion</button>}</div>
      </form></details>:config&&<p>{config.managed?'La connexion est gérée sur le serveur.':'Le gestionnaire de la plateforme doit activer le stockage chiffré des accès Njuko.'}</p>}
    <div className="race-actions"><button className="primary-button" disabled={busy} onClick={refresh}>{busy?'Lecture…':'Lire l’API'}</button>
      <label><span><input type="checkbox" checked={auto} disabled={busy} onChange={e=>{setAuto(e.target.checked);if(e.target.checked)void refresh();}}/> Actualiser l’aperçu chaque minute</span></label></div>
    <details><summary>Secours · liste CSV ou JSON préfiltrée aux inscriptions confirmées</summary><input type="file" accept=".csv,.json" disabled={busy} onChange={e=>read(e.target.files?.[0])}/>
      {rows&&<><div className="org-form-grid">{Object.keys(aliases).map(key=><label key={key}>{labels[key]}<select value={fields[key]} onChange={e=>{setFields({...fields,[key]:e.target.value});setPreview(null);}}><option value="">Ignorer</option>{Object.keys(rows[0]).map(c=><option key={c}>{c}</option>)}</select></label>)}</div>
        <button onClick={analyze}>Analyser les lignes</button></>}</details>
    {error&&<p role="alert">{error}</p>}<p role="status">{notice}</p></section>
    {preview&&<><section><h2>Aperçu du {new Date(preview.at).toLocaleString('fr-FR')}</h2>
      <p>{preview.summary.skipped} exclue(s) · {preview.summary.duplicates} doublon(s) · {preview.summary.missing} ligne(s) incomplète(s)</p>
      <div className="trail-grid">{preview.summary.groups.map(g=><article key={g.id??g.race}><span className="eyebrow">{g.race}</span><div className="readout">{g.count}</div>
        {g.team&&<p>Équipe · nombre d’inscriptions, à vérifier manuellement</p>}
        <label>Associer au parcours<select disabled={g.team} value={mapping[g.id??g.race]} onChange={e=>setMapping({...mapping,[g.id??g.race]:e.target.value})}><option value="">Choisir</option><option value="ignore">Ignorer cette épreuve</option>{courses.map(c=><option key={c.id} value={c.id}>{c.name} · {c.participants??'—'} inscrits</option>)}</select></label></article>)}</div>

      <div className="race-actions"><button disabled={busy||auto||!!preview.summary.missing} className="primary-button" onClick={save}>Remplacer les effectifs sélectionnés</button>
      {auto&&<span>Suspendez l’actualisation pour enregistrer.</span>}</div></section></>}
    <section className="dashboard-card"><h2>Dernière synthèse enregistrée</h2>
      {repo.capabilities?.includes('njuko-sync')&&<p>Le traitement planifié par l’hébergeur peut intégrer les hausses d’effectif. Une baisse ou une correction manuelle nécessite votre validation. Un nouvel import manuel désactive cette option pour le parcours remplacé.</p>}
      {courses.map(c=>{const f=c.feeds?.[source];return <div key={c.id}>
        <p>{c.name} · {f?f.count+' au '+new Date(f.at).toLocaleString('fr-FR'):'Aucun import'}</p>
        {f?.id&&repo.capabilities?.includes('njuko-sync')&&<label><span><input type="checkbox" checked={f.scheduled===true} disabled={busy||auto} onChange={e=>schedule(c,e.target.checked)}/> Autoriser la mise à jour automatique de {c.name}</span></label>}
      </div>;})}</section>
  </section>;
}
