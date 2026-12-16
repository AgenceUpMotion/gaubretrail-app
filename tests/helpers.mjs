import { readFileSync } from 'node:fs';
export const seedState = () => JSON.parse(readFileSync(new URL('../data/organization.json', import.meta.url), 'utf8'));

export const testTrace = () => ({ type: 'FeatureCollection', features: [{
  type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[1.01, 45.01, 100], [1.02, 45.02, 150]] },
}] });
