# @creno/tools-server

Le serveur d'outils de Créno : la **seule porte** vers les créneaux et les réservations (`SPEC.md`, « Architecture » et « Structure des fichiers »). Le back passe par lui, pour le chat comme pour les pages.

Il aura trois entrées :

1. `src/server.ts` : le serveur MCP et ses 12 outils (sous-étape 1.6) ;
2. `src/scheduler.ts` : le planificateur (étape 4) ;
3. `src/migrate.ts` : applique les migrations de la base, puis s'arrête. **Seule entrée écrite à ce jour.**

## Contenu actuel

| Fichier | Rôle |
|---|---|
| `src/config/settings.ts` | Réglages métier : seuils météo (CS-5), horizon de 7 jours, délai de 24 h, mémoire météo, limites d'Open-Meteo, période de `lister_creneaux`, durée du jeton |
| `src/rules/` | Les règles métier, et nulle part ailleurs : places restantes, niveau minimum, chevauchement, séance commencée, délai de 24 h, verdict météo |
| `src/weather/open-meteo.ts` | Appel à Open-Meteo : adresse construite par le code, délai maximal, nombre d'appels limité, réponse vérifiée |
| `src/weather/memoire.ts` | Mémoire courte : une prévision gardée 30 minutes par coordonnées |
| `src/migrate.ts` | Programme de migration : applique les fichiers de `database/migrations` pas encore appliqués, un par transaction, puis règle les deux comptes (droits limités, mots de passe de `.env`) |
| `src/config/env.ts` | Lit et vérifie les variables d'environnement. Une erreur cite le nom des variables, jamais leur valeur |
| `tests/base-de-test.ts` | Outils des tests : connexions avec chacun des trois comptes, remise à zéro de la base de test |
| `tests/preparation-globale.ts` | Lancée avant tous les tests : démarre la base de test et la remet à zéro |
| `tests/security/droits-base.test.ts` | Tests de sécurité sur la vraie base : droits de chaque compte, aucune suppression, journal en ajout seul |
| `src/migrate.test.ts` | Tests du programme de migration : ordre, pas de double application, annulation d'un fichier en échec |
| `tests/fixtures/` | Données des tests : réglages figés, météo simulée, règlement de référence (`reglement-interieur.md`, à ne jamais indexer) |
| `tests/security/horloge-unique.test.ts` | Vérifie qu'aucun fichier serveur ne lit l'heure ailleurs que dans l'horloge de `server-kit` |
| `tests/manuel/open-meteo-reel.test.ts` | Appel réel à Open-Meteo, lancé à part (il demande Internet) |

## Choix à retenir

**Règles pures.** Les fichiers de `src/rules` ne lisent ni la base, ni le réseau, ni l'horloge : ils reçoivent tout en paramètres, dont l'instant présent. L'outil lit l'heure une seule fois, et toutes les règles d'une même demande jugent donc le même instant.

**Limites comprises ou non.** Deux séances qui se touchent ne se chevauchent pas. À exactement 24 h du début, on n'est pas « à moins de 24 h ». Pour la météo, la pluie doit rester strictement sous sa limite (« moins de 0,1 mm ») ; 5 °C, 28 °C, 80 % et 30 km/h sont permis (« au maximum »).

**Heures de la météo.** Open-Meteo donne la pluie d'une heure T comme la somme de l'heure qui **précède** T. Pour une séance de 10 h à 12 h, la pluie pendant la séance se lit donc aux valeurs de 11 h et 12 h. Les heures sont demandées en temps universel : pas d'erreur au changement d'heure.

**Pas de devinette.** Open-Meteo injoignable, réponse de forme inattendue ou valeur manquante : le verdict est « météo inconnue ». Un échec n'est pas gardé en mémoire : la demande suivante réessaie.

**Réglages figés dans les tests.** Les tests des règles reçoivent un jeu de réglages fixe (`tests/fixtures/reglages.ts`). Un test vérifie que ce jeu, `settings.ts` et les consignes CS-5 du club disent la même chose.

## Base de test

Les tests utilisent une base à part : le conteneur `postgres-test` de `docker-compose.yml`, base `creno_test`, sur `127.0.0.1:55432`.

- Il n'est lancé que par les tests (profil `test`), jamais par la commande de lancement du projet.
- Il n'est joignable que depuis ton poste. Les ports 3000 et 5432 du poste ne sont pas touchés.
- Ses données vivent en mémoire : elles disparaissent à l'arrêt du conteneur.
- Le mot de passe administrateur et ceux des deux comptes viennent de ton `.env`.
- Garde-fou : le code des tests refuse de remettre à zéro une base dont le nom ne finit pas par `_test`.

`vitest.config.ts` impose l'adresse, le port et le nom de la base de test : les tests ne peuvent pas viser une autre base par erreur.

## Tests

86 tests, sans appel au modèle ni à Internet. **Docker Desktop doit être lancé** : les tests démarrent eux-mêmes le conteneur de la base de test.

Pour vérifier que les tests de droits servent vraiment, cinq droits interdits ont été ajoutés un par un à `002_comptes_et_droits.sql` (lire toute la table des membres, supprimer des réservations, accès du back aux réservations, modification du journal, création de bases). À chaque fois, au moins un test a échoué.

Même vérification pour les règles et la météo : onze protections retirées une par une (séances qui se touchent, pluie à 0,1 mm, arrondi de la pluie sur 24 h, fenêtre de 24 h, valeur manquante, niveau exact, début exact, refus 4xx, délai maximal, échec gardé en mémoire, lecture de `Date.now()`). À chaque fois, au moins un test a échoué.

Limite : le droit de créer des bases est retiré deux fois (dans `002_comptes_et_droits.sql` et à chaque démarrage par `migrate.ts`). Pour qu'un test échoue, il faut retirer les deux protections.

## Commandes (PowerShell, depuis la racine du dépôt)

```powershell
npm install                                              # une seule fois
npm run build -w @creno/shared -w @creno/server-kit      # le serveur d'outils importe les paquets compilés
npm run test -w @creno/tools-server                      # tests (démarre la base de test)
npm run test:meteo-reelle -w @creno/tools-server         # appel réel à Open-Meteo (Internet requis)
npm run typecheck -w @creno/tools-server                 # vérification des types, tests compris
npm run build -w @creno/tools-server                     # compile vers apps/tools-server/dist
docker compose --profile test down                       # arrête la base de test (ses données disparaissent)
```

Pour lire la base de test à la main, avec le compte administrateur (aucun mot de passe demandé : la connexion se fait de l'intérieur du conteneur) :

```powershell
docker compose --profile test exec postgres-test psql -U postgres -d creno_test
```

Exemples dans `psql` : `\dt` liste les tables, `\dp` montre les droits, `SELECT * FROM lieux;` affiche les lieux, `\q` pour sortir.

Le programme de migration sera lancé par le conteneur `migrations` (sous-étape 1.10). Il lit `DB_HOST`, `DB_PORT`, `DB_NAME`, `POSTGRES_USER` (par défaut `postgres`), `POSTGRES_PASSWORD`, `DB_BACK_PASSWORD` et `DB_TOOLS_PASSWORD`.
