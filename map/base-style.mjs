export const osmTileTemplate = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const fallback = {
  version: 8,
  sources: {
    'openstreetmap-raster': {
      type: 'raster',
      tiles: [osmTileTemplate],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    { id: 'fallback-background', type: 'background', paint: { 'background-color': '#dfe9d7' } },
    { id: 'openstreetmap-raster', type: 'raster', source: 'openstreetmap-raster', paint: { 'raster-opacity': 0.92 } },
  ],
};

export async function loadBaseStyle() {
  try {
    const response = await fetch('https://tiles.openfreemap.org/styles/liberty', { signal: AbortSignal.timeout(6000), cache: 'no-store' });
    if (!response.ok) throw Error(`OpenFreeMap indisponible (${response.status})`);
    return await response.json();
  } catch (error) {
    console.warn('OpenFreeMap indisponible, utilisation du fond de secours.', error);
    return structuredClone(fallback);
  }
}
