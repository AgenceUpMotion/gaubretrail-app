import { randomUUID } from 'node:crypto';
import { validAvailability } from '../lib/participation.mjs';
import { HttpError } from './errors.mjs';

const text = (data, key, limit, required = false) => {
  const value = typeof data?.[key] === 'string' ? data[key].trim() : '';
  if (required && !value) throw new HttpError(422, `Champ obligatoire : ${key}.`);
  if (value.length > limit) throw new HttpError(422, `Champ trop long : ${key}.`);
  return value;
};

export function applicationPayload(data, state) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(400, 'Demande d’inscription invalide.');
  if (text(data, 'website', 200)) return { honeypot: true };
  if (data.consent !== true) throw new HttpError(422, 'Votre accord est nécessaire pour envoyer cette demande.');
  const firstName = text(data, 'firstName', 100, true), lastName = text(data, 'lastName', 100, true);
  const email = text(data, 'email', 200, true).toLowerCase(), editionId = text(data, 'editionId', 100, true);
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(422, 'Adresse e-mail invalide.');
  const edition = state.editions.find(e => e.id === editionId);
  if (edition && edition.registration && edition.registration !== 'open') throw new HttpError(422, 'Les candidatures sont fermées pour cette édition.');
  if (!edition) throw new HttpError(422, 'Édition introuvable.');
  const missionTypes = Array.isArray(data.preferredMissionTypes) ? [...new Set(data.preferredMissionTypes)] : [];
  const types = new Set(state.posts.filter(p => p.editionId === editionId && p.publicVisible).map(p => p.postType || 'Commissaire'));
  if (missionTypes.length > 8 || missionTypes.some(type => typeof type !== 'string' || !types.has(type))) throw new HttpError(422, 'Sélection de missions invalide.');
  const availabilitySlots = data.availabilitySlots || [];
  if (!validAvailability(availabilitySlots)) throw new HttpError(422, 'Les créneaux de disponibilité sont invalides.');
  // Free-text friends avoid exposing a bulk volunteer directory or confirming IDs.
  return { id: randomUUID(), firstName, lastName, email, editionId, phone: text(data, 'phone', 50), availability: text(data, 'availability', 2000), availabilitySlots,
    preference: text(data, 'preference', 500), notes: text(data, 'notes', 2000), missionTypes,
    friend: text(data, 'friendName', 200) ? { name: text(data, 'friendName', 200) } : null,
    publicVisible: data.publicVisible === true, consent: true, submittedAt: new Date().toISOString(), status: 'pending' };
}

export function legacyApplications(state) {
  return state.volunteers.flatMap(volunteer => {
    if (!volunteer.applicationPending) return [];
    const editions = new Map([...(volunteer.applicationHistory || []), volunteer.application].filter(Boolean).map(a => [a.editionId, a]));
    return [...editions].filter(([id]) => !volunteer.applicationReviews?.[id]).map(([editionId, application]) => ({ ...application, id: `legacy:${volunteer.id}:${editionId}`, legacyVolunteerId: volunteer.id, editionId,
      firstName: volunteer.firstName, lastName: volunteer.lastName, email: volunteer.email || '', phone: volunteer.phone || '', status: 'pending', publicVisible: volunteer.publicVisible === true }));
  });
}

export function reviewState(state, application, decision) {
  const next = structuredClone(state);
  let volunteer = next.volunteers.find(v => application.legacyVolunteerId ? v.id === application.legacyVolunteerId : String(v.email || '').trim().toLowerCase() === application.email);
  if (decision === 'accepted') {
    if (!volunteer) { volunteer = { id: randomUUID(), firstName: application.firstName, lastName: application.lastName, email: application.email, phone: application.phone, notes: '', editionIds: [], active: true, publicVisible: application.publicVisible === true }; next.volunteers.push(volunteer); }
    const previousEditions = Array.isArray(volunteer.editionIds) ? volunteer.editionIds : state.editions.map(e => e.id);
    volunteer.editionIds = [...new Set([...previousEditions, application.editionId])];
    volunteer.active = true;
    volunteer.participations ||= {};
    volunteer.participations[application.editionId] = { ...application, publicVisible: volunteer.publicVisible === true && application.publicVisible === true, status: 'accepted' };
    // Existing contact details and publication choices are never overwritten by an anonymous submission.
  }
  if (application.legacyVolunteerId && volunteer) {
    volunteer.applicationReviews ||= {};
    volunteer.applicationReviews[application.editionId] = decision;
    volunteer.applicationPending = legacyApplications(next).some(a => a.legacyVolunteerId === volunteer.id);
    if (decision === 'rejected') {
      volunteer.participations ||= {};
      volunteer.participations[application.editionId] = { ...application, status: 'rejected' };
    }
  }
  return next;
}
