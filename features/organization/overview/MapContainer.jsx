import React, { useEffect, useMemo, useRef, useState } from 'react';
import { coordinates } from '../../../domain.js';
import { loadBaseStyle } from '../../../map/base-style.mjs';
import { spreadMarkers } from '../../../map/review-markers.mjs';
import { Button, EmptyState } from './Primitives';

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
  button.title = `${item.suggestion ? 'Suggestion' : key === 'posts' ? 'Poste' : 'Ravitaillement'} ${item.number ?? ''} · ${item.name}`;
  button.setAttribute('aria-label', button.title);

  if (item.suggestion) {
    button.classList.add('kp-point-marker','kp-point-'+tone);
    button.textContent = item.number;
    button.setAttribute('aria-pressed','false');
  } else {
    const icon = document.createElement('img');
    icon.src = `/assets/kelpost-map/${iconName}.svg`;
    icon.alt = '';
    button.append(icon);
  }
  if (!item.suggestion && item.number != null) {
    const badge = document.createElement('span');
    badge.className = `kp-map-number kp-${tone}`;
    badge.textContent = item.number;
    button.append(badge);
  }
  button.addEventListener('click', () => onPoint(item, key));
  return button;
}

export default function MapContainer({ edition, courses, posts, aidStations, loadTrace, onPoint, onMapClick, activeId, analysis=false }) {
  const container = useRef(null);
  const openPoint = useRef(onPoint);
  const placePoint = useRef(onMapClick);
  useEffect(() => { placePoint.current = onMapClick; }, [onMapClick]);
  const [status, setStatus] = useState('Chargement de la carte…');
  const [legend, setLegend] = useState([]);
  const [view,setView] = useState(null);
  const markers = useRef(new Map());
  const returnCamera = useRef(null);
  useEffect(() => { openPoint.current = onPoint; }, [onPoint]);

  const placed = useMemo(() => {
    const placed = posts.filter(({ post }) => coordinates(post)).map(({ post, tone }) => ({
      item: post, tone, key: 'posts', icon: aidStations.some(station => station.postId === post.id) ? 'ravito' : 'benevole',
    }));
    const locatedPosts = new Set(placed.map(({ item }) => item.id));
    placed.push(...aidStations.filter(station => coordinates(station) && !locatedPosts.has(station.postId)).map(item => ({
      item, tone: 'full', key: 'aidStations', icon: 'ravito',
    })));
    return placed;
  }, [posts,aidStations]);
  const hasMarkers=placed.length>0;

  useEffect(() => {
    let active = true;
    let map;
    const candidates = courses.filter(course => course.geojson || course.source);
    setView(null);
    setLegend([]);
    if (!loadTrace || (!hasMarkers && !candidates.length && !coordinates(edition))) {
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
        locale: { 'AttributionControl.ToggleAttribution': 'Crédits cartographiques',
          'NavigationControl.ZoomIn':'Zoom avant','NavigationControl.ZoomOut':'Zoom arrière',
          'CooperativeGesturesHandler.WindowsHelpText':'Ctrl + molette pour zoomer',
          'CooperativeGesturesHandler.MobileHelpText':'Utilisez deux doigts pour déplacer la carte' },
      });
      if (analysis) map.addControl(new library.NavigationControl({showCompass:false}),'top-right');
      map.on('click', event => {
        if (event.originalEvent.target.closest('.kp-map-post')) return;
        if (placePoint.current) return placePoint.current({ lat:event.lngLat.lat, lng:event.lngLat.lng });
        if (!analysis) return;
        let closest, radius=12;
        for (const marker of markers.current.values()) {
          const d=map.project(marker.getLngLat()).dist(event.point);
          if (d<radius) { closest=marker; radius=d; }
        }
        closest?.getElement().click();
      });
      const bounds = new LngLatBounds();
      const features = traces.flatMap(item => item.features);
      for (const feature of features) for (const position of feature.geometry.coordinates) bounds.extend(position.slice(0, 2));
      setView({map,Marker,bounds,initial:true,isActive:()=>active});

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
      returnCamera.current=null;
      map?.remove();
    };
  }, [edition, courses, hasMarkers, loadTrace, analysis]);

  // Selecting a point must not recreate MapLibre or reset the current zoom.
  const reset = useRef(null);
  useEffect(() => {
    if (!view?.isActive()) return;
    const {map,Marker,bounds}=view;
    const entries=markers.current;
    for (const {item,key,icon,tone} of placed) {
      bounds.extend(point(item));
      const element=markerElement(item,key,icon,tone,(...args)=>openPoint.current?.(...args));
      const marker=new Marker({element,anchor:item.suggestion?'center':'bottom'}).setLngLat(point(item)).addTo(map);
      entries.set(key+':'+item.id,marker);
    }
    reset.current=()=>{
      if (!bounds.isEmpty()) map.fitBounds(bounds,{padding:{top:analysis?60:38,right:analysis?52:28,bottom:50,left:32},maxZoom:15,duration:0});
    };
    if (view.initial || !analysis) reset.current();
    view.initial=false;
    const spread=()=>spreadMarkers(map,entries);
    if (analysis) {
      spread();
      map.on('moveend',spread);
    }
    return ()=>{
      if (analysis) map.off('moveend',spread);
      entries.forEach(marker=>marker.remove());
      entries.clear();
      reset.current=null;
    };
  }, [view,placed,analysis]);

  useEffect(()=>{
    if (!analysis || !view?.isActive()) return;
    const {map}=view;
    if (!activeId) {
      if (returnCamera.current) map.easeTo({...returnCamera.current,duration:220});
      returnCamera.current=null;
      return;
    }
    const marker=markers.current.get('posts:'+activeId);
    if (!marker) return;
    const el=marker.getElement();
    el.setAttribute('aria-pressed','true');
    returnCamera.current ??= {center:map.getCenter(),zoom:map.getZoom()};
    map.easeTo({center:marker.getLngLat(),zoom:Math.max(map.getZoom(),15),duration:300});
    return ()=>el.setAttribute('aria-pressed','false');
  },[activeId,analysis,view,placed]);

  return <div className="kp-map-canvas kp-mini-map">
    <div className="kp-map-host" ref={container} role="region" aria-label="Carte interactive des postes et parcours"/>
    {analysis ? <Button className="kp-map-label kp-sm" icon="map" onClick={()=>reset.current?.()}>Recentrer</Button>
      : <span className="kp-map-label">CARTE TERRAIN</span>}
    {legend.length > 0 && <div className="kp-map-legend" aria-label="Parcours affichés">
      {legend.map(course => <span key={course.id}><i style={{ background: routeColor(course) }}/>{course.name}</span>)}
    </div>}
    {status && <div className="kp-map-message" role="status"><EmptyState>{status}</EmptyState></div>}
  </div>;
}
