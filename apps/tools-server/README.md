# @creno/tools-server

Le serveur d'outils de Créno : la **seule porte** vers les créneaux et les réservations (`SPEC.md`, « Architecture » et « Structure des fichiers »). Le back passe par lui, pour le chat comme pour les pages.

Il a trois entrées :

1. `src/server.ts` : le serveur MCP, en HTTP Streamable. Onze outils (`lister_creneaux`, `reserver`, `mes_reservations`, `annuler_reservation`, `modifier_reservation`, et pour le responsable `lister_lieux`, `liste_membres`, `liste_inscrits`, `ajouter_creneau`, `modifier_creneau`, `annuler_creneau`) ;
2. `src/migrate.ts` : applique les migrations de la base, puis s'arrête ;
3. `src/demo.ts` : ajoute les créneaux de démonstration, puis s'arrête.

Non construits (développement arrêté à l'étape 2, décision du 15 décembre 2026) : le planificateur et l'e-mail 24 h avant la séance (étape 4), l'outil `chercher_documents` (étape 3), le remplacement d'une séance par une séance en salle (étape 6).

## Contenu actuel

| Fichier | Rôle |
|---|---|
| `src/config/settings.ts` | Réglages métier : seuils météo, horizon de 7 jours, délai de 24 h, mémoire météo, limites d'Open-Meteo, période de `lister_creneaux`, durée du jeton, expéditeur et essais des e-mails, semaines de démonstration |
| `src/rules/` | Les règles métier, et nulle part ailleurs : places restantes, niveau minimum, chevauchement, séance commencée, délai de 24 h, annulation permise ou non, créneau du responsable, verdict météo |
| `src/weather/open-meteo.ts` | Appel à Open-Meteo : adresse construite par le code, délai maximal, nombre d'appels limité, réponse vérifiée |
| `src/weather/memoire.ts` | Mémoire courte : une prévision gardée 30 minutes par coordonnées |
| `src/migrate.ts` | Programme de migration : applique les fichiers de `database/migrations` pas encore appliqués, un par transaction, puis règle les deux comptes (droits limités, mots de passe de `.env`) |
| `src/config/env.ts` | Lit et vérifie les variables d'environnement. Une erreur cite le nom des variables, jamais leur valeur |
| `Dockerfile` | Image du serveur d'outils, sans droits d'administrateur. Sert aussi aux conteneurs `migrations` et `demo-creneaux` ; son étape `tests` sert au conteneur des tests dans Linux |
| `src/server.ts` | Application HTTP : `/sante` pour Docker, `/mcp` protégée par le jeton ; un serveur MCP neuf par requête, construit pour l'identité du jeton |
| `src/security/identite.ts` | Vérifie le jeton signé (avec `server-kit`) avant toute requête MCP ; refus 401 et ligne au journal |
| `src/tools/lister-creneaux.ts` | Outil `lister_creneaux` : créneaux non commencés de la période, places restantes, météo ; annulés visibles du responsable seulement |
| `src/tools/reserver.ts` | Outil `reserver`, pour un membre ou le responsable (pour lui-même) : vérification à blanc, ou écriture si l'origine est `confirmation`, toutes les règles revérifiées dans une transaction |
| `src/tools/commun.ts` | Commun aux outils : dépendances, forme des réponses, vérification du profil (et du responsable, d'après le jeton puis la base), personne qui agit et membre visé par le responsable, description d'une ou plusieurs séances, préparation d'un créneau du responsable (jour et heures de Bruxelles convertis par le code, règles d'un créneau prévu), erreurs techniques journalisées |
| `src/tools/mes-reservations.ts` | Outil `mes_reservations` : réservations actives dont la séance n'est pas terminée (une séance en cours reste jusqu'à sa fin, non annulable), pour la personne ou, pour le responsable, pour un membre ; pour chacune, annulable ou non. Sert au chat et à la page « Mes réservations » |
| `src/tools/annuler-reservation.ts` | Outil `annuler_reservation` : une, plusieurs ou toutes les réservations à venir ; vérification à blanc, ou écriture si l'origine est `confirmation`, règles revérifiées dans une transaction |
| `src/tools/modifier-reservation.ts` | Outil `modifier_reservation` : remplace une réservation par une autre séance ; après le clic, nouvelle réservation et annulation de l'ancienne dans une seule transaction |
| `src/tools/lister-lieux.ts` | Outil `lister_lieux`, réservé au responsable : les 7 lieux, avec leur numéro, pour placer un créneau |
| `src/tools/liste-membres.ts` | Outil `liste_membres`, réservé au responsable : numéro, nom et niveau des membres, jamais l'e-mail |
| `src/tools/liste-inscrits.ts` | Outil `liste_inscrits`, réservé au responsable : numéro, nom et niveau des inscrits d'un créneau (réservations actives) |
| `src/tools/ajouter-creneau.ts` | Outil `ajouter_creneau`, réservé au responsable : jour et heures de Bruxelles convertis par le code, règles d'un créneau prévu, écriture après le clic. |
| `src/tools/modifier-creneau.ts` | Outil `modifier_creneau`, réservé au responsable : seulement ce qui change ; réservations gardées, avertissement pour les inscrits rendus non conformes ; après le clic, écriture sous le verrou du créneau, puis e-mail à chaque inscrit |
| `src/tools/annuler-creneau.ts` | Outil `annuler_creneau`, réservé au responsable : créneau et réservations actives passés en « annulé » dans une transaction, puis e-mail à chaque inscrit |
| `src/rules/creneau.ts` | Règles d'un créneau du responsable : sortie en falaise, fin après le début, début à venir, places au moins égales aux réservations ; créneau ouvert et pas commencé ; inscrits rendus non conformes |
| `src/rules/reservation.ts` | Règles de réservation d'un créneau, dans l'ordre de la SPEC, partagées par `reserver` et `modifier_reservation` |
| `src/mail/modeles.ts` | Modèles des e-mails, en tutoiement : réservation, modification, annulation, avis au membre quand le responsable annule pour lui, avis aux inscrits d'un créneau modifié (seulement ce qui change) ou annulé |
| `src/mail/envoyer.ts` | Envoi au membre, ou à chaque inscrit en parallèle, après une écriture validée : adresse lue en base, échec journalisé sans l'adresse, message à la personne (ou nom des inscrits non prévenus) si l'e-mail ne part pas |
| `src/rules/annulation.ts` | Règles d'annulation : séance commencée, 24 h pour un membre, jamais pour le responsable, inscription d'office annulable jusqu'au début ; et, pour `annuler_reservation`, le tri des réservations demandées (annulées, mises à part, ou refus) |
| `src/rules/modification.ts` | Règle de la modification d'une réservation : l'ancienne suit la règle d'annulation, la nouvelle séance celles de la réservation, sans compter l'ancienne comme un chevauchement |
| `src/db/pool.ts`, `src/db/requetes.ts` | Connexion avec le compte `creno_tools` et requêtes écrites à l'avance, toutes paramétrées |
| `src/weather/meteo-seances.ts` | Météo de plusieurs séances : une demande par lieu, en parallèle, puis le verdict de chaque séance |
| `src/demo/plan-demo.ts` | Plan des créneaux de démonstration : semaine type sur 4 semaines, séance de dernière minute, atelier de 2 places. Fonction pure |
| `src/demo/creneaux-demo.ts` | Ajoute les créneaux absents du plan, puis fait réserver l'atelier par les deux figurants, avec l'outil `reserver` |
| `src/demo.ts` | Entrée du script des créneaux de démonstration |
| `tests/base-de-test.ts` | Outils des tests : connexions avec chacun des trois comptes, remise à zéro de la base de test |
| `tests/preparation-globale.ts` | Lancée avant tous les tests : démarre la base de test et le Mailpit de test (sauf dans le conteneur des tests), et remet la base à zéro |
| `tests/boite-mail.ts` | Lecture de la boîte du Mailpit de test par son API : les tests vérifient chaque e-mail réellement reçu |
| `src/mail/modeles.test.ts` | Texte exact de chaque e-mail, en tutoiement |
| `src/mail/envoyer.test.ts` | Les e-mails reçus par Mailpit après chaque écriture ; aucun e-mail sans écriture ; serveur d'e-mails en panne |
| `tests/security/droits-base.test.ts` | Tests de sécurité sur la vraie base : droits de chaque compte, aucune suppression, journal en ajout seul |
| `src/migrate.test.ts` | Tests du programme de migration : ordre, pas de double application, annulation d'un fichier en échec |
| `tests/fixtures/` | Données des tests : réglages figés, météo simulée |
| `tests/security/horloge-unique.test.ts` | Vérifie qu'aucun fichier serveur ne lit l'heure ailleurs que dans l'horloge de `server-kit` |
| `tests/tutoiement.test.ts` | Vérifie que les textes des outils, des règles et des e-mails tutoient, comme le bot : aucun « vous », « votre » ni « vos » hors commentaires |
| `tests/manuel/open-meteo-reel.test.ts` | Appel réel à Open-Meteo, lancé à part (il demande Internet) |
| `tests/donnees-de-test.ts` | Quatre personnes et onze créneaux autour d'un instant fixe (samedi 12 décembre 2026, 9 h), un par cas de la SPEC |
| `tests/demo-creneaux.test.ts` | Le script des créneaux sur la vraie base : plan entier, atelier complet, relance sans doublon |
| `tests/security/connexion-perdue.test.ts` | Une connexion coupée par la base ne fait pas tomber le serveur et n'affiche jamais le mot de passe |
| `tests/security/serveur-mcp.test.ts` | Le serveur en vrai HTTP face à un modèle malveillant : sans jeton, faux jeton, jeton expiré, identité ou destinataire d'e-mail glissés dans les paramètres, mauvais profil, réservations d'un autre membre lues ou annulées |
| `tests/security/docker.test.ts` | Configuration Docker, lue sans les valeurs de `.env` : seuls 8080, 8025, 55432, 51025 et 58025 ouverts, sur 127.0.0.1 ; ordre de démarrage ; secrets venus de `.env` ; versions figées ; programmes sans droits d'administrateur ; réseau à part pour le conteneur des tests |

## Choix à retenir

**Règles pures.** Les fichiers de `src/rules` ne lisent ni la base, ni le réseau, ni l'horloge : ils reçoivent tout en paramètres, dont l'instant présent. L'outil lit l'heure une seule fois, et toutes les règles d'une même demande jugent donc le même instant.

**Limites comprises ou non.** Deux séances qui se touchent ne se chevauchent pas. À exactement 24 h du début, on n'est pas « à moins de 24 h ». Pour la météo, la pluie doit rester strictement sous sa limite (« moins de 0,1 mm ») ; 5 °C, 28 °C, 80 % et 30 km/h sont permis (« au maximum »).

**Heures de la météo.** Open-Meteo donne la pluie d'une heure T comme la somme de l'heure qui **précède** T. Pour une séance de 10 h à 12 h, la pluie pendant la séance se lit donc aux valeurs de 11 h et 12 h. Les heures sont demandées en temps universel : pas d'erreur au changement d'heure.

**Pas de devinette.** Open-Meteo injoignable, réponse de forme inattendue ou valeur manquante : le verdict est « météo inconnue ». Un échec n'est pas gardé en mémoire : la demande suivante réessaie.

**Identité.** Le jeton est vérifié avant que la requête n'atteigne le SDK MCP. On n'utilise pas la protection par jeton du SDK : elle contrôle l'expiration avec l'heure du système, que les tests ne peuvent pas figer. Chaque requête reçoit ensuite un serveur MCP neuf, construit pour l'identité du jeton : les outils la reçoivent de là. Leurs paramètres refusent toute clé inattendue, donc un `membreId` glissé par le modèle fait échouer l'appel.

**Écrire seulement après le clic.** Les six outils qui écrivent (`reserver`, `annuler_reservation`, `modifier_reservation`, `ajouter_creneau`, `modifier_creneau`, `annuler_creneau`) n'écrivent qu'avec un jeton d'origine `confirmation`, que seule la route du bouton « Confirmer » signe. Depuis le chat ou une page, chacun vérifie à blanc et rend un résumé écrit par le code.

**Clics simultanés.** L'écriture se fait dans une transaction : on verrouille d'abord le membre, puis le créneau, puis on relit tout avant d'écrire. Deux membres sur la dernière place, ou un membre qui confirme deux séances qui se chevauchent, passent l'un après l'autre : le second voit le premier. Le verrou du créneau est pris dans une requête à part, avant la lecture : relue dans la même requête que l'attente, la base pourrait compter les places sur une photo prise avant la première réservation.

**Annuler : une, plusieurs ou toutes.** La personne choisit des réservations précises (leurs identifiants, donnés par `mes_reservations`) ou « toutes ». Celles qui ne peuvent plus être annulées sont citées dans les avertissements, et seules les autres le sont. Un identifiant qui n'est pas une réservation active du membre concerné fait tout refuser : c'est une erreur du modèle, ou une tentative de toucher à la réservation d'un autre. La requête d'écriture reprend aussi le membre dans sa condition : une réservation d'un autre n'est jamais touchée.

**Modifier : tout ou rien.** Modifier, c'est réserver la nouvelle séance puis annuler l'ancienne, dans une seule transaction : si l'une des deux écritures échoue, aucune n'est gardée et l'ancienne réservation reste active. La nouvelle séance suit exactement les règles de `reserver` (`rules/reservation.ts`), sauf un point : la séance remplacée ne compte pas comme un chevauchement, puisqu'elle va être annulée. L'ancienne doit pouvoir être annulée (`rules/annulation.ts`). Les verrous sont pris dans le même ordre que `reserver` (la personne, puis le créneau) : deux demandes ne peuvent pas s'attendre l'une l'autre sans fin.

**Le membre visé.** `mes_reservations` et `annuler_reservation` acceptent `membreViseId`, pour le responsable seulement. La personne qui agit vient toujours du jeton. Un membre qui envoie ce paramètre est refusé, et le refus est écrit au journal : le refus se voit et se teste, alors qu'un paramètre ignoré en silence ferait croire au modèle qu'il montre les réservations d'un autre.

**« Réservation prise à moins de 24 h ».** Cette règle de la SPEC ne demande pas de calcul à part : une réservation prise moins de 24 h avant le début reste, ensuite, à moins de 24 h du début. La règle « au plus tard 24 h avant » la couvre déjà.

**Heures pour le modèle.** Les dates rendues au modèle sont en heure de Bruxelles avec leur décalage (`2026-12-13T10:00:00+01:00`) : il n'a aucune conversion à faire, donc aucune à rater.

**Créneaux de démonstration.** Le script écrit avec le compte `creno_tools` et les requêtes de ce serveur : la porte unique est respectée. À la relance, il n'ajoute que les créneaux absents (même début, même lieu, même titre) ; rien n'est supprimé. Les figurants réservent par l'outil `reserver`, avec l'origine `confirmation` : un créneau de démonstration ne peut pas enfreindre les règles. La séance de dernière minute a lieu ce soir à 18:00 ; lancé à 18:00 ou plus tard, le lendemain à 17:00 (lancé à 18:00 pile, « demain à 18:00 » tomberait à 24 h exactement).

**E-mails après l'écriture.** Après le clic, `reserver`, `modifier_reservation` et `annuler_reservation` envoient un e-mail au membre concerné : sa confirmation, ou l'avis quand le responsable a annulé pour lui (le responsable n'en reçoit pas). `modifier_creneau` et `annuler_creneau` envoient un avis à chaque inscrit, tous en même temps. L'adresse est lue en base au moment d'envoyer : aucun paramètre d'outil ne peut la choisir, et un test vérifie qu'aucun outil n'accepte d'adresse ni de destinataire. L'e-mail part après la validation de la transaction, jamais avant : il ne peut pas annoncer une écriture défaite. S'il ne part pas après trois essais, l'écriture reste faite, l'échec va au journal (sans l'adresse) et la personne lit sous le résultat : « Problème technique : l'e-mail de confirmation n'a pas pu être envoyé, mais ta réservation est bien enregistrée dans tes séances. » Pour un créneau, le responsable lit le nom des inscrits non prévenus. Le script de démonstration n'envoie rien (`SANS_COURRIER`) ; ensuite, les figurants reçoivent leurs e-mails comme tout membre.

**Connexion perdue.** Une connexion au repos peut tomber (base redémarrée). Sans gestionnaire, Node.js arrêterait le serveur et afficherait l'objet de connexion entier, mot de passe compris. Le groupe de connexions affiche seulement le message, puis se reconnecte.

**Réglages figés dans les tests.** Les tests des règles reçoivent un jeu de réglages fixe (`tests/fixtures/reglages.ts`). Un test vérifie que ce jeu et `settings.ts` disent la même chose.

## Base de test

Les tests utilisent une base à part : le conteneur `postgres-test` de `docker-compose.yml`, base `creno_test`, sur `127.0.0.1:55432`. Leurs e-mails partent vers un Mailpit à part, `mailpit-test` : envoi sur `127.0.0.1:51025`, API sur `127.0.0.1:58025`. Les tests vident sa boîte avant chaque test, puis lisent chaque e-mail reçu. Tu peux aussi les voir dans ton navigateur, à l'adresse `http://localhost:58025`, pendant que le conteneur tourne.

- Il n'est lancé que par les tests (profil `test`), jamais par la commande de lancement du projet.
- Il n'est joignable que depuis ton poste. Les ports 3000 et 5432 du poste ne sont pas touchés.
- Ses données vivent en mémoire : elles disparaissent à l'arrêt du conteneur.
- Le mot de passe administrateur et ceux des deux comptes viennent de ton `.env`.
- Garde-fou : le code des tests refuse de remettre à zéro une base dont le nom ne finit pas par `_test`.

`vitest.config.ts` impose l'adresse, le port et le nom de la base de test : les tests ne peuvent pas viser une autre base par erreur.

### Les mêmes tests dans Linux

Le conteneur `tests` (profil `test`) lance les tests du serveur d'outils puis ceux du back dans Linux, face à la même base de test :

```powershell
docker compose --profile test run --rm --build tests
```

- Son image vient de l'étape `tests` du `Dockerfile`. Cette étape est placée avant l'étape finale : l'image construite par défaut reste celle du serveur d'outils.
- Il n'ouvre aucun port et tourne avec le compte `node`, sans droits d'administrateur.
- Il est seul avec `postgres-test` sur le réseau `tests`. Il connaît le mot de passe administrateur (pour remettre la base de test à zéro), mais ne peut pas joindre la base de l'application.
- Il joint la base sur `postgres-test:5432`. La variable `CRENO_TESTS_DANS_DOCKER=1` le signale à `vitest.config.ts` et à `tests/preparation-globale.ts`, qui ne lance alors pas `docker compose`.
- `tests/security/docker.test.ts` n'y tourne pas : il appelle la commande `docker`, absente du conteneur. Il tourne sur le poste.
- Ne lance pas les tests sur le poste et dans le conteneur en même temps : ils remettent à zéro la même base.

## Tests

365 tests, sans appel au modèle ni à Internet (352 dans le conteneur Linux, où `docker.test.ts` ne tourne pas). **Docker Desktop doit être lancé** : les tests démarrent eux-mêmes les conteneurs de la base de test et du Mailpit de test.

Pour vérifier que les tests de droits servent vraiment, cinq droits interdits ont été ajoutés un par un à `002_comptes_et_droits.sql` (lire toute la table des membres, supprimer des réservations, accès du back aux réservations, modification du journal, création de bases). À chaque fois, au moins un test a échoué.

Même vérification pour les règles et la météo : onze protections retirées une par une (séances qui se touchent, pluie à 0,1 mm, arrondi de la pluie sur 24 h, fenêtre de 24 h, valeur manquante, niveau exact, début exact, refus 4xx, délai maximal, échec gardé en mémoire, lecture de `Date.now()`). À chaque fois, au moins un test a échoué.

Pour les outils et le serveur MCP, dix protections retirées une par une : paramètres non stricts, écriture depuis une page, verrou du créneau, verrou du membre, créneaux annulés montrés au membre, séances commencées listées, profil non vérifié, chevauchement ignoré, jeton non vérifié, annulés montrés à tous. À chaque fois, au moins un test a échoué.

Pour la réservation du responsable (SPEC 1.18), deux protections retirées une par une : exception de niveau du responsable, profil du jeton comparé à celui de la base. À chaque fois, au moins un test a échoué.

Pour la configuration Docker, six erreurs introduites une par une : port du back ouvert, front ouvert au réseau, secret écrit en dur, back lancé en administrateur, `.env` copié dans les images, image en version « latest ». À chaque fois, au moins un test a échoué.

Pour les e-mails (SPEC 1.25), six erreurs introduites une par une : échec d'envoi non signalé à la personne, panne imprévue non rattrapée, adresse écrite au journal, e-mail en vouvoiement, avis au membre remplacé par une simple confirmation, adresse d'un message d'erreur non masquée. À chaque fois, au moins un test a échoué.

Pour les lectures du responsable (SPEC 1.27), cinq erreurs introduites une par une : profil membre permis, profil de la base non relu, responsable compté parmi les membres, réservations annulées comptées parmi les inscrits (la cinquième, côté back : `liste_membres` présenté au modèle d'un membre). Et pour le tutoiement, un « vous » remis dans un refus. À chaque fois, au moins un test a échoué.

Pour les écritures des créneaux (SPEC 1.28), sept erreurs introduites une par une : profil non vérifié dans `ajouter_creneau`, sortie permise hors falaise, réservations actives ignorées pour les places, réservations laissées actives avec le créneau annulé, nom des inscrits non prévenus jamais montré, décalage d'hiver gardé en été, décision non revérifiée au clic. À chaque fois, au moins un test a échoué.

Pour la séance en cours (SPEC 1.29), deux erreurs : séances commencées encore écartées, séance gardée à l'heure exacte de sa fin. Chacune a fait échouer au moins un test.

Pour le conteneur des tests (SPEC 1.24), sept erreurs introduites une par une : conteneur des tests sur le réseau par défaut, base de l'application sur le réseau des tests, conteneur des tests sans profil, sans attente de la base, sans `target`, étape `tests` placée en dernier dans le `Dockerfile`, mot de passe écrit en dur. À chaque fois, un test a échoué.

Pour les données de démonstration, sept protections retirées une par une : gestionnaire de connexion perdue, séance de dernière minute à 18:00 le lendemain, séances passées gardées, falaise unique, relance sans contrôle de doublon, figurants sans clic, décalage horaire d'hiver figé. À chaque fois, au moins un test a échoué.

Pour les corrections du 15 décembre (SPEC 1.35), quatre erreurs introduites une par une : responsable tenu par les 24 h, séances commencées gardées dans « toutes », ancienne séance comptée comme un chevauchement dans une modification, refus d'une fin passée qui parle d'une date de début absente. Les décisions d'annulation et de modification vivent maintenant dans `src/rules`, testées sans base. Deux tests renforcés ensuite (SPEC 1.36) : l'horizon des prévisions du jeu fixe est comparé à `settings.ts`, et le test de l'horloge échoue sur un dossier mal nommé au lieu de l'ignorer ; une erreur introduite dans chacun a été repérée.

Pour la relecture du 15 décembre (SPEC 1.37), onze erreurs introduites une par une : une seule séance listée comme plusieurs, retour à la ligne inversé dans le résumé d'une annulation, personne du jeton non relue par `reserver`, réservations actives oubliées par `modifier_reservation`, modification d'un créneau manquée sans erreur, heure de 30 minutes, minute de 6 secondes, variables d'environnement invalides acceptées, météo jamais gardée, destinataire d'un e-mail remplacé (dans l'outil, puis dans `courrier.ts`). À chaque fois, au moins un test a échoué. Le test de `src/config/env.ts` a été écrit à cette occasion : avant, rien ne vérifiait les variables du serveur d'outils.

Limite : les tests des clics simultanés dépendent de l'ordre réel des requêtes. Sans le verrou du membre, la série a échoué à chacun des trois essais ; un test de concurrence qui passe ne prouve pourtant pas l'absence de toute course.

Limite : sous Windows, le processus des tests s'arrête parfois brutalement (code 3221226505), à un endroit différent à chaque fois. Aucun test n'échoue : relancer la série suffit. Essais du 14 décembre 2026 : jamais sans la base (30 lancements des tests purs), parfois avec (environ 1 lancement sur 8 d'un seul fichier) ; un petit script Node.js qui ouvre et ferme des connexions en boucle, sans Vitest ni code de Créno, s'est aussi arrêté 2 fois sur 21. Dans le conteneur Linux, 10 lancements complets (serveur d'outils et back), aucun arrêt. Cause probable : le relais réseau de Docker Desktop vers `127.0.0.1:55432`, ou Node.js sous Windows ; pas le code de Créno. Dix lancements ne sont pas une preuve : c'est un indice fort.

Limite : le droit de créer des bases est retiré deux fois (dans `002_comptes_et_droits.sql` et à chaque démarrage par `migrate.ts`). Pour qu'un test échoue, il faut retirer les deux protections.

## Commandes (PowerShell, depuis la racine du dépôt)

```powershell
npm install                                              # une seule fois
npm run build -w @creno/shared -w @creno/server-kit      # le serveur d'outils importe les paquets compilés
npm run test -w @creno/tools-server                      # tests (démarre la base de test)
docker compose --profile test run --rm --build tests     # les tests du serveur d'outils et du back, dans Linux
npm run test:meteo-reelle -w @creno/tools-server         # appel réel à Open-Meteo (Internet requis)
npm run typecheck -w @creno/tools-server                 # vérification des types, tests compris
npm run demo:creneaux -w @creno/tools-server             # créneaux de démonstration (variables DB_* à régler, voir plus bas ; dans Docker : docker compose run --rm demo-creneaux)
npm run build -w @creno/tools-server                     # compile vers apps/tools-server/dist
docker compose --profile test down                       # arrête la base de test (ses données disparaissent)
```

Pour lire la base de test à la main, avec le compte administrateur (aucun mot de passe demandé : la connexion se fait de l'intérieur du conteneur) :

```powershell
docker compose --profile test exec postgres-test psql -U postgres -d creno_test
```

Exemples dans `psql` : `\dt` liste les tables, `\dp` montre les droits, `SELECT * FROM lieux;` affiche les lieux, `\q` pour sortir.

Le programme de migration est lancé par le conteneur `migrations` de `docker-compose.yml`. Il lit `DB_HOST`, `DB_PORT`, `DB_NAME`, `POSTGRES_USER` (par défaut `postgres`), `POSTGRES_PASSWORD`, `DB_BACK_PASSWORD` et `DB_TOOLS_PASSWORD`.

Le script des créneaux de démonstration lit `DB_HOST`, `DB_PORT`, `DB_NAME` et `DB_TOOLS_PASSWORD`. Dans Docker, le conteneur `demo-creneaux` les règle. Hors de Docker, il faut les régler à la main (`$env:DB_HOST=…`) avant `npm run demo:creneaux`.

Le serveur MCP (`npm run start -w @creno/tools-server`, après la compilation) est lancé par le conteneur `tools-server`. Il lit `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_TOOLS_PASSWORD`, `TOKEN_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `TOOLS_PORT` (par défaut 3100) et `TOOLS_BIND_HOST` (par défaut `127.0.0.1` ; `0.0.0.0` dans son conteneur). Il n'est jamais exposé sur le poste.
