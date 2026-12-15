# Base de données

Fichiers SQL qui créent la base de Créno : les tables, les deux comptes de l'application et leurs droits, puis les lieux de démonstration (`SPEC.md`, « Entrées », « Tables techniques » et « Garde-fous retenus »).

Ces fichiers ne s'exécutent pas à la main. Le programme de migration du serveur d'outils (`apps/tools-server/src/migrate.ts`) les applique dans l'ordre de leur nom.

## Contenu

| Fichier | Rôle |
|---|---|
| `migrations/001_tables.sql` | Les 4 tables métier (membres, lieux, créneaux, réservations) et 3 tables techniques (sessions, actions en attente, journal) |
| `migrations/002_comptes_et_droits.sql` | Les comptes `creno_back` et `creno_tools`, et ce que chacun peut faire |
| `migrations/003_lieux.sql` | Les sept lieux de démonstration, avec leurs coordonnées et leurs sources |

La table `migrations_appliquees` est créée par le programme de migration lui-même. Il n'y a pas de table des morceaux de documents : l'étape 3 n'a pas été construite.

**Prévu mais inutilisé.** Quelques éléments de `001_tables.sql` servaient aux étapes non construites. Ils restent, car une migration déjà appliquée ne se modifie pas : les colonnes `jeton_activation_hache` et `jeton_activation_expire_a` (activation, étape 5 ; les tests de droits s'en servent), le statut de créneau `annule_meteo`, le statut de réservation `annulee_meteo` et l'origine `office` (remplacement pour météo, étape 6). Aucun code de l'application ne les écrit. De même, le mot de passe peut être vide en base, pour cette activation : les comptes de démonstration en ont tous un.

## Choix à retenir

**Aucune suppression.** Aucun des deux comptes ne peut supprimer une ligne, vider une table ni changer la structure. Annuler une réservation, fermer une session ou abandonner une action change seulement un statut ou une date.

**Porte unique.** Seul `creno_tools` (le serveur d'outils) lit et écrit les créneaux et les réservations. `creno_back` n'y a aucun accès : même avec une faille dans le back, il ne pourrait pas écrire une réservation.

| Table | `creno_back` | `creno_tools` |
|---|---|---|
| membres | lire, ajouter, modifier | lire id, nom, e-mail, profil, niveau (jamais le mot de passe ni le jeton d'activation) |
| sessions, actions en attente | lire, ajouter, modifier | aucun accès |
| lieux | aucun accès | lire |
| créneaux, réservations | aucun accès | lire, ajouter, modifier |
| journal | lire, ajouter | lire, ajouter |

**Mots de passe hors des fichiers.** Les fichiers SQL créent les comptes sans mot de passe. Le programme de migration leur donne celui de `.env` (`DB_BACK_PASSWORD`, `DB_TOOLS_PASSWORD`) à chaque démarrage.

**Cohérence, pas règles métier.** La base refuse une valeur inconnue (statut, niveau, espace…), une fin avant le début, un nombre de places nul, un membre sans niveau ou un responsable avec un niveau, et deux réservations actives d'un même membre sur un même créneau. Les règles métier (places libres, niveau suffisant, 24 h, chevauchement, sortie en falaise) restent dans `apps/tools-server/src/rules`.

**L'heure vient du code.** Aucune colonne n'a de date par défaut : le code la fournit, lue dans l'horloge de `server-kit`. Les tests peuvent ainsi figer l'heure.

**Coordonnées.** Relevées le 9 décembre 2026, sources notées dans `003_lieux.sql`. Pour les Rochers de Beez, aucune source ne donne la falaise elle-même : le point retenu est le panneau d'escalade qui porte son nom.

## Ajouter une migration

1. Créer un nouveau fichier `NNN_nom.sql`, avec le numéro suivant (trois chiffres).
2. Ne jamais modifier un fichier déjà appliqué : le programme ne le rejouerait pas.
3. Lancer les tests du serveur d'outils : ils appliquent toutes les migrations sur une base de test vide.

## Tests

Les tests vivent dans le serveur d'outils (`apps/tools-server/tests/security/droits-base.test.ts`). Ils se connectent avec chacun des deux comptes et vérifient que PostgreSQL refuse lui-même ce qui est interdit. Voir le README du serveur d'outils pour les lancer.
