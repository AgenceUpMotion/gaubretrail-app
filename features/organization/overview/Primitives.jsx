import React from 'react';
import { iconPaths } from '../../../lib/ui-icons.mjs';

export function Icon({ name, small }) {
  return <svg className={small ? 'kp-ico kp-small' : 'kp-ico'} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: iconPaths[name] || iconPaths.info }}/>;
}

export function Button({ icon, className = '', children, ...props }) {
  return <button type="button" className={`kp-btn ${className}`} {...props}>
    {icon && <Icon name={icon} small/>}
    {children}
  </button>;
}

export function IconTile({ icon, color = 'mint' }) {
  return <span className={`kp-icon-tile kp-${color}`}><Icon name={icon}/></span>;
}

export function StatusBadge({ tone, icon, children }) {
  return <span className={`kp-chip kp-${tone}`}>
    {icon ? <Icon name={icon} small/> : <i className="kp-dot" aria-hidden="true"/>}
    {children}
  </span>;
}

export function Card({ className = '', children, ...props }) {
  return <article className={`kp-card ${className}`} {...props}>{children}</article>;
}

export function MetricCard({ title, value, description, icon, color, tinted }) {
  return <Card className={`kp-metric${tinted ? ' kp-tinted' : ''}`}>
    <div className="kp-row kp-between"><span className="kp-label">{title}</span><IconTile icon={icon} color={color}/></div>
    <strong className="kp-num">{value}</strong>
    <div className="kp-muted">{description}</div>
  </Card>;
}

export function PageHeader({ date, title, description, children }) {
  return <>
    {date && <div className="kp-row kp-between kp-wrap kp-page-kicker">
      <span className="kp-eyebrow">Préparation de l'événement</span>
      <StatusBadge tone="info" icon="calendar">{date}</StatusBadge>
    </div>}
    <header className="kp-page-title">
      <div><h1>{title}</h1><p>{description}</p></div>
      <div className="kp-row kp-wrap">{children}</div>
    </header>
  </>;
}

export function ProgressBar({ value, max, label }) {
  return <progress className="kp-progress" value={value} max={max || 1} aria-label={label}
    aria-valuetext={max ? `${value} sur ${max}` : 'Aucune place renseignée'}/>;
}

export function EmptyState({ children }) {
  return <p className="kp-muted">{children}</p>;
}

export function DataTable({ label, headings, children }) {
  return <div className="kp-table-wrap">
    <table className="kp-table" aria-label={label}>
      <thead><tr>{headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => [...part][0]).join('').toLocaleUpperCase('fr');
}

export function formattedDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') ?
    new Date(`${value}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
}
