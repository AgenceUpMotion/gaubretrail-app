import React, { useEffect, useState } from 'react';
import Modal from '../../components/ui/Modal';
import { coverage, label, publicData } from '../../domain.js';
import { readLocalBackup } from '../../lib/local-backup.mjs';
import { planningOverview } from '../planning/model.mjs';
import { operationalOverview } from '../race/model.mjs';
import { downloadFile } from '../../lib/download.mjs';

function useResource(repo, path) {
  const [value, setValue] = useState(null), [error, setError] = useState('');
  const load = async () => { setError(''); try { const result = await repo.request(path); setValue(result); return result; } catch (failure) { setError(failure.message); return null; } };
  useEffect(() => { let active = true; setValue(null); setError(''); repo.request(path).then(result => { if (active) setValue(result); }, failure => { if (active) setError(failure.message); }); return () => { active = false; }; }, [repo, path]);
  return { value, error, setError, load };
}
const dateLabel = value => new Date(value).toLocaleString('fr-FR');
function Feedback({ resource }) { return resource.error ? <p role="alert" className="org-error">{resource.error} <button onClick={resource.load}>Réessayer</button></p> : !resource.value ? <p role="status">Chargement…</p> : null; }

export function Dashboard({ repo, state, editionId, onNavigate, onCreate, onMap }) {
  const edition = state.editions.find(e => e.id === editionId), overview = planningOverview(state, editionId);
  const resource = useResource(repo, repo.capabilities.includes('applications') ? `applications?editionId=${encodeURIComponent(editionId)}` : 'session');
  const pending = resource.value?.applications?.filter(a => a.status === 'pending').length || 0;
  const operations = operationalOverview(state, editionId);
  const required = overview.posts.reduce((sum, post) => sum + post.required, 0), assigned = overview.posts.reduce((sum, post) => sum + Math.min(post.required, coverage(state, post).assigned), 0);
  return <><section className="dashboard-welcome"><div><span className="eyebrow">{edition.name}</span><h1>Préparons le prochain départ.</h1><p>{edition.site} · {edition.date || 'Date à renseigner'}</p></div><button onClick={onMap}>Explorer la carte ↗</button></section>
    <div className="race-actions"><button onClick={()=>onNavigate('club')}>Mon événement</button><button onClick={()=>onNavigate('courses')}>Parcours et traces</button><button onClick={()=>onNavigate('flows')}>Inscriptions Njuko</button><button onClick={()=>onNavigate('briefing')}>Espace bénévole</button></div>
    {operations.replacements.length>0&&<button className="dashboard-task relief-alert" onClick={()=>onNavigate('raceControl')}>{operations.replacements.length} créneau(x) à renforcer après absence →</button>}
    <div className="org-kpis">{[[`${assigned} / ${required}`, 'places couvertes'], [overview.uncovered.length, 'postes à renforcer'], [pending, 'candidatures à traiter'], [overview.conflicts.length, 'affectations en conflit']].map(([value, title]) => <article key={title}><span>{title}</span><b>{value}</b></article>)}</div>
    <div className="dashboard-columns"><section className="dashboard-card"><h2>À traiter en priorité</h2>{[[overview.uncovered.length, 'Compléter les équipes', 'posts'], [pending, 'Examiner les candidatures', 'applications'], [overview.conflicts.length, 'Résoudre les chevauchements', 'assignments'], [overview.inactive.length, 'Remplacer les bénévoles désactivés', 'assignments'], [overview.missing.length, 'Compléter les horaires et emplacements', 'posts']].filter(([, , target]) => target !== 'applications' || repo.capabilities.includes('applications')).map(([count, title, target]) => <button key={title} className="dashboard-task" data-open={target} onClick={() => onNavigate(target)}><span><strong>{title}</strong><small>{count} élément(s) à vérifier</small></span><span>→</span></button>)}{resource.error && <p role="alert">Le nombre de candidatures n’a pas pu être chargé. <button onClick={resource.load}>Réessayer</button></p>}</section>
    <section className="dashboard-card"><h2>Actions rapides</h2><div className="quick-actions"><button onClick={() => onNavigate('raceControl')}>PC course · {operations.incidents.length} événement(s) ouvert(s)</button><button onClick={() => onNavigate('roadbook')}>Préparer le roadbook</button><button onClick={() => onNavigate('timeline')}>Voir la frise des horaires</button><button onClick={() => onCreate('volunteers')}>+ Ajouter un bénévole</button><button onClick={() => onCreate('posts')}>+ Créer un poste</button><button onClick={() => onNavigate('backup')}>Consulter les sauvegardes</button><button onClick={() => onNavigate('audit')}>Voir les derniers changements</button></div><p>La couverture tient compte des bénévoles actifs et de chaque créneau du poste.</p></section></div>
    {state.migrationNotes?.length > 0 && <details className="dashboard-card"><summary>{state.migrationNotes.length} éléments importés à vérifier</summary>{state.migrationNotes.map((note, i) => <p key={i}>{note}</p>)}</details>}</>;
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
  return <section aria-label="Candidatures"><div className="org-toolbar"><label>État<select value={filter} onChange={e => setFilter(e.target.value)}><option value="pending">À traiter</option><option value="accepted">Acceptées récemment</option><option value="rejected">Refusées récemment</option><option value="">En attente et décisions récentes</option></select></label><button disabled={busy} onClick={async () => { try { await onReload(); await resource.load(); } catch (error) { resource.setError(error.message); } }}>Actualiser les candidatures</button></div><Feedback resource={resource}/>
    {resource.value && !applications.length && <p>Aucune candidature pour cette sélection.</p>}{applications.map(application => {
      const existing = state.volunteers.find(v => application.legacyVolunteerId ? v.id === application.legacyVolunteerId : String(v.email || '').toLowerCase() === application.email);
      return <article className="application-card" key={application.id}><header><h3>{application.firstName} {application.lastName}</h3><span>{({ pending: 'À traiter', accepted: 'Acceptée', rejected: 'Refusée' })[application.status]} · {dateLabel(application.submittedAt)}</span></header><p>{application.email} · {application.phone || 'Téléphone non renseigné'}</p>
        {existing && <p className="org-notice">Une fiche existe pour {label(existing)}. Vérifiez l’identité avant acceptation. Ses coordonnées restent privées. Un refus de publication pour cette édition est prioritaire.</p>}
        <dl><dt>Disponibilités</dt><dd>{application.availability || 'Non précisées'}{application.availabilitySlots?.map((slot, i) => <div key={i}>{slot.date} · {slot.start}–{slot.end}{slot.endDate && ` (fin le ${slot.endDate})`}</div>)}</dd><dt>Missions souhaitées</dt><dd>{application.missionTypes?.join(' · ') || application.preference || 'Aucune préférence'}</dd><dt>Binôme</dt><dd>{application.friend?.name || 'Aucun'}</dd><dt>Message</dt><dd>{application.notes || '—'}</dd><dt>Publication du nom et des missions</dt><dd>{application.publicVisible ? 'Autorisée' : 'Non autorisée'}</dd></dl>
        {application.status === 'pending' && <div className="org-form-actions"><button disabled={busy} onClick={() => setSelected({ application, decision: 'rejected' })}>Ne pas retenir</button><button className="primary-button" disabled={busy} onClick={() => setSelected({ application, decision: 'accepted' })}>Accepter la candidature</button></div>}</article>;
    })}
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
  return <section aria-label="Comptes organisateurs"><p>Chaque organisateur utilise son compte pour identifier ses changements dans le journal. Le compte de secours reste configuré sur le serveur.</p><button onClick={() => setEditing({ role: 'organizer', active: true })}>+ Nouvel utilisateur</button><Feedback resource={resource}/>
    <div className="org-table-wrap"><table><thead><tr><th>Nom</th><th>Identifiant</th><th>Rôle</th><th>État</th><th>Action</th></tr></thead><tbody>{resource.value?.users.map(user => <tr key={user.id}><td>{user.name}</td><td>{user.username}</td><td>{user.role === 'admin' ? 'Administrateur' : 'Organisateur'}</td><td>{user.active ? 'Actif' : 'Désactivé'}</td><td>{user.id === 'primary' ? 'Compte de secours' : <button onClick={() => setEditing(user)}>Modifier {user.name}</button>}</td></tr>)}</tbody></table></div>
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

export function Audit({ repo }) {
  const resource = useResource(repo, 'audit');
  const actions = { 'state.save': 'Données enregistrées', 'backup.restore': 'Sauvegarde restaurée', 'application.accepted': 'Candidature acceptée', 'application.rejected': 'Candidature refusée', 'user.created': 'Compte créé', 'user.updated': 'Compte modifié' };
  return <section aria-label="Journal des changements"><p>Les derniers changements enregistrés par les organisateurs.</p><button onClick={resource.load}>Actualiser le journal</button><Feedback resource={resource}/><div className="audit-list">{resource.value?.entries.map(entry => <article key={entry.id}><header><strong>{actions[entry.action] || entry.action}</strong><span>{entry.actor.name} · {dateLabel(entry.createdAt)}</span></header>{entry.details.length > 0 && <ul>{entry.details.slice(0, 20).map((detail, i) => <li key={i}>{detail.label} {detail.operation && `· ${({ created: 'ajouté', updated: 'modifié', deleted: 'supprimé' })[detail.operation]}`}</li>)}</ul>}</article>)}</div>{resource.value && !resource.value.entries.length && <p>Les prochains changements apparaîtront ici.</p>}</section>;
}
