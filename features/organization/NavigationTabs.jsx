import React from 'react';
import { navigationContext } from '../../lib/organization-navigation.mjs';

// These are page navigation links, not ARIA tabs: each opens an existing view.
export default function NavigationTabs({groups,view,onNavigate}){
  const context=navigationContext(groups,view);
  if(!context||context.entry.tabs.length<2)return null;
  return <nav className="kp-section-tabs" aria-label={'Sous-menu '+context.entry.title}>
    {context.entry.tabs.map(tab=><button type="button" key={tab.id} data-section-nav={tab.id}
      aria-current={tab.id===view?'page':undefined} onClick={()=>{if(tab.id!==view)onNavigate?.(tab.id);}}>
      {tab.label}
    </button>)}
  </nav>;
}
