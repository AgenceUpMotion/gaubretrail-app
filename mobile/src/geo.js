// Coordinates are converted from GeoJSON to {latitude, longitude} in mission.js.
export function regionFor(pins, lines, position, focus) {
  if (focus) return { ...focus, latitudeDelta:0.004, longitudeDelta:0.004 };
  let west=180, east=-180, north=-90, south=90;
  function extend(p) {
    if (!p) return;
    west = Math.min(west,p.longitude);
    east = Math.max(east,p.longitude);
    north = Math.max(north,p.latitude);
    south = Math.min(south,p.latitude);
  }
  pins.forEach(i => extend(i.point));
  lines.forEach(line => line.coordinates.forEach(extend));
  extend(position);
  return { latitude:(north+south)/2, longitude:(west+east)/2,
    latitudeDelta:Math.min(180, Math.max(0.006, (north-south)*1.55)),
    longitudeDelta:Math.min(360, Math.max(0.006, (east-west)*1.42)) };
}

export function project(region) {
  const cosine = Math.cos(region.latitude * Math.PI / 180);
  const scale = Math.min(390 / (region.longitudeDelta * cosine), 285 / region.latitudeDelta);
  return p => [180 + (p.longitude - region.longitude)*scale*cosine, 152 - (p.latitude - region.latitude)*scale];
}

export function distanceLabel(start, end) {
  const rad = Math.PI / 180;
  const a = Math.sin((start.latitude-end.latitude)*rad/2)**2 +
    Math.cos(start.latitude*rad)*Math.cos(end.latitude*rad)*Math.sin((start.longitude-end.longitude)*rad/2)**2;
  const meters = 12742000 * Math.asin(Math.min(1, Math.sqrt(a)));
  return meters < 1000 ? Math.round(meters)+' m' : (meters/1000).toFixed(1).replace('.',',')+' km';
}
