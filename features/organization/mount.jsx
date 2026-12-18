import React from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Applications, Accounts, Account, Backups, Audit } from './Views';
import { Dashboard } from './overview/Dashboard';
import { AppShell } from './overview/AppShell';
import { useResource } from './useResource.mjs';
import VolunteersPage from '../volunteers/VolunteersPage';
import { Briefing } from './Briefing';
import { Matching } from '../planning/Matching';
import { Analysis } from '../analysis/Analysis';
import { Feeds } from '../race/Feeds';
import { Clubs, ClubSettings } from './Club';
import { Roadbook, Timeline, RaceControl, Supplies, Logistics, Preparation } from '../race/Views';
import PostsPage from './PostsPage';
import CoursesPage, { CourseSheet } from './CoursesPage';
import { FieldPage, TerrainPage } from './FieldPages';
import { RecordsPage, EquipmentPage, ProvidersPage, EditionsPage } from './DirectoryPages';
import CustomizationPage from './CustomizationPage';
import { InventoryPage, MessagesPage } from './OperationsPages';
import LivePage from './LivePage';
import { PageHeader } from './overview/Primitives';
import { organizationPages } from '../../lib/organization-pages.mjs';
import NavigationTabs from './NavigationTabs';

const views = { briefing:Briefing, flows:Feeds, clubs:Clubs, club:ClubSettings, users: Accounts, account: Account, backup: Backups, audit: Audit, roadbook: Roadbook, timeline: Timeline, raceControl: RaceControl, supplies: Supplies, logistics: Logistics, preparation: Preparation,
  posts: PostsPage, courses: CoursesPage, aidStations: FieldPage, mapElements: FieldPage, terrain: TerrainPage,
  owners: RecordsPage, equipment: RecordsPage, providerTypes: RecordsPage,
  equipmentTypes: EquipmentPage, providers: ProvidersPage, editions: EditionsPage,
  customization: CustomizationPage, inventory: InventoryPage, messages: MessagesPage, live: LivePage,
};
export const organizationViews = Object.keys(views);
export function mountOrganizationView(container, heading) {
  container.replaceChildren(); const root = createRoot(container), header = heading ? createRoot(heading) : null;
  return { render(props) {
    const View = views[props.view];
    if (!View) throw Error(`Page organisateur inconnue : ${props.view}`);
    const [, title, description] = organizationPages[props.view] || ['', props.title || props.view, ''];
    flushSync(() => {
      header?.render(<PageHeader {...{ title, description }}/>);
      root.render(<><NavigationTabs groups={props.groups} view={props.view} onNavigate={props.onNavigate}/><View key={`${props.view}:${props.editionId}`} {...props}/></>);
    });
  }, unmount() { root.unmount(); header?.unmount(); } };
}

export function mountCourseSheet(dialog, props) {
  dialog.replaceChildren(); const root = createRoot(dialog);
  const close = () => { dialog.close(); };
  dialog.setAttribute('aria-labelledby', 'courseSheetTitle');
  flushSync(() => root.render(<CourseSheet {...props} onClose={close}/>));
  dialog.showModal();
  return { unmount() { root.unmount(); } };
}

function VolunteerDirectory({ repo, editionId, onSave, onReload, createRequest, notice, organizationOnly }) {
  return <>
    {notice?.error && notice.message && <div className="kp-dashboard-notice" role="alert">
      {notice.message}<button type="button" className="kp-btn kp-icon kp-sm kp-ghost" aria-label="Fermer la notification" onClick={notice.dismiss}>×</button>
    </div>}
    <VolunteersPage repository={repo} {...{ editionId, onSave, onReload, createRequest, organizationOnly }}/>
  </>;
}

const overviewViews = {
  dashboard: Dashboard,
  volunteers: VolunteerDirectory,
  organizationTeam: props => <VolunteerDirectory {...props} organizationOnly createRequest={0}/>,
  applications: Applications,
  matching: Matching,
  analysis: Analysis,
};
export const overviewViewNames = Object.keys(overviewViews);

function Organizer({ content, visible, view, repo, state, editionId, desktopCollapsed, ...props }) {
  const edition = state.editions.find(item => item.id === editionId);
  const applications = useResource(repo, visible && repo.capabilities.includes('applications')
    ? `applications?editionId=${encodeURIComponent(editionId)}` : null, view === 'applications');
  const pending = applications.value?.applications?.filter(item => item.status === 'pending').length || 0;
  const View = overviewViews[view];

  return <>
    <AppShell {...props} {...{ repo, state, edition, pending, visible, desktopCollapsed }} current={view}/>
    {visible && View && createPortal(
      <div className={`kp-shell${desktopCollapsed ? ' kp-shell-expanded' : ''}`}>
        <main className="kp-main">
          <NavigationTabs groups={props.groups} view={view} onNavigate={props.onNavigate}/>
          <View key={`${view}:${editionId}`} {...props} {...{ repo, state, editionId, applications }}/>
        </main>
      </div>,
      content,
    )}
  </>;
}

export function mountOrganizer(container, content) {
  const root = createRoot(container);
  return {
    render(props) { root.render(<Organizer {...props} content={content}/>); },
    unmount() { root.unmount(); },
  };
}
