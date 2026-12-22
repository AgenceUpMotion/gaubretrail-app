import React, { useState } from 'react';
import ActionIcon from '../../components/ui/ActionIcon';
import { normalize } from '../../domain.js';
import { incidentLabels } from './model.mjs';

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

function MessageDate({ at }) {
  const date = new Date(at);
  if (!at || !Number.isFinite(date.getTime())) return <span>Synchronisation en cours</span>;
  return <time dateTime={at} title={date.toLocaleString('fr-FR')}>{dateFormat.format(date)}</time>;
}

const kinds = { incident: 'Incident', balisage: 'Balisage', abandon: 'Abandon', logistics: 'Logistique' };
const priorities = { urgent: 'Urgent', warning: 'À traiter', info: 'Information' };

function Report({ message, log, post, busy, readOnly, onEdit, draft, setDraft, change }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const sender = message.createdBy?.trim() || (log ? 'Équipe PC' : 'Bénévole');
  const names = sender.split(/\s+/);
  const initials = (names[0][0] + (names.length > 1 ? names.at(-1)[0] : '')).toUpperCase();
  const { position, volunteerReply, status } = message;
  const writing = !readOnly && draft !== undefined;
  const update = fields => change(ops => {
    const record = ops.incidents.find(item => item.id === message.id);
    Object.assign(record, fields);
  });
  async function sendReply(event) {
    event.preventDefault();
    const text = draft.trim();
    if (text && text !== volunteerReply && await update({ volunteerReply: text })) setDraft(undefined);
  }

  return <article className={log ? 'pc-message pc-event' : 'pc-message'}
    aria-label={log ? message.title : `Message de ${sender}`}>
    <header>
      {log ? <div className="pc-event-title">
        <div>
          <b data-priority={message.severity}>
            {message.severity === 'urgent' && <ActionIcon name="alert"/>}
            {priorities[message.severity]}
          </b>
          <strong>{kinds[message.kind]}</strong>
          <MessageDate at={message.createdAt}/>
          <span>{sender}</span>
        </div>
        <h3>{message.title}</h3>
      </div> : <>
        <span className="pc-initials" aria-hidden="true">{initials}</span>
        <div className="pc-sender">
          <h3>{sender}</h3>
          <MessageDate at={message.createdAt}/>
        </div>
      </>}
      <select className="pc-status" data-status={status} aria-label={log ? `État de l’événement ${message.title}` : `État du message de ${sender}`}
        value={status} disabled={readOnly || busy || writing} onChange={event => update({ status: event.target.value })}>
        {Object.entries(incidentLabels).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
      </select>
    </header>
    <div className="pc-message-body">
      {!log && message.title !== 'Message bénévole' && <strong>{message.title}</strong>}
      {message.description && <p>{message.description}</p>}
      <div className="pc-message-context">
        {position && <a target="_blank" rel="noreferrer"
          href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(position.lat + ',' + position.lng)}>
          <ActionIcon name="pin"/>Voir la position · ± {Math.round(position.accuracy)} m<ActionIcon name="arrowUpRight"/>
        </a>}
        {!log && message.severity !== 'info' && <b data-priority={message.severity}>
          <ActionIcon name="alert"/>{message.severity === 'urgent' ? 'Urgent' : 'À traiter'}
        </b>}
        {(post || log) && <span><ActionIcon name="flag"/>
          {post ? [log && post.number, post.name].filter(Boolean).join(' · ') : 'Événement général'}
        </span>}
        {message.bib && <span>Dossard {message.bib}</span>}
        {(message.responsible || log) && <span><ActionIcon name="person"/>Responsable · {message.responsible || 'À attribuer'}</span>}
      </div>
      {volunteerReply && !writing && <div className="pc-message-answer">
        <strong><ActionIcon name="lock"/>Réponse privée du PC</strong>
        <p>{volunteerReply}</p>
      </div>}
    </div>
    {writing ? <form className="pc-message-compose" onSubmit={sendReply}>
      <label>Réponse privée à {sender}
        <textarea autoFocus name="reply" required rows={3} maxLength={2000} disabled={busy}
          value={draft} onChange={event => setDraft(event.target.value)} placeholder="Écrire une réponse…"/>
      </label>
      <div className="pc-message-actions">
        <button type="button" disabled={busy} onClick={() => setDraft(undefined)}>Annuler</button>
        <button className="primary-button" disabled={busy || !draft.trim() || draft.trim() === volunteerReply}>
          {volunteerReply ? 'Mettre à jour la réponse' : 'Envoyer la réponse'}<ActionIcon name="arrow"/>
        </button>
      </div>
    </form> : <div className="pc-message-actions">
      {!readOnly && message.volunteerReportKind && <button type="button" className="primary-button" disabled={busy} onClick={() => setDraft(volunteerReply || '')}>
        <ActionIcon name="reply"/>{volunteerReply ? 'Modifier la réponse' : 'Répondre'}
      </button>}
      {!readOnly && <button type="button" aria-label={log ? 'Modifier l’événement' : 'Modifier le message'} disabled={busy} onClick={() => onEdit(message)}>
        <ActionIcon name="edit"/><span>Modifier{!log && <span className="pc-edit-detail"> le message</span>}</span>
      </button>}
      <button type="button" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>
        <ActionIcon name="clock"/>Historique
      </button>
    </div>}
    {historyOpen && <ol className="pc-message-history">
      {message.history?.length ? message.history.map((entry, index) => <li key={index}>
        <MessageDate at={entry.at}/><strong>{entry.by}</strong>{incidentLabels[entry.status]}
      </li>) : <li>Aucun changement enregistré.</li>}
    </ol>}
  </article>;
}

export const defaultLogFilters = { filter: 'active', query: '' };

export default function RaceReports({ section, messages, incidents, logFilters, setLogFilters, posts, onReplyingChange, ...actions }) {
  const [messageFilter, setMessageFilter] = useState('active');
  const [replies, setReplies] = useState(() => new Map());
  const log = section === 'incidents';
  if (!log && section !== 'messages') return null;
  const items = log ? incidents : messages;
  const filter = log ? logFilters.filter : messageFilter;
  const query = log ? normalize(logFilters.query.trim()) : '';
  const byPost = new Map(posts.map(post => [post.id, post]));
  const openCount = items.filter(item => item.status !== 'closed').length;
  const filters = [
    ['active', 'Ouverts', openCount],
    ['closed', 'Résolus', items.length - openCount],
    ['all', 'Tous', items.length],
  ];
  const visible = items.filter(item => {
    if (filter === 'active' && item.status === 'closed') return false;
    if (filter === 'closed' && item.status !== 'closed') return false;
    if (filter === 'urgent' && (item.status === 'closed' || item.severity !== 'urgent')) return false;
    if (!query) return true;
    const post = byPost.get(item.postId);
    return normalize([item.title, item.description, item.bib, item.createdBy, item.responsible,
      post?.number, post?.name, kinds[item.kind]].join(' ')).includes(query);
  });
  function setDraft(id, text) {
    const next = new Map(replies);
    if (text === undefined) next.delete(id);
    else next.set(id, text);
    setReplies(next);
    // Keep typing local so each keystroke doesn't rebuild the attendance and staffing views.
    if (Boolean(next.size) !== Boolean(replies.size)) onReplyingChange(next.size > 0);
  }
  const heading = log ? 'Main courante' : 'Messages des bénévoles';
  return <section className="pc-nav-panel pc-messages" aria-label={heading}>
    <div className="race-section-heading">
      <h2>{heading}</h2>
      {log ? <div className="org-toolbar pc-search">
        <input type="search" aria-label="Rechercher dans la main courante" placeholder="Titre, poste, dossard…"
          value={logFilters.query} onChange={event => setLogFilters({ ...logFilters, query: event.target.value })}/>
        <select aria-label="Afficher" value={filter}
          onChange={event => setLogFilters({ ...logFilters, filter: event.target.value })}>
          <option value="active">Événements ouverts ({openCount})</option>
          <option value="urgent">Urgences ouvertes ({items.filter(item => item.severity === 'urgent' && item.status !== 'closed').length})</option>
          <option value="closed">Résolus ({items.length - openCount})</option>
          <option value="all">Tous les événements ({items.length})</option>
        </select>
      </div> : <div className="pc-filters" role="group" aria-label="Filtrer les messages">
        {filters.map(([id, label, count]) => <button type="button" key={id}
          aria-pressed={filter === id} onClick={() => setMessageFilter(id)}>{label} <span>{count}</span></button>)}
      </div>}
    </div>
    {visible.map(message => <Report key={message.id} message={message} log={log} {...actions}
      post={byPost.get(message.postId)}
      draft={replies.get(message.id)} setDraft={text => setDraft(message.id, text)}/>)}
    {!visible.length && <div className="pc-empty" role="status">
      <ActionIcon name={log ? 'mission' : 'message'}/>
      {log ? <>
        {!items.length ? 'Aucun événement signalé.' : query ? 'Aucun événement ne correspond à la recherche.' :
          filter === 'active' ? 'Tous les événements sont résolus.' : filter === 'urgent' ? 'Aucune urgence ouverte.' : 'Aucun événement résolu.'}
        {items.length > 0 && <button type="button" onClick={() => setLogFilters({ filter: 'all', query: '' })}>Voir tous les événements</button>}
      </> : !messages.length ? 'Aucun message reçu pour le moment.' :
        filter === 'active' ? 'Tous les messages sont résolus.' : 'Aucun message résolu.'}
    </div>}
  </section>;
}
