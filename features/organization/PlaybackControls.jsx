import React, { useSyncExternalStore } from 'react';
import { speeds } from './live-playback.mjs';

export default function PlaybackControls({ playback, range }) {
  const { playing, speed, time } = useSyncExternalStore(playback.subscribe, playback.getSnapshot);
  const finished = time >= range.end;
  return <div className="live-playback">
    <button type="button" onClick={playback.toggle} disabled={range.start >= range.end}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
        <path d={playing ? 'M3 2h4v12H3zm6 0h4v12H9z' : 'M3 1l11 7-11 7z'}/>
      </svg>
      {playing ? 'Pause' : finished ? 'Rejouer' : 'Lecture'}
    </button>
    <select aria-label="Vitesse de lecture" value={speed} onChange={event => playback.setSpeed(Number(event.target.value))}>
      {speeds.map(value => <option key={value} value={value}>×{value.toLocaleString('fr-FR')}</option>)}
    </select>
    <small>{speed.toLocaleString('fr-FR')} min de course par seconde</small>
  </div>;
}
