export function currentAssociation() {
  const params = new URLSearchParams(globalThis.location?.search);
  if (!params.has('association')) return '';
  const slug = params.get('association');
  if (params.getAll('association').length !== 1 || !/^[a-z][a-z0-9-]{1,39}[a-z0-9]$/.test(slug))
    throw Error('Identifiant d’association invalide.');
  return slug;
}

export function associationPath(path, slug = currentAssociation()) {
  if (!slug) return path;
  const [base, hash] = path.split('#');
  return base + (base.includes('?') ? '&' : '?') + 'association=' + encodeURIComponent(slug) + (hash ? '#' + hash : '');
}

export function editionKey() {
  const slug = currentAssociation();
  return 'gaubretrail-edition' + (slug ? ':' + slug : '');
}
