'use client';

import { useEffect, useRef, useState } from 'react';
import { mountColorScheme } from '../theme.js';

// A single boot per legacy DOM container, including Strict Mode effect replay.
// Kept in this adapter until the remaining screens have React lifecycles.
const boots = new WeakMap();

export default function ApplicationRuntime({ markup }) {
  const [error, setError] = useState('');
  const shell = useRef(null);

  useEffect(() => {
    let active = true;
    const container = shell.current;
    if (!boots.has(container)) boots.set(container, { users: 0, promise: import('../portal.js').then(module => module.startPortal()) });
    const boot = boots.get(container);
    boot.users++;
    boot.promise.catch(() => {
      if (active) setError("L’application n’a pas pu être initialisée. Vérifiez le serveur puis rechargez la page.");
    });
    return () => {
      active = false; boot.users--;
      // Strict Mode replays effects synchronously; dispose only on an actual unmount.
      queueMicrotask(() => { if (!boot.users && !boot.disposed) { boot.disposed = true; boots.delete(container); boot.promise.then(runtime => runtime.dispose?.()).catch(() => {}); } });
    };
  }, []);

  useEffect(() => {
    const normalizeEntryLink = (event) => {
      const link = event.target.closest('a[href]');
      if (!link) return;
      const destination = new URL(link.href, window.location.origin);
      if (destination.origin !== window.location.origin || destination.pathname !== '/index.html') return;
      event.preventDefault();
      window.location.assign(`/${destination.search}${destination.hash}`);
    };

    const disposeTheme = mountColorScheme(document);
    document.addEventListener('click', normalizeEntryLink);
    return () => { disposeTheme(); document.removeEventListener('click', normalizeEntryLink); };
  }, []);

  return (
    <>
      <div ref={shell} id="next-app-shell" dangerouslySetInnerHTML={{ __html: markup }} />
      {error ? <p className="next-runtime-error" role="alert">{error}</p> : null}
    </>
  );
}
