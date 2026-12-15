# @creno/server-kit

Outillage commun aux deux serveurs, le back et le serveur d'outils. Il ne contient **aucune règle métier** : places, niveaux, délai de 24 h et météo restent dans `apps/tools-server/src/rules` (`SPEC.md`, « Structure des fichiers »).

Ce paquet n'est jamais importé par le front : il dépend de Node.js.

## Contenu

| Fichier | Rôle |
|---|---|
| `src/comptes-demo.ts` | Liste des six comptes de démonstration (noms, adresses en `.example`, profils, niveaux, figurants). Le back les ajoute ; le serveur d'outils y trouve les figurants. Aucun mot de passe |
| `src/fuseau.ts` | Heure de Bruxelles : dates au format ISO avec décalage pour le modèle, minuit d'un jour local, instant d'une heure locale un jour donné et heure locale d'un instant, jour de la semaine, horaires en français pour les résumés. Juste aux changements d'heure ; jour de Bruxelles d'un instant, jour plus tard, nombre de jours entre deux dates. |
| `src/horloge.ts` | Le seul endroit où le code serveur lit l'heure (`maintenant()`). Les tests la figent (`figerHorloge`) et l'avancent (`avancerHorloge`) |
| `src/jeton.ts` | Jeton signé que le back joint à chaque appel du serveur d'outils : identité, profil, origine (`chat`, `page` ou `confirmation`), durée courte |
| `src/journal.ts` | Ajout d'une ligne dans la table `journal`, par une requête paramétrée, après masquage des secrets ; `messageDErreur`, le texte d'une erreur attrapée |
| `src/courrier.ts` | Envoi d'un e-mail déjà écrit, par SMTP (bibliothèque `nodemailer`), en plusieurs essais avec un délai maximal. Aucun texte métier |
| `src/index.ts` | Point d'entrée : réexporte les six fichiers |

## Choix à retenir

**Fuseau.** Le code compare des instants en temps universel. `fuseau.ts` traduit vers l'heure de Bruxelles pour ce que lisent le modèle et les personnes, et calcule le minuit d'un jour local. Il ne lit jamais l'heure : l'instant présent vient de l'horloge.

**Horloge.** Tout calcul lié à l'heure passe par `maintenant()`, jamais par `new Date()` ou `Date.now()`. Les tests peuvent ainsi vérifier un délai de 24 h ou l'expiration d'un jeton sans attendre (`SPEC.md`, « Règles à ne jamais enfreindre », n° 10).

**Jeton.** Format standard JWT, signé en HMAC-SHA256 avec `TOKEN_SECRET` (bibliothèque `jose`). La vérification refuse :

- un jeton absent, expiré, signé avec un autre secret, modifié après signature ou sans signature ;
- un jeton destiné à un autre service ;
- un profil, une origine ou un identifiant de membre inventés ;
- un jeton plus vieux que la durée maximale, même si sa date d'expiration est plus lointaine.

La durée (60 secondes selon la SPEC) n'est pas écrite ici : chaque serveur la passe depuis son `settings.ts`.

**E-mails.** `courrier.ts` ne sait qu'envoyer ce qu'on lui donne : le destinataire, le sujet et le texte sont fixés par le serveur d'outils. Un envoi qui échoue est retenté (nombre d'essais, délai et pause viennent du `settings.ts` du serveur d'outils). En cas d'échec, seul le code de l'erreur est rendu (`ECONNECTION`, `ETIMEDOUT`…), jamais son message : il peut contenir l'adresse du destinataire. Limite : un essai coupé par le délai a pu être accepté par le serveur juste avant, et l'essai suivant produire un doublon.

**Journal.** Le journal ne sait qu'ajouter des lignes, comme le permettent les droits de la base. Les secrets sont masqués de trois façons avant l'écriture :

1. par le nom du champ (`motDePasse`, `jeton`, `apiKey`, `authorization`…) ;
2. par la valeur exacte des secrets de `.env`, où qu'elle apparaisse ;
3. par leur forme reconnaissable : clé Anthropic, JWT, mot de passe haché avec argon2.

## Tests

51 tests. Ceux du jeton jouent le rôle d'un attaquant : chaque jeton falsifié doit être refusé. Ceux de l'envoi d'e-mail vérifient le nombre d'essais, la pause et le code d'erreur gardé sans le message ; l'envoi réussi vers Mailpit est vérifié par les tests du serveur d'outils.

Pour vérifier que ces tests servent vraiment, chaque protection a été retirée une fois du code ; à chaque fois, au moins un test a échoué. La vérification contre la vraie table `journal` se trouve dans les tests du serveur d'outils (`tests/security/droits-base.test.ts`).

## Commandes (PowerShell, depuis la racine du dépôt)

```powershell
npm install                                  # une seule fois
npm run build -w @creno/shared               # server-kit importe le paquet partagé compilé
npm run test -w @creno/server-kit            # tests (Vitest)
npm run typecheck -w @creno/server-kit       # vérification des types, tests compris
npm run build -w @creno/server-kit           # compile vers packages/server-kit/dist
```
