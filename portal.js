import { editionKey } from './lib/association.mjs';
import { createElement } from 'react';
import { createMapViews, MapNotice } from './components/mapViews';
import { openRepository } from './repository.js';

import { createMapHost } from './map-host.js';
import { applyBranding, applySeasonTheme } from './theme.js';
import { mountPortal } from './features/portal/mount';
import { preferredEdition } from './features/portal/PublicPortal';
import { OVERVIEW_LABEL } from './lib/organization-pages.mjs';
const $ = (id) => document.getElementById(id);
export async function startPortal({ loadMap = () => import('./app.js') } = {}) {
  const notices = createMapViews();
  const repo = await openRepository(),
    params = new URLSearchParams(location.search),
    portal = $('portal'),
    host = createMapHost();
  let organization = null,
    mapModule = null,
    mapTask = null,
    unmountPublic = null;
  if (repo.personal || repo.volunteerStart) return { repo, dispose: mountPortal(portal, { repo }) };
  if (repo.activation) {
    const token = new URLSearchParams(location.hash.slice(1)).get('activation');
    history.replaceState(null, '', location.pathname);
    const dispose = mountPortal(portal, { repo, token, activate: repo.activate });
    return { repo, dispose };
  }
  if (repo.independent) document.body.dataset.independentClub = 'true';
  if (repo.requested) {
    const editionId = preferredEdition(repo.state, params.get('edition'), localStorage.getItem(editionKey()));
    if (editionId) localStorage.setItem(editionKey(), editionId);
    applySeasonTheme(repo.state.editions.find(e => e.id === editionId)?.season);
    applyBranding(repo.state.settings);
  }
  const personalToken = new URLSearchParams(location.hash.slice(1)).get('message');
  if (personalToken) history.replaceState(null, '', location.pathname + location.search);
  const bootOrganization = async () => {
    if (organization) return organization;
    const [{ initOrganization }, { initManagement }] = await Promise.all([
      import('./organization.jsx'),
      import('./management.jsx'),
    ]);
    organization = await initOrganization({
      repository: repo,
      map: host.map,
      maplibregl: host.maplibregl,
      personalToken,
      onMapRequested: () => showMap(),
      onEditionChange: () => {
        if (mapModule && organization) mapModule.connectOrganization(organization);
      },
      initTerrain: (options) => initManagement({ map: host.map, maplibregl: host.maplibregl, ...options }),
    });
    return organization;
  };
  async function showMap() {
    portal.hidden = true;
    document.body.classList.remove('portal-view');
    // The full-screen map replaces a scrollable page, often reached below the fold.
    document.scrollingElement?.scrollTo?.({ top: 0, left: 0, behavior: 'instant' });
    if (mapTask) {
      try {
        await mapTask;
        mapModule?.map.resize();
      } catch {}
      return;
    }
    const notice = document.createElement('div');
    notice.id = 'mapLoadNotice';
    notice.className = 'map-load-notice';
    notice.setAttribute('role', 'status');
    document.body.append(notice);
    notices.render(notice, createElement(MapNotice));
    const dismiss = () => {
      notices.release(notice);
      notice.remove();
    };
    mapTask = (async () => {
      await bootOrganization();
      let timeout;
      try {
        const module = await Promise.race([
          (async () => {
            const m = await loadMap();
            await m.ready;
            return m;
          })(),
          new Promise(
            (_, reject) => (timeout = setTimeout(() => reject(Error('Chargement trop long.')), 25000)),
          ),
        ]);
        mapModule = module;
        module.connectOrganization(organization);
        host.attach(module.map, module.maplibregl);
        await organization.refreshMap();
        module.map.resize();
        await organization.fitCourses();
        dismiss();
      } finally {
        clearTimeout(timeout);
      }
    })();
    try {
      await mapTask;
    } catch (e) {
      mapTask = null;
      notices.render(
        notice,
        createElement(MapNotice, {
          error: e.message,
          label: OVERVIEW_LABEL,
          back: () => {
            dismiss();
            organization?.open('dashboard');
          },
        }),
      );
      console.warn('Carte indisponible', e);
    }
  }
  if (repo.admin) {
    portal.hidden = true;
    document.body.classList.remove('portal-view');
    await bootOrganization();
    if (params.has('map')) await showMap();
  } else {
    portal.hidden = false;
    document.body.classList.add('portal-view');
    unmountPublic = mountPortal(portal, { repo });
  }
  return {
    repo,
    ...(repo.admin ? { showMap } : {}),
    dispose() {
      notices.dispose();
      $('mapLoadNotice')?.remove();
      unmountPublic?.();
      organization?.dispose?.();
      host.dispose();
      if (mapModule?.dispose) mapModule.dispose();
      else mapModule?.map?.remove();
    },
  };
}
