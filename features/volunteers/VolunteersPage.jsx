'use client';
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import ActionIcon from '../../components/ui/ActionIcon';
import Feedback from '../../components/ui/Feedback';
import Modal from '../../components/ui/Modal';
import VolunteerForm from './VolunteerForm';
import ContactTransfer, { downloadVolunteerContacts } from './ContactTransfer';
import { Button, Card, Icon, MetricCard, PageHeader, StatusBadge, initials } from '../organization/overview/Primitives';
import { organizationRole, assignmentHours, selectVolunteers, validateVolunteerParticipation, volunteerName } from './model.mjs';
import { activeForEdition, setVolunteerActive } from '../../lib/participation.mjs';
import { downloadMission } from '../missions/document.mjs';

const avatarStyles = ['pink', 'yellow', 'cream', 'mint'];

export default function VolunteersPage({ repository, editionId, onSave, onReload, organizationOnly = false, createRequest = 0 }) {
  const state = useSyncExternalStore(repository.store.subscribe, repository.store.getSnapshot, repository.store.getSnapshot);
  const [filters, setFilters] = useState({ query: '', status: '', postId: '', sort: 'asc' });
  const [editing, setEditing] = useState(null);
  useEffect(() => { if (createRequest) setEditing({}); }, [createRequest]);
  const [deleting, setDeleting] = useState(null);
  const [actionId, setActionId] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [checked, setChecked] = useState(() => new Set());
  const selectAll = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const result = selectVolunteers(state, editionId, { ...filters, organizationOnly });
  const edition = state.editions.find(item => item.id === editionId);
  const posts = state.posts.filter(post => post.editionId === editionId).sort((a, b) => String(a.number).localeCompare(String(b.number), 'fr', { numeric: true }));
  const selection = result.items.filter(({ volunteer }) => checked.has(volunteer.id));
  const pendingSelection = selection.filter(item => item.pending);
  const allChecked = selection.length > 0 && selection.length === result.items.length;
  const partiallyChecked = selection.length > 0 && !allChecked;
  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = partiallyChecked;
  }, [partiallyChecked]);

  function filter(key, value) {
    setFilters(previous => ({ ...previous, [key]: value }));
    if (key !== 'sort') setChecked(new Set());
  }
  function checkVolunteer(id, selected) {
    setChecked(previous => {
      const next = new Set(previous);
      if (selected) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function save(next, message = 'Modifications enregistrées.') {
    setBusy(true); setError(''); setNotice('');
    try { await onSave(next); setNotice(message); }
    finally { setBusy(false); }
  }
  async function toggle(volunteer) {
    try {
      const next = structuredClone(repository.state);
      const target = next.volunteers.find(item => item.id === volunteer.id);
      setVolunteerActive(target, editionId, !activeForEdition(volunteer, editionId));
      await save(next);
    } catch (failure) { setError(failure.message); }
  }
  async function setSelectionActive(active) {
    try {
      if (repository.state !== state) throw Error('L’annuaire a changé. Vérifiez la sélection avant de réessayer.');
      const ids = new Set(selection.map(({ volunteer }) => volunteer.id));
      const next = structuredClone(state);
      next.volunteers.forEach(volunteer => { if (ids.has(volunteer.id)) setVolunteerActive(volunteer, editionId, active); });
      await save(next);
      setChecked(new Set());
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
  async function validateSelection() {
    try {
      if (repository.state !== state) throw Error('L’annuaire a changé. Vérifiez la sélection avant de réessayer.');
      const next = structuredClone(state);
      const ids = new Set(pendingSelection.map(({ volunteer }) => volunteer.id));
      for (const volunteer of next.volunteers) {
        if (ids.has(volunteer.id)) validateVolunteerParticipation(volunteer, editionId);
      }
      await save(next, ids.size === 1 ? '1 inscription validée.' : `${ids.size} inscriptions validées.`);
      setChecked(new Set());
    } catch (failure) { setError(failure.message); }
  }
  function confirmRemoval(volunteers) {
    setError('');
    setDeleting({ volunteers, base: state });
  }
  function cancelRemoval() {
    setDeleting(null);
    setError('');
  }
  async function remove() {
    try {
      if (repository.state !== deleting.base) throw Error('L’annuaire a changé. Fermez cette confirmation et vérifiez les fiches à supprimer.');
      const ids = new Set(deleting.volunteers.map(volunteer => volunteer.id));
      const next = structuredClone(repository.state);
      next.volunteers = next.volunteers.filter(item => !ids.has(item.id));
      await save(next, ids.size === 1 ? '1 fiche supprimée.' : `${ids.size} fiches supprimées.`);
      setChecked(previous => new Set([...previous].filter(id => !ids.has(id))));
      setDeleting(null);
    } catch (failure) { setError(failure.message); }
  }
  async function reload() {
    setBusy(true); setError('');
    try { await onReload(); setChecked(new Set()); setNotice('Données du serveur rechargées.'); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  function rowActions(volunteer, assignments) {
    const name = volunteerName(volunteer);
    const activeLabel = activeForEdition(volunteer, editionId) ? 'Désactiver' : 'Activer';
    const transferLabel = organizationOnly ? 'Transférer vers les bénévoles' : 'Transférer vers l’équipe organisation';
    const actions = [
      ['download', 'Fiche mission', `Télécharger la fiche de ${name}`, !assignments.length,
        () => downloadMission(state, volunteer.id, editionId, { privateView: true })],
      ['active', activeLabel, `${activeLabel} ${name}`, false, () => toggle(volunteer)],
      [organizationOnly ? 'transfer' : 'crown', transferLabel, `${transferLabel} ${name}`, false, () => transfer(volunteer)],
      ['delete', 'Supprimer', `Supprimer ${name}`, false, () => confirmRemoval([volunteer])],
    ];
    return actions.map(([icon, text, label, disabled, run]) => <Button key={icon} disabled={busy || disabled} aria-label={label}
      onClick={() => { setActionId(null); run(); }}><ActionIcon name={icon}/>{text}</Button>);
  }

  const title = organizationOnly ? 'Équipe organisation' : 'Bénévoles';
  const person = organizationOnly ? 'membre' : 'bénévole';
  const nameColumn = organizationOnly ? 'Membre' : 'Bénévole';
  const avatarByVolunteer = new Map(result.records.map((volunteer, index) => [volunteer.id, avatarStyles[index % avatarStyles.length]]));
  const metrics = [
    [organizationOnly ? 'Total membres' : 'Total bénévoles', result.total, "Dans l'annuaire", 'users', 'pink'],
    ['Affectés', result.assigned, 'Sur un poste de terrain', 'checksquare', 'mint'],
    ['Disponibles', result.available, organizationOnly ? 'Actifs sans poste' : 'Validés sans poste', 'alert', 'yellow'],
    ['À valider', result.pending, organizationOnly ? 'Participations en attente' : 'Inscriptions en attente', 'clock', 'cream'],
  ];
  const search = <label className="kp-volunteer-search">
    <Icon name="search" small/>
    <input type="search" aria-label={`Rechercher un ${person}`} placeholder="Rechercher un nom, un rôle..." value={filters.query} onChange={event => filter('query', event.target.value)}/>
  </label>;
  const statusFilter = <select aria-label="Filtrer par statut" value={filters.status} onChange={event => filter('status', event.target.value)}>
    <option value="">Tous les statuts</option>
    <option value="assigned">Affectés</option>
    <option value="free">{organizationOnly ? 'Actifs sans poste' : 'Validés sans poste'}</option>
    <option value="pending">En attente de validation</option>
    <option value="active">Actifs</option>
    <option value="inactive">Inactifs</option>
  </select>;
  const postFilter = <select aria-label="Filtrer par poste" value={filters.postId} onChange={event => filter('postId', event.target.value)}>
    <option value="">Tous les postes</option>
    <option value="none">Sans poste</option>
    {posts.map(post => <option key={post.id} value={post.id}>{post.number} · {post.name}</option>)}
  </select>;
  const feedback = <>
    <Feedback className="react-save-status" message={busy ? 'Enregistrement…' : notice} kind={busy ? 'loading' : 'success'} onDismiss={() => setNotice('')}/>
    {error && !deleting && <p className="org-error" role="alert">{error} <button disabled={busy} onClick={reload}>Recharger les données</button></p>}
    <p className="kp-visually-hidden" aria-live="polite">{result.items.length} résultat(s)</p>
  </>;

  const table = <div className="kp-directory-table-wrap">
    <table className="kp-directory-table">
      <thead><tr>
        <th className="kp-directory-selection" scope="col">
          <input type="checkbox" ref={selectAll} aria-label={`Sélectionner tous les ${person}s affichés`}
            checked={allChecked} disabled={busy || !result.items.length}
            onChange={event => setChecked(new Set(event.target.checked ? result.items.map(({ volunteer }) => volunteer.id) : []))}/>
        </th>
        <th scope="col" aria-sort={filters.sort === 'asc' ? 'ascending' : filters.sort === 'desc' ? 'descending' : 'none'}>
          <button className="table-sort" onClick={() => filter('sort', filters.sort === 'asc' ? 'desc' : 'asc')}>{nameColumn}</button>
        </th>
        <th scope="col">Rôle</th>
        <th scope="col" aria-sort={filters.sort === 'post-asc' ? 'ascending' : filters.sort === 'post-desc' ? 'descending' : 'none'}>
          <button className="table-sort" onClick={() => filter('sort', filters.sort === 'post-asc' ? 'post-desc' : 'post-asc')}>Affectation</button>
        </th>
        <th scope="col">Statut</th><th scope="col" aria-label="Actions"/>
      </tr></thead>
      <tbody>{result.items.map(({ volunteer, assignments, posts: assignedPosts, pending, rejected }) => {
        const name = volunteerName(volunteer);
        const displayName = [volunteer.firstName, volunteer.lastName].filter(Boolean).join(' ');
        const editLabel = `Modifier ${name}`;
        const moreLabel = `Autres actions de ${name}`;
        const status = pending ? 'En attente' : rejected ? 'Refusé' : !activeForEdition(volunteer, editionId) ? 'Désactivé' :
          assignments.length ? `Affecté · ${assignments.length} mission(s)` : organizationOnly ? 'Actif' : 'Validé · sans poste';
        const tone = pending ? 'warn' : organizationOnly
          ? (activeForEdition(volunteer, editionId) && !rejected ? 'ok' : 'empty')
          : activeForEdition(volunteer, editionId) && !rejected && assignments.length ? 'ok' : 'neutral';
        const isChecked = checked.has(volunteer.id);
        const rowClass = [isChecked && 'kp-directory-selected', organizationOnly && !volunteer.active && 'kp-directory-inactive'].filter(Boolean).join(' ');
        return <tr key={volunteer.id} className={rowClass || undefined}>
          <td className="kp-directory-selection">
            <input type="checkbox" aria-label={`Sélectionner ${name}`} checked={isChecked} disabled={busy}
              onChange={event => checkVolunteer(volunteer.id, event.target.checked)}/>
          </td>
          <td data-label={nameColumn}>
            <div className="kp-directory-person">
              <span className={`kp-avatar kp-${avatarByVolunteer.get(volunteer.id)}`} aria-hidden="true">{initials(displayName)}</span>
              <div><button className="kp-directory-name" disabled={busy} onClick={() => setEditing(volunteer)}>{displayName}</button>
                <small>{volunteer.email || volunteer.phone || 'Contact non renseigné'}</small></div>
            </div>
          </td>
          <td data-label="Rôle">{volunteer.organizationMember ? organizationRole(volunteer) :
            [...new Set(assignedPosts.map(post => post.postType).filter(Boolean))].join(' · ') || 'Bénévole'}</td>
          <td data-label="Affectation" className="kp-directory-posts">
            {assignedPosts.length ? assignedPosts.map((post, index) => {
              const hours = assignments.filter(assignment => assignment.postId === post.id).map(assignmentHours).join(' · ');
              return <div key={`${post.id}-${index}`} title={hours}>
                <b>Poste {post.number}</b><div className="kp-small kp-muted">{post.name}</div>
                <span className="kp-visually-hidden">{hours}</span>
              </div>;
            }) : <span className="kp-muted">Non affecté</span>}
          </td>
          <td data-label="Statut"><StatusBadge tone={tone}>{status}</StatusBadge></td>
          <td data-label="Actions" className="kp-directory-tight">
            <Button className="kp-icon kp-sm" icon="edit" disabled={busy} title="Modifier" aria-label={editLabel} onClick={() => setEditing(volunteer)}/>
            <Button className="kp-icon kp-sm kp-directory-more" disabled={busy} title={moreLabel} aria-label={moreLabel} onClick={() => setActionId(volunteer.id)}>⋯</Button>
          </td>
        </tr>;
      })}{!result.items.length && <tr><td colSpan={6} className="kp-directory-empty">Aucun {person} ne correspond à ces filtres.</td></tr>}</tbody>
    </table>
  </div>;
  const selected = result.items.find(item => item.volunteer.id === actionId);

  return <section aria-label={organizationOnly ? title : 'Annuaire des bénévoles'} data-react-feature={organizationOnly ? 'organization-team' : 'volunteers'}>
    <PageHeader title={title} description={organizationOnly ? 'Les responsables et les équipes communes aux éditions.' : "Votre annuaire et les disponibilités de l'équipe."}>
      <Button icon="download" disabled={busy} onClick={() => setExportOpen(true)}>Exporter</Button>
      <Button className="kp-primary" icon="plus" disabled={busy} onClick={() => setEditing({})}>Ajouter un {person}</Button>
    </PageHeader>
    <div className="kp-grid4 kp-directory-metrics">
      {metrics.map(([label, value, description, icon, color]) => <MetricCard key={label} title={label} value={value}
        description={description} icon={icon} color={color} tinted={color === 'yellow'}/>)}
    </div>
    <Card className="kp-directory-card">
      <div className="kp-volunteer-toolbar">
        {search}{statusFilter}{postFilter}
        <ContactTransfer state={state} editionId={editionId} organizationOnly={organizationOnly}
          getSnapshot={repository.store.getSnapshot} onSave={save} disabled={busy}/>
        <Button className="kp-icon" disabled={busy} aria-label="Actualiser l’annuaire" title="Actualiser l’annuaire" onClick={reload}>
          <ActionIcon name="refresh"/>
        </Button>
      </div>
      {selection.length > 0 && <div className="kp-directory-bulk">
        <strong role="status">{selection.length === 1 ? `1 ${person} sélectionné` : `${selection.length} ${person}s sélectionnés`}</strong>
        {organizationOnly ? <>
          <Button disabled={busy || selection.every(({ volunteer }) => activeForEdition(volunteer, editionId))} onClick={() => setSelectionActive(true)}>Activer</Button>
          <Button disabled={busy || selection.every(({ volunteer }) => !activeForEdition(volunteer, editionId))} onClick={() => setSelectionActive(false)}>Désactiver</Button>
        </> : <Button icon="check" disabled={busy || !pendingSelection.length} onClick={validateSelection}>Valider ({pendingSelection.length})</Button>}
        <Button className="kp-directory-delete" disabled={busy} onClick={() => confirmRemoval(selection.map(({ volunteer }) => volunteer))}><ActionIcon name="delete"/>Supprimer</Button>
        <Button className="kp-ghost" disabled={busy} onClick={() => setChecked(new Set())}>Tout désélectionner</Button>
      </div>}
      {feedback}{table}
    </Card>
    <p className="kp-directory-note">{organizationOnly ? <><strong>Équipe commune à toutes les éditions</strong>{edition && ` · Les affectations affichées concernent ${edition.name}.`}</>
      : <><strong>{edition?.name}</strong> · Les missions sont publiques si le poste est publié, le bénévole actif et la publication autorisée dans sa fiche.</>}</p>
    {selected && <Modal title={`Actions · ${volunteerName(selected.volunteer)}`} className="kp-form-drawer" onClose={() => setActionId(null)}>
      <div className="kp-directory-action-list">{rowActions(selected.volunteer, selected.assignments)}</div>
    </Modal>}
    {editing && <VolunteerForm initial={editing} state={state} editionId={editionId} repository={repository} getSnapshot={repository.store.getSnapshot} onSave={save}
      onClose={() => setEditing(null)} organizationMember={organizationOnly} modalClassName="kp-form-drawer"/>}
    {exportOpen && <Modal title="Exporter l’annuaire" onClose={() => setExportOpen(false)}>
      <div className="org-form-actions">
        {['csv', 'json'].map(format => <Button key={format} icon="download" onClick={() => {
          downloadVolunteerContacts(result.records, editionId, format, organizationOnly);
          setExportOpen(false);
        }}>{format.toUpperCase()}</Button>)}
      </div>
    </Modal>}
    {deleting && <Modal title={deleting.volunteers.length === 1 ? `Supprimer le ${person}` : `Supprimer ${deleting.volunteers.length} ${person}s`} busy={busy} onClose={cancelRemoval}>
      <p>{deleting.volunteers.length === 1
        ? `Supprimer la fiche de ${volunteerName(deleting.volunteers[0])} de toutes les éditions ?`
        : 'Les fiches sélectionnées seront supprimées de toutes les éditions.'}
        {' '}Les affectations et les autres relations doivent être retirées auparavant.</p>
      {error && <p className="org-error" role="alert">{error}</p>}
      <div className="org-form-actions"><button disabled={busy} onClick={cancelRemoval}>Annuler</button><button disabled={busy} onClick={remove}>Supprimer</button></div>
    </Modal>}
  </section>;
}
