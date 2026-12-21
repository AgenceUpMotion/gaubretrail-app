import { associationPath } from '../../lib/association.mjs';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ActionIcon from '../../components/ui/ActionIcon';
import Feedback from '../../components/ui/Feedback';
import Modal from '../../components/ui/Modal';
import { exportCSV } from '../../contacts.js';
import { label, normalize } from '../../domain.js';
import { downloadFile } from '../../lib/download.mjs';
import { editionMissionAssignments, participates } from '../../lib/participation.mjs';
import { raceOperations } from '../../lib/race-state.mjs';
import { terrainRecords, terrainNames } from '../../lib/terrain-work.mjs';
import { communicationDateLabel, communicationTemplates, renderCommunication } from '../race/model.mjs';
import { shiftDate } from '../race/timeline.mjs';
import { useResource } from './useResource.mjs';

const linkStatus = (active, known) => active ? 'Actif' : known ? 'À créer' : 'À vérifier';

function Button({ icon, primary, children, ...props }) {
  return <button type="button" className={`briefing-button${primary ? ' primary-button' : ''}`} {...props}>
    <ActionIcon name={icon}/><span>{children}</span>
  </button>;
}

function Metric({ title, icon, tone, value, detail }) {
  return <article>
    <header>{title}<span className={`reference-icon-tile ${tone}`}><ActionIcon name={icon}/></span></header>
    <strong>{value}</strong><small>{detail}</small>
  </article>;
}

export function Briefing({ state, editionId, repo, headingActions }) {
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [templateId, setTemplateId] = useState('briefing');
  const [showTemplates, setShowTemplates] = useState(false);
  const [linkChanges, setLinkChanges] = useState(new Map());
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const previewTitle = useRef(null);
  const edition = state.editions.find(item => item.id === editionId);
  const { attendance } = raceOperations(state, editionId);
  const team = useMemo(() => {
    const assignmentsByPerson = new Map();
    const terrainByPerson = new Map();
    for(const {kind,item} of terrainRecords(state,editionId)){
      if(!item.terrainVolunteerId)continue;
      if(!terrainByPerson.has(item.terrainVolunteerId))terrainByPerson.set(item.terrainVolunteerId,[]);
      terrainByPerson.get(item.terrainVolunteerId).push({kind,item});
    }
    const posts = new Map(state.posts.filter(post => post.editionId === editionId).map(post => [post.id, post]));
    for (const assignment of editionMissionAssignments(state, editionId)) {
      if (attendance[assignment.id]?.status === 'absent') continue;
      if (!assignmentsByPerson.has(assignment.volunteerId)) assignmentsByPerson.set(assignment.volunteerId, []);
      assignmentsByPerson.get(assignment.volunteerId).push(assignment);
    }
    return state.volunteers.filter(person => participates(person, editionId)).map(person => {
      const missions = assignmentsByPerson.get(person.id) || [];
      const terrain=terrainByPerson.get(person.id)||[];
      const roles = [...new Set([...missions.map(mission => posts.get(mission.postId)?.postType),...terrain.map(t=>terrainNames[t.kind])].filter(Boolean))].join(' · ');
      return { person, missions, terrain, roles, count:missions.length+terrain.length };
    });
  }, [state, editionId]);
  const assigned = team.filter(row => row.count);
  const person = (team.find(row => row.person.id === selectedId) || assigned[0])?.person;
  const statuses = useResource(repo, team.length ? 'volunteer-link?' + new URLSearchParams({ editionId }) : null);
  const linksKnown = Boolean(statuses.value);
  const links = new Map(statuses.value?.links.map(item => [item.volunteerId, item]) || []);
  for (const [id, access] of linkChanges) links.set(id, access);
  const now = Date.now();
  const hasActiveLink = id => links.get(id)?.expires > now;
  const activeCount = assigned.filter(({ person }) => hasActiveLink(person.id)).length;
  const awaitingCount = assigned.filter(({ person, missions }) => hasActiveLink(person.id) &&
    missions.some(mission => (attendance[mission.id]?.status || 'expected') === 'expected')).length;
  const active = hasActiveLink(person?.id);
  const access = linkChanges.get(person?.id);
  const link = active && access?.token ? new URL(associationPath('/#mission=' + access.token), window.location.origin).href : '';
  const template = communicationTemplates.find(item => item.id === templateId);
  const message = person && renderCommunication(template, state, editionId, person, link);
  const needsLink = template.body.includes('{lien}') && !link;
  const loadingStatuses = team.length > 0 && !linksKnown && !statuses.error;

  useEffect(() => {
    if (selectedId) previewTitle.current?.focus();
  }, [selectedId]);

  function prepare(id) {
    if (id === selectedId) previewTitle.current?.focus();
    setSelectedId(id);
    setFeedback(null);
  }

  async function changeLink(revoke) {
    if (revoke && !window.confirm(`Révoquer tous les liens de ${label(person)} pour cette édition ?`)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const data = await repo.request('volunteer-link', revoke ? 'DELETE' : 'POST', { volunteerId: person.id, editionId });
      setLinkChanges(previous => new Map(previous).set(person.id, revoke ? null : data));
      setFeedback({ message: revoke ? 'Liens révoqués.' : 'Lien privé créé.' });
    } catch (error) {
      setFeedback({ message: error.message, kind: 'error' });
    } finally {
      setBusy(false);
    }
  }

  function exportList() {
    const rows = assigned.map(({ person, count, roles }) => [
      label(person), person.email, roles, count, linkStatus(hasActiveLink(person.id), linksKnown || linkChanges.has(person.id)),
    ]);
    const csv = exportCSV([['Bénévole', 'E-mail', 'Rôles', 'Missions', 'Lien'], ...rows]);
    downloadFile(`convocations-${editionId}.csv`, csv, 'text/csv;charset=utf-8');
  }

  function downloadMessage() {
    downloadFile(`convocation-${person.id}${needsLink ? '-brouillon' : ''}.txt`, `Objet : ${message.subject}\n\n${message.text}\n`, 'text/plain;charset=utf-8');
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message.text);
      setFeedback({ message: 'Message copié.' });
    } catch {
      setFeedback({ message: 'Sélectionnez le texte dans l’aperçu pour le copier.', kind: 'info' });
    }
  }

  const pageActions = <div className="briefing-actions briefing-page-actions">
    <Button icon="mail" onClick={() => setShowTemplates(true)}>Modèles de messages</Button>
    <Button icon="download" primary disabled={!assigned.length} onClick={exportList}>Exporter la liste</Button>
  </div>;
  const metricValue = value => linksKnown || !assigned.length ? value : '—';

  return <section className="briefing-view" aria-label="Convocations">
    {headingActions ? createPortal(pageActions, headingActions) : pageActions}
    <div className="reference-metrics briefing-metrics">
      <Metric title="À convoquer" icon="mail" tone="yellow" value={metricValue(assigned.length - activeCount)} detail="Bénévoles affectés sans lien actif"/>
      <Metric title="Liens préparés" icon="lock" tone="mint" value={metricValue(activeCount)} detail="Bénévoles avec un lien actif"/>
      <Metric title="Réponses attendues" icon="clock" tone="pink" value={metricValue(awaitingCount)} detail="Bénévoles à relancer"/>
    </div>
    {statuses.error && <div className="briefing-actions">
      <Feedback message={statuses.error} kind="error"/>
      <Button icon="refresh" disabled={busy} onClick={statuses.load}>Réessayer</Button>
    </div>}
    <div className="reference-split briefing-layout">
      <section className="reference-data-card briefing-card">
        <header><h2>Équipe affectée</h2><p>Accès limité à l’édition et révocable.</p></header>
        {assigned.length ? <div className="briefing-table">
          <table>
            <thead><tr><th scope="col">Bénévole</th><th scope="col">Mission(s)</th><th scope="col">Lien</th><th scope="col">Action</th></tr></thead>
            <tbody>{assigned.map(({ person: member, count, roles }) => {
              const isSelected = member.id === person?.id;
              const isActive = hasActiveLink(member.id);
              const known = linksKnown || linkChanges.has(member.id);
              return <tr key={member.id}>
                <td><b>{label(member)}</b><small>{roles || 'Bénévole'}</small></td>
                <td>{count}</td>
                <td><span className={`reference-chip briefing-chip${isActive ? ' mint' : known ? ' briefing-chip-pending' : ''}`}>{linkStatus(isActive, known)}</span></td>
                <td><Button icon="mail" disabled={busy} aria-label={`Préparer la convocation de ${label(member)}`}
                  aria-controls="briefing-preview" aria-pressed={isSelected} onClick={() => prepare(member.id)}>Préparer</Button></td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <p className="briefing-note">Aucun bénévole affecté pour cette édition.</p>}
        {team.length > 0 && <details className="briefing-person-picker">
          <summary>Rechercher un bénévole</summary>
          <label>Rechercher par nom<input type="search" value={search} onChange={event => setSearch(event.target.value)}/></label>
          <label>Bénévole<select value="" disabled={busy} onChange={event => prepare(event.target.value)}>
            <option value="" disabled>Choisir une personne</option>
            {team.filter(({ person }) => normalize(label(person)).includes(normalize(search))).map(({ person, count }) =>
              <option key={person.id} value={person.id}>{label(person)}{count ? '' : ' · Sans mission'}</option>)}
          </select></label>
        </details>}
      </section>
      <section className="reference-data-card briefing-card" id="briefing-preview">
        <header><h2 ref={previewTitle} tabIndex={-1}>{person ? `Convocation de ${label(person)}` : 'Préparer une convocation'}</h2>
          <p>Aperçu du message · envoi manuel{templateId !== 'briefing' && ` · ${template.title}`}</p>
        </header>
        {person ? <>
          <div className="briefing-message" aria-label={message.subject}>{message.text}</div>
          <div className="briefing-actions">
            <Button icon="lock" primary disabled={busy || loadingStatuses} onClick={() => changeLink(false)}>{active ? 'Créer un nouveau lien' : 'Créer un lien privé'}</Button>
            <Button icon="x" disabled={busy || loadingStatuses || (!active && !statuses.error)} onClick={() => changeLink(true)}>Révoquer</Button>
            <Button icon="download" disabled={busy} onClick={downloadMessage}>Télécharger le texte</Button>
          </div>
          <div className="briefing-note">
            <ActionIcon name="lock"/>
            <span>{link ? <>Lien accessible jusqu’au {communicationDateLabel(new Date(access.expires).toISOString().slice(0, 10))}.</>
              : active ? 'Un lien est déjà actif. Créez un nouveau lien pour l’insérer dans ce message.'
                : 'Le lien privé est valable 30 jours et donne accès aux postes et interventions terrain attribués.'}</span>
          </div>
          {link && <input className="briefing-link" aria-label="Lien privé" readOnly value={link} onFocus={event => event.target.select()}/>}
          {!needsLink && <div className="briefing-actions briefing-transfer">
            <Button icon="file" disabled={busy} onClick={copyMessage}>Copier le message</Button>
            {person.email && <a href={`mailto:${encodeURIComponent(person.email)}?subject=${encodeURIComponent(message.subject)}&body=${encodeURIComponent(message.text)}`}>Ouvrir un brouillon</a>}
          </div>}
          <Feedback {...feedback}/>
        </> : <p className="briefing-note">Choisissez un bénévole de cette édition pour afficher son message.</p>}
      </section>
    </div>
    {showTemplates && <Modal title="Modèles de messages" onClose={() => setShowTemplates(false)} className="briefing-templates">
      <ul>{communicationTemplates.map(item => {
        const sendDate = shiftDate(edition.date, item.offset);
        return <li key={item.id}><button type="button" aria-pressed={templateId === item.id} onClick={() => {
          setTemplateId(item.id);
          setShowTemplates(false);
        }}>
          <span><strong>{item.title}</strong>{sendDate && <small>Envoi conseillé le {communicationDateLabel(sendDate)}</small>}</span>
          <ActionIcon name={templateId === item.id ? 'check' : 'chevron'}/>
        </button></li>;
      })}</ul>
    </Modal>}
  </section>;
}
