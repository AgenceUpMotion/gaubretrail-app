import React, { useState } from 'react';
import ActionIcon from '../../components/ui/ActionIcon';
import { label, normalize } from '../../domain.js';
import { postStateLabels, presenceLabels } from './model.mjs';

function shiftLabel({ date, start, endDate, end }) {
  const day = value => value ? value.split('-').reverse().slice(0, 2).join('/') + ' ' : '';
  return `${day(date)}${start || '—'} – ${endDate !== date ? day(endDate) : ''}${end || '—'}`;
}

function Post({ post, status, team, visible, disabled, change }) {
  const [collapsed, setCollapsed] = useState(false);
  const active = team.filter(row => row.active);
  const present = active.filter(row => row.status === 'present').length;
  const absent = active.filter(row => row.status === 'absent').length;
  return <article className="pc-post" aria-label={post.name}>
    <header>
      <h3>
        <button type="button" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
          <ActionIcon name="chevron"/>
          {post.number && <span className="pc-post-number">{post.number}</span>}
          {post.name}
        </button>
      </h3>
      <div className="pc-post-count">
        <span>{present} / {active.length} sur place</span>
        {absent > 0 && <b>{absent} absent{absent > 1 ? 's' : ''}</b>}
      </div>
      <select aria-label={`État du poste ${post.name}`} disabled={disabled} value={status}
        onChange={event => change(ops => { ops.posts[post.id] = { status: event.target.value }; })}>
        {Object.entries(postStateLabels).map(([value, title]) => <option value={value} key={value}>{title}</option>)}
      </select>
    </header>
    {!collapsed && visible.map(({ assignment, name, active, status }) => <div className="pc-shift" key={assignment.id}>
      <strong>{name}{!active && <small>Bénévole inactif</small>}</strong>
      <span><ActionIcon name="clock"/>{shiftLabel(assignment)}</span>
      <select className="pc-status" data-status={status} aria-label={`Présence de ${name} à ${post.name}`}
        disabled={disabled || !active} value={status}
        onChange={event => change(ops => { ops.attendance[assignment.id] = { status: event.target.value }; })}>
        {Object.entries(presenceLabels).map(([value, title]) => <option value={value} key={value}>{title}</option>)}
      </select>
    </div>)}
    {!collapsed && !team.length && <p>Aucun bénévole affecté à ce poste.</p>}
  </article>;
}

export default function Attendance({ hidden, overview, volunteers, disabled, change }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  if (hidden) return null;
  const { posts, assignments, ops, active, present, confirmed, absent } = overview;
  const names = new Map(volunteers.map(person => [person.id, label(person)]));
  const activeIds = new Set(active.map(item => item.id));
  const teams = new Map(posts.map(post => [post.id, []]));
  for (const assignment of assignments) teams.get(assignment.postId).push(assignment);
  const search = normalize(query.trim());
  const filters = [
    ['all', 'Tous les postes', posts.length],
    ['expected', 'À confirmer', active.length - confirmed - absent],
    ['confirmed', 'Confirmés', confirmed - present],
    ['present', 'Sur place', present],
    ['absent', 'Absents', absent],
  ];
  const results = posts.map(post => {
    const team = teams.get(post.id).map(assignment => ({
      assignment, name: names.get(assignment.volunteerId) || '—', active: activeIds.has(assignment.id),
      status: ops.attendance[assignment.id]?.status || 'expected',
    }));
    const match = normalize(`${post.number || ''} ${post.name}`).includes(search);
    const visible = team.filter(row => (match || normalize(row.name).includes(search)) &&
      (filter === 'all' || (row.active && row.status === filter)));
    if (!visible.length && !(match && filter === 'all')) return null;
    return <Post key={post.id} post={post} status={ops.posts[post.id]?.status || 'planned'}
      team={team} visible={visible} disabled={disabled} change={change}/>;
  }).filter(Boolean);

  return <section className="pc-nav-panel pc-attendance" aria-label="Présences">
    <div className="race-section-heading">
      <h2>Présences par poste</h2>
      <div className="org-toolbar pc-search">
        <input type="search" aria-label="Rechercher un poste ou un bénévole" placeholder="Poste ou bénévole…"
          value={query} onChange={event => setQuery(event.target.value)}/>
      </div>
    </div>
    <div className="pc-filters" role="group" aria-label="Filtrer les présences">
      {filters.map(([id, title, count]) => <button type="button" key={id}
        aria-pressed={filter === id} onClick={() => setFilter(id)}>{title} <span>{count}</span></button>)}
    </div>
    {results}
    {!results.length && <div className="pc-empty" role="status">
      <ActionIcon name="users"/>
      {posts.length ? 'Aucun résultat pour cette sélection.' : 'Aucun poste pour cette édition.'}
      {posts.length > 0 && <button type="button" onClick={() => { setQuery(''); setFilter('all'); }}>Effacer les filtres</button>}
    </div>}
  </section>;
}
