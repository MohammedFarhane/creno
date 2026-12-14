# Image du serveur d'outils (SPEC.md, « Docker »). Construite depuis la racine du dépôt :
# elle a besoin des paquets partagés et des fichiers de database/migrations.
# La même image sert au conteneur éphémère « migrations » et aux créneaux de démonstration.
# Son étape « tests » sert au conteneur des tests dans Linux (profil « test » de docker-compose.yml).

# --- Étape 1 : compilation du TypeScript ------------------------------------------
FROM node:24.15.0-bookworm-slim AS construction
WORKDIR /app
# Les package.json d'abord : tant qu'ils ne changent pas, Docker réutilise l'installation déjà faite.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/server-kit/package.json packages/server-kit/
COPY apps/tools-server/package.json apps/tools-server/
COPY apps/back/package.json apps/back/
COPY apps/front/package.json apps/front/
RUN npm ci --include-workspace-root --workspace=@creno/shared --workspace=@creno/server-kit --workspace=@creno/tools-server
COPY packages/shared packages/shared
COPY packages/server-kit packages/server-kit
COPY apps/tools-server apps/tools-server
RUN npm run build -w @creno/shared -w @creno/server-kit -w @creno/tools-server

# --- Étape réservée aux tests du serveur d'outils et du back, dans Linux -------------
# Placée avant l'étape finale : l'image construite par défaut reste celle du serveur d'outils.
# Les tests du back importent ceux du serveur d'outils : les deux parties sont dans la même image.
# Tout est installé et copié avec le compte « node », sans droits d'administrateur.
FROM node:24.15.0-bookworm-slim AS tests
RUN mkdir /app && chown node:node /app
USER node
WORKDIR /app
COPY --chown=node:node package.json package-lock.json tsconfig.base.json ./
COPY --chown=node:node packages/shared/package.json packages/shared/
COPY --chown=node:node packages/server-kit/package.json packages/server-kit/
COPY --chown=node:node apps/tools-server/package.json apps/tools-server/
COPY --chown=node:node apps/back/package.json apps/back/
COPY --chown=node:node apps/front/package.json apps/front/
RUN npm ci --include-workspace-root --workspace=@creno/shared --workspace=@creno/server-kit \
  --workspace=@creno/tools-server --workspace=@creno/back
COPY --chown=node:node packages/shared packages/shared
COPY --chown=node:node packages/server-kit packages/server-kit
COPY --chown=node:node apps/tools-server apps/tools-server
COPY --chown=node:node apps/back apps/back
COPY --chown=node:node database/migrations database/migrations
# Deux tests comparent les réglages à la SPEC et aux consignes du club.
COPY --chown=node:node SPEC.md ./
COPY --chown=node:node documents-club/consignes-securite.md documents-club/
# Les tests importent les paquets communs compilés, comme sur le poste.
RUN npm run build -w @creno/shared -w @creno/server-kit
CMD ["npm", "run", "test", "-w", "@creno/tools-server", "-w", "@creno/back"]

# --- Étape 2 : l'image lancée, sans les outils de compilation ----------------------
FROM node:24.15.0-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/server-kit/package.json packages/server-kit/
COPY apps/tools-server/package.json apps/tools-server/
COPY apps/back/package.json apps/back/
COPY apps/front/package.json apps/front/
RUN npm ci --omit=dev --workspace=@creno/shared --workspace=@creno/server-kit --workspace=@creno/tools-server \
  && npm cache clean --force
COPY --from=construction /app/packages/shared/dist packages/shared/dist
COPY --from=construction /app/packages/server-kit/dist packages/server-kit/dist
COPY --from=construction /app/apps/tools-server/dist apps/tools-server/dist
COPY database/migrations database/migrations
# Le programme tourne avec le compte « node » de l'image, sans droits d'administrateur.
USER node
WORKDIR /app/apps/tools-server
EXPOSE 3100
CMD ["node", "dist/server.js"]
