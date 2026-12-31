// The PC components still build the GeoJSON, select the volunteer and control
// the viewport. Only MapLibre's WebGL surface is replaced in the DOM test.
export const setWorkerUrl = () => {};
export class NavigationControl {}
export class LngLatBounds {
  extend() { this.filled = true; }
  isEmpty() { return !this.filled; }
}
export const maps = [];
export class Map {
  constructor({container}) { this.container=container; this.sources={}; maps.push(this); }
  getContainer() { return this.container; }
  once(event, fn) { if (event === 'style.load') queueMicrotask(fn); else if (event === 'remove') this.cleanup=fn; }
  getSource(id) { return this.sources[id]; }
  addSource(id, {data}) { this.sources[id] = {data, setData(value) { this.data=value; }}; }
  remove() { this.removed=true; this.cleanup?.(); }
  easeTo({center}) { this.center=center; }
  getZoom() { return 12; }
  on() {}
  off() {}
  addLayer() {}
  addControl() {}
  fitBounds() {}
}
