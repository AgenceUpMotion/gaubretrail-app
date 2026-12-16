# Validation graphique du tableau de bord Kelpost

Les comparatifs présentent le prototype à gauche et le tableau de bord intégré à droite. Les captures correspondent à la zone visible à l’ouverture.

| Écran | Avant | Comparaison côte à côte | Différence de pixels |
|---|---|---|---|
| Desktop · 1440 × 1000 | [Capture](desktop-avant.png) | [Comparatif](desktop-comparatif.png) | [Différence](desktop-differences.png) · 6,1 % |
| Mobile · 390 × 844 | [Capture](mobile-avant.png) | [Comparatif](mobile-comparatif.png) | [Différence](mobile-differences.png) · 0,3 % |
| Sombre · 1440 × 1000 | [Capture](sombre-avant.png) | [Comparatif](sombre-comparatif.png) | [Différence](sombre-differences.png) · 6,1 % |

[Menu mobile](mobile-menu.png) · [Carte après défilement sur mobile](mobile-terrain.png) · [Panneau d’ajout de bénévole](desktop-formulaire.png)

## Audit initial et mesures corrigées

| Élément | Avant | Après, comme dans le prototype |
|---|---|---|
| Navigation desktop | Rail de 244 px, rangées plus hautes et liseré noir à gauche de l’onglet actif | Rail de 244 px, rangées de 35 px, contour uniforme et ombre de 2 px |
| Barre supérieure | En-tête crème, bouton de repli plus haut, sélecteur d’édition sur mobile | 72 px sur desktop, 64 px sur mobile, commandes affichées aux mêmes emplacements |
| En-tête de page | Date et lieu sous le titre | Libellé de préparation et date au-dessus du titre, action alignée avec le bloc de titre |
| Parcours de préparation | 105 px de haut sur desktop et 223 px sur mobile | 86 px sur desktop et 166 px sur mobile |
| Indicateurs desktop | Cartes d’environ 105 px, libellés en capitales | Cartes de 150 px, libellés, valeurs et sous-titres alignés |
| Couverture et terrain | Les actions rapides occupaient la colonne terrain | Deux cartes dès y = 519 px sur desktop, avec une carte interactive de 210 px de haut et les ombres rose et menthe |

La mesure jaune relevée au début de l’audit venait de la barre de la carte en arrière-plan. La capture avant intervention montre bien l’en-tête organisateur crème.

Les captures ont été produites dans la même version de Chromium avec Playwright, à un zoom de 100 % et à un facteur de pixel de 1. Les deux pages utilisent les mêmes fichiers de police. Le script attend le chargement de Nunito 700, 800 et 900 et d’Inter 400 à 800 avant de capturer. Les dimensions et positions du titre, du parcours de préparation, des indicateurs, des cartes principales et du cadre de carte coïncident dans le DOM aux trois formats. Les mesures détaillées sont disponibles dans [mesures.json](mesures.json).

La différence est calculée sur l’image entière, en comptant les pixels dont au moins un canal RGB varie de plus de 10 niveaux. Les différences de contenu et de carte sont incluses. Le pourcentage mesure l’écart entre les captures, avec les conditions ci-dessous.

## Écarts résiduels

- Le prototype présente une carte schématique. L’application affiche les tracés et les postes du jeu de test sur un fond MapLibre local. Les services de tuiles externes étaient inaccessibles pour la capture. Le bouton ouvre la carte terrain 3D existante.
- La navigation représente les destinations réellement disponibles. Elle conserve notamment les accès séparés aux postes et aux affectations, ainsi que l’équipe d’organisation et les messages. Les commandes dépendent du rôle connecté. La mention de démonstration a été retirée.
- Les données de couverture viennent du calcul par créneau. Le formulaire bénévole conserve les champs de participation, de consentement et de disponibilité de l’application. Les alertes métier et les actions rapides se trouvent après les cartes du prototype.

## Refaire la comparaison

Depuis la racine du projet, démarrer l’application locale et exécuter `node docs/design/validation-tableau-de-bord/capturer.mjs` avec Playwright et Chromium installés. Il est aussi possible de renseigner `PLAYWRIGHT_MODULE` avec le chemin du module Playwright et `KELPOST_VISUAL_ORIGIN` avec l’adresse du serveur local. Par défaut, le script utilise `http://localhost:3000`.

Le script lit le prototype directement dans l’archive de référence. Les réponses API du navigateur sont issues d’un jeu de test en mémoire. La création d’un bénévole y est validée et enregistrée pendant le test, sans accès à la base de l’application. Le script vérifie aussi le menu mobile, l’ouverture du poste et l’accès à l’écran Parcours.
