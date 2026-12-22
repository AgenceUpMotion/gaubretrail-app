import { canonicalMissionType, conflicts, interval, label, normalize, scoped, signupMissions } from '../../domain.js';

export const globalCollections = ['editions', 'volunteers', 'owners', 'parcels', 'equipmentTypes', 'equipment', 'providerTypes', 'providers'];
export function postTypes(settings, existing = []) {
  return [...new Set([...signupMissions(settings), 'Surveillance', 'Logistique', 'Animation', 'Photographie',
    ...existing.filter(Boolean).map(canonicalMissionType)])];
}
export const equipmentGroups = ['Sur site', 'Commissaire', 'Parcours', 'Ravitaillement'];
export const ownerFields = {
  landRole: ['Statut', { owner: 'Propriétaire', operator: 'Exploitant' }, 'owner'],
  agreementStatus: ['Accord', { to_contact: 'À contacter', pending: 'En attente', approved: 'Accord obtenu', refused: 'Refusé' }, 'to_contact'],
  thankedStatus: ['Remerciement', { todo: 'À faire', done: 'Fait' }, 'todo'],
};
export function inferPostType(post) {
  if (post?.postType) return canonicalMissionType(post.postType);
  const name = normalize(post?.name);
  if (name.includes('demontage')) return 'Démontage';
  if (name.includes('parking')) return 'Parking';
  if (/\bconsigne\b/.test(name)) return 'Consigne';
  const text = normalize(`${post?.name || ''} ${post?.description || ''}`);
  return /ravito|ravitail/.test(text) ? 'Ravitaillement' : text.includes('bar') ? 'Bar' : text.includes('dossard') ? 'Retrait des dossards' : text.includes('puce') ? 'Retrait des puces' : text.includes('install') ? 'Installation' : 'Commissaire';
}
export function equipmentGroup(item) {
  if (item.equipmentGroup) return item.equipmentGroup;
  const text = normalize(item.name || '');
  return /ravito|ravitail|eau|boisson|gobelet/.test(text) ? 'Ravitaillement' : /balai|coureur|balis|flamme|banderole|jalon|piquet|parcours/.test(text) ? 'Parcours' : /gilet|panneau|interdit|radio|sifflet|commissaire/.test(text) ? 'Commissaire' : 'Sur site';
}
export const assignmentHours = assignment => assignment.start && assignment.end ? `${assignment.start}–${assignment.end}` : assignment.scheduleLabel || 'Horaire à préciser';
export const nameOf = (state, key, id) => label(state[key]?.find(item => item.id === id));
export function volunteerInEdition(state, volunteer, editionId) {
  if (volunteer.organizationMember) return true;
  if (Array.isArray(volunteer.editionIds)) return volunteer.editionIds.includes(editionId);
  const editions = state.assignments.filter(item => item.volunteerId === volunteer.id).map(item => item.editionId);
  return !editions.length || editions.includes(editionId);
}

export function aidTeam(state, editionId, item) {
  if (!item.postId) return '';
  const people = scoped(state, 'assignments', editionId)
    .filter(a => a.postId === item.postId)
    .map(a => nameOf(state, 'volunteers', a.volunteerId));
  return [...new Set(people)].join(', ');
}

export function schedulingWarnings(state, assignment) {
  const [start, end] = interval(assignment);
  if (!assignment.volunteerId || !(end > start)) return [];
  const day = date => date.split('-').reverse().join('/');
  return conflicts(state, assignment).map(other => {
    const [from, to] = interval(other);
    const minutes = (Math.min(end, to) - Math.max(start, from)) / 60000;
    const post = state.posts.find(item => item.id === other.postId);
    const overnight = other.endDate && other.endDate !== other.date;
    const hours = day(other.date) + ' à ' + other.start + ' – ' + (overnight ? day(other.endDate) + ' à ' : '') + other.end;
    return minutes + ' min de chevauchement avec ' + (post?.name || 'un autre poste') + ' · ' + hours;
  });
}
