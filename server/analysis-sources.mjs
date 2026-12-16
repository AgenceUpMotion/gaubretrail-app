import { readFile, stat } from 'node:fs/promises';
import { normalize } from '../domain.js';
import { privateResourcePath } from './geometry.mjs';
import { traceSegments } from '../map/kilometers.mjs';

const cache = new Map();
let nextRequest = 0;
const maxBytes = 12 * 1024 * 1024;

function cached(key, load) {
  const prior = cache.get(key);
  if (prior?.until > Date.now()) return prior.value;
  if (cache.size >= 8) cache.delete(cache.keys().next().value);
  const entry = { until: Date.now() + 6 * 3600000 };
  entry.value = load().catch(error => {
    entry.until = Date.now() + 60000;
    throw error;
  });
  cache.set(key, entry);
  return entry.value;
}

// One coarse envelope for the entire selection. No vertices, names, ids or timings.
export function envelope(routes) {
  let s = 90, n = -90, w = 180, e = -180;
  for (const { segments } of routes) for (const line of segments) for (const [x,y] of line) {
    s = Math.min(s,y); n = Math.max(n,y); w = Math.min(w,x); e = Math.max(e,x);
  }
  const floor = x => Math.floor((x - .002) * 20) / 20;
  const ceil = x => -floor(-x);
  return [floor(s),floor(w),ceil(n),ceil(e)];
}

async function overpass(box, request) {
  if (Date.now() < nextRequest) throw Error('Limite de requêtes OSM atteinte.');
  nextRequest = Date.now() + 5000;
  const query = '[out:json][timeout:12][bbox:' + box.join(',') + '];(way[highway];way[waterway~"^(river|stream|canal|ditch)$"];node[tourism=viewpoint];);out geom;';
  const response = await request('https://overpass-api.de/api/interpreter', {
    method: 'POST', body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(16000),
    headers: { 'User-Agent': 'Kelpost/1.0 (route analysis)' }, redirect: 'error', cache: 'no-store',
  });
  if (!response.ok) throw Error('Overpass indisponible.');
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw Error('Réponse OSM trop volumineuse.');
    chunks.push(chunk);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!Array.isArray(data.elements) || data.remark) throw Error('Réponse OSM incomplète.');
  return data.elements.map(item => ({
    tags: item.tags || {}, source: 'OpenStreetMap · ' + item.type + '/' + item.id,
    coords: (item.geometry || [item]).map(p => [p?.lon,p?.lat]),
  }));
}

async function ign(path) {
  if ((await stat(path)).size > maxBytes) throw Error('Extrait IGN trop volumineux.');
  const data = JSON.parse(await readFile(/* turbopackIgnore: true */ path, 'utf8'));
  return data.features.flatMap(feature => {
    const p = Object.fromEntries(Object.entries(feature.properties || {}).map(([k,v]) => [normalize(k), v]));
    const nature = normalize(p.nature);
    const tags = {
      highway: /sentier|chemin|escalier/.test(nature) ? 'path' : 'road',
      layer: p.position_par_rapport_au_sol ?? p.pos_sol ?? 0,
      ref: p.cpx_numero || p.numero || '', classification: p.cpx_classement_administratif || '',
    };
    return traceSegments(feature).map(coords => ({ coords, tags, source: 'IGN BD TOPO · ' + (p.cleabs || p.id || 'Tronçon de route') }));
  });
}

export async function geography(routes, useOsm, env, request = fetch) {
  const ways = [], warnings = [], sources = [];
  if (useOsm && env.KELPOST_OVERPASS !== '0') {
    const box = envelope(routes);
    const [s,w,n,e] = box;
    if (n-s > .45 || e-w > .55 || (n-s)*(e-w) > .09 || s < -90 || n > 90 || w < -180 || e > 180) {
      warnings.push('Zone trop étendue pour Overpass. Analysez moins de parcours à la fois.');
    } else {
      try {
        const osm = await cached('osm:' + box.join(','), () => overpass(box, request));
        for (const way of osm) ways.push(way);
        sources.push('OpenStreetMap');
      } catch {
        warnings.push('Données OpenStreetMap indisponibles ou incomplètes. Réessayez dans quelques minutes.');
      }
    }
  } else warnings.push('OpenStreetMap désactivé pour cette analyse.');
  if (env.KELPOST_BDTOPO === '1') {
    try {
      const path = privateResourcePath(env, 'bdtopo-routes.geojson');
      for (const way of await cached('ign:' + path, () => ign(path))) ways.push(way);
      sources.push('IGN BD TOPO');
    } catch { warnings.push('Extrait routier IGN BD TOPO indisponible.'); }
  }
  if (!sources.length) warnings.push('Traces seules. Les routes et cours d’eau ne sont pas vérifiés.');
  return { ways, warnings, sources };
}
