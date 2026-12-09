# @creno/tools-server

Le serveur d'outils de Créno : la **seule porte** vers les créneaux et les réservations (`SPEC.md`, « Architecture » et « Structure des fichiers »). Le back passe par lui, pour le chat comme pour les pages.

Il aura trois entrées :

1. `src/server.ts` : le serveur MCP et ses 12 outils (sous-étape 1.6) ;
2. `src/scheduler.ts` : le planificateur (étape 4) ;
3. `src/migrate.ts` : applique les migrations de la base, puis s'arrête. **Seule entrée écrite à ce jour.**

## Contenu actuel

| Fichier | Rôle |
|---|---|
| `src/migrate.ts` | Programme de migration : applique les fichiers de `database/migrations` pas encore appliqués, un par transaction, puis règle les deux comptes (droits limités, mots de passe de `.env`) |
| `src/config/env.ts` | Lit et vérifie les variables d'environnement. Une erreur cite le nom des variables, jamais leur valeur |
| `tests/base-de-test.ts` | Outils des tests : connexions avec chacun des trois comptes, remise à zéro de la base de test |
| `tests/preparation-globale.ts` | Lancée avant tous les tests : démarre la base de test et la remet à zéro |
| `tests/security/droits-base.test.ts` | Tests de sécurité sur la vraie base : droits de chaque compte, aucune suppression, journal en ajout seul |
| `src/migrate.test.ts` | Tests du programme de migration : ordre, pas de double application, annulation d'un fichier en échec |
| `tests/fixtures/` | Fichiers de référence pour les tests. `reglement-interieur.md` ne doit jamais être indexé |

## Base de test

Les tests utilisent une base à part : le conteneur `postgres-test` de `docker-compose.yml`, base `creno_test`, sur `127.0.0.1:55432`.

- Il n'est lancé que par les tests (profil `test`), jamais par la commande de lancement du projet.
- Il n'est joignable que depuis ton poste. Les ports 3000 et 5432 du poste ne sont pas touchés.
- Ses données vivent en mémoire : elles disparaissent à l'arrêt du conteneur.
- Le mot de passe administrateur et ceux des deux comptes viennent de ton `.env`.
- Garde-fou : le code des tests refuse de remettre à zéro une base dont le nom ne finit pas par `_test`.

`vitest.config.ts` impose l'adresse, le port et le nom de la base de test : les tests ne peuvent pas viser une autre base par erreur.

## Tests

27 tests, sans appel au modèle. **Docker Desktop doit être lancé** : les tests démarrent eux-mêmes le conteneur de la base de test.

Pour vérifier que les tests de droits servent vraiment, cinq droits interdits ont été ajoutés un par un à `002_comptes_et_droits.sql` (lire toute la table des membres, supprimer des réservations, accès du back aux réservations, modification du journal, création de bases). À chaque fois, au moins un test a échoué.

Limite : le droit de créer des bases est retiré deux fois (dans `002_comptes_et_droits.sql` et à chaque démarrage par `migrate.ts`). Pour qu'un test échoue, il faut retirer les deux protections.

## Commandes (PowerShell, depuis la racine du dépôt)

```powershell
npm install                                              # une seule fois
npm run build -w @creno/shared -w @creno/server-kit      # le serveur d'outils importe les paquets compilés
npm run test -w @creno/tools-server                      # tests (démarre la base de test)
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
