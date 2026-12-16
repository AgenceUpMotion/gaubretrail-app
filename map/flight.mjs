import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import FlightPlayer from '../components/FlightPlayer.jsx';
import { courseColor } from './kilometers.mjs';
import { profile, routePosition } from '../domain.js';

// Arc-length indexing lets the camera track long GPX files without scanning
// the entire trace for every animation frame.
export function flightTrack(coords) {
  const { distance, points } = profile(coords);
  if (!Number.isFinite(distance) || distance <= 0) return null;
  let gain = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      previous = points[i - 1];
    if (p.elevation === null) gain = null;
    else if (previous && gain !== null) gain += Math.max(0, p.elevation - previous.elevation);
    p.gain = gain;
  }
  function sample(km) {
    const d = Math.min(distance, Math.max(0, km));
    let lo = 0,
      hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid].distance < d) lo = mid;
      else hi = mid;
    }
    const a = points[lo],
      b = points[hi],
      ratio = (d - a.distance) / (b.distance - a.distance || 1);
    const center = [0, 1].map((i) => a.coordinate[i] + ratio * (b.coordinate[i] - a.coordinate[i]));
    const elevation =
      a.elevation === null || b.elevation === null ? null : a.elevation + (b.elevation - a.elevation) * ratio;
    return { center, elevation, gain: b.gain === null ? null : a.gain + ratio * (b.gain - a.gain) };
  }
  function camera(km) {
    const pos = sample(km),
      horizon = Math.min(0.28, distance / 8);
    const [x, y] = sample(km - horizon * 0.5).center,
      [u, v] = sample(km + horizon).center;
    return { ...pos, bearing: (Math.atan2((u - x) * Math.cos((y * Math.PI) / 180), v - y) * 180) / Math.PI };
  }
  return { distance, sample, camera };
}

export function segmentedFlight(segments, stops = []) {
  let distance = 0,
    gain = 0;
  const parts = [],
    events = [];
  for (const coords of segments) {
    const track = flightTrack(coords);
    if (!track) continue;
    parts.push({ track, start: distance, gain });
    for (const stop of stops) {
      const offset = routePosition(coords, stop);
      if (offset && offset.distanceKm <= 0.08)
        events.push({ km: distance + offset.progress * track.distance, label: stop.label });
    }
    distance += track.distance;
    const ascent = track.sample(track.distance).gain;
    gain = ascent === null || gain === null ? null : gain + ascent;
  }
  if (!parts.length) return null;
  events.sort((a, b) => a.km - b.km);
  function at(km, method) {
    const part = parts.find((p) => km <= p.start + p.track.distance) || parts.at(-1);
    const pos = part.track[method](km - part.start);
    return {
      ...pos,
      segment: part.start,
      gain: pos.gain === null || part.gain === null ? null : pos.gain + part.gain,
    };
  }
  return { distance, events, sample: (km) => at(km, 'sample'), camera: (km) => at(km, 'camera') };
}

export function mountFlight(map, library, org) {
  const get = (id) => document.getElementById(id);
  const openButton = get('flyOpen'),
    dock = get('flight');
  const root = createRoot(dock);
  let selected = '',
    courses = [],
    progress = '',
    caption = '',
    line = '',
    speed = 1;
  function render(sync = false) {
    const paint = () =>
      root.render(
        createElement(FlightPlayer, {
          courses,
          selected,
          choose(id) {
            selected = id;
            void load();
          },
          dismiss,
          progress,
          caption,
          line,
          km,
          distance: track?.distance,
          playing: Boolean(frame),
          play,
          reset,
          speed: (value) => {
            speed = value;
          },
          seek(value) {
            stop();
            map.stop();
            km = value;
            bearing = null;
            follow();
          },
        }),
      );
    if (sync) flushSync(paint);
    else paint();
  }
  let track = null,
    km = 0,
    frame = 0,
    last = 0,
    marker = null,
    bearing = null,
    generation = 0,
    key = '',
    points = [],
    estimates = [];
  const bindings = new window.AbortController();
  const on = (id, type, fn) => get(id).addEventListener(type, fn, { signal: bindings.signal });
  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (!dock.hidden) render();
  }
  function update() {
    if (!track) return;
    const pos = track.camera(km);

    const altitude = pos.elevation ?? points[Math.round((km / track.distance) * 120)];
    progress =
      km.toFixed(1).replace('.', ',') +
      ' / ' +
      track.distance.toFixed(1).replace('.', ',') +
      ' km' +
      (Number.isFinite(altitude) ? ' · ' + Math.round(altitude) + ' m' : '');
    const index = track.events.findIndex((event) => event.km >= km - 0.025);
    const next = index < 0 ? [] : track.events.slice(index, index + 2);
    const estimated = estimates[Math.floor((km / track.distance) * 120)];
    const gain = pos.gain ?? estimated;
    const details = [
      gain == null ? 'D+ indisponible' : (pos.gain === null ? 'D+ estimé ' : 'D+ ') + Math.round(gain) + ' m',
    ];
    const milestone = Math.floor(km) + 1;
    if (milestone <= track.distance)
      details.push('Borne ' + milestone + ' dans ' + Math.round((milestone - km) * 1000) + ' m');
    for (const event of next)
      details.push(event.label + ' · ' + event.km.toFixed(2).replace('.', ',') + ' km');
    caption = details.join('   /   ');
    render();
    return pos;
  }
  function follow() {
    if (!track) return;
    const pos = update();
    if (!marker) {
      const el = document.createElement('span');
      el.className = 'flight-beacon';
      marker = new library.Marker({ element: el }).setLngLat(pos.center).addTo(map);
    }
    marker.setLngLat(pos.center);
    const delta = ((pos.bearing - (bearing ?? pos.bearing) + 540) % 360) - 180;
    bearing = bearing === null ? pos.bearing : bearing + delta * 0.075;
    map.jumpTo({ center: pos.center, zoom: 15.1, pitch: 68, bearing });
  }
  function animate(now) {
    if (
      !track ||
      document.body.classList.contains('dashboard-view') ||
      document.getElementById('interactiveProfile')?.hidden === false
    )
      return stop();
    km = Math.min(
      track.distance,
      km + (((last ? Math.min(now - last, 100) : 0) * track.distance) / 110000) * speed,
    );
    last = now;
    follow();
    if (km >= track.distance) return stop();
    frame = requestAnimationFrame(animate);
  }
  function draw() {
    if (!track || (!map.getTerrain() && points.length && points.some(Number.isFinite))) return;
    const sections = [];
    points = Array.from({ length: 121 }, (_, i) => {
      const p = track.sample((i / 120) * track.distance);
      sections.push(p.segment);
      const dem = p.elevation === null ? map.queryTerrainElevation(p.center) : null;
      return p.elevation ?? (dem ? dem / (map.getTerrain()?.exaggeration || 1) : null);
    });
    let total = 0;
    estimates = points.map((height, i) => {
      if (height === null) total = null;
      else if (total !== null && i && sections[i] === sections[i - 1])
        total += Math.max(0, height - points[i - 1]);
      return total;
    });
    const data = points.filter(Number.isFinite),
      min = Math.min(...data),
      span = Math.max(1, Math.max(...data) - min);
    line = points
      .map((y, i) =>
        Number.isFinite(y)
          ? (i && sections[i] === sections[i - 1] && Number.isFinite(points[i - 1]) ? 'L' : 'M') +
            i * 5 +
            ' ' +
            (34 - (30 * (y - min)) / span).toFixed(2)
          : '',
      )
      .join(' ');

    update();
  }
  async function load() {
    const id = ++generation;
    const course = org.visibleCourses().find((c) => String(c.id) === selected);
    dock.style.setProperty('--course-color', courseColor(course || {}));
    stop();
    marker?.remove();
    marker = null;
    track = null;
    points = [];
    km = 0;
    bearing = null;
    line = '';
    progress = 'Lecture de la trace…';
    try {
      caption = '';
      render(true);
      const segments = await org.courseSegments(selected);
      if (id !== generation) return;
      track = segmentedFlight(
        segments,
        org.flightStops().filter((p) => !p.courseIds?.length || p.courseIds.includes(selected)),
      );
      if (!track) throw Error('Trace vide');
      draw();
    } catch {
      if (id === generation) {
        progress = 'Trace indisponible';
        render();
      }
    }
  }
  function refresh() {
    courses = openButton.disabled ? [] : org.visibleCourses().filter((c) => c.geojson || c.source);
    openButton.hidden = !courses.length;
    if (!courses.length) {
      closePlayer();
      return;
    }
    if (dock.hidden) return;
    const newKey = JSON.stringify([
      org.flightStops(),
      courses.map((c) => [c.id, c.name, c.color, c.distance, c.source, c.geojson]),
    ]);
    if (key === newKey) return;
    key = newKey;
    if (!courses.some((c) => String(c.id) === selected)) selected = String(courses[0].id);
    void load();
  }
  function closePlayer() {
    stop();
    generation++;
    marker?.remove();
    marker = null;
    track = null;
    points = [];
    estimates = [];
    key = '';
    dock.hidden = true;
    openButton.setAttribute('aria-expanded', 'false');
  }
  function dismiss() {
    closePlayer();
    const mobile = get('mobileOptions');
    (mobile?.getClientRects().length ? mobile : openButton).focus({ preventScroll: true });
  }
  function play() {
    if (frame) return stop();
    if (!track) return;
    if (!get('terrainToggle').checked) {
      get('terrainToggle').checked = true;
      get('terrainToggle').dispatchEvent(new Event('change'));
    }
    map.stop();
    if (km >= track.distance) km = 0;
    frame = requestAnimationFrame(animate);
    render();
  }
  function reset() {
    stop();
    km = 0;
    bearing = null;
    marker?.remove();
    marker = null;
    update();
    org.fitCourses();
  }
  on('flyOpen', 'click', () => {
    if (!dock.hidden) return dismiss();
    dock.hidden = false;
    openButton.setAttribute('aria-expanded', 'true');
    refresh();
    get('flyCourse')?.focus({ preventScroll: true });
  });

  on('flight', 'keydown', (event) => {
    if (event.key === 'Escape') dismiss();
  });
  on('reliefScale', 'input', () => {
    const value = Number(get('reliefScale').value);
    get('reliefValue').textContent = '×' + value;
    get('terrainToggle').checked = true;
    get('terrainToggle').dispatchEvent(new Event('change'));
  });
  for (const [id, pitch] of [
    ['flyFlat', 0],
    ['flyRelief', 64],
  ])
    on(id, 'click', () => {
      stop();
      get('terrainToggle').checked = Boolean(pitch);
      get('terrainToggle').dispatchEvent(new Event('change'));
      map.easeTo({ pitch, duration: 650 });
    });
  on('flySite', 'click', () => {
    stop();
    const edition = org.getEdition();
    const center =
      Number.isFinite(edition.lng) && Number.isFinite(edition.lat)
        ? [edition.lng, edition.lat]
        : track?.sample(0).center;
    if (center) map.flyTo({ center, pitch: 66, zoom: 17.2, bearing: 24, duration: 1400 });
  });
  const interrupt = (event) => {
    if (event.originalEvent) stop();
  };
  for (const type of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart']) map.on(type, interrupt);
  map.on('idle', draw);
  document.addEventListener('trail-courses', refresh, { signal: bindings.signal });
  document.addEventListener('visibilitychange', stop, { signal: bindings.signal });
  closePlayer();
  refresh();
  return () => {
    closePlayer();
    root.unmount();
    openButton.hidden = true;
    bindings.abort();
    map.off('idle', draw);
    for (const type of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart']) map.off(type, interrupt);
  };
}
