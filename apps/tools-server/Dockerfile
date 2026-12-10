# Image du serveur d'outils (SPEC.md, « Docker »). Construite depuis la racine du dépôt :
# elle a besoin des paquets partagés et des fichiers de database/migrations.
# La même image sert au conteneur éphémère « migrations » et aux créneaux de démonstration.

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
