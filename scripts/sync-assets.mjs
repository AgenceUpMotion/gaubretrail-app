import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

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
const markers = ['arrivee','balisage','barriere','benevole','camera','danger','depart','incident','kilometre','kilometre-dynamique','parking','pc','ravito','secours','wc'].map(name=>name+'.svg');
const markerDirectory=prepareDirectory('assets','kelpost-map');

for (const name of ['organization.json', 'public.json', 'sites.geojson']) removeGeneratedFile(data, name);
removeGeneratedFile(assets, 'plan-gaubretrail-2026.jpg');
const legacyRoutes = join(data, 'routes');
if (existsSync(legacyRoutes)) {
  if (!lstatSync(legacyRoutes).isDirectory()) throw Error('Ancien répertoire des traces invalide.');
  for (const name of readdirSync(legacyRoutes).filter(name => /^\d+\.geojson$/.test(name))) removeGeneratedFile(legacyRoutes, name);
  rmdirSync(legacyRoutes);
}

for (const [directory, allowed] of [[publicRoot, ['assets', 'data', ...workers]], [assets, [...images,'kelpost-map']], [markerDirectory,markers], [data, ['forms.json']]]) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!allowed.includes(entry.name) || entry.isSymbolicLink()) throw Error(`Ressource non approuvée dans public : ${entry.name}`);
  }
}

for (const file of images) if (existsSync(join(root, 'assets', file))) copyFileSync(join(root, 'assets', file), join(assets, file));
for (const file of markers) copyFileSync(join(root,'assets','kelpost-map',file),join(markerDirectory,file));
copyFileSync(join(root, 'data', 'forms.json'), join(data, 'forms.json'));
for (const file of workers) copyFileSync(join(root, 'node_modules', 'maplibre-gl', 'dist', file), join(publicRoot, file));

console.log('Ressources Kelpost synchronisées pour Next.js.');
