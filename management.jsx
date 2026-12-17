import React from 'react';
import { createMapViews } from './components/mapViews';
const EVENT_CENTER = [-1.0715847, 46.9452378];
const MARKING_STATUS = {
  to_mark: { label: 'À baliser', color: '#e08c16' },
  marked: { label: 'Balisé', color: '#16875f' },
  to_unmark: { label: 'À débaliser', color: '#d75438' },
  unmarked: { label: 'Débalisé', color: '#667a70' },
};
const MAP_ICONS = {
  sign: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3 2.5 20h19L12 3Z" />
      <path d="M12 9v5M12 17h.01" />
    </svg>
  ),
  brush: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 20c5-1 8-4 9-9l7-7M14 10l4 4M6 17l3 3" />
    </svg>
  ),
  marking: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 19c4-1 2-6 6-7s2-6 8-7" />
      <circle cx="5" cy="19" r="2" />
      <path d="m16 3 3 2-2 3" />
    </svg>
  ),
  directions: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m12 3 9 9-9 9-9-9z" />
      <path d="M9 12h6M13 9l3 3-3 3" />
    </svg>
  ),
  streetView: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="5" r="2" />
      <path d="M8 21l1-7-3-2 2-4 4 2 4-2 2 4-3 2 1 7M12 10v5" />
    </svg>
  ),
};
const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const byId = (id) => document.getElementById(id);
function haversine(a, b) {
  const r = 6371,
    toRad = (value) => (value * Math.PI) / 180,
    dLat = toRad(b[1] - a[1]),
    dLng = toRad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}
function lineDistance(coords) {
  let distance = 0;
  for (let i = 1; i < coords.length; i++) distance += haversine(coords[i - 1], coords[i]);
  return distance;
}
function polygonArea(coords) {
  if (coords.length < 3) return 0;
  const lat = ((coords.reduce((sum, p) => sum + p[1], 0) / coords.length) * Math.PI) / 180;
  const points = coords.map((p) => [p[0] * 111320 * Math.cos(lat), p[1] * 111320]);
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++)
    area += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  return Math.abs(area / 2);
}
function TerrainPopup({ eyebrow, title, icon, color, facts = [], description, location }) {
  const rows = facts.filter(([, value]) => value != null && String(value).trim() && value !== '—');
  return (
    <article className="post-popup point-popup" style={{ '--post-status': color }}>
      <header>
        <span className="post-popup-number point-popup-icon">{icon}</span>
        <div>
          <small>{eyebrow}</small>
          <h3>{title}</h3>
        </div>
      </header>
      {!!rows.length && (
        <div className="post-popup-hours point-popup-facts">
          {rows.map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      )}
      {description && (
        <section className="post-popup-team point-popup-description">
          <span>Informations</span>
          <p>{description}</p>
        </section>
      )}
      {location && (
        <div className="post-popup-actions point-popup-actions">
          <a
            href={'https://www.google.com/maps/dir/?api=1&destination=' + location.join(',')}
            target="_blank"
            rel="noreferrer"
          >
            {MAP_ICONS.directions}
            <span>Itinéraire</span>
          </a>
          <a
            href={'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + location.join(',')}
            target="_blank"
            rel="noreferrer"
          >
            {MAP_ICONS.streetView}
            <span>Street View</span>
          </a>
        </div>
      )}
    </article>
  );
}
export function initManagement({ map, maplibregl, initialState, onSave }) {
  const views = createMapViews(),
    drawer = byId('managerDrawer');
  let state = structuredClone(initialState),
    markers = [],
    drawing = null,
    operationalHandlersReady = false,
    popup;
  const edition = () => state.editions[state.activeEdition],
    save = () => onSave(structuredClone(state));
  const popupHost = document.createElement('div');
  function showPopup(position, props, offset = 0) {
    popup?.remove();
    views.render(popupHost, <TerrainPopup {...props} />);
    popup = new maplibregl.Popup({ offset, maxWidth: '390px', className: 'post-popup-shell' })
      .setLngLat(position)
      .setDOMContent(popupHost)
      .addTo(map);
  }
  function showLocation(item) {
    map.easeTo({
      center: [Number(item.lng), Number(item.lat)],
      zoom: 18.2,
      pitch: 0,
      bearing: 0,
      duration: 900,
    });
    showPopup(
      [Number(item.lng), Number(item.lat)],
      {
        eyebrow: 'SIGNALISATION',
        title: item.label,
        icon: MAP_ICONS.sign,
        color: '#d44f31',
        description: item.note,
        location: [item.lat, item.lng],
      },
      20,
    );
  }
  function clearMarkers() {
    for (const { element, marker } of markers) {
      views.release(element);
      marker.remove();
    }
    markers = [];
  }
  function renderMarkers() {
    clearMarkers();
    for (const sign of edition().signs) {
      const element = document.createElement('div');
      views.render(
        element,
        <button
          type="button"
          className="org-marker org-marker-mapElements"
          title={sign.label}
          aria-label={sign.label}
          onClick={(e) => {
            e.stopPropagation();
            showLocation(sign);
          }}
        >
          <span className="org-marker-icon">{MAP_ICONS.sign}</span>
        </button>,
      );
      const marker = new maplibregl.Marker({ element, anchor: 'bottom' })
        .setLngLat([Number(sign.lng), Number(sign.lat)])
        .addTo(map);
      markers.push({ element, marker });
    }
  }
  function setDrawer(open) {
    drawer.classList.toggle('open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    byId('drawerScrim').classList.toggle('open', open);
  }
  function initOperationalLayers() {
    if (!map.getSource('management-brush'))
      map.addSource('management-brush', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    if (!map.getLayer('management-brush-fill'))
      map.addLayer({
        id: 'management-brush-fill',
        type: 'fill',
        source: 'management-brush',
        paint: {
          'fill-color': [
            'match',
            ['get', 'priority'],
            'done',
            '#16875f',
            'high',
            '#e54c32',
            'low',
            '#d7a62c',
            '#ed7b2c',
          ],
          'fill-opacity': 0.28,
        },
      });
    if (!map.getLayer('management-brush-line'))
      map.addLayer({
        id: 'management-brush-line',
        type: 'line',
        source: 'management-brush',
        paint: {
          'line-color': [
            'match',
            ['get', 'priority'],
            'done',
            '#116d4c',
            'high',
            '#c63220',
            'low',
            '#a67c12',
            '#d65d16',
          ],
          'line-width': 3,
          'line-dasharray': [2, 1],
        },
      });
    if (!map.getSource('management-marking'))
      map.addSource('management-marking', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    if (!map.getLayer('management-marking-line'))
      map.addLayer({
        id: 'management-marking-line',
        type: 'line',
        source: 'management-marking',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': [
            'match',
            ['get', 'status'],
            'marked',
            '#16875f',
            'to_unmark',
            '#d75438',
            'unmarked',
            '#667a70',
            '#e08c16',
          ],
          'line-width': 6,
          'line-opacity': 0.88,
        },
      });
    if (!map.getSource('management-drawing'))
      map.addSource('management-drawing', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    if (!map.getLayer('management-drawing-fill'))
      map.addLayer({
        id: 'management-drawing-fill',
        type: 'fill',
        source: 'management-drawing',
        paint: { 'fill-color': '#f36c21', 'fill-opacity': 0.24 },
      });
    if (!map.getLayer('management-drawing-line'))
      map.addLayer({
        id: 'management-drawing-line',
        type: 'line',
        source: 'management-drawing',
        paint: { 'line-color': '#f36c21', 'line-width': 5, 'line-dasharray': [1.5, 1] },
      });
    if (!operationalHandlersReady) {
      operationalHandlersReady = true;
      map.on('click', 'management-brush-fill', (event) => {
        const item = edition().brushZones.find((value) => value.id === event.features?.[0]?.properties?.id);
        if (!item) return;
        showPopup(event.lngLat, {
          eyebrow: 'DÉBROUSSAILLAGE',
          title: item.name,
          icon: MAP_ICONS.brush,
          color: item.done ? '#218b4d' : '#d96b24',
          facts: [
            ['État', item.done ? 'Travaux terminés' : 'À débroussailler'],
            ['Surface', `${Math.round(item.area)} m²`],
            ['Responsable', item.manager],
            ['Avant le', item.deadline],
          ],
          description: item.note,
        });
      });
      map.on('click', 'management-marking-line', (event) => {
        const item = edition().markingSections.find(
          (value) => value.id === event.features?.[0]?.properties?.id,
        );
        if (!item) return;
        const status = MARKING_STATUS[item.status] || { label: item.status, color: '#52606d' };
        showPopup(event.lngLat, {
          eyebrow: 'BALISAGE',
          title: item.name,
          icon: MAP_ICONS.marking,
          color: status.color,
          facts: [
            ['État', status.label],
            [
              'Distance',
              `${(Number(item.lengthKm) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} km`,
            ],
            ['Responsable', item.manager],
            ['Date', item.date],
          ],
          description: item.note,
        });
      });
      for (const layer of ['management-brush-fill', 'management-marking-line']) {
        map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
      }
    }
  }
  function renderOperationalLayers() {
    initOperationalLayers();
    map.getSource('management-brush').setData({
      type: 'FeatureCollection',
      features: edition().brushZones.map((item) => ({
        type: 'Feature',
        properties: { id: item.id, name: item.name, priority: item.done ? 'done' : item.priority },
        geometry: { type: 'Polygon', coordinates: [[...item.coordinates, item.coordinates[0]]] },
      })),
    });
    map.getSource('management-marking').setData({
      type: 'FeatureCollection',
      features: edition().markingSections.map((item) => ({
        type: 'Feature',
        properties: { id: item.id, name: item.name, status: item.status },
        geometry: { type: 'LineString', coordinates: item.coordinates },
      })),
    });
  }
  function operationItem(kind, id) {
    const collection = { sign: 'signs', brush: 'brushZones', marking: 'markingSections' }[kind];
    return collection ? { collection, item: edition()[collection].find((value) => value.id === id) } : null;
  }
  function focusOperation(kind, id) {
    const target = operationItem(kind, id);
    if (!target?.item) return false;
    setDrawer(false);
    if (kind === 'sign') showLocation(target.item, 'sign');
    else fitCoordinates(target.item.coordinates);
    return true;
  }
  function actionOperation(kind, id, action) {
    const target = operationItem(kind, id);
    if (!target?.item) return false;
    if (action === 'done' && kind === 'brush') {
      target.item.done = !target.item.done;
      target.item.inProgress = false;
    } else if (action === 'advance' && kind === 'marking') {
      const cycle = ['to_mark', 'marked', 'to_unmark', 'unmarked'];
      target.item.inProgress = false;
      target.item.status = cycle[(cycle.indexOf(target.item.status) + 1) % cycle.length];
    } else if (action === 'delete')
      edition()[target.collection] = edition()[target.collection].filter((value) => value.id !== id);
    else return false;
    save();
    refresh();
    return true;
  }
  function updateDrawingPreview() {
    const source = map.getSource('management-drawing');
    if (!source || !drawing) return;
    let geometry = null;
    if (drawing.kind === 'brush' && drawing.coordinates.length >= 3)
      geometry = { type: 'Polygon', coordinates: [[...drawing.coordinates, drawing.coordinates[0]]] };
    else if (drawing.coordinates.length >= 2)
      geometry = { type: 'LineString', coordinates: drawing.coordinates };
    else if (drawing.coordinates.length === 1)
      geometry = { type: 'Point', coordinates: drawing.coordinates[0] };
    source.setData({
      type: 'FeatureCollection',
      features: geometry ? [{ type: 'Feature', properties: {}, geometry }] : [],
    });
    const zone = drawing.kind === 'brush';
    views.render(
      byId('drawingToolbar'),
      <>
        <strong id="drawingTitle">
          {zone ? 'Tracer la zone à débroussailler' : 'Tracer le secteur de balisage'}
        </strong>
        <span id="drawingHelp">
          {drawing.coordinates.length} point(s) · {zone ? 3 : 2} minimum
        </span>
        <div>
          <button id="cancelDrawing" type="button" onClick={() => stopDrawing(false)}>
            Annuler
          </button>
          <button id="finishDrawing" type="button" onClick={() => stopDrawing(true)}>
            Terminer
          </button>
        </div>
      </>,
    );
  }
  function drawClick(event) {
    drawing.coordinates.push([event.lngLat.lng, event.lngLat.lat]);
    updateDrawingPreview();
  }
  function startDrawing(kind, payload) {
    drawing = { kind, payload, coordinates: [] };
    setDrawer(false);
    byId('drawingToolbar').hidden = false;
    map.getCanvas().classList.add('picking-location');
    map.doubleClickZoom.disable();
    map.on('click', drawClick);
    updateDrawingPreview();
  }
  function stopDrawing(saveDrawing) {
    if (!drawing) return;
    const minimum = drawing.kind === 'brush' ? 3 : 2;
    if (saveDrawing && drawing.coordinates.length < minimum) {
      alert(`Ajoutez au moins ${minimum} points sur la carte.`);
      return;
    }
    if (saveDrawing) {
      if (drawing.kind === 'brush')
        edition().brushZones.push({
          ...drawing.payload,
          id: uid('brush'),
          coordinates: drawing.coordinates,
          area: polygonArea(drawing.coordinates),
          done: false,
        });
      else
        edition().markingSections.push({
          ...drawing.payload,
          id: uid('mark'),
          coordinates: drawing.coordinates,
          lengthKm: lineDistance(drawing.coordinates),
        });
      save();
    }
    map.off('click', drawClick);
    map.doubleClickZoom.enable();
    map.getCanvas().classList.remove('picking-location');
    byId('drawingToolbar').hidden = true;
    drawing = null;
    map.getSource('management-drawing')?.setData({ type: 'FeatureCollection', features: [] });
    setDrawer(true);
    refresh();
  }

  function fitCoordinates(coords) {
    const bounds = coords.reduce(
      (box, coord) => box.extend(coord),
      new maplibregl.LngLatBounds(coords[0], coords[0]),
    );
    setDrawer(false);
    map.fitBounds(bounds, { padding: 70, pitch: 48, bearing: -18, duration: 1100, maxZoom: 17 });
  }
  function pickSign() {
    setDrawer(false);
    map.getCanvas().classList.add('picking-location');
    map.once('click', (event) => {
      byId('signLat').value = event.lngLat.lat.toFixed(7);
      byId('signLng').value = event.lngLat.lng.toFixed(7);
      map.getCanvas().classList.remove('picking-location');
      setDrawer(true);
    });
  }
  function OperationList({ kind, items }) {
    return (
      <div id={kind + 'List'} className="manager-list">
        {items.length ? (
          items.map((item) => {
            const configs = {
              sign: { icon: '⚠', title: item.label, subtitle: item.note || 'Sans note' },
              aid: {
                icon: '🥤',
                title: item.name,
                subtitle: `${item.open || '—'} → ${item.close || '—'} · ${item.manager || 'Sans responsable'}`,
              },
              brush: {
                icon: '✂',
                title: item.name,
                subtitle: `${item.done ? 'Terminé' : 'À faire'} · ${Math.round(item.area)} m² · ${item.manager || 'Sans responsable'}`,
              },
              marking: {
                icon: '◆',
                title: item.name,
                subtitle: `${MARKING_STATUS[item.status]?.label || item.status} · ${(Number(item.lengthKm) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} km`,
              },
            };
            const cfg = configs[kind];
            return (
              <article key={item.id} className="manager-item" data-kind={kind} data-item-id={item.id}>
                <div className={'item-icon ' + kind + '-icon'}>{cfg.icon}</div>
                <div className="item-body">
                  <strong>{cfg.title}</strong>
                  <span>{cfg.subtitle}</span>
                </div>
                <div className="item-actions">
                  <button
                    data-action="focus"
                    title="Voir sur la carte"
                    onClick={() => focusOperation(kind, item.id)}
                  >
                    ◎
                  </button>
                  {kind !== 'sign' && (
                    <button
                      data-action={kind === 'brush' ? 'done' : 'advance'}
                      title={kind === 'brush' ? 'Changer l’état' : 'Passer à l’état suivant'}
                      onClick={() => actionOperation(kind, item.id, kind === 'brush' ? 'done' : 'advance')}
                    >
                      ✓
                    </button>
                  )}
                  <button
                    data-action="delete"
                    title="Supprimer"
                    onClick={() => {
                      if (confirm('Supprimer « ' + cfg.title + ' » ?'))
                        actionOperation(kind, item.id, 'delete');
                    }}
                  >
                    ×
                  </button>
                </div>
              </article>
            );
          })
        ) : (
          <p className="empty-state">Aucun élément enregistré.</p>
        )}
      </div>
    );
  }
  function signSubmit(event) {
    event.preventDefault();
    const item = {
      id: uid('sign'),
      label: byId('signLabel').value.trim(),
      note: byId('signNote').value.trim(),
      lat: Number(byId('signLat').value),
      lng: Number(byId('signLng').value),
    };
    if (!item.label || !Number.isFinite(item.lat) || !Number.isFinite(item.lng)) return;
    edition().signs.push(item);
    save();
    event.target.reset();
    byId('signLabel').value = 'ATTENTION — COURSE À PIED';
    refresh();
    showLocation(item, 'sign');
  }
  function brushSubmit(event) {
    event.preventDefault();
    startDrawing('brush', {
      name: byId('brushName').value.trim(),
      priority: byId('brushPriority').value,
      deadline: byId('brushDeadline').value,
      manager: byId('brushManager').value.trim(),
      note: byId('brushNote').value.trim(),
    });
  }
  function markingSubmit(event) {
    event.preventDefault();
    startDrawing('marking', {
      name: byId('markingName').value.trim(),
      status: byId('markingStatus').value,
      date: byId('markingDate').value,
      manager: byId('markingManager').value.trim(),
      note: byId('markingNote').value.trim(),
    });
  }

  function TerrainDrawer() {
    const { name, signs, brushZones, markingSections } = edition();
    return (
      <>
        <header className="manager-header">
          <div>
            <span className="eyebrow">ORGANISATION</span>
            <h2>Outils terrain</h2>
          </div>
          <button
            id="closeManager"
            onClick={() => setDrawer(false)}
            className="icon-button"
            aria-label="Fermer"
          >
            ×
          </button>
        </header>
        <div className="manager-edition">
          <span id="managerEditionName">{name}</span>
          <div className="manager-stats">
            <strong id="terrainCount">{signs.length + brushZones.length + markingSections.length}</strong>{' '}
            éléments terrain
          </div>
        </div>
        <div className="manager-content">
          <section className="manager-pane active" data-pane="signs">
            <details className="terrain-tool" open>
              <summary>Panneaux de sécurité</summary>
              <form onSubmit={signSubmit} id="signForm" className="manager-form">
                <label>
                  Texte du panneau
                  <input id="signLabel" required defaultValue="ATTENTION — COURSE À PIED" />
                </label>
                <label>
                  Note / sens de pose
                  <textarea
                    id="signNote"
                    rows="2"
                    placeholder="Visible depuis la D755, orienté vers…"
                  ></textarea>
                </label>
                <div className="coordinates-row">
                  <label>
                    Latitude
                    <input id="signLat" defaultValue={EVENT_CENTER[1]} type="number" step="any" required />
                  </label>
                  <label>
                    Longitude
                    <input id="signLng" defaultValue={EVENT_CENTER[0]} type="number" step="any" required />
                  </label>
                </div>
                <button id="pickSignLocation" onClick={pickSign} className="location-button" type="button">
                  ⌖ Choisir l'emplacement sur la carte
                </button>
                <button className="primary-button" type="submit">
                  Ajouter le panneau
                </button>
              </form>
              <OperationList kind="sign" items={signs} />
            </details>{' '}
            <details className="terrain-tool">
              <summary>Zones à débroussailler</summary>
              <form onSubmit={brushSubmit} id="brushForm" className="manager-form">
                <label>
                  Nom de la zone
                  <input id="brushName" required placeholder="Chemin du Bois — secteur 1" />
                </label>
                <div className="coordinates-row">
                  <label>
                    Priorité
                    <select id="brushPriority" defaultValue="normal">
                      <option value="high">Haute</option>
                      <option value="normal">Normale</option>
                      <option value="low">Basse</option>
                    </select>
                  </label>
                  <label>
                    À réaliser avant
                    <input id="brushDeadline" type="date" />
                  </label>
                </div>
                <label>
                  Responsable
                  <input id="brushManager" placeholder="Équipe ou personne" />
                </label>
                <label>
                  Consigne et matériel
                  <textarea
                    id="brushNote"
                    rows="3"
                    placeholder="Largeur à dégager, débroussailleuse, EPI…"
                  ></textarea>
                </label>
                <button id="drawBrush" className="location-button" type="submit">
                  ▱ Tracer la zone sur la carte
                </button>
              </form>
              <OperationList kind="brush" items={brushZones} />
            </details>
            <details className="terrain-tool">
              <summary>Balisage et débalisage</summary>
              <form onSubmit={markingSubmit} id="markingForm" className="manager-form">
                <label>
                  Nom du secteur
                  <input id="markingName" required placeholder="42 km — secteur La Brière" />
                </label>
                <div className="coordinates-row">
                  <label>
                    État
                    <select id="markingStatus">
                      <option value="to_mark">À baliser</option>
                      <option value="marked">Balisé</option>
                      <option value="to_unmark">À débaliser</option>
                      <option value="unmarked">Débalisé</option>
                    </select>
                  </label>
                  <label>
                    Date prévue
                    <input id="markingDate" type="date" />
                  </label>
                </div>
                <label>
                  Responsable
                  <input id="markingManager" placeholder="Équipe ou personne" />
                </label>
                <label>
                  Consigne
                  <textarea
                    id="markingNote"
                    rows="2"
                    placeholder="Couleur, fléchage, points sensibles…"
                  ></textarea>
                </label>
                <button id="drawMarking" className="location-button" type="submit">
                  ⌁ Tracer le secteur sur la carte
                </button>
              </form>
              <OperationList kind="marking" items={markingSections} />
            </details>
          </section>
        </div>
      </>
    );
  }
  function refresh() {
    views.render(drawer, <TerrainDrawer key={edition().name} />);
    renderMarkers();
    renderOperationalLayers();
  }
  byId('drawerScrim').onclick = () => setDrawer(false);
  refresh();
  return {
    refresh,
    open(kind = 'sign') {
      const form = byId(kind + 'Form');
      for (const section of drawer.querySelectorAll('.terrain-tool')) {
        section.open = section.contains(form);
      }
      setDrawer(true);
      form?.querySelector('input')?.focus({ preventScroll: true });
      form?.closest('details')?.scrollIntoView?.({ block: 'start' });
    },
    getState: () => state,
    focusOperation,
    actionOperation,
    replaceState(next) {
      if (drawing) stopDrawing(false);
      state = structuredClone(next);
      refresh();
    },
    dispose() {
      popup?.remove();
      clearMarkers();
      views.dispose();
      if (drawing) map.off('click', drawClick);
      const scrim = byId('drawerScrim');
      if (scrim) scrim.onclick = null;
    },
  };
}
