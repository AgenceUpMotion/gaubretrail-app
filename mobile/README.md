# Kelpost Bénévoles

L’application React Native et Expo ouvre l’espace bénévole directement sur iPhone, iPad et Android. L’organisation continue de gérer les éditions, les affectations et le PC course dans Kelpost. La PWA et l’API actuelles restent disponibles pendant les essais.

## Essayer la démo

Sur l’écran de connexion de l’app installée, choisir **Essayer la démo**. Pour lancer les mêmes écrans depuis un navigateur, utiliser Node.js 22.13 ou une version ultérieure et exécuter ces commandes depuis la racine du dépôt.

```sh
cd mobile
npm ci
npm run demo
```

La version de démonstration web démarre directement sur la fiche fictive de Camille. Elle ne contient aucun accès à l’API de Kelpost et ne demande aucune autorisation de localisation ou de caméra. Elle perd les changements au rechargement.

1. Ouvrir **Voir ma mission** au Pont du Moulin, confirmer sa présence et vérifier le statut dans **Missions**.
2. Choisir **Chemin des chênes**, lire les consignes puis confirmer le débalisage.
3. Dans **Carte**, sélectionner un repère puis **Me localiser**. Dans la démo, les tracés et la position sont fictifs.
4. Dans **Messages**, signaler un problème avec ou sans position et vérifier qu’il apparaît dans la liste.
5. Ouvrir le profil **CM** pour simuler une coupure réseau. Les actions d’envoi deviennent indisponibles. Toucher **Revenir en ligne** puis réinitialiser la démo depuis le profil.

## Accès réel

Dans la fiche du bénévole, l’organisateur ouvre **Lien de l’application bénévole**, puis crée un lien personnel pour une participation validée. Depuis l’application installée, scanner ce QR code ou coller le lien original. Un lien de suivi de candidature ne donne pas accès aux missions. Pour changer de lien ou d’association, déconnecter l’accès actuel depuis le profil.

L’app attend une URL HTTPS contenant `#mission=…`, avec éventuellement `?association=…` avant le fragment. Seule l’origine configurée est acceptée. Elle est fixée par défaut à `https://kelpost.up.railway.app`. Pour une recette sur un serveur différent, définir `EXPO_PUBLIC_KELPOST_ORIGIN` dans le fichier local `.env` ou l’environnement de compilation. Côté serveur, vérifier que `GAUBRE_APP_ORIGIN` correspond à cette origine exacte. Ne jamais embarquer de secret Supabase, d’accès organisateur ou de vrai lien bénévole dans les sources.

| Écran | Comportement |
| --- | --- |
| Accueil | Poste à confirmer en priorité, accès rapide au PC et à la localisation. |
| Missions | Horaires, consignes, contacts, réponse de présence ou d’absence, impression, étapes terrain et photos avant ou après. |
| Carte | Sur iOS, fond de carte Apple Plans et tracés autorisés. Sur Android, plan schématique des coordonnées. Les itinéraires ouvrent l’application de cartographie externe. |
| Messages | Messages et signalements, position facultative, historique individuel et réponses du PC. Appel si un numéro est renseigné. |
| Profil | Actualisation, copie hors connexion sur demande, gestion du GPS et déconnexion. |

L’app utilise les routes existantes `/api/my-mission`, `/api/my-mission/map` et `/api/my-mission/position`. Chaque modification porte la révision consultée. Après un conflit, vérifier la fiche actualisée avant de recommencer. Une action en attente de confirmation ne se rejoue pas automatiquement. Les réponses et nouvelles affectations sont vérifiées au premier plan toutes les 45 secondes et au retour dans l’app. Il n’y a pas de notifications push à distance dans cette version.

## Accès hors connexion et confidentialité

Le lien est conservé dans le stockage natif sécurisé sur le téléphone. Activer **Garder mes missions** uniquement sur un appareil personnel. La copie contient le planning, les postes et les contacts utiles. Elle exclut les photos, le fil des messages et les tracés détaillés. Le fichier est chiffré avec Expo Crypto et la clé est conservée à part dans SecureStore. Le système peut purger le cache. Avant le départ, vérifier l’ouverture des missions en mode avion.

La copie se consulte en lecture seule pendant 24 heures après la dernière actualisation, dans la limite de validité du lien. Une révocation est détectée au prochain échange avec le serveur. Elle invalide l’accès local. La déconnexion retire le lien, la clé et la copie. Les photos envoyées sont converties en JPEG et réduites à la limite du serveur avant confirmation.

## Position et PC course

- **Me localiser** affiche uniquement un relevé sur la carte.
- **Envoyer ma position** transmet un relevé unique visible au PC pendant 15 minutes au maximum.
- **Partager en direct** demande un accord explicite et les autorisations du téléphone. Sur iOS, choisir « Toujours » si demandé. Le consentement dure une heure au maximum et prend fin au plus tard à l’expiration du lien. Le PC n’affiche plus une position après deux minutes sans envoi ou dès la fin du consentement.
- **Arrêter le partage** désactive le service local et demande au serveur d’effacer le dernier point. Si le réseau est indisponible, le point déjà envoyé expire côté serveur. Les anciens relevés ne sont pas remis en file. Le suivi cesse au prochain relevé ou au retour dans l’app une fois le consentement expiré.
- **Joindre ma position** à un message ou à un incident conserve ce point dans la main courante. Il faut le confirmer séparément.

Éviter de partager simultanément depuis la PWA et l’app avec le même lien. Vérifier **PC course → Positions GPS** dans la bonne édition. La fermeture forcée, les autorisations, l’économie d’énergie ou le réseau peuvent suspendre le GPS. Le suivi ne fait pas office de preuve de présence ou de service de secours.

## Contrôles et compilation

Depuis le dossier `mobile`, après `npm ci`, lancer les vérifications suivantes.

```sh
npm test
npx expo install --check
npx expo config --type introspect
npx expo export --platform ios --platform android
npm run export:demo
```

Depuis la racine du dépôt, `node --test tests/mobile-mission.test.mjs tests/mission-access.test.mjs tests/native-gps.test.mjs` vérifie le contrat avec le serveur local en mémoire, sans requête vers la production.

Les exports contrôlent le code JavaScript et les ressources. Pour compiler l’app iOS sur Mac avec Xcode, lancer `npm run ios` depuis `mobile`. Le projet natif est généré par Expo. Pour Android, utiliser `npm run android` avec le SDK Android. Le suivi en arrière-plan se teste sur une application native installée et un appareil physique. Expo Go ne suffit pas.

Pour une distribution via EAS, vérifier l’identifiant `fr.kelpost.benevoles`, associer le projet au compte Expo de l’organisation, puis configurer la signature Apple.

```sh
npx eas-cli login
npx eas-cli build:configure
npx eas-cli build --profile preview --platform ios
```

Le profil interne nécessite un iPhone enregistré. Pour TestFlight, choisir le profil `production`, déposer la build signée dans App Store Connect, puis la distribuer aux testeurs. Il reste à renseigner les déclarations de confidentialité et de localisation avant diffusion. Pour une recette Android, le profil `preview` génère un APK.

## Recette sur téléphone avant une course

- Utiliser une édition de test, son propre lien et un deuxième écran côté PC course. Confirmer puis annuler une présence, vérifier le changement au PC, puis vérifier qu’un pointage saisi par le PC reste prioritaire.
- Tester le QR code, la saisie manuelle, le rejet d’un autre domaine et la révocation. Tester la lecture hors réseau, la reprise de connexion et la suppression de la copie.
- Vérifier les coordonnées du poste, le tracé, les photos, l’impression et les messages dans les deux sens.
- Essayer le refus des permissions, le partage ponctuel, le suivi écran verrouillé, le passage dans une autre application, le retour après coupure réseau et l’arrêt manuel. Comparer les heures de dernière transmission au PC. Vérifier l’expiration automatique du consentement.
- Avec Supabase, s’assurer que la migration existante `supabase/migrations/20261217000000_volunteer_positions.sql` est appliquée avant de tester le GPS.
