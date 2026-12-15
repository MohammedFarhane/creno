# @creno/shared

Code commun que le navigateur peut voir. Le front, le back et le serveur d'outils l'importent tous les trois, pour parler le même langage.

Il ne contient **aucune règle métier** : comparer des niveaux, calculer des places ou juger la météo se fait uniquement dans `apps/tools-server/src/rules` (voir `SPEC.md`, « Structure des fichiers »).

## Contenu

| Fichier | Rôle |
|---|---|
| `src/settings.ts` | Réglages dont le front a besoin : longueur maximale d'un message (1 000 caractères), fuseau horaire (`Europe/Brussels`) |
| `src/domaine.ts` | Valeurs fermées du domaine et leurs libellés : niveaux, profils, espaces, types de créneau, statuts, origines de réservation, verdicts et critères météo |
| `src/echanges.ts` | Schémas Zod des échanges entre le front et le back (forme commune des erreurs, connexion, message du chat, réponse du chat, créneau et réservations affichés en cartes, action en attente, clic sur « Confirmer » ou « Annuler », page « Mes réservations », page « Coûts »), puis entre le back et le serveur d'outils (nom, description, paramètres et résultats de `lister_creneaux`, `reserver`, `mes_reservations`, `annuler_reservation`, `modifier_reservation`, et pour le responsable `lister_lieux`, `liste_membres`, `liste_inscrits`, `ajouter_creneau`, `modifier_creneau` et `annuler_creneau`) |
| `src/index.ts` | Point d'entrée : réexporte les trois fichiers |

Choix à retenir :

- **Objets stricts.** Tous les schémas refusent une clé inattendue. Un navigateur qui ajouterait `membreId` ou `conversationId` à un message est refusé : l'identité et la conversation viennent de la session (`SPEC.md`, « Règles à ne jamais enfreindre », n° 3). De même, un modèle qui glisserait `membreId` dans les paramètres de `reserver` voit son appel refusé : l'identité vient du jeton signé. Le seul membre qu'un outil accepte en paramètre est `membreViseId`, réservé au responsable : le back le retire des paramètres d'un membre, et le serveur d'outils le vérifie.
- **Description des outils partagée.** Le texte que le modèle lit pour chaque outil vit ici : le serveur d'outils le déclare, le back le présente au modèle, et les deux ne peuvent pas diverger.
- **Valeurs sans accent, libellés avec accents.** La base stocke `mur_exterieur`, l'écran affiche « Mur extérieur ».
- **Pas de type de Node.js** dans ce paquet : il doit aussi tourner dans le navigateur.

## Commandes (PowerShell, depuis la racine du dépôt)

```powershell
npm install                              # une seule fois
npm run test -w @creno/shared            # tests (Vitest)
npm run typecheck -w @creno/shared       # vérification des types, tests compris
npm run build -w @creno/shared           # compile vers packages/shared/dist
```

Les autres parties importent la version compilée : relance `build` après une modification.
