import React, { useState } from 'react';
import { normalize } from '../../domain.js';
import Modal from '../../components/ui/Modal';
import { PageFeedback, Search, Select, usePageAction } from './PagePrimitives';
import { EmptyList, FilterBar, RowButton, WorkActions, HeaderButton } from './WorkList';

const kinds = { sign: 'Panneau', brush: 'Débroussaillage', marking: 'Balisage' };
const stages = { to_mark: 'À baliser', marked: 'Balisé', to_unmark: 'À débaliser', unmarked: 'Débalisé' };
const priority = { high: 'Haute', normal: 'Normale', low: 'Basse' };
const name = (item) => item.name || item.label || 'Sans nom';
const date = (item) => item.deadline || item.date || '';
const completed = ({ kind, item }) =>
  kind === 'sign' || (kind === 'brush' ? item.done : ['marked', 'unmarked'].includes(item.status));
const fmt = (n) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });

function Editor({ entry, action, close, change }) {
  const { kind, item } = entry;
  const sign = kind === 'sign',
    brush = kind === 'brush';
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const key = sign ? 'label' : 'name';
    values[key] = values[key].trim();
    if (!values[key])
      return action.run(() => {
        throw Error('Indiquez un nom.');
      });
    if (await change(entry, 'edit', values)) close();
  }
  return (
    <Modal title={'Modifier · ' + kinds[kind]} onClose={close} busy={action.busy} className="work-modal">
      <form onSubmit={submit}>
        <label>
          {sign ? 'Texte du panneau' : 'Nom'}
          <input name={sign ? 'label' : 'name'} required defaultValue={name(item)} />
        </label>
        {!sign && (
          <>
            <label>
              Responsable
              <input name="manager" defaultValue={item.manager} />
            </label>
            <label>
              {brush ? 'Échéance' : 'Date prévue'}
              <input type="date" name={brush ? 'deadline' : 'date'} defaultValue={date(item)} />
            </label>
            {brush && (
              <label>
                Priorité
                <select name="priority" defaultValue={item.priority || 'normal'}>
                  {Object.entries(priority).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        <label>
          Consigne
          <textarea name="note" rows="3" defaultValue={item.note} />
        </label>
        <PageFeedback action={action} />
        <div className="work-tools">
          <button type="button" disabled={action.busy} onClick={close}>
            Annuler
          </button>
          <button className="work-primary" disabled={action.busy}>
            Enregistrer
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function TerrainPage({ api, state, editionId, headingActions }) {
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState(''),
    [type, setType] = useState(''),
    [sort, setSort] = useState('date'),
    [edit, setEdit] = useState(null);
  const action = usePageAction();
  const operations = api.operations();
  const items = [
    ['sign', 'signs'],
    ['brush', 'brushZones'],
    ['marking', 'markingSections'],
  ].flatMap(([kind, key]) => (operations[key] || []).map((item) => ({ kind, item })));
  const base = items.filter(
    ({ kind, item }) =>
      (!type || kind === type) &&
      normalize(
        [name(item), item.manager, item.note, kinds[kind], date(item), stages[item.status]].join(' '),
      ).includes(normalize(query.trim())),
  );
  const rows = base
    .filter((entry) => !filter || (filter === 'done' ? completed(entry) : !completed(entry)))
    .sort(({ item: a }, { item: b }) => {
      if (sort === 'date') {
        const delta = (date(a) || '9999').localeCompare(date(b) || '9999');
        if (delta) return delta;
      }
      return name(a).localeCompare(name(b), 'fr', { numeric: true }) * (sort === 'desc' ? -1 : 1);
    });
  const change = ({ kind, item }, ...args) => action.run(() => api.operation(kind, item.id, ...args));
  const done = base.filter(completed).length;
  return (
    <section className="work-list" data-react-feature="terrain">
      <WorkActions target={headingActions}>
        {Object.entries(kinds).map(([id, text]) => (
          <HeaderButton
            key={id}
            icon="plus"
            primary={id === 'marking'}
            disabled={action.busy}
            aria-label={'Ajouter · ' + text}
            onClick={() => action.run(() => api.manageTerrain(id))}
          >
            {text}
          </HeaderButton>
        ))}
      </WorkActions>
      <div className="work-tools">
        <p>
          <strong>{state.editions.find((e) => e.id === editionId)?.name}</strong> ·{' '}
          {fmt((operations.markingSections || []).reduce((sum, item) => sum + Number(item.lengthKm || 0), 0))}{' '}
          km de balisage
        </p>
      </div>
      {!edit && <PageFeedback action={action} />}
      <div className="work-panel">
        <div className="work-tools">
          <Search placeholder="Zone, responsable, consigne…" value={query} onChange={setQuery} />
          <Select
            aria-label="Filtrer les interventions"
            value={filter}
            onChange={setFilter}
            options={[
              ['', 'Tous les états'],
              ['pending', 'À traiter'],
              ['done', 'Terminées ou positionnées'],
            ]}
          />
          <Select
            aria-label="Trier les interventions"
            value={sort}
            onChange={setSort}
            options={[
              ['date', 'Date la plus proche'],
              ['asc', 'Nom A → Z'],
              ['desc', 'Nom Z → A'],
            ]}
          />
        </div>
        <FilterBar
          label="Type d’intervention"
          value={type}
          onChange={setType}
          options={[
            ['', 'Tout', items.length],
            ...Object.entries(kinds).map(([id, text]) => [
              id,
              text,
              items.filter((e) => e.kind === id).length,
            ]),
          ]}
        />
        <div className="work-count" role="status">
          {rows.length} intervention{rows.length > 1 ? 's' : ''} affichée{rows.length > 1 ? 's' : ''} ·{' '}
          {base.length - done} à traiter sur {base.length}
        </div>
        {rows.map((entry) => {
          const { item, kind } = entry;
          const title = name(item);
          const measure =
            kind === 'brush'
              ? fmt(Math.round(item.area || 0)) + ' m²'
              : kind === 'marking'
                ? fmt(item.lengthKm) + ' km'
                : '';
          return (
            <article className="work-entry work-row work-terrain" key={kind + item.id}>
              <div className="work-title">
                <small>
                  {kinds[kind]} {measure && '· ' + measure}{' '}
                  {kind === 'brush' && item.priority === 'high' && (
                    <b className="work-urgent">Priorité haute</b>
                  )}
                </small>
                <button className="work-name" onClick={() => setEdit(entry)}>
                  {title}
                </button>
                {item.note && <span>{item.note}</span>}
              </div>
              <div className="work-title">
                {kind !== 'sign' && (
                  <>
                    <span>{item.manager || 'Non attribué'}</span>
                    <small>{date(item) ? date(item).split('-').reverse().join('/') : 'Sans date'}</small>
                  </>
                )}
              </div>
              <div className="work-state" data-tone={completed(entry) ? 'approved' : 'pending'}>
                {kind === 'sign' ? (
                  <span>Positionné</span>
                ) : kind === 'brush' ? (
                  <button
                    aria-pressed={!!item.done}
                    aria-label={'Changer l’état de ' + title}
                    disabled={action.busy}
                    onClick={() => change(entry, 'done')}
                  >
                    {item.done ? '✓ Terminé' : 'Marquer terminé'}
                  </button>
                ) : (
                  <Select
                    aria-label={'État de ' + title}
                    disabled={action.busy}
                    options={Object.entries(stages)}
                    value={item.status || 'to_mark'}
                    onChange={(status) => change(entry, 'edit', { status })}
                  />
                )}
              </div>
              <div className="work-actions">
                <RowButton
                  icon="map"
                  label={'Voir ' + title + ' sur la carte'}
                  onClick={() => action.run(() => api.focusOperation(kind, item.id))}
                />
                <RowButton icon="edit" label={'Modifier ' + title} onClick={() => setEdit(entry)} />
                <RowButton
                  icon="delete"
                  label={'Supprimer ' + title}
                  disabled={action.busy}
                  onClick={() => {
                    if (confirm('Supprimer « ' + title + ' » ?')) change(entry, 'delete');
                  }}
                />
              </div>
            </article>
          );
        })}
        {!rows.length && (
          <EmptyList
            filtered={!!items.length}
            reset={() => {
              setFilter('');
              setQuery('');
              setType('');
            }}
          >
            <strong>Aucune intervention pour cette édition</strong>Choisissez un type d’intervention pour la
            positionner sur la carte.
          </EmptyList>
        )}
      </div>
      {edit && <Editor entry={edit} close={() => setEdit(null)} change={change} action={action} />}
    </section>
  );
}
