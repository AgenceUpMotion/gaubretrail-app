import { coordinates } from '../domain.js';

export const POST_STATUS = {
  complete: { label: 'Complet', symbol: 'OK', color: '#91e0c3' },
  needs_people: { label: 'À renforcer', symbol: '+', color: '#fff1ad' },
  empty: { label: 'À affecter', symbol: '0', color: '#fa65a5' },
  review: { label: 'À vérifier', symbol: '!', color: '#f8dddd' },
};

export const POST_MARKER_WIDTH = 84;
export const POST_MARKER_HEIGHT = 76;
export const postMarkerId = status => `kelpost-post-${status}`;
export const postMarkerUrl = status => `/assets/kelpost-map/post-${status}.svg`;

export function postStatus(record, { assigned, required, status }) {
  if (!coordinates(record) || status === 'Horaires à préciser') return 'review';
  if (assigned >= required) return 'complete';
  return assigned > 0 ? 'needs_people' : 'empty';
}
