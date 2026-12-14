import React from 'react';
import { createRoot } from 'react-dom/client';
import { Dashboard, Applications, Accounts, Account, Backups, Audit } from './Views';
import { Briefing } from './Briefing';
import { Feeds } from '../race/Feeds';
import { Clubs, ClubSettings } from './Club';
import { Roadbook, Timeline, RaceControl, Supplies, Logistics, Preparation } from '../race/Views';

const views = { briefing:Briefing, flows:Feeds, clubs:Clubs, club:ClubSettings, dashboard: Dashboard, applications: Applications, users: Accounts, account: Account, backup: Backups, audit: Audit, roadbook: Roadbook, timeline: Timeline, raceControl: RaceControl, supplies: Supplies, logistics: Logistics, preparation: Preparation };
export const organizationViews = Object.keys(views);
export function mountOrganizationView(container) {
  container.replaceChildren(); const root = createRoot(container);
  return { render(props) { const View = views[props.view]; root.render(<View key={`${props.view}:${props.editionId}`} {...props}/>); }, unmount() { root.unmount(); } };
}
