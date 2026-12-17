import React from 'react';
import { createPortal } from 'react-dom';
import ActionIcon from '../../components/ui/ActionIcon';

export function WorkActions({ target, children }) {
  const actions = <div className="work-page-actions">{children}</div>;
  return target ? createPortal(actions, target) : actions;
}

export function HeaderButton({ icon, primary, children, ...props }) {
  return (
    <button type="button" className={primary ? 'primary-button' : undefined} {...props}>
      <ActionIcon name={icon} />
      {children}
    </button>
  );
}

export function FilterBar({ options, value, onChange, label }) {
  return (
    <div className="work-filters" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function RowButton({ icon, label, ...props }) {
  return (
    <button type="button" className="work-icon" aria-label={label} title={label} {...props}>
      <ActionIcon name={icon} />
    </button>
  );
}

export function EmptyList({ filtered, reset, children }) {
  return (
    <div className="work-empty">
      {filtered ? (
        <>
          <strong>Aucun résultat pour ces critères</strong>
          <button onClick={reset}>Effacer les filtres</button>
        </>
      ) : (
        children
      )}
    </div>
  );
}

export function Notice({ icon = 'info', children }) {
  return (
    <aside className="work-notice">
      <ActionIcon name={icon} />
      {children}
    </aside>
  );
}
