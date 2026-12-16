import { useEffect, useState } from 'react';

export function useResource(repo, path, refreshKey) {
  const [value, setValue] = useState(null);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      const result = await repo.request(path);
      setValue(result);
      return result;
    } catch (failure) {
      setError(failure.message);
      return null;
    }
  }

  useEffect(() => {
    let active = true;
    setValue(null);
    setError('');
    if (!path) return;
    repo.request(path).then(
      result => { if (active) setValue(result); },
      failure => { if (active) setError(failure.message); },
    );
    return () => { active = false; };
  }, [repo, path, refreshKey]);

  return { value, error, setError, load };
}
