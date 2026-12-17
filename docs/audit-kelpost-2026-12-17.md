# Audit de Kelpost du 17 décembre 2026

**Décision proposée** — Organiser un pilote avec une association et des données fictives. Avant de confier à Kelpost un événement réel, vérifier la restauration des données, la couverture réseau et les autorisations de passage sur un parcours représentatif.

L’examen porte sur le code existant de `main` à `fd5c738` et sur les corrections de la branche à `40a5e53`. L’[audit du 14 décembre](audit-2026-12-14.md) décrit une version plus ancienne. Aucun changement en production.

## Ce qui était déjà fait

La [PR nº 7](https://github.com/AgenceUpMotion/gaubretrail-app/pull/7) a regroupé les informations de la fiche, rendu l’accord modifiable et changé les étiquettes de carte. Dans **Propriétaires & parcelles**, cliquer sur le nom d’une parcelle ouvre la fiche. Le contact et l’accord précèdent les parcours et les détails du terrain. Les étiquettes indiquent le nom du propriétaire et son accord à partir du zoom 14 lorsque la couche est active.

**Portée de l’accord** — Un contact appartient à l’annuaire de l’association. L’accord est commun à toutes ses parcelles pour une édition. Il faut donc vérifier les éventuelles exceptions avant de confirmer. L’édition suivante conserve le contact et demande une nouvelle confirmation.

## Résultats vérifiés

| Contrôle | Résultat et portée |
|---|---|
| Copie intacte de main | 138 réussites sur 146. Huit échecs reproduits avant toute modification. |
| Copie propre du code corrigé | 151 réussites sur 151, aucun test ignoré. Node 26, Next.js 16.5.1, dépendances locales copiées depuis le projet. |
| Compilation et serveur | `npm run build` et `npm run test:http` réussis. Serveur local de production, connexion, confidentialité, conflits, candidatures, comptes, sauvegardes, journal et déconnexion. |
| Dépendances | `npm audit --audit-level=high` ne signale aucune vulnérabilité connue sur les 171 dépendances recensées à la date du contrôle. |
| Espace organisateur | 21 vues principales et 14 sous-vues ouvertes dans Chromium à 390 et 1 280 px de large. Navigation automatisée avec session et données simulées. Aucun débordement horizontal du conteneur principal détecté. Certaines tables et la frise défilent à l’intérieur de leur zone. |
| Fiche parcelle | À 390 px, enregistrement de « En attente ». À 1 280 px, relecture du même accord puis validation. Contrôle du contenu sauvegardé sur l’édition sélectionnée. |
| Espace bénévole | Après mémorisation volontaire, coupure réseau et rechargement dans Chromium, le poste reste lisible. Le cache du service worker contient 23 ressources et aucune réponse API dans ce scénario. La copie privée utilise séparément le stockage local. |

Les huit échecs initiaux concernaient trois scénarios de navigation, deux filtres terrain, les deux tableaux de stock, l’animation de la carte absente du navigateur simulé et la visibilité des postes sans parcours. Les tests suivent désormais les commandes visibles. Ils vérifient aussi qu’un poste proposé ou attribué à quelqu’un d’autre reste exclu. Cinq nouveaux scénarios couvrent la sélection, les réponses cadastrales désordonnées, le secteur sans GPX et deux cas de consultation hors ligne.

## Corrections de la branche

- **Balisage** — Sur main, modifier le nom d’un secteur pendant une panne de chargement GPX effaçait son identifiant de parcours. Le test de la branche préexistante [fix/balisage-conserver-parcours-gpx](https://github.com/AgenceUpMotion/gaubretrail-app/commit/e8149a4) a échoué sur main puis réussi avec le correctif. Les deux commits sont intégrés. Le parcours et les points sont conservés.
- **Carte** — La fiche au clic affichait encore la référence en tête. Elle affiche maintenant le propriétaire et l’accord. La référence reste disponible dans l’éditeur.
- **Cadastre** — La sélection multiple se vérifie avant enregistrement. Chaque référence peut être localisée ou retirée. Les contacts antérieurs sont proposés sans recopier l’accord. L’application demande confirmation avant d’abandonner le lot ou le dessin. Une réponse tardive réussie conserve le signalement d’un échec précédent dans le même lot.
- **Documentation** — Le [guide associatif](plateforme.md) reprend les menus actuels, le traitement par lot et les limites du mode hors ligne.

## Priorités encore ouvertes

| Échéance | Constat ou risque | Vérification à obtenir |
|---|---|---|
| Avant validation des tracés | Dans [OwnersPage](../features/organization/OwnersPage.jsx), « À contacter / refus » regroupe deux décisions très différentes. Les compteurs portent sur tout l’annuaire, y compris les contacts sans parcelle de l’édition. | Distinguer les refus, afficher les propriétaires concernés par le parcours actif et ouvrir les passages bloqués sur la carte. Tester deux parcelles du même contact avec des conditions différentes. En attendant, filtrer les refus et vérifier les notes. |
| Avant une livraison | Le [workflow GitHub](../.github/workflows/verification.yml) est manuel depuis `bf46af2`. Les huit tests en échec sur main pouvaient rester inaperçus. | Exiger un résultat vert sur le commit livré ou réactiver les vérifications automatiques avec l’équipe. Le déclenchement reste inchangé. |
| Avant les premières données réelles | Les tests locaux isolent deux associations. Les espaces secondaires utilisent SQLite sur disque persistant. Une perte de disque reste à simuler dans l’hébergement choisi. | Restaurer une sauvegarde sur une machine vierge. Vérifier comptes, éditions, contacts, parcours, pièces et séparation des clubs. Mesurer la durée et les données potentiellement perdues. |
| Avant le jour J | Un appareil déconnecté conserve sa dernière copie privée jusqu’à son expiration, au plus 24 heures après actualisation. Les alertes locales nécessitent l’ouverture de l’application. | Sur iOS et Android, tester lien privé, refus GPS, arrêt du partage, réseau perdu puis retrouvé, révocation, suppression de la copie et remplacement depuis le PC. Prévoir une communication de secours. |
| Avant un déploiement plus large | Avec une session neuve, Chromium a chargé environ 568 Kio de JavaScript décodé sur l’accueil et la mission, contre 2 129 Kio pour l’organisateur. Ces valeurs excluent les images et ne mesurent pas le transfert compressé. | Profiler l’ouverture sur téléphone d’entrée de gamme avec réseau limité. Mesurer le délai avant interaction, puis différer les modules coûteux selon les résultats. |
| Maintenance | [organization.jsx](../organization.jsx) dépasse 3 800 lignes et coordonne encore carte, navigation et formulaires. [portal.js](../portal.js) charge déjà les écrans organisateur à la demande. | Extraire progressivement la sélection cadastrale et les fiches de carte, avec tests d’annulation et de changement d’édition. Conserver les calculs métier JavaScript indépendants de React. |

## Couverture fonctionnelle

| Domaine | Contrôles effectués |
|---|---|
| Portail public et candidatures | Consentement par édition, inscription, statut par lien privé, absence d’annuaire et de traces dans la réponse publique. |
| Annuaire, équipe et affectations | Import CSV, rôles, disponibilités, chevauchements, propositions, confirmation et désistement. |
| Parcours, carte et terrain | GPX et KML, intersections, relief et village 3D par tests, cadastre simulé, balisage, débroussaillage, positionnement des ravitaillements. |
| Préparation et logistique | Échéancier, horaires, simulation, consommables, inventaire et export. Ouverture des vues prestataires, livraisons et retours. |
| PC course et bénévoles | Missions privées, accès aux marqueurs, messages, absences et remplacement, séparation des versions terrain et PC du roadbook. |
| Administration et données | Comptes, sessions, révisions concurrentes, restauration SQLite locale, isolation des clubs, adaptateur Supabase simulé et agrégats Njuko sur données de test. |

**Limites** — L’ouverture des 35 vues vérifie la navigation et la mise en page de base. Les actions métier sont couvertes par scénarios ciblés. Les services IGN, Njuko et Supabase réels, la charge de pointe, les téléphones physiques, les lecteurs d’écran et la restauration de l’hébergement de production restent à vérifier. Cet audit ne vaut ni homologation de sécurité ni certification de conformité RGPD.

Pour reproduire les contrôles du dépôt avec Node 26, exécuter `npm ci`, `npm test`, `npm run build`, `npm run test:http`, puis `npm audit --audit-level=high`. Les mesures Chromium correspondent à une session locale distincte avec données fictives.
