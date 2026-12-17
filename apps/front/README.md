# @creno/front

Front Angular de Créno. Il ne parle qu'au back, par l'API REST ; il n'appelle jamais le modèle ni le serveur d'outils (`SPEC.md`, « Architecture »).

## État actuel : connexion, chat, « Mes réservations », administration en lecture et coûts (sous-étape 2.8)

| Fichier (`src/app/`) | Rôle |
|---|---|
| `services/api.ts` | Appels à l'API du back : connexion, session, déconnexion, nouvelle conversation, message, clic, réservations de la page « Mes réservations », créneaux et inscrits de la page d'administration, chiffres de la page « Coûts ». Chaque réponse est vérifiée avec les schémas partagés de `@creno/shared` ; chaque échec devient une `ErreurApi` avec le message du back, que `texteDeLEchec` donne aux pages |
| `services/session.ts` | Qui est connecté (un signal Angular), et les gardes des pages réservées : `exigerConnexion`, et `exigerResponsable` pour l'administration et les coûts (un membre revient au chat) |
| `pages/connexion/` | Formulaire e-mail et mot de passe ; affiche le message d'erreur du back tel quel |
| `pages/administration/` | Page d'administration, réservée au responsable : les créneaux d'une semaine du lundi au dimanche, à partir de la semaine en cours, statut compris, avec « Semaine précédente » et « Semaine suivante » (les séances déjà commencées n'apparaissent pas, et une phrase le dit), et « Voir les inscrits » sur chaque carte (nom et niveau) |
| `pages/couts/` | Page « Coûts », réservée au responsable : « Aujourd'hui : X $ sur 2 $ » (conversations des membres seulement, comme le plafond), puis un tableau d'une semaine du lundi au dimanche (appels, tokens en entrée, tokens en sortie, coût) et son total, avec « Semaine précédente » et « Semaine suivante », jamais au-delà de la semaine en cours |
| `pages/mon-espace/` | Page « Mes réservations », en lecture seule : le niveau, ou « Responsable », puis une carte par réservation dont la séance n'est pas terminée, sans rien sur l'annulation |
| `pages/chat/` | Le fil de la conversation, la zone de saisie, « Nouvelle conversation ». Envoie les messages et les clics au back, affiche ses réponses, ses cartes et ses refus. Pour le responsable qui regarde les réservations d'un membre, le nom du membre précède les cartes |
| `components/texte-progressif/` | Fait apparaître la réponse du bot lettre par lettre, en 1,5 s au plus ; le texte complet reste lisible par les lecteurs d'écran |
| `components/carte-creneau/` | Carte d'un créneau : titre, horaires, type, lieu, niveau requis, places restantes, météo en extérieur ; statut pour le responsable seulement |
| `components/carte-reservation/` | Carte d'une réservation : titre, horaires, type, lieu, inscription d'office, puis, dans le chat seulement, « Annulable » ou la raison écrite par le serveur d'outils. |
| `components/boutons-confirmation/` | Proposition à confirmer : résumé et avertissements écrits par le code, heure limite, « Confirmer » et « Annuler ». Un résumé sur plusieurs lignes (annulation multiple, modification) garde ses lignes |
| `format.ts` | Dates, heures (toujours celles de Bruxelles), nombres et dollars, en français |
| `jours.ts` | Aujourd'hui à Bruxelles, le calcul d'un jour plus tard, et le lundi d'une semaine. Seul endroit du front qui lit l'heure |
| `app.ts`, `app.html` | En-tête commun : le nom « Créno », qui mène à l'accueil ; lien fixe « Mes réservations », liens « Administration » et « Coûts » pour le responsable seulement, prénom et nom de la personne connectée, bouton « Se déconnecter ». L'en-tête reste visible en haut de l'écran pendant le défilement |
| `app.routes.ts` | `/connexion` ouverte à tous, `/chat` et `/mon-espace` réservées, `/administration` et `/couts` réservées au responsable. L'accueil (`/`) mène au chat tant que sa page n'est pas définie ; toute autre adresse aussi |
| `app.config.ts` | Réglages d'Angular : écoute des erreurs du navigateur, routes, client HTTP |

Hors de `src/app/` : `styles.css` donne les couleurs, la police, les champs, les boutons (y compris désactivés) et les messages d'erreur communs à toutes les pages, ainsi que l'allure commune des deux cartes et la barre des semaines ; `Dockerfile` compile Angular puis le fait servir par nginx, sans droits d'administrateur ; `nginx.conf` sert les pages sur le port 8080 et relaie `/api` vers le back.

Fichiers des tests, hors de l'application : `src/test-setup.ts` (ce que le navigateur simulé ne connaît pas : préférence d'animation, défilement) et `src/donnees-de-test.ts` (créneaux, réservations, proposition et personnes de test).

Non construits (développement arrêté à l'étape 2, décision du 15 décembre 2026) : l'activation du compte, le changement de mot de passe, l'ajout de membres, une page d'accueil.

## Choix à retenir

### Connexion

- **Le cookie de session reste invisible.** Il est `httpOnly` : aucun script de la page ne peut le lire. Le front connaît seulement le nom, le profil et le niveau que le back lui donne.
- **La garde n'est pas une protection.** Elle évite d'afficher une page qui ne pourrait pas fonctionner. La vraie vérification est faite par le back, à chaque appel.
- **Après un rechargement**, le front a tout oublié : la garde demande au back qui est connecté (`GET /api/session`).
- **Formulaire de connexion.** Le navigateur vérifie les champs obligatoires et le format de l'e-mail avant tout envoi. Les attributs `autocomplete="username"` et `autocomplete="current-password"` laissent le gestionnaire de mots de passe le remplir.
- **Une déconnexion qui échoue se voit.** Si le back ne répond pas, la personne reste connectée et un message le dit : sur un poste partagé, se croire déconnecté à tort serait trompeur.

### Chat

- **Le front ne décide rien.** Les places, la météo, le résumé de la proposition et le résultat du clic viennent du back et du serveur d'outils. Le front les affiche tels quels.
- **Chaque ouverture de la page commence une nouvelle conversation** (`POST /api/conversation`), rechargement compris : ce qui est affiché correspond toujours à ce que le bot sait. Limite : un rechargement fait perdre le fil affiché. Si cet appel échoue, le refus s'affiche et l'ancienne conversation continue côté back.
- **Aucun HTML n'est interprété.** Les textes du bot et de la personne passent par l'interpolation d'Angular (`{{ }}`), qui affiche une balise comme du texte. Un test le vérifie avec `<img onerror>`.
- **Texte simple.** Le bot est prié d'écrire sans Markdown ; les retours à la ligne sont gardés (`white-space: pre-wrap`).
- **Lettre par lettre.** La réponse est déjà arrivée en entier : l'effet est seulement visuel et dure 1,5 s au plus. Les cartes et les boutons apparaissent ensuite. Si le système demande moins d'animations, tout s'affiche d'un coup.
- **Un seul envoi à la fois.** Le bouton « Envoyer » est bloqué pendant que le bot répond (jusqu'à 95 s), avec « Créno écrit… ». La vraie garde est celle du back (réponse 409).
- **Les boutons « Confirmer » et « Annuler ».** Seule la dernière proposition garde ses boutons, comme dans le back. Ils se bloquent pendant l'envoi du clic. Après une réponse du back, la proposition est close. Si le serveur d'outils ne répond pas (503), les boutons restent pour réessayer : le back n'écrira qu'une fois.
- **Les refus du back s'affichent dans le fil**, avec son texte : message en cours (409), limite atteinte (429), service indisponible (503), proposition inconnue (404). Une session finie (401) ramène à la page de connexion.
- **Le front n'a que deux textes d'erreur à lui** : back injoignable, réponse hors format. Une réponse hors format est refusée, même avec une seule clé en trop.
- **Entrée envoie, Maj+Entrée va à la ligne.** La saisie est limitée à 1 000 caractères (`MESSAGE_MAX_CARACTERES` du paquet partagé), avec un compteur.
- **Un avertissement reste affiché dans le cadre de saisie** : ne jamais communiquer de données confidentielles. Il reste visible pendant la frappe. C'est un rappel seulement : le code ne détecte pas et ne bloque pas ces données.

### Accessibilité

- Chaque champ a son étiquette. Les messages d'erreur et « Créno écrit… » sont dans des zones toujours présentes (`role="alert"`, `role="status"`) : un lecteur d'écran les annonce dès qu'elles changent.
- Le fil est un journal (`role="log"`) : chaque nouvelle bulle est annoncée, précédée de « Toi : », « Créno : », « Résultat : » ou « Refus : ».
- La réponse qui s'écrit lettre par lettre est cachée aux lecteurs d'écran ; ils reçoivent le texte complet, une seule fois.

## Choix techniques

- Angular 22, composants autonomes, sans `zone.js` (mode « zoneless », par défaut dans les nouveaux projets). L'état est rangé dans des signaux.
- Client HTTP d'Angular, qui utilise l'API `fetch` du navigateur (choix par défaut d'Angular 22).
- Vérification stricte des gabarits HTML (`strictTemplates`) : une faute de frappe dans un gabarit fait échouer la compilation.
- `zod` est déclaré dans les dépendances du front, à la même version que le paquet partagé, pour le type des schémas.
- Tests unitaires avec Vitest, lancés par `ng test`, dans un navigateur simulé (jsdom). Le back est simulé par `HttpTestingController`, l'outil de test d'Angular. 121 tests, et 75 mutations du code (lien, garde, envoi, clic, « Nouvelle conversation » pendant un message ou un clic, refus, animation, fuseau, cartes des réservations, page « Mes réservations », page d'administration, page « Coûts », texte d'un échec, message d'erreur toujours présent…) repérées chacune par au moins un test.
- Le CSS n'est pas vérifié par les tests : jsdom n'applique pas les styles. Un changement de style se vérifie à l'œil, dans le navigateur.
- Dates et nombres mis en forme avec `Intl`, fourni par le navigateur : aucune bibliothèque de dates.
- Le paquet partagé est importé compilé (`packages/shared/dist`) : compile-le avant le front.

## Commandes (PowerShell, depuis la racine du dépôt)

```powershell
npm install                              # une seule fois
npm run build -w @creno/shared           # d'abord le paquet partagé
npm run test -w @creno/front             # tests
npm run typecheck -w @creno/front        # vérification des types des tests
npm run build -w @creno/front            # compilation vers apps/front/dist
```

### Essayer le front sur le poste, avant Docker

```powershell
npm run start -w @creno/front            # serveur de développement : http://localhost:4200
```

Ce serveur relaie `/api` vers le back, sur `127.0.0.1:3200` (`proxy.conf.json`). Le navigateur ne parle donc qu'à une seule adresse, comme avec Docker.

Le paquet partagé n'est pas mis en cache par ce serveur (`prebundle.exclude` dans `angular.json`) : sinon, après une modification de `@creno/shared`, il servirait une ancienne copie, et la page resterait blanche (erreur « does not provide an export named … » dans la console).

Il faut un back lancé sur ce port, avec la variable `FRONT_ORIGIN` à `http://localhost:4200` : le back refuse toute écriture qui ne vient pas de l'adresse du front (`apps/back/README.md`).

Le port 4200 ne sert qu'au développement.

### Dans Docker

Le conteneur `front` sert le front sur http://localhost:8080 (commande de lancement dans le README général). Son nginx :

- renvoie `index.html` pour toute adresse inconnue : Angular choisit alors la page (`/chat`, `/connexion`…) ;
- relaie `/api` vers le back (`http://back:3200`), joignable seulement sur le réseau de Docker. Il attend la réponse 120 s, car une réponse du back peut durer environ 95 s (3 appels de 30 s à Claude) ;
- fait revérifier `index.html` à chaque visite (`Cache-Control: no-cache`) : après une reconstruction, le navigateur ne garde pas une ancienne page qui pointerait vers des fichiers disparus. Les fichiers JavaScript et CSS, dont le nom change à chaque compilation, restent en cache ;
- ajoute trois protections aux pages : pas d'affichage dans le cadre d'un autre site (`X-Frame-Options`), pas de devinette du type de fichier (`X-Content-Type-Options`), aucune adresse envoyée aux autres sites (`Referrer-Policy`).

Après une modification du front, reconstruis seulement son image :

```powershell
docker compose up -d --build front
```

Si http://localhost:8080 affiche un autre projet alors que seul Créno tourne, le navigateur ressert une ancienne copie, souvent par un service worker laissé par ce projet. Supprime-le une fois : `chrome://serviceworker-internals` (ou `edge://serviceworker-internals`), « Unregister » sur la ligne `http://localhost:8080/`, puis F12, onglet « Application », « Clear site data ».
