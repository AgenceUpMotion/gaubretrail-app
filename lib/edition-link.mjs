import { associationPath } from './association.mjs';

export function editionPath(edition) {
  return associationPath('/?edition=' + encodeURIComponent(edition.publicSlug || edition.id));
}
