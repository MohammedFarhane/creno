# @creno/front

Front Angular de Créno. Il ne parle qu'au back, par l'API REST ; il n'appelle jamais le modèle ni le serveur d'outils (`SPEC.md`, « Architecture »).

## État actuel : connexion (sous-étape 1.9a)

| Fichier (`src/app/`) | Rôle |
|---|---|
| `services/api.ts` | Appels à l'API du back. Chaque réponse est vérifiée avec les schémas partagés de `@creno/shared` ; chaque échec devient une `ErreurApi` avec le message du back |
| `services/session.ts` | Qui est connecté (un signal Angular), et la garde `exigerConnexion` des pages réservées |
| `pages/connexion/` | Formulaire e-mail et mot de passe ; affiche le message d'erreur du back tel quel |
| `pages/chat/` | Provisoire : dit bonjour. Le vrai chat arrive à la sous-étape 1.9b |
| `app.ts`, `app.html` | En-tête commun : le nom « Créno », qui mène à l'accueil ; prénom et nom de la personne connectée, bouton « Se déconnecter » |
| `app.routes.ts` | `/connexion` ouverte à tous, `/chat` réservée. L'accueil (`/`) mène au chat tant que sa page n'est pas définie ; toute autre adresse aussi |

À venir : le chat (sous-étape 1.9b), puis l'activation du compte, la page du membre et l'administration aux étapes suivantes.

## Choix à retenir

- **Le cookie de session reste invisible.** Il est `httpOnly` : aucun script de la page ne peut le lire. Le front connaît seulement le nom, le profil et le niveau que le back lui donne.
- **La garde n'est pas une protection.** Elle évite d'afficher une page qui ne pourrait pas fonctionner. La vraie vérification est faite par le back, à chaque appel.
- **Après un rechargement**, le front a tout oublié : la garde demande au back qui est connecté (`GET /api/session`).
- **Les messages d'erreur viennent du back** (identifiants refusés, compte bloqué). Le front ne les réécrit pas. Il a seulement deux textes à lui : back injoignable, réponse hors format.
- **Une réponse hors format est refusée**, même avec une seule clé en trop : le front vérifie ce qu'il reçoit avec les mêmes schémas que le back.
- **Formulaire de connexion.** Le navigateur vérifie les champs obligatoires et le format de l'e-mail avant tout envoi. Les attributs `autocomplete="username"` et `autocomplete="current-password"` laissent le gestionnaire de mots de passe le remplir.
- **Accessibilité.** Chaque champ a son étiquette. Le message d'erreur est dans une zone `role="alert"`, toujours présente : un lecteur d'écran l'annonce dès qu'elle change.
- **Une déconnexion qui échoue se voit.** Si le back ne répond pas, la personne reste connectée et un message le dit : sur un poste partagé, se croire déconnecté à tort serait trompeur.

## Choix techniques

- Angular 22, composants autonomes, sans `zone.js` (mode « zoneless », par défaut dans les nouveaux projets). L'état est rangé dans des signaux.
- Client HTTP d'Angular, qui utilise l'API `fetch` du navigateur (choix par défaut d'Angular 22).
- Vérification stricte des gabarits HTML (`strictTemplates`) : une faute de frappe dans un gabarit fait échouer la compilation.
- `zod` est déclaré dans les dépendances du front, à la même version que le paquet partagé, pour le type des schémas.
- Tests unitaires avec Vitest, lancés par `ng test`, dans un navigateur simulé (jsdom). Le back est simulé par `HttpTestingController`, l'outil de test d'Angular.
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

Il faut un back lancé sur ce port, avec la variable `FRONT_ORIGIN` à `http://localhost:4200` : le back refuse toute écriture qui ne vient pas de l'adresse du front (`apps/back/README.md`).

Le port 4200 ne sert qu'au développement. À la sous-étape 1.10, Docker lancera tout le projet d'une seule commande, et le front sera servi sur le port 8080.
