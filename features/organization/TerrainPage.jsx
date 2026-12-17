import React, { useState } from 'react';
import { MetricCard, IconTile } from './overview/Primitives';
import { aidTeam } from './page-model.mjs';
import { normalize, scoped, coordinates } from '../../domain.js';
import Modal from '../../components/ui/Modal';
import { PageFeedback, Search, Select, usePageAction } from './PagePrimitives';
import { EmptyList, FilterBar, RowButton, WorkActions, HeaderButton } from './WorkList';

const kinds = { sign: 'Panneau', aid: 'Ravitaillement', brush: 'Débroussaillage', marking: 'Balisage' };
const stages = { to_mark: 'À baliser', marked: 'Balisé', to_unmark: 'À débaliser', unmarked: 'Débalisé' };
const priority = { high: 'Haute', normal: 'Normale', low: 'Basse' };
const name = (item) => item.name || item.label || 'Sans nom';
const date = (item) => item.deadline || item.date || '';
const completed = ({ kind, item }) =>
  kind === 'marking' ? ['marked', 'unmarked'].includes(item.status) : !!item.done;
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
    [adding, setAdding] = useState(false),
    [edit, setEdit] = useState(null);
  const action = usePageAction();
  const operations = api.operations();
  const items = [
    ['sign', 'signs'],
    ['brush', 'brushZones'],
    ['marking', 'markingSections'],
  ].flatMap(([kind, key]) => (operations[key] || []).map((item) => ({ kind, item })));
  for (const item of scoped(state, 'aidStations', editionId))
    items.push({ kind: 'aid', item, team: aidTeam(state, editionId, item) });
  const base = items.filter(
    ({ kind, item, team }) =>
      (!type || kind === type) &&
      normalize(
        [
          name(item),
          team,
          item.manager,
          item.information,
          item.note,
          kinds[kind],
          date(item),
          stages[item.status],
        ].join(' '),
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
  const done = items.filter(completed).length;
  function add(kind) {
    setAdding(false);
    if (kind === 'aid') api.edit('aidStations');
    else action.run(() => api.manageTerrain(kind));
  }
  return (
    <section className="work-list kelpost-overview" data-react-feature="terrain">
      <WorkActions target={headingActions}>
        <HeaderButton icon="plus" primary onClick={() => setAdding(true)}>
          Ajouter un élément
        </HeaderButton>
      </WorkActions>
      {adding && (
        <Modal title="Ajouter un élément" onClose={() => setAdding(false)} className="work-modal">
          <div className="work-add">
            {Object.entries(kinds).map(([id, text]) => (
              <button type="button" key={id} onClick={() => add(id)}>
                {text}
              </button>
            ))}
          </div>
        </Modal>
      )}
      <div className="work-metrics">
        <MetricCard
          title="Éléments terrain"
          value={items.length}
          description="Tous les types"
          icon="flag"
          color="pink"
        />
        <MetricCard title="Prêts" value={done} description="Préparation terminée" icon="check" color="mint" />
        <MetricCard
          title="À traiter"
          value={items.length - done}
          description="En cours ou à préparer"
          icon="alert"
          color="yellow"
          tinted
        />
      </div>
      {!edit && <PageFeedback action={action} />}
      <div className="work-tools">
        <FilterBar
          label="Type d’intervention"
          value={type}
          onChange={setType}
          options={[
            ['', 'Tout'],
            ['sign', 'Panneaux'],
            ['aid', 'Ravitaillements'],
            ['brush', 'Débroussaillage'],
            ['marking', 'Balisage'],
          ]}
        />
        <details className="work-transfer">
          <summary>Filtres{(filter || query) && ' •'}</summary>
          <div className="work-tools">
            <Search placeholder="Zone, responsable, consigne…" value={query} onChange={setQuery} />
            <Select
              aria-label="Filtrer les interventions"
              value={filter}
              onChange={setFilter}
              options={[
                ['', 'Tous les états'],
                ['pending', 'À traiter'],
                ['done', 'Prêts'],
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
        </details>
      </div>
      <div className="work-panel">
        <table className="work-table">
          <thead>
            <tr>
              {['Élément', 'Type', 'Responsable', 'Date / horaire', 'Statut', 'Action'].map((t) => (
                <th key={t} scope="col">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((entry) => {
              const { item, kind } = entry;
              const title = name(item);
              const measure =
                kind === 'brush'
                  ? fmt(Math.round(item.area || 0)) + ' m²'
                  : kind === 'marking'
                    ? fmt(item.lengthKm) + ' km'
                    : '';

              const aid = kind === 'aid';
              const ready = completed(entry);
              const modify = () => (aid ? api.edit('aidStations', item) : setEdit(entry));
              const schedule = aid
                ? [item.start, item.end].filter(Boolean).join(' – ')
                : date(item).split('-').reverse().join('/');
              return (
                <tr key={kind + item.id}>
                  <td data-label="Élément">
                    <div className="work-element">
                      <IconTile
                        icon={aid ? 'water' : kind === 'brush' ? 'tree' : 'flag'}
                        color={aid ? 'mint' : kind === 'brush' ? 'yellow' : 'pink'}
                      />
                      <div className="work-title">
                        <button className="work-name" onClick={modify}>
                          {title}
                        </button>
                        <small>
                          {[measure, aid ? item.information : item.note].filter(Boolean).join(' · ')}
                        </small>
                        {kind === 'brush' && item.priority === 'high' && <b>Priorité haute</b>}
                      </div>
                    </div>
                  </td>
                  <td data-label="Type">{kinds[kind]}</td>
                  <td data-label="Responsable">{entry.team || item.manager || 'Non attribué'}</td>
                  <td data-label="Date / horaire">{schedule || 'À préciser'}</td>
                  <td data-label="Statut">
                    {kind === 'marking' ? (
                      <Select
                        aria-label={'État de ' + title}
                        data-tone={ready ? 'approved' : 'pending'}
                        disabled={action.busy}
                        options={Object.entries(stages)}
                        value={item.status || 'to_mark'}
                        onChange={(status) => change(entry, 'edit', { status })}
                      />
                    ) : (
                      <button
                        aria-pressed={ready}
                        aria-label={'Changer l’état de ' + title}
                        data-tone={ready ? 'approved' : 'todo'}
                        disabled={action.busy}
                        onClick={() =>
                          aid
                            ? action.run(() =>
                                api.mutate((next) => {
                                  next.aidStations.find((a) => a.id === item.id).done = !ready;
                                }),
                              )
                            : kind === 'brush'
                              ? change(entry, 'done')
                              : change(entry, 'edit', { done: !ready })
                        }
                      >
                        {ready ? 'Prêt' : 'À préparer'}
                      </button>
                    )}
                  </td>
                  <td data-label="Action">
                    <div className="work-actions">
                      <RowButton icon="edit" label={'Modifier ' + title} onClick={modify} />
                      <RowButton
                        icon="map"
                        disabled={aid && !coordinates(item)}
                        label={'Voir ' + title + ' sur la carte'}
                        onClick={() =>
                          action.run(() =>
                            aid ? api.map(item, 'aidStations') : api.focusOperation(kind, item.id),
                          )
                        }
                      />
                      {!aid && (
                        <RowButton
                          icon="delete"
                          label={'Supprimer ' + title}
                          disabled={action.busy}
                          onClick={() => {
                            if (confirm('Supprimer « ' + title + ' » ?')) change(entry, 'delete');
                          }}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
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
