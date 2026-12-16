import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { brandLogoUrl, eventBranding, syncThemeControls } from '../../../theme.js';
import { eventName } from '../../../lib/event-name.mjs';
import { OVERVIEW_LABEL } from '../../../lib/organization-pages.mjs';
import { Button, Icon, IconTile, formattedDate, initials } from './Primitives';

const navigationLabels = {
  dashboard: [OVERVIEW_LABEL, 'dashboard'],
  preparation: ['Échéancier', 'calendar'],
  timeline: ['Frise des horaires', 'clock'],
  volunteers: ['Bénévoles', 'users'],
  applications: ['Candidatures', 'checksquare'],
  posts: ['Postes & affectations', 'pin'],
  assignments: ['Affectations', 'checksquare'],
  matching: ['Affectation intelligente', 'checksquare'],
  briefing: ['Convocations', 'mail'],
  organizationTeam: ['Équipe organisation', 'shield'],
  messages: ['Messages', 'mail'],
  courses: ['Parcours GPX', 'route'],
  analysis: ['Analyse des parcours', 'search'],
  map: ['Carte terrain', 'map'],
  terrain: ['Gestion du terrain', 'flag'],
  aidStations: ['Ravitaillements', 'water'],
  owners: ['Propriétaires', 'shield'],
  mapElements: ['Points sur la carte', 'pin'],
  parcels: ['Parcelles', 'layers'],
  equipmentTypes: ['Matériel', 'box'],
  equipment: ['Matériel placé sur la carte', 'pin'],
  inventory: ['Besoins matériels', 'checksquare'],
  supplies: ['Quantités ravitaillements', 'water'],
  logistics: ['Logistique', 'box'],
  providers: ['Prestataires', 'users'],
  raceControl: ['PC course', 'shield'],
  live: ['Simulation des passages', 'clock'],
  roadbook: ['Roadbook', 'file'],
  flows: ['Inscriptions Njuko', 'external'],
  clubs: ['Associations & événements', 'home'],
  users: ['Utilisateurs & rôles', 'users'],
  editions: ['Éditions', 'calendar'],
  audit: ['Journal des changements', 'lock'],
  customization: ['Identité & paramètres', 'settings'],
  club: ['Mon événement', 'settings'],
  providerTypes: ['Types de prestataires', 'users'],
  backup: ['Sauvegardes', 'download'],
  account: ['Mon compte', 'users'],
};

const referenceOrder = {
  Équipe: ['volunteers', 'applications', 'posts', 'matching', 'briefing', 'assignments'],
  'Parcours et terrain': ['courses', 'analysis', 'map', 'terrain', 'aidStations', 'owners'],
  Logistique: ['equipmentTypes', 'logistics', 'providers'],
  Paramètres: ['clubs', 'users', 'editions', 'audit', 'customization'],
};
const groupNames = { 'Parcours et terrain': 'Parcours & terrain', Paramètres: 'Administration' };

function ThemeButton({ label }) {
  return <Button className="kp-icon kp-sm kp-theme-control" data-theme-toggle aria-label={label}
    aria-pressed={globalThis.document?.documentElement.dataset.theme === 'dark'} title={label}>
    <span className="kp-theme-moon"><Icon name="moon" small/></span>
    <span className="kp-theme-sun"><Icon name="sun" small/></span>
  </Button>;
}

function Sidebar({ groups, repo, state, edition, pending, current, collapsed, onToggle, onNavigate, onEdition, onLogout, onCollapse, mobile, onClose, hidden }) {
  const customLogo = eventBranding(state.settings).logo;
  const name = eventName(state.settings);
  const userName = repo.user?.name || 'Mode local';
  const role = { admin: 'Administrateur', organizer: 'Organisateur', viewer: 'Lecture seule' }[repo.user?.role];
  const subtitle = repo.remote ? role || 'Organisation' : 'Sur cet appareil';
  return <aside id={mobile ? undefined : 'overview-sidebar'} hidden={hidden} className={`kp-sidebar${mobile ? ' kp-mobile-side' : ' kp-desktop-side'}`}>
    <div className="kp-side-logo">
      <button type="button" className="kp-logo-link" onClick={() => onNavigate('dashboard')} aria-label={`Kelpost · ${OVERVIEW_LABEL}`}>
        <img className="kp-logo" data-brand-logo data-custom-brand={customLogo ? '' : undefined}
          src={brandLogoUrl(state.settings)} alt={customLogo ? name : 'Kelpost'}/>
      </button>
      {mobile && <Button className="kp-icon kp-sm kp-ghost" icon="x" aria-label="Fermer le menu" onClick={onClose}/>}
    </div>
    <div className="kp-side-caption">KELPOST · ORGANISATION</div>
    <label className="kp-event-switch">
      <IconTile icon="calendar" color="yellow"/>
      <span className="kp-grow"><b>{name}</b><small>{[edition.name, formattedDate(edition.date)].filter(Boolean).join(' · ')}</small></span>
      <Icon name="down" small/>
      <select aria-label="Édition active" value={edition.id} onChange={event => onEdition(event.target.value)}>
        {state.editions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    <nav className="kp-side-nav" aria-label="Navigation organisateur">
      {groups.map(([group, items], index) => {
        const order = referenceOrder[group] || [];
        const rank = id => order.includes(id) ? order.indexOf(id) : order.length;
        const ordered = [...items].sort(([a], [b]) => rank(a) - rank(b));
        const containsCurrent = items.some(([id]) => id === current);
        const open = !collapsed.has(group);
        const groupId = `organizer-${mobile ? 'mobile' : 'desktop'}-group-${index}`;
        return <React.Fragment key={group}>
          <button type="button" className="kp-group-toggle" aria-controls={groupId} aria-expanded={open}
            aria-current={containsCurrent && !open ? 'location' : undefined} onClick={() => onToggle(group)}>
            {groupNames[group] || group}<Icon name={open ? 'down' : 'chevron'} small/>
          </button>
          <div id={groupId} hidden={!open}>
            {ordered.map(([id, title]) => {
              const [text, icon] = navigationLabels[id] || [title, 'info'];
              const label = id === 'messages' ? title : text;
              const active = id === current;
              return <button key={id} type="button" className={`kp-nav-item${active ? ' kp-active' : ''}`}
                data-nav={id} title={label} aria-current={active ? 'page' : undefined} onClick={() => onNavigate(id)}>
                <Icon name={icon}/><span className="kp-nav-label">{label}</span>
                {id === 'applications' && pending > 0 && <b className="kp-nav-count">{pending}</b>}
              </button>;
            })}
          </div>
        </React.Fragment>;
      })}
      {!mobile && <button className="kp-nav-item" type="button" onClick={onCollapse}><Icon name="back"/> Replier le menu latéral</button>}
      {repo.remote && <button className="kp-nav-item" type="button" onClick={onLogout}><Icon name="external"/> Se déconnecter</button>}
    </nav>
    <div className="kp-side-bottom">
      <a className="kp-nav-item kp-public-entry" href="/"><Icon name="eye"/> Espace bénévole <Icon name="external" small/></a>
      <div className="kp-profile">
        <span className="kp-avatar" aria-hidden="true">{initials(userName)}</span>
        <div className="kp-grow"><b>{userName}</b><div className="kp-small kp-muted">{subtitle}</div></div>
        <ThemeButton label="Changer le thème"/>
      </div>
    </div>
  </aside>;
}

function Topbar({ edition, title, menuOpen, desktopCollapsed, onMenu, onExpand, onNavigate }) {
  return <header className="kp-topbar">
    <div className="kp-row">
      <Button className="kp-icon kp-mobile-menu" aria-label="Ouvrir le menu"
        aria-expanded={menuOpen} aria-controls="overview-menu" onClick={onMenu}><Icon name="menu"/></Button>
      {desktopCollapsed && <Button className="kp-icon kp-desktop-expand" icon="menu" aria-label="Afficher le menu latéral"
        aria-expanded="false" aria-controls="overview-sidebar" onClick={onExpand}/>}
      <div className="kp-breadcrumb">
        <span className="kp-hide-mobile">Organisation</span><span className="kp-hide-mobile"><Icon name="chevron" small/></span>
        <strong>{title}</strong>
      </div>
    </div>
    <div className="kp-row">
      <Button className="kp-sm kp-edition-btn" icon="calendar" onClick={() => onNavigate('editions')}>{edition.name}</Button>
      <ThemeButton label="Basculer le thème"/>
      <a className="kp-btn kp-sm kp-public-link" href="/" aria-label="Vue bénévole"><Icon name="eye" small/> Vue bénévole</a>
    </div>
  </header>;
}

function Drawer({ dialog, onClose, onDismiss, children }) {
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 861px)');
    const closeOnDesktop = event => { if (event.matches && dialog.current?.open) onDismiss(); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [dialog, onDismiss]);

  return <dialog id="overview-menu" className="kp-menu-drawer" ref={dialog} aria-label="Menu organisateur"
    onClose={onClose} onCancel={event => { event.preventDefault(); onDismiss(); }}
    onClick={event => { if (event.target === event.currentTarget) onDismiss(); }}>
    {children}
  </dialog>;
}

export function AppShell({ groups, repo, state, edition, pending, current, title, visible, desktopCollapsed, onSidebarToggle, onNavigate, onEdition, onLogout }) {
  const drawer = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => new Set());

  useEffect(() => { syncThemeControls(); }, [menuOpen]);
  useLayoutEffect(() => {
    if (!visible && drawer.current?.open) {
      drawer.current.close();
      setMenuOpen(false);
    }
  }, [visible]);
  const closeMenu = useCallback(() => {
    if (drawer.current?.open) drawer.current.close();
    setMenuOpen(false);
  }, []);
  function openMenu() {
    drawer.current.showModal();
    setMenuOpen(true);
  }
  const sidebarProps = {
    groups, repo, state, edition, pending, current, collapsed, onLogout,
    onCollapse: () => onSidebarToggle?.(true),
    onToggle(group) {
      setCollapsed(previous => {
        const next = new Set(previous);
        if (next.has(group)) next.delete(group);
        else next.add(group);
        return next;
      });
    },
    onNavigate(id) { closeMenu(); onNavigate?.(id); },
    onEdition(id) { closeMenu(); onEdition?.(id); },
  };
  return <>
    <Sidebar {...sidebarProps} hidden={desktopCollapsed}/>
    <div className={`kp-shell${desktopCollapsed ? ' kp-shell-expanded' : ''}`}>
      <Topbar edition={edition} title={title} menuOpen={menuOpen} desktopCollapsed={desktopCollapsed} onMenu={openMenu}
        onExpand={() => onSidebarToggle?.(false)} onNavigate={sidebarProps.onNavigate}/>
    </div>
    <Drawer dialog={drawer} onClose={() => setMenuOpen(Boolean(drawer.current?.open))} onDismiss={closeMenu}>
      <Sidebar {...sidebarProps} mobile onClose={closeMenu}/>
    </Drawer>
  </>;
}
