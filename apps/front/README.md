# @creno/front

Front Angular de Créno. Il ne parle qu'au back, par l'API REST ; il n'appelle jamais le modèle ni le serveur d'outils (`SPEC.md`, « Architecture »).

## État actuel : essai du code partagé (sous-étape 1.3)

Pour l'instant, le front contient une seule page provisoire. Elle prouve que le code de `@creno/shared` fonctionne dans Angular :

- elle affiche les libellés des niveaux et la longueur maximale d'un message, lus dans le paquet partagé ;
- elle valide un message trop long avec le schéma Zod partagé, dans le navigateur.

Les vraies pages (connexion, chat) arrivent à la sous-étape 1.9 ; activation, page du membre et administration aux étapes suivantes.

Prévues dans `src/app/` (`SPEC.md`, « Structure des fichiers ») :

| Dossier | Contenu |
|---|---|
| `pages/` | connexion, activation, chat, mon-espace, administration |
| `components/` | carte de créneau, boutons de confirmation |
| `services/` | appels à l'API, session |

## Choix techniques

- Angular 22, composants autonomes, sans `zone.js` (mode « zoneless », par défaut dans les nouveaux projets).
- Tests unitaires avec Vitest, lancés par `ng test`, dans un navigateur simulé (jsdom).
- Le paquet partagé est importé compilé (`packages/shared/dist`) : compile-le avant le front.

## Commandes (PowerShell, depuis la racine du dépôt)

```powershell
npm install                              # une seule fois
npm run build -w @creno/shared           # d'abord le paquet partagé
npm run start -w @creno/front            # serveur de développement : http://localhost:4200
npm run test -w @creno/front             # tests
npm run build -w @creno/front            # compilation vers apps/front/dist
```

Le port 4200 ne sert qu'au développement. Une fois dans Docker (sous-étape 1.10), le front sera servi sur le port 8080.
