import React, { memo } from 'react';

// React owns the workspace. The map runtime attaches to these stable controls and containers.
export default memo(function MapWorkspace() {
  return <>
  <div id="portal"><p className="portal-loading" role="status">Chargement de Kelpost…</p></div>
  <header className="topbar">
    <div className="view-badge"><span>⛰</span> Carte 3D</div>
    <div className="topbar-brand"><img data-brand-logo="" src="/assets/kelpost-logo.svg" alt="Kelpost"/></div>
    <div className="topbar-actions">
      <a className="mobile-map-home" href="/">← Accueil</a>
      <button id="managerButton" className="topbar-action manager-action">👥 Gestion du trail</button>
      <button id="planButton" className="topbar-action secondary-action">Plan d'arrivée</button>
      <button type="button" className="theme-toggle" data-theme-toggle="" aria-label="Mode sombre" title="Mode sombre"><span className="theme-moon" aria-hidden="true">☾</span><span className="theme-sun" aria-hidden="true">☀</span></button>
    </div>
  </header>

  <main className="workspace">
    <aside id="panel" className="panel closed" aria-label="Options de la carte">
      <button id="closeMapOptions" className="mobile-sheet-close" type="button" aria-label="Fermer les options de la carte">×</button>
      <div className="panel-heading"><span>⚙</span> Explorer les parcours</div>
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
        <div className="section-title"><strong>Parcours de l’édition</strong><span id="routeCount">4 parcours</span></div>
        <div id="routeSwitcher" className="route-switcher" aria-label="Choisir un parcours">
          <button data-route="42" className="route active"><i className="dot black"></i><span><strong>42 km</strong><small>Grand trail</small></span></button>
          <button data-route="26" className="route"><i className="dot red"></i><span><strong>26 km</strong><small>Trail long</small></span></button>
          <button data-route="17" className="route"><i className="dot blue"></i><span><strong>17 km</strong><small>Trail court</small></span></button>
          <button data-route="8" className="route"><i className="dot green"></i><span><strong>8 km</strong><small>Découverte</small></span></button>
        </div>
        <small className="route-note">Sélectionnez un ou plusieurs parcours. Un repère est affiché à chaque kilomètre.</small>
      </section>

      <section className="panel-section options">
        <div className="section-title"><strong>Filtres de la carte</strong></div>
        <div className="toggles">
          <label><span>Bénévoles</span><input id="staffToggle" type="checkbox" defaultChecked/></label>
          <div id="postStatusLegend" className="post-status-legend" aria-label="États des postes"></div>
          <label id="ownersToggleControl"><span>Propriétaires</span><input id="ownersToggle" type="checkbox" defaultChecked/></label>
          <label><span><img src="/assets/kelpost-map/ravito.svg" alt=""/>Ravitaillements</span><input id="aidToggle" type="checkbox" defaultChecked/></label>
          <label><span><img src="/assets/kelpost-map/camera.svg" alt=""/>Photographes</span><input id="photographersToggle" type="checkbox" defaultChecked/></label>
          <label><span><img src="/assets/kelpost-map/balisage.svg" alt=""/>Points de terrain</span><input id="mapPointsToggle" type="checkbox" defaultChecked/></label>
        </div>
      </section>

      <section id="terrainOptions" className="panel-section options secondary-options">
        <div className="section-title"><strong>Vue du terrain</strong></div>
        <div className="terrain-buttons"><button id="flyFlat">Plan 2D</button><button id="flyRelief">Relief 3D</button><button id="flySite">Départ</button></div>
        <button id="courseBoard" type="button" aria-pressed="false" hidden>
          <svg width="32" height="28" viewBox="0 0 36 30" aria-hidden="true" stroke="#151515" strokeWidth="1.7" strokeLinejoin="round"><path fill="#91e0c3" d="m2 18 16-8 16 8v3l-16 7-16-7Z"></path><path fill="#fff7e8" d="m2 18 16-8 16 8-16 7Z"></path><path fill="#91e0c3" d="M7 18 15 3l6 10 3-5 5 10Z"></path><path fill="#fff7e8" d="m11 10 4-7 4 7-4-1Z"></path></svg>
          <span>Maquette des parcours<small>Relief limité aux tracés visibles</small></span>
        </button>
        <button id="flyOpen" type="button" aria-controls="flight" aria-expanded="false" hidden>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M3 19 10 5l4 8 3-5 5 11H3Z M7 11l3 2 3-2"></path></svg>
          Survol du parcours
        </button>
        <label id="reliefOptions" hidden>Kelpost Relief
          <select id="reliefQuality"><option value="eco">Économique</option><option value="standard">Standard</option><option value="high">Élevé</option></select>
        </label>
        <label className="terrain-scale">Échelle verticale <output id="reliefValue">×4</output><input id="reliefScale" type="range" min="1" max="8" step=".5" defaultValue="4"/></label>
        <div className="toggles">
          <label><span>Vue satellite</span><input id="satelliteToggle" type="checkbox"/></label>
          <label><span>Plan du village</span><input id="eventToggle" type="checkbox" defaultChecked/></label>
          <label><span>Arbres 3D</span><input id="treesToggle" type="checkbox" defaultChecked/></label>
          <label><span>Bâtiments 3D</span><input id="buildingsToggle" type="checkbox" defaultChecked/></label>
          <label><span>Relief 3D</span><input id="terrainToggle" type="checkbox" defaultChecked/></label>
        </div>
        <p id="landscapeStatus" className="landscape-status">Chargement de la végétation 3D…</p>
      </section>

      <div className="panel-footer"><small>La Gaubretière · Vendée</small><small>OpenStreetMap · OpenFreeMap · MapLibre DEM</small></div>
    </aside>

    <section className="map-stage">
      <div id="map"></div>
      <button id="boardReset" type="button" hidden aria-label="Recentrer la maquette" title="Recentrer la maquette">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"></path><circle cx="12" cy="12" r="4"></circle></svg>
      </button>
      <button id="mobileMapScrim" className="mobile-map-scrim" type="button" aria-label="Fermer le panneau de la carte" hidden></button>
      <div className="map-title">
        <span><strong id="routeTitle">42 KM</strong> · <span id="mapBrand">Kelpost</span></span>
        <h1 id="mapHeading">Les parcours en relief</h1>
      </div>
      <div id="mobileMapSearch" className="volunteer-finder">
        <button id="closeMapSearch" className="mobile-sheet-close" type="button" aria-label="Fermer la recherche">×</button>
        <label htmlFor="publicVolunteerSearch">Rechercher un bénévole affecté</label>
        <small>Consultez les affectations de cette édition.</small>
        <div className="finder-search-field">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m16 16 5 5"></path></svg>
          <input id="publicVolunteerSearch" type="search" autoComplete="off" placeholder="Prénom ou nom…"/>
        </div>
        <div id="publicVolunteerResults" className="finder-results"></div>
      </div>
      <div id="drawingToolbar" className="drawing-toolbar" hidden>
        <strong id="drawingTitle">Tracer sur la carte</strong>
        <span id="drawingHelp">Cliquez pour ajouter des points.</span>
        <div><button id="cancelDrawing" type="button">Annuler</button><button id="finishDrawing" type="button">Terminer</button></div>
      </div>
      <section id="flight" hidden aria-label="Survol 3D du tracé">
        <div className="flight-head">
          <strong>Survol</strong>
          <select aria-label="Parcours à survoler" id="flyCourse"></select>
          <button type="button" aria-label="Fermer le survol" id="flyClose">×</button>
        </div>
        <output id="flightProgress" aria-live="off"></output>
        <div id="flightDetails"></div>
        <div className="flight-scrub"><svg viewBox="0 0 600 36" preserveAspectRatio="none" aria-hidden="true"><path id="flyGraph" fill="none" stroke="currentColor" strokeWidth="2"></path></svg><input id="flySlider" aria-label="Distance parcourue en kilomètres" type="range" min="0" step="0.001" defaultValue="0"/></div>
        <div className="flight-actions"><button id="flyPlay" aria-pressed="false">▶ Lecture</button><select id="flySpeed" aria-label="Vitesse de survol" defaultValue="1"><option value="0.5">×0,5</option><option value="1">×1</option><option value="2">×2</option><option value="4">×4</option></select><button id="flyReset">Vue d’ensemble</button></div>
      </section>
      <button id="menuButton" className="menu-button" aria-label="Afficher les contrôles">⚙ Parcours</button>
      <nav className="mobile-map-dock" aria-label="Actions de la carte">
        <button id="mobileCourses" type="button" aria-label="Choisir les parcours et voir les profils"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20"></path></svg><span>Parcours</span></button>
        <button id="mobileSearch" type="button" aria-expanded="false" aria-controls="mobileMapSearch"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m15.5 15.5 5 5"></path></svg><span>Rechercher</span></button>
        <button id="mobileOptions" type="button" aria-expanded="false" aria-controls="panel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 17h16M8 4v6M16 14v6"></path></svg><span>Options</span></button>
      </nav>
    </section>
  </main>

  <aside id="managerDrawer" className="manager-drawer" aria-hidden="true">
    <header className="manager-header">
      <div><span className="eyebrow">ORGANISATION</span><h2>Équipe terrain</h2></div>
      <button id="closeManager" className="icon-button" aria-label="Fermer">×</button>
    </header>
    <div className="manager-edition">
      <span id="managerEditionName">Été 2026</span>
      <div className="manager-stats"><strong id="volunteerCount">0</strong> bénévoles · <strong id="terrainCount">0</strong> éléments terrain · <strong id="gpxCount">0</strong> parcours</div>
    </div>
    <nav className="manager-tabs" aria-label="Gestion terrain">
      <button className="manager-tab active" data-tab="volunteers">Bénévoles</button>
      <button className="manager-tab" data-tab="signs">Terrain</button>
      <button className="manager-tab" data-tab="routes">Importer GPX</button>
      <button className="manager-tab" data-tab="profiles">Fiches parcours</button>
      <button className="manager-tab" data-tab="backup">Sauvegarde</button>
    </nav>

    <div className="manager-content">
      <section className="manager-pane active" data-pane="volunteers">
        <form id="volunteerForm" className="manager-form">
          <input id="volunteerId" type="hidden"/>
          <label>Nom du bénévole<input id="volunteerName" required placeholder="Prénom Nom"/></label>
          <div className="coordinates-row">
            <label>Téléphone<input id="volunteerPhone" type="tel" autoComplete="tel" placeholder="06 00 00 00 00"/></label>
            <label>E-mail<input id="volunteerEmail" type="email" autoComplete="email" placeholder="nom@exemple.fr"/></label>
          </div>
          <label>Rôle<select id="volunteerRole" required>
            <option value="commissaire">Commissaire</option>
            <option value="ravitaillement">Ravitaillement</option>
            <option value="consigne">Consigne</option>
            <option value="retrait_dossard">Retrait dossard</option>
            <option value="retrait_puce">Retrait puce</option>
            <option value="parking">Parking</option>
          </select></label>
          <label>Consigne<textarea id="volunteerInstruction" rows="3" placeholder="Mission, horaires, point de vigilance…"></textarea></label>
          <label>Matériel nécessaire<textarea id="volunteerEquipment" rows="2" placeholder="Gilet, radio, barrières…"></textarea></label>
          <div className="coordinates-row">
            <label>Latitude<input id="volunteerLat" type="number" step="any" required/></label>
            <label>Longitude<input id="volunteerLng" type="number" step="any" required/></label>
          </div>
          <button id="pickVolunteerLocation" className="location-button" type="button">⌖ Choisir l'emplacement sur la carte</button>
          <fieldset className="history-editor">
            <legend>Affectations précédentes</legend>
            <div className="history-entry-fields">
              <input id="historyYear" type="number" min="2000" max="2100" placeholder="Année"/>
              <select id="historyRole"><option value="commissaire">Commissaire</option><option value="ravitaillement">Ravitaillement</option><option value="consigne">Consigne</option><option value="retrait_dossard">Retrait dossard</option><option value="retrait_puce">Retrait puce</option><option value="parking">Parking</option></select>
              <input id="historyLocation" placeholder="Lieu / secteur"/>
              <button id="addHistory" className="ghost-button" type="button">Ajouter</button>
            </div>
            <div id="historyDraftList" className="history-list"></div>
          </fieldset>
          <div className="form-actions"><button id="cancelVolunteerEdit" className="ghost-button" type="button" hidden>Annuler</button><button className="primary-button" type="submit">Enregistrer le bénévole</button></div>
        </form>
        <div className="admin-toolbar">
          <div><strong>Annuaire administratif</strong><small id="adminVolunteerCount"></small></div>
          <input id="adminVolunteerSearch" type="search" placeholder="Rechercher un nom, mail, téléphone…"/>
          <select id="adminRoleFilter"><option value="">Tous les rôles</option><option value="commissaire">Commissaires</option><option value="ravitaillement">Ravitaillement</option><option value="consigne">Consigne</option><option value="retrait_dossard">Retrait dossard</option><option value="retrait_puce">Retrait puce</option><option value="parking">Parking</option></select>
          <label className="admin-visible"><input id="adminStaffVisible" type="checkbox" defaultChecked/> Afficher les bénévoles sur la carte</label>
        </div>
        <div id="volunteerList" className="admin-volunteer-list"></div>
      </section>

      <section className="manager-pane" data-pane="signs">
        <details className="terrain-tool" open>
          <summary>Panneaux de sécurité</summary>
        <form id="signForm" className="manager-form">
          <label>Texte du panneau<input id="signLabel" required defaultValue="ATTENTION — COURSE À PIED"/></label>
          <label>Note / sens de pose<textarea id="signNote" rows="2" placeholder="Visible depuis la D755, orienté vers…"></textarea></label>
          <div className="coordinates-row">
            <label>Latitude<input id="signLat" type="number" step="any" required/></label>
            <label>Longitude<input id="signLng" type="number" step="any" required/></label>
          </div>
          <button id="pickSignLocation" className="location-button" type="button">⌖ Choisir l'emplacement sur la carte</button>
          <button className="primary-button" type="submit">Ajouter le panneau</button>
        </form>
        <div id="signList" className="manager-list"></div>
        </details>

        <details className="terrain-tool">
          <summary>Ravitaillements du parcours</summary>
          <form id="aidForm" className="manager-form">
            <label>Nom du ravitaillement<input id="aidName" required placeholder="Ravito km 17"/></label>
            <div className="coordinates-row"><label>Ouverture<input id="aidOpen" type="time"/></label><label>Fermeture<input id="aidClose" type="time"/></label></div>
            <label>Responsable<input id="aidManager" placeholder="Nom du responsable"/></label>
            <label>Produits et matériel<textarea id="aidSupplies" rows="3" placeholder="Eau, fruits, gobelets, tables…"></textarea></label>
            <div className="coordinates-row"><label>Latitude<input id="aidLat" type="number" step="any" required/></label><label>Longitude<input id="aidLng" type="number" step="any" required/></label></div>
            <button id="pickAidLocation" className="location-button" type="button">⌖ Choisir l'emplacement sur la carte</button>
            <button className="primary-button" type="submit">Ajouter le ravitaillement</button>
          </form>
          <div id="aidList" className="manager-list"></div>
        </details>

        <details className="terrain-tool">
          <summary>Zones à débroussailler</summary>
          <form id="brushForm" className="manager-form">
            <label>Nom de la zone<input id="brushName" required placeholder="Chemin du Bois — secteur 1"/></label>
            <div className="coordinates-row"><label>Priorité<select id="brushPriority" defaultValue="normal"><option value="high">Haute</option><option value="normal">Normale</option><option value="low">Basse</option></select></label><label>À réaliser avant<input id="brushDeadline" type="date"/></label></div>
            <label>Responsable<input id="brushManager" placeholder="Équipe ou personne"/></label>
            <label>Consigne et matériel<textarea id="brushNote" rows="3" placeholder="Largeur à dégager, débroussailleuse, EPI…"></textarea></label>
            <button id="drawBrush" className="location-button" type="submit">▱ Tracer la zone sur la carte</button>
          </form>
          <div id="brushList" className="manager-list"></div>
        </details>

        <details className="terrain-tool">
          <summary>Balisage et débalisage</summary>
          <form id="markingForm" className="manager-form">
            <label>Nom du secteur<input id="markingName" required placeholder="42 km — secteur La Brière"/></label>
            <div className="coordinates-row"><label>État<select id="markingStatus"><option value="to_mark">À baliser</option><option value="marked">Balisé</option><option value="to_unmark">À débaliser</option><option value="unmarked">Débalisé</option></select></label><label>Date prévue<input id="markingDate" type="date"/></label></div>
            <label>Responsable<input id="markingManager" placeholder="Équipe ou personne"/></label>
            <label>Consigne<textarea id="markingNote" rows="2" placeholder="Couleur, fléchage, points sensibles…"></textarea></label>
            <button id="drawMarking" className="location-button" type="submit">⌁ Tracer le secteur sur la carte</button>
          </form>
          <div id="markingList" className="manager-list"></div>
        </details>
      </section>

      <section className="manager-pane" data-pane="routes">
        <div className="import-card">
          <strong>Importer un parcours GPX</strong>
          <p>Le parcours sera rattaché uniquement à l'édition sélectionnée.</p>
          <label className="file-button">Choisir un fichier .gpx<input id="gpxInput" type="file" accept=".gpx,application/gpx+xml"/></label>
        </div>
        <div id="gpxList" className="manager-list"></div>
      </section>

      <section className="manager-pane" data-pane="profiles">
        <div className="profiles-heading"><strong>Fiches parcours</strong><p>Distance, dénivelé positif, dénivelé négatif et profil altimétrique.</p></div>
        <div id="profileList" className="profile-list"></div>
      </section>

      <section className="manager-pane" data-pane="backup">
        <div className="backup-card">
          <strong>Sauvegarde des deux éditions</strong>
          <p>Les données sont enregistrées automatiquement sur cet appareil. Exportez régulièrement un fichier de secours.</p>
          <button id="exportData" className="primary-button" type="button">↓ Exporter toutes les données</button>
          <label className="file-button">↑ Restaurer un fichier JSON<input id="importData" type="file" accept="application/json,.json"/></label>
          <small id="backupStatus"></small>
        </div>
      </section>
    </div>
  </aside>
  <div id="drawerScrim" className="drawer-scrim"></div>

  <dialog id="planDialog">
    <button id="closePlan" className="close-plan">×</button>
    <img alt="Plan Gaubre’Trail 2026" hidden/>
    <p role="status" hidden>Le plan d’arrivée est indisponible.</p>
  </dialog>
  </>;
});
