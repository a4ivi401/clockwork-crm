# syntax=docker/dockerfile:1
# Builds the React SPA and bakes it into the Caddy image.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
COPY caddy/Caddyfile /etc/caddy/Caddyfile
COPY caddy/client-ip /etc/caddy/client-ip
COPY --from=web /web/dist /srv
