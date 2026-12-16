import React from 'react';
import { iconPaths } from '../../lib/ui-icons.mjs';

const paths = {
  search: <><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></>,
  users: <><circle cx="9" cy="7.5" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1m0-16a3.5 3.5 0 0 1 0 7m2 3a5 5 0 0 1 4 5v1"/></>,
  join: <><circle cx="9" cy="7.5" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1m3-14v6m-3-3h6"/></>,
  person: <><circle cx="12" cy="7.5" r="4"/><path d="M4.5 21v-1a6 5 0 0 1 6-5h3a6 5 0 0 1 6 5v1"/></>,
  heart: <path fill="currentColor" d="M12 21 3.5 12C-1 6 6 0 11 5l1 1 1-1C18 0 25 6 20.5 12Z"/>,
  arrowUpRight: <path d="M5 19 19 5M6 5h13v13"/>,
  arrow: <path d="M3 12h17m-7-7 7 7-7 7"/>,
  back: <path d="M21 12H4m7-7-7 7 7 7"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7.5 3v4m9-4v4M3 10h18m-13 5h.2m3.7 0h.2m3.7 0h.2"/></>,
  mission: <><path d="M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M8 14l3 3 5-6"/><rect x="9" y="2" width="6" height="5" rx="1.5"/></>,
  pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/></>,
  map: <path d="M3 5.5 9 3l6 2.5L21 3v15.5L15 21l-6-2.5L3 21zM9 3v15.5M15 5.5V21"/>,
  sun: <><circle cx="12" cy="12" r="4.25"/><path d="M12 1.5V4m0 16v2.5M1.5 12H4m16 0h2.5M4.5 4.5 6.4 6.4m11.2 11.2 1.9 1.9m-15 0 1.9-1.9M17.6 6.4l1.9-1.9"/></>,
  moon: <path d="M20.6 15.1A8.9 8.9 0 0 1 8.9 3.4a9 9 0 1 0 11.7 11.7Z"/>,
  snow: <path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M3.6 10.6l4-1.1-1.1-4m11 13-1.1-4 4-1.1m-16.8 0 4 1.1-1.1 4m11-13-1.1 4 4 1.1"/>,
  refresh: <path d="M21 10a9 9 0 0 0-15-5L3 8m0-6v6h6m-6 6a9 9 0 0 0 15 5l3-3m0 6v-6h-6"/>,
  lock: <><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2"/></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
  eyeOff: <path d="M3 3l18 18M9 5.5 12 5c6.5 0 10 7 10 7s-.8 1.6-2.4 3.2M6 7.5A19 19 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5-1.3M10 10a3 3 0 0 0 4 4"/>,
  alert: <path d="M10.3 4a2 2 0 0 1 3.4 0l8.1 14a2 2 0 0 1-1.7 3H3.9a2 2 0 0 1-1.7-3zM12 10v4m0 3h.01"/>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></>,
  edit: <><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></>,
  active: <><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/></>,
  crown: <><path d="M4 8 8 12l4-7 4 7 4-4-2 11H6L4 8Z"/><path d="M6 21h12"/></>,
  transfer: <><path d="M7 7h11l-3-3"/><path d="M17 17H6l3 3"/><path d="M18 7l-3 3M6 17l3-3"/></>,
  delete: <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6M10 11v5M14 11v5"/>,
};
export default function ActionIcon({ name }) {
  const referenceName = { mission: 'checksquare', arrowUpRight: 'external', chevron: 'down' }[name] || name;
  // Only the static paths bundled with the app are inserted here.
  const content = iconPaths[referenceName];
  return <svg className="action-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...(content ? { dangerouslySetInnerHTML: { __html: content } } : { children: paths[name] })}/>;
}

export function ThemeToggle() {
  return <button type="button" className="theme-toggle" data-theme-toggle aria-label="Mode sombre" aria-pressed={globalThis.document?.documentElement.dataset.theme==='dark'} title="Mode sombre">
    <span className="theme-moon"><ActionIcon name="moon"/></span>
    <span className="theme-sun"><ActionIcon name="sun"/></span>
  </button>;
}
