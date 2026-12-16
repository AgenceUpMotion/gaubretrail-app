# Architecture et migration React

## Décision

React gère l’interface ; Next.js fournit l’exécution Node.js et les routes HTTP. Le backend PHP n’est plus appelé. SQLite conserve le document métier v3 afin de reprendre les exports existants sans modifier simultanément tout le modèle de données.

Cette version cible une instance Next.js sur un serveur disposant d’un disque persistant. Elle ne cible pas un système serverless à disque éphémère ni plusieurs serveurs avec chacun leur base locale. Si ce besoin apparaît, remplacer l’adaptateur de stockage par une base partagée avant de multiplier les instances.

## Organisation

| Répertoire / module | Responsabilité |
| --- | --- |
| `app/` | Routes et composition Next.js ; `app/api/[...path]/route.js` est uniquement l’entrée HTTP |
| `features/volunteers/` | Annuaire React, formulaire, import/export et sélecteurs métier du premier écran migré |
| `features/organization/` | Toutes les pages organisateur, en-tête partagé, annuaires, parcours, postes, terrain, simulation et paramètres React |
| `components/MapWorkspace.jsx` | Structure React de la carte et conteneurs stables pour son moteur |
| `components/ui/` | Composants React partagés : fenêtre modale, icônes d’action |
| `lib/repository.mjs` | Accès HTTP du navigateur, révision et session |
| `lib/state-store.mjs` | Snapshot observable partagé entre React et les écrans historiques |
| `server/api.mjs` | Autorisation, contrats des routes, erreurs JSON et limites de requêtes |
| `server/state-storage.mjs` | Transactions SQLite, état précédent, sessions et limite de connexion |
| `server/passwords.mjs` | Hachage et vérification des mots de passe |
| `server/public-state.mjs` | Projection publique respectant les autorisations de publication de l’ancienne API PHP |
| `domain.js`, `contacts.js` | Règles métier et conversion de données réutilisées ; pas de DOM |
| `organization.js`, `management.js`, `portal.js` | Coordination du repository, de la navigation et du moteur de carte ; adaptateurs des formulaires et panneaux cartographiques historiques |
| `app.js`, `map-host.js`, `landscape.js` | Carte et intégration MapLibre / Three.js |
| `tests/` | Tests des invariants et des frontières de migration |

`repository.js` à la racine est uniquement une réexportation de compatibilité. Toute nouvelle fonctionnalité importe les modules de `lib/` directement.

## Circulation des données

1. Le repository charge la session et le snapshot de l’API.
2. Les composants lisent le snapshot avec `useSyncExternalStore`.
3. Une modification construit un nouveau document sans modifier le snapshot existant.
4. Le repository transmet le document et sa révision dans `If-Match`.
5. Le serveur valide les mêmes règles métier et sauvegarde dans une transaction SQLite.
6. Le snapshot est publié après succès. Le raccord temporaire actualise aussi les vues historiques et la carte.

Une erreur de sauvegarde conserve le dernier snapshot confirmé. Deux écritures locales simultanées sont refusées. Deux organisateurs sur une même révision ne peuvent pas s’écraser : le second reçoit une erreur 409 et doit recharger. Les formulaires et aperçus d’import React refusent aussi d’appliquer un brouillon construit sur un snapshot devenu obsolète.

## Frontière React / historique

Toutes les pages de navigation organisateur sont des composants React, enregistrés dans `features/organization/mount.jsx`. React possède les enfants de `orgContent` et son en-tête ; la vue d’ensemble et les pages déjà migrées conservent leur conteneur React dédié. Les en-têtes utilisent le même composant `PageHeader`. Il n’existe plus de rendu de page par chaîne HTML dans `organization.js`.

Les composants gèrent leurs recherches, filtres, tris et états de chargement. Le raccord `pageApi()` expose les opérations existantes : sauvegarde, édition, import de traces, positionnement sur la carte et commandes terrain. Il conserve un repository unique. Un changement d’édition recrée la page pour réinitialiser ses filtres et fermer les brouillons de l’édition précédente. Les aperçus de traces ignorent les réponses arrivant après leur démontage.

`app/page.jsx` compose directement `ApplicationRuntime` et `MapWorkspace` : l’application n’extrait plus le corps de `index.html` et ne l’injecte plus avec `dangerouslySetInnerHTML`. `index.html` reste une référence de compatibilité utilisée par les tests du moteur cartographique. Les champs initiaux de `MapWorkspace` sont non contrôlés afin que ce moteur puisse encore les piloter.

Le bootstrap principal appelle maintenant `startPortal` explicitement. Il ne dépend plus d’un effet de bord lors de l’import ni d’un indicateur global `window`. Un démarrage est partagé par conteneur lors du rejeu des effets de Strict Mode.

L’adaptateur dispose maintenant les racines React, les observateurs, les événements de la carte et la carte WebGL lors du démontage réel du shell. Le rejeu des effets Strict Mode conserve le même démarrage. Les autres formulaires historiques restent à migrer ; conserver une seule route applicative tant que cette transition est ouverte.

## Contrat API conservé

| Route | Accès / résultat |
| --- | --- |
| `GET /api/session` | Disponibilité, état de connexion, configuration, capacités |
| `POST /api/login` | Identifiant + mot de passe ; cookie HttpOnly, SameSite=Strict, Secure en production |
| `POST /api/logout` | Révocation de la session |
| `GET /api/public` | Informations générales, éditions et identité publique. L’export public utilise la même projection |
| `GET /api/state` | Document complet et révision ; connexion obligatoire |
| `PUT /api/state` | Validation et sauvegarde ; connexion, origine autorisée et révision obligatoires |
| `GET /api/course-trace` | Trace du parcours. Session organisateur et édition concordante |
| `GET /api/map-assets/{ressource}` | Contexte du site et plan d’arrivée. Session organisateur de l’espace principal |
| `GET /api/my-mission` | Statut de candidature ou fiche individuelle. Lien privé actif pour le sujet et l’édition |
| `POST /api/my-mission` | Confirmation ou désistement pour une affectation existante, avec révision |
| `GET /api/my-mission/map` | Traces associées aux postes affectés et marqueurs de ces postes. Lien de mission actif et édition concordante |
| `POST` / `DELETE` sur `application-link` et `volunteer-link` | Création ou révocation par un organisateur |

Le serveur expose les capacités `state`, `applications`, `accounts`, `backups` et `audit`. Les candidatures sont séparées du planning et leur validation est transactionnelle. Les comptes nominatifs ont les rôles organisateur ou administrateur ; le compte configuré par environnement sert de secours. Les sessions durent 12 heures et les changements de compte les invalident. La messagerie reste masquée. Voir [la mise à jour de l’organisation](ameliorations-organisation.md).

Le lien de suivi d’une candidature donne accès à son statut. Le lien de mission donne accès à la participation validée et à ses affectations enregistrées. La carte exige des parcours explicitement liés aux postes affectés. Chaque lecture des données privées vérifie le lien dans le stockage de l’association et répond avec `Cache-Control: no-store`. Le suivi et les missions réutilisent le stockage des liens existants avec des sujets distincts. [Ressources privées et recette](plateforme.md#carte-et-ressources-privées)

## Adaptateurs restants

Les pages sont migrées. Certains formulaires d’édition et panneaux de carte (profils, sélection des parcours, détails d’un point et interventions terrain) utilisent encore les adaptateurs DOM de `organization.js` et `management.js`. La fiche de consultation d’un parcours et les formulaires de personnalisation sont déjà en React. Le moteur MapLibre / Three.js conserve son cycle de démarrage et de nettoyage explicite.

La prochaine étape de suppression des adaptateurs concerne ces formulaires et panneaux, puis le pilotage des commandes de carte par des références et événements React. Les styles `reference-*` restent utilisés par les nouveaux composants afin de conserver leur présentation.

Pour chaque écran, conserver les fonctionnalités existantes, tester les relations métier et le passage vers les écrans voisins, puis retirer son ancien rendu. Ne pas créer un second stockage ni faire manipuler les enfants d’un composant React par `innerHTML`.
