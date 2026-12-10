# @creno/back

Le back de Créno : l'API REST et l'agent (`SPEC.md`, « Architecture »). Il ne touche jamais aux créneaux ni aux réservations : il passe par le serveur d'outils.

**État actuel (sous-étape 1.7)** : seulement le hachage des mots de passe et le script des comptes de démonstration. L'API, la connexion et l'agent arrivent à la sous-étape 1.8.

## Contenu actuel

| Fichier | Rôle |
|---|---|
| `src/auth/mot-de-passe.ts` | Hachage argon2id des mots de passe, et vérification. Servira aussi à la connexion |
| `src/demo/comptes-demo.ts` | Ajoute les six comptes de démonstration, ou les remet à neuf à la relance |
| `src/demo.ts` | Entrée du script des comptes de démonstration |
| `src/db/pool.ts` | Connexion avec le compte `creno_back`, transactions |
| `src/db/requetes.ts` | Requêtes écrites à l'avance sur la table des membres |
| `src/config/env.ts` | Lit et vérifie les variables d'environnement. Une erreur cite le nom des variables, jamais leur valeur |
| `src/config/settings.ts` | Réglages : longueur minimale du mot de passe (12 caractères) |
| `tests/demo-comptes.test.ts` | Le script des comptes sur la vraie base de test, avec le seul compte `creno_back` |
| `tests/security/connexion-perdue.test.ts` | Une connexion coupée n'affiche jamais le mot de passe |

## Choix à retenir

**Le mot de passe n'est jamais stocké.** La base garde une empreinte argon2id : un calcul lent exprès, avec un sel tiré au hasard. Deux comptes au même mot de passe ont donc deux empreintes différentes. Une empreinte illisible compte comme un refus.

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

13 tests, sans appel au modèle. Docker Desktop doit être lancé : ils utilisent la même base de test que le serveur d'outils (`127.0.0.1:55432`).

Pour vérifier que les tests servent vraiment, cinq protections ont été retirées une par une : gestionnaire de connexion perdue, variante argon2id, refus d'une empreinte illisible, blocage levé à la relance, adresse comparée sans tenir compte des majuscules. À chaque fois, au moins un test a échoué.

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
