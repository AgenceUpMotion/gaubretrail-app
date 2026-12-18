# Kelpost Bénévoles — GPS natif

Application compagnon iOS/Android indépendante du site Next.js. Elle utilise l'accès privé de mission déjà émis par l'organisateur et le serveur Kelpost existant. Le bénévole peut ouvrir son espace web depuis l'application, sans arrêter le GPS natif. Elle ne remplace pas encore l'ensemble des écrans web.

## Fonctionnement

1. Générer ou copier le lien privé original du bénévole dans Kelpost (lien HTTPS contenant le fragment `#mission=…`). Il doit correspondre à une participation validée.
2. Installer la version native signée sur le téléphone. Dans Kelpost Bénévoles, coller le lien original et l'associer. Le code est conservé dans le stockage natif sécurisé, accessible lors du verrouillage après le premier déverrouillage du téléphone.
3. Choisir **Partager en arrière-plan**, confirmer le consentement, puis accorder l'accès GPS au premier plan et en arrière-plan. Sur iOS, autoriser « Toujours » si demandé ; sur Android, autoriser également l'accès en arrière-plan dans les réglages.
4. Dans l'organisateur, ouvrir **PC course → Positions GPS** dans la même édition. Le PC actualise les positions toutes les 15 secondes ; il distingue les positions récentes et les dernières positions connues.
5. Le GPS natif continue lorsque l'écran est verrouillé ou lorsque l'utilisateur passe dans une autre application, tant que les autorisations, le système et le réseau le permettent. Android affiche la notification du service (autorisation de notification demandée à partir d’Android 13) ; iOS affiche son indicateur de localisation.
6. Arrêter dans l'application à tout moment. La durée maximale d'un consentement est une heure (ou l'expiration du lien). En cas de perte de réseau, aucune position ancienne n'est mise en file ; la prochaine position fraîche peut être envoyée. La dernière position expire sous deux minutes, ou plus tôt à la fin du consentement.

Le suivi ne doit pas servir de preuve de présence ni de dispositif de secours. Quitter en forçant la fermeture, couper la localisation ou le réseau, ou les restrictions de batterie peuvent interrompre les mises à jour. Pas de redémarrage volontaire du partage sans consentement. À l’échéance, le serveur cesse d’afficher la position et le service local s’arrête au prochain événement GPS ou retour au premier plan. Ne pas activer simultanément le partage web avec le même lien. Pas d'historique de déplacements stocké dans l'application.

## Installation et build

Origine de production par défaut : `https://kelpost.up.railway.app`. Pour une recette sur un autre serveur HTTPS, fournir `EXPO_PUBLIC_KELPOST_ORIGIN` dans les variables du build ou un fichier local `.env`. Le serveur doit aussi avoir `GAUBRE_APP_ORIGIN` égal à cette origine exacte. L'application refusera les liens d'un autre domaine. Ne jamais intégrer les clés privées Supabase ni les identifiants organisateur au build.

Sur un environnement Node compatible (22.13+), depuis la racine du dépôt :

```sh
cd mobile
npm ci
npm test
npx expo install --check
npx expo config --type introspect
npx expo export --platform ios --platform android
```

Le dernier export vérifie la compilation JavaScript uniquement. Pour tester réellement le GPS arrière-plan, **Expo Go et la PWA ne suffisent pas** : créer une version native. En local, `npm run ios` requiert macOS + Xcode ; `npm run android` requiert le SDK Android. Tester sur un appareil physique.

Pour un build signé distribué en interne, associer le projet à un compte Expo/EAS approuvé, vérifier les identifiants d'application proposés `fr.kelpost.benevoles`, configurer les identifiants de signature et créer le build depuis le dossier `mobile/` :

```sh
npx eas-cli login
npx eas-cli build:configure
npx eas-cli build --profile preview --platform ios
npx eas-cli build --profile preview --platform android
```

Pour iOS sur un vrai iPhone, prévoir un compte Apple Developer, la signature et l'enregistrement de l'appareil (distribution interne), ou TestFlight. Pour Android, le profil preview produit un APK installable. Le profil de production est préparé pour une publication ultérieure ; il reste à établir la fiche de confidentialité et les déclarations de localisation auprès des stores. Aucun projet EAS distant ni identifiant de signature n'est créé dans ce dépôt.

## Pré-requis du serveur

Déployer la PR côté web/API et, avec Supabase, appliquer la migration existante `supabase/migrations/20261217000000_volunteer_positions.sql` si elle n'a pas déjà été appliquée. Les permissions existantes et l'isolement par édition restent en place. Ne pas assouplir les contrôles d'origine du serveur.

## Recette sur deux appareils (puis sur un seul)

- Associer le lien, autoriser le GPS, confirmer le partage et attendre la première réception au PC course.
- Verrouiller le téléphone, se déplacer pendant plusieurs minutes et vérifier les heures de dernière transmission au PC course.
- Utiliser une autre application, revenir, vérifier l'état du partage et la réception d'une nouvelle position.
- Tester la même manipulation sur un seul téléphone, en ouvrant le navigateur organisateur pendant que le GPS natif fonctionne.
- Couper puis rétablir le réseau : la dernière position doit devenir ancienne, expirer, puis une nouvelle position fraîche doit réapparaître.
- Refuser ou retirer l'autorisation GPS, révoquer le lien privé, arrêter manuellement et laisser le consentement expirer : vérifier que les nouvelles positions cessent d'être transmises.
- Sur Android, tester les restrictions de batterie et l'arrêt forcé. Sur iOS, tester l'autorisation temporaire, la révocation et l'arrêt forcé. Ne jamais considérer un marqueur ancien comme du direct.

## Tests

`npm test` : validation du lien, origine, participation, limites temporelles et refus des fixes périmés. Le dépôt web contient également un test ciblé du plafond de durée serveur et de la compatibilité des partages existants. La validation sur appareil physique est indispensable avant usage en course.
