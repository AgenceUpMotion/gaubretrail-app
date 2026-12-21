export const isPhotographer = (provider, type) =>
  /photo/i.test(`${provider.typeId || ''} ${type?.name || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));

export function photographerActive(provider, editionId) {
  const details = provider.editionDetails?.[editionId];
  return details?.active ?? Boolean(details?.mapPoints?.length);
}

export function photographerPoints(provider, editionId) {
  return provider.editionDetails?.[editionId]?.mapPoints || [];
}

export function setPhotoLocations(provider, editionId, mapPoints, active) {
  provider.editionDetails = {
    ...provider.editionDetails,
    [editionId]: { ...provider.editionDetails?.[editionId], mapPoints, active },
  };
}

// Before locations were scoped, the shared coordinates belonged to Hiver #3.
// Never infer their edition from the viewer's current selection.
export function migratePhotoLocations(state) {
  if (!state.providers?.some(p => p.mapPoints?.length || Number.isFinite(p.lat))) return state;
  const matches = state.editions.filter(e => /^hiver\s*#\s*3$/i.test(String(e.name).trim()));
  if (matches.length !== 1) return state;
  const editionId = matches[0].id;
  const types = new Map(state.providerTypes.map(type => [type.id, type]));
  const providers = state.providers.map(provider => {
    if (!isPhotographer(provider, types.get(provider.typeId))) return provider;
    const { mapPoints, lat, lng, ...contact } = provider;
    const legacy = mapPoints?.length ? mapPoints : Number.isFinite(lat) && Number.isFinite(lng) ? [{ lat, lng }] : [];
    if (!legacy.length) return provider;
    const saved = photographerPoints(provider, editionId);
    const points = [...saved, ...legacy.filter(point => !saved.some(p => p.lat === point.lat && p.lng === point.lng))];
    setPhotoLocations(contact, editionId, points, provider.editionDetails?.[editionId]?.active ?? true);
    return contact;
  });
  return providers.some((p, index) => p !== state.providers[index]) ? { ...state, providers } : state;
}
