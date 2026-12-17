import { createPortal } from 'react-dom';
import React, { useState, useRef } from 'react';
import { createMapViews, LivePanel } from './components/mapViews';
import { participates } from './lib/participation.mjs';
import { createCadastreSession } from './map/cadastre.mjs';
import CadastreTools from './features/organization/CadastreTools';
import ParcelOwnerPicker from './features/organization/ParcelOwnerPicker';
import ActionIcon from './components/ui/ActionIcon';
import {
  kilometerFeatures,
  courseColor,
  traceSegments,
  routeProfile,
  nearestProfileIndex,
} from './map/kilometers.mjs';
import {
  followUpKeys,
  parcelContactHistory,
  ownerForEdition,
  updateFollowUp,
} from './lib/owner-followup.mjs';
import { pictograms } from './map/pictograms.mjs';
import { applyTerrainOptions } from './map/terrain-controls.mjs';
import { OVERVIEW_LABEL } from './lib/organization-pages.mjs';
import { eventName } from './lib/event-name.mjs';
import {
  mountOrganizer,
  mountOrganizationView,
  mountCourseSheet,
  organizationViews,
  overviewViewNames,
} from './features/organization/mount';
import {
  globalCollections as globalKeys,
  postTypes,
  inferPostType,
  equipmentGroups,
  equipmentGroup as inferEquipmentGroup,
  ownerFields,
} from './features/organization/page-model.mjs';
import { fetchCourseTrace } from './features/race/model.mjs';
import { openRepository } from './repository.js';
import {
  uid,
  scoped,
  label,
  normalize,
  coordinates,
  coverage,
  conflicts,
  legacyState,
  acceptLegacy,
  profile,
  validate,
  estimatePresence,
  routePosition,
  clockMinutes,
  durationMinutes,
  formatClock,
  runnerPassageAt,
  runnerProgressAt,
  coordinateAtProgress,
} from './domain.js';
import { applyBranding, applySeasonTheme } from './theme.js';
import {
  ensureOperationalLayers,
  operationalFeatureCollections,
  setOperationalData,
} from './map/operational-layers.js';
import { POST_STATUS, postMarkerUrl } from './map/post-markers.mjs';
import { createLiveMarkerElement, liveRunnerPairAt, toggleLiveMarkerDetails } from './map/live-markers.jsx';
const byId = (id) => document.getElementById(id);
const download = (name, data, type = 'application/json') => {
  const url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const ownerAgreementLabels = ownerFields.agreementStatus[1];
const ownerThankedLabels = ownerFields.thankedStatus[1];
const ownerRoleLabels = ownerFields.landRole[1];
const summer2026PostTemplate = [
  ['A', 'Départ 4 Courses', 6, [['07:25', '09:40']]],
  ['B', 'La Grande Nallière', 2, [['07:50', '08:15']]],
  [
    'C',
    'Route de Saint Martin',
    3,
    [
      ['08:20', '09:05'],
      ['09:15', '09:30'],
      ['09:45', '10:10'],
    ],
  ],
  [
    'D',
    'Bifurcation 1 - Le Sourdy',
    2,
    [
      ['08:20', '09:05'],
      ['09:15', '09:30'],
      ['09:45', '10:10'],
    ],
  ],
  ['E', 'Ravito 1', 4, [['08:45', '10:10']]],
  ['F', 'Bifurcation 2 - La Delinière', 2, [['08:45', '10:15']]],
  ['G', 'La Combretière', 2, [['09:00', '10:15']]],
  ['H', 'La Terrière', 2, [['09:15', '10:45']]],
  ['I', 'Ravito 2', 3, [['09:15', '10:45']]],
  ['J', 'Route de Chambretaud', 3, [['09:22', '10:45']]],
  ['K', 'La Grillière', 2, [['09:34', '11:05']]],
  ['L', 'Bas de la Samilière', 2, [['09:38', '11:15']]],
  ['M', 'Ravito 3', 3, [['09:42', '11:23']]],
  ['N', "Pont de l'autoroute", 2, [['09:44', '11:25']]],
  ['O', 'Emainjardières', 2, [['09:46', '11:27']]],
  ['P', 'La Suzelle', 2, [['09:50', '11:40']]],
  ['Q', 'Route des Herbiers', 4, [['09:50', '11:55']]],
  ['R', 'Rond-Point des Herbiers', 4, [['09:50', '11:55']]],
  ['S', 'Ravito 4', 3, [['09:50', '12:00']]],
  ['T', 'Rue du bocage', 2, [['09:50', '12:05']]],
  ['U', 'Route de Bazoges', 4, [['09:50', '12:10']]],
  ['V', 'Rue du Chêne', 2, [['09:55', '12:15']]],
  ['W', 'Rue des Gatolières', 2, [['09:55', '12:20']]],
  ['X', 'Rue du Verdien', 2, [['09:55', '12:25']]],
  ['Y', 'Rue des bois - arrivée', 2, [['09:55', '12:30']]],
  ['7A', 'Route de Saint Martin', 2, [['09:50', '10:30']]],
  ['7B', 'Route des Landes - arrivée', 3, [['09:55', '10:40']]],
  ['14A', 'Vallée de la Rainetière', 2, [['09:42', '10:22']]],
  ['14B', 'Rond-Point de Chambretaud', 3, [['09:48', '10:37']]],
  ['26A', 'Route de la Verrie', 4, [['08:30', '08:45']]],
  ['BAR1', 'Bar 1', 11, [['10:15', '13:00']]],
  ['BAR2', 'Bar 2', 11, [['11:15', '14:00']]],
].map(([number, name, required, timeSlots]) => ({
  id: `summer-2026-post-${number.toLowerCase()}`,
  editionId: 'summer-2026',
  number,
  name,
  required,
  timeSlots,
  start: timeSlots[0][0],
  end: timeSlots.at(-1)[1],
  description: 'Besoin Été 2026',
  instructions: `Présence prévue : ${timeSlots.map(([start, end]) => `${start}–${end}`).join(' puis ')}`,
  courseIds: [],
  publicVisible: false,
}));
const postHours = (post) =>
  post.timeSlots?.length
    ? post.timeSlots.map(([start, end]) => `${start}–${end}`).join(' puis ')
    : post.start && post.end
      ? `${post.start}–${post.end}`
      : '—';
const assignmentHours = (assignment) =>
  assignment.start && assignment.end
    ? `${assignment.start}–${assignment.end}`
    : assignment.scheduleLabel || 'Horaire à préciser';
const publicDateLabel = (value) => {
  if (!value) return 'Date à préciser';
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
};
async function fetchJsonRequired(url, label = 'fichier JSON') {
  const response = await fetch(url, { cache: 'no-store' }),
    text = await response.text();
  if (!response.ok) throw Error(`${label} introuvable : ${url} (${response.status}).`);
  try {
    return JSON.parse(text);
  } catch {
    throw Error(`${label} invalide : ${url} renvoie du HTML au lieu de JSON.`);
  }
}
export async function initOrganization({
  map,
  maplibregl,
  initTerrain,
  onEditionChange,
  personalToken,
  onMapRequested = () => {},
  repository,
}) {
  const repo = repository || (await openRepository()),
    forms = await fetchJsonRequired('./data/forms.json', 'configuration des formulaires');
  const views = createMapViews(),
    paint = views.render;
  paint(
    byId('postStatusLegend'),
    Object.entries(POST_STATUS).map(([status, { label }]) => (
      <span key={status}>
        <img src={postMarkerUrl(status)} alt="" />
        {label}
      </span>
    )),
  );
  const params = new URLSearchParams(location.search);
  let state = repo.state,
    editionId =
      state.editions.find(
        (e) => e.id === (params.get('edition') || localStorage.getItem('gaubretrail-edition')),
      )?.id || state.editions[0].id;
  for (const key of ['equipment', 'providers'])
    for (const record of state[key] || []) delete record.editionId;
  let tab = 'dashboard',
    routeLayers = [],
    liveMarkers = [],
    terrain = null,
    picking = null,
    parcelMode = false,
    profileMarker = null,
    liveTime = null,
    liveCourseId = '';
  const traces = new Map(),
    visibility = new Map(),
    scheduleEstimates = new Map(),
    scheduleLoads = new Map();
  let busy = false,
    courseFocusGeneration = 0;
  let organizationView = null,
    courseSheetView = null,
    volunteerCreateRequest = 0;
  if (params.get('route'))
    for (const c of scoped(state, 'courses', editionId))
      visibility.set(c.id, String(c.distance) === params.get('route'));
  const edition = () => state.editions.find((e) => e.id === editionId),
    rows = (key) => (globalKeys.includes(key) ? state[key] : scoped(state, key, editionId));
  const volunteerEditionIds = (volunteer) => {
    if (Array.isArray(volunteer.editionIds)) return volunteer.editionIds;
    const assigned = [
      ...new Set(state.assignments.filter((a) => a.volunteerId === volunteer.id).map((a) => a.editionId)),
    ];
    return assigned.length ? assigned : state.editions.map((e) => e.id);
  };
  const volunteerInEdition = (volunteer, id = editionId) =>
    Boolean(volunteer.organizationMember) || volunteerEditionIds(volunteer).includes(id);
  const editionVolunteers = () =>
    state.volunteers.filter((volunteer) => !volunteer.organizationMember && volunteerInEdition(volunteer));
  const providerPoints = (provider) => {
    const points =
      Array.isArray(provider?.mapPoints) && provider.mapPoints.length ? provider.mapPoints : [provider];
    return points.filter(coordinates);
  };
  const providerEditionDetails = (provider) => provider?.editionDetails?.[editionId] || {};
  const toggleEnabled = (id) => byId(id)?.checked ?? true;
  const ref = (key, id) => state[key].find((r) => r.id === id),
    name = (key, id) => label(ref(key, id));
  const equipmentGroupOf = (item) => item?.equipmentGroup || inferEquipmentGroup(item);
  // Landowner information is reserved for organisers: it is neither rendered
  // nor offered as a filter on the public volunteer map.
  if (!repo.admin) {
    byId('ownersToggle').checked = false;
    byId('ownersToggleControl').hidden = true;
  }
  // The organizer must stay outside the map shell, which becomes inert while it is open.
  const shell = document.createDocumentFragment();
  function closeBackdrop(event) {
    if (event.target === event.currentTarget &&
        !event.currentTarget.querySelector('.course-edit-form, #entityForm[aria-busy="true"]'))
      event.currentTarget.close();
  }
  paint(
    shell,
    <>
      {createPortal(
        <>
          <div className="kelpost-overview org-navigation" hidden />
          <section id="organization" hidden>
            <div className="org-shell">
              <main className="org-main">
                {repo.admin && !repo.remote ? (
                  <aside className="org-notice local-storage-notice">
                    Mode local · Vos modifications restent dans ce navigateur.{' '}
                    <button id="localBackup" onClick={() => open('backup')}>
                      Sauvegarder / publier
                    </button>
                  </aside>
                ) : (
                  ''
                )}
                <div id="orgPageHeading" className="reference-page-heading">
                  <div></div>
                  <div id="orgPageActions"></div>
                </div>
                <div id="orgStatus" role="status"></div>
                <div id="orgContent"></div>
              </main>
            </div>
          </section>
          <div id="kelpost-overview" className="kelpost-overview" hidden />
          <dialog
            id="orgDialog"
            onClick={closeBackdrop}
            onCancel={(event) => {
              if (event.currentTarget.querySelector('#entityForm[aria-busy="true"]'))
                event.preventDefault();
            }}
            onClose={(event) => {
              if (!event.currentTarget.open) event.currentTarget.removeAttribute('aria-labelledby');
            }}
          />
          <dialog id="missionDialog" onClick={closeBackdrop} />
        </>,
        document.body,
      )}
      {createPortal(
        <>
          <div id="interactiveProfile" hidden />
          <div className="org-map-tools" />
          <aside id="mapDetailPanel" className="map-detail-panel" hidden />
          <aside id="liveTrafficPanel" hidden />
        </>,
        document.querySelector('.map-stage'),
      )}
    </>,
  );
  const root = byId('organization'),
    referenceHost = byId('kelpost-overview'),
    navigationHost = root.previousElementSibling;
  const heading = byId('orgPageHeading'),
    [headingText, headingActions] = heading.children;
  const dialog = byId('orgDialog'),
    publicDialog = byId('missionDialog'),
    profileBox = byId('interactiveProfile');
  const mapTools = document.querySelector('.org-map-tools'),
    mapDetail = byId('mapDetailPanel'),
    liveTrafficPanel = byId('liveTrafficPanel');
  let organizerView = null;
  const mobileViewport = window.matchMedia('(max-width: 860px)');
  function setSidebarCollapsed(collapsed) {
    root.classList.toggle('sidebar-collapsed', collapsed);
    renderShell();
  }
  function renderTools(actions = null) {
    paint(
      mapTools,
      <>
        <button id="coursePicker" onClick={openCoursePicker} aria-haspopup="dialog">
          <ActionIcon name="mountain" />
          Parcours &amp; profils
        </button>
        {repo.admin && !actions && (
          <button id="cadastreToggle" onClick={() => beginParcelSelection()}>
            Cadastre · Associer une parcelle
          </button>
        )}
        {actions}
      </>,
    );
  }
  renderTools();
  let savedNoticeTimer;
  const status = (message, error = false) => {
    clearTimeout(savedNoticeTimer);
    const notice = byId('orgStatus');
    notice.className = `kelpost-feedback feedback-toast ${error ? 'org-error' : 'org-notice'}`;
    notice.dataset.kind = error ? 'error' : 'success';
    notice.setAttribute('role', error ? 'alert' : 'status');
    paint(
      notice,
      message ? (
        <>
          <ActionIcon name={error ? 'alert' : 'check'} />
          <span>{message}</span>
          <button
            type="button"
            className="feedback-dismiss"
            aria-label="Fermer la notification"
            onClick={() => paint(notice, null)}
          >
            <ActionIcon name="x" />
          </button>
        </>
      ) : null,
    );
  };
  async function commit(next, operation) {
    if (busy) throw Error('Enregistrement en cours.');
    busy = true;
    try {
      const saved = await repo.save(next, operation);
      state = repo.state;
      // The map drawer also holds a copy of the active edition's interventions.
      if (saved?.snapshot || operation?.refreshTerrain) terrain?.replaceState(legacyState(state, editionId));
      scheduleEstimates.clear();
      scheduleLoads.clear();
      status(repo.remote ? 'Enregistré sur le serveur.' : 'Enregistré sur cet appareil.');
      const savedNotice = byId('orgStatus');
      savedNoticeTimer = setTimeout(() => {
        if (savedNotice.isConnected) paint(savedNotice, null);
      }, 3500);
      render();
      renderMap();
    } finally {
      busy = false;
    }
  }
  const mutate = async (fn, operation) => {
    const next = structuredClone(state);
    fn(next);
    await commit(next, operation);
  };
  function setOrganizerVisible(visible) {
    root.hidden = !visible;
    document.body.classList.toggle('dashboard-view', visible);
    const mapShell = byId('next-app-shell');
    if (mapShell) {
      mapShell.inert = visible;
      if (visible) mapShell.setAttribute('aria-hidden', 'true');
      else mapShell.removeAttribute('aria-hidden');
    }
  }
  function close() {
    setOrganizerVisible(false);
    renderShell();
    return onMapRequested();
  }
  function open(nextTab = tab) {
    if (!canDiscardParcels()) return false;
    if (parcelMode) endParcelSelection();
    if (picking?.kind === 'polygon') cancelPick();
    const changed = tab !== nextTab;
    if (changed) {
      const notice = byId('orgStatus');
      if (notice.dataset.kind === 'success') {
        clearTimeout(savedNoticeTimer);
        paint(notice, null);
      }
      courseSheetView?.unmount();
      courseSheetView = null;
      dialog.close();
    }
    tab = nextTab;
    setOrganizerVisible(true);
    render();
    if (changed) {
      root.querySelector('.org-main').scrollTop = 0;
      referenceHost.scrollTop = 0;
    }
    return true;
  }
  function navigate(destination, postId) {
    if (['matching', 'analysis'].includes(destination) && repo.user?.role === 'viewer') return;
    if (destination === 'map') {
      close();
      return;
    }
    if (!open(destination)) return;
    if (destination === 'posts' && postId) focusPostAssignments(postId);
  }
  function focusPostAssignments(postId) {
    const details = byId(`post-assignments-${postId}`);
    if (!details) return;
    details.open = true;
    details.querySelector('summary').focus();
    details.scrollIntoView?.({ block: 'nearest' });
  }

  byId('managerButton').textContent = repo.admin ? 'Administration' : 'Organisation';
  byId('managerButton').onclick = () => {
    if (repo.admin) open();
    else location.href = '/?admin=1';
  };
  function navigationGroups() {
    const groups = [
      [
        'Pilotage',
        [
          ['dashboard', OVERVIEW_LABEL],
          ['preparation', 'Échéancier'],
          ['timeline', 'Frise des horaires'],
        ],
      ],
      [
        'Équipe',
        [
          ['volunteers', 'Bénévoles'],
          ...(repo.remote ? [['applications', 'Candidatures']] : []),
          ['posts', 'Postes'],
          ...(repo.user?.role !== 'viewer' ? [['matching', 'Affectation intelligente']] : []),
          ['briefing', 'Convocations'],
          ['organizationTeam', 'Équipe organisation'],
          ...(repo.remote
            ? [['messages', `Messages · ${rows('messages').filter((m) => m.status === 'nouveau').length}`]]
            : []),
        ],
      ],
      [
        'Parcours et terrain',
        [
          ['courses', 'Parcours'],
          ...(repo.user?.role !== 'viewer' ? [['analysis', 'Analyse des parcours']] : []),
          ['map', 'Carte interactive'],
          ['aidStations', 'Ravitaillements'],
          ['mapElements', 'Points sur la carte'],
          ['terrain', 'Gestion du terrain'],
          ['owners', 'Propriétaires & parcelles'],
        ],
      ],
      [
        'Logistique',
        [
          ['equipmentTypes', 'Matériel'],
          ['equipment', 'Matériel placé sur la carte'],
          ['inventory', 'Besoins matériels'],
          ['supplies', 'Quantités ravitaillements'],
          ['logistics', 'Livraisons et retours'],
          ['providers', 'Prestataires'],
        ],
      ],
      [
        'Jour J',
        [
          ['raceControl', 'PC course'],
          ['live', 'Simulation des passages'],
          ['roadbook', 'Roadbook'],
        ],
      ],
      ['Connecteurs', [['flows', 'Inscriptions Njuko']]],
      [
        'Paramètres',
        [
          ...(repo.capabilities.includes('clubs') ? [['clubs', 'Associations']] : []),
          ['club', 'Mon événement'],
          ['customization', 'Personnalisation'],
          ['editions', 'Éditions'],
          ['providerTypes', 'Types de prestataires'],
          ...(repo.user?.role === 'admin' ? [['users', 'Utilisateurs']] : []),
          ['backup', 'Sauvegardes'],
          ['audit', 'Journal des changements'],
          ...(repo.remote ? [['account', 'Mon compte']] : []),
        ],
      ],
    ];
    const restricted = {
      applications: 'applications',
      messages: 'conversations',
      account: 'accounts',
      users: 'accounts',
      audit: 'audit',
      backup: 'backups',
    };
    return groups
      .map(([title, items]) => [
        title,
        items.filter(([id]) => !restricted[id] || repo.capabilities.includes(restricted[id])),
      ])
      .filter(([, items]) => items.length);
  }
  async function logout() {
    try {
      await repo.request('logout', 'POST');
      location.href = '/?admin=1';
    } catch (error) {
      status(error.message, true);
      renderShell();
    }
  }
  async function reloadOrganization() {
    state = await repo.reload();
    terrain?.replaceState(legacyState(state, editionId));
    if (!state.editions.some((item) => item.id === editionId)) {
      updateEditionOptions();
      selectEdition(state.editions[0].id, false);
      return;
    }
    render();
    renderMap();
  }
  function selectEdition(id, focus = true) {
    if (!state.editions.some((e) => e.id === id)) return;
    if (parcelMode && (id === editionId || !canDiscardParcels())) {
      byId('editionSelect').value = editionId;
      return;
    }
    if (picking) cancelPick();
    if (parcelMode) endParcelSelection();
    if (dialog.open) dialog.close();
    editionId = id;
    localStorage.setItem('gaubretrail-edition', id);
    applySeasonTheme(edition().season);
    byId('publicVolunteerSearch').value = '';
    paint(byId('publicVolunteerResults'), null);
    publicDialog.close();
    profileBox.hidden = true;
    profileMarker?.remove();
    byId('editionSelect').value = id;
    terrain?.replaceState(legacyState(state, id));
    onEditionChange(edition().season, edition());
    updateCourseOptions();
    if (focus && coordinates(edition()))
      map.flyTo({ center: [edition().lng, edition().lat], zoom: 16.7, pitch: 58, duration: 1100 });
    render();
    renderMap();
  }
  function currentPageTitle() {
    return (
      {
        matching: 'Affectation intelligente',
        analysis: 'Analyse des parcours',
        briefing: 'Convocations',
        flows: 'Inscriptions Njuko',
        club: 'Mon événement',
        clubs: 'Associations',
        dashboard: OVERVIEW_LABEL,
        organizationTeam: 'Équipe organisation',
        applications: 'Candidatures',
        users: 'Utilisateurs',
        account: 'Mon compte',
        audit: 'Journal des changements',
        inventory: 'Matériel nécessaire',
        backup: 'Sauvegardes',
        mapElements: 'Points sur la carte',
        terrain: 'Gestion du terrain',
        owners: 'Propriétaires & parcelles',
        live: 'Mode Live',
        customization: 'Personnalisation',
        roadbook: 'Roadbook',
        timeline: 'Frise des horaires',
        raceControl: 'PC course',
        supplies: 'Quantités ravitaillements',
        logistics: 'Livraisons et retours',
        preparation: 'Échéancier',
      }[tab] ||
      forms[tab]?.title ||
      tab
    );
  }
  function renderShell() {
    const visible = !root.hidden;
    const showReference = visible && overviewViewNames.includes(tab);
    navigationHost.hidden = !visible;
    referenceHost.hidden = !showReference;
    root.classList.toggle('overview-open', showReference);
    if (!visible && !organizerView) return;
    organizerView ||= mountOrganizer(navigationHost, referenceHost);
    const notification = byId('orgStatus');
    organizerView.render({
      visible,
      view: tab,
      title: currentPageTitle(),
      repo,
      state,
      editionId,
      groups: navigationGroups(),
      createRequest: volunteerCreateRequest,
      desktopCollapsed: root.classList.contains('sidebar-collapsed'),
      onSidebarToggle: setSidebarCollapsed,
      onNavigate: navigate,
      onEdition: (id) => selectEdition(id, !mobileViewport.matches),
      onLogout: logout,
      onCreate: createEntity,
      onSave: commit,
      onEditPost: (post) => edit('posts', post),
      onMap: close,
      loadTrace: getTrace,
      visibleCourses: isVisible,
      onReload: reloadOrganization,
      onMapPoint: async (point, key) => {
        await close();
        if (root.hidden) showPoint(point, key);
      },
      notice: {
        message: notification.querySelector('span')?.textContent,
        error: notification.dataset.kind === 'error',
        dismiss: () => {
          paint(notification, null);
          renderShell();
        },
      },
    });
  }
  function render() {
    applyTerrainOptions(state.settings?.terrainOptions, !repo.independent);
    const flat = byId('terrainToggle').disabled;
    paint(
      document.querySelector('.view-badge'),
      flat ? (
        'Carte 2D'
      ) : (
        <>
          <span>⛰</span> Carte 3D
        </>
      ),
    );
    paint(
      document.querySelector('.panel-intro'),
      flat
        ? 'Choisissez une distance puis explorez le tracé sur la carte.'
        : 'Choisissez une distance puis explorez le tracé en relief.',
    );
    if (!repo.admin) return;
    if (!organizationViews.includes(tab) && organizationView) {
      organizationView.unmount();
      organizationView = null;
    }
    applyBranding(state.settings);
    root.dataset.view = tab;
    heading.hidden = overviewViewNames.includes(tab);
    renderShell();
    if (overviewViewNames.includes(tab)) return;
    organizationView ||= mountOrganizationView(byId('orgContent'), headingText);
    organizationView.render({
      view: tab,
      title: currentPageTitle(),
      repo,
      state,
      editionId,
      forms,
      groups: navigationGroups(),
      api: pageApi(),
      headingActions,
      onSave: commit,
      onNavigate: navigate,
      onMap: close,
      onReload: reloadOrganization,
      onCreate: createEntity,
    });
  }
  function parcelBounds(geometry) {
    const points = geometry.coordinates.flat(geometry.type === 'Polygon' ? 1 : 2);
    const bounds = new maplibregl.LngLatBounds(points[0], points[0]);
    for (const point of points) bounds.extend(point);
    return bounds;
  }
  function pageApi() {
    return {
      edit,
      save: commit,
      mutate,
      getState: () => state,
      dialog,
      loadTrace: getTrace,
      isVisible,
      closeMap: close,
      drawParcel: async (ownerId) => {
        await close();
        beginParcelSelection(ownerId);
        drawParcel();
      },
      pickParcel: async (ownerId) => {
        await close();
        beginParcelSelection(ownerId);
      },
      importTrace,
      applySchedules: applyEstimatedSchedules,
      estimate: (id) => scheduleEstimates.get(id),
      refreshEstimates: refreshPostEstimates,
      courseSheet: (course, canEdit) => {
        courseSheetView?.unmount();
        views.release(dialog);
        courseSheetView = mountCourseSheet(dialog, { course, canEdit, api: pageApi() });
      },
      map: async (item, key) => {
        await close();
        if (key === 'courses') await focusCourse(item);
        else if (key === 'parcels') {
          const bounds = parcelBounds(item.geometry);
          if (!byId('ownersToggle').checked) {
            byId('ownersToggle').checked = true;
            await renderMap();
          }
          map.stop();
          const [[west, south], [east, north]] = bounds.toArray();
          openMapDetail({ ...item, lng: (west + east) / 2, lat: (north + south) / 2 }, key);
          const compact = window.matchMedia('(max-width: 800px)').matches;
          map.fitBounds(bounds, {
            maxZoom: 18,
            pitch: 0,
            padding: compact
              ? { top: 60, left: 30, right: 30, bottom: 220 }
              : { top: 80, left: 60, right: 390, bottom: 80 },
          });
        } else showPoint(item, key, key === 'posts' ? 16 : undefined);
      },
      profile: async (course) => {
        await close();
        await showProfile(course);
      },
      toggleVisible: async (item, key) => {
        const nextVisibility = key === 'courses' ? !isVisible(item) : item.visible === false;
        const previous = visibility.get(item.id);
        if (key === 'courses') visibility.delete(item.id);
        try {
          await mutate((next) => {
            next[key].find((value) => value.id === item.id).visible = nextVisibility;
          });
        } catch (error) {
          if (key === 'courses' && previous !== undefined) visibility.set(item.id, previous);
          throw error;
        }
      },
      deleteField: async (item, key) => {
        if (
          key === 'courses' &&
          ['posts', 'aidStations', 'mapElements'].some((collection) =>
            state[collection].some((point) => point.courseIds?.includes(item.id)),
          )
        )
          throw Error('Retirez d’abord ce parcours des postes et points qui lui sont liés.');
        if (!confirm(`Supprimer définitivement « ${item.name} » ?`)) return false;
        await mutate((next) => {
          next[key] = next[key].filter((value) => value.id !== item.id);
        });
        return true;
      },
      summerMissing: () =>
        editionId === 'summer-2026' &&
        summer2026PostTemplate.some(
          (post) =>
            !state.posts.some(
              (existing) =>
                existing.id === post.id ||
                (existing.editionId === post.editionId && String(existing.number) === String(post.number)),
            ),
        ),
      loadSummerPosts: () =>
        mutate((next) => {
          const missing = summer2026PostTemplate.filter(
            (post) =>
              !next.posts.some(
                (existing) =>
                  existing.id === post.id ||
                  (existing.editionId === post.editionId && String(existing.number) === String(post.number)),
              ),
          );
          next.posts.push(...structuredClone(missing));
        }),
      operations: () => state.operations?.[editionId] || {},
      manageTerrain: async (kind) => {
        await close();
        terrain?.open(kind);
      },
      focusOperation: async (kind, id) => {
        await close();
        terrain?.focusOperation(kind, id);
      },
      operation: async (kind, id, action, changes) => {
        const collection = { sign: 'signs', brush: 'brushZones', marking: 'markingSections' }[kind];
        await mutate((next) => {
          if (action === 'create' && collection) {
            next.operations ??= {};
            const data = (next.operations[editionId] ??= {});
            const entries = (data[collection] ??= []);
            if (entries.some((entry) => entry.id === id)) throw Error('Cette intervention existe déjà.');
            entries.push({ ...changes, id });
            return;
          }
          const list = next.operations?.[editionId]?.[collection];
          const item = list?.find((entry) => entry.id === id);
          if (!item) throw Error('Cette intervention n’est plus disponible.');
          if (action === 'delete') list.splice(list.indexOf(item), 1);
          else if (action === 'done' && kind === 'brush') {
            item.done = !item.done;
            item.inProgress = false;
          }
          else if (action === 'edit') Object.assign(item, changes);
          else throw Error('Action terrain inconnue.');
        }, action === 'delete' ? { refreshTerrain: true } : { editionId, collection, id, refreshTerrain: true });
      },
      getLive: () => ({ time: liveTime, courseId: liveCourseId }),
      setLive: (time, id) => {
        liveTime = time;
        liveCourseId = id;
        renderMap();
      },
      showLeaders: async (courses) => {
        for (const course of courses) visibility.set(course.id, true);
        await close();
        await renderMap();
        await focusVisibleCourses();
      },
    };
  }
  function createEntity(key) {
    if (key === 'volunteers') {
      volunteerCreateRequest++;
      open(key);
    } else if (open(key)) {
      edit(key);
    }
  }
  const volunteerSortName = (volunteer) => `${volunteer.lastName || ''} ${volunteer.firstName || ''}`;
  function rowName(key, record) {
    return key === 'posts'
      ? `Poste ${record.number} · ${record.name}`
      : key === 'equipment'
        ? record.name || name('equipmentTypes', record.typeId)
        : label(record);
  }
  function EquipmentRow({ item, selected, field }) {
    const [checked, check] = useState(selected.has(item.id));
    const quantity = useRef(null);
    return (
      <label>
        <input
          data-equipment-check
          type="checkbox"
          name={field}
          value={item.id}
          checked={checked}
          onChange={(e) => {
            check(e.target.checked);
            if (e.target.checked) queueMicrotask(() => quantity.current?.focus());
          }}
        />
        <span>
          {item.name}
          <small>{item.availableQuantity == null ? 'Stock à renseigner' : item.availableQuantity + ' disponible(s)'}</small>
        </span>
        <input
          ref={quantity}
          required={checked}
          data-equipment-quantity={item.id}
          name={field + 'Quantity:' + item.id}
          type="number"
          min="1"
          step="1"
          defaultValue={selected.get(item.id) || 1}
          disabled={!checked}
          aria-label={'Quantité nécessaire de ' + item.name}
        />
      </label>
    );
  }
  function fieldView([key, title, type, required], r, collection) {
    const value = r[key] ?? (type === 'color' ? '#16875f' : '');
    const caption = title + (required ? ' *' : '');
    if (type === 'courses' && collection === 'parcels') return (
      <fieldset key={key} className="parcel-courses">
        <legend>{title}</legend>
        {rows('courses').map((course) => (
          <label key={course.id} className="org-check">
            <input type="checkbox" name={key} value={course.id} defaultChecked={value.includes(course.id)} />
            {course.name}
          </label>
        ))}
        {!rows('courses').length && <small>Aucun parcours pour cette édition.</small>}
      </fieldset>
    );
    if (type === 'editions')
      return (
        <fieldset key={key} className="edition-checkboxes">
          <legend>{caption}</legend>
          {state.editions.map((item) => (
            <label key={item.id}>
              <input name={key} type="checkbox" value={item.id} defaultChecked={value.includes(item.id)} />{' '}
              {item.name}
            </label>
          ))}
        </fieldset>
      );
    if (type === 'equipmentNeeds') {
      const selected = new Map((r[key] || []).map((need) => [need.typeId, need.quantity]));
      const groups = equipmentGroups
        .map((group) => {
          const items = state.equipmentTypes
            .filter((item) => equipmentGroupOf(item) === group)
            .sort((a, b) =>
              String(a.name || '').localeCompare(String(b.name || ''), 'fr', { numeric: true }),
            );
          if (!items.length) return null;
          return (
            <section key={group} className="equipment-needs-group">
              <h4>{group}</h4>
              {items.map((item) => (
                <EquipmentRow key={item.id} item={item} selected={selected} field={key} />
              ))}
            </section>
          );
        })
        .filter(Boolean);
      return (
        <fieldset key={key} className="equipment-needs">
          <legend>{title}</legend>
          <p>
            Sélectionnez le matériel du catalogue et indiquez
            la quantité nécessaire.
          </p>
          {groups.length ? (
            groups
          ) : (
            <p className="org-muted">
              Aucun matériel enregistré. Ajoutez-le depuis Logistique → Matériel.
            </p>
          )}
          {r.equipmentNeeded && (
            <small className="legacy-equipment">Ancienne saisie : {r.equipmentNeeded}</small>
          )}
        </fieldset>
      );
    }
    let input, options;
    const lists = {
      season: { summer: 'Été', winter: 'Hiver' },
      ownerAgreement: ownerAgreementLabels,
      ownerThanked: ownerThankedLabels,
      ownerRole: ownerRoleLabels,
    };
    if (lists[type]) options = Object.entries(lists[type]);
    if (type === 'postType' || type === 'equipmentGroup')
      options = (type === 'postType' ? postTypes : equipmentGroups).map((v) => [v, v]);
    if (type === 'courses') options = rows('courses').map((c) => [c.id, c.name]);
    if (type.startsWith('ref:')) {
      const collection = type.slice(4),
        members = collection === 'organizationMembers';
      const records = members
        ? state.volunteers
            .filter((v) => (v.active && v.organizationMember) || v.id === value)
            .sort((a, b) => label(a).localeCompare(label(b), 'fr'))
        : collection === 'volunteers'
          ? [...new Set([...editionVolunteers(), ...state.volunteers.filter((v) => v.organizationMember)])]
          : rows(collection);
      options = [
        ['', members ? 'Non attribué' : 'Choisir…'],
        ...records
          .filter((v) => collection !== 'volunteers' || participates(v,editionId) || v.id === value)
          .map((v) => [v.id, collection === 'posts' ? 'Poste ' + v.number + ' · ' + v.name : label(v)]),
      ];
    }
    const defaults = { ownerAgreement: 'to_contact', ownerThanked: 'todo', ownerRole: 'owner', courses: [] };
    if (options)
      input = (
        <select
          name={key}
          required={!!required}
          multiple={type === 'courses'}
          defaultValue={value || defaults[type]}
        >
          {options.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      );
    else if (type === 'checkbox') input = <input type="checkbox" name={key} defaultChecked={!!value} />;
    else if (type === 'textarea') input = <textarea name={key} rows="3" defaultValue={value} />;
    else if (collection === 'mapElements' && key === 'kind')
      input = (
        <>
          <input name={key} list="pointKinds" defaultValue={value} required={!!required} />
          <datalist id="pointKinds">
            {pictograms.map(([id, label]) => (
              <option key={id} value={label} />
            ))}
          </datalist>
        </>
      );
    else if (type === 'duration')
      input = (
        <input
          name={key}
          type="text"
          pattern="[0-9]{1,3}:[0-5][0-9]"
          placeholder="0:45"
          defaultValue={value}
          required={!!required}
        />
      );
    else
      input = (
        <input
          name={key}
          type={type === 'integer' ? 'number' : type}
          step={type === 'number' ? 'any' : type === 'integer' ? 1 : undefined}
          min={key === 'lat' ? -90 : key === 'lng' ? -180 : type === 'integer' ? 0 : undefined}
          max={key === 'lat' ? 90 : key === 'lng' ? 180 : undefined}
          defaultValue={value}
          required={!!required}
        />
      );
    return (
      <label key={key} className={type === 'checkbox' ? 'org-check' : ''}>
        {caption}
        {input}
      </label>
    );
  }
  function Checkpoint({ number, point, remove }) {
    const [required, setRequired] = useState(false);
    const validate = (e) =>
      setRequired(
        [...e.currentTarget.querySelectorAll('input')].some(
          (input) => input.value.trim() || input.validity.badInput,
        ),
      );
    return (
      <div
        onInput={validate}
        className="course-edit-checkpoint"
        role="group"
        aria-label={'Point ' + number}
        data-course-checkpoint
      >
        <header>
          <strong>Point {number}</strong>
          <button
            type="button"
            className="course-edit-icon-button"
            data-remove-checkpoint
            onClick={remove}
            aria-label={'Retirer le point ' + number}
            title="Retirer ce point"
          >
            <ActionIcon name="x" />
          </button>
        </header>
        <div className="course-edit-checkpoint-fields">
          <label>
            Kilomètre
            <input
              name="intermediateKm"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              placeholder="Ex. 5,5"
              required={required}
              defaultValue={point.km ?? ''}
            />
          </label>
          <label>
            Premier coureur
            <input
              name="intermediateFirst"
              type="text"
              pattern="[0-9]{1,3}:[0-5][0-9]"
              placeholder="0:25"
              required={required}
              defaultValue={point.firstDuration || ''}
            />
          </label>
          <label>
            Dernier coureur
            <input
              name="intermediateLast"
              type="text"
              pattern="[0-9]{1,3}:[0-5][0-9]"
              placeholder="1:10"
              required={required}
              defaultValue={point.lastDuration || ''}
            />
          </label>
        </div>
      </div>
    );
  }
  function CourseEditor({ course, submit }) {
    const [saving, setSaving] = useState(false);
    const [points, setPoints] = useState(() =>
      (course.intermediateTimes || []).map((point) => ({ ...point, key: uid() })),
    );
    const [times, setTimes] = useState(course);
    const departure = clockMinutes(times.departureTime),
      first = durationMinutes(times.firstDuration),
      last = durationMinutes(times.lastDuration);
    const valid = Number.isFinite(departure) && first > 0 && last >= first;
    const arrival = (duration) => {
      const { time, dayOffset } = formatClock(departure + duration);
      return dayOffset ? time + ' (+' + dayOffset + ' j)' : time;
    };
    function changeTime(e) {
      const { name, value } = e.target;
      if (['departureTime', 'firstDuration', 'lastDuration'].includes(name))
        setTimes((prev) => ({ ...prev, [name]: value }));
    }
    function removePoint(point, index) {
      setPoints(points.filter((p) => p !== point));
      queueMicrotask(() =>
        (
          dialog.querySelectorAll('[data-remove-checkpoint]')[Math.max(0, index - 1)] ||
          dialog.querySelector('[data-add-checkpoint]')
        )?.focus(),
      );
    }

    const activeEdition = edition();
    const fields = new Map(forms.courses.fields.map((field) => [field[0], field]));
    const field = (name, title) => {
      const [, label, type, required] = fields.get(name);
      return fieldView([name, title ?? label, type, required], course);
    };
    const linked = course.id
      ? ['posts', 'aidStations', 'mapElements'].flatMap((key) =>
          state[key]
            .filter((point) => point.courseIds?.includes(course.id))
            .map((point) => `${forms[key].title} · ${point.name}`),
        )
      : [];
    return (
      <form
        aria-busy={saving}
        onSubmit={(e) => submit(e, setSaving)}
        onInput={changeTime}
        id="entityForm"
        className="org-form course-edit-form"
      >
        <header className="course-edit-header">
          <div>
            <span className="course-edit-edition">
              <ActionIcon name={'calendar'} />
              {activeEdition.name}
            </span>
            <h2 id="courseEditTitle" tabIndex="-1">
              {course.id ? 'Modifier le parcours' : 'Créer un parcours'}
            </h2>
            {course.id ? <p>{course.name}</p> : ''}
          </div>
          <button
            type="button"
            className="course-edit-icon-button"
            disabled={saving}
            data-course-edit-close
            onClick={() => dialog.close()}
            aria-label="Fermer"
          >
            <ActionIcon name={'x'} />
          </button>
        </header>
        <div
          className="course-edit-body"
          inert={saving}
          onInvalidCapture={(event) => {
            const details = event.target.closest('details');
            if (details) details.open = true;
          }}
        >
          <section className="course-edit-card" aria-labelledby="courseEditSchedule">
            <h3 id="courseEditSchedule">
              <span className="reference-icon-tile mint">
                <ActionIcon name={'clock'} />
              </span>
              Horaires de course
            </h3>
            <div className="course-edit-fields">
              {field('date', 'Date de départ')}
              {field('departureTime')}
            </div>
            {activeEdition.date ? (
              <p className="course-edit-hint">Date de l’édition · {publicDateLabel(activeEdition.date)}</p>
            ) : (
              ''
            )}
            <fieldset className="course-edit-durations" aria-describedby="courseEditTimeHint">
              <legend>Temps à l’arrivée</legend>
              <p id="courseEditTimeHint" className="course-edit-hint">
                Temps écoulé depuis le départ, au format h:mm.
              </p>
              <div className="course-edit-fields">
                {field('firstDuration', 'Premier coureur')}
                {field('lastDuration', 'Dernier coureur')}
              </div>
            </fieldset>
            <div className="course-edit-arrival" data-course-arrival hidden={!valid}>
              <span>Arrivées estimées</span>
              <strong>
                <output aria-label="Heures d’arrivée estimées">
                  {valid ? arrival(first) + ' – ' + arrival(last) : ''}
                </output>
              </strong>
            </div>
          </section>
          <section className="course-edit-card" aria-labelledby="courseEditCheckpoints">
            <header className="course-edit-section-heading">
              <h3 id="courseEditCheckpoints">
                <span className="reference-icon-tile yellow">
                  <ActionIcon name={'pin'} />
                </span>
                Temps intermédiaires
              </h3>
              <span data-checkpoint-count className="course-edit-count">
                {points.length} / 2
              </span>
            </header>
            <p className="course-edit-hint">
              Indiquez le kilomètre du point et les temps écoulés depuis le départ.
            </p>
            <div className="course-edit-checkpoints">
              {points.map((point, index) => (
                <Checkpoint
                  key={point.key}
                  point={point}
                  number={index + 1}
                  remove={() => removePoint(point, index)}
                />
              ))}
            </div>
            <button
              type="button"
              className="course-edit-add"
              data-add-checkpoint
              hidden={points.length >= 2}
              onClick={() => {
                if (points.length < 2) setPoints([...points, { key: uid() }]);
                queueMicrotask(() =>
                  dialog.querySelector('[data-course-checkpoint]:last-child input')?.focus(),
                );
              }}
            >
              <ActionIcon name={'plus'} />
              Ajouter un point
            </button>
          </section>
          <section className="course-edit-card" aria-labelledby="courseEditDetails">
            <h3 id="courseEditDetails">
              <span className="reference-icon-tile pink">
                <ActionIcon name={'route'} />
              </span>
              Caractéristiques du parcours
            </h3>
            <div className="course-edit-metrics">
              <div className="course-edit-name">{field('name', 'Nom du parcours')}</div>
              {field('participants', 'Coureurs prévus')}
              {field('distance')}
              {field('gain')}
              {field('loss')}
            </div>
          </section>
          <details className="course-edit-settings">
            <summary>
              <ActionIcon name={'settings'} />
              Présence bénévole et affichage
            </summary>
            <div className="course-edit-settings-body">
              <div className="course-edit-fields">
                {field('volunteerLeadMinutes', 'Avant le premier passage (min)')}
                {field('volunteerTailMinutes', 'Après le dernier passage (min)')}
              </div>
              <div className="course-edit-display">
                {field('color', 'Couleur du tracé')}
                {field('visible')}
              </div>
              {field('notes', 'Notes sur le parcours')}
            </div>
          </details>
          {linked.length ? (
            <details className="course-edit-settings">
              <summary>
                <ActionIcon name={'pin'} />
                Points liés au parcours <span className="course-edit-count">{linked.length}</span>
              </summary>
              <ul>
                {linked.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
            </details>
          ) : (
            ''
          )}
        </div>
        <footer className="course-edit-footer">
          <p id="entityError" role="alert" tabIndex="-1"></p>
          <div>
            <button type="button" id="entityCancel" disabled={saving} onClick={() => dialog.close()}>
              Annuler
            </button>
            <button type="submit" disabled={saving}>
              <ActionIcon name={'check'} />
              <span>{saving ? 'Enregistrement…' : 'Enregistrer'}</span>
            </button>
          </div>
        </footer>
      </form>
    );
  }

  function ProviderDetails({ record: r }) {
    const currentDetails = providerEditionDetails(r);
    const [points, setPoints] = useState(() => providerPoints(r).map((p) => ({ ...p, id: p.id || uid() })));
    const history = Object.entries(r.editionDetails || {}).map(([id, details]) => (
      <li key={id}>
        {name('editions', id)} ·{' '}
        {Number.isFinite(details?.cost)
          ? Number(details.cost).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
          : 'Coût non renseigné'}{' '}
        · {details?.validated ? 'Validé' : 'À valider'}
      </li>
    ));
    const pointRow = (point) => (
      <article key={point.id} className="provider-map-point" data-provider-map-point>
        <input type="hidden" name="providerPointId" defaultValue={point.id || uid()} />
        <header>
          <span className="provider-point-title">
            <i>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12Z" />
                <circle cx="12" cy="9" r="2.3" />
              </svg>
            </i>
            <strong>Emplacement</strong>
          </span>
          <button
            className="provider-point-remove"
            type="button"
            data-remove-provider-point
            onClick={() => setPoints(points.filter((p) => p !== point))}
            aria-label="Retirer ce point"
            title="Retirer ce point"
          >
            ×
          </button>
        </header>
        <div className="provider-point-fields">
          <label className="provider-point-name">
            <span>Nom du point</span>
            <input
              name="providerPointLabel"
              defaultValue={point.label || ''}
              placeholder="Ex. Arrivée, km 12…"
            />
          </label>
          <label>
            <span>Latitude</span>
            <input name="providerPointLat" type="number" step="any" defaultValue={point.lat} required />
          </label>
          <label>
            <span>Longitude</span>
            <input name="providerPointLng" type="number" step="any" defaultValue={point.lng} required />
          </label>
        </div>
      </article>
    );
    return (
      <section className="provider-edition-details">
        <h3>{edition().name} · engagement</h3>
        <label>
          Coût TTC (€)
          <input
            name="providerEditionCost"
            type="number"
            min="0"
            step="0.01"
            defaultValue={currentDetails.cost ?? ''}
          />
        </label>
        <label>
          Statut
          <select
            defaultValue={currentDetails.validated ? 'validated' : 'pending'}
            name="providerEditionValidated"
          >
            <option value="pending">À valider</option>
            <option value="validated">Validé</option>
          </select>
        </label>
        <div className="provider-points-heading">
          <div>
            <span className="eyebrow">CARTE</span>
            <h3>Points attribués</h3>
            <p>Ajoutez tous les endroits où ce photographe doit intervenir.</p>
          </div>
          <button
            type="button"
            id="addProviderMapPoint"
            onClick={() => {
              setPoints([...points, { id: uid() }]);
              queueMicrotask(() =>
                dialog
                  .querySelector('[data-provider-map-point]:last-child [name="providerPointLabel"]')
                  ?.focus(),
              );
            }}
          >
            <b>+</b> Ajouter un emplacement
          </button>
        </div>
        <div id="providerMapPoints" className="provider-map-points">
          {points.map(pointRow)}
        </div>
        <h3>Historique des éditions</h3>
        <ul>{history.length ? history : <li>Aucun historique d’édition.</li>}</ul>
      </section>
    );
  }
  function OwnerEditor({ record, submit }) {
    const [saving, setSaving] = useState(false);
    const [agreementStatus, setAgreementStatus] = useState(
      Object.hasOwn(ownerAgreementLabels, record.agreementStatus) ? record.agreementStatus : 'to_contact',
    );
    const parcels = state.parcels.filter((p) => p.ownerId === record.id);
    const current = parcels.filter((p) => p.editionId === editionId);
    const previous = parcels.filter((p) => p.editionId !== editionId);
    const existingReferences = new Set(rows('parcels').map((p) => p.cadastralId).filter(Boolean));
    const reusable = [...new Map(previous.filter((p) => !existingReferences.has(p.cadastralId))
      .map((p) => [p.cadastralId || p.id, p])).values()];
    const contact = ref('owners', record.id);
    const legacy = contact && ((contact.agreementStatus && contact.agreementStatus !== 'to_contact') ||
      contact.thankedStatus === 'done' || contact.referentId);
    const history = state.editions.filter((e) => e.id !== editionId && contact?.editionDetails?.[e.id]);
    const [dirty, setDirty] = useState(false);
    const [managing, setManaging] = useState(false);
    const busy = saving || managing;
    async function manage(task) {
      if (busy) return;
      if (dirty && !confirm('Quitter la fiche sans enregistrer les modifications en cours ?')) return;
      const error = byId('entityError');
      error.textContent = '';
      setManaging(true);
      try { await task(); }
      catch (failure) { if (error.isConnected) error.textContent = failure.message; }
      finally { setManaging(false); }
    }
    const reopen = () => edit('owners', ref('owners', record.id));
    const fields = (keys) => keys.map((key) =>
      fieldView(forms.owners.fields.find(([field]) => field === key), record, 'owners'),
    );
    const parcelList = (items, editable = false) => (
      <ul className="owner-edit-parcels">
        {items.map((p) => (
          <li key={p.id}>
            <img src="/assets/kelpost-map/parcelle.svg" alt="" />
            <div>
              <strong>{p.name || p.cadastralId || 'Parcelle sans référence'}</strong>
              <small>{[p.cadastralId !== p.name && p.cadastralId, p.kind, name('editions', p.editionId)].filter(Boolean).join(' · ')}</small>
              {editable && <div className="owner-edit-parcel-actions">
                {p.geometry && <button type="button" disabled={busy} onClick={() => manage(async () => {
                  await pageApi().map(p, 'parcels');
                  dialog.close();
                })}>Carte</button>}
                <button type="button" disabled={busy} onClick={() => manage(() => edit('parcels', p))}>Modifier la parcelle</button>
                <button type="button" disabled={busy} aria-label={'Supprimer ' + p.name} onClick={() => {
                  if (confirm('Supprimer la parcelle « ' + p.name + ' » de cette édition ?'))
                    manage(async () => {
                      await mutate((next) => { next.parcels = next.parcels.filter((item) => item.id !== p.id); });
                      reopen();
                    });
                }}><ActionIcon name="delete" /></button>
              </div>}
            </div>
          </li>
        ))}
      </ul>
    );
    return (
      <form id="entityForm" className="org-form owner-edit-form" aria-busy={busy}
        onChange={() => setDirty(true)} onSubmit={(event) => submit(event, setSaving)}>
        <header className="owner-edit-header">
          <div>
            <p className="owner-edit-kicker">Agriculteurs / Propriétaires</p>
            <h2 id="ownerEditTitle" tabIndex={-1}>{record.id ? 'Modifier le contact' : 'Ajouter un contact'}</h2>
            {record.id && <p className="owner-edit-name">{label(record)}</p>}
          </div>
          <button type="button" className="owner-edit-close" aria-label="Fermer" disabled={busy}
            onClick={() => dialog.close()}><ActionIcon name="x" /></button>
        </header>
        <div className="owner-edit-body">
          <section className="owner-edit-section" aria-labelledby="ownerFollowupTitle">
            <div className="owner-edit-section-heading">
              <h3 id="ownerFollowupTitle">Suivi de l’édition</h3>
              <span className="owner-edit-edition">{edition().name}</span>
            </div>
            <p>Ces informations concernent uniquement cette édition et toutes les parcelles de ce contact.</p>
            <label>
              Accord
              <select name="agreementStatus" value={agreementStatus} data-owner-field="agreementStatus"
                data-tone={agreementStatus} onChange={(event) => setAgreementStatus(event.target.value)}>
                {Object.entries(ownerAgreementLabels).map(([id, title]) => (
                  <option key={id} value={id}>{title}</option>
                ))}
              </select>
            </label>
            <div className="org-form-grid">{fields(['referentId', 'thankedStatus'])}</div>
            {(legacy || history.length > 0) && (
              <details className="owner-edit-history">
                <summary>Historique du suivi</summary>
                {legacy && <div className="owner-edit-section">
                  <p>Ancien suivi sans édition · {ownerAgreementLabels[contact.agreementStatus || 'to_contact']} · Remerciement {ownerThankedLabels[contact.thankedStatus || 'todo']}
                    {contact.referentId && ' · ' + name('volunteers', contact.referentId)}</p>
                  {!contact.editionDetails?.[editionId] && <button type="button" disabled={busy} onClick={() => {
                    if (confirm('Confirmer que ce suivi concerne ' + edition().name + ' ?'))
                      manage(async () => {
                        await mutate((next) => updateFollowUp(next.owners.find((o) => o.id === record.id), editionId, contact));
                        reopen();
                      });
                  }}>Rattacher à cette édition</button>}
                </div>}
                {history.map((e) => {
                  const value = ownerForEdition(contact, e.id);
                  return <p key={e.id}>{e.name} · {ownerAgreementLabels[value.agreementStatus]} · Remerciement {ownerThankedLabels[value.thankedStatus]}
                    {value.referentId && ' · ' + name('volunteers', value.referentId)}</p>;
                })}
              </details>
            )}
          </section>
          <section className="owner-edit-section" aria-labelledby="ownerContactTitle">
            <h3 id="ownerContactTitle">Identité et coordonnées</h3>
            <p>Fiche commune à toutes les éditions.</p>
            <div className="org-form-grid">{fields(['firstName', 'lastName', 'phone', 'email', 'landRole'])}</div>
          </section>
          <section className="owner-edit-section" aria-labelledby="ownerNotesTitle">
            <h3 id="ownerNotesTitle">Notes et informations complémentaires</h3>
            {fields(['notes'])}
          </section>
          {record.id && (
            <section className="owner-edit-section" aria-labelledby="ownerParcelsTitle">
              <div className="owner-edit-section-heading">
                <h3 id="ownerParcelsTitle">Parcelles associées</h3>
                <span className="owner-edit-edition">{current.length} · cette édition</span>
              </div>
              <div className="owner-edit-parcel-actions">
                <button type="button" disabled={busy} onClick={() => manage(async () => {
                  await pageApi().pickParcel(record.id);
                  dialog.close();
                })}>Choisir au cadastre</button>
                <button type="button" disabled={busy} onClick={() => manage(async () => {
                  await pageApi().drawParcel(record.id);
                  dialog.close();
                })}>Dessiner une parcelle</button>
              </div>
              {current.length ? parcelList(current, true) : <p className="owner-edit-empty">Aucune parcelle associée pour cette édition.</p>}
              {previous.length > 0 && (
                <details className="owner-edit-history">
                  <summary>Autres éditions ({previous.length})</summary>
                  {parcelList(previous)}
                </details>
              )}
              {reusable.length > 0 && (
                <details className="owner-edit-history">
                  <summary>Reprendre une parcelle d’une autre édition</summary>
                  {reusable.map((p) => <div key={p.id} className="owner-edit-section">
                    <p>{p.name} · {name('editions', p.editionId)}</p>
                    <button type="button" disabled={busy} onClick={() => manage(() => edit('parcels', {
                      name: p.name, ownerId: record.id, cadastralId: p.cadastralId,
                      kind: p.kind, geometry: p.geometry, courseIds: [],
                    }))}>Reprendre et vérifier</button>
                  </div>)}
                </details>
              )}
            </section>
          )}
          {record.id && <details className="owner-edit-section owner-edit-history">
            <summary>Gestion du contact</summary>
            {parcels.length > 0 ? <p>Réattribuez ou supprimez les parcelles de ce contact dans chaque édition avant de supprimer la fiche.</p> :
              <button type="button" className="owner-edit-remove" disabled={busy} onClick={() => {
                if (confirm('Supprimer la fiche de ' + label(record) + ' pour toutes les éditions ?'))
                  manage(async () => {
                    await mutate((next) => {
                      if (next.parcels.some((p) => p.ownerId === record.id)) throw Error('Réattribuez les parcelles avant de supprimer ce contact.');
                      next.owners = next.owners.filter((o) => o.id !== record.id);
                    });
                    dialog.close();
                  });
              }}>Supprimer le contact</button>}
          </details>}
        </div>
        <footer className="owner-edit-footer">
          <p id="entityError" className="org-error" role="alert"></p>
          <div className="owner-edit-actions">
            <button type="button" id="entityCancel" disabled={busy} onClick={() => dialog.close()}>Annuler</button>
            <button type="submit" disabled={busy}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
          </div>
        </footer>
      </form>
    );
  }
  function EntityForm({ collection: key, record: r, submit, batch }) {
    const [terms, setTerms] = useState([]);
    const [saving, setSaving] = useState(false);
    const [invitation, setInvitation] = useState('');
    const history =
      key === 'volunteers'
        ? state.assignments.filter((a) => a.volunteerId === r.id).sort((a, b) => b.date.localeCompare(a.date))
        : [];
    const search = key === 'volunteers' && !r.id;
    function query(e) {
      const form = e.currentTarget;
      setTerms(
        ['firstName', 'lastName', 'email', 'phone']
          .map((name) => normalize(form.elements[name].value.trim()))
          .filter(Boolean),
      );
    }
    const searching = terms.some((term) => term.length >= 2);
    const matches = searching
      ? state.volunteers
          .filter((volunteer) => {
            const haystack = normalize(
              `${volunteer.firstName} ${volunteer.lastName} ${volunteer.email || ''} ${volunteer.phone || ''}`,
            );
            return terms.every((term) => haystack.includes(term));
          })
          .sort((a, b) => volunteerSortName(a).localeCompare(volunteerSortName(b), 'fr'))
          .slice(0, 6)
      : [];
    async function selectExisting(existing) {
      if (volunteerInEdition(existing)) {
        edit('volunteers', existing);
        return;
      }
      try {
        await mutate((s) => {
          const target = s.volunteers.find((v) => v.id === existing.id),
            ids = new Set(volunteerEditionIds(existing));
          ids.add(editionId);
          target.editionIds = [...ids];
        });
        dialog.close();
        status(`${label(existing)} a été ajouté à ${edition().name}.`);
      } catch (error) {
        byId('entityError').textContent = error.message;
      }
    }
    async function invite() {
      try {
        const { token } = await repo.invitation(r.id, editionId);
        const url = new URL(location.href);
        url.search = '';
        url.hash = 'message=' + token;
        setInvitation(url.href);
      } catch (e) {
        byId('entityError').textContent = e.message;
      }
    }
    return (
      <form
        id="entityForm"
        className="org-form"
        aria-busy={saving}
        onSubmit={(e) => submit(e, key === 'parcels' ? setSaving : undefined)}
        onChange={key === 'assignments' ? updateAssignment : undefined}
        onInput={search ? query : undefined}
      >
        <h2>
          {key === 'parcels'
            ? batch ? `Associer ${batch.length} parcelles` : r.id ? 'Modifier la parcelle' : 'Associer une parcelle'
            : (r.id ? 'Modifier' : 'Ajouter') + ' · ' + forms[key].title}
        </h2>
        <p>
          {key === 'volunteers'
            ? 'Annuaire commun · participation à ' + edition().name + ' sélectionnée par défaut'
            : globalKeys.includes(key)
              ? 'Fiche commune aux éditions'
              : edition().name}
        </p>
        {key === 'parcels' ? (
          <>
            <ParcelOwnerPicker state={state} editionId={editionId} parcel={r} batch={batch} />
            <section className="parcel-form-section">
              {fieldView(forms.parcels.fields.find(([field]) => field === 'courseIds'), r, key)}
            </section>
            <details className="parcel-options parcel-form-section" open={!batch}>
              <summary>{batch ? 'Précisions communes sur le terrain' : 'Informations de la parcelle'}</summary>
              <div className="org-form-grid">
                {!batch && fieldView(forms.parcels.fields.find(([field]) => field === 'name'), r, key)}
                {forms.parcels.fields
                  .filter(([field]) => !['ownerId', 'name', 'courseIds', 'notes'].includes(field))
                  .map((f) => fieldView(f, r, key))}
              </div>
              {fieldView(forms.parcels.fields.find(([field]) => field === 'notes'), r, key)}
            </details>
          </>
        ) : (
          <div className="org-form-grid">{forms[key].fields.map((f) => fieldView(f, r, key))}</div>
        )}
        {forms[key].fields.some((f) => f[0] === 'lat') && (
          <button id="pickCoordinates" type="button" onClick={pickCoordinates}>
            Choisir sur la carte
          </button>
        )}
        <div id="entityExtra">
          {search && (
            <section className="volunteer-suggestions">
              <h3>Vérification de l’annuaire</h3>
              <p>Tapez au moins deux lettres : les fiches déjà connues apparaîtront ici.</p>
              <div id="volunteerSuggestionList">
                {searching && !matches.length && (
                  <p className="org-muted">Aucune fiche existante correspondante.</p>
                )}
                {matches.map((v) => (
                  <button
                    type="button"
                    key={v.id}
                    data-existing-volunteer={v.id}
                    onClick={() => selectExisting(v)}
                  >
                    <span>
                      <strong>{label(v)}</strong>
                      <small>
                        {[v.email, v.phone].filter(Boolean).join(' · ') || 'Coordonnées non renseignées'}
                      </small>
                      <small>
                        {volunteerEditionIds(v)
                          .map((id) => name('editions', id))
                          .join(' · ')}
                      </small>
                    </span>
                    <b>{volunteerInEdition(v) ? 'Modifier la fiche' : 'Ajouter à ' + edition().name}</b>
                  </button>
                ))}
              </div>
            </section>
          )}
          {key === 'volunteers' && r.id && (
            <>
              <h3>Participations et postes</h3>
              <ul>
                {history.length ? (
                  history.map((a) => (
                    <li key={a.id}>
                      {name('editions', a.editionId)} · {a.date} {a.start}–{a.end} → {name('posts', a.postId)}
                    </li>
                  ))
                ) : (
                  <li>Aucune affectation.</li>
                )}
                {r.history?.map((h, i) => (
                  <li key={i}>
                    {h.year} · {h.role} · {h.location} (historique importé)
                  </li>
                ))}
              </ul>
              {repo.remote && repo.capabilities.includes('conversations') ? (
                <>
                  <button type="button" id="invitationButton" onClick={invite}>
                    Créer / renouveler le lien personnel de messagerie
                  </button>
                  <p id="invitationLink">{invitation}</p>
                </>
              ) : (
                <p>La messagerie partagée est indisponible.</p>
              )}
            </>
          )}
          {key === 'providers' && <ProviderDetails record={r} />}
        </div>
        <p id="entityError" className="org-error" role="alert"></p>
        <div className="org-form-actions">
          <button type="button" id="entityCancel" disabled={saving} onClick={() => dialog.close()}>
            Annuler
          </button>
          <button type="submit" disabled={saving}>
            {saving ? 'Enregistrement…' : batch ? `Associer les ${batch.length} parcelles` : key === 'parcels' && !r.id ? 'Associer la parcelle' : 'Enregistrer'}
          </button>
        </div>
      </form>
    );
  }
  async function updateAssignment(event) {
    if (event.target.name !== 'postId') return;
    const form = event.currentTarget,
      post = ref('posts', event.target.value);
    if (!post) return;
    const estimate = await estimatePostSchedule(post);
    if (!form.isConnected || form.elements.postId.value !== post.id) return;
    const values = estimate ? estimatedValues(post, estimate) : post;
    for (const field of ['date', 'start', 'endDate', 'end']) form.elements[field].value = values[field] || '';
  }
  function edit(key, record = {}, batch) {
    courseSheetView?.unmount();
    courseSheetView = null;
    const editing = { key, record: structuredClone(record), editionId };
    const selection = key === 'parcels' && parcelMode;
    const r = {
      active: true,
      publicVisible: false,
      visible: true,
      quantity: 1,
      required: 1,
      tables: 0,
      chairs: 0,
      orientation: 0,
      color: '#16875f',
      volunteerLeadMinutes: 15,
      volunteerTailMinutes: 15,
      date: edition().date || '',
      ...(key === 'volunteers' ? { editionIds: record.id ? volunteerEditionIds(record) : [editionId] } : {}),
      ...(key === 'posts' ? { postType: record.postType || inferPostType(record) } : {}),
      ...(key === 'equipmentTypes'
        ? { equipmentGroup: record.equipmentGroup || inferEquipmentGroup(record) }
        : {}),
      ...(key === 'owners' ? ownerForEdition(record, editionId) : record),
    };
    const isCourse = key === 'courses';
    if (isCourse) dialog.setAttribute('aria-labelledby', 'courseEditTitle');
    else if (key === 'owners') dialog.setAttribute('aria-labelledby', 'ownerEditTitle');
    else dialog.removeAttribute('aria-labelledby');
    paint(
      dialog,
      isCourse ? (
        <CourseEditor submit={submit} key={uid()} course={r} />
      ) : key === 'owners' ? (
        <OwnerEditor submit={submit} key={uid()} record={r} />
      ) : (
        <EntityForm submit={submit} key={uid()} collection={key} record={r} batch={batch} />
      ),
    );
    const form = byId('entityForm');
    async function submit(e, setSaving) {
      e.preventDefault();
      if (form.getAttribute('aria-busy') === 'true') return;
      const f = e.target,
        data = new FormData(f),
        next = { ...editing.record, id: editing.record.id || uid() };
      const error = form.querySelector('#entityError');
      for (const [name, , type] of forms[key].fields) {
        if (type === 'intermediateTimes') continue;
        if (type === 'checkbox') next[name] = data.has(name);
        else if (['courses', 'editions'].includes(type)) next[name] = data.getAll(name);
        else if (type === 'equipmentNeeds')
          next[name] = data.getAll(name).map((typeId) => ({
            typeId,
            quantity: Math.max(1, Number(data.get(`${name}Quantity:${typeId}`)) || 1),
          }));
        else if (['number', 'integer'].includes(type)) {
          const v = data.get(name);
          if (v === '') delete next[name];
          else next[name] = Number(v);
        } else next[name] = String(data.get(name) || '').trim();
      }
      if (key === 'providers') {
        const points = [...dialog.querySelectorAll('[data-provider-map-point]')]
          .map((row) => ({
            id: row.querySelector('[name="providerPointId"]').value,
            label: row.querySelector('[name="providerPointLabel"]').value.trim(),
            lat: Number(row.querySelector('[name="providerPointLat"]').value),
            lng: Number(row.querySelector('[name="providerPointLng"]').value),
          }))
          .filter(coordinates);
        if (points.length) {
          next.mapPoints = points;
          next.lat = points[0].lat;
          next.lng = points[0].lng;
        } else delete next.mapPoints;
        const details = { ...(next.editionDetails || {}) },
          cost = String(data.get('providerEditionCost') || '').trim(),
          current = { ...(details[editing.editionId] || {}) };
        if (cost) current.cost = Number(cost);
        else delete current.cost;
        current.validated = data.get('providerEditionValidated') === 'validated';
        details[editing.editionId] = current;
        next.editionDetails = details;
      }
      if (key === 'owners') {
        updateFollowUp(next, editing.editionId, next);
        for (const field of followUpKeys) {
          if (editing.record[field] === undefined) delete next[field];
          else next[field] = editing.record[field];
        }
      }
      if (!globalKeys.includes(key)) next.editionId = editing.editionId;
      else delete next.editionId;
      if (key === 'posts' && next.equipmentNeeds?.length) delete next.equipmentNeeded;
      if (
        key === 'posts' &&
        next.timeSlots &&
        (next.start !== next.timeSlots[0][0] || next.end !== next.timeSlots.at(-1)[1])
      )
        delete next.timeSlots;
      try {
        if (key === 'courses') {
          const checkpoints = [...form.querySelectorAll('[data-course-checkpoint]')]
            .map((row) => {
              const [km, firstDuration, lastDuration] = [...row.querySelectorAll('input')].map((input) =>
                input.value.trim(),
              );
              return km || firstDuration || lastDuration
                ? { km: Number(km), firstDuration, lastDuration }
                : null;
            })
            .filter(Boolean);
          if (checkpoints.length) next.intermediateTimes = checkpoints;
          else delete next.intermediateTimes;
        }
        if (
          key === 'assignments' &&
          conflicts(state, next).length &&
          !confirm('Ce bénévole a déjà une mission sur ce créneau. Enregistrer malgré le chevauchement ?')
        )
          return;
        error.textContent = '';
        if (key === 'parcels' && !next.ownerId && !data.has('newOwner'))
          throw Error('Choisissez un contact ou créez sa fiche pour associer la parcelle.');
        setSaving?.(true);
        await mutate((s) => {
          const i = s[key].findIndex((v) => v.id === next.id),
            previousDate = key === 'editions' && i >= 0 ? s.editions[i].date : '';
          if (
            key === 'editions' &&
            i >= 0 &&
            s.editions[i].season !== next.season &&
            s.courses.some((c) => c.editionId === next.id)
          )
            throw Error('Créez une nouvelle édition pour changer de saison sans mélanger les parcours.');
          if (key === 'parcels') {
            const references = new Set(s.parcels
              .filter(p => p.id !== next.id && p.editionId === next.editionId)
              .map(p => p.cadastralId));
            for (const { cadastralId } of batch || [next]) {
              if (cadastralId && references.has(cadastralId))
                throw Error(`La parcelle ${cadastralId} est déjà associée dans cette édition.`);
              references.add(cadastralId);
            }
          }
          if (key === 'parcels' && data.has('newOwner')) {
            const owner = {
              id: uid(),
              lastName: data.get('ownerLastName').trim(),
              firstName: data.get('ownerFirstName').trim(),
              phone: data.get('ownerPhone').trim(),
              email: data.get('ownerEmail').trim(),
              landRole: data.get('ownerRole'),
            };
            if (!owner.lastName) throw Error('Indiquez le nom du propriétaire.');
            s.owners.push(owner);
            next.ownerId = owner.id;
          }
          if (key === 'parcels') {
            const status = data.get('parcelAgreementStatus');
            const owner = s.owners.find((o) => o.id === next.ownerId);
            if (!owner) throw Error('Le contact sélectionné est introuvable.');
            if (status !== null) {
              if (!Object.hasOwn(ownerAgreementLabels, status)) throw Error('Statut d’accord invalide.');
              if (status !== ownerForEdition(owner, editing.editionId).agreementStatus)
                updateFollowUp(owner, editing.editionId, { agreementStatus: status });
            }
          }
          if (batch) {
            for (const parcel of batch) s.parcels.push({ ...next, ...parcel, id: uid() });
            return;
          }
          if (i < 0) {
            if (key === 'editions') next.registration = 'draft';
            s[key].push(next);
            if (key === 'editions')
              s.courses.push(
                ...repo.courseTemplates(next.season).map((c) => ({
                  id: uid(),
                  editionId: next.id,
                  name: c.name,
                  distance: c.distance,
                  color: c.color,
                  visible: c.visible,
                })),
              );
          } else s[key][i] = next;
          if (key === 'editions' && next.date)
            for (const post of s.posts.filter(
              (post) => post.editionId === next.id && (!post.date || post.date === previousDate),
            ))
              post.date = next.date;
        });
        if (form.isConnected) dialog.close();
        if (selection && selection === parcelMode && form.isConnected) {
          selection.ownerId = next.ownerId;
          selection.clear();
          renderParcelTools(batch ? `${batch.length} parcelles enregistrées.` : 'Parcelle enregistrée. Cliquez sur la suivante.');
        }
        if (key === 'editions') {
          updateEditionOptions();
          selectEdition(editionId);
        }
      } catch (failure) {
        error.textContent = failure.message;
        if (isCourse) error.focus();
      } finally {
        setSaving?.(false);
      }
    }
    if (!dialog.open) dialog.showModal();
    if (isCourse) form.querySelector('#courseEditTitle').focus();
    else if (key === 'owners') form.querySelector('#ownerEditTitle').focus();
  }
  function pickCoordinates() {
    dialog.close();
    close();
    status('Cliquez sur la carte pour choisir la position.');
    picking = { kind: 'point' };
    mapTools.classList.add('is-picking');
    map.getCanvas().style.cursor = 'crosshair';
    renderTools(
      <button
        id="cancelOrgPick"
        onClick={() => {
          cancelPick();
          open();
          dialog.showModal();
        }}
      >
        Annuler le placement
      </button>,
    );
  }
  function cancelPick() {
    picking = null;
    mapTools.classList.remove('is-picking');
    map.getCanvas().style.cursor = '';
    renderTools();
    map.doubleClickZoom.enable();
    map.getSource('org-draft')?.setData({ type: 'FeatureCollection', features: [] });
  }
  function drawParcel() {
    parcelMode.stopHover();
    picking = { kind: 'polygon', points: [] };
    mapTools.classList.add('is-picking');
    map.doubleClickZoom.disable();
    map.getCanvas().style.cursor = 'crosshair';
    renderTools(
      <>
        <button id="finishParcel" onClick={finishParcel}>
          Terminer la parcelle
        </button>
        <button
          id="cancelOrgPick"
          onClick={() => {
            if (!canDiscardParcels()) return;
            cancelPick();
            renderParcelTools();
          }}
        >
          Annuler
        </button>
      </>,
    );
    function finishParcel() {
      if (picking.points.length < 3) {
        alert('Placez au moins trois sommets.');
        return;
      }
      const geometry = { type: 'Polygon', coordinates: [[...picking.points, picking.points[0]]] };
      cancelPick();
      renderParcelTools();
      edit('parcels', { geometry, ownerId: parcelMode.ownerId });
    }
  }
  function links(p) {
    if (!coordinates(p)) return <p>Emplacement à renseigner.</p>;
    const target = `${p.lat},${p.lng}`;
    return (
      <div className="org-location-links">
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={`https://www.google.com/maps/dir/?api=1&destination=${target}`}
        >
          Itinéraire Google Maps ↗
        </a>
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={`https://www.google.com/maps/search/?api=1&query=${target}`}
        >
          Voir l’emplacement ↗
        </a>
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${target}`}
        >
          Street View (si disponible) ↗
        </a>
      </div>
    );
  }
  function parcelOwnerName(owner) {
    return owner && label(owner) !== '—' ? label(owner) : 'Propriétaire inconnu';
  }
  function openMapDetail(p, key) {
    if (!p) return;
    const c = key === 'posts' ? coverage(state, p) : null,
      assigned =
        key === 'posts'
          ? state.assignments
              .filter((a) => a.postId === p.id)
              .map((a) => ref('volunteers', a.volunteerId))
              .filter(Boolean)
          : [],
      owner = key === 'parcels' ? ref('owners', p.ownerId) : null;
    const agreementStatus = ownerForEdition(owner || {}, editionId).agreementStatus;
    const agreementTone = Object.hasOwn(ownerAgreementLabels, agreementStatus) ? agreementStatus : 'to_contact';
    const heading =
      key === 'posts'
        ? `Poste ${p.number}`
        : key === 'aidStations'
          ? `Ravitaillement ${p.number || ''}`.trim()
          : key === 'parcels'
            ? parcelOwnerName(owner)
            : p.name || p.company || 'Point sur la carte';
    const statusText = c
      ? c.status === 'Complet'
        ? 'Équipe complète'
        : c.status === 'Sans bénévole'
          ? 'Sans bénévole'
          : 'Bénévoles nécessaires'
      : '';
    const afterEvent = edition().date ? Date.now() > new Date(`${edition().date}T23:59:59`).getTime() : false,
      emailSubject = eventName(state.settings) + (afterEvent ? ' · Remerciements' : ' · Accord de passage'),
      emailBody = afterEvent
        ? `Bonjour ${label(owner)},\n\nToute l’équipe de ${eventName(state.settings)} vous remercie pour votre accueil et votre accord lors de l’édition ${edition().name}.\n\nBien cordialement,\nL’organisation de ${eventName(state.settings)}`
        : `Bonjour ${label(owner)},\n\nDans le cadre de l’édition ${edition().name}, nous souhaitons confirmer votre accord pour le passage des coureurs sur votre parcelle.\n\nBien cordialement,\nL’organisation de ${eventName(state.settings)}`;
    paint(
      mapDetail,
      <>
        <button className="map-detail-close" onClick={hideDetail} aria-label="Fermer">
          ×
        </button>
        <div className="map-detail-content">
          <small>
            {key === 'posts'
              ? 'POSTE BÉNÉVOLE'
              : key === 'aidStations'
                ? 'RAVITAILLEMENT'
                : key === 'parcels'
                  ? 'PROPRIÉTAIRE'
                  : 'POINT OPÉRATIONNEL'}
          </small>
          <h2>{heading}</h2>
          {key !== 'parcels' && <p className="map-detail-name">{p.name || p.company || ''}</p>}
          {owner ? (
            <>
              <dl className="map-owner-details">
                <div>
                  <dt>Accord</dt>
                  <dd>
                    <span className="map-owner-agreement" data-owner-field="agreementStatus" data-tone={agreementTone}>
                      {ownerAgreementLabels[agreementTone]}
                    </span>
                  </dd>
                </div>
                {owner.phone ? (
                  <div>
                    <dt>Téléphone</dt>
                    <dd>
                      <a href={`tel:${owner.phone}`}>{owner.phone}</a>
                    </dd>
                  </div>
                ) : (
                  ''
                )}
                {owner.email ? (
                  <div>
                    <dt>E-mail</dt>
                    <dd>
                      <a href={`mailto:${owner.email}`}>{owner.email}</a>
                    </dd>
                  </div>
                ) : (
                  ''
                )}
              </dl>
              {owner.email ? (
                <a
                  className="map-owner-email"
                  href={`mailto:${owner.email}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`}
                >
                  {afterEvent ? 'Envoyer le remerciement' : 'Demander l’accord'}
                </a>
              ) : (
                ''
              )}
            </>
          ) : (
            ''
          )}
          {statusText ? (
            <>
              <p
                className={`map-detail-status ${c.status === 'Complet' ? 'complete' : c.status === 'Sans bénévole' ? 'empty' : 'needs-people'}`}
              >
                {statusText}
              </p>
              <dl>
                <div>
                  <dt>Bénévoles</dt>
                  <dd>
                    {c.assigned} / {c.required}
                  </dd>
                </div>
                <div>
                  <dt>Horaires</dt>
                  <dd>{postHours(p)}</dd>
                </div>
              </dl>
              {assigned.length ? (
                <>
                  <h3>Équipe</h3>
                  <ul>
                    {assigned.map((v, i) => (
                      <li key={i}>{label(v)}</li>
                    ))}
                  </ul>
                </>
              ) : (
                ''
              )}
            </>
          ) : (
            ''
          )}
          {p.instructions ? <p className="map-detail-instructions">{p.instructions}</p> : ''}
        </div>
        {repo.admin && key === 'parcels' && (
          <div className="map-detail-actions">
            <button onClick={() => {
              hideDetail();
              edit('parcels', ref('parcels', p.id));
            }}>Modifier la parcelle ou le contact associé</button>
          </div>
        )}
        {repo.admin && key === 'posts' ? (
          <div className="map-detail-actions">
            <button
              onClick={() => {
                if (!open('posts')) return;
                hideDetail();
                edit('posts', ref('posts', p.id));
              }}
              data-map-edit={p.id}
            >
              Modifier
            </button>
            <button
              onClick={() => {
                hideDetail();
                navigate('posts', p.id);
              }}
              data-map-assignments={p.id}
            >
              Gérer les bénévoles
            </button>
          </div>
        ) : (
          ''
        )}
      </>,
    );
    mapDetail.hidden = false;
    document.querySelector('.map-stage').classList.add('has-map-detail');
    function hideDetail() {
      mapDetail.hidden = true;
      document.querySelector('.map-stage').classList.remove('has-map-detail');
    }
  }
  function showPoint(p, key, zoom = 15.2) {
    if (!coordinates(p)) return;
    const compact = window.matchMedia('(max-width: 800px)').matches;
    map.stop();
    map.resize();
    openMapDetail(p, key);
    requestAnimationFrame(() =>
      map.easeTo({
        center: [Number(p.lng), Number(p.lat)],
        zoom,
        pitch: compact ? 16 : 22,
        offset: compact ? [0, -90] : [-170, 0],
        duration: 850,
        essential: true,
      }),
    );
  }
  const liveClockLabel = (minutes) => {
    const value = formatClock(minutes);
    return value ? `${value.time}${value.dayOffset > 0 ? ' (lendemain)' : ''}` : '—';
  };
  function liveCourseRange(courses) {
    const starts = courses.map((course) => clockMinutes(course.departureTime)).filter(Number.isFinite),
      ends = courses
        .map((course) => clockMinutes(course.departureTime) + durationMinutes(course.lastDuration))
        .filter(Number.isFinite);
    return starts.length && ends.length ? { start: Math.min(...starts), end: Math.max(...ends) } : null;
  }
  function updateCourseOptions() {
    const courses = rows('courses'),
      switcher = byId('routeSwitcher');
    if (!switcher) return;
    const selected = courses.filter(isVisible);
    byId('routeCount').textContent = `${selected.length} / ${courses.length} parcours`;
    byId('routeTitle').textContent =
      selected.length === 1
        ? `${Number(selected[0].distance).toLocaleString('fr-FR')} KM`
        : selected.length
          ? `${selected.length} PARCOURS`
          : 'PARCOURS';
    paint(
      switcher,
      courses.length ? (
        courses.map((c) => (
          <button
            key={c.id}
            className={'route ' + (isVisible(c) ? 'active' : '')}
            data-course-id={c.id}
            onClick={() => {
              visibility.set(c.id, !isVisible(c));
              updateCourseOptions();
              renderMap();
              focusVisibleCourses().catch((error) => status(error.message, true));
            }}
            style={{ '--route-color': c.color || '#315c4c' }}
            aria-pressed={isVisible(c)}
          >
            <i className="dot" />
            <span>
              <strong>{c.name}</strong>
              <small>
                {Number(c.distance).toLocaleString('fr-FR')} km
                {c.geojson || c.source ? '' : ' · trace à importer'}
              </small>
            </span>
          </button>
        ))
      ) : (
        <p className="route-empty">
          Aucun parcours pour cette édition.
          {repo.admin ? ' Ajoutez-en un depuis Administration → Parcours.' : ''}
        </p>
      ),
    );
  }
  function updateEditionOptions() {
    const select = byId('editionSelect');
    paint(
      select,
      state.editions.map((e) => (
        <option key={e.id} value={e.id}>
          {e.name}
        </option>
      )),
    );
    select.value = editionId;
    updateCourseOptions();
  }
  function isVisible(c) {
    return visibility.has(c.id) ? visibility.get(c.id) : c.visible !== false;
  }
  async function getTrace(course) {
    if (course.geojson) return course.geojson;
    if (!course.source) return null;
    const key = JSON.stringify([course.editionId, course.id, course.source]);
    if (!traces.has(key))
      traces.set(
        key,
        fetchCourseTrace(course).catch((error) => {
          traces.delete(key);
          throw error;
        }),
      );
    return traces.get(key);
  }
  function traceCoords(geo) {
    return traceSegments(geo).flat();
  }
  const clockLabel = (value) =>
    value
      ? `${value.time}${value.dayOffset < 0 ? ' (veille)' : value.dayOffset > 0 ? ' (lendemain)' : ''}`
      : '—';
  function shiftedDate(date, days) {
    if (!date || !days) return date || '';
    const value = new Date(`${date}T12:00:00Z`);
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  }
  function estimatedValues(post, estimate) {
    const baseDate = post.date || edition().date || '',
      date = shiftedDate(baseDate, estimate.start.dayOffset),
      endDate =
        estimate.end.dayOffset === estimate.start.dayOffset
          ? ''
          : shiftedDate(baseDate, estimate.end.dayOffset);
    return { date, start: estimate.start.time, endDate, end: estimate.end.time };
  }
  async function estimatePostSchedule(post) {
    if (scheduleEstimates.has(post.id)) return scheduleEstimates.get(post.id);
    if (scheduleLoads.has(post.id)) return scheduleLoads.get(post.id);
    const load = (async () => {
      if (!coordinates(post)) {
        scheduleEstimates.set(post.id, null);
        return null;
      }
      const explicit = Boolean(post.courseIds?.length),
        candidates = rows('courses').filter((course) => !explicit || post.courseIds.includes(course.id)),
        withCoords = (
          await Promise.all(
            candidates.map(async (course) => {
              try {
                return { course, coords: traceCoords(await getTrace(course)) };
              } catch {
                return { course, coords: [] };
              }
            }),
          )
        )
          .filter((item) => item.coords.length > 1)
          .filter((item) => explicit || routePosition(item.coords, post)?.distanceKm <= 0.08),
        estimate = estimatePresence(withCoords, post);
      scheduleEstimates.set(post.id, estimate);
      return estimate;
    })().finally(() => scheduleLoads.delete(post.id));
    scheduleLoads.set(post.id, load);
    return load;
  }
  function refreshPostEstimates() {
    const pending = rows('posts')
      .filter((post) => !scheduleEstimates.has(post.id) && !scheduleLoads.has(post.id))
      .map(estimatePostSchedule);
    if (pending.length)
      Promise.allSettled(pending).then(() => {
        if (tab === 'posts' && !root.hidden) render();
      });
  }
  async function applyEstimatedSchedules() {
    const posts = rows('posts'),
      results = await Promise.all(
        posts.map(async (post) => ({ post, estimate: await estimatePostSchedule(post) })),
      ),
      ready = results.filter((item) => item.estimate);
    if (!ready.length) {
      status(
        'Aucun horaire calculable. Vérifiez les parcours associés, les coordonnées, les traces et les trois temps du parcours.',
        true,
      );
      return;
    }
    if (
      !confirm(
        `Appliquer les horaires estimés à ${ready.length} poste(s) et à leurs affectations bénévoles ?`,
      )
    )
      return;
    try {
      await mutate((s) => {
        for (const { post, estimate } of ready) {
          const target = s.posts.find((item) => item.id === post.id),
            values = estimatedValues(target, estimate);
          Object.assign(target, values);
          delete target.timeSlots;
          for (const assignment of s.assignments.filter((item) => item.postId === post.id)) {
            assignment.date = values.date || assignment.date;
            assignment.start = values.start;
            assignment.end = values.end;
            if (values.endDate) assignment.endDate = values.endDate;
            else delete assignment.endDate;
          }
        }
      });
      status(`${ready.length} horaire(s) de poste et les affectations correspondantes ont été mis à jour.`);
    } catch (error) {
      status(error.message, true);
    }
  }
  async function focusCourse(course) {
    const geo = await getTrace(course),
      coords = traceCoords(geo);
    if (coords.length < 2) return;
    const bounds = coords.reduce(
      (box, coord) => box.extend(coord.slice(0, 2)),
      new maplibregl.LngLatBounds(coords[0].slice(0, 2), coords[0].slice(0, 2)),
    );
    map.fitBounds(bounds, {
      padding: {
        top: 85,
        bottom: Math.min(Math.round(map.getContainer().clientHeight * 0.32), 225),
        left: innerWidth > 800 ? 70 : 55,
        right: 55,
      },
      pitch: 54,
      bearing: -18,
      duration: 900,
      maxZoom: 15,
    });
  }
  async function focusVisibleCourses() {
    const generation = ++courseFocusGeneration,
      courses = rows('courses').filter(isVisible),
      traces = await Promise.all(
        courses.map(async (course) => {
          try {
            return traceCoords(await getTrace(course));
          } catch {
            return [];
          }
        }),
      ),
      coords = traces.flat();
    if (generation !== courseFocusGeneration || coords.length < 2) return;
    if (map.getContainer()?.dataset.courseBoard) {
      document.dispatchEvent(new window.Event('board-fit'));
      return;
    }
    const bounds = coords.reduce(
      (box, coord) => box.extend(coord.slice(0, 2)),
      new maplibregl.LngLatBounds(coords[0].slice(0, 2), coords[0].slice(0, 2)),
    );
    map.fitBounds(bounds, {
      padding: {
        top: 85,
        bottom: Math.min(Math.round(map.getContainer().clientHeight * 0.32), 225),
        left: innerWidth > 800 ? 70 : 55,
        right: 55,
      },
      pitch: 54,
      bearing: -18,
      duration: 900,
      maxZoom: 15,
    });
  }
  let badges = [],
    starts = [],
    flightStops = [],
    boardLines = [];
  function importTrace(course) {
    const targetEdition = course?.editionId || editionId;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.gpx,.kml';
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        const xml = new DOMParser().parseFromString(await file.text(), 'application/xml');
        if (xml.querySelector('parsererror')) throw Error('Fichier XML invalide.');
        const elements = (tag) => [...xml.getElementsByTagNameNS('*', tag)];
        let coords;
        if (/\.kml$/i.test(file.name)) {
          const segments = elements('LineString');
          if (segments.length !== 1) throw Error('Importez un KML contenant une seule trace continue.');
          const text = segments[0].getElementsByTagNameNS('*', 'coordinates')[0]?.textContent.trim();
          coords = text
            ? text
                .split(/\s+/)
                .map((value) => value.split(',').map((part) => (part.trim() ? Number(part) : NaN)))
            : [];
        } else {
          if (
            elements('trkseg').length > 1 ||
            elements('trk').length > 1 ||
            (!elements('trkpt').length && elements('rte').length > 1)
          )
            throw Error(
              'Ce GPX contient plusieurs segments ou itinéraires. Exportez une trace continue pour éviter des liaisons artificielles.',
            );
          const trackPoints = elements('trkpt');
          coords = (trackPoints.length ? trackPoints : elements('rtept')).map((point) => {
            const ele = point.getElementsByTagNameNS('*', 'ele')[0]?.textContent.trim();
            const coordinate = (attr) =>
              point.getAttribute(attr)?.trim() ? Number(point.getAttribute(attr)) : NaN;
            return [coordinate('lon'), coordinate('lat'), ...(ele ? [Number(ele)] : [])];
          });
        }
        if (
          coords.length < 2 ||
          coords.some(
            ([lng, lat, ...extra]) =>
              !coordinates({ lng, lat }) ||
              extra.length > 1 ||
              extra.some((value) => !Number.isFinite(value)),
          )
        ) {
          throw Error('Trace vide ou coordonnées invalides.');
        }
        const stats = profile(coords);
        if (!stats.distance) throw Error('Les points de la trace sont tous au même endroit.');
        const geojson = {
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } },
          ],
        };
        const trace = {
          geojson,
          source: undefined,
          distance: Number(stats.distance.toFixed(2)),
          gain: stats.gain,
          loss: stats.loss,
          traceFile: file.name,
        };
        const name = course?.name || file.name.replace(/\.(gpx|kml)$/i, '').trim() || 'Nouveau parcours';
        await mutate((next) => {
          if (course) {
            const target = next.courses.find(
              (item) => item.id === course.id && item.editionId === targetEdition,
            );
            if (!target) throw Error('Ce parcours n’est plus disponible.');
            Object.assign(target, trace);
          } else {
            next.courses.push({ id: uid(), editionId: targetEdition, name, visible: true, ...trace });
          }
        });
        if (course && dialog.querySelector('[data-course-details]')?.dataset.courseDetails === course.id)
          dialog.close();
        status(`Trace ${file.name} importée dans ${name}.`);
      } catch (error) {
        if (course && dialog.querySelector('[data-course-details]')?.dataset.courseDetails === course.id)
          dialog.close();
        status(error.message, true);
      }
    };
    input.click();
  }
  async function showProfile(c, estimate = false) {
    try {
      const capturedEdition = editionId,
        geo = await getTrace(c);
      if (editionId !== capturedEdition) return;
      let segments = traceSegments(geo);
      const coords = segments.flat();
      profileBox.hidden = false;
      profileBox.style.setProperty('--course-color', courseColor(c));
      profileBox.setAttribute('role', 'region');
      profileBox.setAttribute('aria-label', 'Profil altimétrique · ' + c.name);
      profileMarker?.remove();
      const dismiss = () => {
        profileBox.hidden = true;
        profileMarker?.remove();
      };
      const closeButton = (
        <button id="profileClose" aria-label="Fermer le profil" onClick={dismiss}>
          ×
        </button>
      );
      if (coords.length < 2) {
        paint(
          profileBox,
          <>
            {closeButton}
            <section className="profile-empty">
              <span>PROFIL ALTIMÉTRIQUE</span>
              <strong>{c.name}</strong>
              <p>Importez une trace GPX ou KML pour afficher le profil du parcours.</p>
            </section>
          </>,
        );
        return;
      }
      if (estimate) {
        const factor = Number(map.getTerrain?.()?.exaggeration) || 1;
        segments = segments.map((segment) =>
          segment.map((c) => {
            if (Number.isFinite(c[2])) return c;
            const height = map.queryTerrainElevation(c.slice(0, 2));
            return Number.isFinite(height) ? [c[0], c[1], height / factor] : c;
          }),
        );
      }
      const stats = routeProfile(segments),
        values = stats.points.filter((p) => p.elevation !== null),
        all = values.length === coords.length;
      const timingAvailable =
        Number.isFinite(clockMinutes(c.departureTime)) &&
        Number.isFinite(durationMinutes(c.firstDuration)) &&
        Number.isFinite(durationMinutes(c.lastDuration));
      let path = '';
      if (all) {
        const min = values.reduce((v, p) => Math.min(v, p.elevation), Infinity),
          max = values.reduce((v, p) => Math.max(v, p.elevation), -Infinity),
          step = Math.max(1, Math.ceil(stats.points.length / 1000));
        path = stats.points
          .filter((_, i) => i % step === 0 || i === stats.points.length - 1)
          .map(
            (p) =>
              `${(p.distance / Math.max(0.001, stats.distance)) * 600},${90 - ((p.elevation - min) / Math.max(1, max - min)) * 80}`,
          )
          .join(' ');
      }
      function Profile() {
        const [index, select] = useState(0);
        const p = stats.points[index],
          progress = p.distance / Math.max(0.001, stats.distance);
        function update(i) {
          select(i);
          moveMarker(i);
        }
        function hover(e) {
          const rect = e.currentTarget.getBoundingClientRect(),
            target = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * stats.distance;
          const next = nearestProfileIndex(stats.points, target);
          if (next !== index) update(next);
        }
        const arrival = (field) => {
          const value = formatClock(runnerPassageAt(c, progress, field));
          return value.time + (value.dayOffset ? ' (+' + value.dayOffset + ' j)' : '');
        };
        return (
          <>
            {closeButton}
            <header className="profile-header">
              <span>PROFIL ALTIMÉTRIQUE</span>
              <strong>{c.name}</strong>
              <div className="profile-summary">
                <b>
                  {stats.distance.toFixed(2)} <small>km</small>
                </b>
                <b>
                  +{c.gain ?? stats.gain ?? '—'} <small>m D+</small>
                </b>
                <b>
                  −{c.loss ?? stats.loss ?? '—'} <small>m D−</small>
                </b>
              </div>
            </header>
            {all ? (
              <div className="profile-chart">
                {estimate && <small className="profile-estimate">Altitudes estimées depuis le relief.</small>}
                <svg
                  id="courseGraph"
                  onPointerDown={hover}
                  onPointerMove={hover}
                  viewBox="0 0 600 100"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label="Profil altimétrique interactif"
                >
                  <polygon points={'0,100 ' + path + ' 600,100'} />
                  <polyline points={path} fill="none" vectorEffect="non-scaling-stroke" />
                  <line
                    id="profileLine"
                    x1={progress * 600}
                    x2={progress * 600}
                    y1="0"
                    y2="100"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              </div>
            ) : (
              <div className="profile-no-elevation">
                <p>
                  {estimate
                    ? 'Certaines tuiles de relief ne sont pas encore chargées.'
                    : 'Altitudes absentes de la trace.'}{' '}
                  Importez un GPX avec élévations.
                </p>
                {!byId('terrainToggle').disabled && (
                  <button id="estimateProfile" onClick={() => showProfile(c, true)}>
                    Estimer depuis le relief
                  </button>
                )}
              </div>
            )}
            <section className="profile-position">
              <div>
                <span>POSITION SUR LE PARCOURS</span>
                <output id="profilePosition">
                  {p.distance.toFixed(2)} km ·{' '}
                  {p.elevation === null ? 'altitude inconnue' : Math.round(p.elevation) + ' m'}
                </output>
              </div>
              <input
                id="profileCursor"
                type="range"
                min="0"
                max={coords.length - 1}
                value={index}
                onInput={(e) => update(Number(e.target.value))}
                step="1"
                aria-label="Position sur le parcours"
              />
            </section>
            {timingAvailable ? (
              <section className="profile-timings">
                <span>PASSAGE ESTIMÉ</span>
                <div id="profileTimes">
                  <div>
                    <small>Premier coureur</small>
                    <b>{arrival('firstDuration')}</b>
                  </div>
                  <div>
                    <small>Dernier coureur</small>
                    <b>{arrival('lastDuration')}</b>
                  </div>
                </div>
              </section>
            ) : (
              <p className="profile-missing-time">
                Renseignez l’heure de départ et les temps du premier et dernier coureur pour obtenir les
                heures de passage.
              </p>
            )}
          </>
        );
      }
      profileMarker = new maplibregl.Marker({ color: '#ef7628' });
      function moveMarker(i) {
        profileMarker.setLngLat(stats.points[i].coordinate.slice(0, 2));
      }
      paint(profileBox, <Profile />);
      visibility.set(c.id, true);
      renderMap();
      const bounds = coords.reduce(
        (b, p) => b.extend(p.slice(0, 2)),
        new maplibregl.LngLatBounds(coords[0].slice(0, 2), coords[0].slice(0, 2)),
      );
      map.fitBounds(bounds, {
        padding: { top: 100, bottom: 240, left: 50, right: 50 },
        maxZoom: 16,
        pitch: byId('terrainToggle').checked ? 45 : 0,
      });
      moveMarker(0);
      profileMarker.addTo(map);
    } catch (e) {
      status(e.message, true);
    }
  }
  function openCoursePicker() {
    const courses = rows('courses');
    function CoursePicker() {
      const [visible, setVisible] = useState(() => new Set(courses.filter(isVisible).map((c) => c.id)));
      const count = visible.size;
      function toggle(course, checked) {
        visibility.set(course.id, checked);
        setVisible(new Set(courses.filter(isVisible).map((c) => c.id)));
        updateCourseOptions();
        renderMap();
      }
      const metric = (label, value, unit, sign = '') => (
        <span>
          <small>{label}</small>
          <b>{value == null ? '—' : sign + value + ' ' + unit}</b>
        </span>
      );
      return (
        <>
          <header className="course-picker-header">
            <span className="course-picker-eyebrow">
              <ActionIcon name="route" />
              {edition().name}
            </span>
            <h2 id="coursePickerTitle">Parcours &amp; profils</h2>
            <button
              id="coursePickerClose"
              className="course-picker-close"
              aria-label="Fermer"
              onClick={() => publicDialog.close()}
            >
              ×
            </button>
          </header>
          <div className="course-picker-list">
            {courses.length ? (
              courses.map((course) => (
                <article
                  key={course.id}
                  className="course-picker-card"
                  style={{ '--course-color': courseColor(course) }}
                >
                  <label className="course-picker-visibility">
                    <input
                      type="checkbox"
                      data-course-check={course.id}
                      checked={visible.has(course.id)}
                      onChange={(e) => toggle(course, e.target.checked)}
                    />
                    <span className="course-picker-switch" aria-hidden="true" />
                    <span>
                      <b>{course.name}</b>
                      <small>{visible.has(course.id) ? 'Affiché sur la carte' : 'Masqué sur la carte'}</small>
                    </span>
                  </label>
                  <button
                    className="course-picker-profile"
                    data-course-profile={course.id}
                    aria-label={'Voir le profil de ' + course.name}
                    onClick={() => {
                      publicDialog.close();
                      showProfile(course);
                    }}
                  >
                    <ActionIcon name="mountain" />
                    <span>Voir le profil</span>
                  </button>
                  <div className="course-picker-metrics">
                    {metric('Distance', course.distance, 'km')}
                    {metric('Dénivelé +', course.gain, 'm', '+')}
                    {metric('Dénivelé −', course.loss, 'm', '−')}
                  </div>
                </article>
              ))
            ) : (
              <p className="course-picker-empty">Aucun parcours pour cette édition.</p>
            )}
          </div>
          <footer className="course-picker-footer">
            <span role="status">
              {count} parcours affiché{count > 1 ? 's' : ''}
            </span>
            <span>La carte se met à jour immédiatement.</span>
          </footer>
        </>
      );
    }
    paint(publicDialog, <CoursePicker />);
    publicDialog.classList.add('course-picker-dialog');
    publicDialog.setAttribute('aria-labelledby', 'coursePickerTitle');
    publicDialog.showModal();
    publicDialog.addEventListener(
      'close',
      () => {
        publicDialog.classList.remove('course-picker-dialog');
        publicDialog.removeAttribute('aria-labelledby');
      },
      { once: true },
    );
  }
  let mapGeneration = 0,
    operationalMapBound = false;
  async function renderMap() {
    const generation = ++mapGeneration;
    for (const id of routeLayers) {
      if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(id)) map.removeSource(id);
    }
    routeLayers = [];
    badges = [];
    starts = [];
    boardLines = [];
    ensureOperationalLayers(map);
    if (!operationalMapBound) {
      operationalMapBound = true;
      const select = (layer, key) => {
        if (map.getLayer(layer))
          map.on('click', layer, (event) => {
            const id = event.features?.[0]?.properties?.id;
            const record = ref(key, id);
            if (record) showPoint(record, key);
          });
      };
      const interactive = [
        'gt-post-clusters',
        'gt-post-cluster-count',
        'gt-post-icons',
        'gt-aid-station-icons',
        'gt-photographer-icons',
        'gt-point-icons',
        'gt-point-areas-fill',
        'gt-point-areas-outline',
      ];
      for (const layer of interactive) {
        if (map.getLayer(layer)) {
          map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
          map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
        }
      }
      const expandCluster = (layer) =>
        map.on('click', layer, async (event) => {
          const feature = event.features?.[0],
            clusterId = feature?.properties?.cluster_id;
          if (clusterId === undefined) return;
          const zoom = await map.getSource('gt-posts').getClusterExpansionZoom(clusterId);
          map.easeTo({ center: feature.geometry.coordinates, zoom });
        });
      expandCluster('gt-post-clusters');
      expandCluster('gt-post-cluster-count');
      select('gt-post-icons', 'posts');
      select('gt-aid-station-icons', 'aidStations');
      select('gt-photographer-icons', 'providers');
      select('gt-point-icons', 'mapElements');
      select('gt-point-areas-fill', 'mapElements');
      select('gt-point-areas-outline', 'mapElements');
    }
    const visiblePosts = toggleEnabled('staffToggle')
      ? rows('posts')
          .filter((record) => coordinates(record) && (repo.admin || record.publicVisible !== false))
          .map((record) => ({ record, ...coverage(state, record) }))
      : [];
    const visibleAidStations = toggleEnabled('aidToggle')
      ? rows('aidStations').filter((p) => coordinates(p) && p.visible !== false)
      : [];
    const visiblePhotographers = toggleEnabled('photographersToggle')
      ? rows('providers').filter((p) => {
          const type = ref('providerTypes', p.typeId);
          return providerPoints(p).length && normalize(`${p.typeId} ${type?.name}`).includes('photo');
        })
      : [];
    const visiblePoints = toggleEnabled('mapPointsToggle')
      ? rows('mapElements').filter((p) => coordinates(p) && (repo.admin || p.visible !== false))
      : [];
    flightStops = [
      ...visiblePosts.map(({ record }) => ({
        lng: record.lng,
        lat: record.lat,
        courseIds: record.courseIds,
        label: 'Poste ' + (record.number || record.name),
      })),
      ...visibleAidStations.map((p) => ({
        lng: p.lng,
        lat: p.lat,
        courseIds: p.courseIds,
        label: 'Ravito ' + (p.number || p.name),
      })),
    ];
    setOperationalData(
      map,
      operationalFeatureCollections({
        posts: visiblePosts,
        aidStations: visibleAidStations,
        photographers: visiblePhotographers,
        points: visiblePoints,
      }),
    );
    source('org-equipment', {
      type: 'FeatureCollection',
      features: repo.admin
        ? rows('equipment')
            .filter(coordinates)
            .flatMap((p) => {
              const t = ref('equipmentTypes', p.typeId);
              if (!t) return [];
              return Array.from({ length: Math.min(p.quantity, 100) }, (_, i) => {
                const a = ((p.orientation || 0) * Math.PI) / 180,
                  width = t.width || 1,
                  depth = t.depth || 1,
                  offset = i * (width + 0.5),
                  ring = [
                    [-width / 2, -depth / 2],
                    [width / 2, -depth / 2],
                    [width / 2, depth / 2],
                    [-width / 2, depth / 2],
                    [-width / 2, -depth / 2],
                  ].map(([x, y]) => {
                    x += offset;
                    return [
                      p.lng +
                        (x * Math.cos(a) - y * Math.sin(a)) / (111320 * Math.cos((p.lat * Math.PI) / 180)),
                      p.lat + (x * Math.sin(a) + y * Math.cos(a)) / 111320,
                    ];
                  });
                return {
                  type: 'Feature',
                  properties: { id: p.id, height: t.height || 1, color: t.color || '#94a3b8' },
                  geometry: { type: 'Polygon', coordinates: [ring] },
                };
              });
            })
        : [],
    });
    if (!map.getLayer('org-equipment-3d'))
      map.addLayer({
        id: 'org-equipment-3d',
        type: 'fill-extrusion',
        source: 'org-equipment',
        paint: {
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-opacity': 0.9,
        },
      });
    source('org-parcels', {
      type: 'FeatureCollection',
      features:
        repo.admin && toggleEnabled('ownersToggle')
          ? rows('parcels').map((p) => {
              const owner = ref('owners', p.ownerId);
              const status = ownerForEdition(owner || {}, editionId).agreementStatus;
              const ownerName = parcelOwnerName(owner);
              return {
                type: 'Feature',
                properties: {
                  id: p.id,
                  color: { approved: '#91E0C3', pending: '#FCFE47', to_contact: '#FA65A5', refused: '#B4232D' }[status],
                  label: ownerName + '\n' + (ownerAgreementLabels[status] || 'À contacter'),
                },
                geometry: p.geometry,
              };
            })
          : [],
    });
    if (!map.getLayer('org-parcels-fill')) {
      map.addLayer({
        id: 'org-parcels-fill',
        type: 'fill',
        source: 'org-parcels',
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.4 },
      });
      map.addLayer({
        id: 'org-parcels-line',
        type: 'line',
        source: 'org-parcels',
        paint: { 'line-color': '#151515', 'line-width': 2.4, 'line-dasharray': [3, 2] },
      });
      map.addLayer({
        id: 'org-parcels-label',
        type: 'symbol',
        source: 'org-parcels',
        minzoom: 14,
        layout: { 'text-field': ['get', 'label'], 'text-size': 13, 'text-max-width': 16 },
        paint: { 'text-color': '#151515', 'text-halo-color': '#FFF7E8', 'text-halo-width': 2 },
      });
      map.on('mouseenter', 'org-parcels-fill', () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'org-parcels-fill', () => (map.getCanvas().style.cursor = parcelMode ? 'crosshair' : ''));
      map.on('click', 'org-parcels-fill', (e) => {
        if (picking || parcelMode || dialog.open || !repo.admin) return;
        const p = ref('parcels', e.features?.[0]?.properties.id);
        if (p) showPoint({ lng: e.lngLat.lng, lat: e.lngLat.lat, ...p }, 'parcels');
      });
    }
    for (const course of rows('courses').filter(isVisible)) {
      try {
        const geo = await getTrace(course);
        if (generation !== mapGeneration) return;
        if (!geo) continue;
        const id = `org-course-${course.id}`,
          outline = id + '-halo',
          markers = id + '-markers',
          symbols = markers + '-symbols';
        const segments = traceSegments(geo),
          coords = segments.flat(),
          kilometers = kilometerFeatures(segments, course);
        boardLines.push(...segments.filter((line) => line.length >= 2));
        badges.push(...kilometers);
        if (coords.length > 1) starts.push(coords.slice(0, 2));
        const terminals =
          coords.length < 2
            ? []
            : [
                ['depart', coords[0]],
                ['arrivee', coords.at(-1)],
              ].map(([kind, position]) => ({
                type: 'Feature',
                properties: { marker: 'kelpost-' + kind },
                geometry: { type: 'Point', coordinates: position.slice(0, 2) },
              }));
        source(id, geo);
        map.addLayer({
          id: outline,
          type: 'line',
          source: id,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#fff7e8', 'line-width': 9, 'line-opacity': 0.86 },
        });
        map.addLayer({
          id,
          type: 'line',
          source: id,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': courseColor(course), 'line-width': 5, 'line-opacity': 1 },
        });
        source(markers, { type: 'FeatureCollection', features: terminals });
        map.addLayer({
          id: symbols,
          type: 'symbol',
          source: markers,
          minzoom: 12.5,
          layout: {
            'icon-pitch-alignment': 'viewport',
            'icon-rotation-alignment': 'viewport',
            'icon-image': ['get', 'marker'],
            'icon-anchor': 'bottom',
            'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.75, 16, 1.25],
            'icon-offset': [0, 2],
          },
        });
        routeLayers.push(outline, id, symbols, markers);
      } catch (error) {
        console.warn('Parcours indisponible', error);
      }
    }
    // Dynamic course layers are appended during this render. Keep operational
    // points above them, so a trail never hides an actionable post.
    for (const id of [
      'gt-point-areas-fill',
      'gt-point-areas-outline',
      'gt-post-clusters',
      'gt-post-cluster-count',
      'gt-post-icons',
      'gt-aid-station-icons',
      'gt-photographer-icons',
      'gt-point-icons',
    ])
      if (map.getLayer(id)) map.moveLayer(id);
    document.dispatchEvent(new window.Event('trail-courses'));
    await renderLiveMarkers(generation);
    updateCourseOptions();
  }
  async function renderLiveMarkers(generation) {
    liveMarkers.forEach((marker) => {
      views.release(marker.getElement());
      marker.remove();
    });
    liveMarkers = [];
    const clearTraffic = () => {
      source('org-live-traffic', { type: 'FeatureCollection', features: [] });
      liveTrafficPanel.hidden = true;
    };
    if (!Number.isFinite(liveTime)) {
      clearTraffic();
      return;
    }
    const atTime = liveTime;
    const courses = rows('courses').filter(
      (course) =>
        Number.isFinite(clockMinutes(course.departureTime)) &&
        Number.isFinite(durationMinutes(course.firstDuration)) &&
        Number.isFinite(durationMinutes(course.lastDuration)),
    );
    const states = [];
    for (const course of courses) {
      try {
        const coords = traceCoords(await getTrace(course));
        if (generation !== mapGeneration) return;
        if (coords.length < 2) continue;
        const pair = liveRunnerPairAt(course, atTime);
        if (!pair) continue;
        states.push({ course, coords, ...pair });
      } catch (error) {
        console.warn('Repères Live indisponibles pour ' + course.name, error);
      }
    }
    if (generation !== mapGeneration) return;
    const leaders = [];
    const addMarker = (course, kind, coords, runner, offset) => {
      const position = coordinateAtProgress(coords, runner.progress);
      if (!position) return null;
      const element = createLiveMarkerElement(course, kind, runner, views);
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleLiveMarkerDetails(
          element,
          liveMarkers.map((marker) => marker.getElement()),
        );
      });
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          element.click();
        }
      });
      liveMarkers.push(
        new maplibregl.Marker({ element, anchor: 'bottom', ...(offset ? { offset } : {}) })
          .setLngLat(position)
          .addTo(map),
      );
      return position;
    };
    // Add trailing runners first so leaders remain visible when two markers overlap.
    for (const { course, coords, first, last } of states)
      if (last.state === 'running')
        addMarker(
          course,
          'last',
          coords,
          last,
          Math.abs(first.progress - last.progress) < 0.001 ? [0, -42] : null,
        );
    for (const { course, coords, first } of states) {
      const position = addMarker(course, 'first', coords, first);
      if (position && first.state === 'running') leaders.push({ course, position });
    }
    const metersBetween = (a, b) => {
      const radius = 6371000,
        rad = Math.PI / 180,
        dLat = (b[1] - a[1]) * rad,
        dLng = (b[0] - a[0]) * rad,
        x = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
      return 2 * radius * Math.asin(Math.min(1, Math.sqrt(x)));
    };
    const risks = [];
    for (let i = 0; i < leaders.length; i++)
      for (let j = i + 1; j < leaders.length; j++) {
        const distance = metersBetween(leaders[i].position, leaders[j].position);
        if (distance <= 150) risks.push({ a: leaders[i], b: leaders[j], distance });
      }
    source('org-live-traffic', {
      type: 'FeatureCollection',
      features: risks.map(({ a, b, distance }) => ({
        type: 'Feature',
        properties: { distance: Math.round(distance) },
        geometry: { type: 'LineString', coordinates: [a.position, b.position] },
      })),
    });
    if (!map.getLayer('org-live-traffic-line'))
      map.addLayer({
        id: 'org-live-traffic-line',
        type: 'line',
        source: 'org-live-traffic',
        paint: {
          'line-color': '#ff7a00',
          'line-width': 5,
          'line-opacity': 0.9,
          'line-dasharray': [1.2, 1.2],
        },
      });
    if (!map.getLayer('org-live-traffic-glow'))
      map.addLayer({
        id: 'org-live-traffic-glow',
        type: 'line',
        source: 'org-live-traffic',
        paint: { 'line-color': '#ffb44c', 'line-width': 12, 'line-opacity': 0.28 },
      });
    if (tab !== 'live' && !root.hidden) {
      liveTrafficPanel.hidden = true;
      return;
    }
    const range = liveCourseRange(courses);
    liveTrafficPanel.hidden = false;
    const setMapTime = (time) => {
      liveTime = Math.max(range?.start ?? time, Math.min(range?.end ?? time, time));
      renderMap();
    };
    paint(
      liveTrafficPanel,
      <LivePanel
        atTime={{ label: liveClockLabel(atTime), value: atTime }}
        range={range}
        leaders={leaders}
        risks={risks}
        setTime={setMapTime}
        open={() => open('live')}
        exit={() => {
          liveTime = NaN;
          renderMap();
        }}
      />,
    );
  }
  function source(id, data) {
    if (map.getSource(id)) map.getSource(id).setData(data);
    else map.addSource(id, { type: 'geojson', data });
  }
  function finder() {
    const q = normalize(byId('publicVolunteerSearch').value.trim()),
      el = byId('publicVolunteerResults');
    if (!repo.admin || q.length < 2) {
      paint(el, null);
      el.classList.remove('open');
      return;
    }
    const publicState = state;
    const people = publicState.volunteers.filter(
      (v) =>
        normalize(`${v.firstName} ${v.lastName}`).includes(q) &&
        publicState.assignments.some(
          (a) =>
            a.volunteerId === v.id &&
            a.editionId === editionId &&
            publicState.posts.some((p) => p.id === a.postId),
        ),
    );
    el.classList.add('open');
    paint(
      el,
      people.length ? (
        people.slice(0, 15).map((v) => {
          const assignments = publicState.assignments.filter(
              (a) =>
                a.volunteerId === v.id &&
                a.editionId === editionId &&
                publicState.posts.some((p) => p.id === a.postId),
            ),
            firstPost = publicState.posts.find((p) => p.id === assignments[0]?.postId),
            initials = `${v.firstName?.[0] || ''}${v.lastName?.[0] || ''}`.toUpperCase();
          return (
            <button
              key={v.id}
              className="finder-person"
              data-missions={v.id}
              onClick={() => {
                el.classList.remove('open');
                missions(publicState, v.id);
              }}
            >
              <span className="finder-avatar">{initials || '?'}</span>
              <span className="finder-person-copy">
                <strong>{label(v)}</strong>
                <small>
                  {assignments.length} mission{assignments.length > 1 ? 's' : ''}
                  {firstPost ? ' · Poste ' + firstPost.number : ''}
                </small>
              </span>
              <span className="finder-arrow">→</span>
            </button>
          );
        })
      ) : (
        <div className="finder-empty">
          <span>?</span>
          <strong>Aucun poste trouvé</strong>
          <small>Vérifiez l’orthographe ou essayez avec votre prénom.</small>
        </div>
      ),
    );
  }
  function missions(s, id) {
    const volunteer = s.volunteers.find((v) => v.id === id),
      assignments = s.assignments
        .filter((a) => a.volunteerId === id && a.editionId === editionId)
        .sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || ''))),
      initials = `${volunteer?.firstName?.[0] || ''}${volunteer?.lastName?.[0] || ''}`.toUpperCase();
    paint(
      publicDialog,
      <div className="mission-dialog-shell">
        <header className="mission-dialog-header">
          <span className="mission-dialog-avatar">{initials || '?'}</span>
          <div>
            <small>MES MISSIONS · {edition().name}</small>
            <h2>{label(volunteer)}</h2>
            <p>
              {assignments.length} poste{assignments.length > 1 ? 's' : ''} attribué
              {assignments.length > 1 ? 's' : ''}
            </p>
          </div>
          <button id="missionsClose" onClick={() => publicDialog.close()} aria-label="Fermer">
            ×
          </button>
        </header>
        <div className="mission-dialog-list">
          {assignments.map((a) => {
            const p = s.posts.find((p) => p.id === a.postId);
            if (!p) return '';
            return (
              <article key={a.id} className="org-mission">
                <header>
                  <span className="mission-post-number">{p.number || '—'}</span>
                  <div>
                    <small>POSTE BÉNÉVOLE</small>
                    <h3>{p.name}</h3>
                  </div>
                </header>
                <div className="mission-meta">
                  <span>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <rect x="3" y="5" width="18" height="16" rx="2" />
                      <path d="M8 3v4M16 3v4M3 10h18" />
                    </svg>
                    {publicDateLabel(a.date || p.date)}
                  </span>
                  <span>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v5l3 2" />
                    </svg>
                    {assignmentHours(a)}
                  </span>
                </div>
                <p className="mission-instructions">
                  {a.instructions || p.instructions || 'Les consignes seront communiquées prochainement.'}
                </p>
                <div className="mission-actions">
                  <button
                    onClick={() => {
                      document.activeElement?.blur();
                      publicDialog.close();
                      requestAnimationFrame(() => showPoint(p, 'posts'));
                    }}
                    data-mission-map={p.id}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12Z" />
                      <circle cx="12" cy="9" r="2" />
                    </svg>
                    Voir sur la carte
                  </button>
                  {links(p)}
                </div>
              </article>
            );
          })}
        </div>
        <footer className="mission-dialog-footer">
          <span>Besoin d’aide ?</span>
          <p>Utilisez le lien personnel transmis par l’organisation pour poser une question.</p>
        </footer>
      </div>,
    );
    publicDialog.showModal();
  }
  async function personalMessages(token) {
    const closeButton = (
      <button id="personalClose" onClick={() => publicDialog.close()}>
        Fermer
      </button>
    );
    try {
      const data = await repo.conversation(token);
      async function send(e) {
        e.preventDefault();
        const f = new FormData(e.target);
        try {
          await repo.send(token, f.get('postId'), f.get('text'));
          await personalMessages(token);
        } catch (e) {
          byId('personalMessageError').textContent = e.message;
        }
      }
      paint(
        publicDialog,
        <>
          <h2>Messagerie · {label(data.volunteer)}</h2>
          {data.messages.map((m, i) => (
            <article key={m.id || i}>
              <h3>
                {data.posts.find((p) => p.id === m.postId)?.name || 'Poste'} · {m.status}
              </h3>
              {m.entries.map((x, j) => (
                <p key={j}>
                  <b>{x.author === 'admin' ? 'Organisation' : 'Vous'}</b> : {x.text}
                </p>
              ))}
            </article>
          ))}
          <form key={uid()} id="personalMessageForm" onSubmit={send}>
            <label>
              Poste
              <select name="postId" required>
                {data.posts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.number} · {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Votre question
              <textarea name="text" required maxLength="4000" />
            </label>
            <button>Envoyer</button>
          </form>
          <p id="personalMessageError" role="alert" />
          <button id="personalReload" onClick={() => personalMessages(token)}>
            Actualiser
          </button>
          {closeButton}
        </>,
      );
    } catch (e) {
      paint(
        publicDialog,
        <>
          <h2>Messagerie</h2>
          <p>{e.message}</p>
          {closeButton}
        </>,
      );
    }
    if (!publicDialog.open) publicDialog.showModal();
  }
  map.on('click', async (e) => {
    if (!picking && !parcelMode && !mapDetail.hidden) {
      mapDetail.hidden = true;
      document.querySelector('.map-stage').classList.remove('has-map-detail');
    }
    if (picking?.kind === 'point') {
      const form = byId('entityForm');
      form.elements.lat.value = e.lngLat.lat.toFixed(7);
      form.elements.lng.value = e.lngLat.lng.toFixed(7);
      cancelPick();
      open();
      dialog.showModal();
      return;
    }
    if (picking?.kind === 'polygon') {
      picking.points.push([e.lngLat.lng, e.lngLat.lat]);
      const points = picking.points;
      source('org-draft', {
        type: 'FeatureCollection',
        features:
          points.length > 1
            ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points } }]
            : [],
      });
      if (!map.getLayer('org-draft-line'))
        map.addLayer({
          id: 'org-draft-line',
          type: 'line',
          source: 'org-draft',
          paint: { 'line-color': '#ed762e', 'line-width': 4 },
        });
      return;
    }
    if (!parcelMode || dialog.open || !repo.admin) return;
    const selection = parcelMode;
    if (selection.pending && !selection.bulk) return;
    if (!selection.pending) selection.warnings = [];
    selection.pending++;
    renderParcelTools();
    try {
      const parcel = await selection.lookup(e);
      if (parcelMode !== selection) return;
      const existing = parcel.id ? parcel :
        rows('parcels').find(p => p.cadastralId === parcel.cadastralId);
      if (selection.bulk) {
        if (existing) selection.warnings.push(`${existing.name} est déjà associée à ${name('owners', existing.ownerId)}.`);
        else selection.toggle(parcel);
      } else {
        edit('parcels', existing || { ...parcel, ownerId: selection.ownerId });
      }
    } catch (e) {
      selection.warnings.push(e.name === 'TimeoutError' || e instanceof TypeError
        ? 'Cadastre indisponible. Réessayez ou dessinez la parcelle.'
        : e.message);
    } finally {
      selection.pending--;
      if (selection === parcelMode) {
        const { warnings } = selection;
        renderParcelTools(warnings.length > 1
          ? `${warnings.length} parcelles non ajoutées. ${warnings[0]}`
          : warnings[0]);
      }
    }
  });
  function hasParcelDraft() {
    return parcelMode && (parcelMode.pending || parcelMode.selected.size ||
      (picking?.kind === 'polygon' && picking.points.length));
  }
  function canDiscardParcels() {
    if (!hasParcelDraft()) return true;
    return confirm(picking?.kind === 'polygon'
      ? 'Abandonner le dessin de la parcelle ?'
      : 'Abandonner la sélection de parcelles sans enregistrer ?');
  }
  function warnBeforeLeavingMap(event) {
    if (!hasParcelDraft()) return;
    event.preventDefault();
    event.returnValue = true;
  }
  function beginParcelSelection(ownerId) {
    if (parcelMode) {
      if (!canDiscardParcels()) return;
      endParcelSelection();
    }
    parcelMode = createCadastreSession(
      map, state.settings.parcelApi, ownerId,
      () => !picking && !dialog.open && !parcelMode.pending,
      id => ref('parcels', id),
    );
    parcelMode.history = parcelContactHistory(state, editionId);
    window.addEventListener('beforeunload', warnBeforeLeavingMap);
    mapDetail.hidden = true;
    document.querySelector('.map-stage').classList.remove('has-map-detail');
    try {
      if (!map.getSource('org-cadastre')) {
        map.addSource('org-cadastre', {
          type: 'raster',
          tiles: [state.settings.cadastreUrl],
          tileSize: 256,
          maxzoom: 20,
          attribution: '© IGN / DGFiP · Parcellaire Express PCI · Licence Ouverte Etalab',
        });
        map.addLayer({
          id: 'org-cadastre',
          type: 'raster',
          source: 'org-cadastre',
          paint: { 'raster-opacity': 0.72 },
        });
      } else map.setLayoutProperty('org-cadastre', 'visibility', 'visible');
    } catch {
      renderParcelTools('Fond cadastral indisponible. Vous pouvez dessiner une parcelle.');
      return;
    }
    renderParcelTools();
  }
  function renderParcelTools(message) {
    const selection = parcelMode;
    const { bulk, selected, pending, ownerId, history } = selection;
    const parcels = [...selected.values()];
    mapTools.classList.add('is-picking');
    map.getCanvas().style.cursor = 'crosshair';
    renderTools(
      <CadastreTools
        owner={ref('owners', ownerId)}
        {...{ parcels, history, bulk, pending, message }}
        onConfirm={() => {
          selection.stopHover();
          if (parcels.length === 1) edit('parcels', { ...parcels[0], ownerId });
          else edit('parcels', { ownerId }, parcels);
        }}
        onToggle={() => {
          if (!canDiscardParcels()) return;
          selection.clear();
          selection.bulk = !bulk;
          renderParcelTools();
        }}
        onDraw={drawParcel}
        onFinish={() => {
          if (canDiscardParcels()) endParcelSelection();
        }}
        onLocate={(parcel) => {
          selection.stopHover();
          map.stop();
          const height = map.getContainer()?.clientHeight || 600;
          const bottom = Math.min(height * 0.5, mapTools.offsetHeight + (mobileViewport.matches ? 100 : 60));
          map.fitBounds(parcelBounds(parcel.geometry), {
            maxZoom: 18, pitch: 0,
            padding: { top: Math.min(80, height * 0.2), left: 36, right: 36, bottom },
          });
        }}
        onRemove={(parcel) => {
          selection.stopHover();
          selection.toggle(parcel);
          renderParcelTools(`${parcel.cadastralId} retirée de la sélection.`);
        }}
      />,
    );
  }
  function endParcelSelection() {
    window.removeEventListener('beforeunload', warnBeforeLeavingMap);
    parcelMode.dispose();
    parcelMode = false;
    if (map.getLayer('org-cadastre')) map.setLayoutProperty('org-cadastre', 'visibility', 'none');
    mapTools.classList.remove('is-picking');
    map.getCanvas().style.cursor = '';
    renderTools();
  }
  if (repo.admin) {
    terrain = initTerrain({
      initialState: legacyState(state, editionId),
      onSave: (raw) => {
        const next = acceptLegacy(state, raw, editionId);
        commit(next).catch((e) => {
          terrain?.replaceState(legacyState(state, editionId));
          status(e.message, true);
          alert(`Modification terrain non enregistrée : ${e.message}`);
        });
      },
    });
  }
  byId('publicVolunteerSearch').oninput = finder;
  updateEditionOptions();
  byId('editionSelect').onchange = (e) => selectEdition(e.target.value);
  for (const id of ['staffToggle', 'ownersToggle', 'aidToggle', 'photographersToggle', 'mapPointsToggle'])
    byId(id)?.addEventListener('change', renderMap);
  selectEdition(editionId, false);
  const token = personalToken || new URLSearchParams(location.hash.slice(1)).get('message');
  if (token) {
    history.replaceState(null, '', location.pathname + location.search);
    personalMessages(token);
  }
  if (repo.admin && !params.has('map')) open('dashboard');
  return {
    boardLines: () => boardLines,
    kilometers: () => badges,
    starts: () => starts,
    flightStops: () => flightStops,
    courseSegments: async (id) => traceSegments(await getTrace(ref('courses', id))),
    visibleCourses: () => rows('courses').filter(isVisible),
    courseCoordinates: async (id) => traceCoords(await getTrace(ref('courses', id))),
    fitCourses: focusVisibleCourses,
    getState: () => legacyState(state, editionId),
    getEdition: () => edition(),
    open,
    showPost: (post) => showPoint(post, 'posts'),
    setVolunteersVisible: () => renderMap(),
    refreshMap: renderMap,
    dispose() {
      clearTimeout(savedNoticeTimer);
      if (parcelMode) endParcelSelection();
      terrain?.dispose();
      for (const id of ['staffToggle', 'ownersToggle', 'aidToggle', 'photographersToggle', 'mapPointsToggle'])
        byId(id)?.removeEventListener('change', renderMap);
      for (const id of ['managerButton', 'editionSelect', 'publicVolunteerSearch']) {
        const control = byId(id);
        if (control) control.onclick = control.onchange = control.oninput = null;
      }
      ++mapGeneration;
      setOrganizerVisible(false);
      organizerView?.unmount();
      organizationView?.unmount();
      courseSheetView?.unmount();
      liveMarkers.forEach((marker) => marker.remove());
      profileMarker?.remove();
      views.dispose();
    },
  };
}
