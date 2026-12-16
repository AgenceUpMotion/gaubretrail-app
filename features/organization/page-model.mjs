import { label, normalize } from '../../domain.js';

export const globalCollections = ['editions', 'volunteers', 'owners', 'equipmentTypes', 'equipment', 'providerTypes', 'providers'];
export const postTypes = ['Commissaire', 'Barman', 'Retrait des puces', 'Retrait des dossards', 'Installation', 'Ravitaillement', 'Surveillance', 'Logistique', 'Animation', 'Photographie'];
export const equipmentGroups = ['Sur site', 'Commissaire', 'Parcours', 'Ravitaillement'];
export const ownerFields = {
  landRole: ['Statut', { owner: 'Propriétaire', operator: 'Exploitant' }, 'owner'],
  agreementStatus: ['Accord', { to_contact: 'À contacter', pending: 'En attente de retour', approved: 'Validé' }, 'to_contact'],
  thankedStatus: ['Remerciement', { todo: 'À faire', done: 'Fait' }, 'todo'],
};
export function inferPostType(post) {
  const text = normalize(`${post?.name || ''} ${post?.description || ''}`);
  return /ravito|ravitail/.test(text) ? 'Ravitaillement' : text.includes('bar') ? 'Barman' : text.includes('dossard') ? 'Retrait des dossards' : text.includes('puce') ? 'Retrait des puces' : text.includes('install') ? 'Installation' : 'Commissaire';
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
