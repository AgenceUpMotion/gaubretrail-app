import { associationPath } from '../../lib/association.mjs';
import React,{lazy,Suspense,useEffect,useRef,useState} from 'react';
import {downloadMission,printMission} from '../missions/document.mjs';
import {Header,PrivateLinkForm} from './PublicPortal';
import {applyBranding} from '../../theme.js';
import {terrainStates} from '../../lib/terrain-work.mjs';
import {compressPhoto} from '../../lib/terrain-photo.mjs';
import ActionIcon from '../../components/ui/ActionIcon';
import VolunteerLocation from './VolunteerLocation';
import {prepareVolunteerApp} from './volunteer-pwa.mjs';
import {volunteerIcon} from '../../lib/volunteer-icon.mjs';

function missionDate(date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return match ? match[3]+'/'+match[2]+'/'+match[1] : date;
}

const MissionMap=lazy(()=>import('./MissionMap.jsx'));
const messages={
  pending:'Votre candidature est en cours d’examen.',
  accepted:'Votre participation est validée. Vos missions seront affichées après affectation.',
  rejected:'Votre candidature n’a pas été retenue pour cette édition.',
};

export default function MyMission({ repo }){
  const [record,setRecord]=useState(null), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  const [tab,setTab]=useState('home'),[position,setPosition]=useState(null);
  const [install,setInstall]=useState(null),[remembered,setRemembered]=useState(()=>repo.remembered?.()||false);
  const [notice,setNotice]=useState(''),[report,setReport]=useState(null),[reportText,setReportText]=useState(''),[reportLocation,setReportLocation]=useState(false);
  const previousTab=useRef(tab),mapPanel=useRef(null),messageForm=useRef(null);
  useEffect(()=>{
    const changed=previousTab.current!==tab;
    previousTab.current=tab;
    const target=tab==='messages'&&report ? messageForm.current :
      tab==='map' ? mapPanel.current : changed ? document.querySelector('#portal .mission-heading') : null;
    target?.scrollIntoView?.({block:'start'});
  },[tab,report]);
  const [online,setOnline]=useState(()=>navigator.onLine);
  const pending=useRef(null),userBusy=useRef(false),lastRecord=useRef(null),notifyRef=useRef(false);
  const [locating,setLocating]=useState(false);
  useEffect(()=>{if(!position)setReportLocation(false);},[position]);
  const [notifications,setNotifications]=useState(false);
  async function enableNotifications(){
    if(!('Notification' in window)){setNotice('Notifications non disponibles dans ce navigateur.');return;}
    try{const permission=await Notification.requestPermission();notifyRef.current=permission==='granted';setNotifications(notifyRef.current);setNotice(notifyRef.current?'Alertes activées lorsque Kelpost est ouvert.':'Autorisation non accordée.');}catch(e){setError(e.message);}
  }
  const [shell,setShell]=useState('preparing');
  const [installHelp,setInstallHelp]=useState(false);
  const [installed,setInstalled]=useState(()=>window.matchMedia?.('(display-mode: standalone)')?.matches||navigator.standalone===true);
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    const prompt=event=>{event.preventDefault();setInstall(event);};
    const done=()=>{setInstalled(true);setInstall(null);setInstallHelp(false);};
    window.addEventListener('online',update);window.addEventListener('offline',update);
    window.addEventListener('beforeinstallprompt',prompt);window.addEventListener('appinstalled',done);
    const dispose=prepareVolunteerApp(setShell);
    return ()=>{dispose();window.removeEventListener('online',update);window.removeEventListener('offline',update);window.removeEventListener('beforeinstallprompt',prompt);window.removeEventListener('appinstalled',done);};
  },[]);
  function remember(){
    if(!record?.state)return false;
    try{repo.remember(record);setRemembered(true);setNotice('');return true;}
    catch(e){setError(e.message);return false;}
  }
  async function installApp(){
    if(!remembered){if(!window.confirm('Enregistrer votre accès privé et une copie de vos missions sur cet appareil personnel ?'))return;if(!remember())return;}
    if(install){try{await install.prompt();await install.userChoice;setInstall(null);}catch(e){setError(e.message);}}
    else setInstallHelp(true);
  }
  async function sendReport(event){
    event.preventDefault();
    if(!reportText.trim()||busy||!online)return;
    if(reportLocation&&(!position||!Number.isFinite(position.capturedAt)||Date.now()-position.capturedAt>60000)){setError('Actualisez votre position avant de la joindre au signalement.');return;}
    const ok=await load({revision:record.revision,report:{kind:report,text:reportText.trim(),...(reportLocation&&position?{position:{lat:position.lat,lng:position.lng,accuracy:position.accuracy}}: {})}});
    if(ok){setReport(null);setReportText('');setReportLocation(false);setNotice('Message transmis au PC course.');}
  }
  async function load(data,quiet=false){
    if(quiet&&(pending.current||userBusy.current))return false;
    if(!quiet&&userBusy.current)return false;
    if(!quiet){userBusy.current=true;setBusy(true);setError('');}
    try{
      // Wait for a background refresh before handling an explicit action.
      if(pending.current)await pending.current.catch(()=>{});
      const payload=typeof data==='function'?await data():data;
      if(payload&&(!lastRecord.current||lastRecord.current.offline||!navigator.onLine))throw Error('Reconnectez-vous et actualisez votre fiche avant de modifier une mission.');
      if(payload&&payload.revision!==lastRecord.current.revision)throw Object.assign(Error('Vos missions ont changé.'),{status:409});
      const request=repo.personal(payload);
      pending.current=request;
      const next=await request,before=lastRecord.current;
      if(quiet&&before&&!next.offline){
        const replies=(next.ownMessages||[]).some(m=>m.volunteerReply&&m.volunteerReply!==(before.ownMessages||[]).find(x=>x.id===m.id)?.volunteerReply);
        const newTask=(next.terrain||[]).some(t=>!(before.terrain||[]).some(old=>old.id===t.id&&old.kind===t.kind))||(next.state?.assignments||[]).some(a=>!(before.state?.assignments||[]).some(old=>old.id===a.id));
        if(replies||newTask){
          const message=replies?'Une réponse du PC course est disponible.':'Une nouvelle mission vous a été attribuée.';
          setNotice(message);
          if(notifyRef.current&&navigator.serviceWorker){
            navigator.serviceWorker.getRegistration().then(r=>r?.showNotification('Kelpost Bénévole',{body:message,icon:volunteerIcon(192),tag:'kelpost-mission'})).catch(()=>{});
          }
        }
      }
      if(!before && !next.offline)setError('');
      lastRecord.current=next;setRecord(next);setRemembered(repo.remembered?.()||false);return true;
    }catch(e){
      if(!quiet||[401,403,404].includes(e.status))setError(e.message);
      if([401,403,404].includes(e.status)){lastRecord.current=null;setRecord(null);setRemembered(false);}
      else if(e.status===409&&!quiet){
        try{const fresh=await repo.personal();lastRecord.current=fresh;setRecord(fresh);setError('La fiche a été actualisée. Vérifiez les informations puis réessayez votre action.');}
        catch(failure){if([401,403,404].includes(failure.status)){lastRecord.current=null;setRecord(null);setRemembered(false);}setError(failure.message);}
      }
      return false;
    }finally{pending.current=null;if(!quiet){userBusy.current=false;setBusy(false);}}
  }
  useEffect(()=>{
    void load();
    const refresh=()=>{if(!document.hidden&&navigator.onLine)void load(undefined,true);};
    const timer=setInterval(refresh,45000);window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);
    return()=>{clearInterval(timer);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[]);
  useEffect(()=>{
    if(!record)return;
    const expires=Math.min(record.expires,record.offlineUntil||Infinity);
    let timer;
    function expire(){
      const remaining=expires-Date.now();
      if(remaining>0){timer=setTimeout(expire,Math.min(remaining,2147483647));return;}
      if(repo.expire)repo.expire();else repo.forget?.();lastRecord.current=null;setRemembered(false);setRecord(null);setError('Votre accès local a expiré. Rouvrez votre lien personnel.');
    }
    expire();return()=>clearTimeout(timer);
  },[record,repo]);
  async function sendTerrainPhoto(task,slot,file){
    if(!file||busy)return;
    const revision=record.revision;
    await load(async()=>({terrainId:task.id,terrainKind:task.kind,photoSlot:slot,photo:await compressPhoto(file),revision}));
  }
  function locateReport(){
    if(!navigator.geolocation||!window.isSecureContext){setError('GPS indisponible sur cet appareil.');return;}
    setLocating(true);setReportLocation(false);setError('');
    navigator.geolocation.getCurrentPosition(p=>{
      setPosition({lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy,capturedAt:p.timestamp});
      setLocating(false);
    },()=>{setLocating(false);setError('Position indisponible ou refusée.');},{enableHighAccuracy:true,maximumAge:0,timeout:15000});
  }
  const state=record?.state;
  useEffect(()=>{if(record)applyBranding(record.settings||record.state?.settings);},[record]);
  const readOnly=!online||record?.offline===true;
  const disabled=busy||readOnly;
  const missionCount=(record?.terrain?.length||0)+(state?.assignments.length||0);
  return <><Header settings={record?.settings || state?.settings}/><main className="club-setup trail-section mission-page volunteer-app">
    <a className="mission-back" href={associationPath('/')} onClick={()=>repo.endSession?.()}>← Retour à l’accueil</a>
    {error&&(online||record)&&<p role="alert">{error}</p>}
    {error&&!record&&!busy&&<PrivateLinkForm offline={!online}/>}
    {busy&&<p role="status">Synchronisation…</p>}
    {notice&&<p role="status" className="volunteer-notice">{notice}</p>}
    {readOnly&&record&&<p className="volunteer-notice" role="status">Hors connexion · dernière copie des missions. Reconnectez-vous pour envoyer des modifications.</p>}
    {record&&<header className="mission-heading"><p className="mission-context">{record.editionName}</p>
      <h1>{state?`Bonjour ${state.volunteers[0].firstName}`:'Suivi de ma candidature'}</h1>
      <p>Ce lien personnel expire le {new Date(record.expires).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'})}.</p></header>}
    {messages[record?.status]&&<p role="status">{record.status==='accepted'&&!state?'Votre candidature est acceptée. L’organisation peut vous transmettre votre lien de mission.':messages[record.status]}</p>}
    {state&&<>
      <nav className="volunteer-tabs" aria-label="Navigation bénévole">
        {[['home','Accueil','home'],['map','Carte','map'],['missions','Missions','mission'],['messages','Messages','message']].map(([id,title,icon])=><button type="button" key={id} aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}><ActionIcon name={icon}/><span>{title}</span></button>)}
      </nav>
      <section hidden={tab!=='home'} className="volunteer-home">
        {tab==='home'&&<div className="dashboard-card volunteer-welcome">
          <h2>Mon espace terrain</h2><p>{missionCount===1?'1 mission attribuée':missionCount+' missions attribuées'}</p>
          <div className="race-actions"><button className="primary-button" onClick={()=>setTab('missions')}>Mes missions</button><button disabled={disabled} onClick={()=>{setReport('incident');setTab('messages');}}>Signaler un problème</button></div>
        </div>}
      </section>
      {tab==='map'&&<section ref={mapPanel} className={record.mapAvailable&&!readOnly?'dashboard-card volunteer-map volunteer-map-active':'dashboard-card volunteer-map'} aria-label="Carte de mes missions">
        {record.mapAvailable&&!readOnly?<Suspense fallback={<p role="status">Chargement de la carte…</p>}><MissionMap repo={repo} editionId={record.editionId} position={position}/></Suspense>:<p>{readOnly?'La carte nécessite une connexion. Vous pouvez consulter vos missions et leurs coordonnées dans l’onglet Missions.':'Aucune carte disponible pour vos missions.'}</p>}
        {position&&<p>Ma position : {position.lat.toFixed(5)}, {position.lng.toFixed(5)} · précision {Math.round(position.accuracy)} m</p>}
      </section>}
      <VolunteerLocation repo={repo} enabled={!readOnly&&!!state} onPosition={setPosition} onShowMap={()=>{if(tab==='map')mapPanel.current?.scrollIntoView?.({block:'start'});else setTab('map');}} compact={tab!=='home'&&tab!=='map'}/>
        {tab==='home'&&<div className="dashboard-card volunteer-device-settings"><h2>Sur mon téléphone</h2>
          {!installed&&<button type="button" disabled={readOnly} onClick={installApp}>Installer Kelpost Bénévole</button>}
          {installHelp&&!installed&&<div className="volunteer-install-help" role="status">
            <p><strong>iPhone</strong> · Dans Safari, touchez Partager puis « Sur l’écran d’accueil ».</p>
            <p><strong>Android</strong> · Ouvrez le menu du navigateur, puis choisissez « Installer l’application ».</p>
            <p>Gardez votre lien privé. Si l’appli vous le demande au premier lancement, collez-le dans « Ma mission ».</p>
          </div>}
          {!remembered?<button type="button" disabled={readOnly} onClick={()=>{if(window.confirm('Conserver votre accès et vos missions sur cet appareil personnel ?'))remember();}}>Garder mes missions hors connexion</button>:<button type="button" onClick={()=>{repo.forget();setRemembered(false);setNotice('Copie hors connexion supprimée.');}}>Effacer la copie hors connexion</button>}
          {remembered&&<p role="status" className="volunteer-storage">
            {record.offline ? 'Copie locale ouverte.' :
              shell==='ready' ? 'Missions enregistrées et application prête hors connexion.' :
              shell==='preparing' ? 'Missions enregistrées. Préparation de l’application hors connexion…' :
              'Missions enregistrées, mais le démarrage hors connexion n’est pas garanti. Actualisez cette page avec du réseau.'}
          </p>}
          <small>La copie privée expire après 24 h sans actualisation, ou plus tôt si le lien expire. Ne pas activer sur un appareil partagé.</small>
          {!notifications&&<button type="button" disabled={readOnly} onClick={enableNotifications}>Activer les alertes dans l’application</button>}
          {notifications&&<small>Alertes actives pendant l’ouverture de Kelpost.</small>}
        </div>}
      {tab==='messages'&&<section className="mission-terrain">
        <h2>Contacter le PC course</h2>
        {record.pcContact?.phone&&<a href={'tel:'+record.pcContact.phone.replace(/[^+0-9]/g,'')}>Appeler {record.pcContact.name||'le PC course'}</a>}
        <p>En cas de danger immédiat, appelez les secours (112 en France). Ce formulaire n’est pas un service d’urgence.</p>
        <div className="race-actions"><button disabled={disabled} onClick={()=>setReport('message')}>Écrire au PC</button><button className="primary-button" disabled={disabled} onClick={()=>setReport('incident')}>Signaler un problème</button></div>
        {report&&<form ref={messageForm} className="dashboard-card volunteer-report" onSubmit={sendReport}><h3>{report==='incident'?'Signaler un problème':'Nouveau message'}</h3>
          <label>Votre message<textarea required maxLength={2000} value={reportText} onChange={e=>setReportText(e.target.value)} rows={4}/></label>
          <button type="button" disabled={locating||busy} onClick={locateReport}>{locating?'Localisation…':position?'Actualiser ma position':'Obtenir ma position pour ce signalement'}</button>
          {position&&<><small>Position relevée à {new Date(position.capturedAt).toLocaleTimeString('fr-FR')} · ± {Math.round(position.accuracy)} m</small><label className="volunteer-report-location"><input type="checkbox" checked={reportLocation} onChange={e=>setReportLocation(e.target.checked)}/><span>Joindre ma position à ce signalement</span></label></>}
          <small>La position jointe à un signalement est conservée dans la main courante, contrairement au partage GPS temporaire.</small>
          <div className="race-actions"><button type="button" onClick={()=>setReport(null)}>Annuler</button><button className="primary-button" disabled={disabled}>Envoyer</button></div>
        </form>}
        {(record.ownMessages||[]).map(m=><article key={m.id} className="dashboard-card"><small>{new Date(m.createdAt).toLocaleString('fr-FR')} · {m.status==='closed'?'Traité':'Transmis'}</small><p>{m.description}</p>{m.volunteerReply&&<p><strong>Réponse du PC :</strong> {m.volunteerReply}</p>}</article>)}
        {!record.ownMessages?.length&&<p>Aucun message envoyé.</p>}
      </section>}
    </>}
    <div hidden={!!state&&tab!=='missions'} className="volunteer-missions">
    {!!record?.terrain?.length&&<section className="mission-terrain" aria-label="Mes interventions terrain">
      <h2>Mes interventions terrain</h2>
      <p>{record.terrain.length===1?'1 intervention attribuée':record.terrain.length+' interventions attribuées'}</p>
      {record.terrain.map(t=><article className="dashboard-card" key={t.kind+':'+t.id}>
        <small>{t.type} · {terrainStates[t.status]}</small><h3>{t.name}</h3>
        <p>{[missionDate(t.date),t.courses.join(' · '),t.lengthKm?t.lengthKm.toFixed(2)+' km':'',t.area?Math.round(t.area)+' m²':''].filter(Boolean).join(' · ')}</p>
        {t.unmarkDate&&<p>Débalisage le {missionDate(t.unmarkDate)}</p>}
        {t.note&&<p className="mission-terrain-note">{t.note}</p>}
        {t.agreementWarning&&<p className="mission-terrain-warning">Accord de passage à vérifier auprès de l’organisation avant intervention.</p>}
        {!!t.equipment.length&&<p>Matériel : {t.equipment.map(n=>n.name+' × '+n.quantity).join(' · ')}</p>}
        {Number.isFinite(t.point?.[0])&&Number.isFinite(t.point?.[1])&&<p className="mission-coordinates">GPS · {t.point[1].toFixed(5)}, {t.point[0].toFixed(5)}</p>}
        {readOnly?<small>Les photos nécessitent une connexion.</small>:<details><summary>Photos avant / après</summary><div className="mission-terrain-photos">{[['before','Avant'],['after','Après']].map(([slot,title])=><figure key={slot}>
          {t.photos[slot]&&<img src={t.photos[slot]} alt={title+' intervention'}/>}
          <figcaption>{title}</figcaption><label>{t.photos[slot]?'Remplacer la photo':'Ajouter une photo'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={event=>{const file=event.target.files?.[0];event.target.value='';sendTerrainPhoto(t,slot,file);}}/></label>
        </figure>)}</div></details>}
        <div className="race-actions">
          {t.point&&<a href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(t.point[1]+','+t.point[0])} target="_blank" rel="noreferrer">Itinéraire ↗</a>}
          {t.next&&<button type="button" className="primary-button" disabled={disabled} onClick={()=>{
            if(t.agreementWarning&&!window.confirm('Un accord de passage est à vérifier. Confirmer la mise à jour de la mission ?'))return;
            load({terrainId:t.id,terrainKind:t.kind,status:t.next,revision:record.revision});
          }}>{t.next==='done'?'Terminer':t.next==='marked'?'Marquer balisé':t.next==='to_unmark'?'Préparer le débalisage':'Marquer dé-balisé'}</button>}
        </div>
      </article>)}
    </section>}
    {state?.assignments.length>0&&<>
      {state.assignments.map(a=>{
        const post=state.posts.find(p=>p.id===a.postId);
        const reply=status=>load({status,assignmentId:a.id,revision:record.revision});
        return <article className="dashboard-card" key={a.id}><span className="eyebrow">{missionDate(a.date)} · {a.start||'À préciser'} – {a.endDate&&a.endDate!==a.date?missionDate(a.endDate)+' · ':''}{a.end||'À préciser'}</span>
          <h2>{post.number} · {post.name}</h2>
          {post.instructions&&<p>{post.instructions}</p>}
          {a.instructions&&<p>{a.instructions}</p>}
          {(post.publicContactName||post.publicContactPhone)&&<p>{post.publicContactName} {post.publicContactPhone&&<a href={'tel:'+post.publicContactPhone.replace(/[^+0-9]/g,'')}>{post.publicContactPhone}</a>}</p>}
          {Number.isFinite(post.lat)&&Number.isFinite(post.lng)&&<p className="mission-coordinates">GPS · {post.lat.toFixed(5)}, {post.lng.toFixed(5)}</p>}
          {Number.isFinite(post.lat)&&Number.isFinite(post.lng)&&<a target="_blank" rel="noreferrer" href={'https://www.google.com/maps/dir/?api=1&destination='+post.lat+','+post.lng}>Itinéraire vers mon poste ↗</a>}
          <p role="status"><strong>{{expected:'À confirmer',confirmed:'Participation confirmée',absent:'Absence signalée',present:'Sur place'}[a.status]}</strong></p>
          {a.status!=='present'&&<div className="race-actions"><button className="primary-button" disabled={disabled||a.status==='confirmed'} onClick={()=>reply('confirmed')}>Je confirme</button>
          <button disabled={disabled||a.status==='absent'} onClick={()=>{if(window.confirm('Prévenir le PC de votre absence à ce poste ?'))reply('absent');}}>Je suis indisponible</button></div>}
        </article>;
      })}
      <button className="primary-button" onClick={()=>downloadMission(state,record.volunteerId,record.editionId,{privateView:true})}>Télécharger ma fiche</button>
      <button onClick={()=>printMission(state,record.volunteerId,record.editionId,{privateView:true})}>Imprimer ma fiche</button>
    </>}
    {state&&!record.terrain?.length&&!state.assignments.length&&<p>Aucune mission attribuée pour le moment.</p>}
    </div>
    <button disabled={busy||!online} onClick={()=>load()}>Actualiser ma fiche</button>
  </main></>;
}
