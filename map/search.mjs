import { coordinates, label, normalize, scoped } from '../domain.js';
import { isMissionAssignment } from '../lib/participation.mjs';
import { editionParcels } from '../lib/parcels.mjs';

const words = (value) => normalize(value).match(/[\p{L}\p{N}]+/gu) || [];

export const isPhotographer = (provider, type) => normalize(`${provider.typeId || ''} ${type?.name || ''}`).includes('photo');

export function photographerPoints(provider) {
  return (provider.mapPoints?.length ? provider.mapPoints : [provider]).filter(coordinates);
}

export function parcelPositions(parcel) {
  const { type, coordinates: points } = parcel.geometry || {};
  return (type === 'Polygon' ? points.flat(1) : type === 'MultiPolygon' ? points.flat(2) : [])
    .filter(([lng, lat]) => coordinates({ lng, lat }));
}

export function mapSearch(state, editionId, query) {
  const terms = words(query);
  if (!terms.length) return [];
  const fullQuery = terms.join(' ');
  const results = [];
  const add = (result, ...keywords) => {
    const title = words(result.title).join(' ');
    const searchable = words([result.title, result.description, ...keywords].join(' '));
    if (!terms.every((term) => searchable.some((word) => term.length === 1 ? word === term : word.includes(term)))) return;
    const rank = title === fullQuery || keywords.includes(fullQuery) ? 0 : title.startsWith(fullQuery) ? 1 : 2;
    results.push({ ...result, rank });
  };

  const posts = scoped(state, 'posts', editionId);
  const byPost = new Map(posts.map((post) => [post.id, post]));
  const volunteers = new Map(state.volunteers.map((volunteer) => [volunteer.id, volunteer]));
  const volunteerPosts = new Map();
  for (const assignment of scoped(state, 'assignments', editionId)) {
    if (!isMissionAssignment(assignment)) continue;
    const { volunteerId, postId } = assignment;
    const volunteer = volunteers.get(volunteerId), post = byPost.get(postId);
    if (!volunteer || !post) continue;
    const id = `volunteer:${volunteerId}:${postId}`;
    if (!volunteerPosts.has(id)) volunteerPosts.set(id, { volunteer, post, assignments: [] });
    volunteerPosts.get(id).assignments.push(assignment);
  }
  const caption = (type, item) => [type, item.number].filter(Boolean).join(' ');
  const position = (item) => coordinates(item) ? '' : ' · Sans position';
  for (const [id, { volunteer, post, assignments }] of volunteerPosts) {
    add({ id, key: 'posts', icon: 'users', title: label(volunteer), item: post, volunteer, assignments,
      description: ['Bénévole', caption('Poste', post), post.name].filter(Boolean).join(' · ') + position(post),
      disabled: !coordinates(post) }, volunteer.firstName, volunteer.lastName);
  }
  for (const [key, items, type, aliases] of [
    ['posts', posts, 'Poste', ''],
    ['aidStations', scoped(state, 'aidStations', editionId), 'Ravitaillement', 'ravito'],
  ]) {
    for (const item of items) {
      add({ id: `${key}:${item.id}`, key, icon: 'pin', title: item.name || caption(type, item), item,
        description: caption(type, item) + position(item), disabled: !coordinates(item) }, normalize(item.number), item.type, aliases);
    }
  }
  const providerTypes = new Map(state.providerTypes.map((type) => [type.id, type]));
  for (const item of state.providers.filter((provider) => isPhotographer(provider, providerTypes.get(provider.typeId)))) {
    const points = photographerPoints(item);
    const detail = points.length ? `${points.length} emplacement${points.length > 1 ? 's' : ''}` : 'Sans position';
    add({ id: `providers:${item.id}`, key: 'providers', icon: 'pin', title: label(item), item, points, detail,
      description: `Photographe · ${detail}`,
      disabled: !points.length }, item.name, item.company, item.contact, item.firstName, item.lastName, ...points.map((point) => point.name));
  }
  const byOwner = new Map();
  for (const parcel of editionParcels(state, editionId)) {
    if (!byOwner.has(parcel.ownerId)) byOwner.set(parcel.ownerId, []);
    byOwner.get(parcel.ownerId).push(parcel);
  }
  for (const item of state.owners) {
    const parcels = byOwner.get(item.id) || [];
    const points = parcels.flatMap(parcelPositions);
    const detail = parcels.length ? `${parcels.length} parcelle${parcels.length > 1 ? 's' : ''}` : 'Aucune parcelle sur cette édition';
    add({ id: `owners:${item.id}`, key: 'owners', icon: 'map', title: label(item), item, points, detail,
      description: `Propriétaire · ${detail}`,
      disabled: !points.length }, item.name, item.company, item.firstName, item.lastName, ...parcels.flatMap((parcel) => [parcel.name, parcel.cadastralId]));
  }
  return results.sort((a, b) => a.rank - b.rank || Number(a.disabled) - Number(b.disabled) || a.title.localeCompare(b.title, 'fr'));
}
