import { label } from '../domain.js';

export const MAX_STATE_BYTES = 12 * 1024 * 1024;
const email = person => String(person.email || '').trim().toLowerCase();

// Application decisions live outside the versioned planning document.
// Reconcile by stable IDs only. Never infer identity from a shared address.
export function planRestoration(current, target) {
  const people = new Map(target.volunteers.map(person => [person.id, person]));
  const addresses = new Set(target.volunteers.map(email).filter(Boolean));
  const editions = new Set(target.editions.map(edition => edition.id));
  const changes = [];
  for (const person of current.volunteers) {
    for (const [editionId, details] of Object.entries(person.participations || {})) {
      if (details.status !== 'accepted' || !details.id) continue;
      const previous = people.get(person.id);
      const old = previous?.participations?.[editionId];
      const member = previous && (previous.organizationMember || !previous.editionIds || previous.editionIds.includes(editionId));
      if (member && old?.status === 'accepted' && old.id === details.id) continue;
      const ambiguous = previous ? email(person) !== email(previous)
        : addresses.has(email(person));
      const edition = current.editions.find(item => item.id === editionId);
      const reason = !editions.has(editionId) ? 'Édition absente'
        : ambiguous ? 'Identité à vérifier'
        : old?.id && old.id !== details.id ? 'Autre candidature sur cette fiche' : '';
      changes.push({ person, editionId, details, name: label(person) + ' · ' + edition.name, reason });
    }
  }
  return changes;
}

export function retainParticipations(target, changes) {
  if (changes.some(change => change.reason)) throw Error('Rapprochement manuel nécessaire.');
  const result = structuredClone(target);
  for (const { person, editionId, details } of changes) {
    let entry = result.volunteers.find(item => item.id === person.id);
    if (!entry) {
      entry = { id: person.id, firstName: person.firstName, lastName: person.lastName,
        email: person.email, phone: person.phone, active: person.active, publicVisible: false, editionIds: [] };
      result.volunteers.push(entry);
    }
    if (entry.editionIds && !entry.editionIds.includes(editionId)) entry.editionIds.push(editionId);
    entry.participations ||= {};
    entry.participations[editionId] = structuredClone(details);
    if (person.applicationReviews?.[editionId] === 'accepted') {
      entry.applicationReviews ||= {};
      entry.applicationReviews[editionId] = 'accepted';
    }
  }
  return result;
}
