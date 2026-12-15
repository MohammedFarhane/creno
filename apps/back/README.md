# @creno/back

Le back de Créno : l'API REST et l'agent (`SPEC.md`, « Architecture »). Il ne touche jamais aux créneaux ni aux réservations : il passe par le serveur d'outils.

**État actuel (sous-étape 2.8)** : connexion, sessions et nouvelle conversation ; chat et agent (Claude, boucle d'outils, garde-fous, historique, limites) ; bouton « Confirmer » (actions en attente, empreinte, clic) ; réservations vues, annulées et modifiées depuis le chat ; lieux, membres et inscrits pour le responsable, et ses créneaux ajoutés, modifiés ou annulés avec le bouton ; page « Mes réservations » ; page d'administration en lecture (créneaux de la semaine, inscrits d'un créneau) ; page « Coûts » du responsable (consommation du modèle jour par jour, coût du jour face au plafond) ; script des comptes de démonstration.

## Contenu actuel

| Fichier | Rôle |
|---|---|
| `src/app.ts` | Application HTTP (Express) : `/sante`, puis l'API sous `/api`, derrière la garde d'origine. Gère les erreurs sans rien montrer de technique |
| `Dockerfile` | Image du back, sans droits d'administrateur. Sert aussi au conteneur `demo-comptes` |
| `src/server.ts` | Démarrage : base, journal, Claude, client du serveur d'outils, écoute |
| `src/api/connexion.ts` | Routes `POST /api/connexion`, `POST /api/deconnexion`, `GET /api/session`, `POST /api/conversation` |
| `src/api/chat.ts` | Route `POST /api/chat` : 200 (réponse), 400 (message refusé), 409 (le bot répond encore au message précédent), 429 (limite atteinte), 503 (Claude injoignable). Un seul message à la fois par membre |
| `src/api/confirmation.ts` | Route `POST /api/confirmation` : 200 (effectué, abandonné ou refusé), 400 (demande mal formée), 404 (action inconnue), 503 (serveur d'outils injoignable) |
| `src/api/mon-espace.ts` | Route `GET /api/mon-espace` de la page « Mes réservations » : `mes_reservations` appelé avec l'origine « page », sans paramètre ; 200, 401 sans session, 503 (serveur d'outils injoignable) |
| `src/api/administration.ts` | Routes de lecture de la page d'administration, pour le responsable : `GET /api/administration/creneaux?du=…&au=…` (`lister_creneaux`) et `GET /api/administration/creneaux/:id/inscrits` (`liste_inscrits`), avec l'origine « page » ; 200, 400, 401, 403 pour un membre, 422 (refus du serveur d'outils, avec son texte), 503 |
| `src/api/couts.ts` | Route de la page « Coûts », pour le responsable : `GET /api/administration/couts?du=…&au=…`. Lit le journal (lignes `appel_modele`) : appels, tokens et coût par jour de Bruxelles, jours vides à zéro, total, et coût du jour des membres face au plafond. Aucun outil appelé |
| `src/confirmation/actions.ts` | Met une écriture vérifiée à blanc en attente : identifiant tiré au hasard, empreinte, 10 minutes ; la précédente est remplacée |
| `src/confirmation/empreinte.ts` | Empreinte HMAC-SHA256 d'une action : personne, conversation, outil, paramètres |
| `src/confirmation/clic.ts` | Traite le clic : propriétaire, délai, empreinte, liste blanche, prise de l'action, appel avec l'origine « confirmation », texte affiché |
| `src/confirmation/ecritures.ts` | Les six outils qui écrivent (`reserver`, `modifier_reservation`, `annuler_reservation`, `ajouter_creneau`, `modifier_creneau`, `annuler_creneau`) : lecture de leur résultat, paramètres que le bouton rejouera, texte d'un refus après le clic |
| `src/agent/orchestrator.ts` | La boucle d'appel d'outils : limites, journal, historique, modèle ; puis `executerOutil` (liste blanche, appel, journal), `recolter` (cartes, proposition) et `repondre` (réponse finale) |
| `src/agent/client.ts` | Appel à Claude Haiku 5.5 : 30 s par appel, 3 appels au total, attente totale bornée |
| `src/agent/consignes.ts` | Consignes du bot : `prompts/system.md`, complété par le code (prénom, profil, niveau, date, contact) |
| `src/agent/contact.ts` | Contact de repli ajouté aux textes écrits par le code (limites, indisponibilité), pour un membre seulement : le responsable est lui-même ce contact |
| `src/agent/prompts/system.md` | Le texte des consignes, en français. La compilation le copie dans `dist`. Le bot y est prié d'écrire en texte simple, sans Markdown : le front affiche son texte tel quel |
| `src/agent/historique.ts` | Reconstruit la conversation à partir du journal : les 20 derniers messages, avec leurs appels d'outils |
| `src/guardrails/input.ts` | Message reçu : 1 000 caractères au plus, aucune clé en trop |
| `src/guardrails/tool-policy.ts` | Liste blanche des outils selon le profil, avec les paramètres permis à chaque profil, et vérification de chaque appel demandé par le modèle. Les outils du responsable n'ont de paramètres que pour lui |
| `src/guardrails/isolation.ts` | Balises autour du message et des résultats d'outils ; leur contenu ne peut pas fermer la balise |
| `src/guardrails/budget.ts` | Coût de chaque appel, plafonds (0,10 $ par conversation, 2 $ par jour pour les membres), 20 messages par jour, textes des limites. `coutDuJourDesMembres` sert aussi à la page « Coûts » |
| `src/tools-client/client-outils.ts` | Client MCP vers le serveur d'outils : une connexion, un jeton signé neuf à chaque appel, 60 s au plus pour la réponse (`settings.ts`) |
| `src/api/gardes.ts` | Gardes : origine vérifiée sur toute route qui écrit ; session exigée sur les routes réservées aux personnes connectées ; profil responsable exigé sur les routes de l'administration (403 pour un membre, sans appel au serveur d'outils) |
| `src/api/commun.ts` | Commun aux routes : dépendances, lecture du cookie, journal, format des erreurs `{ erreur, message }` (schéma `erreurReponseSchema` de `@creno/shared`, que le front vérifie aussi), refus d'une demande mal formée (400, raison au journal) |
| `src/auth/connexion.ts` | Vérification de l'e-mail et du mot de passe, compteur d'échecs et blocage |
| `src/auth/sessions.ts` | Sessions : cookie tiré au hasard, empreinte SHA-256 en base, 8 h depuis la connexion, nouvelle conversation. `identiteDe` : l'identité envoyée au serveur d'outils, toujours tirée de la session |
| `src/auth/mot-de-passe.ts` | Hachage argon2id des mots de passe, et vérification |
| `src/demo/comptes-demo.ts` | Ajoute les six comptes de démonstration, ou les remet à neuf à la relance |
| `src/demo.ts` | Entrée du script des comptes de démonstration |
| `src/db/pool.ts` | Connexion avec le compte `creno_back`, transactions |
| `src/db/requetes.ts` | Requêtes écrites à l'avance : membres, connexion, sessions, journal (limites, historique, consommation par jour) |
| `src/config/env.ts` | Lit et vérifie les variables d'environnement. Une erreur cite le nom des variables, jamais leur valeur |
| `src/config/settings.ts` | Réglages : mot de passe, session et blocage ; modèle, effort, tarifs, délais de Claude ; taille des requêtes, limites du chat et plafonds de coût ; période maximale de la page « Coûts » ; durée du jeton et délai d'un appel au serveur d'outils ; numéro du responsable |
| `tests/back-de-test.ts` | Outils des tests : le back lancé sur un port libre avec la base de test, requêtes comme celles du front |
| `tests/outils-de-test.ts` | Le vrai serveur d'outils lancé dans les tests, sur un port libre |
| `tests/chat-de-test.ts` | Le back branché sur le vrai serveur d'outils, avec un faux modèle et un espion des appels d'outils |
| `tests/faux-modele.ts` | Faux modèle : réponses écrites à l'avance, au format de l'API Anthropic |
| `tests/chat.test.ts` | Réponses, cartes, historique, panne du modèle, limites (messages du jour, plafonds de coût) |
| `tests/security/agent-malveillant.test.ts` | Tests à 100 % : outil interdit ou inconnu, identité glissée, 9e appel d'outil, « confirme » dans le chat, injection |
| `tests/security/client-outils.test.ts` | Tests à 100 % : chaque appel garde son identité, même à vingt en même temps ; reconnexion |
| `tests/bouton-de-test.ts` | Aides des tests du bouton : proposer, cliquer, lire le statut et les réservations en base |
| `tests/confirmation.test.ts` | Proposition dans le chat, clic sur « Confirmer » ou « Annuler », remplacement, historique |
| `tests/reservations.test.ts` | Réservations dans le chat : cartes, annulation (la liste précise rejouée au clic), modification, responsable qui agit pour un membre |
| `tests/creneaux.test.ts` | Créneaux du responsable dans le chat, du message au clic : ajout, modification, annulation, refus quand le créneau a changé entre-temps |
| `tests/mon-espace.test.ts` | La page « Mes réservations » : ses seules réservations, séance en cours comprise, origine « page », paramètre glissé ignoré, 401, panne |
| `tests/administration.test.ts` | La page d'administration : créneaux annulés compris, origine « page », période trop longue refusée par le serveur d'outils, demandes mal formées, inscrits, membre refusé (403), 401, panne |
| `tests/couts.test.ts` | La page « Coûts » : une ligne par jour, jours vides à zéro, total ; jours de Bruxelles (appel à 0 h 30) ; appels du responsable comptés dans le tableau ; coût du jour des membres seulement, plafond de `settings.ts` ; membre refusé (403), 401 ; périodes mal formées, à l'envers ou trop longues (400) |
| `tests/security/messages-simultanes.test.ts` | Tests à 100 % : un seul message à la fois par membre, même avec deux onglets ; garde libérée après une erreur |
| `tests/security/confirmation.test.ts` | Tests à 100 % : aucune écriture sans clic, clics répétés ou simultanés, délai, auteur, empreinte, règles revérifiées, panne |
| `tests/connexion.test.ts` | Connexion, blocage, sessions, nouvelle conversation et origine, en vrai HTTP, horloge figée |
| `tests/demo-comptes.test.ts` | Le script des comptes sur la vraie base de test, avec le seul compte `creno_back` |
| `tests/security/connexion-perdue.test.ts` | Une connexion coupée n'affiche jamais le mot de passe |

## Choix à retenir

**Le mot de passe n'est jamais stocké.** La base garde une empreinte argon2id : un calcul lent exprès, avec un sel tiré au hasard. Deux comptes au même mot de passe ont donc deux empreintes différentes. Une empreinte illisible compte comme un refus.

**Session.** Le cookie est un nombre de 32 octets tiré au hasard. La base n'en garde que l'empreinte SHA-256 : qui lit la table des sessions ne peut pas se faire passer pour quelqu'un. Le cookie est `HttpOnly` (les scripts de la page ne peuvent pas le lire) et `SameSite=Strict` (le navigateur ne l'envoie jamais depuis un autre site). Il n'est pas `Secure`, car l'application tourne en HTTP sur le poste ; en production, HTTPS et `Secure` sont indispensables. La session expire 8 h après la connexion, même si la personne reste active. Une nouvelle connexion ferme la session précédente du même navigateur. La déconnexion remplit la date de fermeture : la ligne reste.

**Conversation.** Son numéro est tiré au hasard par le back, à la connexion et à chaque « Nouvelle conversation », et gardé dans la session. Le navigateur ne le reçoit ni ne l'envoie jamais.

**Connexion.** Même message pour une adresse inconnue et un mauvais mot de passe. Pour une adresse inconnue, le back vérifie quand même un mot de passe factice : la réponse prend le même temps, et sa durée ne trahit pas quelles adresses ont un compte. 5 échecs de suite bloquent le compte 15 minutes ; pendant ce temps, le mot de passe n'est même pas vérifié. À la fin du blocage, 5 nouveaux essais. Chaque échec est compté par une seule requête en base : cinq essais simultanés comptent bien pour cinq. Le journal note la raison d'un refus, jamais l'adresse ni le mot de passe.

**Origine.** Toute requête qui écrit (connexion comprise) doit porter un en-tête `Origin` égal à l'adresse du front (`FRONT_ORIGIN`). Un autre site ne peut pas falsifier cet en-tête depuis un navigateur. Un refus est journalisé.

**Le chat, pas à pas** (`agent/orchestrator.ts`) :

1. Le message passe le garde-fou d'entrée (1 000 caractères, aucune clé en trop). La personne et la conversation viennent de la session.
   Si le bot répond encore à un message précédent de ce membre, même dans un autre onglet : refus 409, sans appel au modèle. Le message ne compte pas dans les 20 du jour. Sans cette garde, deux messages simultanés passeraient tous deux le contrôle des 20 messages, et deux propositions d'une même conversation se heurteraient. La garde est un simple ensemble (`Set`) des membres en cours, dans la mémoire du back : vérifier et ajouter se font sans attente entre les deux, donc aucune autre requête ne peut s'intercaler. Elle est libérée dans un `finally`, même après une erreur.
2. Limites : 20 messages par jour pour un membre, plafonds de coût. Atteintes, le modèle n'est pas appelé.
3. Le message est noté au journal, puis l'historique est relu dans le journal : les 20 derniers messages, avec les appels d'outils de ces tours.
4. Claude reçoit les consignes (date, prénom, profil, niveau, contact), les outils permis pour ce profil, et l'historique. Le message et chaque résultat d'outil sont entre balises.
5. Chaque outil demandé passe par la liste blanche : outil connu, permis pour ce profil, paramètres stricts. Pour un membre, `membreViseId` ne fait pas partie des paramètres. Puis il part vers le serveur d'outils avec l'identité de la session et l'origine « chat » : une écriture n'y fait qu'une vérification à blanc.
6. Au-delà de 8 appels d'outils, ou si un plafond de coût est atteint entre deux appels au modèle, le bot s'arrête avec un texte fixe.
7. Les cartes viennent des résultats d'outils, jamais du texte du modèle : les créneaux de `lister_creneaux`, les réservations du dernier appel à `mes_reservations`.
8. Si une écriture (l'un des six outils qui écrivent) a été vérifiée à blanc, la dernière vérification acceptée devient l'action en attente, affichée avec les boutons « Confirmer » et « Annuler ». Le résumé et les avertissements viennent du serveur d'outils, pas du modèle. Pour une annulation, l'action garde la liste précise des réservations rendue par le serveur d'outils, jamais « toutes ».

**Le modèle propose, le code décide.** Le modèle ne voit ni le jeton, ni la session, ni l'identifiant des personnes. Même s'il demande un outil interdit ou glisse un `membreId` dans les paramètres, l'appel ne part pas.

**Le bouton « Confirmer », pas à pas** (`confirmation/clic.ts`) :

1. L'action doit appartenir à la personne de la session et à sa conversation en cours. Sinon : 404.
2. Elle doit être encore en attente (ni confirmée, ni abandonnée, ni remplacée, ni refusée) et avoir moins de 10 minutes.
3. « Annuler » : elle passe en « abandonnée ». Rien n'est écrit.
4. « Confirmer » : l'empreinte est recalculée. C'est un HMAC-SHA256, c'est-à-dire une empreinte calculée avec la clé secrète `TOKEN_SECRET`. Si les paramètres ont changé en base, même par le compte du back, l'empreinte ne correspond plus : refus.
5. La liste blanche est revérifiée : outil permis pour ce profil, paramètres valides pour ce profil, et outil qui passe par le bouton (l'un des six outils qui écrivent).
6. L'action passe en « confirmée » par une seule requête `UPDATE … WHERE statut = 'en_attente'`. De deux clics simultanés, un seul la trouve encore en attente.
7. Alors seulement, l'outil part vers le serveur d'outils avec l'origine « confirmation ». Le serveur d'outils revérifie toutes les règles (place, niveau, horaire, chevauchement, délai de 24 h) et écrit. Après l'écriture, il envoie l'e-mail au membre, ou à chaque inscrit pour un créneau ; si l'envoi échoue, son avertissement s'affiche sous le résultat.
8. Le texte affiché est écrit par le code. Au message suivant, il revient au bot du côté de la personne, entre balises `<clic_bouton>`, comme un fait rapporté par le site : le bot sait ce qui a été fait. Placé du côté du bot, ce texte lui faisait croire qu'il avait lui-même annoncé la réservation avant le clic, et il se corrigeait à tort (constaté lors de l'essai avec le vrai modèle). La personne ne peut pas fabriquer cette balise : dans ses messages, `<` et `>` sont neutralisés.

Si le serveur d'outils ne répond pas, l'action redevient « en attente » et la personne peut recliquer. Si l'écriture avait quand même eu lieu, le second clic est refusé par le serveur d'outils (« déjà réservé », ou réservation qui n'est plus active) : jamais de doublon.

**Pourquoi le bouton garde la liste précise d'une annulation.** Le modèle peut demander « toutes ». Si le bouton rejouait « toutes », une réservation ajoutée entre la proposition et le clic serait annulée sans avoir été montrée. Le bouton rejoue donc les numéros que le serveur d'outils a rendus avec le résumé : la personne confirme exactement ce qu'elle voit.

**Pourquoi retirer `membreViseId` dès le back pour un membre.** Le serveur d'outils refuse déjà ce paramètre venant d'un membre. Le retirer aussi des outils présentés au modèle d'un membre ajoute un second contrôle, indépendant du premier : le modèle ne voit pas le paramètre, et s'il l'invente, l'appel ne part même pas.

**Claude.** Le SDK Anthropic (1.18.0) refait l'appel seulement après un échec passager (réseau, délai dépassé, codes 408, 409, 429 et 5xx), 3 appels au total, 30 s chacun. Une demande refusée (400) ou une clé invalide (401) échoue aussitôt. L'attente totale est bornée à 95 s, même si le service demande d'attendre plus longtemps. Haiku 5.5 réfléchit avant de répondre : cette réflexion est renvoyée intacte au tour suivant de la boucle, jamais montrée, et jamais rejouée d'un message à l'autre.

**Coût.** Chaque appel au modèle est noté au journal avec ses tokens et son coût (0,10 $ par million de tokens en entrée, 0,50 $ en sortie ; le tarif long au-delà de 100 000 tokens en entrée). Les plafonds se lisent dans le journal. Toutes les écritures du chat au journal sont obligatoires : sans trace du coût, les plafonds ne seraient plus tenus.

**Page « Coûts ».** Le back lit le journal avec son propre compte, qui a déjà le droit de le lire. Ce n'est pas une entorse à la porte unique : elle protège les créneaux et les réservations, pas le journal. La base additionne les appels jour par jour (`GROUP BY`) ; `AT TIME ZONE` range chaque appel dans son jour de Bruxelles, même s'il est déjà le lendemain en UTC. Le coût d'aujourd'hui vient de `coutDuJourDesMembres`, la fonction même que le plafond utilise : la page ne peut pas afficher un autre chiffre que celui qui arrête le bot. Le tableau, lui, compte aussi les appels du responsable.

**Une seule connexion au serveur d'outils, une identité par appel.** Le SDK MCP lit le jeton au moment d'envoyer chaque requête. Chaque appel range le sien dans un `AsyncLocalStorage`, un outil de Node qui garde une valeur propre à un appel et à tout ce qu'il déclenche. Vingt appels simultanés de personnes différentes gardent chacun leur identité : un test le vérifie.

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

230 tests, sans appel au vrai modèle : un faux modèle joue Claude, y compris un Claude malveillant. Le serveur d'outils est le vrai, lancé dans les tests. Docker Desktop doit être lancé : ils utilisent la même base de test que le serveur d'outils (`127.0.0.1:55432`), et le même Mailpit de test pour les e-mails envoyés après un clic.

Pour vérifier que les tests servent vraiment, des protections ont été retirées une par une. À chaque fois, au moins un test a échoué :

- données de démonstration (5) : gestionnaire de connexion perdue, variante argon2id, refus d'une empreinte illisible, blocage levé à la relance, adresse comparée sans tenir compte des majuscules ;
- connexion et sessions (13) : cookie lisible ou envoyé depuis un autre site, cookie stocké en clair, expiration ignorée, déconnexion ignorée, blocage ignoré, compteur gardé après le blocage, compteur non remis à zéro après une réussite, compteur qui ne compte pas, origine non vérifiée, en-tête `Origin` absent accepté, ancienne session gardée, en-tête `X-Powered-By`, adresse et mot de passe écrits au journal ;
- chat et agent (23) : profil non vérifié, paramètres non validés, `reserver` retiré au responsable, origine « confirmation » depuis le chat, plafond des appels d'outils retiré ou décalé de un, coût non vérifié dans la boucle, coût non journalisé, réflexion non renvoyée, cartes perdues, 21e message accepté, limite de messages pour le responsable, responsable compté ou arrêté par le plafond du jour, plafond de conversation ignoré, jour compté en UTC, balises non neutralisées, historique non coupé ou commençant par une réponse, une tentative de trop vers Claude, attente totale non bornée, jeton partagé entre appels simultanés, connexion ratée jamais rouverte ;
- bouton « Confirmer » (22) : action d'un autre membre ou d'une ancienne conversation acceptée, délai ignoré ou 10 minutes pile acceptées, empreinte non vérifiée ou calculée sans la clé secrète, clés non triées, changement de statut non atomique, action non prise avant l'appel, origine « chat » au clic, liste blanche non revérifiée, outil sans bouton accepté, action non remise en attente après une panne, refus non noté, « Annuler » sans changer le statut, première vérification gardée au lieu de la dernière, action créée malgré une réponse impossible, refus qui efface la proposition, ancienne action non fermée, texte du clic absent de l'historique, réponses du bot non réunies, délai de 100 minutes ;
- résultat du clic dans l'historique (6) : remis du côté du bot, sans balise, balise non neutralisée, tours du même côté jamais réunis, réunion oubliée après des résultats d'outils, consigne du clic retirée ;
- un message à la fois (5) : garde retirée, membre libéré seulement en cas de succès, membre jamais libéré, garde par conversation au lieu du membre, garde pour tout le monde ;
- réservations dans le chat (5) : paramètres du modèle gardés au lieu de la liste précise, `membreViseId` laissé au membre, bouton limité à `reserver`, texte de refus répété, vérification refusée qui remplace la proposition ;
- lectures du responsable (1) : `liste_membres` présenté au modèle d'un membre ;
- créneaux du responsable (2) : `annuler_creneau` permis au membre, `annuler_creneau` retiré des outils qui passent par le bouton ;
- page « Mes réservations » (2) : origine « chat » au lieu de « page », paramètres de l'adresse transmis au serveur d'outils ;
- page d'administration (5) : garde du responsable qui laisse passer un membre, origine « chat » au lieu de « page », paramètre en trop transmis, refus du serveur d'outils rendu comme une panne, numéro de créneau lu sans vérifier qu'il ne contient que des chiffres ;
- page « Coûts » (9) : toutes les lignes du journal comptées au lieu des seuls appels au modèle, jours rangés en UTC, limite de la période décalée de un, période à l'envers acceptée, coût du jour qui compte le responsable, garde du responsable retirée, jours vides absents, tokens en sortie oubliés dans le total, plafond écrit en dur.
- réglages (1) : délai d'un appel au serveur d'outils plus court que le pire envoi d'un e-mail ;
- relecture du 15 décembre, SPEC 1.37 (16) : origine « page » dans le chat, origine « chat » au clic, écriture faite lue comme à confirmer, refus d'un créneau (« refuse ») mal lu, phrase « rien n'a été fait » oubliée, membre visé perdu, texte d'une réservation déjà annulée perdu, proposition tirée d'une écriture déjà faite, écritures jamais lues, proposition gardée quand le modèle n'a pas pu finir, cartes des créneaux oubliées, texte d'une action expirée, abandon déjà pris par un autre clic, membre absent du journal, raison d'un clic invalide absente du journal, coût arrondi à trois décimales.

Le test « le modèle est celui de la SPEC » est sauté quand `SPEC.md` manque : sur une copie neuve du dépôt et dans le conteneur des tests, car la SPEC reste sur le poste de l'auteur, hors de Git.

Limites connues :

- Après 5 échecs, le message « compte bloqué » révèle que l'adresse a un compte. C'est un choix : la personne bloquée doit comprendre pourquoi elle ne peut plus entrer.
- La garde « un message à la fois » vit dans la mémoire du back. Avec plusieurs back en parallèle, il faudrait un verrou en base. Dans Docker, un seul back tourne.
- Une action expirée garde le statut « en attente » en base jusqu'au clic suivant ou à la proposition suivante, qui la passent en « expirée ». Aucune tâche ne la ferme à l'heure dite : le résultat pour la personne est le même.
- Un appel au modèle commencé sous un plafond va jusqu'au bout : le total peut dépasser le plafond du coût d'un appel (moins d'un millième de dollar avec Haiku).
- Le comportement du vrai modèle (ton, refus des questions hors sujet, résistance à l'injection) n'est pas vérifié par ces tests : le jeu de tests de référence prévu pour cela n'a pas été construit (développement arrêté à l'étape 2). Un essai à la main du 10 décembre 2026 (4 messages et un clic, 6 appels au modèle, environ 24 000 tokens en entrée, 0,003 $) a donné des réponses correctes : créneaux et météo repris du serveur, niveau professionnel écarté, avertissement des 24 h, poème refusé.
- Sous Windows, le processus qui exécute les tests s'arrête parfois brutalement (code 3221226505, un plantage de Node lui-même). Cela arrive sur un fichier différent à chaque fois, dans le back comme dans le serveur d'outils. Aucun test n'échoue : relancer la série suffit. Le plantage semble lié aux nombreuses connexions vers la base de test, pas au code de Créno : dans le conteneur Linux (`docker compose --profile test run --rm --build tests`), 10 lancements complets n'ont donné aucun arrêt. Détails des essais : README du serveur d'outils, « Tests ».

## Commandes (PowerShell, depuis la racine du dépôt)

```powershell
npm run build                    # compile tout
npm run test -w @creno/back      # tests du back (démarre la base de test)
docker compose --profile test run --rm --build tests  # tests du serveur d'outils et du back, dans Linux
npm run typecheck -w @creno/back # vérification des types
```

Ajouter les comptes puis les créneaux de démonstration dans la base de Docker, une fois le projet lancé :

```powershell
docker compose run --rm demo-comptes
docker compose run --rm demo-creneaux
```

Repartir d'une base de démonstration vide, par exemple avant la présentation. Attention : `down -v` efface toute la base de Docker (réservations, messages, journal et coûts), sans retour possible. La base de test n'est pas touchée : ses données sont en mémoire, pas dans un volume.

```powershell
docker compose down -v                   # arrête tout et efface la base de Docker
docker compose up -d                     # relance ; les migrations recréent la base
docker compose run --rm demo-comptes
docker compose run --rm demo-creneaux
```

Les mêmes données sur la base de test, pour un essai sans Docker. La base de test doit tourner (elle reste démarrée après `npm test`). Attention : les tests suivants la recréent, et ces données disparaissent.

```powershell
$env:DB_HOST='127.0.0.1'; $env:DB_PORT='55432'; $env:DB_NAME='creno_test'
npm run demo
```

Ne lance pas `npm run demo` avec `DB_HOST` réglé sur ton poste sans `DB_PORT` : le port par défaut, 5432, est celui d'un autre conteneur, sans lien avec ce projet.

Le script des comptes lit `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_BACK_PASSWORD` et `DEMO_PASSWORD`.

Le serveur du back (`npm run start -w @creno/back`, après la compilation) est lancé par son conteneur, `back`. Il lit `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_BACK_PASSWORD`, `ANTHROPIC_API_KEY`, `TOKEN_SECRET` (le même que le serveur d'outils), `TOOLS_URL` (par défaut `http://127.0.0.1:3100/mcp`), `BACK_PORT` (par défaut 3200), `BACK_BIND_HOST` (par défaut `127.0.0.1`) et `FRONT_ORIGIN` (par défaut `http://localhost:8080`). Les valeurs de la clé d'API, du secret et du mot de passe sont masquées partout où elles apparaîtraient dans le journal.
