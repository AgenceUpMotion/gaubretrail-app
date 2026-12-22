import { associationPath } from '../../lib/association.mjs';
import { canonicalMissionType } from '../../domain.js';
import React, { useState } from 'react';
import Modal from '../../components/ui/Modal';
import { organizationPages } from '../../lib/organization-pages.mjs';
import { editionMissionAssignments, participates, participationDetails } from '../../lib/participation.mjs';
import { openEdition } from '../../lib/editions.mjs';
import { Join } from '../portal/PublicPortal';
import VolunteerForm from '../volunteers/VolunteerForm';
import { useResource } from './useResource.mjs';
import { Button, Card, DataTable, MetricCard, PageHeader, StatusBadge, initials } from './overview/Primitives';

function ApplicationAccess({repo,application,editionId}) {
  const [link,setLink]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  async function update(revoke){
    setBusy(true);setNotice('');
    if(revoke)setLink('');
    try{
      const result=await repo.request('application-link',revoke?'DELETE':'POST',{applicationId:application.id,editionId});
      if(!revoke)setLink(location.origin+associationPath('/#mission='+result.token));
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

const nameOf = person => [person.firstName, person.lastName].filter(Boolean).join(' ');
const shortDate = date => date.split('-').reverse().join('/');

function Availability({ application }) {
  const slots = application.availabilitySlots || [];
  return <>
    {application.availability && <p>{application.availability}</p>}
    {slots.map(({ date, start, endDate, end }, index) => <p key={index}>
      {shortDate(date)} {start}–{endDate && endDate !== date && shortDate(endDate) + ' '}{end}
    </p>)}
    {!slots.length && !application.availability && <p>Disponibilités non précisées</p>}
  </>;
}

function Summary({ application }) {
  return <>
    <p>{application.missionTypes?.map(canonicalMissionType).join(', ') || application.preference || 'Aucune préférence'}
      {application.friend?.name && ' · Binôme : ' + application.friend.name}</p>
    <Availability application={application}/>
  </>;
}

function Heading({ title, children }) {
  return <header><h2>{title}</h2><p>{children}</p></header>;
}

function Validated({ state, editionId, team, onView }) {
  const missions = new Map();
  for (const assignment of editionMissionAssignments(state, editionId)) {
    const id = assignment.volunteerId;
    missions.set(id, (missions.get(id) || 0) + 1);
  }
  return <Card className="kp-app-section">
    <Heading title="Dossiers validés">Un bénévole validé sans poste ne peut pas voir les parcours.</Heading>
    {team.length ? <DataTable label="Dossiers validés" headings={['Bénévole', 'Statut', 'Action']}>
      {team.map(person => {
        const count = missions.get(person.id);
        const details = participationDetails(person, editionId);
        return <tr key={person.id}>
          <td><b>{nameOf(person)}</b><small>{details.missionTypes?.map(canonicalMissionType).join(', ') || person.role || details.preference}</small></td>
          <td><StatusBadge tone={count ? 'ok' : 'warn'}>{count ? `Affecté · ${count} mission(s)` : 'À affecter'}</StatusBadge></td>
          <td><Button className="kp-sm" icon="edit" onClick={() => onView(person)}>Voir</Button></td>
        </tr>;
      })}
    </DataTable> : <p className="kp-muted">Aucun dossier validé pour cette édition.</p>}
  </Card>;
}

export function Applications({ repo, state, editionId, applications, onReload, onSave }) {
  const local = useResource(repo, applications ? null : `applications?editionId=${encodeURIComponent(editionId)}`);
  const resource = applications || local;
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const [, title, description] = organizationPages.applications;
  const records = resource.value?.applications || [];
  const pending = records.filter(item => item.status === 'pending');
  const history = records.filter(item => item.status !== 'pending' && (!filter || item.status === filter));
  const team = state.volunteers.filter(person => !person.organizationMember && participates(person, editionId));
  const edition = state.editions.find(item => item.id === editionId);
  const closed = !edition || !openEdition(edition);
  const close = () => setSelected(null);
  const application = selected?.application;
  const existing = application && state.volunteers.find(person => application.legacyVolunteerId
    ? person.id === application.legacyVolunteerId
    : application.email && person.email?.trim().toLowerCase() === application.email.toLowerCase());

  async function refresh(decision) {
    setBusy(true);
    resource.setError('');
    try {
      if (decision) {
        const revision = resource.value.revision;
        if (Number.isSafeInteger(repo.revision) && repo.revision !== revision) {
          throw Error('Le planning a changé. Fermez cette confirmation puis actualisez les candidatures avant de décider.');
        }
        await repo.request('applications/review', 'POST', { id: application.id, decision, revision });
        close();
      }
      await onReload();
      await resource.load();
    } catch (error) { resource.setError(error.message); }
    finally { setBusy(false); }
  }

  return <section className="kp-applications" aria-label="Candidatures">
    <PageHeader {...{ title, description }}>
      <Button className="kp-primary" icon="external" onClick={() => setSelected({ join: true })}>Ouvrir le formulaire</Button>
    </PageHeader>
    <div className="kp-app-metrics">
      <MetricCard title="En attente" description="À examiner" icon="clock" color="yellow" value={resource.value ? pending.length : '—'}/>
      <MetricCard title="Acceptées" description="Équipe validée" icon="users" color="mint" value={team.length}/>
      <MetricCard title="Refusées" description="Historique local" icon="x" color="pink"
        value={resource.value ? records.filter(item => item.status === 'rejected').length : '—'}/>
    </div>
    <Card className="kp-app-section">
      <Heading title="Demandes à examiner">Disponibilités, missions souhaitées et binômes.</Heading>
      {resource.error ? <p role="alert">{resource.error} <Button onClick={() => refresh()}>Réessayer</Button></p>
        : !resource.value ? <p role="status">Chargement…</p>
        : !pending.length && <p className="kp-muted">Aucune demande en attente.</p>}
      {pending.map(item => <div className="kp-list-row kp-wrap" key={item.id}>
        <span className="kp-avatar" aria-hidden="true">{initials(nameOf(item))}</span>
        <div className="kp-grow"><b>{nameOf(item)}</b><Summary application={item}/></div>
        <div className="kp-row kp-wrap">
          <Button className="kp-sm" icon="edit" onClick={() => setSelected({ application: item })}>Fiche</Button>
          <Button className="kp-sm" disabled={busy} onClick={() => setSelected({ application: item, decision: 'rejected' })}>Refuser</Button>
          <Button className="kp-sm kp-primary" icon="check" disabled={busy} aria-label="Accepter la candidature"
            onClick={() => setSelected({ application: item, decision: 'accepted' })}>Accepter</Button>
        </div>
      </div>)}
    </Card>
    <Validated {...{ state, editionId, team }} onView={person => setSelected({ person })}/>
    <div className="kp-row kp-wrap kp-between">
      <details>
        <summary>Décisions récentes</summary>
        <label>État <select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">Toutes les décisions</option><option value="accepted">Acceptées</option><option value="rejected">Refusées</option>
        </select></label>
        {!history.length && <p>Aucune décision pour cette sélection.</p>}
        {history.map(item => <div className="kp-list-row" key={item.id}>
          <span>{nameOf(item)} · {item.status === 'accepted' ? 'Acceptée' : 'Refusée'}</span>
          <Button className="kp-sm" onClick={() => setSelected({ application: item })}>Fiche</Button>
        </div>)}
      </details>
      <Button className="kp-sm" disabled={busy} onClick={() => refresh()}>Actualiser les candidatures</Button>
    </div>
    {selected?.join && (closed
      ? <Modal title="Candidatures fermées" onClose={close}><p>Pour ouvrir le formulaire de cette édition, activez les candidatures dans « Mon événement ».</p></Modal>
      : <Join {...{ repo, editionId }} onClose={() => { close(); resource.load(); }}/>)}
    {selected?.person && <VolunteerForm initial={selected.person} {...{ state, editionId }}
      onSave={async next => { await onSave(next); await resource.load(); }}
      getSnapshot={repo.store?.getSnapshot} onClose={close} modalClassName="kp-form-drawer"/>}
    {application && <Modal title={!selected.decision ? nameOf(application) : selected.decision === 'accepted'
      ? 'Valider cette participation' : 'Refuser cette candidature'} busy={busy} onClose={close}>
      <div className="kp-app-details">
        <p>{nameOf(application)} · {application.email} · {application.phone || 'Téléphone non renseigné'}</p>
        {existing && application.status === 'pending' && <p className="org-notice">Une fiche existe pour {nameOf(existing)}. Vérifiez l’identité avant acceptation. Le rapprochement conserve les coordonnées de la fiche existante.</p>}
        <Summary application={application}/>
        {application.missionTypes?.length > 0 && application.preference && <p>{application.preference}</p>}
        {application.notes && <p>{application.notes}</p>}
        {application.submittedAt && <p>Demande reçue le {new Date(application.submittedAt).toLocaleString('fr-FR')}</p>}
        {!selected.decision ? <ApplicationAccess {...{ repo, application, editionId }}/> : <>
          <p>Cette décision concerne uniquement l’édition sélectionnée.</p>
          {existing && !existing.active && selected.decision === 'accepted' &&
            <p>La fiche est inactive. Seule la participation à cette édition sera activée.</p>}
          {resource.error && <p role="alert">{resource.error}</p>}
          <div className="org-form-actions">
            <Button disabled={busy} onClick={close}>Annuler</Button>
            <Button className="kp-primary" disabled={busy} onClick={() => refresh(selected.decision)}>Confirmer la décision</Button>
          </div>
        </>}
      </div>
    </Modal>}
  </section>;
}

