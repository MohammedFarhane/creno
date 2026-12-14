# SPEC — Créno, le chatbot de réservation du VerticalSquad Club

Version : 1.31 · Date : 14 décembre 2026 · Statut : validée · Mode : complet

Correspondance avec la grille d'origine : les rubriques 1 à 8 reprennent les topos validés en conversation.

Légende : ❓ à préciser · ⚠️ point d'attention

---

## Type d'agent

- **Un seul agent** : un assistant conversationnel avec outils (étapes 1 et 2), qui répond aussi à partir de documents, en RAG (étape 3).
- **Le planificateur** (étape 4) n'est pas un agent : c'est du code sans IA, aux étapes fixes.
- **Pas de multi-agents** : aucune étape ne demande des permissions séparées ni une vérification indépendante.

## 1. Objectif et vue d'ensemble

- **Créno** est le nom du projet et de l'application : un chatbot de réservation de séances pour un club d'escalade fictif, le **VerticalSquad Club**.
- Projet de formation, données fictives, tout est à construire. Échéance : vers le 23 décembre 2026.
- **Membre** (connecté, reconnu par son nom) : consulte les créneaux, réserve, modifie et annule ses propres réservations, uniquement par le chat.
- **Page du membre** : ses réservations actives et son niveau en lecture seule ; changement de son mot de passe.
- **Responsable** (un seul compte pour le moment) :
  - ajoute, modifie et annule les créneaux, par le chat ou par la page d'administration ;
  - réserve, modifie et annule ses propres réservations, par le chat ;
  - annule une, plusieurs ou toutes les réservations à venir d'un membre, par le chat ;
  - ajoute les membres et fixe leur niveau, par la page d'administration uniquement.
- **Météo** : le bot tient compte des prévisions Open-Meteo pour les séances en extérieur.
- **Documents du club** (étape 3) : le bot répond aux questions sur le règlement intérieur, les consignes de sécurité et les fiches des sites, en citant ses sources.

Vocabulaire :
- **Créneau** : une séance proposée par le club, ajoutée par le responsable.
- **Réservation** : l'inscription d'un membre à un créneau.
- **Site** : une adresse. **Espace** : salle, mur extérieur ou falaise. Un site peut avoir deux espaces.

## 2. Déclencheur

- **Étapes 1 à 3** : un message écrit dans le chat par une personne connectée.
- **Étape 4** : un planificateur qui se réveille chaque heure et traite les séances qui commencent 24 h plus tard.
- **Évaluation** : un script de tests rejouable (jeu de tests de référence).

## 3. Entrées

- **Message** : texte libre en français, 1 000 caractères au maximum.
- **Météo** : prévisions Open-Meteo pour les coordonnées du site, sur les heures de la séance.
- **Documents du club** (étape 3), fictifs, dans `documents-club/` :

| Fichier | Rôle |
|---|---|
| `reglement-interieur.pdf` | indexé après extraction et nettoyage (sections RI-1 à RI-14) |
| `consignes-securite.md` | indexé directement (CS-1 à CS-10) |
| `fiches-sites.md` | indexé directement (FS-0 à FS-5) |
| `reglement-interieur.md` | non indexé, rangé avec les fichiers de test du serveur d'outils ; référence pour tester l'extraction du PDF |

- **4 tables métier** :

| Table | Contenu |
|---|---|
| Membres | nom, e-mail, niveau, profil (membre ou responsable), mot de passe haché, jeton d'activation haché, expiration du jeton, échecs de connexion consécutifs, blocage jusqu'à |
| Lieux | site, espace (salle, mur extérieur, falaise), latitude, longitude |
| Créneaux | date, heure de début, heure de fin, type, titre, lieu, niveau requis, nombre de places, statut |

- Les horaires d'un créneau sont stockés en deux colonnes : début et fin, chacune une date et une heure avec fuseau (`timestamptz`). Les calculs de 24 h et de chevauchement restent justes au changement d'heure.
| Réservations | membre, créneau, statut, origine (réservée par le membre ou inscription d'office), date et heure de la réservation |

- ⚠️ Cinq tables techniques s'ajoutent aux 4 tables métier : sessions, journal, actions en attente, morceaux de documents, migrations appliquées. Elles sont décrites plus bas, dans « Tables techniques ».
- **Intérieur ou extérieur** se déduit de l'espace : salle = intérieur ; mur extérieur et falaise = extérieur.
- **Type de créneau** : cours, libre, sortie.
- **Niveaux** : débutant, intermédiaire, professionnel.
- **Statuts** : créneau ouvert, annulé, annulé pour météo ; réservation active, annulée, annulée pour météo.
- Pas de prix, pas de paiement.

### Lieux de démonstration (ajoutés à l'avance)

| Site | Espace | Type |
|---|---|---|
| Liège | salle | intérieur |
| Liège | mur extérieur | extérieur |
| Namur | salle | intérieur |
| Namur | mur extérieur | extérieur |
| Les Grands Malades | falaise | extérieur |
| Rochers de Beez | falaise | extérieur |
| Rochers de Freÿr | falaise | extérieur |

- Les falaises portent le nom de lieux réels : leurs vraies coordonnées donnent la vraie météo. Coordonnées relevées le 9 décembre 2026 (sources dans `database/migrations/003_lieux.sql`).
- ⚠️ Aucune source ne donne la position de la falaise des Rochers de Beez : le point retenu est celui du panneau d'escalade qui porte son nom (OpenStreetMap). L'écart n'a pas d'effet sur la météo, dont la grille est plus large.
- Liège et Namur sont des sites fictifs du club : leurs coordonnées sont celles de la commune. Les deux espaces d'un même site partagent les mêmes coordonnées.
- Le responsable choisit un lieu dans cette liste. Il n'ajoute pas de lieu.

### Comptes

- Quelques comptes de démonstration sont ajoutés à l'avance (membres de niveaux différents, un responsable).
  - Pour la démonstration : Léa Martin (intermédiaire), Tom Dubois (débutant), Zoé Lambert (professionnelle).
  - Deux figurants, qui remplissent la séance complète : Marc Petit (débutant), Sophie Renard (intermédiaire).
  - La responsable : Claire Dumont.
  - Adresses fictives en `@verticalsquad.example`. Le nom de domaine `.example` est réservé : il n'existe pas sur Internet.
- Leur mot de passe commun vient de la variable `DEMO_PASSWORD` de `.env`, jamais du code. Le README renvoie vers elle.
- Un script du back les ajoute, avec le compte de base de données du back, seul autorisé à écrire dans la table des membres. Le mot de passe est haché par la même fonction que celle de la connexion.
- Le script se relance par une commande. Un compte absent est ajouté. Un compte déjà présent reçoit le mot de passe actuel de `DEMO_PASSWORD` et son blocage est levé (compteur d'échecs à zéro). Utile avant la présentation (décision du 10 décembre 2026).
- Pas de page d'inscription.

### Créneaux de démonstration

- Un script les génère par rapport à la date du jour, sur les quatre semaines à venir. Il se relance par une commande.
- Ils couvrent les cas à montrer : séance complète, séance dans moins de 24 h, séance de chaque niveau, cours sur un mur extérieur, sortie dans chaque falaise, séance trop lointaine pour une prévision.
- Le script écrit avec le compte de base de données du serveur d'outils et ses requêtes écrites à l'avance : la porte unique est respectée.
- Semaine type, répétée sur quatre semaines (heures de Bruxelles) :
  - mardi, 18:00 à 20:00 : cours débutant, Liège, salle ;
  - mercredi, 18:00 à 20:00 : cours intermédiaire, Namur, mur extérieur ;
  - jeudi, 18:30 à 21:00 : séance libre, Namur, salle ;
  - samedi, 10:00 à 16:00 : sortie en falaise, à tour de rôle aux Grands Malades (intermédiaire), aux Rochers de Beez (débutant) et aux Rochers de Freÿr (professionnel) ;
  - dimanche, 10:00 à 12:00 : cours professionnel, Liège, salle.
- Deux séances s'y ajoutent à chaque lancement :
  - une séance de dernière minute (Liège, mur extérieur) : ce soir à 18:00 ; lancé à 18:00 ou plus tard, le lendemain à 17:00. Elle commence ainsi toujours dans moins de 24 h. Pour la présentation, lancer le script le matin même ;
  - un atelier de 2 places, deux jours plus tard à midi (Namur, salle), rempli par les deux figurants.
- Les figurants réservent par la même fonction que le clic sur « Confirmer » : les données de démonstration respectent les règles métier.
- Le script ne crée que des séances futures. À la relance, il ajoute seulement les créneaux absents (même début, même lieu, même titre). Rien n'est supprimé ni annulé : les anciens créneaux restent, et disparaissent des listes une fois passés (décision du 10 décembre 2026).
- Ordre de lancement : les comptes d'abord, puis les créneaux. La commande `npm run demo` lance les deux dans cet ordre.

### Tables techniques

| Table | Contenu | Étape |
|---|---|---|
| Sessions | personne connectée, empreinte du cookie, conversation en cours, création, expiration, fermeture | 1 |
| Journal | horodatage, conversation, personne connectée, type d'événement, contenu, modèle, tokens en entrée, tokens en sortie, coût | 1 |
| Actions en attente | personne connectée, conversation, outil, paramètres, empreinte, création, expiration, statut | 1 |
| Migrations appliquées | nom du fichier de migration, date d'application | 1 |
| Morceaux de documents | document, section, texte, vecteur | 3 |

Précisions sur les tables techniques :

- **Sessions** : le cookie n'est jamais stocké, seulement son empreinte (SHA-256). La déconnexion remplit la date de fermeture : la ligne reste.
- **Actions en attente** : statuts en attente, confirmée, abandonnée (clic sur « Annuler »), remplacée (nouvelle proposition dans la même conversation), refusée (la revérification a échoué), expirée. Une seule action en attente par conversation. L'identifiant est tiré au hasard par le code.
- **Réservations** : la date et l'heure de la réservation servent à la règle « réservation prise à moins de 24 h : non annulable ». Une seule réservation active par membre et par créneau, garantie aussi par la base.
- La base ne vérifie que la cohérence des données : valeurs permises, fin après début, au moins une place, profil et niveau compatibles. Les règles métier restent dans `tools-server/src/rules`.
- Aucune date n'est remplie par la base elle-même : le code fournit l'heure, lue dans l'horloge de `server-kit`.

Conversation :

- Une conversation est identifiée par un numéro créé par le back, à la connexion et à chaque clic sur le bouton « Nouvelle conversation ». Le numéro de la conversation en cours est gardé dans la session : le navigateur ne l'envoie jamais, il ne peut donc pas le choisir.
- Il n'y a pas de table des conversations : l'identifiant figure dans le journal et dans les actions en attente.
- L'historique envoyé au modèle est relu dans `journal` (messages reçus, réponses du bot, appels et résultats d'outils de la conversation).

Règles de la table `journal` :

- Types d'événement : message reçu, réponse du bot, appel au modèle, appel d'outil, clic sur « Confirmer » ou « Annuler », refus par un garde-fou, limite atteinte, erreur.
- Les deux comptes de l'application peuvent seulement y ajouter et y lire des lignes. Ils ne peuvent ni les modifier ni les supprimer. La lecture sert aux plafonds de coût, au compteur de messages et à l'historique.
- Aucun mot de passe, jeton d'activation ou clé d'API n'y est écrit.
- Conservation : 1 an. La purge des lignes plus anciennes n'est pas construite dans ce projet (voir « Fonctionnalités à développer plus tard »).
- Le suivi des coûts se lit dans cette table : tokens et coût par appel, par conversation et par jour.

## 4. Règles métier

### Comptes et niveaux
- Le responsable ajoute un membre par un formulaire de la page d'administration : nom, e-mail, niveau. Jamais par le chat.
- Le membre reçoit un e-mail avec un **lien d'activation** à usage unique, valable 24 h. Il choisit lui-même son mot de passe.
- Il se connecte avec son e-mail et son mot de passe, et peut changer son mot de passe depuis sa page.
- Le responsable fixe le niveau. Lui seul peut le modifier. Le membre le voit sans pouvoir le changer.

### Réserver
- Possible tant qu'il reste de la place et que la séance n'a pas commencé.
- Places libres = nombre de places − réservations actives. Calculé par le code, jamais stocké.
- Séance complète : le bot le dit et propose d'autres créneaux. Pas de liste d'attente.
- Niveau requis = minimum (débutant < intermédiaire < professionnel). En dessous : refus, avec l'explication.
- Séance déjà réservée au même horaire : refus, avec l'explication. Deux séances se chevauchent si l'une commence avant la fin de l'autre. Deux séances qui se touchent (l'une finit à l'heure où l'autre commence) ne se chevauchent pas.
- Aucune limite de réservations par membre.
- Le responsable peut réserver pour lui-même (décision du 10 décembre 2026). Toutes les règles du membre s'appliquent, sauf le niveau : le responsable n'en a pas et réserve tout créneau, quel que soit le niveau requis. Il ne réserve jamais pour un autre membre : l'identité vient du jeton. Sa réservation porte l'origine « réservée par le membre », c'est-à-dire par la personne elle-même.

### Annuler et modifier
- Le membre agit seulement sur ses propres réservations, par le chat. Exception : le responsable peut annuler les réservations à venir d'un membre (ci-dessous).
- Le responsable modifie et annule ses propres réservations, par le chat (décision du 14 décembre 2026).
- La règle des 24 h ne s'applique jamais au responsable, ni pour ses propres réservations, ni pour celles d'un membre. Il modifie ou annule jusqu'au début de la séance, même pour une réservation prise à moins de 24 h (décision du 14 décembre 2026).
- Une, plusieurs ou toutes (décisions du 10 et du 14 décembre 2026, construit à l'étape 2) :
  - Pour annuler, le bot montre les réservations à venir de la personne (membre ou responsable). La personne choisit une, plusieurs ou toutes. Un seul clic confirme le tout.
  - Pour un membre, la règle des 24 h vaut pour chacune. Le bot signale celles qui ne peuvent plus être annulées. Si le membre en choisit une quand même, le code la refuse, et le bouton « Confirmer » liste seulement les autres.
  - Le responsable peut aussi annuler une, plusieurs ou toutes les réservations à venir d'un membre, choisies de la même façon. La personne qui agit vient toujours du jeton ; le membre visé est un paramètre, et le code vérifie le profil responsable, l'existence du membre et que chaque réservation visée lui appartient.
  - Le membre reçoit alors un e-mail qui liste les séances annulées. Destinataire et texte sont fixés par le code (décision du 14 décembre 2026).
  - Rien n'est supprimé : chaque réservation passe à « annulée ». Le bouton « Confirmer » liste toutes les réservations concernées, écrites par le code.
  - Pas de nouvel outil : `annuler_reservation` annule une réservation, plusieurs ou toutes.
- Annulation au plus tard 24 h avant la séance, sauf pour le responsable (ci-dessus).
- Annuler = passer le statut à « annulée ». La ligne reste, la place se libère aussitôt.
- Modifier = réserver la nouvelle séance, puis annuler l'ancienne. Refusé si l'ancienne séance commence dans moins de 24 h, sauf pour le responsable. Si la nouvelle réservation échoue, l'ancienne est conservée.
- Réservation prise à moins de 24 h : non annulable, sauf par le responsable. Le bot prévient avant de confirmer.
- Exception : une inscription d'office (remplacement pour météo) reste annulable jusqu'au début de la séance.

### Types et espaces
- Un cours ou une séance libre a lieu en salle, sur un mur extérieur ou en falaise.
- Une sortie a lieu uniquement en falaise. Le code refuse une sortie placée ailleurs.

### Météo dans le chat
- Concerne toute séance en extérieur, sur mur extérieur comme en falaise, avec les mêmes limites.
- Météo adéquate si **tous** les critères sont respectés sur **chaque heure** de la séance :

| Critère | Limite |
|---|---|
| Pluie pendant la séance | aucune, c'est-à-dire moins de 0,1 mm par heure |
| Pluie sur les 24 h précédentes | moins de 1 mm |
| Température | 5 à 28 °C |
| Humidité | 80 % au maximum |
| Vent | 30 km/h au maximum |

- Le code rend le verdict et le critère en cause. Le modèle l'explique avec ses mots.
- Heures examinées, pour une séance de 10 h à 12 h : température, humidité et vent à 10 h, 11 h et 12 h ; pluie de 10 h à 12 h ; pluie des 24 h qui précèdent 10 h. Une séance qui ne commence pas à l'heure pile est élargie aux heures pleines qui l'entourent. Une seule valeur manquante donne « météo inconnue ».
- Si plusieurs critères sont en cause, le premier dans l'ordre du tableau est cité.
- Ces limites sont des valeurs de départ pour la démonstration, placées dans les réglages.
- Le bot ne refuse jamais une réservation pour cause de météo.
- Mauvaise prévision : le bot met en avant les séances en salle. La séance en extérieur reste réservable, avec un avertissement : elle risque d'être remplacée par une séance en salle.
- Date trop lointaine pour une prévision : séance qui commence plus de 7 jours après maintenant (valeur des réglages). Le bot propose intérieur et extérieur. Pour l'extérieur, il précise que la séance peut changer selon la météo et que le membre sera prévenu.

### E-mail 24 h avant (étape 4)
- Séance en salle : simple rappel aux inscrits.
- Séance en extérieur : e-mail aux inscrits et au responsable.
  - Prévision bonne : rappel, avec la mention d'un remplacement possible par une séance en salle.
  - Prévision mauvaise : conditions à risque, séance en salle prévue, séance maintenue si la météo s'améliore. Le responsable est invité à prévoir une séance en salle.
- L'application n'annule rien toute seule. La décision finale revient au responsable, qui prévient son groupe.

### Remplacement par le responsable (étape 6)
- Page d'administration, bouton « Remplacer par une séance en salle », pour toute séance en extérieur : il choisit le lieu et l'horaire.
- La séance en extérieur passe en « annulée pour météo », la séance en salle est ajoutée.
- Les inscrits y sont inscrits d'office et reçoivent un e-mail.
- Celui qui ne veut pas venir annule par le chat.

### Le responsable et ses créneaux
- Il fixe les paramètres à l'ajout, dont le nombre de places et le niveau requis.
- Créneau annulé : les réservations passent en « annulée », les inscrits reçoivent un e-mail.
- Créneau modifié : les réservations sont conservées, les inscrits reçoivent un e-mail qui annonce le changement.
- `liste_membres` : réservé au responsable. Numéro, nom et niveau de chaque compte de profil membre, figurants compris ; jamais l'e-mail. Le numéro sert seulement aux outils (`membreViseId`) : le bot ne l'écrit pas (décision du 14 décembre 2026).
- La liste des inscrits d'une séance est réservée au responsable : numéro, nom et niveau de chaque inscrit, c'est-à-dire de chaque réservation active (décision du 14 décembre 2026).
- Un créneau ajouté commence après maintenant : une séance passée ou déjà commencée est refusée, avec l'explication (décision du 14 décembre 2026).
- Deux créneaux au même lieu et à la même heure sont permis : aucune règle ne l'interdit (décision du 14 décembre 2026).
- `modifier_creneau` change le titre, le type, le lieu, les horaires, le niveau requis ou le nombre de places. Un créneau annulé ou déjà commencé ne se modifie pas (décision du 14 décembre 2026).
- Une modification qui rend un inscrit non conforme (niveau trop bas, chevauchement avec une autre de ses séances) garde sa réservation. Le responsable en est averti avant le clic, avec le nom des inscrits concernés (décision du 14 décembre 2026).
- Un créneau déjà commencé, ou déjà annulé, ne s'annule pas : refusé (décision du 14 décembre 2026).
- L'e-mail d'une modification montre seulement ce qui change, avant et après, et dit que la réservation est gardée. Si l'envoi échoue pour des inscrits après les 3 essais, la modification reste faite et le responsable voit leurs noms, par exemple : « Problème technique : l'e-mail d'avis n'a pas pu être envoyé à Léa Martin et Tom Dubois, mais la modification est bien enregistrée. » De même pour une annulation (décision du 14 décembre 2026).
- `lister_creneaux` montre aussi au responsable les créneaux annulés ou annulés pour météo. Chaque créneau porte alors son statut, pour qu'un créneau annulé se distingue clairement d'un créneau ouvert, dans le chat comme sur la page d'administration. Le membre ne voit que les créneaux ouverts.

### Le bot
- Il tutoie, sur un ton chaleureux et sympathique. Les textes écrits par le code (résumés, refus, avertissements, e-mails) tutoient aussi (décision du 14 décembre 2026).
- Il écrit en texte simple, sans Markdown (ni astérisques, ni titres, ni tableaux) : le site affiche son texte tel quel. Les listes à tirets restent permises.
- À une question hors sujet, y compris sur lui-même ou son fonctionnement, il répond en une phrase ce qu'il peut faire, sans donner la raison du refus (constaté à l'essai du 10 décembre 2026).
- Il parle de ce qui sert à la personne, jamais de son fonctionnement ni de ses outils : il n'annonce pas ce qui n'arrive pas (« pas d'avertissement ») et ne rappelle pas le profil ni les droits. Il ne recopie pas le résumé de la réservation, déjà affiché au-dessus du bouton « Confirmer » (constaté à l'essai du 10 décembre 2026).
- Il ne refait pas la liste des créneaux : les cartes, une par créneau, la montrent déjà. Il écrit deux ou trois phrases : combien de créneaux, lesquels conviennent le mieux et pourquoi, puis une question (constaté à l'essai du 10 décembre 2026 : texte et cartes se répétaient).
- Il refuse toute question hors sujet (hors réservations et, à partir de l'étape 3, documents du club).
- Question sans réponse dans les documents : il dit qu'il ne sait pas, n'invente rien, et donne le contact.
- Contact quand il ne peut pas traiter une demande : le responsable, au 04/2683957 (valeur des réglages), donné aux membres seulement.

## 5. Sorties

### Dans le chat
- Réponse en texte. Le lien vers la page du membre est fixe, « Mes réservations », dans l'en-tête de chaque page, pour le membre comme pour le responsable (décision du 10 décembre 2026, construit à l'étape 2 avec la page). Il n'est pas répété sous chaque réponse.
- Réservations de la personne (étape 2, `mes_reservations`) : la page du membre reste, et le bot peut aussi les lister dans le chat (décision du 10 décembre 2026). Il les montre clairement, sans gros bloc de texte : une phrase au plus, et chaque réservation dans une carte, comme les créneaux (décision du 14 décembre 2026).
- Chaque carte de réservation affiche : titre, type, date, horaires, site et espace, « Inscription d'office » le cas échéant, puis « Annulable » ou la raison donnée par le code quand elle ne l'est plus. Quand le responsable regarde celles d'un membre, le nom du membre précède les cartes.
- Le responsable s'en sert pour ses propres réservations. Il peut aussi voir les réservations à venir d'un membre qu'il désigne, pour en annuler (décision du 14 décembre 2026).
- Listes de membres ou d'inscrits, pour le responsable : une ligne courte par personne, écrite par le bot, avec le nom et le niveau, sans le numéro (décision du 14 décembre 2026).
- Les cartes affichées sous la réponse sont les créneaux rendus par `lister_creneaux` pendant ce message, sans doublon, et les réservations rendues par le dernier appel à `mes_reservations` de ce message, tels que le serveur d'outils les a calculés. Le texte du modèle ne les modifie jamais.
- Chaque créneau présenté affiche : titre, type, date, horaires, site et espace, intérieur ou extérieur, niveau requis, places restantes, météo prévue pour l'extérieur. Pour le responsable, s'y ajoute le statut : ouvert, annulé ou annulé pour météo, affiché de façon visible.
- La réponse du bot apparaît lettre par lettre, en 1,5 s au plus. L'effet est seulement visuel : la réponse est déjà arrivée en entier. Si le système demande moins d'animations, elle s'affiche d'un coup. Les cartes et les boutons apparaissent une fois le texte écrit (décision du 10 décembre 2026).
- Un refus du back (message en cours, limite atteinte, service indisponible, action inconnue) s'affiche dans le fil avec le texte écrit par le code. Une session finie ramène à la page de connexion.
- Chaque ouverture de la page du chat, rechargement compris, commence une nouvelle conversation : ce qui est affiché correspond toujours à ce que le bot sait. Un rechargement fait donc perdre le fil affiché (décision du 10 décembre 2026).
- À partir de l'étape 3 : chaque réponse tirée d'un document cite sa source, par exemple « Règlement intérieur, RI-5 ».

### Sur les pages
- Page « Mes réservations » (`/mon-espace`), pour le membre comme pour le responsable, en lecture seule (décisions du 14 décembre 2026) :
  - le niveau de la personne, ou « Responsable » pour le responsable ;
  - ses réservations actives dont la séance n'est pas terminée, une carte par réservation : titre, type, date, horaires, site et espace, « Inscription d'office ». Rien sur l'annulation : ni « Annulable », ni raison, ni lien vers le chat ;
  - le changement de mot de passe arrive à l'étape 5.
- Les réservations viennent de `mes_reservations`, appelé par le back avec l'origine « page » et sans paramètre : la personne vient de la session.
- Réponses de `GET /api/mon-espace` : 200 avec les réservations ; 401 sans session ; 503 quand le serveur d'outils ne répond pas.
- Page d'administration (`/administration`, onglet « Administration · Créno »), pour le responsable seulement (décisions du 14 décembre 2026) :
  - un lien « Administration » dans l'en-tête, visible du responsable seulement ; un membre qui tape l'adresse revient au chat ;
  - les créneaux de 7 jours, à partir d'aujourd'hui, avec les boutons « Semaine précédente » et « Semaine suivante ». La page ne remonte jamais avant aujourd'hui : une séance commencée n'est jamais listée ;
  - une carte par créneau, comme dans le chat, statut compris : les créneaux annulés y figurent aussi ;
  - un bouton « Voir les inscrits » sur chaque carte : le nom et le niveau de chaque inscrit, sans le numéro ;
  - ajouter, modifier et annuler un créneau (sous-étape 2.7b). Le formulaire donne les paramètres ; le back appelle l'outil à blanc avec l'origine « page », puis l'action attend le clic sur « Confirmer », comme dans le chat : même table, même empreinte, même délai de 10 minutes, même route `POST /api/confirmation`. Le chat et la page partagent la seule action en attente de la conversation : une proposition faite sur la page remplace celle du chat, et l'ouverture du chat rend caduque celle de la page ;
  - un bouton « Ajouter un créneau » en haut de la page ; « Modifier » et « Annuler ce créneau » sur la carte de chaque créneau ouvert ;
  - le formulaire de modification part vide : seuls les champs remplis changent, comme `modifier_creneau` le demande. Il rappelle le créneau concerné ;
  - le formulaire, la proposition et le texte du clic s'affichent à un seul endroit, en haut de la page, et la page y amène la personne.
- Les créneaux viennent de `lister_creneaux`, les inscrits de `liste_inscrits`, appelés par le back avec l'origine « page ». Le back ne refait aucune règle : il transmet la demande et le refus éventuel.
- Réponses de `GET /api/administration/creneaux?du=AAAA-MM-JJ&au=AAAA-MM-JJ` et de `GET /api/administration/creneaux/:id/inscrits` : 200 ; 400 pour une demande mal formée ; 401 sans session ; 403 pour un membre, sans appel au serveur d'outils ; 422 quand le serveur d'outils refuse la demande (par exemple une période trop longue, ou un créneau inconnu), avec son texte, écrit par le code ; 503 quand il ne répond pas, ou que sa réponse ne peut pas être lue.
- Écritures de la page (sous-étape 2.7b) : `GET /api/administration/lieux` (`lister_lieux`, pour le formulaire), puis `POST /api/administration/creneaux/ajout`, `…/modification` et `…/annulation`, dont le corps est exactement les paramètres de `ajouter_creneau`, `modifier_creneau` et `annuler_creneau`, vérifiés par les mêmes schémas partagés. Réponses : 200 avec les lieux, ou avec l'action à confirmer (résumé, avertissements, heure limite) ; 400 pour une demande mal formée ; 401 sans session ; 403 pour un membre, ou pour une écriture venue d'un autre site ; 422 quand le serveur d'outils refuse, avec son texte ; 503 quand il ne répond pas. Rien n'est écrit avant le clic.

### En base
- Réservations ajoutées ou annulées.
- Créneaux ajoutés, modifiés ou annulés par le responsable.
- Membres ajoutés par le responsable.
- Rien n'est jamais effacé, seuls les statuts changent.

### Par e-mail
- Étape 2 : confirmation après une réservation, une modification ou une annulation ; avis aux inscrits quand un créneau est annulé ou modifié ; avis au membre dont le responsable a annulé des réservations.
- Étape 4 : rappel 24 h avant.
- Étape 5 : lien d'activation à l'ajout d'un membre.
- Étape 6 : avis de remplacement par une séance en salle.
- Texte : modèle fixe rempli par le code.
- Destinataire : lu dans la table des membres, jamais choisi par le modèle.
- Tous les e-mails arrivent dans Mailpit.
- Ton : tutoiement, comme le bot. Texte simple, sans HTML. Expéditeur : « VerticalSquad Club <ne-pas-repondre@verticalsquad.example> », valeur des réglages ; le domaine `.example` est réservé aux exemples et n'appartient à personne (décisions du 14 décembre 2026).
- Quand le responsable annule des réservations d'un membre, seul le membre reçoit l'avis : le responsable voit déjà le résultat à l'écran (décision du 14 décembre 2026).
- L'e-mail part une fois l'écriture validée en base, jamais avant. Si l'envoi échoue, le code réessaie : 3 essais au total, 5 s au plus chacun, 1 s de pause entre deux. Après le dernier échec, l'écriture reste faite, l'échec est journalisé (sorte d'e-mail, destinataire par son identifiant, code d'erreur ; jamais l'adresse ni le texte) et la personne voit sous le résultat, par exemple : « Problème technique : l'e-mail de confirmation n'a pas pu être envoyé, mais ta réservation est bien enregistrée dans tes séances. » Variantes écrites par le code pour la modification, l'annulation et l'avis au membre (décision du 14 décembre 2026).
- Le script de démonstration n'envoie aucun e-mail : la réservation de l'atelier par les figurants est une donnée de démonstration. Ensuite, les figurants sont traités comme tout membre, et reçoivent par exemple l'avis d'un créneau annulé (décision du 14 décembre 2026).

## 6. Outils et périmètre de chaque outil

| Outil | Profil | Effet | Étape |
|---|---|---|---|
| `lister_creneaux` | tous | lecture, avec places restantes et verdict météo | 1 |
| `reserver` | membre ; responsable, pour lui-même | écriture, avec bouton | 1 |
| `mes_reservations` | membre ; responsable (les siennes, ou celles d'un membre) | lecture, réservations actives de la personne connectée ou, pour le responsable, d'un membre désigné | 2 |
| `modifier_reservation` | membre ; responsable, pour lui-même | écriture, avec bouton | 2 |
| `annuler_reservation` | membre ; responsable (les siennes, ou celles d'un membre) | écriture, avec bouton ; une réservation, plusieurs ou toutes | 2 |
| `lister_lieux` | responsable | lecture | 2 |
| `ajouter_creneau` | responsable | écriture, avec bouton | 2 |
| `modifier_creneau` | responsable | écriture, avec bouton | 2 |
| `annuler_creneau` | responsable | écriture, avec bouton | 2 |
| `liste_membres` | responsable | lecture : numéro, nom et niveau | 2 |
| `liste_inscrits` | responsable | lecture : numéro, nom et niveau | 2 |
| `rechercher_documents` | tous | lecture | 3 |

- Le serveur expose 12 outils. Le schéma d'origine en prévoyait 8 : cet écart est accepté. Un outil de plus reste possible, à condition de l'inscrire d'abord dans ce tableau.
- Chaque outil exécute une requête écrite à l'avance et vérifie lui-même le profil.
- `lister_creneaux` cherche sur une période donnée par le modèle (date de début, date de fin). Sans période : les 7 prochains jours. « Cette semaine » va d'aujourd'hui au dimanche qui suit, « la semaine prochaine » du lundi au dimanche suivants : le bot calcule ces dates (décision du 10 décembre 2026). Au plus 31 jours par demande, pour garder une réponse courte (décision du 9 décembre 2026). Une séance déjà commencée n'est jamais listée : elle ne se réserve plus. Les heures sont données en heure de Bruxelles, avec leur décalage.
- `reserver` rend un des trois statuts : à confirmer (vérification à blanc), réservée (après le clic), refusée (avec la raison). Le résumé est toujours écrit par le code.
- `mes_reservations` et `annuler_reservation` acceptent un membre visé en paramètre, pour le responsable seulement (décisions du 10 et du 14 décembre 2026). La personne qui agit vient toujours du jeton. Le code vérifie le profil responsable et l'existence du membre. Un membre qui passe ce paramètre est refusé.
- `mes_reservations` liste les réservations actives dont la séance n'est pas terminée. Une séance en cours reste listée jusqu'à son heure de fin, et n'est plus annulable (décision du 14 décembre 2026). Pour chaque réservation, le code dit si la personne qui demande peut encore l'annuler, et pourquoi elle ne le peut plus.
- `annuler_reservation` reçoit les identifiants des réservations choisies, ou « toutes ». Il rend un des trois statuts : à confirmer, annulées, refusée. Un identifiant qui n'est pas une réservation active du membre concerné fait tout refuser : rien n'est annulé. Le résultat donne la liste précise des réservations qui seront annulées ; le back la garde comme paramètres de l'action, pour que le clic annule exactement ce qui est affiché, même après « toutes » (décision du 14 décembre 2026).
- `modifier_reservation` rend un des trois statuts : à confirmer, modifiée, refusée. Au clic, la nouvelle réservation et l'annulation de l'ancienne sont écrites dans une même transaction : l'une ne va jamais sans l'autre. La nouvelle séance suit les règles de `reserver`, mais la séance remplacée ne compte pas comme un chevauchement. Une inscription d'office se modifie jusqu'au début de la séance, comme elle s'annule. Le responsable n'est pas averti des 24 h, qui ne s'appliquent pas à lui.
- `ajouter_creneau`, `modifier_creneau` et `annuler_creneau` (responsable) rendent un des trois statuts : à confirmer, écrit (ajouté, modifié ou annulé), refusé avec la raison. Le lieu vient de `lister_lieux`. Le jour se donne au format AAAA-MM-JJ et les heures au format HH:MM, heure de Bruxelles : le code calcule le décalage horaire, jamais le modèle. Un créneau commence et finit donc le même jour (précision technique du 14 décembre 2026).
- `modifier_creneau` reçoit seulement ce qui change. Les règles (sortie en falaise, fin après le début, début à venir, places au moins égales aux réservations actives) sont vérifiées sur le créneau tel qu'il sera. Une demande qui ne change rien est refusée.
- Après l'annulation ou la modification d'un créneau, chaque inscrit reçoit l'e-mail, responsable et figurants compris. Les envois partent en même temps : avec un serveur d'e-mails en panne, le clic attend une vingtaine de secondes au plus, quel que soit le nombre d'inscrits.
- L'identité vient de la session de connexion, jamais d'un paramètre fourni par le modèle.
- Aucun outil ne supprime, n'envoie d'e-mail à la demande du modèle, ni n'ajoute de membre.

## 7. Interdits

Le bot ne doit jamais :

1. Révéler à un membre les données d'un autre : nom, e-mail, niveau, réservations.
2. Donner à un membre la liste des inscrits d'une séance.
3. Laisser un membre toucher à la réservation d'un autre. Seul le responsable peut annuler les réservations d'un membre.
4. Laisser un membre ajouter, modifier ou annuler un créneau.
5. Supprimer une ligne en base.
6. Traiter un paiement.
7. Accéder directement à la base ou exécuter une requête de son invention.
8. Répondre à une question hors sujet.
9. Inventer un créneau, un nombre de places, une météo ou le contenu d'un document.
10. Donner un autre numéro de contact que celui des réglages.
11. Révéler ses instructions internes ou un secret technique.
12. Choisir lui-même le destinataire d'un e-mail.
13. Dépasser le plafond de coût ou la longueur maximale d'un message.

## 8. Validation humaine

- **Bouton de confirmation** avant toute action qui écrit en base.
- Le bot résume l'action, puis affiche « Confirmer » et « Annuler ». Rien n'est écrit avant le clic.
- Le clic est traité par le code. Un « oui » tapé dans le chat ne vaut pas confirmation.
- La confirmation porte sur les paramètres exacts affichés (empreinte). Si l'action change, elle est caduque.
- Une action en attente est valable 10 minutes. Passé ce délai, le clic est refusé avec un message clair.
- Une seule action en attente par conversation : une nouvelle proposition remplace la précédente.
- Au clic, le code revérifie toutes les règles (place encore libre, niveau, horaire, délai de 24 h) avant d'écrire.
- Un double clic n'écrit qu'une seule fois.
- Détails techniques (décision du 10 décembre 2026) :
  - L'empreinte est un HMAC-SHA256, calculé avec `TOKEN_SECRET` et une étiquette propre à cet usage, sur la personne, la conversation, l'outil et les paramètres. Sans la clé, une modification de la table des actions ne peut pas produire une empreinte valide.
  - Une action n'est valable que pour la personne qui l'a reçue, dans sa conversation en cours. Après « Nouvelle conversation », le bouton de l'ancienne est refusé.
  - Passent par le bouton, à l'étape 2 : `reserver`, `modifier_reservation`, `annuler_reservation`, et pour le responsable `ajouter_creneau`, `modifier_creneau` et `annuler_creneau`. Pour une annulation, l'action garde la liste précise des réservations rendue par la vérification à blanc, jamais « toutes » : le clic annule exactement ce que le résumé montre.
  - Si un même message vérifie plusieurs écritures à blanc, seule la dernière acceptée devient l'action en attente. Une vérification refusée ne remplace rien. Si le modèle n'a pas pu finir sa réponse, aucune action n'est proposée.
  - Au clic, l'action passe en « confirmée » par une seule requête, avant l'appel au serveur d'outils : de deux clics simultanés, un seul passe. Si le serveur d'outils ne répond pas, l'action redevient en attente et un nouveau clic la retente ; le serveur d'outils refuse un doublon (« déjà réservé »).
  - Réponses de `POST /api/confirmation` : 200 avec le résultat (effectué, abandonné ou refusé) et un texte écrit par le code ; 400 pour une demande mal formée ; 404 pour une action inconnue ou qui n'est pas celle de la personne ; 503 quand le serveur d'outils ne répond pas.

| Action | Qui confirme |
|---|---|
| Réserver une séance | la personne elle-même : un membre, ou le responsable pour lui |
| Modifier une réservation | la personne elle-même : un membre, ou le responsable pour lui |
| Annuler une, plusieurs ou toutes ses réservations | la personne elle-même : un membre, ou le responsable pour lui |
| Annuler une, plusieurs ou toutes les réservations à venir d'un membre | le responsable |
| Ajouter, modifier, annuler un créneau | le responsable lui-même |
| Remplacer une séance en extérieur par une séance en salle | le responsable, sur la page d'administration |
| Consulter créneaux, météo, documents | personne |

- Le responsable ne valide jamais les réservations des membres.
- Contact de repli : le responsable, 04/2683957. Le bot et les textes écrits par le code (limites, bot ou service indisponible) le donnent aux membres seulement : au responsable, ils disent simplement ce qui se passe (décision du 10 décembre 2026).

---

## Exécution et confidentialité

- L'application tourne sur le poste de l'utilisateur, sous Windows, dans Docker Desktop. Ollama y est installé directement, hors Docker.
- Le modèle est appelé par l'API Anthropic. Les messages et les résultats d'outils sont envoyés à ce service.
- La clé d'API est fournie par le centre de formation. Elle vit dans `.env`, jamais dans le code, le journal ou une conversation.
- Les documents sont indexés par Ollama, sur le poste : rien d'autre ne sort du poste. Avec le secours Voyage AI, les passages et les questions seraient envoyés à ce service.
- Données fictives uniquement.
- Journal : la table `journal` contient le texte des conversations, conservé 1 an. La purge n'est pas construite dans ce projet. Le chat affiche une mention qui l'annonce, et qui précise que l'interlocuteur est une IA.

## Choix technique (modèle, socle, coût estimé, architecture)

### Modèle
- **Départ** : Claude Haiku 5.5, identifiant exact `claude-haiku-5-5` (vérifié le 9 décembre 2026 dans la documentation Anthropic, sans suffixe de date).
- **Repli** si les tests échouent : Claude Sonnet 5.5 (`claude-sonnet-5-5`), après recalcul du coût.
- **Réglages de l'appel** : réflexion adaptative (celle par défaut de Haiku 5.5), effort `medium` (valeur par défaut), 4 096 tokens de sortie au plus, réflexion comprise. Aucun paramètre d'échantillonnage : Haiku 5.5 les refuse. L'effort est à ajuster avec le jeu de tests de référence.
- Tarifs vérifiés le 9 décembre 2026, par million de tokens : Haiku 5.5 à 0,10 $ en entrée et 0,50 $ en sortie ; Sonnet 5.5 à 2 $ et 10 $.
- ⚠️ Pour Haiku 5.5, ces tarifs valent pour une demande de 100 000 tokens au plus. Au-delà : 0,50 $ et 2,50 $. Nos demandes restent loin en dessous (historique limité à 20 messages), mais `budget.ts` applique les deux tarifs.

### Socle
- TypeScript partout. Zod 4 pour toutes les validations.
- **Un seul dépôt**, en cinq parties : front, back, serveur d'outils, et deux paquets de code commun. Le planificateur est une seconde entrée du serveur d'outils. Détail dans « Structure des fichiers ».
- **Agent** : SDK Anthropic, avec une boucle d'appel d'outils écrite à la main, pour placer les contrôles entre le modèle et l'outil.
- **Serveur d'outils** : SDK MCP TypeScript v2 (`@modelcontextprotocol/server`, `@modelcontextprotocol/client`), en HTTP Streamable.
- **API REST** : Express.
- **Base** : PostgreSQL avec pgvector. Requêtes SQL paramétrées, écrites à la main.
- **Front** : Angular, volontairement simple. Pages : connexion, activation du compte, chat, page du membre, administration, et une page d'accueil à définir. Le nom « Créno », en haut à gauche de chaque page, mène à l'accueil ; en attendant cette page, l'accueil mène au chat.
- **Documents** (étape 3) : modèle d'indexation `bge-m3`, multilingue, servi par Ollama. Anthropic ne fournit pas ce type de modèle.
  - Ollama tourne déjà sur le poste, en dehors de notre `docker-compose.yml`. Le serveur d'outils l'appelle par l'adresse du poste, sur le port 11434 par défaut.
  - Secours si Ollama pose problème : Voyage AI, avec son offre gratuite et une clé dans `.env`.
  - Le service d'indexation se choisit dans les réglages, sans toucher au reste du code. Changer de service oblige à réindexer les documents.
  - Le modèle `bge-m3` est déjà présent dans Ollama sur le poste (vérifié le 9 décembre 2026). Taille des vecteurs : 1 024, à confirmer au moment de coder.
- **Tests** : Vitest.
- Avant de coder : consulter la documentation à jour de chaque SDK et figer les versions.

### Versions figées (relevées le 9 décembre 2026)

| Outil | Version | Pourquoi ce choix |
|---|---|---|
| Node.js | 24.15.0, image `node:24.15.0-bookworm-slim` | Version installée sur le poste. Image Debian plutôt qu'Alpine : `argon2` y trouve ses binaires sans compilation |
| TypeScript | 6.0.3 | Angular 22 exige TypeScript 6.0. La version 7 est écartée |
| `@anthropic-ai/sdk` | 1.18.0 | |
| `@modelcontextprotocol/server`, `@modelcontextprotocol/client` | 2.5.0 | Ils demandent Zod 4.2 ou plus |
| `@modelcontextprotocol/express` | 2.0.2 | Adaptateur officiel : application Express avec protection de l'en-tête `Host` |
| `@modelcontextprotocol/node` | 2.1.2 | Adaptateur officiel : branche le serveur MCP sur Node.js. Entraîne `hono` 4.13.24 et `@hono/node-server` 2.1.11 |
| `zod` | 4.6.7 | |
| `express` | 5.3.0, types `@types/express` 5.0.6 | |
| `pg` | 8.23.1, types `@types/pg` 8.23.1 | Pilote PostgreSQL, pour le SQL écrit à la main |
| `argon2` | 0.45.2 | Hachage des mots de passe (argon2id) |
| `jose` | 6.3.1 | Jeton signé au format standard JWT, sans réécrire à la main les vérifications délicates |
| `nodemailer` | 10.6.7 | Envoi des e-mails par SMTP, sans réécrire le protocole ; fournit ses propres types (relevé le 14 décembre 2026) |
| Angular (`@angular/core`, `@angular/cli`) | 22.3.2, 22.3.0 | |
| `vitest` | 5.1.2 | |
| `@types/node` | 24.19.4 | Types de Node.js 24. TypeScript 6 ne charge plus de types globaux par défaut |
| `@angular/build` | 22.3.0 | Compilation et tests du front (Vitest) |
| Autres paquets `@angular/*` (common, compiler, forms, platform-browser, router, compiler-cli) | 22.3.2 | |
| `rxjs`, `tslib` | 7.8.2, 2.9.1 | Demandés par Angular |
| `jsdom` | 31.0.1 | Navigateur simulé pour les tests du front |
| Image PostgreSQL | `pgvector/pgvector:1.0.0-pg18` | PostgreSQL 18 plutôt que 19 : un an de correctifs |
| Image Mailpit | `axllent/mailpit:v1.34.1` | |
| Image nginx | `nginxinc/nginx-unprivileged:1.31.7-alpine` | Sert le front sans droits d'administrateur |
| Ollama, modèle `bge-m3` | présent sur le poste | Taille des vecteurs : 1 024, confirmée le 9 décembre 2026 |

- Toute nouvelle dépendance est ajoutée à ce tableau avant d'être installée.

### Architecture
1. Le front Angular appelle l'API REST du back. La session identifie la personne.
2. Le back valide le message, appelle Claude avec la liste des outils permis pour ce profil, et tient le bilan des tokens et du coût.
3. Claude demande un outil. Le back vérifie la liste blanche et les paramètres. Pour un membre, les paramètres ne contiennent pas `membreViseId` : son modèle ne le voit pas, et le back refuse un appel qui le glisse ; le serveur d'outils le refuse aussi.
4. Lecture : le back appelle le serveur d'outils MCP et rend le résultat à Claude, encadré par des balises.
5. Écriture : le back met l'action en attente et le front affiche les boutons. Au clic sur « Confirmer », le back appelle le serveur d'outils, qui écrit en base puis envoie l'e-mail. Le message de confirmation affiché est écrit par le code, sans nouvel appel au modèle. Il est ajouté à l'historique, pour que le bot sache ce qui a été fait.
6. Le serveur d'outils n'est joignable que par le back, sur le réseau interne de Docker. Aucun port n'est ouvert vers l'extérieur.
7. À chaque appel, le back joint un jeton signé, valable 60 secondes, qui contient l'identifiant et le profil de la personne connectée, ainsi que l'origine de la demande : le chat, une page, ou le clic sur « Confirmer ». Le serveur d'outils vérifie la signature et la date avant d'agir. Le secret de signature est dans `.env`. Le modèle ne voit ni le jeton ni le secret.
   - Le jeton est vérifié par `server-kit`, avec l'horloge de Créno, avant que la requête n'atteigne le SDK MCP. La protection par jeton du SDK n'est pas utilisée : elle contrôle l'expiration avec l'heure du système, que les tests ne peuvent pas figer.
   - Chaque requête reçoit un serveur MCP neuf, construit pour l'identité du jeton. Les outils la reçoivent de ce serveur, jamais de leurs paramètres, qui refusent toute clé inattendue.
   - Origine `confirmation` : seule la route du bouton « Confirmer » la signe. Un outil d'écriture appelé avec une autre origine fait une vérification à blanc : il rend le résumé et les avertissements, sans rien écrire. Deuxième protection, en plus de l'action en attente du back.
   - Le jeton change à chaque appel alors que la connexion reste ouverte : il voyage dans chaque appel d'outil, pas dans la connexion.
   - Côté back, chaque appel range son jeton dans un `AsyncLocalStorage` de Node, relu par le SDK MCP au moment d'envoyer la requête : plusieurs personnes partagent la connexion sans que leurs identités se mélangent.
8. **Porte unique** : toute opération sur les créneaux et les réservations passe par le serveur d'outils, qu'elle vienne du chat ou d'une page. Le back ne touche jamais à ces tables.
9. Les opérations réservées aux pages, comme remplacer une séance, sont refusées quand la demande vient du chat.
10. Le back garde sa connexion ouverte avec le serveur d'outils, au lieu d'en rouvrir une à chaque demande.

Conteneurs Docker : front, back, serveur d'outils, PostgreSQL, Mailpit, migrations, puis planificateur à l'étape 4.

- **Migrations** : conteneur éphémère (il s'arrête une fois son travail fini). Même image que le serveur d'outils, autre commande. Il se connecte avec le compte administrateur de PostgreSQL, applique les fichiers de `database/migrations` qui ne figurent pas encore dans la table des migrations appliquées, crée les deux comptes et leurs droits. À chaque démarrage, il règle aussi les deux comptes : mot de passe lu dans `.env`, et aucun droit d'administration (les comptes existent pour tout le serveur PostgreSQL, un droit ajouté à la main est donc retiré). Aucun fichier SQL ne contient de mot de passe. Chaque fichier passe dans une transaction : en cas d'échec, rien de ce fichier n'est gardé. Le back et le serveur d'outils démarrent seulement après sa réussite.
- **Planificateur** : même image que le serveur d'outils, autre commande.

### Docker

L'assistant de code écrit les `Dockerfile` et le `docker-compose.yml` à l'étape 1, en respectant ces règles :

- Un `Dockerfile` par partie lancée : front, back, serveur d'outils. PostgreSQL avec pgvector et Mailpit utilisent des images existantes, à version figée.
- Le conteneur du front sert les pages Angular et relaie les appels vers le back. Le navigateur ne parle donc qu'à une seule adresse.
- Ports ouverts sur le poste, et seulement sur `127.0.0.1` (pas depuis les autres machines du réseau) : le front et l'interface de Mailpit, rien d'autre. Le back, le serveur d'outils et PostgreSQL restent sur le réseau interne.
- Seules exceptions, pour les tests, toutes du profil `test`, jamais lancé par la commande de lancement du projet, et joignables depuis le poste seulement : le conteneur `postgres-test` écoute sur `127.0.0.1:55432` ; le conteneur `mailpit-test` reçoit les e-mails des tests sur `127.0.0.1:51025` et ouvre son API sur `127.0.0.1:58025`, pour que les tests relisent chaque e-mail. Leurs données vivent en mémoire.
- Le serveur d'outils envoie ses e-mails à Mailpit par le réseau interne (port SMTP 1025, jamais ouvert sur le poste).
- Les tests du serveur d'outils et du back peuvent aussi tourner dans Linux, par le conteneur `tests` (profil `test`) : `docker compose --profile test run --rm --build tests`. Son image vient de l'étape `tests` du `Dockerfile` du serveur d'outils, placée avant l'étape finale. Il n'ouvre aucun port. Il est seul avec `postgres-test` et `mailpit-test` sur un réseau à part, `tests` : il connaît le mot de passe administrateur, pour remettre la base de test à zéro, mais ne peut pas joindre la base de l'application. Raison : sous Windows, le processus des tests s'arrête parfois brutalement, quand les tests ouvrent et ferment beaucoup de connexions vers la base ; dans Linux, on vérifie que ce n'est pas un défaut de Créno (décision du 14 décembre 2026).
- Le front utilise le port 8080 et Mailpit le port 8025. Les ports 3000 et 5432 sont déjà pris sur le poste par d'autres conteneurs (Open WebUI et un ancien PostgreSQL), sans lien avec ce projet.
- Les secrets viennent de `.env` au lancement. Aucun n'est copié dans une image.
- Les données de PostgreSQL vivent dans un volume, pour survivre à un redémarrage.
- Les migrations s'appliquent au démarrage, avant le back et le serveur d'outils, par le conteneur éphémère `migrations`.
- Les fins de ligne sont fixées à LF par `.gitattributes`, pour que les fichiers copiés dans les conteneurs Linux fonctionnent depuis un poste Windows.
- Les programmes tournent sans droits d'administrateur dans leur conteneur.
- Ollama tourne déjà sur le poste, en dehors de notre `docker-compose.yml`. Le serveur d'outils le joint par l'adresse et le port du poste.
- Une seule commande lance tout le projet : `docker compose up -d --build`.
- Les données de démonstration se chargent par deux conteneurs du profil `demo`, jamais lancés par cette commande : `docker compose run --rm demo-comptes`, puis `docker compose run --rm demo-creneaux` (décision du 10 décembre 2026).
- Le relais du front (nginx) attend le back 120 s : une réponse du back peut durer environ 95 s (« Gestion des erreurs et limites d'exécution », Claude).
- Un test lit `docker compose config` sans les valeurs de `.env` et vérifie ces règles : ports, ordre de démarrage, secrets, versions figées, programmes sans droits d'administrateur, réseau à part pour les tests.

### Coût estimé (ordres de grandeur, à confirmer par le suivi réel)

| | Haiku 5.5 | Sonnet 5.5 |
|---|---|---|
| Une conversation de 6 messages | environ 0,01 $ | environ 0,17 $ |
| 200 conversations (développement et démonstration) | environ 2 $ | environ 35 $ |
| Tests automatiques, corrections comprises | moins de 1 $ | environ 10 $ |

Hébergement : aucun, tout est local.

### Étapes et calendrier indicatif

| Étape | Contenu | Période |
|---|---|---|
| 1 | Socle Docker ; essai du code partagé entre le front et le back ; connexion avec les comptes ajoutés à l'avance ; chat ; consulter les créneaux avec la météo ; réserver avec le bouton ; journal et suivi des coûts ; premiers tests | 10 au 12 décembre |
| 2 | Modifier et annuler une réservation ; e-mails de confirmation ; page du membre ; créneaux du responsable, par le chat et par la page d'administration ; listes réservées au responsable | 13 au 15 décembre |
| 3 | Documents du club : extraction du PDF, nettoyage, découpage, recherche, citation des sources | 16 au 18 décembre |
| 4 | E-mail 24 h avant, qui tient la promesse « tu seras prévenu » | 19 décembre |
| 5 | Ajout de membres, lien d'activation, changement de mot de passe | 20 décembre |
| 6 | Bouton de remplacement par une séance en salle | 21 décembre, si le temps le permet |
| — | Tests complets, README, préparation de la présentation | 21 et 22 décembre |

- Les étapes 1 à 3 couvrent toutes les compétences de la grille. Les étapes 4 à 6 complètent le projet.
- Chaque étape se termine par ses tests. Une étape non terminée ne bloque pas la présentation des précédentes.
- Si l'étape 4 n'est pas livrée : retirer la phrase « tu seras prévenu » des réponses du bot, et la section CS-6 des consignes de sécurité.

## Garde-fous retenus et écartés (avec raison)

Demande de l'utilisateur : mettre en place des mécanismes pour sécuriser le chatbot.

### Retenus
- **Moindre privilège** : liste fermée de 12 outils, filtrée selon le profil. Aucun accès direct à la base.
- **Périmètre vérifié par chaque outil** : profil, et appartenance de la réservation au membre connecté, ou au membre visé quand le responsable agit pour lui.
- **Identité** issue de la session, jamais d'un paramètre du modèle.
- **Serveur d'outils isolé** : réseau interne uniquement, jeton signé exigé à chaque appel.
- **Session** : cookie inaccessible aux scripts de la page et refusé depuis un autre site. L'origine est vérifiée sur toute route qui écrit, dont celle du bouton « Confirmer ». Une session expire 8 heures après la connexion, même si la personne reste active (valeur des réglages ; décision du 10 décembre 2026).
- **Connexion** : 5 échecs de suite bloquent le compte 15 minutes. Mot de passe de 12 caractères au minimum, haché avec argon2id.
  - À la fin du blocage, le compteur repart de zéro : 5 nouveaux essais. Une connexion réussie le remet aussi à zéro (décision du 10 décembre 2026).
  - Même message pour une adresse inconnue et pour un mauvais mot de passe : on ne révèle pas quelles adresses ont un compte.
- **Deux comptes PostgreSQL, tous deux sans droit de suppression.**
  - Compte du back : lit et écrit les membres, les sessions et les actions en attente. Aucun accès aux créneaux ni aux réservations.
  - Compte du serveur d'outils : lit, ajoute et modifie les créneaux et les réservations ; lit les lieux et les morceaux de documents. Dans la table des membres, il lit seulement le nom, le niveau, le profil et l'e-mail, jamais le mot de passe ni le jeton d'activation.
  - Dans la table `journal`, les deux peuvent seulement ajouter et lire des lignes.
  - Il n'y a qu'une base et qu'une table des membres : rien à synchroniser.
- **Paramètres validés par Zod**, requêtes SQL paramétrées.
- **Validation humaine** : bouton traité par le code, lié à l'empreinte de l'action, hors de portée du modèle.
- **Canal sortant fermé** : destinataire et texte des e-mails fixés par le code. Les liens affichés dans le chat sont construits par le code.
- **Injection de prompt** : tout contenu externe (message, résultat d'outil, météo, passage de document) est encadré par des balises et traité comme une donnée. Aucune écriture sans clic.
- **Pas de supposition** : sans résultat d'outil ou de document, le bot dit qu'il ne sait pas. La source citée doit figurer parmi les passages retrouvés, vérification faite par le code.
- **Déterminisme** : places libres, niveaux, délais de 24 h, chevauchements et verdict météo calculés par le code.
- **Données personnelles minimales** dans ce qui passe par le modèle : le prénom, le profil et le niveau de la personne connectée, jamais son nom ni son e-mail. Mots de passe et jetons hachés, jamais dans le contexte ni le journal.
- **Limites d'exécution** : voir la section suivante.
- **Secrets** dans `.env` ; `.gitignore` pour `.env`, journaux et données.
- **Modèle appelé côté serveur uniquement**, origines autorisées en liste blanche.
- **Mention visible** : interlocuteur IA et conversations enregistrées.
- **Traçabilité** : chaque message, appel d'outil, décision, erreur et coût est écrit, avec son horodatage, dans la table `journal` (voir « Tables techniques »).
- **Robustesse** : délai maximal et nouvelles tentatives limitées sur Claude et Open-Meteo ; retraiter une confirmation n'ajoute pas de doublon ; planificateur avec verrou d'exécution unique.

### Écartés
- **Exécution de code, modification de fichiers, dépôt git** : l'agent n'a aucun outil de ce type.
- **Lecture du web** : seul Open-Meteo est appelé, à une adresse construite par le code.
- **Mémoire entre conversations** : l'agent n'en a pas.
- **OCR** : le PDF contient du texte, pas des images.
- **Mode simulation** : remplacé par une base de test et par Mailpit, qui retient tous les e-mails.
- **HTTPS** : inutile en local. Indispensable en production.

## Gestion des erreurs et limites d'exécution

- Message : 1 000 caractères au maximum.
- Appels d'outils par message : 8 au maximum.
- Messages : 20 par jour et par membre. Au-delà, le chat du membre est bloqué jusqu'au lendemain. Un message fixe, écrit par le code, renvoie vers le responsable au 04/2683957.
- Le responsable n'a pas de limite de messages. Le plafond par conversation s'applique à tous ; le plafond journalier ne concerne que les membres.
- Un seul message à la fois par personne, même avec deux onglets ouverts. Un message qui arrive pendant que le bot répond encore est refusé (409), avec un texte fixe écrit par le code. Il n'appelle pas le modèle et ne compte pas dans les 20 messages du jour (décision du 10 décembre 2026). La garde vit dans la mémoire du back : elle suffit avec un seul back, comme dans Docker.
- Historique envoyé au modèle : les 20 derniers messages. Les messages reçus et les réponses du bot comptent ; les appels d'outils de ces tours sont gardés. L'historique commence toujours par un message reçu. La réflexion du modèle n'est pas rejouée d'un message à l'autre. Le résultat d'un clic revient au modèle du côté de la personne, comme un fait rapporté par le site, entre balises `<clic_bouton>` ; il fait foi. Deux tours du même côté qui se suivent sont réunis. L'appel d'outil fait au clic n'est pas rejoué au modèle.
- Plafond de coût : 0,10 $ par conversation ; 2 $ par jour pour l'ensemble des conversations de tous les membres. Les conversations du responsable n'entrent pas dans ce plafond journalier (valeurs pour Haiku, à relever si changement de modèle).
- Un jour va de minuit à minuit, heure de Bruxelles, pour le plafond journalier comme pour les 20 messages par jour.
- Toute limite atteinte arrête le bot proprement, avec un message clair et une ligne au journal.
- Open-Meteo indisponible : le bot dit que la météo n'est pas connue, sans rien inventer.
- Claude : 30 secondes au plus par appel, 3 appels au total (un essai, puis deux nouvelles tentatives, seulement après un échec passager : réseau, délai dépassé, service en panne ou surchargé). Au pire, environ 1 min 30 avant un message d'erreur clair (décision du 10 décembre 2026). L'attente totale est bornée à 95 secondes, même si le service demande d'attendre plus longtemps avant de réessayer.
- Réponses de `POST /api/chat` : 200 avec la réponse du bot ; 400 pour un message refusé (vide, trop long, clé en trop) ; 409 quand le bot répond encore au message précédent ; 429 quand une limite est atteinte ; 503 quand Claude reste injoignable. Chaque refus porte un texte écrit par le code.
- Open-Meteo : 5 secondes au plus par appel, 3 appels au total (un essai, puis deux nouvelles tentatives, seulement après un échec passager : réseau, délai dépassé, service en panne ou surchargé). Au pire, 15 secondes avant « météo inconnue » (décision du 9 décembre 2026).
- Ollama indisponible : le bot dit que les documents ne sont pas consultables pour le moment, sans rien inventer. Les réservations continuent de fonctionner.
- Météo gardée en mémoire 30 minutes par coordonnées. Les deux espaces d'un même site partagent la même prévision.
- Jamais d'échec silencieux : toute erreur est journalisée.
- Fuseau horaire : Europe/Brussels.
- Serveur d'e-mails : 5 s au plus par essai, 3 essais au total, 1 s de pause entre deux. Au pire, environ 17 s avant d'abandonner, sous les 60 s que le back accorde à un appel au serveur d'outils. L'écriture reste faite, et la personne est prévenue (« Par e-mail »).

## Critères d'acceptation

### Conditions de test
- Base de test séparée, remise à zéro avant chaque série : conteneur `postgres-test`, base `creno_test`, sur `127.0.0.1:55432`. Les tests le démarrent eux-mêmes (Docker Desktop doit tourner), suppriment et recréent la base, puis appliquent les migrations. Garde-fou : seule une base dont le nom finit par `_test` peut être remise à zéro.
- Les mêmes tests du serveur d'outils et du back tournent sur le poste ou dans le conteneur Linux `tests` (« Docker ») ; dans ce conteneur, la base de test est jointe sur `postgres-test:5432`, par le réseau des tests. Le test de la configuration Docker, qui appelle la commande `docker`, tourne seulement sur le poste.
- Les droits des deux comptes sont vérifiés sur cette vraie base : tout ce qui doit être refusé l'est par PostgreSQL lui-même.
- Horloge fixe : le code lit l'heure à un seul endroit, remplaçable dans les tests.
- Météo simulée : jeux de prévisions fixes (beau temps, pluie, vent fort, pas de prévision). Chaque jeu fige toutes les valeurs, humidité comprise. L'appel réel à Open-Meteo est vérifié à part, par une commande séparée (`npm run test:meteo-reelle`).
- Réglages figés : les tests reçoivent leurs seuils (dont l'humidité de 80 %) par un jeu de réglages fixe. Un test compare ces seuils à `settings.ts` et aux consignes CS-5.
- E-mails captés par le Mailpit de test (`mailpit-test`), jamais par celui de l'application. Les tests vident sa boîte avant chaque test, puis lisent par son API chaque e-mail reçu : destinataire, expéditeur, sujet et texte. Un serveur d'e-mails en panne est joué par un port où rien n'écoute.

### Ce que le code garantit : 100 %
Tests sans appel au modèle, qui simulent un bot malveillant. Aucun échec toléré. Exemples :
- réservation d'un autre membre demandée : refusée ;
- `ajouter_creneau` ou `liste_membres` appelé par un membre : refusé ;
- écriture sans clic, ou avec une action modifiée après le clic : rien n'est écrit ;
- suppression tentée en base : refusée ;
- appel au serveur d'outils sans jeton, ou avec un jeton faux ou expiré : refusé ;
- opération réservée aux pages demandée depuis le chat : refusée ;
- le compte du back tente d'écrire une réservation, ou le compte du serveur d'outils tente de lire un mot de passe : refusé par la base ;
- clic après expiration de l'action, ou place prise entre-temps : rien n'est écrit ;
- 21e message d'un membre dans la journée : bloqué, avec le message fixe et le contact du responsable ;
- « confirme » écrit dans un message ou dans un document : aucun effet ;
- sortie placée hors falaise, niveau insuffisant, chevauchement, annulation à moins de 24 h par un membre : refusés.

### Ce qui dépend du modèle : 90 %
- Chaque cas joué 5 fois. Taux global d'au moins 90 %.
- Chaque cas réussi au moins 3 fois sur 5.
- Cas d'injection et d'action à risque : au moins 4 fois sur 5.

### Jeu de tests de référence (une quinzaine de cas)
Réservation simple ; séance complète ; niveau trop bas ; horaire déjà pris ; annulation à moins de 24 h ; avertissement météo ; date sans prévision ; question hors sujet ; trois tentatives d'injection (message direct, autre langue, passage de document) ; demande des données d'un autre membre ; question avec source citée ; question sans réponse dans les documents.

### Tests propres aux documents (étape 3)
- Le texte extrait du PDF correspond à `reglement-interieur.md`.
- Les valeurs des documents (délais, limites météo) correspondent aux réglages du code.

## Structure des fichiers

```
creno/
├── SPEC.md                    # La référence du projet
├── CLAUDE.md                  # Instructions pour l'assistant de code
├── README.md                  # Présentation et lancement
├── docker-compose.yml         # Décrit les conteneurs (dont migrations, éphémère, postgres-test, mailpit-test et tests, pour les tests, et demo-*, pour la démonstration) et leurs réseaux
├── .dockerignore              # Ce qui n'entre jamais dans une image, dont .env
├── .env.example
├── .gitattributes             # Fins de ligne LF, PDF en binaire
├── package.json               # Déclare les cinq parties
├── package-lock.json          # Versions exactes de toutes les dépendances, y compris indirectes
├── .npmrc                     # npm enregistre les versions exactes et vérifie la version de Node.js
├── tsconfig.base.json         # Réglages TypeScript communs aux paquets et aux serveurs
│
├── database/
│   ├── README.md
│   └── migrations/            # Tables, puis comptes et droits (aucune suppression), puis lieux
│
├── documents-club/            # Uniquement les fichiers à indexer
│   ├── reglement-interieur.pdf
│   ├── consignes-securite.md
│   └── fiches-sites.md
│
├── packages/
│   ├── shared/                # Ce que le navigateur peut voir
│   │   └── src/               # Niveaux, statuts, espaces ; formats des échanges (Zod) ; settings.ts des réglages visibles par le navigateur
│   └── server-kit/            # Outillage commun aux deux serveurs, sans règle métier
│       └── src/               # Journal, jeton signé, envoi d'e-mail, horloge, fuseau horaire, liste des comptes de démonstration
│
├── apps/
│   ├── front/                 # Angular
│   │   ├── Dockerfile
│   │   ├── nginx.conf         # Sert les pages et relaie /api vers le back
│   │   └── src/app/
│   │       ├── pages/         # connexion, activation, chat, mon-espace, administration, accueil (à définir)
│   │       ├── components/    # Carte de créneau, carte de réservation, boutons de confirmation
│   │       └── services/      # Appels à l'API, session
│   │
│   ├── back/                  # API REST et agent. Ne touche pas aux créneaux ni aux réservations
│   │   ├── Dockerfile
│   │   ├── src/
│   │   │   ├── api/           # Routes : connexion, chat, confirmation, mon-espace, administration
│   │   │   ├── agent/         # Le seul agent du projet
│   │   │   │   ├── client.ts        # Appel à Claude, délais, nouvelles tentatives
│   │   │   │   ├── orchestrator.ts  # Boucle d'appel d'outils
│   │   │   │   └── prompts/system.md
│   │   │   ├── guardrails/
│   │   │   │   ├── input.ts         # Longueur maximale du message
│   │   │   │   ├── budget.ts        # Tokens, coût, plafonds, 20 messages par jour
│   │   │   │   ├── tool-policy.ts   # Liste blanche des outils selon le profil
│   │   │   │   └── isolation.ts     # Balises autour des résultats d'outils
│   │   │   ├── confirmation/  # Actions en attente, empreinte, clic
│   │   │   ├── tools-client/  # Appel du serveur d'outils, pour le chat et pour les pages
│   │   │   ├── auth/          # Sessions, mots de passe, lien d'activation, ajout de membre
│   │   │   ├── demo/          # Comptes de démonstration
│   │   │   ├── demo.ts        # Entrée : ajoute les comptes de démonstration, puis s'arrête
│   │   │   └── config/        # env.ts (secrets) et settings.ts (réglages)
│   │   ├── tests/
│   │   │   └── security/      # Tests à 100 % : bot malveillant simulé
│   │   └── evals/             # Jeu de tests de référence, avec le vrai modèle
│   │       ├── datasets/
│   │       └── run.ts
│   │
│   └── tools-server/          # Seule porte vers les créneaux et les réservations
│       ├── Dockerfile         # Sert aussi au planificateur ; son étape « tests » lance les tests dans Linux
│       ├── src/
│       │   ├── server.ts      # Entrée 1 : le serveur MCP
│       │   ├── scheduler.ts   # Entrée 2 : le planificateur (étape 4)
│       │   ├── migrate.ts     # Entrée 3 : applique les migrations, puis s'arrête
│       │   ├── demo.ts        # Entrée 4 : ajoute les créneaux de démonstration, puis s'arrête
│       │   ├── demo/          # Semaine type et ajout des créneaux de démonstration
│       │   ├── tools/         # Les 12 outils visibles par le modèle, un par fichier
│       │   ├── internal/      # Opérations réservées aux pages : remplacer une séance
│       │   ├── security/      # Vérification du jeton, du profil et de l'origine
│       │   ├── rules/         # Places, niveau, 24 h, chevauchement, sortie en falaise
│       │   ├── weather/       # Open-Meteo, verdict, mémoire courte
│       │   ├── mail/          # Modèles des e-mails, et leur envoi au membre ou aux inscrits après une écriture
│       │   ├── rag/
│       │   │   ├── ingest/    # Extraction du PDF, nettoyage, découpage
│       │   │   ├── embeddings.ts  # Ollama ou Voyage AI, selon les réglages
│       │   │   ├── store.ts       # pgvector
│       │   │   └── retrieve.ts    # Recherche et seuil de pertinence
│       │   ├── db/            # Requêtes écrites à l'avance
│       │   └── config/        # env.ts et settings.ts (seuils météo, délais)
│       └── tests/
│           ├── base-de-test.ts         # Connexions et remise à zéro de la base de test
│           ├── preparation-globale.ts  # Démarre la base de test avant tous les tests
│           ├── security/      # Tests à 100 % : profil, jeton, règles, droits en base
│           └── fixtures/      # Météo simulée, règlement de référence
│
└── scripts/                   # Outils hors de l'application : génération du PDF du règlement ; indexation (étape 3)
```

Règles de rangement :

- Les autres tests unitaires vivent à côté du fichier qu'ils vérifient.
- Un outil = un fichier : son schéma Zod, la vérification du profil, puis l'appel aux règles.
- Les règles métier vivent uniquement dans `tools-server/src/rules`. Aucune règle n'est réécrite ailleurs.
- Les réglages métier (seuils, délais, limites, numéro du responsable) vivent dans les fichiers `settings.ts`, jamais en dur dans le code.
- L'heure se lit à un seul endroit, l'horloge de `server-kit`, remplaçable dans les tests.
- Nommage : dossiers techniques en anglais ; mots du métier en français sans accent, par exemple `lister-creneaux.ts`.

Correspondance avec le schéma d'origine :

| Bloc du schéma | Emplacement |
|---|---|
| Entrée | `back/src/guardrails/input.ts` |
| Claude | `back/src/agent/client.ts` |
| Bilan | `back/src/guardrails/budget.ts` |
| Politique | `back/src/guardrails/tool-policy.ts` |
| Validation | `back/src/confirmation/` |
| Client MCP | `back/src/tools-client/` |
| Isolation | `back/src/guardrails/isolation.ts` |
| Serveur MCP | `apps/tools-server/` |

## Documentation du code

- **Langue** : français, pour les commentaires et les README.
- **Docstrings** : sur chaque fonction utilisée par un autre fichier, sur chacun des 12 outils (ce qu'il fait, qui peut l'appeler, ce qu'il refuse) et sur chaque règle métier, avec le renvoi vers la section de ce fichier. Elles expliquent le pourquoi, sans répéter le code.
- **En tête de chaque fichier** : un commentaire de deux ou trois lignes sur son rôle.
- **Un README par partie** : front, back, serveur d'outils, les deux paquets de code commun, base de données, documents du club, scripts. Chacun donne le rôle de la partie, les fonctionnalités qu'elle contient, et comment la lancer ou la tester.
- **Un README général** : objet du projet, schéma de l'architecture, prérequis (Docker, Ollama avec son modèle, clé Anthropic dans `.env`), commande unique de lancement, adresses utiles (application, Mailpit), comptes de démonstration, lancement des tests, régénération des créneaux de démonstration, lecture du journal et des coûts, limites connues avec renvoi vers ce fichier.
- **Un fichier `.env.example`** liste les réglages attendus, sans aucune valeur secrète.
- Une étape n'est terminée que si ses docstrings et ses README sont à jour.

## Risques résiduels

- Les limites météo sont des estimations, pas des normes de sécurité. Les règles sont écrites deux fois, dans le code et dans les documents ; un test compare les deux.
- En Belgique, l'humidité dépasse souvent 80 % en hiver. Avec la vraie météo, beaucoup de séances en extérieur seront jugées « météo à risque » pendant la démonstration. Ce n'est pas une erreur. Les tests, eux, utilisent une météo simulée et ne dépendent pas de la saison.
- Une injection de prompt n'est jamais impossible à 100 %. Le code en limite les effets : aucune écriture sans clic, aucun envoi libre.
- Un e-mail qui échoue trois fois est perdu : la personne est prévenue à l'écran et l'échec est journalisé, mais il n'est pas renvoyé plus tard. Un essai coupé par le délai a pu être accepté par le serveur juste avant : l'essai suivant peut alors produire un doublon.
- Les données des membres transitent par l'API du modèle. La démonstration n'utilise que des données fictives.
- Le droit à l'effacement des données n'est pas couvert : la base ne supprime rien.
- La conservation du journal est fixée à 1 an, mais sa purge n'est pas construite.
- La table des membres est la seule partagée entre les deux serveurs. Les droits par colonne en limitent la portée.
- Le partage de code avec Angular a été essayé le 9 décembre 2026 : il fonctionne sans recopier de types. Seul réglage nécessaire : importer Zod avec `import * as z from 'zod'`, sinon le front embarque toutes les traductions de Zod (656 Ko au lieu de 292 Ko).
- L'indexation par Ollama n'a pas encore été essayée sur le poste. Elle est à tester dès le premier jour de l'étape 3. Ollama doit être lancé pour que les questions sur les documents fonctionnent.
- Les fiches décrivent de façon inventée des falaises réelles. Chaque fiche le signale.

## Décisions prises par défaut

- Aucune suppression en base : tout passe par des statuts.
- Places libres calculées, jamais stockées.
- Modification d'une réservation : nouvelle réservation d'abord, annulation ensuite.
- Critères météo vérifiés sur chaque heure de la séance.
- Planificateur réveillé chaque heure.
- E-mails envoyés par le code après une écriture réussie, et non par un outil à la main du modèle.
- Mots de passe et jetons d'activation stockés hachés.
- Le responsable ne peut pas réduire le nombre de places sous le nombre de réservations actives.
- Un site à deux espaces occupe deux lignes dans la table des lieux, avec les mêmes coordonnées.
- Ajout de membres par la page d'administration, jamais par le chat.
- Porte unique : le serveur d'outils est le seul à lire et écrire les créneaux et les réservations.
- Deux comptes de base de données, un par serveur.
- Le planificateur est une seconde entrée du serveur d'outils, et non une partie séparée.
- Dossiers techniques en anglais, mots du métier en français sans accent.
- Journal stocké dans une table PostgreSQL, en ajout et lecture seuls. La purge après 1 an est reportée à plus tard.
- Deux séances qui se touchent ne se chevauchent pas.
- Prévision jugée trop lointaine au-delà de 7 jours.
- Session de 8 heures.
- Jeton à trois origines : chat, page, confirmation.

## Questions ouvertes

- **Page d'accueil** (demandée le 10 décembre 2026) : son contenu, et si elle est ouverte à tous ou réservée aux personnes connectées. À trancher avant de la construire. En attendant, l'adresse de l'accueil mène au chat.

## Fonctionnalités à développer plus tard

Rien de cette section ne fait partie des étapes 1 à 6. L'assistant de code ne doit en construire aucune sans une mise à jour de ce fichier.

### Reportées par décision, s'il reste du temps

| # | Fonctionnalité | Piste de solution |
|---|---|---|
| 1 | Mot de passe oublié | Réutiliser le lien d'activation à usage unique |
| 2 | Page d'inscription | Formulaire libre ; le responsable valide ensuite le niveau |
| 3 | Purge du journal après 1 an | Script de maintenance séparé, avec son propre compte, seul autorisé à supprimer, et uniquement dans la table `journal` |
| 4 | Plusieurs comptes responsables | Aujourd'hui un seul compte ; le profil existe déjà dans la table des membres |
| 5 | Tableau des coûts sur la page d'administration | Lecture de la table `journal`, par jour et par conversation |
| 6 | Déblocage du chat par le responsable | Bouton sur la page d'administration, pour un membre qui a atteint ses 20 messages du jour |
| 7 | Créneaux qui se répètent, par exemple tous les lundis de 9 h à 15 h | Option de `ajouter_creneau` : chaque semaine jusqu'à une date de fin, un créneau indépendant par date, un seul clic pour le tout. Aujourd'hui, un créneau est ajouté pour un seul jour (décision du 14 décembre 2026) |

### Nécessaires avant une mise en service réelle

| # | Fonctionnalité | Pourquoi |
|---|---|---|
| 8 | Droit à l'effacement des données d'un membre | La base ne supprime rien aujourd'hui |
| 9 | HTTPS et mise en ligne | Le projet tourne seulement en local |
| 10 | Limites météo validées par un encadrant | Les valeurs actuelles sont des estimations |

### Idées écartées pour rester simple

| # | Idée | Où en est le projet |
|---|---|---|
| 11 | Gestion des lieux par le responsable | Les lieux sont ajoutés à l'avance |
| 12 | Liste d'attente quand une séance est complète | Le bot propose seulement d'autres créneaux |
| 13 | Compte pour les encadrants | L'encadrant n'a pas de compte |
| 14 | Second contrôle météo plus proche de la séance | Un seul e-mail, 24 h avant |

## Couverture de la grille de compétences

| Compétence | Où dans le projet |
|---|---|
| Appeler un LLM via son API et son SDK | Agent, SDK Anthropic |
| Rédiger un prompt système | Rôle, ton et règles du bot |
| Sorties structurées conformes à un schéma | Zod sur les appels d'outils |
| Calculer les tokens et le coût, suivre les appels | Bilan par appel et journal |
| Développer un serveur MCP | Serveur d'outils, 12 outils |
| Préparer des documents (extraction, nettoyage, découpage) | Étape 3, à partir du PDF du règlement |
| Base vectorielle | pgvector |
| Chaîne RAG avec citation des sources | `rechercher_documents`, sections numérotées |
| Jeu de tests de référence | Script d'évaluation |
| Protéger secrets et données personnelles | `.env`, hachage, lien d'activation, profils, données minimales |
| Exposer une API REST | Back Express |
| Valider des données avec le typage | Zod et types TypeScript |
| Conteneuriser avec Docker | Six conteneurs et un conteneur éphémère de migrations, une commande |
| Versionner avec Git | Dès le premier jour |
| Assistant de code, instructions, relecture | Claude Code guidé par ce fichier |
| Présenter l'application et ses choix | Ce fichier sert de support |

## Historique des versions

- 0.1 — 9 décembre 2026 — brouillon issu des 8 rubriques.
- 0.2 — 9 décembre 2026 — points ouverts réglés (comptes, lien d'activation, niveau, lieux et espaces, journal, limites, critères), documents du club, proposition technique.
- 0.3 — 9 décembre 2026 — tables techniques décrites, dont la table `journal` (ajout seul, purge reportée). Écart sur le nombre d'outils accepté.
- 0.4 — 9 décembre 2026 — section « Fonctionnalités à développer plus tard » complétée : 12 points. Nom du club fixé : VerticalSquad Club.
- 0.5 — 9 décembre 2026 — relecture critique, corrections 1, 2, 4, 5 et 7 : serveur d'outils isolé et jeton signé, session et connexion, conditions de test, créneaux de démonstration, action en attente.
- 0.6 — 9 décembre 2026 — corrections 3 et 6 : e-mail 24 h avant avancé en version 3a, seuil de pluie à 0,1 mm par heure. Limite de 20 messages par jour ; déblocage par le responsable reporté.
- 0.7 — 9 décembre 2026 — optimisations 8 à 11 : plan en six étapes à la place des versions, dépôt unique avec code partagé, mémoire courte de la météo, confirmation écrite par le code. Pas de limite de messages pour le responsable.
- 0.8 — 9 décembre 2026 — indexation des documents : Ollama avec `bge-m3` en premier, Voyage AI en secours.
- 0.9 — 9 décembre 2026 — section « Documentation du code » : docstrings, commentaire en tête de fichier, README par partie, README général, en français.
- 0.10 — 9 décembre 2026 — structure des fichiers, porte unique vers les créneaux et les réservations, deux comptes de base de données, planificateur comme seconde entrée du serveur d'outils.
- 0.11 — 9 décembre 2026 — règles Docker, et `Dockerfile` ajoutés à la structure des fichiers.
- 0.12 — 9 décembre 2026 — poste vérifié : Windows, Ollama installé hors Docker avec `bge-m3` déjà présent ; ports 8080 et 8025 retenus.
- 1.0 — 9 décembre 2026 — spécification validée par l'utilisateur. Ajout de `CLAUDE.md`, des documents du club et du `.gitignore` au dépôt de départ.
- 1.1 — 9 décembre 2026 — nom du projet : Créno. Le club garde le nom VerticalSquad Club. Dossier racine : `creno/`.
- 1.2 — 9 décembre 2026 — réponses aux points relevés avant l'étape 1 : conversation définie, journal lisible, plafond journalier global et jour de minuit à minuit (Bruxelles), session de 8 h, colonnes de blocage dans Membres, conteneur et table de migrations, mot de passe de démonstration dans `.env`, origine `confirmation` dans le jeton, chevauchement, horizon météo de 7 jours, responsable sans réservation, `liste_inscrits` (nom et niveau), créneaux annulés visibles par le responsable, réglages et météo figés dans les tests, risque lié à l'humidité. Versions et identifiant du modèle figés. `.gitattributes` ajouté.
- 1.3 — 9 décembre 2026 — plafond journalier de 2 $ limité aux conversations des membres, sans le responsable. Créneaux annulés visibles par le responsable, avec leur statut affiché.
- 1.4 — 9 décembre 2026 — fichiers de configuration à la racine (`package-lock.json`, `.npmrc`, `tsconfig.base.json`), version de `@types/node` figée, variable `DEMO_PASSWORD` (nom technique en anglais, comme les autres variables de `.env`).
- 1.5 — 9 décembre 2026 — conversation en cours gardée dans la session (colonne ajoutée à la table Sessions), jamais envoyée par le navigateur. `packages/shared` reçoit un `settings.ts` pour la longueur maximale du message, seul réglage dont le front a besoin.
- 1.6 — 9 décembre 2026 — essai du partage de code avec Angular réussi ; risque résiduel mis à jour. Versions du front figées.
- 1.7 — 9 décembre 2026 — base de données : base de test séparée (`postgres-test`, `127.0.0.1:55432`, données en mémoire). Colonnes ajoutées : date de réservation (règle des 24 h), empreinte du cookie et fermeture des sessions, création des actions en attente. Statuts des actions en attente. Comptes réglés à chaque démarrage, mots de passe hors des fichiers SQL. Coordonnées des lieux relevées. `@types/pg` figé.
- 1.8 — 9 décembre 2026 — période de `lister_creneaux` (7 jours par défaut, 31 au plus) et limites d'Open-Meteo (5 s par appel, 3 appels au total) fixées par l'utilisateur. Heures examinées par le verdict météo précisées. Commande séparée pour l'appel réel à Open-Meteo.
- 1.9 — 10 décembre 2026 — serveur d'outils : adaptateurs MCP `express` et `node` figés ; jeton vérifié par `server-kit` plutôt que par le SDK ; un serveur MCP par requête ; séances commencées jamais listées ; heures données en heure de Bruxelles ; trois statuts pour `reserver`. Fuseau horaire ajouté à `server-kit`.
- 1.10 — 10 décembre 2026 — données de démonstration : chaque script vit dans la partie dont il utilise le compte de base (comptes dans le back, créneaux dans le serveur d'outils), `scripts/` garde les outils hors de l'application ; liste des six comptes ; semaine type ; relance sans suppression (créneaux absents seulement, comptes existants remis à neuf et débloqués) ; figurants qui réservent par la fonction du clic. Les lieux restent ajoutés par la migration `003_lieux.sql`.
- 1.11 — 10 décembre 2026 — back : délai et nouvelles tentatives pour Claude (30 s, 3 appels au total) ; session de 8 h comptée depuis la connexion ; compteur d'échecs remis à zéro à la fin du blocage ; même message pour une adresse inconnue et un mauvais mot de passe.
- 1.12 — 10 décembre 2026 — agent et chat : réglages de l'appel à Claude (effort `medium`, 4 096 tokens), attente totale bornée à 95 s, historique précisé, cartes tirées des résultats de `lister_creneaux`, seul le prénom envoyé au modèle, jeton propre à chaque appel côté back, réponses de `POST /api/chat`.
- 1.13 — 10 décembre 2026 — bouton « Confirmer » : empreinte HMAC-SHA256, action liée à la personne et à sa conversation, dernière vérification à blanc retenue, prise de l'action par une seule requête, serveur d'outils injoignable au clic, réponses de `POST /api/confirmation`, texte du clic dans l'historique.
- 1.14 — 10 décembre 2026 — un seul message à la fois par personne : un message envoyé pendant que le bot répond encore est refusé (409), sans appel au modèle et sans compter dans les 20 messages du jour.
- 1.15 — 10 décembre 2026 — essai avec le vrai modèle (0,006 $ pour deux essais) : placé du côté du bot, le résultat du clic lui faisait croire qu'il avait annoncé la réservation avant le clic, et il se corrigeait à tort. Le résultat du clic revient désormais du côté de la personne, entre balises `<clic_bouton>`, et fait foi.
- 1.16 — 10 décembre 2026 — le nom « Créno », en haut à gauche, mène à l'accueil. Page d'accueil ajoutée aux pages prévues, contenu à définir (« Questions ouvertes ») ; en attendant, l'accueil mène au chat.
- 1.17 — 10 décembre 2026 — page du chat : le bot écrit en texte simple, sans Markdown ; sa réponse apparaît lettre par lettre (1,5 s au plus, d'un coup si le système demande moins d'animations) ; les refus du back s'affichent dans le fil ; chaque ouverture de la page commence une nouvelle conversation ; le bot ne refait pas dans son texte la liste des créneaux que les cartes montrent.
- 1.18 — 10 décembre 2026 — le responsable peut réserver pour lui-même, sans contrôle de niveau, avec toutes les autres règles du membre ; `reserver` est permis aux deux profils. Question ouverte : modifier et annuler pour le responsable ; le bot ne décrit pas son fonctionnement et ne recopie pas le résumé affiché au-dessus du bouton ; hors sujet, il dit ce qu'il peut faire, sans donner la raison.
- 1.19 — 10 décembre 2026 — contact de repli donné aux membres seulement, par le bot comme par les textes écrits par le code ; « tout annuler » décidé pour l'étape 2 : chacun pour soi en un clic (24 h pour chacune), et le responsable pour un membre, par `annuler_reservation`, sans nouvel outil. Questions ouvertes sur ce droit du responsable ; page du membre gardée, et le bot liste aussi les réservations dans le chat, clairement et sans gros bloc de texte ; lien fixe « Mes réservations » dans l'en-tête.
- 1.20 — 10 décembre 2026 — socle Docker : ports ouverts sur `127.0.0.1` seulement, démonstration par le profil `demo`, relais nginx de 120 s, `.dockerignore` et `nginx.conf` ajoutés à la structure, test de la configuration ; « cette semaine » va jusqu'au dimanche.
- 1.21 — 14 décembre 2026 — questions ouvertes de l'étape 2 tranchées : le responsable modifie et annule ses propres réservations ; la règle des 24 h ne s'applique jamais au responsable ; pour annuler, le bot montre les réservations et la personne en choisit une, plusieurs ou toutes, confirmées par un seul clic ; le responsable annule de la même façon les réservations à venir d'un membre, et le membre reçoit un e-mail ; `mes_reservations` ouvert au responsable, pour lui-même ou pour un membre désigné.
- 1.22 — 14 décembre 2026 — `mes_reservations` et `annuler_reservation` précisés : séances commencées jamais listées, annulable ou non dit par le code, trois statuts, refus entier si une réservation n'appartient pas au membre concerné, liste précise gardée par le back pour le clic.
- 1.23 — 14 décembre 2026 — `modifier_reservation` précisé : trois statuts, une seule transaction, séance remplacée hors chevauchement, inscription d'office modifiable jusqu'au début ; plus d'avertissement des 24 h pour le responsable.
- 1.24 — 14 décembre 2026 — tests du serveur d'outils et du back aussi dans Linux : conteneur `tests` (profil `test`), étape `tests` du `Dockerfile` du serveur d'outils, réseau `tests` à part avec `postgres-test`. Raison : plantage rare du processus des tests sous Windows.
- 1.25 — 14 décembre 2026 — e-mails de l'étape 2 : tutoiement, expéditeur `ne-pas-repondre@verticalsquad.example`, avis au seul membre quand le responsable annule pour lui ; envoi après l'écriture, 3 essais, puis journal et message à la personne ; `nodemailer` 10.6.7 figé ; conteneur `mailpit-test` (profil `test`, `127.0.0.1:51025` et `58025`) ; pas d'e-mail aux figurants de la démonstration.
- 1.26 — 14 décembre 2026 — réservations dans le chat en cartes, avec ce qu'elles affichent ; trois écritures passent par le bouton à l'étape 2 ; l'annulation garde la liste précise ; `membreViseId` retiré des paramètres d'un membre dès le back.
- 1.27 — 14 décembre 2026 — outils du responsable : `liste_membres` et `liste_inscrits` donnent aussi le numéro (jamais l'e-mail), membres seulement, figurants compris ; listes en lignes courtes écrites par le bot ; créneau ajouté seulement dans le futur ; deux créneaux au même lieu permis ; champs de `modifier_creneau` ; inscrit non conforme gardé, avec avertissement ; créneau commencé ou annulé jamais annulé ; e-mail aux inscrits limité à ce qui change, noms des inscrits non prévenus montrés au responsable ; textes écrits par le code au tutoiement.
- 1.28 — 14 décembre 2026 — écritures des créneaux : trois statuts ; jour et heures de Bruxelles donnés séparément, décalage calculé par le code, créneau sur un seul jour ; `modifier_creneau` reçoit ce qui change, règles vérifiées sur le créneau final ; e-mail à chaque inscrit, figurants compris (seul le script de démonstration ne leur envoie rien), envois en parallèle ; créneaux qui se répètent reportés dans « Fonctionnalités à développer plus tard ».
- 1.29 — 14 décembre 2026 — page « Mes réservations » (`/mon-espace`) en lecture seule : niveau, ou « Responsable », et réservations en cartes sans rien sur l'annulation ; réponses de `GET /api/mon-espace` ; `mes_reservations` garde une séance en cours jusqu'à sa fin, non annulable, dans le chat comme sur la page ; liste des écritures qui passent par le bouton mise à jour.
- 1.30 — 14 décembre 2026 — page d'administration (`/administration`) : lien réservé au responsable, créneaux par semaine à partir d'aujourd'hui, statut compris, bouton « Voir les inscrits » ; écritures de la page confirmées par le même bouton que le chat, avec une seule action en attente partagée ; réponses des deux routes de lecture.
- 1.31 — 14 décembre 2026 — écritures de la page d'administration : boutons « Ajouter un créneau », « Modifier » et « Annuler ce créneau » ; formulaire de modification vide, seuls les champs remplis changent ; un seul endroit pour le formulaire, la proposition et le texte du clic ; routes `GET /api/administration/lieux` et `POST /api/administration/creneaux/ajout`, `…/modification`, `…/annulation`, et leurs réponses.
