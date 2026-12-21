import React, { memo, useLayoutEffect, useRef, useState } from 'react';

// React owns the workspace. The map runtime attaches to these stable controls and containers.
export default memo(function MapWorkspace() {
  const [panel, setPanel] = useState(null);
  const [plan, setPlan] = useState(null);
  const planDialog = useRef(null);
  const search = useRef(null);
  const finder = useRef(null);
  const closeOptions = useRef(null);
  const trigger = useRef(null);
  function closePanel(restore = true) {
    if (document.activeElement === search.current) search.current.blur();
    setPanel(null);
    if (restore && window.matchMedia('(max-width: 800px)').matches) trigger.current?.focus({ preventScroll: true });
    trigger.current = null;
  }
  function toggle(next, event) {
    if (panel === next) return closePanel(false);
    trigger.current = event.currentTarget;
    setPanel(next);
  }
  useLayoutEffect(() => {
    if (!panel) return;
    const sheet = finder.current;
    const viewport = panel === 'search' && window.visualViewport;
    // The soft keyboard can shrink the visible area without changing 100dvh.
    function fitSearch() {
      const available = viewport.offsetTop + viewport.height - sheet.getBoundingClientRect().top;
      sheet.style.setProperty('--search-height', Math.max(0, available) + 'px');
    }
    if (viewport) {
      fitSearch();
      viewport.addEventListener('resize', fitSearch);
      viewport.addEventListener('scroll', fitSearch);
    }
    (panel === 'search' ? search : closeOptions).current?.focus({ preventScroll: true });
    const escape = (event) => {
      if (event.key === 'Escape') closePanel();
    };
    const hide = () => closePanel(false);
    document.addEventListener('keydown', escape);
    document.addEventListener('trail-close-panels', hide);
    return () => {
      if (viewport) {
        viewport.removeEventListener('resize', fitSearch);
        viewport.removeEventListener('scroll', fitSearch);
        sheet.style.removeProperty('--search-height');
      }
      document.removeEventListener('keydown', escape);
      document.removeEventListener('trail-close-panels', hide);
    };
  }, [panel]);
  return (
    <>
      <div id="portal">
        <p className="portal-loading" role="status">
          Chargement de Kelpost…
        </p>
      </div>
      <header className="topbar">
        <div className="view-badge">
          <span>⛰</span> Carte 3D
        </div>
        <div className="topbar-brand">
          <img data-brand-logo="" src="/assets/kelpost-logo.svg" alt="Kelpost" />
        </div>
        <div className="topbar-actions">
          <a className="mobile-map-home" href="/">
            ← Accueil
          </a>
          <button id="managerButton" className="topbar-action manager-action">
            👥 Gestion du trail
          </button>
          <button
            id="planButton"
            onClick={() => {
              setPlan('loading');
              planDialog.current.showModal();
            }}
            className="topbar-action secondary-action"
          >
            Plan d'arrivée
          </button>
          <button
            type="button"
            className="theme-toggle"
            data-theme-toggle=""
            aria-label="Mode sombre"
            title="Mode sombre"
          >
            <span className="theme-moon" aria-hidden="true">
              ☾
            </span>
            <span className="theme-sun" aria-hidden="true">
              ☀
            </span>
          </button>
        </div>
      </header>

      <main className="workspace">
        <aside
          id="panel"
          className={panel === 'options' ? 'panel' : 'panel closed'}
          aria-label="Options de la carte"
        >
          <button
            id="closeMapOptions"
            ref={closeOptions}
            onClick={() => closePanel()}
            className="mobile-sheet-close"
            type="button"
            aria-label="Fermer les options de la carte"
          >
            ×
          </button>
          <div className="panel-heading">
            <span>⚙</span> Explorer les parcours
          </div>
          <p className="panel-intro">Choisissez une distance puis explorez le tracé en relief.</p>

          <section className="panel-section edition-card">
            <label htmlFor="editionSelect">Édition affichée</label>
            <select id="editionSelect">
              <option value="summer">Été 2026</option>
              <option value="winter">Hiver · nocturne</option>
            </select>
            <small id="editionHint">Parcours estivaux.</small>
          </section>

          <section id="editionRoutes" className="panel-section">
            <div className="section-title">
              <strong>Parcours de l’édition</strong>
              <span id="routeCount">4 parcours</span>
            </div>
            <div id="routeSwitcher" className="route-switcher" aria-label="Choisir un parcours">
              <button data-route="42" className="route active">
                <i className="dot black"></i>
                <span>
                  <strong>42 km</strong>
                  <small>Grand trail</small>
                </span>
              </button>
              <button data-route="26" className="route">
                <i className="dot red"></i>
                <span>
                  <strong>26 km</strong>
                  <small>Trail long</small>
                </span>
              </button>
              <button data-route="17" className="route">
                <i className="dot blue"></i>
                <span>
                  <strong>17 km</strong>
                  <small>Trail court</small>
                </span>
              </button>
              <button data-route="8" className="route">
                <i className="dot green"></i>
                <span>
                  <strong>8 km</strong>
                  <small>Découverte</small>
                </span>
              </button>
            </div>
            <small className="route-note">Sélectionnez un ou plusieurs parcours.</small>
          </section>

          <section className="panel-section options">
            <div className="section-title">
              <strong>Filtres de la carte</strong>
            </div>
            <div className="toggles">
              <label>
                <span>Postes bénévoles</span>
                <input id="staffToggle" type="checkbox" aria-controls="postStatusLegend" defaultChecked />
              </label>
              <div id="postStatusLegend" className="post-status-legend" role="group" aria-label="États des postes"></div>
              <label>
                <span>
                  <img src="/assets/kelpost-map/kilometre.svg" alt="" />
                  Bornes kilométriques
                </span>
                <input id="kilometersToggle" type="checkbox" defaultChecked />
              </label>
              <label id="ownersToggleControl">
                <span>
                  <img src="/assets/kelpost-map/proprietaire.svg" alt="" />
                  Propriétaires
                </span>
                <input id="ownersToggle" type="checkbox" defaultChecked />
              </label>
              <label id="parcelCoursesControl" hidden>
                <span>Parcelles liées aux parcours de l’édition uniquement</span>
                <input id="parcelCoursesToggle" type="checkbox" />
              </label>
              <label>
                <span>
                  <img src="/assets/kelpost-map/ravito.svg" alt="" />
                  Ravitaillements
                </span>
                <input id="aidToggle" type="checkbox" defaultChecked />
              </label>
              <label>
                <span>
                  <img src="/assets/kelpost-map/camera.svg" alt="" />
                  Photographes
                </span>
                <input id="photographersToggle" type="checkbox" defaultChecked />
              </label>
              <label>
                <span>
                  <img src="/assets/kelpost-map/balisage.svg" alt="" />
                  Points de terrain
                </span>
                <input id="mapPointsToggle" type="checkbox" defaultChecked />
              </label>
            </div>
          </section>

          <section id="terrainOptions" className="panel-section options secondary-options">
            <div className="section-title">
              <strong>Vue du terrain</strong>
            </div>
            <div className="terrain-buttons">
              <button id="flyFlat">Plan 2D</button>
              <button id="flyRelief">Relief 3D</button>
              <button id="flySite">Départ</button>
            </div>
            <button id="courseBoard" type="button" aria-pressed="false" hidden>
              <svg
                width="32"
                height="28"
                viewBox="0 0 36 30"
                aria-hidden="true"
                stroke="#151515"
                strokeWidth="1.7"
                strokeLinejoin="round"
              >
                <path fill="#91e0c3" d="m2 18 16-8 16 8v3l-16 7-16-7Z"></path>
                <path fill="#fff7e8" d="m2 18 16-8 16 8-16 7Z"></path>
                <path fill="#91e0c3" d="M7 18 15 3l6 10 3-5 5 10Z"></path>
                <path fill="#fff7e8" d="m11 10 4-7 4 7-4-1Z"></path>
              </svg>
              <span>
                Maquette des parcours<small>Relief limité aux tracés visibles</small>
              </span>
            </button>
            <button
              id="flyOpen"
              onClick={() => {
                if (window.matchMedia('(max-width: 800px)').matches) closePanel(false);
              }}
              type="button"
              aria-controls="flight"
              aria-expanded="false"
              hidden
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 19 10 5l4 8 3-5 5 11H3Z M7 11l3 2 3-2"></path>
              </svg>
              Survol du parcours
            </button>
            <label id="reliefOptions" hidden>
              Kelpost Relief
              <select id="reliefQuality">
                <option value="eco">Économique</option>
                <option value="standard">Standard</option>
                <option value="high">Élevé</option>
              </select>
            </label>
            <label className="terrain-scale">
              Échelle verticale <output id="reliefValue">×4</output>
              <input id="reliefScale" type="range" min="1" max="8" step=".5" defaultValue="4" />
            </label>
            <div className="toggles">
              <label>
                <span>Vue satellite</span>
                <input id="satelliteToggle" type="checkbox" />
              </label>
              <label>
                <span>Plan du village</span>
                <input id="eventToggle" type="checkbox" defaultChecked />
              </label>
              <label>
                <span>Arbres 3D</span>
                <input id="treesToggle" type="checkbox" defaultChecked />
              </label>
              <label>
                <span>Bâtiments 3D</span>
                <input id="buildingsToggle" type="checkbox" defaultChecked />
              </label>
              <label>
                <span>Relief 3D</span>
                <input id="terrainToggle" type="checkbox" defaultChecked />
              </label>
            </div>
            <p id="landscapeStatus" className="landscape-status">
              Chargement de la végétation 3D…
            </p>
          </section>

          <div className="panel-footer">
            <small>La Gaubretière · Vendée</small>
            <small>OpenStreetMap · OpenFreeMap · MapLibre DEM</small>
          </div>
        </aside>

        <section className="map-stage">
          <div id="map"></div>
          <button
            id="boardReset"
            type="button"
            hidden
            aria-label="Recentrer la maquette"
            title="Recentrer la maquette"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"></path>
              <circle cx="12" cy="12" r="4"></circle>
            </svg>
          </button>
          <button
            id="mobileMapScrim"
            onClick={() => closePanel()}
            className="mobile-map-scrim"
            type="button"
            aria-label="Fermer le panneau de la carte"
            hidden={!panel}
          ></button>
          <div className="map-title">
            <span>
              <strong id="routeTitle">42 KM</strong> · <span id="mapBrand">Kelpost</span>
            </span>
            <h1 id="mapHeading">Les parcours en relief</h1>
          </div>
          <div
            id="mobileMapSearch"
            ref={finder}
            className={panel === 'search' ? 'volunteer-finder is-open' : 'volunteer-finder'}
            role="search"
            aria-label="Recherche sur la carte"
          >
            <button
              id="closeMapSearch"
              onClick={() => closePanel()}
              className="mobile-sheet-close"
              type="button"
              aria-label="Fermer la recherche"
            >
              ×
            </button>
            <label htmlFor="publicVolunteerSearch">Rechercher sur la carte</label>
            <small>Bénévoles, postes, ravitaillements, photographes et propriétaires.</small>
            <div className="finder-search-field">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7"></circle>
                <path d="m16 16 5 5"></path>
              </svg>
              <input
                id="publicVolunteerSearch"
                ref={search}
                type="search"
                autoComplete="off"
                aria-controls="publicVolunteerResults"
                placeholder="Nom, lieu ou numéro de poste…"
              />
            </div>
            <div
              id="publicVolunteerResults"
              className="finder-results"
              aria-live="polite"
            ></div>
          </div>
          <div id="drawingToolbar" className="drawing-toolbar" hidden></div>
          <section id="flight" hidden aria-label="Survol 3D du tracé"></section>
          <button
            id="menuButton"
            onClick={(event) => toggle('options', event)}
            className="menu-button"
            aria-label="Afficher les contrôles"
          >
            ⚙ Parcours
          </button>
          <nav className="mobile-map-dock" aria-label="Actions de la carte">
            <button
              id="mobileCourses"
              onClick={() => {
                closePanel(false);
                document.getElementById('coursePicker')?.click();
              }}
              type="button"
              aria-label="Choisir les parcours et voir les profils"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20"></path>
              </svg>
              <span>Parcours</span>
            </button>
            <button
              id="mobileSearch"
              onClick={(event) => toggle('search', event)}
              type="button"
              aria-expanded={panel === 'search'}
              aria-controls="mobileMapSearch"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5"></circle>
                <path d="m15.5 15.5 5 5"></path>
              </svg>
              <span>Rechercher</span>
            </button>
            <button
              id="mobileOptions"
              onClick={(event) => toggle('options', event)}
              type="button"
              aria-expanded={panel === 'options'}
              aria-controls="panel"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 7h16M4 17h16M8 4v6M16 14v6"></path>
              </svg>
              <span>Options</span>
            </button>
          </nav>
        </section>
      </main>

      <aside id="managerDrawer" className="manager-drawer" aria-hidden="true"></aside>
      <div id="drawerScrim" className="drawer-scrim"></div>

      <dialog id="planDialog" ref={planDialog} onClose={() => setPlan(null)}>
        <button id="closePlan" onClick={() => planDialog.current.close()} className="close-plan">
          ×
        </button>
        <img
          alt="Plan Gaubre’Trail 2026"
          src={plan ? './api/map-assets/arrival-plan' : undefined}
          hidden={!plan || plan === 'error'}
          onError={() => setPlan('error')}
        />
        <p role="status" hidden={plan !== 'error'}>
          Le plan d’arrivée est indisponible.
        </p>
      </dialog>
    </>
  );
});
