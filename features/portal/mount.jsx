import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import MyMission from './MyMission';
import Activate from './Activate';
import { PublicPortal, Login, VolunteerStart } from './PublicPortal';
import { syncThemeControls } from '../../theme.js';

export function mountPortal(container, props) {
  container.replaceChildren(); const root = createRoot(container);
  const View = props.repo.volunteerStart ? VolunteerStart : props.repo.personal ? MyMission : props.repo.activation ? Activate : props.repo.requested ? Login : PublicPortal;
  flushSync(() => root.render(<View {...props}/>));
  syncThemeControls();
  return () => root.unmount();
}
