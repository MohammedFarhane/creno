# Image du front (SPEC.md, « Docker »). Angular est compilé, puis servi par nginx, qui relaie aussi /api vers
# le back : le navigateur ne parle qu'à une seule adresse. Construite depuis la racine du dépôt.

# --- Étape 1 : compilation d'Angular ------------------------------------------------
FROM node:24.15.0-bookworm-slim AS construction
WORKDIR /app
# Les package.json d'abord : tant qu'ils ne changent pas, Docker réutilise l'installation déjà faite.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/server-kit/package.json packages/server-kit/
COPY apps/tools-server/package.json apps/tools-server/
COPY apps/back/package.json apps/back/
COPY apps/front/package.json apps/front/
RUN npm ci --include-workspace-root --workspace=@creno/shared --workspace=@creno/front
COPY packages/shared packages/shared
COPY apps/front apps/front
RUN npm run build -w @creno/shared -w @creno/front

# --- Étape 2 : nginx sert les pages ----------------------------------------------------
# Version « unprivileged » : nginx tourne sans droits d'administrateur et écoute sur le port 8080.
FROM nginxinc/nginx-unprivileged:1.31.7-alpine
COPY apps/front/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=construction /app/apps/front/dist/front/browser /usr/share/nginx/html
EXPOSE 8080
