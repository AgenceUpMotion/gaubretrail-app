import { collections, label } from '../domain.js';

export function stateChanges(before, after) {
  const operations = [...new Set([...Object.keys(before.raceOperations || {}), ...Object.keys(after.raceOperations || {})])].filter(id=>JSON.stringify(before.raceOperations?.[id])!==JSON.stringify(after.raceOperations?.[id])).map(id=>({collection:'raceOperations',id,label:`PC course · ${after.editions.find(e=>e.id===id)?.name||id}`,operation:'updated'}));
  const terrain=[...new Set([...Object.keys(before.operations||{}),...Object.keys(after.operations||{})])].filter(id=>JSON.stringify(before.operations?.[id])!==JSON.stringify(after.operations?.[id])).map(id=>({collection:'operations',id,label:'Interventions terrain · '+(after.editions.find(e=>e.id===id)?.name||id),operation:'updated'}));
  return [...operations,...terrain,...[...collections,'routeSuggestions'].flatMap(collection => {
    const previous = new Map((before[collection] || []).map(record => [record.id, record]));
    const current = new Map((after[collection] || []).map(record => [record.id, record]));
    return [...new Set([...previous.keys(), ...current.keys()])].flatMap(id => {
      const old = previous.get(id), next = current.get(id);
      if (JSON.stringify(old) === JSON.stringify(next)) return [];
      const title=collection==='routeSuggestions' ? (next || old).type : label(next || old);
      return [{ collection, id, label: String(title).slice(0, 200), operation: !old ? 'created' : !next ? 'deleted' : 'updated' }];
    });
  })].slice(0, 500);
}
