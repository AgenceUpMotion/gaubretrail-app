import { legacyApplicationsFor } from './participation.mjs';

export const registrationLabels = {
  draft: 'En préparation',
  open: 'Ouvertes',
  closed: 'Clôturées',
  disabled: 'Édition désactivée',
  archived: 'Édition archivée',
};

export const openEdition = edition => !edition.registration || edition.registration === 'open';

// Called on the private copy passed to the organizer's mutation callback.
export function removeEdition(state, editionId) {
  if (!state.editions.some(item => item.id === editionId)) throw Error('Édition introuvable.');
  if (state.editions.length === 1) throw Error('Une édition au minimum est nécessaire.');

  const keep = item => item.editionId !== editionId;
  const assignedHere = new Set(state.assignments.filter(item => !keep(item)).map(item => item.volunteerId));
  state.editions = state.editions.filter(item => item.id !== editionId);
  for (const key of ['courses', 'posts', 'assignments', 'aidStations', 'mapElements', 'messages', 'routeSuggestions', 'routeReports']) {
    if (state[key]) state[key] = state[key].filter(keep);
  }
  delete state.operations?.[editionId];
  delete state.raceOperations?.[editionId];
  for (const key of ['owners', 'providers', 'parcels']) {
    for (const record of state[key]) delete record.editionDetails?.[editionId];
  }
  for (const parcel of state.parcels) {
    if (parcel.history) parcel.history = parcel.history.filter(keep);
  }

  const assignedElsewhere = new Set(state.assignments.map(item => item.volunteerId));
  for (const person of state.volunteers) {
    if (person.editionIds) person.editionIds = person.editionIds.filter(id => id !== editionId);
    // Otherwise legacy contacts with no remaining assignment would join every edition.
    else if (!person.organizationMember && assignedHere.has(person.id) && !assignedElsewhere.has(person.id)) person.editionIds = [];
    if (person.history) person.history = person.history.filter(keep);
    if (person.application?.editionId === editionId || person.applicationHistory?.some(item => !keep(item))) {
      if (person.application?.editionId === editionId) delete person.application;
      if (person.applicationHistory) person.applicationHistory = person.applicationHistory.filter(keep);
      if (person.applicationPending) person.applicationPending = legacyApplicationsFor(person).length > 0;
    }
    delete person.applicationReviews?.[editionId];
    const scopedConsent = person.participations?.[editionId]?.publicVisible !== undefined;
    delete person.participations?.[editionId];
    // Removing the last scoped permission must not expose the contact elsewhere.
    if (scopedConsent && !Object.values(person.participations).some(item => item.publicVisible !== undefined)) {
      person.publicVisible = false;
    }
  }
}
