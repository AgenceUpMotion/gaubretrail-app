import { useEffect, useState } from 'react';
import { loadEditionTraces } from './model.mjs';

export function useWrite({ state, repo, onSave, onReload }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  // Only an explicit merge function may be reapplied to a newer revision.
  const write = async next => {
    const reconcile = typeof next === 'function' ? next : null;
    setBusy(true); setError(''); setNotice('');
    try {
      try {
        if (repo.state && repo.state !== state) {
          throw Object.assign(Error('Les données ont changé. Actualisez avant de réessayer.'), { status: 409 });
        }
        await onSave(reconcile ? reconcile(state) : next);
      } catch (failure) {
        if (failure.status !== 409 || !reconcile || !onReload) throw failure;
        await onReload();
        if (!repo.state || repo.state === state) throw failure;
        await onSave(reconcile(repo.state));
      }
      setNotice('Modifications enregistrées.');
      try { await onReload?.(); } catch { setError('Enregistrement confirmé. Actualisation impossible, rechargez avant de poursuivre.'); }
      return true;
    } catch (failure) { setError(failure.message); return false; }
    finally { setBusy(false); }
  };
  return { write, busy, error, setError, notice, setNotice };
}

export function useTraces(state, editionId) {
  const [result, setResult] = useState({ traces: {}, warnings: [], loading: true });
  useEffect(() => {
    let active = true;
    setResult({ traces: {}, warnings: [], loading: true });
    loadEditionTraces(state, editionId).then(value => { if (active) setResult({ ...value, loading: false }); });
    return () => { active = false; };
  }, [state.courses, editionId]);
  return result;
}
