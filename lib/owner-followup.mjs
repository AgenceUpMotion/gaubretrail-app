// The directory belongs to a club. A passage agreement belongs to one edition.
// Old unscoped values stay on the original contact as undated history.
export const followUpKeys = ['referentId', 'agreementStatus', 'thankedStatus'];
const defaults = { referentId: '', agreementStatus: 'to_contact', thankedStatus: 'todo' };

export function ownerForEdition(owner, editionId) {
  return { ...owner, ...defaults, ...owner.editionDetails?.[editionId] };
}

export function updateFollowUp(owner, editionId, changes) {
  const values = { ...defaults, ...owner.editionDetails?.[editionId] };
  for (const key of followUpKeys) {
    if (changes[key] !== undefined) values[key] = changes[key] || defaults[key];
  }
  owner.editionDetails = { ...owner.editionDetails, [editionId]: values };
}

// A cadastral match is a lead from the club's records, never proof of current ownership.
export function previousParcelContacts(state, editionId, cadastralId) {
  if (!cadastralId) return [];
  const ids = new Set(
    state.parcels
      .filter((p) => p.editionId !== editionId && p.cadastralId === cadastralId)
      .map((p) => p.ownerId),
  );
  return state.owners.filter((owner) => ids.has(owner.id));
}
