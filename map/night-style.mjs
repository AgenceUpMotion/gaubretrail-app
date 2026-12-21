const water = '#104872';
const woods = '#123e3e';
const road = '#617692';
const ground = '#19263b';

function nightPaint(layer) {
  const id = layer.id.toLowerCase();
  switch (layer.type) {
    case 'background':
      return { 'background-color': ground };
    case 'raster':
      // The fallback has text baked into the tiles. Reverse its luminance
      // ramp so the labels stay light, then compensate for the inverted hues.
      if (id === 'openstreetmap-raster') return {
        'raster-brightness-min': 0.96, 'raster-brightness-max': 0.08,
        'raster-hue-rotate': 180, 'raster-saturation': -0.5,
      };
      return { 'raster-brightness-max': 0.32, 'raster-saturation': -0.5 };
    case 'fill':
      if (/water|lake|ocean|river/.test(id)) return { 'fill-color': water };
      if (/wood|forest/.test(id)) return { 'fill-color': woods };
      if (/building/.test(id)) return { 'fill-color': '#394960', 'fill-outline-color': '#52637c' };
      if (layer.paint?.['fill-pattern']) return { 'fill-opacity': 0.12 };
      if (/grass|park|pitch|cemetery/.test(id)) return { 'fill-color': '#224342' };
      if (/residential|industrial|school|hospital/.test(id)) return { 'fill-color': '#304058' };
      return { 'fill-color': '#223448' };
    case 'fill-extrusion':
      return { 'fill-extrusion-color': '#40526c' };
    case 'line':
      if (/water|river|stream/.test(id)) return { 'line-color': '#286898' };
      if (/casing|outline|case/.test(id)) return { 'line-color': '#101b2c' };
      if (/motorway|trunk|primary/.test(id)) return { 'line-color': '#d9ac73' };
      if (/secondary|tertiary/.test(id)) return { 'line-color': '#92a4bc' };
      if (/path|track|rail|boundary/.test(id)) return { 'line-color': '#465a75' };
      return { 'line-color': road };
    case 'symbol':
      // Route numbers are already printed on light shields.
      if (!layer.layout?.['text-field'] || /shield/.test(id)) return {};
      return {
        'text-color': /water/.test(id) ? '#90d1ff' : /town|city|village/.test(id) ? '#f5f8ff' : '#c4d2e6',
        'text-halo-color': '#0b1528',
        'text-halo-width': 1.4,
      };
    default:
      return {};
  }
}

// Keep the exact daytime expressions, including local overrides. Only the base
// layers and explicitly registered scenery change, never routes or markers.
export function mountMapTheme(map, layers, onChange) {
  const root = document.documentElement;
  const container = map.getContainer();
  const paints = [];
  let dark = root.dataset.theme === 'dark';

  function register(id, properties) {
    for (const [key, night] of Object.entries(properties)) {
      const day = map.getPaintProperty(id, key) ?? null;
      paints.push({ id, key, day, night });
      if (dark) map.setPaintProperty(id, key, night);
    }
  }
  for (const layer of layers) register(layer.id, nightPaint(layer));
  onChange?.(dark);

  const observer = new MutationObserver(() => {
    const next = root.dataset.theme === 'dark';
    const board = container.dataset.courseBoard;
    for (const { id, key, day, night } of paints) {
      if (key === 'background-color' && board) {
        map.setPaintProperty(id, key, next ? '#193839' : '#c5d998');
      } else if (dark !== next || key === 'background-color') {
        map.setPaintProperty(id, key, next ? night : day);
      }
    }
    if (dark !== next) onChange?.(next);
    dark = next;
  });
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  observer.observe(container, { attributes: true, attributeFilter: ['data-course-board'] });
  map.once('remove', () => observer.disconnect());
  return register;
}

export const nightSite = {
  'site-surfaces': {
    'fill-color': ['match', ['get', 'kind'], 'parking', '#394960', 'water', water, 'wood', woods, '#224342'],
  },
  'site-roads': { 'line-color': road },
  'site-hedges': { 'line-color': '#32645c' },
};
