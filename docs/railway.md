# Tester Kelpost sur Railway

Le service utilise Node.js 26 et une seule instance. La base SQLite démarre avec le modèle épuré du dépôt ou avec `organization.json` placé sur le volume privé indiqué par `GAUBRE_GEOMETRY_DIRECTORY`. Les modifications locales et les données de Supabase restent séparées.

1. Sur GitHub, prépare une branche de test avec le code complet, y compris les nouveaux modules, `railway.json` et `scripts/railway-env.mjs`. Vérifie les fichiers avant envoi. Exclus les secrets, les exports privés et les fichiers SQLite.
2. Dans Railway, crée un projet et un service vide. Attache un volume au service avec le chemin **/data**. Conserve une seule réplique.
3. Dans **Settings → Networking**, génère un domaine public. Utilise le port fourni par Railway via `PORT`. Si tu fixes un port cible, définis aussi `PORT` avec la même valeur.
4. Génère des identifiants de test distincts sur ton PC, depuis la racine du projet. Cette commande affiche le mot de passe et son empreinte sans toucher à `.env.local`.

   ```powershell
   node --input-type=module -e "import { randomBytes } from 'node:crypto'; import { hashPassword } from './server/passwords.mjs'; const p = randomBytes(18).toString('base64url'); console.log('Mot de passe', p); console.log('GAUBRE_ADMIN_PASSWORD_HASH=' + await hashPassword(p))"
   ```

5. Conserve le mot de passe dans ton gestionnaire. Dans **Variables**, renseigne `GAUBRE_ADMIN_PASSWORD_HASH` avec l’empreinte complète qui commence par `scrypt:` et `GAUBRE_APP_ORIGIN` avec l’adresse exacte, par exemple `https://kelpost.up.railway.app` sans barre finale. L’identifiant par défaut est `organisation`. Ne copie pas ton fichier `.env.local`.
6. Pour l’espace principal, restaurer les ressources historiques autorisées sur le volume et indiquer `GAUBRE_GEOMETRY_DIRECTORY=/data/geometry` si elles sont placées dans ce répertoire. [Arborescence privée et recette](plateforme.md#carte-et-ressources-privées)
7. Connecte le dépôt et la branche de test au service, puis déploie après accord. Railway lit `railway.json` à la racine. Le démarrage exige le volume, l’origine HTTPS et l’empreinte. La base est conservée dans `/data/gaubretrail.sqlite`.
8. Vérifie que `/api/session` renvoie `configured: true`. Connecte-toi sur `/?admin=1`, crée une donnée fictive, redéploie et vérifie qu’elle est toujours présente. Sauvegarde les données utiles hors du volume avant de le supprimer ou de le remplacer.

Documentation Railway sur les [volumes](https://docs.railway.com/volumes) et la [configuration du déploiement](https://docs.railway.com/config-as-code/reference).
