import { raceOperations, updateRaceOperations } from './race-state.mjs';
import { terrainGroups } from './terrain-work.mjs';

// Only single-record writes from the delivery and terrain forms may be retried.
// The original If-Match failure is final for a changed target or dependency.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const find = (list, id) => list?.find((item) => item.id === id);

export function reconcileOperation(base, draft, current, { editionId, collection, id }) {
  const edition = find(base.editions, editionId);
  if (!edition || !same(edition, find(current.editions, editionId))) return null;
  if (!same(base.equipmentTypes, current.equipmentTypes)) return null;

  if (collection === 'logistics') {
    const post = find(base.posts, id);
    if (!post || post.editionId !== editionId || !same(post, find(current.posts, id))) return null;
    const delivery = (state) => raceOperations(state, editionId).logistics[id];
    if (!delivery(draft) || !same(delivery(base), delivery(current))) return null;
    return updateRaceOperations(current, editionId, (ops) => {
      ops.logistics[id] = structuredClone(delivery(draft));
    });
  }

  if (!Object.values(terrainGroups).includes(collection)) return null;
  // A change to a trace, a permission or an assignment may invalidate the draft.
  for (const key of ['courses', 'owners', 'parcels', 'volunteers', 'posts', 'assignments']) {
    if (!same(base[key], current[key])) return null;
  }
  const shared = collection === 'aidStations' || collection === 'mapElements';
  const entries = (state) => (shared ? state[collection] : state.operations?.[editionId]?.[collection]);
  const before = find(entries(base), id);
  const after = find(entries(draft), id);
  if (!after || !same(before, find(entries(current), id))) return null;
  if (shared && (after.editionId !== editionId || (before && before.editionId !== editionId))) return null;
  if (
    !before &&
    collection === 'aidStations' &&
    current.aidStations.some(
      (station) => station.editionId === editionId && String(station.number) === String(after.number),
    )
  )
    return null;

  const merged = structuredClone(current);
  if (!shared) {
    merged.operations ??= {};
    merged.operations[editionId] ??= {};
    merged.operations[editionId][collection] ??= [];
  }
  const list = entries(merged);
  if (before) list[list.findIndex((item) => item.id === id)] = structuredClone(after);
  else list.push(structuredClone(after));
  return merged;
}
