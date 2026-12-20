import { label, normalize, uid } from '../../domain.js';
import { activeForEdition, isMissionAssignment, acceptParticipation, legacyApplicationsFor, markLegacyApplicationReviewed } from '../../lib/participation.mjs';

export const organizationRole = volunteer => volunteer.organizationRole?.trim() || 'Membre';
export const organizationRoles = ['Président', 'Vice-président', 'Trésorier', 'Trésorier adjoint', 'Secrétaire', 'Secrétaire adjoint', 'Membre', 'Responsable inscriptions', 'Responsable bénévoles', 'Responsable parcours', 'Responsable ravitaillements', 'Responsable logistique', 'Responsable communication'];

export const volunteerName = volunteer => `${volunteer.lastName || ''} ${volunteer.firstName || ''}`.trim();

export function editionIds(state, volunteer) {
  if (Array.isArray(volunteer.editionIds)) return volunteer.editionIds;
  const assigned = [...new Set(state.assignments.filter(a => a.volunteerId === volunteer.id).map(a => a.editionId))];
  return assigned.length ? assigned : state.editions.map(edition => edition.id);
}

function hasUnscopedApplication(volunteer) {
  return volunteer.applicationPending === true && !volunteer.application?.editionId
    && !volunteer.applicationHistory?.some(application => application?.editionId);
}

export function isVolunteerPending(volunteer, editionId) {
  return volunteer.participations?.[editionId]?.status === 'pending'
    || legacyApplicationsFor(volunteer).some(application => application.editionId === editionId)
    || (hasUnscopedApplication(volunteer) && !volunteer.applicationReviews?.[editionId]);
}

export function validateVolunteerParticipation(volunteer, editionId) {
  const legacy = legacyApplicationsFor(volunteer).find(application => application.editionId === editionId);
  const details = volunteer.participations?.[editionId] || legacy;
  if (details) acceptParticipation(volunteer, editionId, details);
  else acceptParticipation(volunteer, editionId, {});
  if (legacy || hasUnscopedApplication(volunteer)) markLegacyApplicationReviewed(volunteer, editionId, 'accepted');
}

export function selectVolunteers(state, editionId, { query = '', status = '', postId = '', sort = 'asc', organizationOnly = false } = {}) {
  const rows = state.volunteers.filter(volunteer => Boolean(volunteer.organizationMember) === organizationOnly && (organizationOnly || editionIds(state, volunteer).includes(editionId))).map(volunteer => {
    const assignments = state.assignments.filter(a => isMissionAssignment(a) && a.editionId === editionId && a.volunteerId === volunteer.id);
    const posts = assignments.map(a => state.posts.find(post => post.id === a.postId)).filter(Boolean);
    const postText = posts.map(post => `${post.number} ${post.name}`).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })).join(' / ');
    const pending = organizationOnly ? Boolean(volunteer.applicationPending) : isVolunteerPending(volunteer, editionId);
    const rejected = !organizationOnly && volunteer.participations?.[editionId]?.status === 'rejected';
    return { volunteer, assignments, posts, postText, pending, rejected };
  });
  const active = rows.filter(row => activeForEdition(row.volunteer, editionId));
  const items = rows.filter(({ volunteer, assignments, posts, postText, pending, rejected }) => {
    const search = normalize(`${volunteerName(volunteer)} ${volunteer.firstName} ${volunteer.lastName} ${volunteer.phone || ''} ${volunteer.email || ''} ${postText} ${posts.map(post=>post.postType||'').join(' ')} ${volunteer.organizationMember?organizationRole(volunteer)+' Organisation':'Bénévole'}`);
    return search.includes(normalize(query.trim()))
      && (!status || ({active:activeForEdition(volunteer, editionId),inactive:!activeForEdition(volunteer, editionId),assigned:assignments.length>0,free:activeForEdition(volunteer, editionId)&&!pending&&!rejected&&!assignments.length,pending})[status])
      && (!postId || (postId === 'none' ? !assignments.length : assignments.some(a => a.postId === postId)));
  }).sort((a, b) => {
    const left = sort.startsWith('post') ? a.postText || '~~~~' : volunteerName(a.volunteer);
    const right = sort.startsWith('post') ? b.postText || '~~~~' : volunteerName(b.volunteer);
    return (left.localeCompare(right, 'fr', { numeric: true }) || volunteerName(a.volunteer).localeCompare(volunteerName(b.volunteer), 'fr')) * (sort.endsWith('desc') ? -1 : 1);
  });
  return { items, records: rows.map(row => row.volunteer), total: rows.length, active: active.length,
    assigned: active.filter(row => row.assignments.length).length, available: active.filter(row => !row.pending && !row.rejected && !row.assignments.length).length,
    pending: rows.filter(row => row.pending).length };
}

export function matchingVolunteers(state, draft) {
  if (draft.id || !draft.email?.trim()) return [];
  const clean = value => normalize(value?.trim()).replace(/\s+/g, ' ');
  return state.volunteers.filter(person =>
    person.email?.trim().toLowerCase() === draft.email.trim().toLowerCase()
    && clean(person.firstName) === clean(draft.firstName)
    && clean(person.lastName) === clean(draft.lastName));
}

// Show a stable, short reference only where identical names need disambiguation.
export function volunteerOptions(state, people, editionId) {
  const counts = new Map();
  const key = person => normalize(label(person).trim());
  for (const person of people) counts.set(key(person), (counts.get(key(person)) || 0) + 1);
  return people.map(person => {
    if (counts.get(key(person)) === 1) return [person.id, label(person)];
    return [person.id, label(person) + ' · ' + volunteerContext(state, person, editionId)];
  });
}

export function volunteerContext(state, person, editionId) {
  const mission = state.assignments.find(item => item.editionId === editionId && item.volunteerId === person.id && isMissionAssignment(item));
  const post = mission && state.posts.find(item => item.id === mission.postId);
  const reference = person.id.slice(-6);
  const unique = !state.volunteers.some(other => other.id !== person.id && other.id.endsWith(reference));
  return (post?.name || 'Sans poste') + ' · réf. ' + (unique ? reference : person.id);
}

export function saveVolunteer(state, draft) {
  const next = structuredClone(state);
  const existing = next.volunteers.find(volunteer => volunteer.id === draft.id);
  if (draft.id && !existing) throw Error('Ce bénévole n’existe plus. Rechargez l’annuaire.');
  const record = { ...existing, ...draft, id: draft.id || uid() };
  for (const field of ['firstName', 'lastName', 'phone', 'email', 'notes']) record[field] = String(record[field] || '').trim();
  if (record.organizationMember || record.organizationRole !== undefined) {
    record.organizationRole = typeof record.organizationRole === 'string' ? record.organizationRole.trim() : '';
    if (record.organizationMember && !record.organizationRole) record.organizationRole = 'Membre';
    if (record.organizationRole.length > 100) throw Error('Le rôle doit contenir 100 caractères maximum.');
  }
  if (!record.firstName || !record.lastName) throw Error('Le prénom et le nom sont obligatoires.');
  if (existing) next.volunteers[next.volunteers.indexOf(existing)] = record;
  else next.volunteers.push(record);
  return next;
}

export function assignmentHours(assignment) {
  if (!assignment.start && !assignment.end) return 'Horaires à préciser';
  return `${assignment.start || '—'}–${assignment.end || '—'}${assignment.endDate && assignment.endDate !== assignment.date ? ` · fin le ${assignment.endDate}` : ''}`;
}
