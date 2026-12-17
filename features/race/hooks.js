import { useEffect, useState } from 'react';
import { loadEditionTraces } from './model.mjs';

export function useWrite({ state, repo, onSave, onReload }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const write = async (next, operation) => {
    setBusy(true); setError(''); setNotice('');
    try {
      if (repo.state && repo.state !== state) throw Error('Les données ont changé. Actualisez avant de réessayer.');
      await onSave(next, operation); setNotice('Modifications enregistrées.');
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
