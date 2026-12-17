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

// Cadastral references link contacts from the club's records. Prior links never grant passage.
export function parcelContactHistory(state, editionId) {
  const history = new Map();
  const owners = new Map(state.owners.map((owner) => [owner.id, owner]));
  const editions = new Map(state.editions.map((edition) => [edition.id, edition]));
  const date = (edition) => edition.date || String(edition.year || '');
  for (const parcel of state.parcels) {
    if (!parcel.cadastralId || parcel.editionId === editionId) continue;
    const owner = owners.get(parcel.ownerId);
    const edition = editions.get(parcel.editionId);
    if (!owner || !edition) continue;
    const contacts = history.get(parcel.cadastralId) || new Map();
    const previous = contacts.get(owner.id);
    if (!previous || date(edition) > date(previous.edition)) contacts.set(owner.id, { owner, edition });
    history.set(parcel.cadastralId, contacts);
  }
  return new Map(
    [...history].map(([reference, contacts]) => [
      reference,
      [...contacts.values()].sort((a, b) => date(b.edition).localeCompare(date(a.edition))),
    ]),
  );
}
