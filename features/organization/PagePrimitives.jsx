import React, { useState } from 'react';
import ActionIcon from '../../components/ui/ActionIcon';

export function usePageAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function run(task) {
    setBusy(true); setError('');
    try { await task(); return true; }
    catch (failure) { setError(failure.message); return false; }
    finally { setBusy(false); }
  }
  return { busy, error, run };
}
export function PageFeedback({ action }) { return action.error ? <p className="org-error" role="alert">{action.error}</p> : null; }
export function Metrics({ items, className = '' }) {
  return <div className={`volunteer-overview ${className}`}>{items.map(([value, title]) => <article key={title}><b>{value}</b><span>{title}</span></article>)}</div>;
}
export function Sort({ value, onChange, label = 'Trier', ...props }) {
  return <select id="orgSort" aria-label={label} value={value} onChange={event => onChange(event.target.value)} {...props}><option value="asc">Nom A → Z</option><option value="desc">Nom Z → A</option></select>;
}
export function Search({ value, onChange, label = 'Rechercher', placeholder = 'Rechercher…' }) {
  return <input id="orgSearch" type="search" aria-label={label} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} onInput={event => onChange(event.target.value)}/>;
}
export function Select({ value, onChange, options, ...props }) {
  return <select value={value} onChange={event => onChange(event.target.value)} {...props}>{options.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select>;
}
export function IconButton({ icon, children, className = '', ...props }) {
  return <button type="button" className={`icon-action ${className}`} {...props}><ActionIcon name={icon}/>{children}</button>;
}
export function Table({ headings, children, className = 'volunteer-table', ...props }) {
  return <div className="org-table-wrap"><table className={className} {...props}><thead><tr>{headings.map(title => <th key={title}>{title}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export function EmptyRow({ columns, children = 'Aucun élément ne correspond à ces filtres.' }) { return <tr><td colSpan={columns}>{children}</td></tr>; }
