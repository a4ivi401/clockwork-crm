# syntax=docker/dockerfile:1
# Builds the React SPA and bakes it into the Caddy image.
FROM node:24-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM caddy:2-alpine
COPY caddy/Caddyfile /etc/caddy/Caddyfile
COPY caddy/client-ip /etc/caddy/client-ip
COPY --from=web /web/dist /srv
