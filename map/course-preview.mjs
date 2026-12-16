import { osmTileTemplate } from './base-style.mjs';
import { traceSegments } from './kilometers.mjs';

const tileSize = 256;
const maxLatitude = 85.05112878;
const width = 640;
const height = 125;

export function coursePreview(trace) {
  const segments = traceSegments(trace)
    .map(segment => segment.filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat)))
    .filter(segment => segment.length >= 2);
  if (!segments.length) return null;

  const origin = segments[0][0][0];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const projected = segments.map(segment => segment.map(([lng, lat]) => {
    const longitude = origin + ((((lng - origin + 180) % 360) + 360) % 360 - 180);
    const latitude = Math.max(-maxLatitude, Math.min(maxLatitude, lat)) * Math.PI / 180;
    const x = (longitude + 180) / 360;
    const y = (1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    return [x, y];
  }));
  const scale = Math.min(440 / (maxX - minX), 91 / (maxY - minY), tileSize * 2 ** 17);
  const zoom = Math.max(0, Math.floor(Math.log2(scale / tileSize)));
  const tileCount = 2 ** zoom;
  const tileSpan = scale / tileCount;
  const left = (minX + maxX) / 2 * scale - width / 2;
  const top = (minY + maxY) / 2 * scale - height / 2;
  const tiles = [];

  for (let y = Math.max(0, Math.floor(top / tileSpan)); y < Math.min(tileCount, Math.ceil((top + height) / tileSpan)); y++) {
    for (let x = Math.floor(left / tileSpan); x < Math.ceil((left + width) / tileSpan); x++) {
      const wrappedX = (x % tileCount + tileCount) % tileCount;
      tiles.push({
        url: osmTileTemplate.replace('{z}', zoom).replace('{x}', wrappedX).replace('{y}', y),
        left: (x * tileSpan - left) / width * 100,
        top: (y * tileSpan - top) / height * 100,
        width: tileSpan / width * 100,
        height: tileSpan / height * 100,
      });
    }
  }

  const paths = projected.map(segment => {
    const step = Math.max(1, Math.ceil(segment.length / 900));
    return segment.filter((_, index) => index % step === 0 || index === segment.length - 1)
      .map(([x, y]) => `${(x * scale - left).toFixed(2)},${(y * scale - top).toFixed(2)}`)
      .join(' ');
  });
  return { width, height, tiles, paths };
}
