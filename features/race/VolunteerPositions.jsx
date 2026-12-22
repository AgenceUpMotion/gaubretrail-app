import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import ActionIcon from '../../components/ui/ActionIcon';

const PositionMap = lazy(() => import('../portal/MissionMap.jsx').then(m => ({ default: m.MapCanvas })));

export default function VolunteerPositions({ repo, editionId }) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(true);
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(true);
  const [focusId, setFocusId] = useState(null);
  const [now, setNow] = useState(Date.now);
  const map = useRef(null);

  useEffect(() => {
    let active = true, loading = false;
    setRows([]);
    setFocusId(null);
    setError('');
    setOpen(true);
    setPending(true);
    async function load() {
      if (document.hidden || !repo?.request || loading) return;
      loading = true;
      try {
        const result = await repo.request('volunteer-positions?' + new URLSearchParams({ editionId }));
        if (active) {
          const positions = (result.positions || []).filter(p => p.expires > Date.now());
          setRows(positions);
          setFocusId(id => positions.some(p => p.volunteerId === id) ? id : null);
          setError('');
        }
      } catch (e) {
        if (active) {
          setRows([]);
          setError(e.message);
        }
      } finally {
        loading = false;
        if (active) setPending(false);
      }
    }
    void load();
    const timer = setInterval(load, 15000);
    document.addEventListener('visibilitychange', load);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [repo, editionId, retry]);

  useEffect(() => {
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      setRows(old => old.some(p => p.expires <= time) ? old.filter(p => p.expires > time) : old);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const focus = rows.find(p => p.volunteerId === focusId) || null;
  const record = useMemo(() => ({
    courses: [], terrain: [],
    posts: rows.map(p => ({ id: p.volunteerId, number: p.name, name: p.name, lat: p.lat, lng: p.lng })),
  }), [rows]);

  return <section className="pc-nav-panel pc-volunteer-positions" aria-label="Positions GPS">
    <div className="race-section-heading">
      <h2>Positions partagées · {rows.length}</h2>
      {rows.length > 0 && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ActionIcon name="map"/>{open ? 'Fermer la carte' : 'Voir sur la carte'}
      </button>}
    </div>
    <p>Le partage est volontaire. Une position n’est pas une preuve de présence ni un dispositif de secours.</p>
    {pending && <div className="pc-empty" role="status">Chargement des positions…</div>}
    {error && <div className="pc-empty" role="alert">
      {error}
      <button type="button" onClick={() => setRetry(retry + 1)}>Réessayer</button>
    </div>}
    {!pending && !rows.length && !error && <div className="pc-empty" role="status">
      <ActionIcon name="pin"/><strong>Aucune position active</strong>
      Les bénévoles peuvent partager leur position depuis leur espace privé.
    </div>}
    {open && rows.length > 0 && <div ref={map}>
      <Suspense fallback={<p>Chargement de la carte…</p>}>
        <PositionMap record={record} position={focus} pc/>
      </Suspense>
    </div>}
    {rows.length > 0 && <div className="pc-position-list">{rows.map(p => {
      const at = p.capturedAt ?? p.at;
      const mode = p.mode !== 'live' ? 'once' : now - at <= 45000 ? 'live' : 'stale';
      return <article key={p.volunteerId} className="pc-position-row" data-selected={open && focus === p}>
        <div>
          <strong>{p.name}</strong>
          <small><b data-mode={mode}>{{ live: 'GPS en direct', once: 'Position ponctuelle', stale: 'Actualisation en attente' }[mode]}</b>
            {new Date(at).toLocaleTimeString('fr-FR')} · ± {Math.round(p.accuracy)} m</small>
        </div>
        <button type="button" aria-label={`Localiser ${p.name}`} onClick={() => {
          setOpen(true);
          setFocusId(p.volunteerId);
          requestAnimationFrame(() => map.current?.scrollIntoView({ block: 'nearest' }));
        }}><ActionIcon name="pin"/>Localiser</button>
        <a target="_blank" rel="noreferrer" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.lat + ',' + p.lng)}>
          Google Maps <ActionIcon name="arrowUpRight"/>
        </a>
      </article>;
    })}</div>}
  </section>;
}
