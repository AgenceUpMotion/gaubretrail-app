import { HeaderButton, WorkActions } from './WorkList';
import React, { useState } from 'react';
import { inventory, scoped } from '../../domain.js';
import {terrainMaterialTotals} from '../../lib/terrain-work.mjs';
import { downloadFile } from '../../lib/download.mjs';
import { nameOf } from './page-model.mjs';
import { EmptyRow, PageFeedback, Select, Table, usePageAction } from './PagePrimitives';

export function InventoryPage({ state, editionId, headingActions }) {
  const [zone, setZone] = useState(''), [type, setType] = useState(''), items = inventory(state, null, zone, type);
  const terrain=terrainMaterialTotals(state,editionId).filter(n=>!type||n.typeId===type);
  function csv() {
    const cell = value => '"' + String(value).replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
    downloadFile('materiel-global.csv', '\ufeff' + [['Périmètre','Zone','Matériel','Quantité'], ...items.map(item => ['Global',zone || 'Toutes',item.name,item.quantity]), ...terrain.map(item=>['Terrain · '+(state.editions.find(e=>e.id===editionId)?.name||''),'Interventions',item.name,item.quantity])].map(row => row.map(cell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  }
  return <section data-react-feature="inventory"><WorkActions target={headingActions}><HeaderButton primary icon="download" id="inventoryCSV" onClick={csv}>Exporter CSV</HeaderButton><button id="inventoryPrint" onClick={()=>window.print()}>Imprimer</button></WorkActions><p className="edition-scope-note"><strong>Besoins matériels globaux</strong> · Cette vue est commune à toutes les éditions.</p><div className="org-toolbar"><Select id="inventoryZone" aria-label="Zone" value={zone} onChange={setZone} options={ [['','Toutes les zones'], ...[...new Set(state.equipment.map(item => item.zone).filter(Boolean))].map(zone => [zone,zone])] }/><Select id="inventoryType" aria-label="Type de matériel" value={type} onChange={setType} options={ [['','Tous les types'], ...state.equipmentTypes.map(item => [item.id,item.name])] }/></div><div id="inventoryPrintArea"><h3>Besoins matériels · {zone || 'Toutes zones'}</h3><Table headings={['Matériel','Quantité nécessaire']}>{items.map((item,index) => <tr key={item.id || index}><td data-label="Matériel">{item.name}</td><td data-label="Quantité nécessaire">{item.quantity}</td></tr>)}{!items.length && <EmptyRow columns={2}/>}</Table>
    <section className="inventory-terrain"><h3>Besoins des interventions terrain · {state.editions.find(e=>e.id===editionId)?.name}</h3>
    <p>Quantités prévues, distinctes du matériel déjà placé. Le filtre de zone ne s’applique pas aux interventions terrain.</p>
    {terrain.length?<Table headings={['Matériel','Quantité prévue','Stock disponible']}>{terrain.map(n=><tr key={n.typeId}><td data-label="Matériel">{n.name}</td><td data-label="Quantité prévue">{n.quantity}</td><td data-label="Stock disponible">{state.equipmentTypes.find(t=>t.id===n.typeId)?.availableQuantity??'À renseigner'}</td></tr>)}</Table>:<p>Aucun besoin terrain renseigné.</p>}</section></div></section>;
}

export function MessagesPage({ state, editionId, api, onReload }) {
  const [filter, setFilter] = useState(''), action = usePageAction(), messages = scoped(state, 'messages', editionId).filter(item => !filter || item.status === filter);
  const status = (item, value) => action.run(() => api.mutate(next => { next.messages.find(entry => entry.id === item.id).status = value; }));
  return <section data-react-feature="messages"><PageFeedback action={action}/><div className="org-toolbar"><Select id="messageFilter" aria-label="Statut des messages" value={filter} onChange={setFilter} options={ [['','Tous les statuts'], ...['nouveau','lu','répondu','clôturé'].map(value => [value,value])] }/><button id="messageReload" disabled={action.busy} onClick={() => action.run(onReload)}>Actualiser</button></div>{messages.map(item => <article className="org-conversation" key={item.id}><h3>{nameOf(state,'volunteers',item.volunteerId)} · {nameOf(state,'posts',item.postId)}</h3><span>{item.status}</span>{item.entries.map((entry,index) => <p key={index}><b>{entry.author === 'admin' ? 'Organisation' : 'Bénévole'}</b> · {new Date(entry.at).toLocaleString('fr-FR')}<br/>{entry.text}</p>)}<form data-reply={item.id} onSubmit={event => { event.preventDefault(); const form = event.currentTarget, text = new FormData(form).get('text').trim(); if(text) action.run(async () => { await api.mutate(next => { const record = next.messages.find(entry => entry.id === item.id); record.entries.push({ author:'admin',text,at:new Date().toISOString() }); record.status='répondu'; }); form.reset(); }); }}><label>Réponse<textarea name="text" required maxLength={4000}/></label><button disabled={action.busy}>Répondre</button></form><button data-message={item.id} data-status="lu" disabled={action.busy} onClick={() => status(item,'lu')}>Marquer lu</button><button data-message={item.id} data-status="clôturé" disabled={action.busy} onClick={() => status(item,'clôturé')}>Clôturer</button></article>)}{!messages.length && <p>Aucun message pour cette sélection.</p>}</section>;
}
