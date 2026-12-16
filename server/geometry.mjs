import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { HttpError } from './errors.mjs';

const legacySource = /^\.\/data\/routes\/(\d+\.geojson)$/;
const inside = (directory, path) => {
  const difference = relative(directory, path);
  return difference !== '..' && !difference.startsWith('..' + sep) && !isAbsolute(difference);
};

export function privateResourcePath(env, ...segments) {
  try {
    const root = resolve(/* turbopackIgnore: true */ env.GAUBRE_GEOMETRY_DIRECTORY || '.storage/geometry');
    const directory = realpathSync(/* turbopackIgnore: true */ root);
    const publicRoot = resolve('public');
    let publicDirectory = publicRoot;
    try { publicDirectory = realpathSync(publicRoot); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const path = realpathSync(resolve(/* turbopackIgnore: true */ directory, ...segments));
    if (!inside(directory, path) || inside(publicRoot, root) || inside(publicDirectory, path)) {
      throw new HttpError(503, 'Le répertoire des ressources géographiques doit rester privé.');
    }
    return path;
  } catch (error) {
    if (error.code === 'ENOENT') throw new HttpError(404, 'Ressource géographique indisponible.');
    throw error;
  }
}

async function privateFile(env, ...segments) {
  const path = privateResourcePath(env, ...segments);
  return readFile(/* turbopackIgnore: true */ path);
}

export async function courseTrace(course, { allowLegacy, env }) {
  if (course?.geojson) return course.geojson;
  const filename = legacySource.exec(course?.source)?.[1];
  if (!allowLegacy || !filename) throw new HttpError(404, 'Trace indisponible pour ce parcours.');
  return JSON.parse(await privateFile(env, 'routes', filename));
}

export function organizerMapAsset(asset, env) {
  if (asset === 'site-context') return privateFile(env, 'sites.geojson');
  if (asset === 'arrival-plan') return privateFile(env, 'plan-gaubretrail-2026.jpg');
  throw new HttpError(404, 'Ressource cartographique indisponible.');
}
