// The cadastral basemap is a raster. Only the point API supplies parcel geometry.
export async function lookupParcel(endpoint, { lng, lat }, signal) {
  const url = new URL(endpoint);
  url.searchParams.set('geom', JSON.stringify({ type: 'Point', coordinates: [lng, lat] }));
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) });
  if (!response.ok) throw Error('Service cadastral indisponible. Vous pouvez dessiner une parcelle.');
  const data = await response.json();
  const feature = data.features?.[0];
  if (!feature) throw Error('Aucune parcelle trouvée ici.');
  const { geometry, properties = {} } = feature;
  if (!['Polygon', 'MultiPolygon'].includes(geometry?.type) || !geometry.coordinates?.length)
    throw Error('Contour indisponible. Dessinez la parcelle ou réessayez.');
  const { id, idu, code_insee, section, numero } = properties;
  const reference = id || idu || (code_insee && section && numero && `${code_insee}-${section}-${numero}`);
  if (!reference) throw Error('Référence cadastrale manquante. Vous pouvez dessiner une parcelle.');
  return { name: String(reference), cadastralId: String(reference), geometry };
}

function paintParcels(map, id, parcels, color, opacity) {
  const data = {
    type: 'FeatureCollection',
    features: parcels.map(({ geometry, cadastralId }) => ({
      type: 'Feature',
      properties: { cadastralId },
      geometry,
    })),
  };
  if (map.getSource(id)) map.getSource(id).setData(data);
  else if (parcels.length) map.addSource(id, { type: 'geojson', data });
  if (!parcels.length || map.getLayer(id)) return;
  map.addLayer({ id, source: id, type: 'fill', paint: { 'fill-color': color, 'fill-opacity': opacity } });
  map.addLayer({
    id: id + '-outline',
    source: id,
    type: 'line',
    paint: { 'line-color': '#151515', 'line-width': 5 },
  });
  map.addLayer({
    id: id + '-line',
    source: id,
    type: 'line',
    paint: { 'line-color': color, 'line-width': 3 },
  });
}

// Selection uses complete API polygons, never the clipped geometry from a rendered tile.
export function createCadastreSession(map, endpoint, ownerId, canHover, existingParcel) {
  let timer, preview, hovering;
  const lifetime = new AbortController();
  const selected = new Map();
  function showPreview(parcel) {
    if (preview === parcel) return;
    preview = parcel;
    paintParcels(map, 'org-cadastre-hover', parcel ? [parcel] : [], '#FCFE47', 0.32);
  }
  function stopHover() {
    clearTimeout(timer);
    hovering?.controller.abort();
    hovering = null;
    showPreview(null);
  }
  function rendered(event) {
    const layers = ['org-parcels-fill', 'org-cadastre-selected', 'org-cadastre-hover'].filter((id) =>
      map.getLayer(id),
    );
    if (!layers.length) return;
    const hits = map.queryRenderedFeatures(event.point, { layers });
    for (const id of layers) {
      const hit = hits.find((feature) => feature.layer.id === id);
      if (!hit) continue;
      if (id === 'org-parcels-fill') return existingParcel(hit.properties.id);
      if (id === 'org-cadastre-selected') return selected.get(hit.properties.cadastralId);
      if (preview && hit.properties.cadastralId === preview.cadastralId) return preview;
    }
  }
  function hover(event) {
    if (!canHover() || event.originalEvent?.buttons || event.originalEvent?.pointerType === 'touch')
      return stopHover();
    const parcel = rendered(event);
    if (parcel && parcel === preview) return;
    stopHover();
    if (parcel) return showPreview(parcel);
    timer = setTimeout(async () => {
      const controller = new AbortController();
      const signal = AbortSignal.any([lifetime.signal, controller.signal]);
      const request = lookupParcel(endpoint, event.lngLat, signal);
      hovering = { controller, request, lngLat: event.lngLat };
      try {
        const result = await request;
        if (hovering?.request === request && canHover()) showPreview(result);
      } catch {
        // A failed hover must not prevent a fresh lookup on click.
        if (hovering?.request === request) hovering = null;
      }
    }, 220);
  }
  function refresh() {
    paintParcels(map, 'org-cadastre-selected', [...selected.values()], '#42DBB3', 0.52);
    // Keep the yellow outline legible over a parcel selected for removal.
    if (map.getLayer('org-cadastre-hover')) {
      for (const suffix of ['', '-outline', '-line']) map.moveLayer('org-cadastre-hover' + suffix);
    }
  }
  map.on('mousemove', hover);
  map.on('mouseout', stopHover);
  map.on('movestart', stopHover);
  return {
    ownerId,
    selected,
    bulk: false,
    pending: 0,
    stopHover,
    async lookup(event) {
      const parcel = rendered(event);
      // MapLibre may still be rendering the hover geometry at click time.
      let request;
      if (
        !parcel &&
        hovering &&
        hovering.lngLat.lng === event.lngLat.lng &&
        hovering.lngLat.lat === event.lngLat.lat
      ) {
        request = hovering.request;
        hovering = null;
      }
      stopHover();
      return parcel || request || lookupParcel(endpoint, event.lngLat, lifetime.signal);
    },
    toggle(parcel) {
      const id = parcel.cadastralId;
      if (selected.has(id)) selected.delete(id);
      else selected.set(id, parcel);
      refresh();
    },
    clear() {
      selected.clear();
      refresh();
    },
    dispose() {
      map.off('mousemove', hover);
      map.off('mouseout', stopHover);
      map.off('movestart', stopHover);
      lifetime.abort();
      stopHover();
      selected.clear();
      refresh();
    },
  };
}
