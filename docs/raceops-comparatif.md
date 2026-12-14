# Évolutions inspirées de RaceOps

> **Mise à jour du 14 décembre 2026** — Le tableau ci-dessous décrit la situation de novembre. Le [guide du pilote](plateforme.md) présente la frise, les barrières horaires, le PC, le roadbook, l’échéancier, la logistique, les liens individuels, Njuko et les limites de la version actuelle. La programmation de campagnes et le suivi de leur délivrance restent à réaliser.

Comparaison du 9 novembre 2026 à partir de la [présentation publique de RaceOps](https://raceopsapp.com/) et de son [exemple de course](https://raceopsapp.com/demarrer/exemple). Les fonctions mentionnées sont celles présentées sur ces pages ; les parcours connectés et les envois de messages n’ont pas été testés.

Le projet Gaubre’Trail utilise désormais Node.js 26.x, avec 26.8.2 comme version de référence pour le développement et Render. Les tests, la construction et le test HTTP de production ont été vérifiés avec cette version.

## Ce qui existe déjà

L’application possède une carte 3D, des parcours et profils, des horaires estimés aux postes, des affectations avec disponibilités et binômes, des propriétaires et parcelles, du matériel, des éditions duplicables et des fiches mission individuelles hors connexion. Les candidatures par édition, les comptes nominatifs et le journal des modifications viennent compléter cette base.

L’apport le plus intéressant de la référence est la continuité entre la préparation, les documents remis à l’équipe et les informations remontées pendant la course.

## Comparaison et priorités

| Priorité | Fonction à développer | Situation dans Gaubre’Trail | Résultat attendu |
| --- | --- | --- | --- |
| 1 | Suivi opérationnel du jour J | Le mode Live simule les passages. Le journal actuel retrace les modifications administratives. | Un écran PC avec postes prêts, absences, incidents ouverts, responsable et historique horodaté. Distinguer les remontées terrain des positions estimées des coureurs. |
| 1 | Roadbook général | Les fiches individuelles et certains tableaux s’impriment ; il manque un document commun. | Un dossier par édition : parcours, profils, horaires, postes, équipes, contacts du PC et matériel. Impression A4 lisible en noir et blanc, téléchargement autonome. |
| 1 | Frise des parcours et des postes | Les horaires et les créneaux existent dans des tableaux séparés. | Une vue par journée reliant départs, passages prévus, ouverture des postes et relèves, avec accès aux données à corriger. |
| 2 | Espace personnel privé des bénévoles | La recherche publique exige l’autorisation de publication ; les bénévoles privés passent par l’organisation. | Un lien individuel limité à une personne et une édition, révocable et à durée limitée, avec confirmation de présence et consignes. |
| 2 | Communications préparées et programmables | Les liens SMS/e-mail du mode Live préparent des messages manuels. Aucun service d’envoi automatique n’est raccordé. | Modèles personnalisés, sélection des destinataires, aperçu, planning, suivi des échecs et relance des personnes sans réponse. |
| 2 | Calcul des consommables de ravitaillement | Les ravitaillements ont des positions et informations ; les effectifs de coureurs et ratios ne sont pas modélisés. | Quantités par poste, selon les parcours qui y passent, nombre de passages, ratios définis par l’organisation, marge et conditionnements d’achat. |
| 2 | Livraison et récupération du matériel | Le catalogue, les stocks et les besoins des postes existent ; les tournées ne sont pas suivies. | Préparation par poste, personne chargée du transport, livraison, retour, quantités manquantes et feuilles de chargement. |
| 3 | Échéancier de préparation | Le tableau de bord remonte les manques ; il n’existe pas de liste générale de démarches et de documents. | Tâches datées, responsables, pièces et états d’avancement. Les échéances administratives doivent être validées par l’organisateur avec les sources applicables. |

## Ordre de réalisation conseillé

### Premier ensemble : documents et visibilité

Commencer par le roadbook et la frise. Ces fonctionnalités réutilisent presque exclusivement les données disponibles et rendent immédiatement visibles les horaires, contacts ou affectations manquants. Aucun prestataire externe n’est nécessaire pour une première version imprimable.

### Deuxième ensemble : PC course

Ajouter des événements terrain distincts du journal administratif : présence signalée, ouverture ou fermeture d’un poste, incident, prise en charge et résolution. Conserver l’auteur, la date et les changements d’état ; afficher explicitement la date de dernière synchronisation.

Le mode Live conserve son libellé de simulation. Une position GPS réelle ne doit être affichée comme telle qu’après raccordement à une source identifiée. Les informations de sécurité doivent rester clairement séparées des estimations de progression.

### Troisième ensemble : bénévoles et communication

Créer les accès personnels privés avant les relances automatiques. Les messages pourront alors inclure un lien individuel au lieu d’un annuaire public. Le choix du prestataire d’envoi, les identifiants serveur et les règles de consentement SMS sont des dépendances à préciser avant activation. Aucun message ne doit être envoyé simplement en consultant un aperçu ou en changeant un horaire.

### Quatrième ensemble : ravitaillements et logistique

Ajouter les effectifs par parcours et les recettes de consommables définies par l’organisation, puis les feuilles de préparation et le suivi des retours. Traiter les stocks globaux et les besoins par édition séparément pour éviter les doubles comptes. Les tournées suggérées doivent être vérifiées selon l’accès routier réel aux postes.

## Critères transversaux

- Conserver le thème jaune/noir et les spécificités foncières et terrain de Gaubre’Trail.
- Réutiliser le repository et les contrôles de révision, sans stockage concurrent du planning.
- Garder les coordonnées privées derrière une connexion organisateur ou un lien personnel contrôlé.
- Préserver les éditions historiques et les documents déjà distribués ; dater et identifier les exports.
- Prévoir une impression et une consultation sans réseau pour les documents essentiels.
- Tester les parcours avec plusieurs organisateurs et distinguer données confirmées, estimations et informations périmées.
