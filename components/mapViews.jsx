import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import ActionIcon from './ui/ActionIcon';
import PlaybackControls from '../features/organization/PlaybackControls';

// MapLibre requests controls synchronously, including before the map has loaded.
export function createMapViews() {
  const roots = new Map();
  let disposed = false;
  function render(host, children) {
    if (disposed) return;
    if (!roots.has(host)) roots.set(host, createRoot(host));
    flushSync(() => roots.get(host).render(children));
  }
  function release(host) {
    roots.get(host)?.unmount();
    roots.delete(host);
  }
  return {
    render,
    release,
    dispose() {
      disposed = true;
      // Unmount child views before their portal hosts.
      for (const host of [...roots.keys()].reverse()) release(host);
    },
  };
}

export function MapNotice({ error, back, label }) {
  return error ? (
    <>
      La carte ne peut pas être chargée : {error}{' '}
      <button id="mapLoadBack" onClick={back}>
        Revenir à la {label.toLocaleLowerCase('fr')}
      </button>
    </>
  ) : (
    'Chargement de la carte 3D…'
  );
}

export function LivePanel({ atTime, range, leaders, risks, playback, open, exit }) {
  const plural = leaders.length > 1 ? 's' : '';
  return (
    <>
      <header>
        <span><ActionIcon name="clock" />Simulation Live</span>
        <strong>{atTime.label}</strong>
      </header>
      <p>
        <b>{leaders.length}</b> premier{plural} coureur{plural} en course
      </p>
      <div className={risks.length ? 'live-traffic-map-warning' : 'live-traffic-map-clear'}>
        <ActionIcon name={risks.length ? 'alert' : 'check'} />
        {risks.length
          ? `${risks.length} rapprochement${risks.length > 1 ? 's' : ''} à surveiller`
          : 'Aucun rapprochement à moins de 150 m'}
      </div>
      <div className="live-map-time-controls">
        <button
          data-live-map-shift="-5"
          aria-label="Reculer de 5 minutes"
          onClick={() => playback.seek(atTime.value - 5)}
        >
          −5 min
        </button>
        <input
          id="liveMapTime"
          type="range"
          min={range?.start ?? atTime.value}
          max={range?.end ?? atTime.value}
          value={atTime.value}
          step="1"
          aria-label="Heure simulée"
          aria-valuetext={atTime.label}
          onChange={(e) => playback.seek(Number(e.target.value))}
        />
        <button
          data-live-map-shift="5"
          aria-label="Avancer de 5 minutes"
          onClick={() => playback.seek(atTime.value + 5)}
        >
          +5 min
        </button>
      </div>
      {range && <PlaybackControls playback={playback} range={range}/>}
      <div className="live-map-actions">
        <button className="live-map-dashboard" data-live-map-dashboard onClick={open}>
          Ouvrir le mode Live
        </button>
        <button className="live-map-exit" data-live-map-exit onClick={exit}>
          Quitter le mode Live
        </button>
      </div>
      <small>1 = premier · D = dernier. Touchez un repère pour voir le détail du parcours.</small>
    </>
  );
}

export function VillageDetails({ name, detail }) {
  return (
    <>
      <strong>{name}</strong>
      <span>{detail}</span>
    </>
  );
}
