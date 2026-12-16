import React, { useEffect, useRef, useState } from 'react';
import { coordinates } from '../../../domain.js';
import { loadBaseStyle } from '../../../map/base-style.mjs';
import { EmptyState } from './Primitives';

const routeColor = course => /^#[0-9a-f]{6}$/i.test(course.color) ? course.color : '#27886f';
const point = item => [item.lng, item.lat];

function routeFeatures(course, trace) {
  const features = trace?.type === 'FeatureCollection' ? trace.features : [trace];
  return features.filter(feature => feature?.geometry?.type === 'LineString')
    .map(feature => ({ ...feature, properties: { color: routeColor(course) } }));
}

function markerElement(item, key, iconName, tone, onPoint) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'kp-map-post';
  button.title = `${key === 'posts' ? 'Poste' : 'Ravitaillement'} ${item.number ?? ''} · ${item.name}`;
  button.setAttribute('aria-label', button.title);

  const icon = document.createElement('img');
  icon.src = `/assets/kelpost-map/${iconName}.svg`;
  icon.alt = '';
  button.append(icon);
  if (item.number != null) {
    const badge = document.createElement('span');
    badge.className = `kp-map-number kp-${tone}`;
    badge.textContent = item.number;
    button.append(badge);
  }
  button.addEventListener('click', () => onPoint(item, key));
  return button;
}

export default function MapContainer({ edition, courses, posts, aidStations, loadTrace, onPoint }) {
  const container = useRef(null);
  const openPoint = useRef(onPoint);
  const [status, setStatus] = useState('Chargement de la carte…');
  const [legend, setLegend] = useState([]);
  useEffect(() => { openPoint.current = onPoint; }, [onPoint]);

  useEffect(() => {
    let active = true;
    let map;
    const markers = [];
    const placed = posts.filter(({ post }) => coordinates(post)).map(({ post, tone }) => ({
      item: post, tone, key: 'posts', icon: aidStations.some(station => station.postId === post.id) ? 'ravito' : 'benevole',
    }));
    const locatedPosts = new Set(placed.map(({ item }) => item.id));
    placed.push(...aidStations.filter(station => coordinates(station) && !locatedPosts.has(station.postId)).map(item => ({
      item, tone: 'full', key: 'aidStations', icon: 'ravito',
    })));
    const candidates = courses.filter(course => course.geojson || course.source);
    setLegend([]);
    if (!loadTrace || (!placed.length && !candidates.length && !coordinates(edition))) {
      setStatus('Aucun poste ni parcours géolocalisé pour cette édition.');
      return;
    }
    if (typeof WebGL2RenderingContext === 'undefined') {
      setStatus('L’aperçu cartographique est indisponible sur cet appareil.');
      return;
    }

    setStatus('Chargement de la carte…');
    async function mount() {
      const [library, style, results] = await Promise.all([
        import('maplibre-gl'), loadBaseStyle(),
        Promise.allSettled(candidates.map(course => loadTrace(course))),
      ]);
      if (!active) return;
      const { Map, Marker, LngLatBounds, setWorkerUrl } = library;
      const traces = candidates.map((course, index) => {
        const trace = results[index].value;
        return { course, features: routeFeatures(course, trace) };
      }).filter(({ features }) => features.length);
      setWorkerUrl(new URL('/maplibre-gl-worker.mjs', location.origin).href);
      map = new Map({
        container: container.current, style, center: coordinates(edition) ? point(edition) : [0, 0],
        zoom: 13, cooperativeGestures: true, attributionControl: { compact: true },
        locale: { 'AttributionControl.ToggleAttribution': 'Crédits cartographiques' },
      });

      const bounds = new LngLatBounds();
      for (const { item, key, icon, tone } of placed) {
        bounds.extend(point(item));
        const element = markerElement(item, key, icon, tone, (...args) => openPoint.current?.(...args));
        markers.push(new Marker({ element, anchor: 'bottom' }).setLngLat(point(item)).addTo(map));
      }
      const features = traces.flatMap(item => item.features);
      for (const feature of features) for (const position of feature.geometry.coordinates) bounds.extend(position.slice(0, 2));
      if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: { top: 38, right: 28, bottom: 45, left: 28 }, maxZoom: 15, duration: 0 });

      map.once('style.load', () => {
        map.addSource('dashboard-routes', { type: 'geojson', data: { type: 'FeatureCollection', features } });
        map.addLayer({ id: 'dashboard-route-outline', type: 'line', source: 'dashboard-routes',
          layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 5 } });
        map.addLayer({ id: 'dashboard-route-line', type: 'line', source: 'dashboard-routes',
          layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3 } });
        setLegend(traces.map(({ course }) => course));
        setStatus(traces.length < candidates.length ? 'Certains tracés sont indisponibles.' : '');
      });
    }
    mount().catch(() => {
      if (active) setStatus('L’aperçu cartographique est indisponible.');
    });

    return () => {
      active = false;
      markers.forEach(marker => marker.remove());
      map?.remove();
    };
  }, [edition, courses, posts, aidStations, loadTrace]);

  return <div className="kp-map-canvas kp-mini-map">
    <div className="kp-map-host" ref={container} role="region" aria-label="Carte interactive des postes et parcours"/>
    <span className="kp-map-label">CARTE TERRAIN</span>
    {legend.length > 0 && <div className="kp-map-legend" aria-label="Parcours affichés">
      {legend.map(course => <span key={course.id}><i style={{ background: routeColor(course) }}/>{course.name}</span>)}
    </div>}
    {status && <div className="kp-map-message" role="status"><EmptyState>{status}</EmptyState></div>}
  </div>;
}
