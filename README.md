# Kelpost

Application de gestion des bénévoles et des événements : bénévoles, affectations, parcours, terrain et matériel.

Gaubre’Trail est l’événement initial. Son nom se modifie dans « Mon événement ». [Déployer Kelpost sur Railway](docs/railway.md).

Le [guide du pilote associatif](docs/plateforme.md) décrit les espaces sur invitation, le survol 3D, la connexion Njuko, les barrières horaires, les liens privés et les tests de restauration. Les fonctionnalités serveur facultatives restent désactivées tant que leur configuration est absente.

[Cahier des charges des 14 modules](docs/kelpost-cahier-des-charges.md) · [Version PDF](docs/kelpost-cahier-des-charges.pdf)

## Démarrer

Node.js 26.x (version de référence : 26.8.2), puis :

```sh
npm ci
npm run setup
npm run dev
```

`setup` crée `.env.local`, génère un mot de passe organisateur et l’affiche une seule fois. Conservez-le dans votre gestionnaire de mots de passe. Le script refuse d’écraser une configuration existante.

Accès public : `http://localhost:3000/`. Connexion organisateur : `http://localhost:3000/?admin=1`.

### Gérer plusieurs associations

Le compte principal configuré par `GAUBRE_ADMIN_USERNAME` et `GAUBRE_ADMIN_PASSWORD_HASH` dispose de l’accès **Super admin**. Ouvrez [Associations & événements](http://localhost:3000/?admin=1&page=clubs) ou choisissez **Changer d’association**. Vous pouvez créer un espace avec sa première édition, puis utiliser **Gérer les éditions** pour en ajouter ou en dupliquer. Les comptes nominatifs restent limités à leur association.

Pour tester, `npm run setup:marsi` crée La Marsi et deux éditions en préparation sans toucher à Gaubre’Trail. Une nouvelle exécution conserve l’espace existant. Remplacez le contact fictif, les dates et le lieu avant toute ouverture des inscriptions.

Sous SQLite, conservez et sauvegardez le dossier `clubs` à côté de la base principale. Il contient le registre et une base privée par association. Avec Supabase comme base principale, définissez `GAUBRE_CLUB_DIRECTORY` sur un volume privé persistant pour activer ces espaces SQLite. Les associations invitées sur des sous-domaines gardent leur accès indépendant.

Le développement utilise la même API Node.js que la production. Une panne du serveur ne donne jamais accès à une administration locale de remplacement. Les anciennes données du navigateur ne sont pas effacées : exportez-les depuis l’ancienne version avant de les restaurer dans la nouvelle.

## Vérifier

```sh
npm test
npm run build
npm run test:http
npm start
```

## Supabase

L’application peut utiliser Supabase sans exposer la base au navigateur. Créez un projet Supabase, exécutez toutes les migrations de `supabase/migrations/` dans l’ordre de leur nom dans le SQL Editor, puis ajoutez les variables suivantes dans `.env.local` et sur l’hébergeur :

```sh
GAUBRE_STORAGE_DRIVER=supabase
SUPABASE_URL=https://votre-projet.supabase.co
SUPABASE_SECRET_KEY=votre-cle-secret
```

Au premier démarrage, l’état initial disponible dans le répertoire géographique privé est utilisé en priorité. Une base neuve sans état privé utilise le modèle épuré `data/organization.json`. Les bases initialisées conservent leurs données. Pour migrer une sauvegarde existante, configurez Supabase puis lancez `npm run import:state -- chemin/vers/sauvegarde-privee.json`. Conservez `SUPABASE_SECRET_KEY` côté serveur, hors des variables `NEXT_PUBLIC_*` et des fichiers versionnés. L’ancien nom `SUPABASE_SERVICE_ROLE_KEY` reste accepté temporairement. [Accès cartographiques et ressources historiques](docs/plateforme.md#carte-et-ressources-privées)

Si le mot de passe organisateur est perdu, exécutez `npm run reset:password`. La commande remplace uniquement son hash dans `.env.local`, invalide les sessions existantes et affiche le nouveau mot de passe une seule fois.

Pour corriger des caractères mal encodés après un ancien import (par exemple `PrÃ©sence`), exécutez `npm run repair:encoding`. La commande ne modifie que les textes concernés et conserve l’état précédent avant sauvegarde.

## Architecture

Les corrections de confidentialité, les candidatures par édition, les comptes nominatifs, les sauvegardes et le thème jaune/noir sont détaillés dans [docs/ameliorations-organisation.md](docs/ameliorations-organisation.md). Avec Supabase, appliquer dans l’ordre les migrations jusqu’à `20261217000000_volunteer_positions.sql` incluse.

Pour Render, utiliser le Blueprint [render.yaml](render.yaml) et suivre [docs/render.md](docs/render.md). Le stockage SQLite nécessite un service avec disque persistant.

Voir [docs/architecture.md](docs/architecture.md) pour les frontières entre React, règles métier, stockage et code historique, et [DEPLOIEMENT.md](DEPLOIEMENT.md) pour l’hébergement Node.js et la reprise des données.

React gère les pages publiques et organisateur, les formulaires, la messagerie et les panneaux cartographiques. MapLibre et Three.js pilotent la carte et le relief. Les règles métier, les calculs géographiques et le serveur restent des modules JavaScript indépendants de React.

## Application native bénévole

Pour le partage GPS pendant le verrouillage de l’écran ou l’utilisation d’une autre application, le projet compagnon iOS/Android est disponible dans [`mobile/`](mobile/README.md). Il utilise le même lien privé et le même PC course. Construire et signer la version native avant la recette sur téléphone ; la PWA ne peut pas assurer le GPS en arrière-plan.
