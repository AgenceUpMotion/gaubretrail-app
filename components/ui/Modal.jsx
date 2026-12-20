'use client';
import React, { useLayoutEffect, useId, useRef } from 'react';

export default function Modal({ title, children, onClose, busy = false, className = '' }) {
  const ref = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      // A child confirmation may still make the opener inert until unmount finishes.
      queueMicrotask(() => {
        if (trigger?.isConnected && document.activeElement === document.body) trigger.focus({ preventScroll: true });
      });
    };
  }, []);
  return <dialog ref={ref} className={`react-dialog ${className}`} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <header className="modal-header"><h2 id={titleId}>{title}</h2><button type="button" className="modal-close" aria-label="Fermer la fiche" disabled={busy} onClick={onClose}>×</button></header>{children}
  </dialog>;
}
