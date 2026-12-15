# Créno

Créno est un chatbot de réservation de séances pour un club d'escalade fictif, le **VerticalSquad Club**. Les membres consultent les créneaux et réservent en discutant avec le bot ; le responsable du club gère les créneaux de la même façon.

Projet de formation. Toutes les données (club, membres, adresses, numéro de téléphone) sont fictives.

## Ce que fait l'application

Le développement s'est arrêté à la fin de l'étape 2 (décision du 15 décembre 2026).

**Un membre**, connecté avec son adresse et son mot de passe :

- consulte les créneaux à venir dans le chat, avec les places libres, le niveau demandé et, pour une séance en extérieur, le verdict météo ;
- réserve, modifie et annule ses propres réservations, par le chat ;
- voit ses réservations à venir sur la page « Mes réservations ».

**Le responsable** (un seul compte) :

- ajoute, modifie et annule les créneaux, par le chat ;
- réserve, modifie et annule ses propres réservations, par le chat ;
- consulte la liste des membres et les inscrits d'un créneau ;
- annule les réservations d'un membre ;
- voit les créneaux de la semaine, annulés compris, et leurs inscrits sur la page « Administration », en lecture seule ;
- suit la consommation du bot sur la page « Coûts » : appels au modèle, tokens et coût, jour par jour, et le coût du jour face au plafond de 2 $.

**Garde-fous** :

- Le bot propose ; rien n'est écrit en base avant un clic sur le bouton « Confirmer ». Un « oui » dans le chat ne suffit pas.
- Le code décide, le modèle explique : places libres, niveau, délai de 24 h, chevauchements et verdict météo sont calculés par le serveur d'outils.
- L'identité vient de la session, jamais d'un paramètre donné par le modèle.
- La base ne supprime jamais rien : tout passe par des statuts.
- Après une écriture, le code envoie lui-même les e-mails (confirmation, modification, annulation). Le modèle ne peut pas envoyer d'e-mail.
- Un membre a droit à 20 messages par jour. Deux plafonds de coût arrêtent le bot : 0,10 $ par conversation et 2 $ par jour pour l'ensemble des membres (le responsable n'y entre pas).

## Architecture

```
 Navigateur
     │
     ▼
 front  (Angular, servi par nginx, port 8080)
     │  /api
     ▼
 back  (Express : API, sessions, agent) ────────►  Claude (API Anthropic, modèle claude-haiku-5-5)
     │  MCP + jeton signé de 60 secondes
     ▼
 serveur d'outils  (seule porte vers les créneaux et les réservations)
     │                    │                     │
     ▼                    ▼                     ▼
 PostgreSQL           Open-Meteo            Mailpit
 (2 comptes,          (prévisions)          (faux serveur d'e-mails, port 8025)
  aucun droit de suppression)
```

- Le **back** lit et écrit les membres, les sessions, les actions en attente et le journal. Il ne touche jamais aux créneaux ni aux réservations : il passe par le serveur d'outils, pour le chat comme pour les pages.
- Le **serveur d'outils** expose 11 outils au modèle, un par fichier. Chaque appel porte un jeton signé par le back, qui donne l'identité et le profil de la personne.

| Partie | Rôle | Détails |
|---|---|---|
| `apps/front` | Pages : connexion, chat, « Mes réservations », administration, coûts | [README](apps/front/README.md) |
| `apps/back` | API REST, sessions, agent et garde-fous, bouton « Confirmer » | [README](apps/back/README.md) |
| `apps/tools-server` | Serveur MCP : outils, règles métier, météo, e-mails | [README](apps/tools-server/README.md) |
| `packages/shared` | Formats des échanges (schémas Zod), communs au navigateur et aux serveurs | [README](packages/shared/README.md) |
| `packages/server-kit` | Outillage des deux serveurs : journal, jeton, horloge, fuseau horaire, e-mails, comptes de démonstration | [README](packages/server-kit/README.md) |
| `database` | Migrations : tables, comptes et droits, lieux | [README](database/README.md) |

La spécification du projet (`SPEC.md`) n'est pas publiée dans ce dépôt. Les commentaires du code y renvoient par le nom de ses sections.

## Prérequis

- **Docker Desktop**, lancé.
- **Une clé d'API Anthropic**, à placer toi-même dans le fichier `.env`. Ne la colle jamais dans une conversation, un message ou un commit.
- **Node.js 24.15** (de 24.15.0 à 24.x), seulement pour lancer les tests ou compiler hors de Docker.

Ollama n'est pas nécessaire : il servait à la recherche dans les documents du club (étape 3), qui n'a pas été construite.

Les ports 3000 et 5432 du poste ne sont pas utilisés par Créno.

## Lancer le projet (PowerShell, depuis la racine du dépôt)

Une seule fois, crée le fichier `.env`, puis remplis chaque valeur dans un éditeur. Le fichier `.env.example` explique chaque ligne et donne une commande pour générer les mots de passe et le secret.

```powershell
Copy-Item .env.example .env
```

Lancer l'application (la première fois, la construction des images prend quelques minutes) :

```powershell
docker compose up -d --build
```

Ajouter les comptes puis les créneaux de démonstration :

```powershell
docker compose run --rm demo-comptes
docker compose run --rm demo-creneaux
```

Arrêter l'application, sans rien effacer :

```powershell
docker compose down
```

## Adresses utiles

| Adresse | Contenu |
|---|---|
| http://localhost:8080 | L'application |
| http://localhost:8025 | Mailpit : les e-mails envoyés par Créno. Aucun e-mail ne part vers une vraie adresse |

## Comptes de démonstration

| Nom | Adresse | Profil | Niveau |
|---|---|---|---|
| Léa Martin | `lea.martin@verticalsquad.example` | membre | intermédiaire |
| Tom Dubois | `tom.dubois@verticalsquad.example` | membre | débutant |
| Zoé Lambert | `zoe.lambert@verticalsquad.example` | membre | professionnel |
| Marc Petit (figurant) | `marc.petit@verticalsquad.example` | membre | débutant |
| Sophie Renard (figurant) | `sophie.renard@verticalsquad.example` | membre | intermédiaire |
| Claire Dumont | `claire.dumont@verticalsquad.example` | responsable | — |

Mot de passe commun : la valeur de `DEMO_PASSWORD` dans ton `.env`. Les figurants occupent des places dans les créneaux de démonstration.

## Régénérer les créneaux de démonstration

Les créneaux de démonstration sont calculés à partir du jour où le script est lancé : une semaine type sur 4 semaines, une séance de dernière minute et un atelier de 2 places déjà complet. Relance le script pour ajouter les créneaux des jours à venir. Il n'ajoute que les créneaux absents et ne supprime rien.

```powershell
docker compose run --rm demo-creneaux
```

Repartir d'une base vide, par exemple avant une présentation. **Attention** : `down -v` efface toute la base de Docker (réservations, messages, journal et coûts), sans retour possible. La base de test n'est pas touchée.

```powershell
docker compose down -v
docker compose up -d
docker compose run --rm demo-comptes
docker compose run --rm demo-creneaux
```

## Lancer les tests

Les tests n'appellent jamais le vrai modèle : un faux modèle joue Claude, y compris un Claude malveillant. Ils utilisent une base de test, une horloge fixe, une météo simulée et un Mailpit de test, démarrés par Docker. **Docker Desktop doit être lancé.**

```powershell
npm ci                                                   # une seule fois : installe les dépendances
npm run build                                            # compile tout : les tests importent shared et server-kit compilés
npm run test                                             # tous les tests, partie par partie
docker compose --profile test run --rm --build tests     # tests du serveur d'outils et du back, dans Linux
npm run typecheck                                        # vérification des types
```

`SPEC.md` reste sur le poste de l'auteur, hors de Git. Sur une copie neuve du dépôt, et dans le conteneur des tests, le seul test qui la lit (le modèle du back est celui de la SPEC) est sauté.

Sous Windows, le processus des tests s'arrête parfois brutalement (code 3221226505), sur un fichier différent à chaque fois. Aucun test n'échoue : relance le fichier ou la série. Dans le conteneur Linux, 10 lancements complets n'ont donné aucun arrêt.

Le détail des tests de chaque partie, et des erreurs volontaires qu'ils repèrent, est dans son README.

## Lire le journal et les coûts

Chaque message, réponse du bot, appel au modèle, appel d'outil, clic, refus et erreur est noté dans la table `journal` de la base. Les secrets y sont masqués.

Le plus simple : connecte-toi avec le compte du responsable et ouvre la page « Coûts » (http://localhost:8080/couts). Les requêtes ci-dessous lisent la même table directement.

Coût des appels au modèle, jour par jour :

```powershell
docker compose exec postgres psql -U postgres -d creno -c "SELECT (horodatage AT TIME ZONE 'Europe/Brussels')::date AS jour, count(*) AS appels, sum(tokens_entree) AS tokens_entree, sum(tokens_sortie) AS tokens_sortie, sum(cout_dollars) AS cout_dollars FROM journal WHERE type_evenement = 'appel_modele' GROUP BY jour ORDER BY jour;"
```

Les 20 derniers événements :

```powershell
docker compose exec postgres psql -U postgres -d creno -c "SELECT horodatage, type_evenement, left(contenu::text, 100) AS contenu FROM journal ORDER BY id DESC LIMIT 20;"
```