export const speeds = [1, 1.5, 2, 5, 10];

// The dashboard and MapLibre panel have separate React roots but share one clock.
// One simulated minute takes one second at normal speed.
export function createLivePlayback(initialTime = null, onTimeChange) {
  const listeners = new Set();
  let state = { time: initialTime, playing: false, speed: 1 };
  let range, timer, started, origin;

  function publish(changes) {
    const previous = state;
    state = { ...state, ...changes };
    for (const listener of listeners) listener();
    if (previous.time !== state.time) onTimeChange?.(state.time);
  }

  function tick() {
    // Measure elapsed time so slow renders don't accumulate delays.
    const elapsed = (Date.now() - started) * state.speed / 1000;
    const time = Math.min(range.end, origin + Math.floor(elapsed));
    if (time >= range.end) {
      publish({ time, playing: false });
      return;
    }
    timer = setTimeout(tick, Math.ceil((Math.floor(elapsed) + 1 - elapsed) * 1000 / state.speed));
    if (time !== state.time) publish({ time });
  }

  function restart(time, playing, speed = state.speed) {
    clearTimeout(timer);
    if (playing) {
      origin = time;
      started = Date.now();
      timer = setTimeout(tick, Math.ceil(1000 / speed));
    }
    publish({ time, playing, speed });
  }

  function seek(value) {
    if (!range) return;
    const time = Math.max(range.start, Math.min(range.end, value));
    const playing = state.playing && time < range.end;
    if (time !== state.time || playing !== state.playing) restart(time, playing);
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setRange(next) {
      range = next;
      if (range) seek(Number.isFinite(state.time) ? state.time : range.start);
      else restart(null, false);
    },
    seek,
    toggle() {
      if (!range || range.start >= range.end) return;
      restart(state.time >= range.end ? range.start : state.time, !state.playing);
    },
    setSpeed(speed) {
      if (speeds.includes(speed) && state.speed !== speed) restart(state.time, state.playing, speed);
    },
    pause() {
      if (state.playing) restart(state.time, false);
    },
  };
}
