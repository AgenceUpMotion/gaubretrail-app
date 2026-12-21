export function editionPath(edition) {
  return '/?edition=' + encodeURIComponent(edition.publicSlug || edition.id);
}
