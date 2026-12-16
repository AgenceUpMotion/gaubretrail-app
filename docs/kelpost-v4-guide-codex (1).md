# Kelpost V4 — référence UX/UI et fonctionnelle

Prototype interactif autonome, conçu à partir de Kelpost V3 et de l'analyse de `AgenceUpMotion/gaubretrail-app` (branche `main`). Il illustre les fonctionnalités existantes et les évolutions du cahier des charges V4 ; il ne remplace ni le backend, ni le modèle de données, ni les composants de production.

## Ouvrir la démonstration

Ouvrir `kelpost-prototype-v4.html` dans un navigateur. À l'accueil, cliquer sur **Démo organisation**, puis **Entrer dans la démo organisateur**. Le menu est organisé en groupes repliables. La vue **Toutes les vues** est accessible dans Administration, ou avec `#modules` à la fin de l'URL locale. Les données restent en mémoire, et un rechargement réinitialise le scénario. Export/import JSON V4 dans Éditions & sauvegarde. Aucun serveur requis. Les fontes Nunito et Inter sont chargées depuis Google Fonts si le réseau est disponible ; sinon une police de secours est utilisée.

### Accès bénévoles de démonstration (édition Hiver #3)

- `KEL-012` : candidature en attente (Emma Thomas).
- `KEL-011` : validé, sans affectation (Sacha Dubois).
- `KEL-001` : validé et affecté (Camille Martin).

Ces codes ne sont pas des mécanismes de sécurité réels. Les utilisateurs de démonstration et les données ne doivent jamais être migrés en production. La carte ne doit apparaître que pour un bénévole identifié, validé, avec une affectation confirmée et un accès valide pour cette édition. La protection de production est côté serveur, y compris les ressources statiques, GeoJSON, GPX, KML, caches et API. Un lien révoqué doit perdre ses droits ; un document téléchargé reste lisible hors connexion.

## Inventaire des 34 routes

| Groupe | Vue | Fragment |
|---|---|---|
| Public | Accueil | `#home` |
| Public | Inscription | `#signup` |
| Public | Accès personnel | `#search` |
| Privé | Mission et statuts (en attente, validé sans poste, affecté, refusé) | `#mission` |
| Privé | Préférences et disponibilités | `#preferences` |
| Privé | Carte autorisée | `#mission-map` |
| Public | Connexion organisateur (maquette) | `#login` |
| Pilotage | Vue d'ensemble | `#dashboard` |
| Pilotage | Échéancier | `#tasks` |
| Pilotage | Frise, barrières et brouillons de relèves | `#timeline` |
| Équipe | Annuaire | `#volunteers` |
| Équipe | Candidatures | `#applications` |
| Équipe | Postes et affectations | `#posts` |
| Équipe | Affectation intelligente | `#matching` |
| Équipe | Convocations | `#convocations` |
| Parcours | Imports et fiches | `#courses` |
| Parcours | Analyse des parcours | `#analysis` |
| Parcours | Carte terrain | `#map` |
| Terrain | Balisage, panneaux, débroussaillage | `#terrain` |
| Terrain | Ravitaillements | `#aid` |
| Terrain | Propriétaires / accords | `#owners` |
| Logistique | Inventaire | `#equipment` |
| Logistique | Consommables / stocks | `#logistics` |
| Logistique | Prestataires | `#suppliers` |
| Jour J | PC course | `#pc` |
| Jour J | Chronométrage / passages | `#timing` |
| Jour J | Roadbook terrain / PC | `#roadbook` |
| Connecteurs | Njuko | `#njuko` |
| Administration | Associations / événements | `#clubs` |
| Administration | Utilisateurs / rôles | `#users` |
| Administration | Éditions / sauvegarde | `#settings` |
| Administration | Journal et exports | `#audit` |
| Administration | Identité, PWA cible et pictogrammes | `#branding` |
| Administration | Index des vues | `#modules` |

## Scénarios de recette à reproduire dans le projet réel

1. Ouvrir les trois codes bénévoles. Les deux premiers ne doivent pas afficher de tracé. Le troisième affiche la fiche et sa carte. Révoquer son accès depuis Convocations et vérifier que son code de démonstration est bloqué.
2. Inscrire un bénévole avec créneaux, préférences, missions exclues, mobilité et binôme. Examiner la candidature. Les préférences restent modifiables avant affectation. Les compétences obligatoires doivent être vérifiées par l'organisation, jamais auto-déclarées comme validées.
3. Lancer l'analyse démo dans Hiver #3 : sept observations fictives, dont un doublon de poste existant. Sélectionner, modifier, fusionner, refuser ou accepter. Relancer : ne pas recréer les postes ou les suggestions déjà examinées.
4. Accepter Emma Thomas dans Candidatures puis lancer Affectation intelligente : vérifier Sacha et Emma ensemble sur un poste compatible, et les missions supplémentaires de retour matériel. Les propositions ne sont pas validées avant action explicite.
5. Prévisualiser les horaires, ajouter une relève dans la frise. Les brouillons de relève sont séparés du planning validé. Ne jamais écraser des missions existantes sans revue des conséquences.
6. Dans PC course, pointer une absence, proposer un renfort, vérifier la capacité et les disponibilités, puis créer et clôturer un incident. Comparer les présences réelles aux besoins planifiés.
7. Charger un aperçu fictif de Njuko, associer les épreuves, appliquer les effectifs locaux, puis actualiser explicitement les passages dans Logistique. Modifier les ratios et vérifier les quantités. Tester l'export du roadbook terrain et celui du PC.
8. Changer d'association dans Associations & événements : l'espace de démonstration Collines est vide, séparé par édition. Tester la création d'une édition, le thème sombre et l'export/restauration V4.

## Ressources

- `identite/` : charte graphique déjà approuvée, logos SVG/PNG, icônes PWA, tokens JSON et CSS. Palette : #FCFE47, #FA65A5, #91E0C3, #151515, #FFF7E8. Nunito pour les titres, Inter pour l'interface.
- `pictogrammes/` : 14 marqueurs SVG et PNG @2x, dont le repère kilométrique dynamique (remplacer `__KM__` par un entier), ancrage bas-centre. La planche `apercu.png` montre la famille. Les couleurs ne doivent pas être le seul indicateur d'état.
- `apercus/` : captures de la maquette desktop et mobile.

## Consignes pour l'intégration Codex

- Préserver les données existantes et l'architecture Next.js / React / Node / MapLibre / Three.js / stockage SQLite-Supabase. Utiliser `AGENTS.md` et `docs/architecture.md`, `docs/plateforme.md`, `docs/audit-2026-12-14.md` pour vérifier l'état courant du dépôt. Le HTML est une référence de rendu et de flux, pas le code à copier tel quel.
- Prioriser la confidentialité des parcours : examiner `domain.js` (`publicData`), `scripts/sync-assets.mjs`, `server/api.mjs`, `server/missions.mjs` et les ressources géographiques du dépôt. Réutiliser les liens privés. Ne pas réécrire l'historique Git ni modifier la visibilité sans autorisation.
- Intégrer le design system via les composants React existants et poursuivre la migration du code historique. Conserver les fonctions cartographiques réelles, plus riches que la maquette.
- Développer l'analyse géographique réelle côté serveur, à partir de données OSM/IGN récupérées légalement, de la topologie des parcours et d'indices de confiance. Gérer les ponts/tunnels, les boucles, les doublons, les passages multiples, l'historique de validation. Toute proposition reste une aide à la décision nécessitant reconnaissance terrain.
- Réutiliser `routePosition`, `estimatePresence`, `runnerPassageAt`, `courseStops`, `timelineRows`, `coverage`, `conflicts`, `planAssignments`. Étendre le moteur d'affectation avec relèves, compétences, préférences, déplacements réels, optimisation globale et validation transactionnelle. Le prototype utilise une recherche bornée, au maximum trois missions par personne, et une marge fixe de 15 minutes. Les brouillons de relèves et changements de jour ne sont pas couverts par ce moteur de démonstration.
- Garder les intégrations Njuko et Race Result distinctes des données simulées ; vérifier les accès réels et sécuriser les secrets. Aucun email/SMS, API externe, service worker, abonnement ou facturation n'est actif dans le prototype. Les permissions de rôles sont uniquement une référence UX ; l'isolation réelle et les caches privés doivent être sécurisés côté serveur.
- Le parsing GPX/KML local calcule distance et dénivelé disponible ; la carte et les profils de démonstration ne sont pas une cartographie géographique fiable. L'analyse géographique est un scénario fictif, pas un moteur OSM/IGN. Les horaires sont des estimations simplifiées. Ne pas extrapoler une couverture de sécurité réelle à partir de ces exemples.
- Traiter le prompt complet de refonte V4 comme le cahier des charges métier, et utiliser ce guide pour repérer les écrans. Prioriser les phases indépendantes, les migrations non destructives et les tests. Exécuter `npm test`, `npm run build`, `npm run test:http` sur le projet réel. Ne pas déployer sans accord.

## Vérifications de cette maquette

Les 34 routes ont été parcourues dans Chromium ; les routes privées redirigent si aucun code n'est actif. Les trois états d'accès ont été testés. Les scénarios de validation, fusion, refus, recalcul et dédoublonnage des suggestions, affectation de binômes et de missions supplémentaires, pointage, incident, édition de ravitaillement, relèves, simulation Njuko, révocation et changement d'association ont été exercés. GPX/KML testés sur des fichiers fictifs courts. Les largeurs mobiles ont été vérifiées à 390 px, les vues desktop à 1440 px, ainsi que l'affichage sombre de l'analyse. Le navigateur de test ne permet pas la navigation directe vers une URL `file://` : le HTML a été chargé dans le DOM de Chromium pour les tests. Aucun test de production, de réseau réel ou sur téléphone physique n'a été exécuté.
