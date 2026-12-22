import React, { useState } from 'react';
import ActionIcon from '../../components/ui/ActionIcon';
import { incidentLabels } from './model.mjs';

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

function MessageDate({ at }) {
  const date = new Date(at);
  if (!at || !Number.isFinite(date.getTime())) return <span>Synchronisation en cours</span>;
  return <time dateTime={at} title={date.toLocaleString('fr-FR')}>{dateFormat.format(date)}</time>;
}

function Message({ message, post, busy, readOnly, onEdit, draft, setDraft, change }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const sender = message.createdBy?.trim() || 'Bénévole';
  const names = sender.split(/\s+/);
  const initials = (names[0][0] + (names.length > 1 ? names.at(-1)[0] : '')).toUpperCase();
  const { position, volunteerReply, status } = message;
  const writing = draft !== undefined;
  const update = fields => change(ops => {
    const record = ops.incidents.find(item => item.id === message.id);
    Object.assign(record, fields);
  });
  async function sendReply(event) {
    event.preventDefault();
    const text = draft.trim();
    if (text && text !== volunteerReply && await update({ volunteerReply: text })) setDraft(undefined);
  }

  return <article className="pc-message" aria-label={`Message de ${sender}`}>
    <header>
      <span className="pc-initials" aria-hidden="true">{initials}</span>
      <div className="pc-sender">
        <h3>{sender}</h3>
        <MessageDate at={message.createdAt}/>
      </div>
      <select className="pc-message-status" data-status={status} aria-label={`État du message de ${sender}`}
        value={status} disabled={readOnly || busy || writing} onChange={event => update({ status: event.target.value })}>
        {Object.entries(incidentLabels).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
      </select>
    </header>
    <div className="pc-message-body">
      {message.title !== 'Message bénévole' && <strong>{message.title}</strong>}
      <p>{message.description}</p>
      <div className="pc-message-context">
        {position && <a target="_blank" rel="noreferrer"
          href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(position.lat + ',' + position.lng)}>
          <ActionIcon name="pin"/>Voir la position · ± {Math.round(position.accuracy)} m<ActionIcon name="arrowUpRight"/>
        </a>}
        {message.severity !== 'info' && <b data-priority={message.severity}>
          <ActionIcon name="alert"/>{message.severity === 'urgent' ? 'Urgent' : 'À traiter'}
        </b>}
        {post && <span><ActionIcon name="flag"/>{post.name}</span>}
        {message.bib && <span>Dossard {message.bib}</span>}
        {message.responsible && <span><ActionIcon name="person"/>Responsable · {message.responsible}</span>}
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
      {!readOnly && <button type="button" className="primary-button" disabled={busy} onClick={() => setDraft(volunteerReply || '')}>
        <ActionIcon name="reply"/>{volunteerReply ? 'Modifier la réponse' : 'Répondre'}
      </button>}
      {!readOnly && <button type="button" aria-label="Modifier le message" disabled={busy} onClick={() => onEdit(message)}>
        <ActionIcon name="edit"/><span>Modifier<span className="pc-edit-detail"> le message</span></span>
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

export default function VolunteerMessages({ hidden, messages, posts, openCount, onReplyingChange, ...actions }) {
  const [filter, setFilter] = useState('active');
  const [replies, setReplies] = useState(() => new Map());
  if (hidden) return null;
  const filters = [
    ['active', 'Ouverts', openCount],
    ['closed', 'Résolus', messages.length - openCount],
    ['all', 'Tous', messages.length],
  ];
  const visible = messages.filter(item => {
    if (filter === 'active') return item.status !== 'closed';
    if (filter === 'closed') return item.status === 'closed';
    return true;
  });
  function setDraft(id, text) {
    const next = new Map(replies);
    if (text === undefined) next.delete(id);
    else next.set(id, text);
    setReplies(next);
    // Keep typing local so each keystroke doesn't rebuild the attendance and staffing views.
    if (Boolean(next.size) !== Boolean(replies.size)) onReplyingChange(next.size > 0);
  }
  return <section className="pc-nav-panel pc-messages" aria-label="Messages des bénévoles">
    <div className="race-section-heading">
      <h2>Messages des bénévoles</h2>
      <div className="pc-message-filters" role="group" aria-label="Filtrer les messages">
        {filters.map(([id, label, count]) => <button type="button" key={id}
          aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} <span>{count}</span></button>)}
      </div>
    </div>
    {visible.map(message => <Message key={message.id} message={message} {...actions}
      post={posts.find(post => post.id === message.postId)}
      draft={replies.get(message.id)} setDraft={text => setDraft(message.id, text)}/>)}
    {!visible.length && <div className="pc-message-empty" role="status">
      <ActionIcon name="message"/>
      {!messages.length ? 'Aucun message reçu pour le moment.' :
        filter === 'active' ? 'Tous les messages sont résolus.' : 'Aucun message résolu.'}
    </div>}
  </section>;
}
