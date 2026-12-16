'use client';
import React, { useEffect, useId, useState, useSyncExternalStore } from 'react';
import ActionIcon from '../../components/ui/ActionIcon';
import Feedback from '../../components/ui/Feedback';
import Modal from '../../components/ui/Modal';
import VolunteerForm from './VolunteerForm';
import ContactTransfer, { downloadVolunteerContacts } from './ContactTransfer';
import { Button, Card, Icon, MetricCard, PageHeader, StatusBadge, initials } from '../organization/overview/Primitives';
import { assignmentHours, selectVolunteers, volunteerName } from './model.mjs';
import { downloadMission } from '../missions/document.mjs';

export default function VolunteersPage({ repository, editionId, onSave, onReload, organizationOnly = false, createRequest = 0 }) {
  const state = useSyncExternalStore(repository.store.subscribe, repository.store.getSnapshot, repository.store.getSnapshot);
  const [filters, setFilters] = useState({ query: '', status: '', postId: '', sort: 'asc' });
  const [editing, setEditing] = useState(null);
  useEffect(() => { if (createRequest) setEditing({}); }, [createRequest]);
  const [deleting, setDeleting] = useState(null);
  const [actionId, setActionId] = useState(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const result = selectVolunteers(state, editionId, { ...filters, organizationOnly });
  const edition = state.editions.find(item => item.id === editionId);
  const posts = state.posts.filter(post => post.editionId === editionId).sort((a, b) => String(a.number).localeCompare(String(b.number), 'fr', { numeric: true }));
  const filter = (key, value) => setFilters(previous => ({ ...previous, [key]: value }));

  async function save(next) {
    setBusy(true); setError(''); setNotice('');
    try { await onSave(next); setNotice('Modifications enregistrées.'); }
    finally { setBusy(false); }
  }
  async function toggle(volunteer) {
    try {
      const next = structuredClone(repository.state);
      const target = next.volunteers.find(item => item.id === volunteer.id);
      target.active = !volunteer.active;
      await save(next);
    } catch (failure) { setError(failure.message); }
  }
  async function toggleAll(active) {
    try {
      const ids = new Set(result.records.map(volunteer => volunteer.id));
      const next = structuredClone(repository.state);
      next.volunteers.forEach(volunteer => { if (ids.has(volunteer.id)) volunteer.active = active; });
      await save(next);
    } catch (failure) { setError(failure.message); }
  }
  async function transfer(volunteer) {
    try {
      const next = structuredClone(repository.state);
      const target = next.volunteers.find(item => item.id === volunteer.id);
      target.organizationMember = !organizationOnly;
      if (organizationOnly) target.editionIds = [...new Set([...(target.editionIds || []), editionId, ...next.assignments.filter(assignment => assignment.volunteerId === target.id).map(assignment => assignment.editionId)])];
      await save(next);
    } catch (failure) { setError(failure.message); }
  }
  async function remove() {
    try {
      const next = structuredClone(repository.state);
      next.volunteers = next.volunteers.filter(item => item.id !== deleting.id);
      await save(next); setDeleting(null);
    } catch (failure) { setError(failure.message); }
  }
  async function reload() {
    setBusy(true); setError('');
    try { await onReload(); setNotice('Données du serveur rechargées.'); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  function rowActions(volunteer, assignments, closeActions = () => {}) {
    const name = volunteerName(volunteer);
    const activeLabel = volunteer.active ? 'Désactiver' : 'Activer';
    const transferLabel = organizationOnly ? 'Transférer vers les bénévoles' : 'Transférer vers l’équipe organisation';
    const actions = [
      ['download', 'Fiche mission', `Télécharger la fiche de ${name}`, !assignments.length,
        () => downloadMission(state, volunteer.id, editionId, { privateView: true }), ''],
      ['active', activeLabel, `${activeLabel} ${name}`, false, () => toggle(volunteer), `active-action ${volunteer.active ? 'is-enabled' : ''}`],
      [organizationOnly ? 'transfer' : 'crown', transferLabel, `${transferLabel} ${name}`, false, () => transfer(volunteer), 'transfer-action'],
      ['delete', 'Supprimer', `Supprimer ${name}`, false, () => { setError(''); setDeleting(volunteer); }, 'delete-action'],
    ];
    return actions.map(([icon, text, label, disabled, run, variant]) => {
      const onClick = () => { closeActions(); run(); };
      return organizationOnly
        ? <button key={icon} type="button" className={`icon-action ${variant}`} disabled={busy || disabled} title={text} aria-label={label} onClick={onClick}>
          <ActionIcon name={icon}/><span className="mobile-action-label">{text}</span>
        </button>
        : <Button key={icon} disabled={busy || disabled} aria-label={label} onClick={onClick}>
          <ActionIcon name={icon}/>{text}
        </Button>;
    });
  }

  const title = organizationOnly ? 'Équipe organisation' : 'Annuaire des bénévoles';
  const pending = result.records.filter(person => person.applicationPending).length;
  const avatarStyles = ['pink', 'yellow', 'cream', 'mint'];
  const avatarByVolunteer = new Map(result.records.map((volunteer, index) => [volunteer.id, avatarStyles[index % avatarStyles.length]]));
  const metrics = [
    [organizationOnly ? 'Membres organisation' : 'Total bénévoles', result.total, "Dans l'annuaire", 'users', 'pink'],
    ['Affectés', result.assigned, 'Sur un poste de terrain', 'checksquare', 'mint'],
    ['Disponibles', result.available, organizationOnly ? 'Actifs sans poste' : 'Validés sans poste', 'alert', 'yellow'],
    ['À valider', pending, organizationOnly ? 'Participations en attente' : 'Inscriptions en attente', 'clock', 'cream'],
  ];
  const search = <label className={organizationOnly ? 'kelpost-search' : 'kp-volunteer-search'}>
    {organizationOnly ? <ActionIcon name="search"/> : <Icon name="search" small/>}
    <input type="search" aria-label="Rechercher un bénévole" placeholder="Rechercher un nom, un rôle..." value={filters.query} onChange={event => filter('query', event.target.value)}/>
  </label>;
  const statusFilter = <select aria-label="Filtrer par statut" value={filters.status} onChange={event => filter('status', event.target.value)}>
    <option value="">Tous les statuts</option>
    <option value="assigned">Affectés</option>
    <option value="free">{organizationOnly ? 'Actifs sans poste' : 'Validés sans poste'}</option>
    <option value="pending">En attente de validation</option>
    <option value="active">Actifs</option>
    <option value="inactive">Inactifs</option>
  </select>;
  const extraFilters = <details className={organizationOnly ? 'directory-filters kelpost-filter-options' : 'kp-directory-details'}>
    <summary>Filtres et tri{filters.postId && <span className="filter-count">1</span>}</summary>
    <div className="directory-filter-fields">
      <select aria-label="Filtrer par poste" value={filters.postId} onChange={event => filter('postId', event.target.value)}><option value="">Tous les postes</option><option value="none">Sans poste</option>{posts.map(post => <option key={post.id} value={post.id}>{post.number} · {post.name}</option>)}</select>
      <select aria-label="Trier les bénévoles" value={filters.sort} onChange={event => filter('sort', event.target.value)}><option value="asc">Nom A → Z</option><option value="desc">Nom Z → A</option><option value="post-asc">Poste A → Z</option><option value="post-desc">Poste Z → A</option></select>
    </div>
  </details>;
  const tools = <details className={organizationOnly ? 'directory-tools kelpost-filter-options' : 'kp-directory-details'}>
    <summary>Outils de l’annuaire</summary>
    <div className="directory-tool-actions">
      <button disabled={busy || !result.records.length} onClick={() => toggleAll(true)}>Tout activer</button>
      <button disabled={busy || !result.records.length} onClick={() => toggleAll(false)}>Tout désactiver</button>
      <button disabled={busy} onClick={reload}>Actualiser</button>
    </div>
    <ContactTransfer records={result.records} state={state} editionId={editionId} getSnapshot={repository.store.getSnapshot} onSave={save} disabled={busy}/>
  </details>;
  const feedback = <>
    <Feedback className="react-save-status" message={busy ? 'Enregistrement…' : notice} kind={busy ? 'loading' : 'success'} onDismiss={() => setNotice('')}/>
    {error && !deleting && <p className="org-error" role="alert">{error} <button disabled={busy} onClick={reload}>Recharger les données</button></p>}
    <p className={organizationOnly ? 'org-result-count' : 'kp-visually-hidden'} aria-live="polite">{result.items.length} résultat(s)</p>
  </>;

  const table = <div className={organizationOnly ? 'org-table-wrap' : 'kp-directory-table-wrap'}>
    <table className={organizationOnly ? 'volunteer-table' : 'kp-directory-table'}>
      <thead><tr>
        <th scope="col" aria-sort={filters.sort === 'asc' ? 'ascending' : filters.sort === 'desc' ? 'descending' : 'none'}>
          <button className="table-sort" onClick={() => filter('sort', filters.sort === 'asc' ? 'desc' : 'asc')}>Bénévole</button>
        </th>
        <th scope="col">Rôle</th>
        <th scope="col" aria-sort={filters.sort === 'post-asc' ? 'ascending' : filters.sort === 'post-desc' ? 'descending' : 'none'}>
          <button className="table-sort" onClick={() => filter('sort', filters.sort === 'post-asc' ? 'post-desc' : 'post-asc')}>Affectation</button>
        </th>
        <th scope="col">Statut</th><th scope="col" aria-label="Actions">{organizationOnly && <span className="brand-label">Actions</span>}</th>
      </tr></thead>
      <tbody>{result.items.map(({ volunteer, assignments, posts: assignedPosts }) => {
        const name = volunteerName(volunteer);
        const displayName = organizationOnly ? name : [volunteer.firstName, volunteer.lastName].filter(Boolean).join(' ');
        const editLabel = `Modifier ${name}`;
        const moreLabel = `Autres actions de ${name}`;
        const status = volunteer.applicationPending ? 'En attente' : !volunteer.active ? 'Désactivé' :
          assignments.length ? `Affecté · ${assignments.length} mission(s)` : organizationOnly ? 'Actif' : 'Validé · sans poste';
        const tone = volunteer.applicationPending ? 'warn' : volunteer.active && assignments.length ? 'ok' : 'neutral';
        return <tr key={volunteer.id} className={organizationOnly ? `volunteer-row ${volunteer.active ? 'is-active' : 'is-inactive'}` : undefined}>
          <td data-label="Bénévole" className={organizationOnly ? 'volunteer-identity-cell' : undefined}>
            <div className={organizationOnly ? 'reference-person' : 'kp-directory-person'}>
              <span className={organizationOnly ? 'reference-avatar' : `kp-avatar kp-${avatarByVolunteer.get(volunteer.id)}`}
                aria-hidden="true">{initials([volunteer.firstName, volunteer.lastName].filter(Boolean).join(' '))}</span>
              <div><button className={organizationOnly ? 'org-link' : 'kp-directory-name'} disabled={busy} onClick={() => setEditing(volunteer)}>{displayName}</button>
                <small>{volunteer.email || volunteer.phone || 'Contact non renseigné'}</small></div>
            </div>
          </td>
          <td data-label="Rôle">{volunteer.organizationMember ? 'Organisation' :
            [...new Set(assignedPosts.map(post => post.postType).filter(Boolean))].join(' · ') || 'Bénévole'}</td>
          <td data-label="Affectation" className={organizationOnly ? 'reference-volunteer-posts' : 'kp-directory-posts'}>
            {assignedPosts.length ? assignedPosts.map((post, index) => {
              const hours = assignments.filter(assignment => assignment.postId === post.id).map(assignmentHours).join(' · ');
              return organizationOnly
                ? <div key={`${post.id}-${index}`}><b>P{post.number} · {post.name}</b><small>{hours}</small></div>
                : <div key={`${post.id}-${index}`} title={hours}>
                  <b>Poste {post.number}</b><div className="kp-small kp-muted">{post.name}</div>
                  <span className="kp-visually-hidden">{hours}</span>
                </div>;
            }) : <span className="kp-muted">Non affecté</span>}
          </td>
          <td data-label="Statut" className={organizationOnly ? 'volunteer-status' : undefined}>
            {organizationOnly
              ? <span className={`org-badge ${volunteer.active && !volunteer.applicationPending ? 'is-active' : 'is-inactive'}`}>{status}</span>
              : <StatusBadge tone={tone}>{status}</StatusBadge>}
          </td>
          <td data-label="Actions" className={organizationOnly ? 'org-row-actions volunteer-actions' : 'kp-directory-tight'}>
            {organizationOnly ? <>
              <button className="icon-action edit-action" disabled={busy} title="Modifier" aria-label={editLabel} onClick={() => setEditing(volunteer)}><ActionIcon name="edit"/><span className="mobile-action-label">Modifier</span></button>
              <details className="reference-row-menu"><summary aria-label={moreLabel}>⋯</summary><div>{rowActions(volunteer, assignments)}</div></details>
            </> : <>
              <Button className="kp-icon kp-sm" icon="edit" disabled={busy} title="Modifier" aria-label={editLabel} onClick={() => setEditing(volunteer)}/>
              <Button className="kp-icon kp-sm kp-directory-more" disabled={busy} title={moreLabel} aria-label={moreLabel} onClick={() => setActionId(volunteer.id)}>⋯</Button>
            </>}
          </td>
        </tr>;
      })}{!result.items.length && <tr><td colSpan={5} className={organizationOnly ? undefined : 'kp-directory-empty'}>Aucun bénévole ne correspond à ces filtres.</td></tr>}</tbody>
    </table>
  </div>;
  const selected = result.items.find(item => item.volunteer.id === actionId);

  return <section aria-label={title} data-react-feature={organizationOnly ? 'organization-team' : 'volunteers'}>
    {organizationOnly ? <>
      <p className="edition-scope-note"><strong>Équipe commune à toutes les éditions</strong> · Seuls les postes et horaires affichés ci-dessous concernent {edition?.name}.</p>
      <div className="volunteer-overview volunteer-overview-compact">
        {metrics.map(([label, value, description, icon, color]) => <article key={label}>
          <span className={`reference-icon-tile ${color === 'cream' ? '' : color}`}><ActionIcon name={icon}/></span>
          <b>{value}</b><span>{label}</span><small>{description}</small>
        </article>)}
      </div>
      <article className="reference-volunteer-directory">
        <div className="org-toolbar volunteer-toolbar volunteer-directory-toolbar">
          {search}{statusFilter}<button className="primary-button" disabled={busy} onClick={() => setEditing({})}>+ Ajouter</button>
          {extraFilters}{tools}
        </div>
        {feedback}{table}
      </article>
    </> : <>
      <PageHeader title="Bénévoles" description="Votre annuaire et les disponibilités de l'équipe.">
        <Button icon="download" disabled={busy} onClick={() => downloadVolunteerContacts(result.records, editionId)}>Exporter</Button>
        <Button className="kp-primary" icon="plus" disabled={busy} onClick={() => setEditing({})}>Ajouter un bénévole</Button>
      </PageHeader>
      <div className="kp-grid4 kp-directory-metrics">
        {metrics.map(([label, value, description, icon, color]) => <MetricCard key={label} title={label} value={value}
          description={description} icon={icon} color={color} tinted={color === 'yellow'}/>)}
      </div>
      <Card className="kp-directory-card">
        <div className="kp-volunteer-toolbar">
          <div className="kp-volunteer-search-group">
            {search}
            <Button className="kp-icon kp-sm kp-ghost kp-directory-options-button" icon="settings"
              aria-label="Filtres et outils de l’annuaire" aria-expanded={optionsOpen} aria-controls={optionsId}
              title="Filtres et outils de l’annuaire" onClick={() => setOptionsOpen(previous => !previous)}/>
          </div>
          {statusFilter}
        </div>
        <div className="kp-directory-options" id={optionsId} hidden={!optionsOpen}>{extraFilters}{tools}</div>
        {feedback}{table}
      </Card>
      <p className="kp-directory-note"><strong>{edition?.name}</strong> · Les missions sont publiques si le poste est publié, le bénévole actif et la publication autorisée dans sa fiche.</p>
    </>}
    {selected && <Modal title={`Actions · ${volunteerName(selected.volunteer)}`} className="kp-form-drawer" onClose={() => setActionId(null)}>
      <div className="kp-directory-action-list">{rowActions(selected.volunteer, selected.assignments, () => setActionId(null))}</div>
    </Modal>}
    {editing && <VolunteerForm initial={editing} state={state} editionId={editionId} getSnapshot={repository.store.getSnapshot} onSave={save}
      onClose={() => setEditing(null)} organizationMember={organizationOnly} modalClassName={organizationOnly ? undefined : 'kp-form-drawer'}/>}
    {deleting && <Modal title="Supprimer le bénévole" busy={busy} onClose={() => { setDeleting(null); setError(''); }}>
      <p>Supprimer {volunteerName(deleting)} ? Les affectations et les autres relations doivent être retirées auparavant.</p>
      {error && <p className="org-error" role="alert">{error}</p>}
      <div className="org-form-actions"><button disabled={busy} onClick={() => { setDeleting(null); setError(''); }}>Annuler</button><button disabled={busy} onClick={remove}>Supprimer</button></div>
    </Modal>}
  </section>;
}
