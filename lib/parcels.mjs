export function parcelReference(parcel) {
  return String(parcel.cadastralId || '').trim().toUpperCase();
}

export function parcelCourses(parcel, editionId) {
  return parcel.editionDetails?.[editionId]?.courseIds || [];
}

export function parcelIncluded(parcel, editionId) {
  return !parcel.editionDetails?.[editionId]?.excluded;
}

export function editionParcels(state, editionId) {
  return (state.parcels || []).filter(parcel => parcelIncluded(parcel, editionId));
}

export function setParcelEdition(parcel, editionId, changes) {
  parcel.editionDetails = {
    ...parcel.editionDetails,
    [editionId]: { ...parcel.editionDetails?.[editionId], ...changes },
  };
}

// Old editions held independent copies. A drawn boundary has no cadastral
// identity, so only combine exact copies belonging to the same contact.
export function shareParcels(state) {
  if (!state.parcels?.some(parcel => parcel.editionId !== undefined)) return state;
  const dates = new Map(state.editions.map(e => [e.id, e.date || String(e.year || '')]));
  const rank = parcel => parcel.editionId === undefined ? 'shared' : dates.get(parcel.editionId) || '';
  const groups = new Map();
  for (const parcel of state.parcels) {
    const reference = parcelReference(parcel);
    let key = 'id:' + parcel.id;
    if (reference) key = 'cadastre:' + reference;
    else if (parcel.geometry && parcel.editionId !== undefined)
      key = JSON.stringify([parcel.ownerId, parcel.geometry.type, parcel.geometry.coordinates]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(parcel);
  }

  const parcels = [];
  for (const copies of groups.values()) {
    // Keep the original order when draft editions have no distinct dates.
    copies.sort((a, b) => rank(b).localeCompare(rank(a)));
    const { editionId, courseIds, ...shared } = copies[0];
    for (const copy of copies) {
      if (copy.editionId === undefined) continue;
      const ids = new Set([...parcelCourses(shared, copy.editionId), ...(copy.courseIds || [])]);
      setParcelEdition(shared, copy.editionId, { courseIds: [...ids] });
      if (copy === copies[0]) continue;
      const { geometry, courseIds: oldCourses, ...prior } = copy;
      if (JSON.stringify(geometry) !== JSON.stringify(shared.geometry)) prior.geometry = geometry;
      shared.history = [...(shared.history || []), prior];
      for (const field of ['name', 'kind', 'notes']) {
        if (!shared[field] && copy[field]) shared[field] = copy[field];
      }
    }
    parcels.push(shared);
  }
  return { ...state, parcels };
}
