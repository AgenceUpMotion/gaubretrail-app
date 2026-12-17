import { normalize } from '../domain.js';
import { POST_MARKER_HEIGHT, POST_MARKER_WIDTH, POST_STATUS, postMarkerId, postMarkerUrl, postStatus } from './post-markers.mjs';
import { pictograms } from './pictograms.mjs';

const markerNames = pictograms.map(([name]) => name);
const markerLabels = new Map(pictograms.map(([name, label]) => [normalize(label), name]));
const iconId=name=>'kelpost-'+name;
const markerUrl=name=>`/assets/kelpost-map/${name}.svg`;

function pointMarker(kind){
  const name=normalize(kind).trim();
  if (markerLabels.has(name)) return markerLabels.get(name);
  if (markerNames.includes(name)) return name;
  if(name.includes('arrive'))return 'arrivee';
  if(name.includes('depart'))return 'depart';
  if(name.includes('barriere'))return 'barriere';
  if(name.includes('parking'))return 'parking';
  if(name.includes('toilette')||name.startsWith('wc'))return 'wc';
  if(name.includes('secours'))return 'secours';
  if(name.includes('photo'))return 'camera';
  if(name.includes('ravita'))return 'ravito';
  if(name.includes('pc course'))return 'pc';
  if(name.includes('incident'))return 'incident';
  if(name.includes('danger'))return 'danger';
  if(name.includes('balis')||name.includes('panneau'))return 'balisage';
  return 'benevole';
}

const pointFeature = (record, type, properties = {}) => ({
  type: 'Feature',
  properties: { id: record.id, type, name: record.name || record.company || '', ...properties },
  geometry: { type: 'Point', coordinates: [record.lng, record.lat] },
});

export function operationalFeatureCollections({ posts = [], aidStations = [], photographers = [], points = [] }) {
  return {
    posts: {
      type: 'FeatureCollection',
      features: posts.map(({ record, ...coverage }) => {
        const status = postStatus(record, coverage);
        return pointFeature(record, 'volunteer_post', {
          code: String(record.number || ''), status, marker: postMarkerId(status), assigned: coverage.assigned, required: coverage.required,
        });
      }),
    },
    aidStations: { type: 'FeatureCollection', features: aidStations.map(record => pointFeature(record, 'aid_station', { code: String(record.number || '') })) },
    photographers: {
      type: 'FeatureCollection',
      features: photographers.flatMap(record => {
        const points = Array.isArray(record.mapPoints) && record.mapPoints.length ? record.mapPoints : [record];
        return points.filter(point => Number.isFinite(Number(point.lng)) && Number.isFinite(Number(point.lat))).map((point, index) => pointFeature({ ...record, ...point, id: record.id }, 'photographer', { pointId: point.id || `${record.id}-${index}` }));
      }),
    },
    points: { type: 'FeatureCollection', features: points.map(record => pointFeature(record, 'point_of_interest', { code: record.number || '', kind: record.kind || '', marker: iconId(pointMarker(record.kind)) })) },
    pointAreas: {
      type: 'FeatureCollection',
      features: points.filter(record => ['Polygon', 'MultiPolygon'].includes(record.geometry?.type)).map(record => ({
        type: 'Feature', properties: { id: record.id, type: 'point_area', name: record.name || '', kind: record.kind || '' }, geometry: record.geometry,
      })),
    },
  };
}

const addSource = (map, id, options) => {
  if (!map.getSource(id)) map.addSource(id, options);
};
const addLayer = (map, layer) => {
  if (!map.getLayer(layer.id)) map.addLayer(layer);
};

const loadingIcons=new WeakMap();

function addMarkerImage(map,id,source,width=64,height=76){
  if(!globalThis.Image || globalThis.navigator?.userAgent?.includes('jsdom') || map.hasImage?.(id))return;
  if(!loadingIcons.has(map))loadingIcons.set(map,new Set());
  const pending=loadingIcons.get(map);
  if(pending.has(id))return;
  pending.add(id);
  Promise.resolve().then(()=>typeof source==='function'?source():source).then(src=>new Promise((resolve,reject)=>{
    const image=new Image(width,height);
    image.onload=()=>resolve(image);
    image.onerror=reject;
    image.src=src;
  })).then(image=>{if(!map.hasImage?.(id))map.addImage(id,image,{pixelRatio:2});})
    .catch(()=>{}).finally(()=>pending.delete(id));
}

export function ensurePostIcon(map){
  addMarkerImage(map,iconId('benevole'),markerUrl('benevole'));
}

export function ensureOperationalLayers(map) {
  for(const name of ['depart','arrivee','camera','ravito','benevole'])addMarkerImage(map,iconId(name),markerUrl(name));
  for (const status of Object.keys(POST_STATUS)) {
    addMarkerImage(map, postMarkerId(status), postMarkerUrl(status), POST_MARKER_WIDTH, POST_MARKER_HEIGHT);
  }
  addSource(map, 'gt-posts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 54, clusterMaxZoom: 15 });
  addSource(map, 'gt-aid-stations', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  addSource(map, 'gt-photographers', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  addSource(map, 'gt-points', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  addSource(map, 'gt-point-areas', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

  addLayer(map, { id: 'gt-post-clusters', type: 'circle', source: 'gt-posts', filter: ['has', 'point_count'], maxzoom: 16, paint: { 'circle-color': '#151515', 'circle-radius': ['step', ['get', 'point_count'], 17, 10, 21, 30, 26], 'circle-stroke-color': '#fff7e8', 'circle-stroke-width': 3 } });
  addLayer(map, { id: 'gt-post-cluster-count', type: 'symbol', source: 'gt-posts', filter: ['has', 'point_count'], maxzoom: 16, layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'], 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
  const iconLayout={ 'icon-pitch-alignment':'viewport','icon-rotation-alignment':'viewport', 'icon-size': ['interpolate',['linear'],['zoom'],9,.75,15,1.25], 'icon-offset':[0,2], 'icon-anchor':'bottom', 'icon-allow-overlap':true,'icon-ignore-placement':true };
  addLayer(map, {
    id: 'gt-post-icons', type: 'symbol', source: 'gt-posts', filter: ['!', ['has', 'point_count']],
    layout: {
      ...iconLayout, 'icon-image': ['get', 'marker'],
      'text-field': ['get', 'code'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 15, 12],
      'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'], 'text-anchor': 'top', 'text-offset': [0, .35],
      'text-allow-overlap': true, 'text-ignore-placement': true, 'text-optional': true, 'icon-optional': true,
    },
    paint: { 'text-color': '#151515', 'text-halo-color': '#fff7e8', 'text-halo-width': 1.5 },
  });
  addLayer(map, { id: 'gt-aid-stations', type: 'circle', source: 'gt-aid-stations', minzoom: 9, paint: { 'circle-color': '#fff', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 10, 15, 14], 'circle-stroke-color': '#6e3ea0', 'circle-stroke-width': 3.5 } });
  addLayer(map, { id: 'gt-aid-station-icons', type: 'symbol', source: 'gt-aid-stations', minzoom: 9, layout: { ...iconLayout, 'icon-image': iconId('ravito') } });
  addLayer(map, { id: 'gt-aid-station-labels', type: 'symbol', source: 'gt-aid-stations', minzoom: 12, layout: { 'text-field': ['concat', 'R ', ['get', 'code']], 'text-size': 11, 'text-offset': [0, 1.55], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': '#6e3ea0', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
  addLayer(map, { id: 'gt-photographers', type: 'circle', source: 'gt-photographers', minzoom: 11, paint: { 'circle-color': '#6e3ea0', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 11, 15, 14], 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
  addLayer(map, { id: 'gt-photographer-icons', type: 'symbol', source: 'gt-photographers', minzoom: 11, layout: { ...iconLayout, 'icon-image': iconId('camera') } });
  addLayer(map, { id: 'gt-point-areas-fill', type: 'fill', source: 'gt-point-areas', minzoom: 9, paint: { 'fill-color': '#6e3ea0', 'fill-opacity': .14 } });
  addLayer(map, { id: 'gt-point-areas-outline', type: 'line', source: 'gt-point-areas', minzoom: 9, paint: { 'line-color': '#6e3ea0', 'line-width': 2.5, 'line-opacity': .82 } });
  addLayer(map, { id: 'gt-points', type: 'circle', source: 'gt-points', minzoom: 11, paint: { 'circle-color': '#4b5563', 'circle-radius': 6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  addLayer(map, { id: 'gt-point-icons', type: 'symbol', source: 'gt-points', minzoom: 11, layout: { ...iconLayout, 'icon-image':['get','marker'] } });
}

export function setOperationalData(map, collections) {
  const markers = new Set(collections.points?.features.map(point => point.properties.marker));
  for (const name of markerNames) {
    if (markers.has(iconId(name))) addMarkerImage(map, iconId(name), markerUrl(name));
  }
  for (const [name, data] of Object.entries(collections)) {
    const source = name === 'aidStations' ? 'aid-stations' : name === 'pointAreas' ? 'point-areas' : name;
    map.getSource(`gt-${source}`)?.setData(data);
  }
}
