# @creno/back

Le back de Créno : l'API REST et l'agent (`SPEC.md`, « Architecture »). Il ne touche jamais aux créneaux ni aux réservations : il passe par le serveur d'outils.

**État actuel (sous-étape 1.8a)** : connexion, sessions et nouvelle conversation ; hachage des mots de passe ; script des comptes de démonstration. Le chat et l'agent arrivent en 1.8b, le bouton « Confirmer » en 1.8c.

## Contenu actuel

| Fichier | Rôle |
|---|---|
| `src/app.ts` | Application HTTP (Express) : `/sante`, puis l'API sous `/api`, derrière la garde d'origine. Gère les erreurs sans rien montrer de technique |
| `src/server.ts` | Démarrage : base, journal, écoute |
| `src/api/connexion.ts` | Routes `POST /api/connexion`, `POST /api/deconnexion`, `GET /api/session`, `POST /api/conversation` |
| `src/api/gardes.ts` | Gardes : origine vérifiée sur toute route qui écrit ; session exigée sur les routes réservées aux personnes connectées |
| `src/api/commun.ts` | Commun aux routes : dépendances, lecture du cookie, journal, format des erreurs `{ erreur, message }` |
| `src/auth/connexion.ts` | Vérification de l'e-mail et du mot de passe, compteur d'échecs et blocage |
| `src/auth/sessions.ts` | Sessions : cookie tiré au hasard, empreinte SHA-256 en base, 8 h depuis la connexion, nouvelle conversation |
| `src/auth/mot-de-passe.ts` | Hachage argon2id des mots de passe, et vérification |
| `src/demo/comptes-demo.ts` | Ajoute les six comptes de démonstration, ou les remet à neuf à la relance |
| `src/demo.ts` | Entrée du script des comptes de démonstration |
| `src/db/pool.ts` | Connexion avec le compte `creno_back`, transactions |
| `src/db/requetes.ts` | Requêtes écrites à l'avance : membres, connexion, sessions |
| `src/config/env.ts` | Lit et vérifie les variables d'environnement. Une erreur cite le nom des variables, jamais leur valeur |
| `src/config/settings.ts` | Réglages : longueur minimale du mot de passe (12 caractères), durée de session (8 h), échecs avant blocage (5), durée du blocage (15 min) |
| `tests/back-de-test.ts` | Outils des tests : le back lancé sur un port libre avec la base de test, requêtes comme celles du front |
| `tests/connexion.test.ts` | Connexion, blocage, sessions, nouvelle conversation et origine, en vrai HTTP, horloge figée |
| `tests/demo-comptes.test.ts` | Le script des comptes sur la vraie base de test, avec le seul compte `creno_back` |
| `tests/security/connexion-perdue.test.ts` | Une connexion coupée n'affiche jamais le mot de passe |

## Choix à retenir

**Le mot de passe n'est jamais stocké.** La base garde une empreinte argon2id : un calcul lent exprès, avec un sel tiré au hasard. Deux comptes au même mot de passe ont donc deux empreintes différentes. Une empreinte illisible compte comme un refus.

**Session.** Le cookie est un nombre de 32 octets tiré au hasard. La base n'en garde que l'empreinte SHA-256 : qui lit la table des sessions ne peut pas se faire passer pour quelqu'un. Le cookie est `HttpOnly` (les scripts de la page ne peuvent pas le lire) et `SameSite=Strict` (le navigateur ne l'envoie jamais depuis un autre site). Il n'est pas `Secure`, car l'application tourne en HTTP sur le poste ; en production, HTTPS et `Secure` sont indispensables. La session expire 8 h après la connexion, même si la personne reste active. Une nouvelle connexion ferme la session précédente du même navigateur. La déconnexion remplit la date de fermeture : la ligne reste.

**Conversation.** Son numéro est tiré au hasard par le back, à la connexion et à chaque « Nouvelle conversation », et gardé dans la session. Le navigateur ne le reçoit ni ne l'envoie jamais.

**Connexion.** Même message pour une adresse inconnue et un mauvais mot de passe. Pour une adresse inconnue, le back vérifie quand même un mot de passe factice : la réponse prend le même temps, et sa durée ne trahit pas quelles adresses ont un compte. 5 échecs de suite bloquent le compte 15 minutes ; pendant ce temps, le mot de passe n'est même pas vérifié. À la fin du blocage, 5 nouveaux essais. Chaque échec est compté par une seule requête en base : cinq essais simultanés comptent bien pour cinq. Le journal note la raison d'un refus, jamais l'adresse ni le mot de passe.

**Origine.** Toute requête qui écrit (connexion comprise) doit porter un en-tête `Origin` égal à l'adresse du front (`FRONT_ORIGIN`). Un autre site ne peut pas falsifier cet en-tête depuis un navigateur. Un refus est journalisé.

**Comptes de démonstration.** Le script utilise le compte `creno_back`, seul autorisé à écrire dans la table des membres. Le mot de passe commun vient de `DEMO_PASSWORD` (12 caractères au moins) et n'est jamais affiché. À la relance, un compte absent est ajouté ; un compte présent reçoit le mot de passe actuel, et son blocage est levé. Rien n'est supprimé.

**La liste des comptes** vit dans `packages/server-kit` (`comptes-demo.ts`) : le serveur d'outils en a besoin pour trouver les figurants.

## Comptes de démonstration

| Nom | Adresse | Profil | Niveau |
|---|---|---|---|
| Léa Martin | `lea.martin@verticalsquad.example` | membre | intermédiaire |
| Tom Dubois | `tom.dubois@verticalsquad.example` | membre | débutant |
| Zoé Lambert | `zoe.lambert@verticalsquad.example` | membre | professionnel |
| Marc Petit (figurant) | `marc.petit@verticalsquad.example` | membre | débutant |
| Sophie Renard (figurant) | `sophie.renard@verticalsquad.example` | membre | intermédiaire |
| Claire Dumont | `claire.dumont@verticalsquad.example` | responsable | — |

Mot de passe commun : la valeur de `DEMO_PASSWORD` dans ton `.env`.

## Tests

40 tests, sans appel au modèle. Docker Desktop doit être lancé : ils utilisent la même base de test que le serveur d'outils (`127.0.0.1:55432`).

Pour vérifier que les tests servent vraiment, des protections ont été retirées une par une. À chaque fois, au moins un test a échoué :

- données de démonstration (5) : gestionnaire de connexion perdue, variante argon2id, refus d'une empreinte illisible, blocage levé à la relance, adresse comparée sans tenir compte des majuscules ;
- connexion et sessions (13) : cookie lisible ou envoyé depuis un autre site, cookie stocké en clair, expiration ignorée, déconnexion ignorée, blocage ignoré, compteur gardé après le blocage, compteur non remis à zéro après une réussite, compteur qui ne compte pas, origine non vérifiée, en-tête `Origin` absent accepté, ancienne session gardée, en-tête `X-Powered-By`, adresse et mot de passe écrits au journal.

Limite : après 5 échecs, le message « compte bloqué » révèle que l'adresse a un compte. C'est un choix : la personne bloquée doit comprendre pourquoi elle ne peut plus entrer.

## Commandes (PowerShell, depuis la racine du dépôt)

```powershell
npm run build                    # compile tout
npm run test -w @creno/back      # tests du back (démarre la base de test)
npm run typecheck -w @creno/back # vérification des types
```

Ajouter les comptes puis les créneaux de démonstration. D'ici la sous-étape 1.10 (Docker), seule la base de test existe : on la vise explicitement. La base de test doit tourner (elle reste démarrée après `npm test`).

```powershell
$env:DB_HOST='127.0.0.1'; $env:DB_PORT='55432'; $env:DB_NAME='creno_test'
npm run demo
```

Ne lance pas `npm run demo` avec `DB_HOST` réglé sur ton poste sans `DB_PORT` : le port par défaut, 5432, est celui d'un autre conteneur, sans lien avec ce projet.

Le script des comptes lit `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_BACK_PASSWORD` et `DEMO_PASSWORD`.

Le serveur du back (`npm run start -w @creno/back`, après la compilation) sera lancé par son conteneur, à la sous-étape 1.10. Il lit `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_BACK_PASSWORD`, `BACK_PORT` (par défaut 3200), `BACK_BIND_HOST` (par défaut `127.0.0.1`) et `FRONT_ORIGIN` (par défaut `http://localhost:8080`).
