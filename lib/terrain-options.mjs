// Missing keys keep the map available for events created before these settings.
export const terrainOptions = [
  { key: 'relief', label: 'Plan 2D et relief 3D', controls: ['flyFlat', 'flyRelief', 'terrainToggle'] },
  { key: 'start', label: 'Vue du départ', controls: ['flySite'] },
  { key: 'satellite', label: 'Vue satellite', controls: ['satelliteToggle'] },
  { key: 'village', label: 'Plan du village', controls: ['eventToggle'], local: true },
  { key: 'board', label: 'Maquette des parcours', controls: ['courseBoard'], local: true, needsRelief: true },
  { key: 'flight', label: 'Survol du parcours', controls: ['flyOpen'], needsRelief: true },
  { key: 'scale', label: 'Échelle verticale', controls: ['reliefScale'], needsRelief: true },
  { key: 'quality', label: 'Qualité du relief', controls: ['reliefQuality'], local: true, needsRelief: true },
  { key: 'trees', label: 'Arbres 3D', controls: ['treesToggle'], local: true, needsRelief: true },
  { key: 'buildings', label: 'Bâtiments 3D', controls: ['buildingsToggle'], needsRelief: true },
];

export const terrainKeys = ['enabled', ...terrainOptions.map(option => option.key)];
