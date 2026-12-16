import { readFile, stat } from 'node:fs/promises';
import { normalize } from '../domain.js';
import { privateResourcePath } from './geometry.mjs';
import { traceSegments } from '../map/kilometers.mjs';

const cache = new Map();
const nextRequest = new Map();
const maxBytes = 12 * 1024 * 1024;
const headers = { 'User-Agent': 'Kelpost/1.0 (route analysis)' };

function throttle(provider) {
  if (Date.now() < nextRequest.get(provider)) throw Error('Limite de requêtes atteinte.');
  nextRequest.set(provider, Date.now()+5000);
}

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

async function boundedJson(response) {
  if (!response.ok) throw Error('Source indisponible.');
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw Error('Réponse trop volumineuse.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function overpass(box, request) {
  throttle('osm');
  const query = '[out:json][timeout:8][bbox:' + box.join(',') + '];(way[highway];way[waterway~"^(river|stream|canal|ditch)$"];node[tourism=viewpoint];node[highway=mini_roundabout];);out geom;';
  const data = await boundedJson(await request('https://overpass-api.de/api/interpreter', {
    method: 'POST', body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(10000),
    headers, redirect: 'error', cache: 'no-store',
  }));
  if (!Array.isArray(data.elements) || data.remark) throw Error('Réponse OSM incomplète.');
  const ways=data.elements.map(item => ({
    tags: item.tags || {}, source: 'OpenStreetMap · ' + item.type + '/' + item.id,
    coords: (item.geometry || [item]).map(p => [p?.lon,p?.lat]),
  }));
  if (!ways.some(w=>w.tags.highway && w.coords.length>1)) throw Error('Voirie absente.');
  return ways;
}

function ignWays(data) {
  return data.features.flatMap(feature => {
    const p = Object.fromEntries(Object.entries(feature.properties || {}).map(([k,v]) => [normalize(k), v]));
    const nature = normalize(p.nature);
    if (p.fictif===true || (p.etat_de_l_objet && normalize(p.etat_de_l_objet)!=='en service')) return [];
    const tags = {
      highway: /sentier|chemin|escalier/.test(nature) ? 'path' : 'road',
      junction: /rond.point|giratoire/.test(nature) ? 'roundabout' : '',
      name: p.nom_voie_ban_gauche || p.nom_voie_ban_droite || p.nom_collaboratif_gauche || '',
      access: p.prive===true ? 'private' : '',
      layer: p.position_par_rapport_au_sol ?? p.pos_sol ?? 0,
      ref: p.cpx_numero || p.numero || '', classification: p.cpx_classement_administratif || '',
    };
    return traceSegments(feature).map(coords => ({ coords, tags, source: 'IGN BD TOPO · ' + (p.cleabs || p.id || 'Tronçon de route') }));
  });
}

async function ign(path) {
  if ((await stat(path)).size > maxBytes) throw Error('Extrait IGN trop volumineux.');
  return ignWays(JSON.parse(await readFile(/* turbopackIgnore: true */ path, 'utf8')));
}

async function ignOnline(box,request) {
  throttle('ign');
  // WFS 2.0 expects latitude first in the bounding box. GeoJSON returns lon,lat.
  const query=new URLSearchParams({
    SERVICE:'WFS', VERSION:'2.0.0', REQUEST:'GetFeature', TYPENAMES:'BDTOPO_V3:troncon_de_route',
    BBOX:box.join(',')+',urn:ogc:def:crs:EPSG::4326', SRSNAME:'EPSG:4326', OUTPUTFORMAT:'application/json', COUNT:'5000',
    PROPERTYNAME:'geometrie,cleabs,nature,position_par_rapport_au_sol,cpx_numero,cpx_classement_administratif,nom_voie_ban_gauche,nom_voie_ban_droite,nom_collaboratif_gauche,prive,fictif,etat_de_l_objet',
  });
  const data=await boundedJson(await request('https://data.geopf.fr/wfs?'+query,{
    headers, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(12000),
  }));
  const total=Number(data.numberMatched ?? data.totalFeatures);
  if (!data.features?.length || total>data.features.length || (!Number.isFinite(total) && data.features.length>=5000))
    throw Error('Extrait IGN vide ou incomplet.');
  const ways=ignWays(data);
  if (!ways.length) throw Error('Aucune voie disponible.');
  return ways;
}

export async function geography(routes, mode, env, request = fetch) {
  const ways = [], warnings = [], sources = [];
  const useOsm=mode===true || mode==='auto';
  let fallbackBox;
  if ((useOsm || mode==='ign') && env.KELPOST_OVERPASS !== '0') {
    const box = envelope(routes);
    const [s,w,n,e] = box;
    if (n-s > .45 || e-w > .55 || (n-s)*(e-w) > .09 || s < -90 || n > 90 || w < -180 || e > 180) {
      warnings.push('Zone trop étendue pour la voirie en ligne. Analysez moins de parcours à la fois.');
    } else {
      if (s>=41 && n<=51.3 && w>=-5.3 && e<=9.7 && env.KELPOST_IGN_WFS!=='0') fallbackBox=box;
      if (useOsm) {
        try {
          const osm = await cached('osm:' + box.join(','), () => overpass(box, request));
          for (const way of osm) ways.push(way);
          sources.push('OpenStreetMap');
        } catch (error) {
          warnings.push(error.name==='TimeoutError'?'Délai de réponse OpenStreetMap dépassé.':'Données OpenStreetMap indisponibles ou incomplètes.');
        }
      } else if (!fallbackBox) warnings.push('Voirie IGN en ligne désactivée ou hors zone.');
    }
  } else warnings.push('Voirie en ligne désactivée pour cette analyse.');
  if (env.KELPOST_BDTOPO === '1') {
    try {
      const path = privateResourcePath(env, 'bdtopo-routes.geojson');
      const local=await cached('ign:' + path, () => ign(path));
      if (!local.length) throw Error('Extrait vide.');
      for (const way of local) ways.push(way);
      sources.push('IGN BD TOPO');
    } catch { warnings.push('Extrait routier IGN BD TOPO indisponible.'); }
  }
  if (fallbackBox && !sources.length) {
    try {
      const roads=await cached('ign-wfs:'+fallbackBox.join(','),()=>ignOnline(fallbackBox,request));
      for (const road of roads) ways.push(road);
      sources.push('IGN BD TOPO');
    } catch {
      warnings.push('Voirie IGN indisponible ou incomplète. Réessayez avec moins de parcours.');
    }
  }
  if (sources.length && !sources.includes('OpenStreetMap')) warnings.push('Voirie IGN utilisée. Les cours d’eau et points de vue ne sont pas vérifiés.');
  if (!sources.length) warnings.push('Traces seules. Les routes et cours d’eau ne sont pas vérifiés.');
  return { ways, warnings, sources };
}
