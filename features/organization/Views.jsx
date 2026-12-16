import React, { useEffect, useState } from 'react';
import Modal from '../../components/ui/Modal';
import ActionIcon from '../../components/ui/ActionIcon';
import { label, publicData } from '../../domain.js';
import { readLocalBackup } from '../../lib/local-backup.mjs';
import { downloadFile } from '../../lib/download.mjs';

import { useResource } from './useResource.mjs';
export { Dashboard } from './overview/Dashboard';

const dateLabel = value => new Date(value).toLocaleString('fr-FR');
function Feedback({ resource }) { return resource.error ? <p role="alert" className="org-error">{resource.error} <button onClick={resource.load}>Réessayer</button></p> : !resource.value ? <p role="status">Chargement…</p> : null; }

function ApplicationAccess({repo,application,editionId}) {
  const [link,setLink]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  async function update(revoke){
    setBusy(true);setNotice('');
    if(revoke)setLink('');
    try{
      const result=await repo.request('application-link',revoke?'DELETE':'POST',{applicationId:application.id,editionId});
      if(!revoke)setLink(`${location.origin}/#mission=${result.token}`);
      setNotice(revoke?'Liens de suivi révoqués.':'Lien de suivi créé. Transmettez-le à la personne concernée.');
    }catch(error){setNotice(error.message);}finally{setBusy(false);}
  }
  return <div className="org-form-actions">
    <button disabled={busy} onClick={()=>update(false)}>Créer un lien de suivi</button>
    <button disabled={busy} onClick={()=>update(true)}>Révoquer les liens de suivi</button>
    {link&&<input aria-label="Lien de suivi de candidature" readOnly value={link} onFocus={event=>event.target.select()}/>}
    {notice&&<p role="status">{notice}</p>}
  </div>;
}

export function Applications({ repo, state, editionId, onReload }) {
  const resource = useResource(repo, `applications?editionId=${encodeURIComponent(editionId)}`);
  const [filter, setFilter] = useState('pending'), [selected, setSelected] = useState(null), [busy, setBusy] = useState(false);
  const applications = (resource.value?.applications || []).filter(a => !filter || a.status === filter);
  async function review() {
    setBusy(true); resource.setError('');
    try { if (Number.isSafeInteger(repo.revision) && repo.revision !== resource.value.revision) throw Error('Le planning a changé. Fermez cette confirmation puis actualisez les candidatures avant de décider.'); await repo.request('applications/review', 'POST', { id: selected.application.id, decision: selected.decision, revision: resource.value.revision }); setSelected(null); await onReload(); await resource.load(); }
    catch (error) { resource.setError(error.message); } finally { setBusy(false); }
  }
  return <section className="reference-applications" aria-label="Candidatures"><div className="reference-metrics">{[['pending','En attente','À examiner','clock','yellow'],['accepted','Acceptées','Décisions récentes','users','mint'],['rejected','Refusées','Décisions récentes','x','pink']].map(([status,title,description,icon,color])=><article key={status}><header><span>{title}</span><span className={`reference-icon-tile ${color}`}><ActionIcon name={icon}/></span></header><strong>{resource.value?(resource.value.applications||[]).filter(item=>item.status===status).length:'—'}</strong><small>{description}</small></article>)}</div><div className="reference-data-card"><header><h2>{filter==='pending'?'Demandes à examiner':'Dossiers de candidature'}</h2><p>Disponibilités, missions souhaitées et binômes.</p></header><div className="org-toolbar"><label>État<select value={filter} onChange={e => setFilter(e.target.value)}><option value="pending">À traiter</option><option value="accepted">Acceptées récemment</option><option value="rejected">Refusées récemment</option><option value="">En attente et décisions récentes</option></select></label><button disabled={busy} onClick={async () => { try { await onReload(); await resource.load(); } catch (error) { resource.setError(error.message); } }}>Actualiser les candidatures</button></div><Feedback resource={resource}/>
    {resource.value && !applications.length && <p>Aucune candidature pour cette sélection.</p>}{applications.map(application => {
      const existing = state.volunteers.find(v => application.legacyVolunteerId ? v.id === application.legacyVolunteerId : String(v.email || '').toLowerCase() === application.email);
      return <article className="application-card reference-application-row" key={application.id}><header><div className="reference-person"><span className="reference-avatar" aria-hidden="true">{application.firstName?.[0]}{application.lastName?.[0]}</span><h3>{application.firstName} {application.lastName}</h3></div><span className="reference-chip">{({ pending: 'À traiter', accepted: 'Acceptée', rejected: 'Refusée' })[application.status]} · {dateLabel(application.submittedAt)}</span></header><p>{application.email} · {application.phone || 'Téléphone non renseigné'}</p>
        {existing && <p className="org-notice">Une fiche existe pour {label(existing)}. Vérifiez l’identité avant acceptation. Le rapprochement conserve les coordonnées de la fiche existante.</p>}
        <dl><dt>Disponibilités</dt><dd>{application.availability || 'Non précisées'}{application.availabilitySlots?.map((slot, i) => <div key={i}>{slot.date} · {slot.start}–{slot.end}{slot.endDate && ` (fin le ${slot.endDate})`}</div>)}</dd><dt>Missions souhaitées</dt><dd>{application.missionTypes?.join(' · ') || application.preference || 'Aucune préférence'}</dd><dt>Binôme</dt><dd>{application.friend?.name || 'Aucun'}</dd><dt>Message</dt><dd>{application.notes || '—'}</dd></dl>
        <ApplicationAccess repo={repo} application={application} editionId={editionId}/>
        {application.status === 'pending' && <div className="org-form-actions"><button disabled={busy} onClick={() => setSelected({ application, decision: 'rejected' })}>Ne pas retenir</button><button className="primary-button" disabled={busy} onClick={() => setSelected({ application, decision: 'accepted' })}>Accepter la candidature</button></div>}</article>;
    })}</div>
    {selected && <Modal title={selected.decision === 'accepted' ? 'Valider cette participation' : 'Refuser cette candidature'} busy={busy} onClose={() => setSelected(null)}><p>{selected.application.firstName} {selected.application.lastName} · {selected.application.email}</p><p>Cette décision concerne uniquement l’édition sélectionnée.</p>{resource.error && <p role="alert">{resource.error}</p>}<div className="org-form-actions"><button disabled={busy} onClick={() => setSelected(null)}>Annuler</button><button disabled={busy} onClick={review}>Confirmer la décision</button></div></Modal>}
  </section>;
}

export function Accounts({ repo }) {
  const resource = useResource(repo, 'users');
  const [editing, setEditing] = useState(null), [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault(); setBusy(true); resource.setError('');
    const data = new FormData(event.currentTarget);
    try { await repo.request('users', editing.id ? 'PUT' : 'POST', { ...editing, name: data.get('name'), username: data.get('username'), role: data.get('role'), active: data.has('active'), password: data.get('password') }); if (editing.id === repo.user.id) { location.reload(); return; } setEditing(null); await resource.load(); }
    catch (error) { resource.setError(error.message); } finally { setBusy(false); }
  }
  return <section aria-label="Comptes organisateurs"><div><button className="primary-button" onClick={() => setEditing({ role: 'organizer', active: true })}><ActionIcon name="plus"/>Nouvel utilisateur</button></div><Feedback resource={resource}/>
    <section className="reference-data-card"><header><h2>Comptes nominatifs</h2><p>Chaque organisateur utilise son compte pour identifier ses changements dans le journal.</p></header><div className="reference-table-scroll"><table><thead><tr><th>Utilisateur</th><th>Rôle</th><th>État</th><th>Action</th></tr></thead><tbody>{resource.value?.users.map(user => <tr key={user.id}><td><div className="reference-person"><span className="reference-avatar" aria-hidden="true">{user.name.split(/\s+/).slice(0,2).map(part=>part[0]).join('')}</span><div><b>{user.name}</b><small>{user.username}</small></div></div></td><td>{user.role === 'admin' ? 'Administrateur' : 'Organisateur'}</td><td><span className={`reference-chip ${user.active?'mint':'yellow'}`}>{user.active ? 'Actif' : 'Désactivé'}</span></td><td>{user.id === 'primary' ? 'Compte de secours' : <button onClick={() => setEditing(user)}><ActionIcon name="edit"/>Modifier {user.name}</button>}</td></tr>)}</tbody></table></div></section>
    <div className="reference-split"><section className="reference-data-card"><header><h2>Administrateur</h2></header><p>Utilisateurs, paramètres, sauvegardes et données de son association.</p></section><section className="reference-data-card"><header><h2>Organisateur</h2></header><p>Préparation, données de l’événement et affectations de l’édition.</p></section></div>
    {editing && <Modal title={editing.id ? 'Modifier le compte' : 'Créer un compte nominatif'} busy={busy} onClose={() => setEditing(null)}><form className="org-form" onSubmit={save}><fieldset disabled={busy}><label>Nom<input name="name" required maxLength={120} defaultValue={editing.name || ''}/></label><label>Identifiant<input name="username" required minLength={3} maxLength={200} defaultValue={editing.username || ''}/></label><label>Rôle<select name="role" defaultValue={editing.role}><option value="organizer">Organisateur</option><option value="admin">Administrateur</option></select></label><label className="org-check"><input type="checkbox" name="active" defaultChecked={editing.active}/>Compte actif</label><label>{editing.id ? 'Nouveau mot de passe (facultatif)' : 'Mot de passe'}<input name="password" type="password" minLength={12} maxLength={256} required={!editing.id} autoComplete="new-password"/></label></fieldset>{resource.error && <p role="alert">{resource.error}</p>}<p>Une modification ferme les sessions de ce compte.</p><button disabled={busy}>Enregistrer le compte</button></form></Modal>}
  </section>;
}

export function Account({ repo }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  if (repo.user.id === 'primary') return <p>Vous utilisez le compte de secours. Créez un compte nominatif dans Utilisateurs pour disposer de votre propre mot de passe et identifier vos changements.</p>;
  async function submit(event) {
    event.preventDefault(); const data = new FormData(event.currentTarget); setError('');
    if (data.get('password') !== data.get('confirmation')) { setError('Les mots de passe doivent être identiques.'); return; }
    setBusy(true);
    try { await repo.request('account', 'PUT', { currentPassword: data.get('currentPassword'), password: data.get('password') }); location.reload(); }
    catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  return <form className="org-form narrow-form" onSubmit={submit}><h3>Changer mon mot de passe</h3><label>Mot de passe actuel<input name="currentPassword" type="password" required autoComplete="current-password"/></label><label>Nouveau mot de passe<input name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password"/></label><label>Confirmer le mot de passe<input name="confirmation" type="password" required minLength={12} maxLength={256} autoComplete="new-password"/></label>{error && <p role="alert">{error}</p>}<button disabled={busy}>Enregistrer et me reconnecter</button></form>;
}

export function Backups({ repo, state, onReload }) {
  const resource = useResource(repo, 'backups');
  const [selected, setSelected] = useState(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  const [legacy, setLegacy] = useState(null);
  useEffect(() => { try { setLegacy(readLocalBackup(localStorage)); } catch (error) { resource.setError(error.message); } }, []);
  async function restore() {
    setBusy(true); resource.setError('');
    try { await repo.request('backups/restore', 'POST', { id: selected.id, revision: repo.revision }); setSelected(null); await onReload(); await resource.load(); setNotice('Sauvegarde restaurée. L’état précédent reste disponible dans l’historique.'); }
    catch (failure) { resource.setError(failure.message); } finally { setBusy(false); }
  }
  async function importFile(event) {
    const file = event.target.files[0]; event.target.value = ''; if (!file) return;
    try { if (file.size > 12 * 1024 * 1024) throw Error('Fichier trop volumineux.'); const next = repo.migrate(JSON.parse(await file.text())); setSelected({ imported: next, revision: repo.revision, id: 'import', name: file.name }); }
    catch (failure) { resource.setError(failure.message); }
  }
  async function importConfirmed() {
    setBusy(true); resource.setError('');
    try { if (selected.revision !== repo.revision) throw Error('Les données ont changé. Sélectionnez à nouveau le fichier.'); downloadFile('kelpost-avant-restauration.json', JSON.stringify(state, null, 2)); await repo.save(selected.imported); setSelected(null); await onReload(); await resource.load(); }
    catch (failure) { resource.setError(failure.message); } finally { setBusy(false); }
  }
  return <section aria-label="Sauvegardes"><p>Les 100 dernières versions et 30 instantanés quotidiens sont conservés automatiquement lors des modifications. Une restauration remplace les données d’organisation ; les comptes et candidatures reçues séparément sont conservés.</p><p>Conservez aussi un export sur un autre support pour couvrir une panne de l’hébergement.</p><div className="org-toolbar">{repo.user.role==='admin'&&<button onClick={() => downloadFile('kelpost-prive.json', JSON.stringify(state, null, 2))}>Exporter les données privées</button>}<button onClick={() => downloadFile('public.json', JSON.stringify(publicData(state), null, 2))}>Exporter les données publiques</button>{legacy && <button onClick={() => downloadFile('kelpost-recuperation-navigateur.json', JSON.stringify(legacy.data, null, 2))}>Exporter les anciennes données de ce navigateur</button>}{repo.user.role === 'admin' && <label className="file-button">Importer une sauvegarde<input type="file" accept=".json" onChange={importFile}/></label>}<button disabled={busy} onClick={resource.load}>Actualiser</button></div><Feedback resource={resource}/><p role="status">{notice}</p>
    <div className="backup-list">{resource.value?.backups.map(backup => <article key={backup.id}><div><strong>{backup.type === 'daily' ? 'Instantané quotidien' : 'Version'} · révision {backup.revision}</strong><small>{dateLabel(backup.createdAt)}</small></div>{repo.user.role==='admin'&&<button disabled={busy} onClick={async () => { try { const result = await repo.request(`backups/${encodeURIComponent(backup.id)}`); downloadFile(`kelpost-${backup.revision}.json`, JSON.stringify(result.state, null, 2)); } catch (error) { resource.setError(error.message); } }}>Télécharger</button>}{repo.user.role === 'admin' && <button disabled={busy} onClick={() => setSelected(backup)}>Restaurer</button>}</article>)}</div>{resource.value && !resource.value.backups.length && <p>L’historique apparaîtra après le premier enregistrement.</p>}
    {selected && <Modal title="Restaurer les données d’organisation" busy={busy} onClose={() => setSelected(null)}><p>{selected.name || `Révision ${selected.revision}`}. Les modifications ultérieures seront remplacées. L’état actuel sera conservé avant remplacement.</p>{resource.error && <p role="alert">{resource.error}</p>}<div className="org-form-actions"><button disabled={busy} onClick={() => setSelected(null)}>Annuler</button><button disabled={busy} onClick={selected.imported ? importConfirmed : restore}>Confirmer la restauration</button></div></Modal>}
  </section>;
}

export function Audit({ repo, state, onNavigate }) {
  const resource = useResource(repo, 'audit');
  const actions = { 'state.save': 'Données enregistrées', 'backup.restore': 'Sauvegarde restaurée', 'application.accepted': 'Candidature acceptée', 'application.rejected': 'Candidature refusée', 'user.created': 'Compte créé', 'user.updated': 'Compte modifié' };
  return <section aria-label="Journal des changements"><div className="reference-split"><section className="reference-data-card"><header><h2>Sauvegardes</h2><p>Instantanés et restauration des données de l’organisation.</p></header><div className="reference-detail-line"><ActionIcon name="download"/><div><b>Exporter les données</b><p>Un instantané JSON de votre organisation.</p></div></div><div className="race-actions">{repo.user?.role==='admin'&&<button className="primary-button" onClick={()=>downloadFile('kelpost-prive.json',JSON.stringify(state,null,2))}><ActionIcon name="download"/>Exporter JSON</button>}<button onClick={()=>onNavigate('backup')}><ActionIcon name="upload"/>Sauvegardes et restauration</button></div></section><section className="reference-data-card"><header><h2>Confidentialité</h2><p>Accès privés et traçabilité.</p></header><div className="reference-detail-line"><ActionIcon name="lock"/><div><b>Parcours privés</b><p>Les bénévoles accèdent uniquement aux parcours autorisés pour leurs missions.</p></div></div><div className="reference-detail-line"><ActionIcon name="shield"/><div><b>Comptes nominatifs</b><p>Les modifications enregistrent leur auteur et leur date.</p></div></div></section></div><section className="reference-data-card"><header><h2>Journal des modifications</h2><p>Les derniers changements enregistrés par les organisateurs.</p></header><div className="race-actions"><button onClick={resource.load}><ActionIcon name="refresh"/>Actualiser le journal</button></div><Feedback resource={resource}/><div className="reference-table-scroll"><table><thead><tr><th>Date</th><th>Action</th><th>Détail</th><th>Auteur</th></tr></thead><tbody>{resource.value?.entries.map(entry=><tr key={entry.id}><td>{dateLabel(entry.createdAt)}</td><td><b>{actions[entry.action]||entry.action}</b></td><td>{entry.details.slice(0,20).map((detail,index)=><small key={index}>{detail.label} {({created:'· ajouté',updated:'· modifié',deleted:'· supprimé'})[detail.operation]||''}</small>)}</td><td>{entry.actor.name}</td></tr>)}{resource.value&&!resource.value.entries.length&&<tr><td colSpan="4">Les prochains changements apparaîtront ici.</td></tr>}</tbody></table></div></section></section>;
}
