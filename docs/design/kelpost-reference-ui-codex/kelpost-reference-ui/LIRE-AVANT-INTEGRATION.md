# Kelpost — référence UI stricte

Ce dossier extrait le fichier exact `kelpost-demo-organisateur.html` fourni par le porteur du projet. Il ne propose pas une nouvelle direction artistique.

## Ordre de référence

1. `reference/kelpost-demo-organisateur.html` : prototype interactif original, inchangé. Ouvrir dans un navigateur. Les deux blocs de style et les actifs intégrés sont la référence source.
2. `css/prototype.css` : contenu des deux blocs CSS originaux, concaténé sans réécriture, dans leur ordre d'origine. Adapter le périmètre des sélecteurs au shell React existant, sans modifier leur résultat visuel.
3. `snapshots/*.html` : DOM rendu de chaque vue organisateur, autonome pour la consultation statique (CSS partagé). Les boutons sont inactifs dans ces instantanés ; le prototype original sert de référence aux interactions.
4. `captures/desktop/` : 27 vues, viewport 1440 × 1000. `captures/mobile/` : 8 vues, viewport 390 × 844. `captures/sombre/` : 3 vues, viewport 1440 × 1000. Ce sont les zones visibles à l'ouverture des pages, pas des captures de la totalité du défilement.
5. `assets/` : logos SVG extraits de la démo, icônes UI et pictogrammes cartographiques issus de son code. Les pictogrammes de la démo datent de la V4 : les corrections ultérieures du kit graphique doivent être intégrées séparément, sans changer l'apparence générale du shell.
6. `inventaire.json` : correspondance route/écran/fichier.

## Typographie

Le prototype référence Nunito (700, 800, 900) et Inter (400, 500, 600, 700, 800). Le lien original est fourni dans `css/polices.html`. Installer correctement ces polices dans Next.js ou les héberger légalement en local. Aucune police binaire n'est incluse. Les captures ont été produites hors réseau, sans téléchargement des polices web distantes ; les polices de substitution peuvent donc différer. Pour les tests de comparaison stricts, régénérer les captures du prototype original ET de l'application avec les mêmes polices réellement chargées, sur le même navigateur et système.

## Consignes pour l'intégration

- Reproduire le shell et ses composants avant toute refonte métier. Ne pas s'inspirer librement : conserver les dimensions, positions, proportions, marges, colonnes, couleurs, contours, ombres décalées, densité, iconographie, états et breakpoints.
- Réutiliser les classes et styles existants autant que possible ; corriger les conflits avec les styles historiques dans un périmètre UI dédié. Ne pas ajouter de resets globaux ni de composants génériques qui changent le rendu.
- Préserver toutes les API, données réelles, permissions, cartes MapLibre/Three.js, mécanismes de sauvegarde et fonctionnalités existantes. Ne pas copier le JS de simulation ni les données fictives dans la production.
- Les cartes schématiques et les valeurs de démonstration sont fictives. Reproduire les conteneurs et commandes, mais garder le moteur cartographique réel et les données de l'application.
- Les captures font référence à la V4, pas à l'ensemble des évolutions métier décidées après sa création. Intégrer celles-ci avec les composants du même design system.

## Workflow de validation visuelle

1. Commencer uniquement par `dashboard` (Vue d'ensemble) : shell, navigation, topbar, titre, grille de workflow, cartes KPI, cartes de couverture, carte terrain. Réutiliser les données de production au travers des sélecteurs existants.
2. Préparer un jeu de données de test isolé, proche du prototype. Ne pas modifier la base de production.
3. Avec Playwright ou un navigateur, ouvrir les deux versions à 1440 × 1000 et 390 × 844, mêmes polices et zoom 100 %. Attendre `document.fonts.ready` et la stabilisation du rendu. Capturer également l'état sombre et les états interactifs significatifs.
4. Comparer les captures côte à côte et par superposition/diff. Masquer uniquement les zones réellement variables (fond de carte réel, dates, noms, valeurs). Vérifier les dimensions calculées dans DevTools. Corriger la cause des écarts, ne pas dégrader la référence pour les faire disparaître.
5. Fournir les captures avant/après, la liste des écarts résiduels et leur justification. Ne pas prétendre avoir effectué une comparaison visuelle si aucun navigateur n'a fonctionné.
6. Arrêter la première phase après validation de la vue d'ensemble. Décliner ensuite les composants validés sur chaque écran, par groupes de vues. Vérifier les cas vides, chargement, erreur, permissions, long texte, mobile et accessibilité.
7. Exécuter `npm test`, `npm run build`, `npm run test:http` selon les prérequis locaux ; conserver les tests de régression visuelle si l'outillage le permet. Ne rien déployer sans accord.
