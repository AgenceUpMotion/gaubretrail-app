# Kelpost · Cahier des charges des 14 modules

Version de travail 1.0 · Du premier GPX au dernier coureur

## Décision proposée pour le pilote

**Résultat attendu.** Une association prépare une édition, couvre les postes du parcours et du village, transmet les missions et gère une absence le jour J. Elle peut ensuite expliquer ce qui a manqué et corriger la prochaine édition. Gaubre’Trail sert de premier cas d’usage.

**Priorité.** Commencer par un planning commun aux postes sur parcours et aux services du village. Le pilote sait déjà proposer des affectations par relève. Il lui manque notamment un effectif variable selon l’heure pour un même service. Ce besoin conditionne les calculs de couverture, les convocations et les alertes du PC.

**Deux espaces.** Studio regroupe les outils de l’organisation. Terrain donne à chacun sa mission sur téléphone. Assistant reste accessible depuis la page en cours. Les noms commerciaux désignent les fonctions de Kelpost, sans imposer quatorze applications ou quatorze entrées de menu.

### Parcours de lecture

- 02 · État des lieux, sources et méthode
- 03 · Studio et Check
- 04 · Analyse et Survey
- 05 · Village et Matching
- 06 · Balisage et Logistique
- 07 · Terrain et Connect
- 08 · Live et Assistant
- 09 · Replay et Club
- 10 · Règles communes et identité V3
- 11 · Ordre de livraison et recette du pilote

**Statut du document.** Les demandes produit reprennent les 14 noms fournis. Le découpage des lots, les seuils de recette et les choix de fonctionnement détaillés sont des propositions à éprouver avec les équipes.

## État des lieux et sources

**Référence technique.** Dépôt AgenceUpMotion/gaubretrail-app, base c08aaa9 avec les modifications React locales. Les 116 tests de npm test ont réussi, sans échec ni test ignoré. Ce résultat porte sur le code actuel. Les scénarios de recette des pages suivantes décrivent la cible.

**Lecture des statuts.** « Présent » désigne une fonction repérée dans le code. « Partiel » indique un usage déjà possible auquel il manque un volet important. « À créer » désigne une expérience dédiée non trouvée, même si des données sont réutilisables. « À vérifier » signale une dépendance externe ou une condition de terrain.

### Ce qui change par rapport à la présentation

**Déjà présent.** L’analyse des intersections utilise des sources OSM et IGN. La carte bénévole est filtrée côté serveur selon les missions en cours. Les tests de référence sont tests/route-analysis.test.mjs et tests/mission-access.test.mjs. Ces deux fonctions restent à éprouver sur les tracés de l’association.

**Neuf modules partiels.** Studio, Analyse, Check, Matching, Balisage, Logistique, Live, Terrain et Connect disposent de fonctions utilisables dans le pilote. Aucun module n’est déclaré terminé sur la seule base de la démonstration.

**Cinq expériences à créer.** Village, Survey, Assistant, Replay et Club nécessitent un parcours dédié. Un plan illustré, un journal de modifications ou un espace associatif ne suffisent pas à couvrir ces besoins.

### Références utilisées

- kelpost-presentation-v3.pdf, pages 2 à 23. Les quantités et écrans fictifs servent d’exemples.
- kelpost-kit-identite-v3.zip, fichiers kelpost.css et cartographie/README.md. Les schémas fournis illustrent le style attendu.
- kelpost-demo-organisateur.html, prototype V4 identique à la copie du dossier docs. Les écrans servent à définir la navigation.
- Guide du pilote dans docs/plateforme.md, docs/analyse-parcours.md, code et tests. L’activation de services externes reste à vérifier séparément.

## Piloter la préparation

### 01 · Kelpost Studio

**Partiel.** Tableau de bord, éditions, personnalisation, comptes et espaces sur invitation existent. Chaque association doit retrouver son événement, ses accès et ses données à chaque connexion.

**Cible.** Depuis la vue d’ensemble, afficher l’édition active, les créneaux incomplets, les tâches en retard et les incidents ouverts. Chaque compteur ouvre la liste filtrée correspondante. Conserver les réglages, les sauvegardes et le journal dans Administration.

**Recette ST-01.** Créer deux éditions et inscrire une personne à une seule. Changer d’édition doit actualiser les compteurs, fermer les brouillons de l’édition précédente et préserver les deux historiques. Un second club ne voit aucun de ces enregistrements.

**Repères.** Présentation p. 3 et 22. features/organization/overview/, server/clubs.mjs et tests/server.test.mjs.

### 02 · Kelpost Check

**Partiel.** L’échéancier propose neuf tâches de J−120 à J+1 et accepte les ajouts manuels. Les dates déjà enregistrées restent fixes quand la course change de jour.

**Cible.** Chaque tâche a un responsable, une échéance, un état et éventuellement un élément lié. Distinguer dates fixes et dates relatives. Remonter les blocages sur Studio et afficher les conséquences d’un report avant validation.

**Recette CH-01.** Décaler la course de sept jours. La prévisualisation décale une reconnaissance à J−15 et laisse inchangée une réservation datée. Annuler préserve le calendrier. Après confirmation, Studio et Check montrent les mêmes échéances.

**Repères.** Présentation p. 3. Écran Échéancier de la V4, composant Preparation de features/race/Views.jsx et server/race-operations.mjs.

## Reconnaître les parcours

### 03 · Kelpost Analyse

**Partiel.** Import GPX/KML, profils, horaires estimés, analyse de voirie, examen des suggestions, parcelles et propriétaires sont présents. Le croisement systématique du tracé avec les restrictions foncières reste à développer.

**Cible.** Pour chaque alerte, montrer le tronçon, la source, le motif et la décision précédente. Permettre de regrouper, déplacer, rejeter ou valider les suggestions. Une parcelle signale un emplacement à vérifier. Seule l’organisation renseigne le propriétaire et l’accord.

**Recette AN-01.** Deux parcours passent au même carrefour sur une parcelle en attente. L’organisateur valide un seul poste lié aux deux parcours. La demande d’accord reste ouverte. En cas d’indisponibilité des sources, afficher la couverture manquante et conserver les décisions manuelles.

**Repères.** Présentation p. 4 à 6. features/analysis/, server/route-analysis.mjs et organization.jsx.

### 04 · Kelpost Survey

**À créer.** Les points de carte et secteurs existants peuvent recevoir une référence vers une observation. Il manque la collecte mobile pendant la reconnaissance.

**Cible.** Dans Terrain, un membre habilité choisit une édition, place un point ou corrige sa position, décrit le problème et ajoute une photo facultative. Hors réseau, mettre la saisie en attente. À la reconnexion, Studio permet de classer l’observation ou de la transformer en tâche Check, intervention Balisage ou révision Analyse.

**Recette SU-01.** En mode avion, noter un arbre tombé et fermer l’application. Après réouverture et deux tentatives de synchronisation, une seule observation apparaît. Le responsable crée une intervention liée et le déclarant voit sa résolution.

**Repères.** Présentation p. 7 et 14. Réutiliser les secteurs de management.jsx. Définir les droits sur les médias et leur durée de conservation avant le pilote.

## Couvrir les besoins par créneau

### 05 · Kelpost Village

**À créer.** Le village 3D, le plan d’arrivée et les postes constituent des bases. L’éditeur de zones et la grille des effectifs simultanés par service restent à construire.

**Cible.** Créer un site sans GPX. Sur un plan ou dans une liste, placer dossards, parking, consigne, bar, accueil et secours. Chaque service porte ses horaires, son responsable, ses consignes, son matériel et ses besoins par tranche. Distinguer les coordonnées sur un plan intérieur des coordonnées GPS.

**Recette VI-01.** La buvette demande 1, 3, 5 puis 4 personnes sur quatre créneaux de deux heures entre 6 h et 14 h. Le besoin total vaut 26 heures-personnes. À 10 h, quatre personnes affectées laissent une place vacante. Aucun passage de coureur n’intervient dans le calcul.

**Repères.** Présentation p. 8 et 11. map/event-village.js et features/organization/PostsPage.jsx.

### 06 · Kelpost Matching

**Partiel.** Le moteur prépare des propositions par relève en tenant compte des disponibilités, préférences, binômes et affectations. Le besoin variable du village et les temps de déplacement restent à intégrer.

**Cible.** Refuser les chevauchements et les trajets impossibles. Classer les propositions selon la couverture des priorités, les préférences et la charge. Expliquer les créneaux sans solution. Préserver les affectations validées et demander confirmation avant d’appliquer un lot.

**Recette MA-01.** Une personne finit à 10 h à vingt minutes de la buvette. Elle ne peut pas couvrir le manque de 10 h. Une autre personne disponible sur place peut être proposée. Annuler laisse la place ouverte. Valider actualise Village, Studio et la fiche Terrain.

**Repères.** Présentation p. 9 à 12. features/planning/model.mjs et tests/planning-analysis-ui.test.jsx.

## Préparer le terrain et le matériel

### 07 · Kelpost Balisage

**Partiel.** Le tiroir terrain gère panneaux, zones à débroussailler, longueurs et états des secteurs. L’affectation des équipes et la remontée mobile par secteur restent à relier.

**Cible.** Tracer un secteur, choisir une équipe et réserver son matériel. Distinguer pose, contrôle et retrait. Un responsable peut signaler une anomalie, associer une observation Survey et confirmer la fin du débalisage. Live affiche les secteurs en attente.

**Recette BA-01.** Un baliseur signale un secteur posé puis le responsable relève un manque. Le secteur reste à contrôler. Après correction, le responsable valide la pose. Le retrait du balisage crée un retour de matériel à vérifier sans augmenter le stock disponible avant réception.

**Repères.** Présentation p. 7. management.jsx, domain.js et tests/terrain-ui.test.jsx.

### 08 · Kelpost Logistique

**Partiel.** Le pilote calcule des quantités par passage et par marge, consolide le matériel et suit les livraisons et retours. Njuko II peut fournir des effectifs agrégés sous réserve de configuration et de vérification.

**Cible.** Unifier les besoins du village, des ravitaillements et des secteurs. Distinguer consommables et matériel réutilisable. Enregistrer unité, stock disponible, réservation, conditionnement, livraison, consommation et retour. Afficher la provenance et la date du nombre de participants.

**Recette LO-01.** Pour 250 passages à 0,5 litre et 10 % de marge, prévoir 137,5 litres, soit 28 bidons de 5 litres avant déduction du stock. Un effectif inconnu rend le total provisoire. Deux réservations simultanées de la dernière radio déclenchent un conflit.

**Repères.** Présentation p. 17 et 21. features/race/model.mjs, server/feeds.mjs et server/njuko-sync.mjs.

## Accompagner les bénévoles

### 09 · Kelpost Terrain

**Partiel.** La fiche web privée, la confirmation, le désistement, le téléchargement et la carte des parcours affectés existent. L’application native, le pointage GPS ou QR et la synchronisation étendue restent à construire.

**Cible.** Afficher la prochaine mission, l’heure d’arrivée, le référent, les consignes et le trajet autorisé. Proposer le pointage web volontaire, puis le QR sur site et la validation manuelle. Réserver la localisation à la mission. Afficher l’heure de dernière synchronisation sur toute fiche conservée hors ligne.

**Recette TE-01.** Une candidature acceptée sans affectation ne donne accès à aucune trace. Une affectation donne accès aux seuls parcours liés. Après révocation, la prochaine requête est refusée. Expliquer qu’une fiche déjà exportée peut subsister. Si le GPS est refusé ou imprécis, le référent peut confirmer la présence.

**Repères.** Présentation p. 13 à 16 et 19. features/portal/MyMission.jsx, server/missions.mjs et tests/mission-access.test.mjs.

### 10 · Kelpost Connect

**Partiel.** Les convocations, liens individuels, messages préparés et échanges privés fournissent la base. Les campagnes automatisées et les notifications mobiles nécessitent un service d’envoi et des permissions.

**Cible.** Choisir les destinataires par mission, prévisualiser le message et le nombre de personnes concernées, valider l’envoi puis distinguer en attente, transmis et en échec. Conserver les préférences par canal. Séparer cette fonction des connecteurs de données.

**Recette CO-01.** Déplacer une relève de 30 minutes. Seuls les bénévoles concernés reçoivent le changement après validation. Une relance ne cible que les échecs. Sans service actif, indiquer clairement que le brouillon reste à envoyer.

**Repères.** Présentation p. 16 et 20. features/organization/Briefing.jsx et features/race/model.mjs.

## Coordonner le jour J

### 11 · Kelpost Live

**Partiel.** Le PC course gère présences, absences et main courante. La simulation estime les passages. La connexion à Race Result 14 et les alertes mobiles restent à développer.

**Cible.** Afficher par poste les effectifs requis, affectés, confirmés et présents. Chaque incident a une heure, un responsable, un état et une suite donnée. Un désistement ouvre une proposition de renfort dans Matching. Distinguer visuellement mesure réelle, estimation et dernière donnée reçue.

**Recette LI-01.** Sur un poste couvert à 2/2, une absence fait passer la présence à 1/2. Un remplaçant confirmé ne compte comme présent qu’après pointage. Si le flux de chronométrage cesse, afficher son ancienneté. Seul le PC décide de fermer le poste.

**Repères.** Présentation p. 18 à 21. RaceControl dans features/race/Views.jsx, features/organization/LivePage.jsx et server/race-operations.mjs.

### 12 · Kelpost Assistant

**À créer.** Le dépôt fournit des calculs de couverture et des données d’édition exploitables. Le dialogue IA, le fournisseur et les règles d’accès spécifiques restent à définir.

**Cible.** Commencer par des questions en lecture seule. Afficher le périmètre, l’heure des données et des liens vers les résultats sources. Utiliser les calculs métier de Kelpost pour les nombres. Pour une action ultérieure, présenter les changements et attendre une validation explicite par un utilisateur habilité.

**Recette AS-01.** À « Où manque-t-il du monde à 10 h ? », la réponse retrouve la buvette et la place vacante de VI-01. Elle cite la grille de l’édition active. Si les données manquent, elle le signale. Une demande portant sur une autre association ne révèle aucune information.

**Repères.** Proposition complémentaire aux maquettes. Réutiliser planningOverview dans features/planning/model.mjs. Définir les données transmissibles au fournisseur avant tout essai externe.

## Apprendre et fidéliser

### 13 · Kelpost Replay

**À créer.** L’historique des éditions, les présences et les incidents constituent des sources. Le journal administratif sert à retrouver une modification. Le bilan métier doit comparer le prévu au réalisé.

**Cible.** Figer le planning de référence à une date choisie. Comparer couverture, présences, délais de résolution et consommations. Séparer écarts mesurés et données manquantes. Convertir les enseignements validés en tâches Check pour l’édition suivante.

**Recette RE-01.** La buvette nécessitait cinq personnes de 10 h à 12 h. Quatre étaient présentes pendant les deux heures, une cinquième pendant la seconde heure. Le bilan affiche 9 heures-personnes sur 10 si les heures sont documentées. Sans heure d’arrivée, le calcul reste incomplet. Créer une tâche de renfort conserve le bilan initial.

**Repères.** Présentation p. 2 et 23. Sources possibles dans server/race-operations.mjs et features/race/model.mjs. Prévoir la conservation des horaires réels avant la première édition à comparer.

### 14 · Kelpost Club

**À créer.** L’annuaire commun et les participations par édition existent. Le composant Club.jsx gère l’espace associatif. La fidélisation et les campagnes de retour demandent une expérience dédiée.

**Cible.** Retrouver les missions réalisées, les préférences, les compétences déclarées et les choix de contact. Distinguer candidature, affectation et participation réelle. Préparer avec Connect des remerciements et invitations ciblés. Afficher les tendances collectives sans classement public individuel.

**Recette CL-01.** Une bénévole présente sur deux éditions compte une seule fois dans l’annuaire et deux fois dans son historique. Son désistement sur une troisième édition ne crée aucune participation réalisée. Si elle refuse les invitations futures, elle est exclue de la prochaine campagne.

**Repères.** Présentation p. 9 et 22. features/volunteers/, lib/participation.mjs et tests/volunteers.test.mjs.

## Règles communes et identité V3

### Objets partagés

**Modèle proposé.** L’association possède l’annuaire. Une édition relie parcours, site, postes et équipes. Chaque créneau porte un début, une fin, un fuseau et un effectif requis. Une affectation relie une personne à une période. Une présence conserve la décision, son origine et son heure. Un même identifiant de poste relie la carte, le planning et le PC.

**Calcul.** Découper la journée à chaque début ou fin de besoin et d’affectation. Sur chaque intervalle, compter les personnes distinctes disponibles sur toute sa durée. La fin est exclue. Afficher séparément le manque planifié et le manque constaté. Tester une relève à minuit et deux créneaux contigus. Reprendre les anciens postes en appliquant leur effectif à chaque relève existante.

### Accès et continuité

**Droits cibles.** L’administrateur gère les accès et restaurations. L’organisateur valide le planning et les envois. Le responsable de secteur ne traite que les équipes confiées. Ce dernier rôle reste à créer. Le bénévole accède à ses missions. Contrôler chaque action et chaque export côté serveur, y compris depuis Assistant.

**Réseau et confidentialité.** Afficher le dernier état synchronisé. Une action en attente garde son identifiant lors des reprises. Un conflit présente les versions à arbitrer. Ne jamais transmettre de trajet continu. Un écart GPS déclenche une vérification humaine. Avant collecte, fixer les durées de conservation, l’effacement et les droits sur les médias et les exports.

### Interface et carte

**Studio.** Reprendre les groupes V4 Pilotage, Équipe, Parcours et terrain, Logistique, Jour J, Connecteurs et Administration. Ajouter Après-course pour Replay et Club. Placer Connect auprès des équipes, Village dans Parcours et terrain. Préserver une entrée directe au PC le jour J.

**Identité V3.** Titres Nunito 800/900, texte Inter 400/600/700. Encre #151515 sur crème #FFF7E8, jaune #FCFE47, rose #FA65A5 et menthe #91E0C3. Accompagner les couleurs de libellés, vérifier la navigation clavier et tester les actions tactiles de 44 px minimum en extérieur.

**Carte.** Réutiliser les 27 pictogrammes du kit. Conserver caméra, sélection et calques lors d’un changement de fond. Les dessins V3 guident le rendu vectoriel. Ils ne donnent aucune position géographique. Conserver les attributions et une liste accessible sans WebGL.

## Ordre de livraison et recette du pilote

### Lots proposés

**Lot 1 · Planning commun.** Studio, Check, Village et Matching. Livrer en premier la grille du village sans GPX et le calcul des manques. Comparer les résultats des anciennes éditions avant et après reprise. Valider ST-01, CH-01, VI-01 et MA-01.

**Lot 2 · Reconnaissance.** Analyse, Survey, Balisage et Logistique. Relier une observation hors connexion à un secteur, un responsable et du matériel. Tester sur une boucle partagée avec une parcelle en attente. Valider AN-01, SU-01, BA-01 et LO-01.

**Lot 3 · Répétition du jour J.** Terrain web, Connect et Live. Tester les liens privés, le pointage manuel, puis GPS ou QR avec accord. Organiser une répétition incluant perte de réseau, absence et remplacement. Valider TE-01, CO-01 et LI-01 avant extension mobile.

**Lot 4 · Retour d’expérience.** Replay, Club et Assistant. Préparer dès le lot 1 les références historiques nécessaires. Vérifier les calculs sur une édition clôturée et ouvrir Assistant en lecture seule. Valider RE-01, CL-01 et AS-01.

### Conditions de mise en service

**Essai complet.** Sur deux espaces fictifs, préparer une édition de trail et une édition sans trace. Faire tester à un organisateur, un responsable et deux bénévoles la chaîne candidature, affectation, convocation, présence, remplacement et bilan. Consigner appareil, résultat attendu, résultat obtenu et anomalie pour chaque scénario.

**Décision de lancement.** Exiger l’accord du responsable du pilote, la vérification des droits, une restauration testée sur copie et un roadbook de secours utilisable hors réseau. Toute fuite entre espaces, perte de données ou double affectation non signalée bloque la mise en service du lot.

**Arbitrages ouverts.** Choisir les appareils cibles, le périmètre des responsables et les durées de conservation. Vérifier Njuko II sur une édition autorisée. Obtenir un jeu de passages Race Result avant intégration. Choisir les prestataires d’envoi et d’IA après examen des coûts et des données échangées.

**Hors engagement initial.** Les notifications natives, la surveillance de zone pendant une mission, les abonnements et l’inscription autonome des associations feront l’objet de décisions distinctes. Aucun calendrier commercial n’est présumé.
