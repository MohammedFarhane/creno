# Image du back (SPEC.md, « Docker »). Construite depuis la racine du dépôt : elle a besoin des paquets partagés.
# Debian (bookworm-slim) plutôt qu'Alpine : argon2, qui hache les mots de passe, fournit du code natif
# déjà compilé pour ce système.
# La même image sert au script des comptes de démonstration.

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
RUN npm ci --include-workspace-root --workspace=@creno/shared --workspace=@creno/server-kit --workspace=@creno/back
COPY packages/shared packages/shared
COPY packages/server-kit packages/server-kit
COPY apps/back apps/back
# La compilation du back copie aussi prompts/system.md, les consignes du bot.
RUN npm run build -w @creno/shared -w @creno/server-kit -w @creno/back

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
RUN npm ci --omit=dev --workspace=@creno/shared --workspace=@creno/server-kit --workspace=@creno/back \
  && npm cache clean --force
COPY --from=construction /app/packages/shared/dist packages/shared/dist
COPY --from=construction /app/packages/server-kit/dist packages/server-kit/dist
COPY --from=construction /app/apps/back/dist apps/back/dist
# Le programme tourne avec le compte « node » de l'image, sans droits d'administrateur.
USER node
WORKDIR /app/apps/back
EXPOSE 3200
CMD ["node", "dist/server.js"]
