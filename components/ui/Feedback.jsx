import React from 'react';
import ActionIcon from './ActionIcon';

export default function Feedback({ message, kind = 'success', className = '', onDismiss }) {
  if (!message) return null;
  return <div className={`kelpost-feedback ${className}`} data-kind={kind} role={kind === 'error' ? 'alert' : 'status'} aria-live={kind === 'error' ? 'assertive' : 'polite'}>
    <ActionIcon name={kind === 'error' ? 'alert' : kind === 'loading' ? 'refresh' : kind === 'info' ? 'info' : 'check'}/>
    <span>{message}</span>
    {onDismiss && kind !== 'loading' && <button type="button" className="feedback-dismiss" aria-label="Fermer la notification" onClick={onDismiss}><ActionIcon name="x"/></button>}
  </div>;
}
