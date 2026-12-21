import { createPortal } from 'react-dom';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { coordinates } from '../../../domain.js';
import { loadBaseStyle } from '../../../map/base-style.mjs';
import { mountMapTheme } from '../../../map/night-style.mjs';
import { spreadMarkers } from '../../../map/review-markers.mjs';
import { Button, EmptyState } from './Primitives';

const routeColor = (course) => (/^#[0-9a-f]{6}$/i.test(course.color) ? course.color : '#27886f');
const point = (item) => [item.lng, item.lat];

function routeFeatures(course, trace) {
  const features = trace?.type === 'FeatureCollection' ? trace.features : [trace];
  return features
    .filter((feature) => feature?.geometry?.type === 'LineString')
    .map((feature) => ({ ...feature, properties: { color: routeColor(course) } }));
}

export default function MapContainer({
  edition,
  courses,
  posts,
  aidStations,
  loadTrace,
  onPoint,
  onMapClick,
  activeId,
  analysis = false,
  placement = false,
  picking = false,
  previewPoint = null,
  thumbnail = null,
}) {
  const container = useRef(null);
  const [targets, setTargets] = useState([]);
  const placePoint = useRef(onMapClick);
  useEffect(() => {
    placePoint.current = onMapClick;
  }, [onMapClick]);
  const [status, setStatus] = useState('Chargement de la carte…');
  const [legend, setLegend] = useState([]);
  const [view, setView] = useState(null);
  const markers = useRef(new Map());
  const returnCamera = useRef(null);

  const placed = useMemo(() => {
    const placed = posts
      .filter(({ post }) => coordinates(post))
      .map(({ post, tone }) => ({
        item: post,
        tone,
        key: 'posts',
        icon: aidStations.some((station) => station.postId === post.id) ? 'ravito' : 'benevole',
      }));
    const locatedPosts = new Set(placed.map(({ item }) => item.id));
    placed.push(
      ...aidStations
        .filter((station) => coordinates(station) && !locatedPosts.has(station.postId))
        .map((item) => ({
          item,
          tone: 'full',
          key: 'aidStations',
          icon: 'ravito',
        })),
    );
    return placed;
  }, [posts, aidStations]);
  const hasMarkers = placed.length > 0;
  const requiresMarkers = !placement && hasMarkers;

  useEffect(() => {
    let active = true;
    let map;
    const candidates = courses.filter((course) => course.geojson || course.source);
    setView(null);
    setLegend([]);
    if (!loadTrace || (!placement && !requiresMarkers && !candidates.length && !coordinates(edition))) {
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
        import('maplibre-gl'),
        loadBaseStyle(),
        Promise.allSettled(candidates.map((course) => loadTrace(course))),
      ]);
      if (!active) return;
      const { Map, Marker, LngLatBounds, setWorkerUrl } = library;
      const traces = candidates
        .map((course, index) => {
          const trace = results[index].value;
          return { course, features: routeFeatures(course, trace) };
        })
        .filter(({ features }) => features.length);
      setWorkerUrl(new URL('/maplibre-gl-worker.mjs', location.origin).href);
      map = new Map({
        container: container.current,
        style,
        center: coordinates(edition) ? point(edition) : placement ? [2.4, 46.6] : [0, 0],
        zoom: thumbnail ? 14.5 : placement && !coordinates(edition) ? 5 : 13,
        interactive: !thumbnail,
        cooperativeGestures: !thumbnail,
        attributionControl: { compact: true },
        locale: {
          'AttributionControl.ToggleAttribution': 'Crédits cartographiques',
          'NavigationControl.ZoomIn': 'Zoom avant',
          'NavigationControl.ZoomOut': 'Zoom arrière',
          'CooperativeGesturesHandler.WindowsHelpText': 'Ctrl + molette pour zoomer',
          'CooperativeGesturesHandler.MobileHelpText': 'Utilisez deux doigts pour déplacer la carte',
        },
      });
      if (analysis || placement) map.addControl(new library.NavigationControl({ showCompass: false }), 'top-right');
      map.on('click', (event) => {
        if (event.originalEvent.target.closest('.kp-map-post')) return;
        if (placePoint.current) return placePoint.current({ lat: event.lngLat.lat, lng: event.lngLat.lng });
        if (!analysis) return;
        let closest,
          radius = 12;
        for (const marker of markers.current.values()) {
          const d = map.project(marker.getLngLat()).dist(event.point);
          if (d < radius) {
            closest = marker;
            radius = d;
          }
        }
        closest?.getElement().click();
      });
      const bounds = new LngLatBounds();
      const features = traces.flatMap((item) => item.features);
      // Card previews stay centered on the station, even for long routes.
      if (!thumbnail) {
        for (const feature of features)
          for (const position of feature.geometry.coordinates) bounds.extend(position.slice(0, 2));
      }
      setView({ map, Marker, bounds, LngLatBounds, initial: true, isActive: () => active });

      map.once('style.load', () => {
        mountMapTheme(map, style.layers);
        map.addSource('dashboard-routes', { type: 'geojson', data: { type: 'FeatureCollection', features } });
        map.addLayer({
          id: 'dashboard-route-outline',
          type: 'line',
          source: 'dashboard-routes',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#fff', 'line-width': 5 },
        });
        map.addLayer({
          id: 'dashboard-route-line',
          type: 'line',
          source: 'dashboard-routes',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': ['get', 'color'], 'line-width': 3 },
        });
        setLegend(traces.map(({ course }) => course));
        setStatus(traces.length < candidates.length ? 'Certains tracés sont indisponibles.' : '');
      });
    }
    mount().catch(() => {
      if (active) setStatus('L’aperçu cartographique est indisponible.');
    });

    return () => {
      active = false;
      returnCamera.current = null;
      map?.remove();
    };
  }, [edition, courses, requiresMarkers, loadTrace, analysis, placement, thumbnail]);

  // Selecting a point must not recreate MapLibre or reset the current zoom.
  const reset = useRef(null);
  useEffect(() => {
    if (!view?.isActive()) return;
    const { map, Marker } = view;
    const bounds = placement ? new view.LngLatBounds() : view.bounds;
    if (placement && !view.bounds.isEmpty()) bounds.extend(view.bounds);
    const entries = markers.current;
    const next = [];
    for (const { item, key, icon, tone } of placed) {
      bounds.extend(point(item));
      // MapLibre owns the anchor and its position. React owns the marker content.
      const element = document.createElement('button');
      element.type = 'button';
      element.className = item.suggestion ? 'kp-map-post kp-point-marker kp-point-' + tone : 'kp-map-post';
      element.title = `${item.suggestion ? 'Suggestion' : key === 'posts' ? 'Poste' : 'Ravitaillement'} ${item.number ?? ''} · ${item.name}`;
      element.setAttribute('aria-label', element.title);
      if (item.suggestion) element.setAttribute('aria-pressed', 'false');
      next.push({ element, item, key, icon, tone });
      const marker = new Marker({ element, anchor: item.suggestion ? 'center' : 'bottom' })
        .setLngLat(point(item))
        .addTo(map);
      entries.set(key + ':' + item.id, marker);
    }
    setTargets(next);
    reset.current = () => {
      if (!bounds.isEmpty())
        map.fitBounds(bounds, {
          padding: { top: analysis ? 60 : 38, right: analysis ? 52 : 28, bottom: 50, left: 32 },
          maxZoom: 15,
          duration: 0,
        });
    };
    if (view.initial || (!analysis && !placement)) reset.current();
    view.initial = false;
    const spread = () => spreadMarkers(map, entries);
    if (analysis) {
      spread();
      map.on('moveend', spread);
    }
    return () => {
      if (analysis) map.off('moveend', spread);
      entries.forEach((marker) => marker.remove());
      entries.clear();
      reset.current = null;
    };
  }, [view, placed, analysis, placement]);

  useEffect(() => {
    for (const { element, item, key } of targets) element.onclick = () => onPoint?.(item, key);
    return () => {
      for (const { element } of targets) element.onclick = null;
    };
  }, [targets, onPoint]);

  useEffect(() => {
    if ((!analysis && !placement) || !view?.isActive()) return;
    const { map } = view;
    if (!activeId) {
      if (returnCamera.current) map.easeTo({ ...returnCamera.current, duration: 220 });
      returnCamera.current = null;
      return;
    }
    const marker = markers.current.get((placement ? 'aidStations:' : 'posts:') + activeId);
    if (!marker) return;
    const el = marker.getElement();
    el.setAttribute('aria-pressed', 'true');
    // Zoom in when opening a review, then respect the user's zoom between points.
    const zoom = analysis && returnCamera.current ? map.getZoom() : Math.max(map.getZoom(), 15);
    returnCamera.current ??= { center: map.getCenter(), zoom: map.getZoom() };
    map.easeTo({ center: marker.getLngLat(), zoom, duration: 300 });
    return () => el.setAttribute('aria-pressed', 'false');
  }, [activeId, analysis, placement, view, placed]);

  useEffect(() => {
    if (!placement || !view?.isActive()) return;
    const canvas = view.map.getCanvas();
    canvas.style.cursor = picking ? 'crosshair' : '';
    return () => { canvas.style.cursor = ''; };
  }, [placement, picking, view]);

  useEffect(() => {
    if (!placement || !view?.isActive() || !previewPoint || !coordinates(previewPoint)) return;
    const element = document.createElement('div');
    element.className = 'kp-map-post aid-preview-marker';
    element.setAttribute('aria-label', 'Position du ravitaillement à enregistrer');
    const image = document.createElement('img');
    image.src = '/assets/kelpost-map/ravito.svg';
    image.alt = '';
    element.append(image);
    const marker = new view.Marker({ element, anchor: 'bottom' }).setLngLat(point(previewPoint)).addTo(view.map);
    return () => marker.remove();
  }, [placement, view, previewPoint?.lat, previewPoint?.lng]);

  useEffect(() => {
    if ((!placement && !thumbnail) || !view?.isActive() || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => view.map.resize());
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [placement, thumbnail, view]);

  return (
    <div className="kp-map-canvas kp-mini-map">
      {view &&
        targets.map(({ element, item, key, icon, tone }) =>
          createPortal(
            item.suggestion ? (
              item.number
            ) : (
              <>
                <img src={`/assets/kelpost-map/${icon}.svg`} alt="" />
                {item.number != null && <span className={`kp-map-number kp-${tone}`}>{item.number}</span>}
              </>
            ),
            element,
            key + ':' + item.id,
          ),
        )}
      <div
        className="kp-map-host"
        ref={container}
        role="region"
        aria-label={thumbnail ? `Carte de ${thumbnail.name}` : 'Carte interactive des postes et parcours'}
      />
      {thumbnail ? (
        view && <img className="aid-map-pin" src="/assets/kelpost-map/ravito.svg" alt="" width="34" height="41" />
      ) : analysis || placement ? (
        <Button className="kp-map-label kp-sm" icon="map" onClick={() => reset.current?.()}>
          Recentrer
        </Button>
      ) : (
        <span className="kp-map-label">CARTE TERRAIN</span>
      )}
      {!thumbnail && legend.length > 0 && (
        <div className="kp-map-legend" aria-label="Parcours affichés">
          {legend.map((course) => (
            <span key={course.id}>
              <i style={{ background: routeColor(course) }} />
              {course.name}
            </span>
          ))}
        </div>
      )}
      {status && (
        <div className="kp-map-message" role="status">
          <EmptyState>{thumbnail && !view && !status.startsWith('Chargement')
            ? `GPS · ${thumbnail.lat.toFixed(5)}, ${thumbnail.lng.toFixed(5)}`
            : status}</EmptyState>
        </div>
      )}
    </div>
  );
}
