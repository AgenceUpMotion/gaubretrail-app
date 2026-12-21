import { associationPath } from '../../lib/association.mjs';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import ActionIcon from '../../components/ui/ActionIcon';
import {privateLinkQr,qrPath} from '../../lib/private-link-qr.mjs';
import {participates} from '../../lib/participation.mjs';

export default function VolunteerAppLink({repository,volunteer,edition,disabled=false}){
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[access,setAccess]=useState(null);
  const [known,setKnown]=useState(null),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const input=useRef(null),active=useRef(true);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const eligible=participates(volunteer,edition.id);
  const link=access&&access.expires>Date.now()?new URL(associationPath('/#mission='+access.token),window.location.origin).href:'';
  const qr=useMemo(()=>{
    if(!link)return null;
    try{const matrix=privateLinkQr(link);return {path:qrPath(matrix),size:matrix.length+8};}
    catch{return null;}
  },[link]);
  async function toggle(){
    if(open){setOpen(false);return;}
    setOpen(true);setError('');setNotice('');
    setBusy(true);
    try{
      const data=await repository.request('volunteer-link?'+new URLSearchParams({editionId:edition.id}));
      if(active.current)setKnown((data.links||[]).find(l=>l.volunteerId===volunteer.id)?.expires||0);
    }catch(e){if(active.current)setError(e.message);}
    finally{if(active.current)setBusy(false);}
  }
  async function create(){
    setBusy(true);setNotice('');setError('');
    try{
      const data=await repository.request('volunteer-link','POST',{volunteerId:volunteer.id,editionId:edition.id});
      if(!/^[a-f0-9]{64}$/.test(data.token)||!Number.isFinite(data.expires))throw Error('Le serveur n’a pas retourné un lien valide.');
      if(active.current){setAccess(data);setKnown(data.expires);setNotice('Lien privé créé.');}
    }catch(e){if(active.current)setError(e.message);}
    finally{if(active.current)setBusy(false);}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(link);setNotice('Lien copié.');}
    catch{input.current?.focus();input.current?.select();setNotice('Lien sélectionné : copiez-le manuellement.');}
  }
  return <section className="volunteer-profile-section volunteer-app-link">
    <button type="button" className="volunteer-app-link-toggle" aria-expanded={open} disabled={disabled||busy} onClick={toggle}>
      <ActionIcon name="external"/><span>Lien de l’application bénévole</span><ActionIcon name={open?'chevron':'arrow'}/>
    </button>
    {open&&<div className="volunteer-app-link-content">
      <small>{edition.name} · Accès individuel et privé</small>
      {!eligible?<p>Enregistrez une participation active et validée pour cette édition avant de créer un lien.</p>:<>
        {busy&&<p role="status">Chargement…</p>}
        {known>Date.now()&&!link&&<p>Un accès est déjà actif. Pour obtenir un lien à copier, créez un nouvel accès. Les anciens liens ne sont pas automatiquement révoqués, dans la limite prévue par le serveur.</p>}
        {!link&&<button type="button" className="volunteer-link-create" disabled={busy||disabled} onClick={create}>{known>Date.now()?'Créer un nouveau lien':'Créer le lien privé'}</button>}
        {link&&<>
          <p>Valable jusqu’au {new Date(access.expires).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'})}.</p>
          {qr?<div className="volunteer-app-qr"><svg xmlns="http://www.w3.org/2000/svg" viewBox={'0 0 '+qr.size+' '+qr.size} width="260" height="260" shapeRendering="crispEdges" role="img" aria-label="QR code du lien privé du bénévole"><rect width={qr.size} height={qr.size} fill="#fff"/><path d={qr.path} fill="#000"/></svg></div>:<p>QR code indisponible. Utilisez le lien ci-dessous.</p>}
          <label>Lien privé<input ref={input} readOnly value={link} onFocus={event=>event.target.select()}/></label>
          <div className="volunteer-app-link-actions"><button type="button" onClick={copy} disabled={disabled}>Copier le lien</button>
            <a href={link} target="_blank" rel="noopener noreferrer">Ouvrir l’application ↗</a></div>
          <small>Scannez ce QR code avec le téléphone du bénévole. Ne le partagez pas publiquement.</small>
        </>}
      </>}
      {notice&&<p role="status">{notice}</p>}{error&&<p role="alert" className="org-error">{error}</p>}
    </div>}
  </section>;
}
