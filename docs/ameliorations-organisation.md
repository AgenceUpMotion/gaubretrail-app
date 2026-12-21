# Mise à jour de l’organisation

Le thème Kelpost utilise le noir `#151515`, le jaune `#FCFE47`, le rose, la menthe et le crème. Le bouton **Mode sombre** conserve la préférence sur l’appareil, indépendamment de l’édition. L’identité de l’association peut surcharger les deux couleurs principales et son logo. Les anciennes palettes standard sont reprises avec les nouvelles couleurs Kelpost.

## Données et candidatures

Pour partager le portail d’une édition, sélectionnez-la dans le menu organisateur puis ouvrez **Paramètres → Mon événement**. Dans **Nom du lien bénévole**, saisissez par exemple `hiver-3` pour obtenir une adresse qui se termine par `/?edition=hiver-3`. Ouvrez les candidatures, enregistrez puis cliquez sur **Copier le lien bénévole**.

Ce lien fixe l’édition de la candidature. Sur l’accueil général, le formulaire laisse le choix si plusieurs éditions sont ouvertes. Le lien d’origine par identifiant reste valide même si vous changez le nom personnalisé. Après un changement de nom, diffusez la nouvelle adresse et évitez de réutiliser l’ancienne pour une autre édition.

- L’API et l’export publics présentent uniquement l’événement et ses éditions. Les choix historiques de publication restent dans les données existantes. L’accès aux statuts et aux missions utilise des liens privés individuels.
- Le formulaire ne propose plus d’annuaire public. Le binôme se renseigne par son nom.
- Les candidatures sont stockées séparément du document d’organisation. Une inscription publique ne change ni les contacts ni la révision du planning. Les réponses publiques ne révèlent pas si une adresse est déjà connue.
- Les demandes sont limitées à trois par adresse et par heure, et 300 au total par quart d’heure. Le contrôle est persistant dans la base, indépendant des cookies et des en-têtes IP du navigateur.
- Chaque candidature a son statut par édition. L’acceptation conserve les coordonnées et le choix de publication d’un contact existant. Vérifier l’identité dans l’écran de revue avant acceptation.
- Les candidatures historiques en attente restent accessibles et se traitent édition par édition.
- Les créneaux structurés se saisissent dans l’inscription et la fiche bénévole. Les anciennes disponibilités en texte libre demandent une vérification manuelle avant attribution automatique.

## Comptes et journal

Le compte configuré par les variables `GAUBRE_ADMIN_*` devient le compte administrateur de secours. Il permet de créer des comptes nominatifs dans **Utilisateurs**. Les organisateurs modifient les données ; les administrateurs gèrent aussi les comptes et la restauration des sauvegardes.

Les mots de passe sont hachés avec scrypt, les sessions stockées par empreinte. Une modification du compte révoque ses sessions. Le compte de secours se gère toujours côté serveur ; les comptes nominatifs changent leur mot de passe dans **Mon compte**.

Le journal conserve les 1 000 derniers événements. L’interface affiche les 200 derniers avec l’auteur, la date et les enregistrements modifiés. Il ne contient pas les mots de passe ni le contenu des notes privées.

## Sauvegardes et reprise

Chaque sauvegarde du planning conserve l’état précédent : 100 révisions et 30 instantanés quotidiens des jours modifiés. L’écran **Sauvegardes** permet le téléchargement et, pour les administrateurs, une restauration avec contrôle de révision. La version remplacée est elle-même sauvegardée. Les comptes et candidatures séparées ne sont pas remplacés par une restauration du planning.

Ces versions restent dans la même base. Pour couvrir une panne du volume, configurer un répertoire privé répliqué vers un autre support et une clé indépendante :

```sh
GAUBRE_BACKUP_DIRECTORY=/var/backups/gaubretrail
GAUBRE_BACKUP_KEY=<64 caractères hexadécimaux aléatoires>
```

Générer la clé avec `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` et la conserver dans un gestionnaire de mots de passe, séparément des archives. Ne jamais la committer. Sans cette clé, les archives chiffrées sont irrécupérables.

Lorsqu’elles sont configurées, les archives AES-256-GCM sont créées au premier accès serveur puis contrôlées toutes les heures, à raison d’une archive par jour UTC. Elles comprennent le planning, les candidatures et les comptes avec leurs hash. Les 30 derniers fichiers sont conservés. La décryption et la validation métier sont vérifiées avant enregistrement.

```sh
npm run backup -- export
npm run backup -- verify /chemin/prive/gaubretrail-2026-11-09.json.enc
```

Le répertoire doit être hors de `public/`, sur un stockage persistant. La réplication vers un autre hébergement dépend de l’infrastructure. Le serveur ne transmet aucune archive à un service tiers de lui-même.

## SQLite / Supabase

SQLite ajoute ses tables automatiquement au démarrage sans supprimer les données existantes.

Pour Supabase, exécuter **toutes les migrations dans l’ordre**, notamment `supabase/migrations/20261109000000_organization_safety.sql`, avant de démarrer cette version. Les nouvelles tables restent inaccessibles aux rôles `anon` et `authenticated` ; seule l’API serveur les utilise. La validation d’une candidature, le planning, le journal et la sauvegarde sont écrits dans une même transaction. Le dépôt ne déclenche aucune migration distante automatiquement.

## Interface et terrain

L’accueil, la connexion et toutes les pages de l’espace organisateur sont maintenant des composants React, y compris les postes, parcours, annuaires, éditions, terrain, simulation et paramètres. La structure de la carte est aussi un composant React. Des adaptateurs restent utilisés pour certains formulaires d’édition et panneaux cartographiques ; voir [l’architecture](architecture.md#adaptateurs-restants).

Les bénévoles affectés peuvent télécharger ou imprimer leur fiche depuis leur accès individuel. Les organisateurs peuvent aussi exporter la fiche d’un bénévole depuis l’annuaire et la lui remettre. Le fichier HTML autonome contient les horaires, consignes, coordonnées du poste et contact référent renseigné. La carte interactive et les liens d’itinéraire nécessitent une connexion. Une copie privée téléchargée reste lisible après révocation.
