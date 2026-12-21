import { associationPath } from '../../../lib/association.mjs';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { brandLogoUrl, eventBranding, syncThemeControls } from '../../../theme.js';
import { eventName } from '../../../lib/event-name.mjs';
import { OVERVIEW_LABEL } from '../../../lib/organization-pages.mjs';
import { organizerNavigation, navigationContext, searchNavigation } from '../../../lib/organization-navigation.mjs';
import { Button, Icon, IconTile, formattedDate, initials } from './Primitives';

function ThemeButton({ label }) {
  return <Button className="kp-icon kp-sm kp-theme-control" data-theme-toggle aria-label={label}
    aria-pressed={globalThis.document?.documentElement.dataset.theme === 'dark'} title={label}>
    <span className="kp-theme-moon"><Icon name="moon" small/></span>
    <span className="kp-theme-sun"><Icon name="sun" small/></span>
  </Button>;
}

function Sidebar({ groups, repo, state, edition, pending, current, openGroup, onToggle, onNavigate, onEdition, onLogout, onCollapse, mobile, onClose, hidden }) {
  const [query,setQuery]=useState('');
  const sections=organizerNavigation(groups);
  const results=searchNavigation(groups,query);
  const searching=query.trim().length>0;
  const choose=id=>{setQuery('');onNavigate(id);};
  useEffect(()=>{setQuery('');},[current,hidden]);
  const customLogo = eventBranding(state.settings).logo;
  const name = eventName(state.settings);
  const userName = repo.user?.name || 'Mode local';
  const role = { admin: 'Administrateur', organizer: 'Organisateur', viewer: 'Lecture seule' }[repo.user?.role];
  const superAdmin = repo.capabilities?.includes('clubs');
  const subtitle = superAdmin ? 'Super admin' : repo.remote ? role || 'Organisation' : 'Sur cet appareil';
  return <aside id={mobile ? undefined : 'overview-sidebar'} hidden={hidden} className={`kp-sidebar${mobile ? ' kp-mobile-side' : ' kp-desktop-side'}`}>
    <div className="kp-side-logo">
      <button type="button" className="kp-logo-link" onClick={() => onNavigate('dashboard')} aria-label={`Kelpost · ${OVERVIEW_LABEL}`}>
        <img className="kp-logo" data-brand-logo data-custom-brand={customLogo ? '' : undefined}
          src={brandLogoUrl(state.settings)} alt={customLogo ? name : 'Kelpost'}/>
      </button>
      {mobile && <Button className="kp-icon kp-sm kp-ghost" icon="x" aria-label="Fermer le menu" onClick={onClose}/>}
    </div>
    {superAdmin ? <button type="button" className="kp-side-caption kp-club-switch" onClick={()=>choose('clubs')}><Icon name="home" small/>Changer d’association<Icon name="chevron" small/></button> : <div className="kp-side-caption">KELPOST · ORGANISATION</div>}
    <label className="kp-event-switch">
      <IconTile icon="calendar" color="yellow"/>
      <span className="kp-grow"><b>{name}</b><small>{[edition.name, formattedDate(edition.date)].filter(Boolean).join(' · ')}</small></span>
      <Icon name="down" small/>
      <select aria-label="Édition active" value={edition.id} onChange={event => onEdition(event.target.value)}>
        {state.editions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    <div className="kp-nav-search">
      <Icon name="search" small/>
      <input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Rechercher une page" aria-label="Rechercher dans les menus"
        onKeyDown={event=>{if(event.key==='Escape'&&query){event.stopPropagation();setQuery('');}if(event.key==='Enter'&&results.length){event.preventDefault();choose(results[0].id);}}}/>
    </div>
    <nav className="kp-side-nav kp-organized-nav" aria-label="Navigation organisateur">
      {searching ? <>
        <p className="kp-nav-search-count" role="status">{results.length} résultat(s)</p>
        {results.map(item=><button type="button" className="kp-nav-item kp-search-result" key={item.id} data-nav={item.id} onClick={()=>choose(item.id)}>
          <Icon name={item.icon}/><span className="kp-nav-label"><b>{item.label}</b><small>{item.group}{item.section!==item.label?' · '+item.section:''}</small></span>
        </button>)}
      </> : sections.filter(section=>section.id!=='map').map(section=>{
        const direct=['home','race'].includes(section.id);
        const containsCurrent=section.entries.some(entry=>entry.tabs.some(tab=>tab.id===current));
        const open=openGroup===section.id;
        const groupId='organizer-'+(mobile?'mobile':'desktop')+'-'+section.id;
        const applicationCount=section.entries.some(entry=>entry.tabs.some(tab=>tab.id==='applications'))?pending:0;
        if(direct){
          const entry=section.entries[0];
          return <button key={section.id} type="button" className={'kp-nav-item kp-nav-universe'+(containsCurrent?' kp-active':'')}
            data-nav={entry.id} aria-current={containsCurrent?'page':undefined} onClick={()=>choose(entry.id)}>
            <Icon name={section.icon}/><span className="kp-nav-label">{section.title}</span>
          </button>;
        }
        return <React.Fragment key={section.id}>
          <button type="button" className={'kp-group-toggle kp-nav-universe'+(containsCurrent?' kp-universe-current':'')}
            aria-controls={groupId} aria-expanded={open} aria-current={containsCurrent&&!open?'location':undefined} onClick={()=>onToggle(section.id)}>
            <Icon name={section.icon}/><span className="kp-nav-label">{section.title}</span>
            {!!applicationCount&&!open&&<b className="kp-nav-count">{applicationCount}</b>}
            <Icon name={open?'down':'chevron'} small/>
          </button>
          <div className="kp-nav-submenu" id={groupId} hidden={!open}>
            {section.entries.map(entry=>{
              const active=entry.tabs.some(tab=>tab.id===current);
              const destination=active?current:entry.id;
              return <button type="button" key={entry.id} className={'kp-nav-item'+(active?' kp-active':'')}
                data-nav={destination} title={entry.title} aria-current={active?'location':undefined}
                onClick={()=>choose(destination)}>
                <Icon name={entry.icon}/><span className="kp-nav-label">{entry.title}</span>
                {entry.tabs.some(tab=>tab.id==='applications')&&pending>0&&<b className="kp-nav-count">{pending}</b>}
                {entry.tabs.some(tab=>tab.id==='messages')&&<small className="kp-nav-message-count">{entry.tabs.find(tab=>tab.id==='messages').original.match(/\d+$/)?.[0]||''}</small>}
              </button>;
            })}
          </div>
        </React.Fragment>;
      })}
    </nav>
    <div className="kp-side-bottom">
      {sections.some(section=>section.id==='map')&&<button type="button" className="kp-nav-item kp-public-entry" data-nav="map" onClick={()=>choose('map')}><Icon name="map"/> Carte générale <Icon name="external" small/></button>}
      <a className="kp-nav-item kp-public-entry" href={associationPath('/')}><Icon name="eye"/> Espace bénévole <Icon name="external" small/></a>
      <div className="kp-profile">
        <span className="kp-avatar" aria-hidden="true">{initials(userName)}</span>
        <div className="kp-grow"><b>{userName}</b><div className="kp-small kp-muted">{subtitle}</div></div>
        <ThemeButton label="Changer le thème"/>
      </div>
      <div className="kp-nav-footer-actions">
        {!mobile&&<button type="button" className="kp-nav-item" aria-label="Replier le menu latéral" title="Replier le menu latéral" onClick={onCollapse}><Icon name="back"/> Replier</button>}
        {repo.remote&&<button type="button" className="kp-nav-item" onClick={onLogout}><Icon name="external"/> Déconnexion</button>}
      </div>
    </div>
  </aside>;
}

function Topbar({ edition, title, context, menuOpen, desktopCollapsed, onMenu, onExpand, onNavigate }) {
  return <header className="kp-topbar">
    <div className="kp-row">
      <Button className="kp-icon kp-mobile-menu" aria-label="Ouvrir le menu"
        aria-expanded={menuOpen} aria-controls="overview-menu" onClick={onMenu}><Icon name="menu"/></Button>
      {desktopCollapsed && <Button className="kp-icon kp-desktop-expand" icon="menu" aria-label="Afficher le menu latéral"
        aria-expanded="false" aria-controls="overview-sidebar" onClick={onExpand}/>}
      <div className="kp-breadcrumb">
        <span className="kp-hide-mobile">{context&&context.group.title!==title?context.group.title:'Organisation'}</span><span className="kp-hide-mobile"><Icon name="chevron" small/></span>
        {context?.entry.tabs.length>1&&<><span className="kp-hide-mobile kp-breadcrumb-section">{context.entry.title}</span><span className="kp-hide-mobile"><Icon name="chevron" small/></span></>}
        <strong>{context?.entry.tabs.length>1?context.tab.label:title}</strong>
      </div>
    </div>
    <div className="kp-row">
      <Button className="kp-sm kp-edition-btn" icon="calendar" onClick={() => onNavigate('editions')}>{edition.name}</Button>
      <Button className="kp-sm kp-map-shortcut" icon="map" onClick={()=>onNavigate('map')} aria-label="Ouvrir la carte générale" title="Carte générale">Carte</Button>
      <ThemeButton label="Basculer le thème"/>
      <a className="kp-btn kp-sm kp-public-link" href={associationPath('/')} aria-label="Vue bénévole"><Icon name="eye" small/> Vue bénévole</a>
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
  const context=navigationContext(groups,current);
  const activeGroup=context?.group.id;
  const [openGroup,setOpenGroup]=useState(()=>activeGroup||null);
  useEffect(()=>{setOpenGroup(activeGroup||null);},[current,activeGroup]);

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
    groups, repo, state, edition, pending, current, openGroup, onLogout,
    onCollapse: () => onSidebarToggle?.(true),
    onToggle(group) {setOpenGroup(previous=>previous===group?null:group);},
    onNavigate(id) { setOpenGroup(navigationContext(groups,id)?.group.id||null);closeMenu();onNavigate?.(id); },
    onEdition(id) { closeMenu(); onEdition?.(id); },
  };
  return <>
    <Sidebar {...sidebarProps} hidden={desktopCollapsed}/>
    <div className={`kp-shell${desktopCollapsed ? ' kp-shell-expanded' : ''}`}>
      <Topbar edition={edition} title={title} context={context} menuOpen={menuOpen} desktopCollapsed={desktopCollapsed} onMenu={openMenu}
        onExpand={() => onSidebarToggle?.(false)} onNavigate={sidebarProps.onNavigate}/>
    </div>
    <Drawer dialog={drawer} onClose={() => setMenuOpen(Boolean(drawer.current?.open))} onDismiss={closeMenu}>
      <Sidebar {...sidebarProps} mobile onClose={closeMenu}/>
    </Drawer>
  </>;
}
