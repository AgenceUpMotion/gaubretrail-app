import { pictograms } from '../map/pictograms.mjs';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { POST_MARKER_HEIGHT, POST_MARKER_WIDTH, POST_STATUS } from '../map/post-markers.mjs';

const root = process.cwd();
const publicDirectory = join(root, 'public');

function prepareDirectory(...parts) {
  const directory = join(publicDirectory, ...parts);
  mkdirSync(directory, { recursive: true });
  if (!lstatSync(directory).isDirectory()) throw Error(`Répertoire public invalide : ${directory}`);
  return directory;
}

function removeGeneratedFile(directory, name) {
  const path = join(directory, name);
  if (existsSync(path)) unlinkSync(path);
}

const publicRoot = prepareDirectory();
const assets = prepareDirectory('assets');
const data = prepareDirectory('data');
const workers = ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs'];
const images = ['kelpost.svg', 'logo-gaubretrail.svg', 'mascotte-trail.webp', 'trail.svg', 'kelpost-favicon.svg', 'kelpost-logo.svg', 'kelpost-logo-sombre.svg'];
const markers = [...pictograms.map(([name]) => name + '.svg'), 'kilometre-dynamique.svg', 'panneau-terrain.svg', 'debroussaillage.svg'];
const markerDirectory=prepareDirectory('assets','kelpost-map');
const postMarkers = Object.entries(POST_STATUS).map(([status, badge]) => [`post-${status}.svg`, badge]);

for (const name of ['organization.json', 'public.json', 'sites.geojson']) removeGeneratedFile(data, name);
removeGeneratedFile(assets, 'plan-gaubretrail-2026.jpg');
const legacyRoutes = join(data, 'routes');
if (existsSync(legacyRoutes)) {
  if (!lstatSync(legacyRoutes).isDirectory()) throw Error('Ancien répertoire des traces invalide.');
  for (const name of readdirSync(legacyRoutes).filter(name => /^\d+\.geojson$/.test(name))) removeGeneratedFile(legacyRoutes, name);
  rmdirSync(legacyRoutes);
}

for (const [directory, allowed] of [[publicRoot, ['assets', 'data', 'volunteer-sw.js', ...workers]], [assets, [...images,'kelpost-map']], [markerDirectory,[...markers, ...postMarkers.map(([file]) => file)]], [data, ['forms.json']]]) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!allowed.includes(entry.name) || entry.isSymbolicLink()) throw Error(`Ressource non approuvée dans public : ${entry.name}`);
  }
}

for (const file of images) if (existsSync(join(root, 'assets', file))) copyFileSync(join(root, 'assets', file), join(assets, file));
for (const file of markers) copyFileSync(join(root,'assets','kelpost-map',file),join(markerDirectory,file));
const volunteerMarker = readFileSync(join(root, 'assets', 'kelpost-map', 'benevole.svg'), 'utf8').trim()
  .replace(/^<svg[^>]*>|<\/svg>$/g, '');
for (const [file, { color, symbol }] of postMarkers) {
  // Keep the tip at the horizontal center and the badge legible over the vest.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${POST_MARKER_WIDTH}" height="${POST_MARKER_HEIGHT}" viewBox="0 0 ${POST_MARKER_WIDTH} ${POST_MARKER_HEIGHT}">
  <g transform="translate(10 0)">${volunteerMarker}</g>
  <rect x="46" y="3" width="36" height="24" rx="8" fill="${color}" stroke="#151515" stroke-width="2.5"/>
  <text x="64" y="20.5" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold" text-anchor="middle">${symbol}</text>
</svg>`;
  writeFileSync(join(markerDirectory, file), svg);
}
copyFileSync(join(root, 'data', 'forms.json'), join(data, 'forms.json'));
for (const file of workers) copyFileSync(join(root, 'node_modules', 'maplibre-gl', 'dist', file), join(publicRoot, file));

copyFileSync(join(root,'assets','volunteer-sw.js'),join(publicRoot,'volunteer-sw.js'));
console.log('Ressources Kelpost synchronisées pour Next.js.');
