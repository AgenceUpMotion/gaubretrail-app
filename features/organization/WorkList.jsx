import React from 'react';
import ActionIcon from '../../components/ui/ActionIcon';

export function FilterBar({ options, value, onChange, label }) {
  return (
    <div className="work-filters" role="group" aria-label={label}>
      {options.map(([id, text, count]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          {text} <b>{count}</b>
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
