import { osmTileTemplate } from './base-style.mjs';

const zoom = 16;
const tileSize = 256;
const width = 432;
const height = 144;
const maxLatitude = 85.05112878;

export function postPreviewTiles({ lng, lat }) {
  const tileCount = 2 ** zoom;
  const worldSize = tileCount * tileSize;
  const latitude = Math.max(-maxLatitude, Math.min(maxLatitude, lat)) * Math.PI / 180;
  const left = (lng + 180) / 360 * worldSize - width / 2;
  const top = (1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2 * worldSize - height / 2;
  const tiles = [];

  for (let y = Math.max(0, Math.floor(top / tileSize)); y < Math.min(tileCount, Math.ceil((top + height) / tileSize)); y++) {
    for (let x = Math.floor(left / tileSize); x < Math.ceil((left + width) / tileSize); x++) {
      const wrappedX = (x + tileCount) % tileCount;
      tiles.push({
        url: osmTileTemplate.replace('{z}', zoom).replace('{x}', wrappedX).replace('{y}', y),
        left: (x * tileSize - left) / width * 100,
        top: (y * tileSize - top) / height * 100,
      });
    }
  }
  return tiles;
}
