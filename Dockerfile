# Kellersthenic: Webapp und Server. Datenbank ist der Dienst „db“ (postgres:18-alpine) in compose.yaml.
# Ohne „# syntax=“-Zeile: Es gilt das Dockerfile-Frontend der BuildKit-Fassung, die die CI über ihren Digest festhält.

# Basis-Images über Digest festgehalten (Stand 20.12.2026; auffrischen mit node werkzeuge/basis-digests.mjs)
# Die Stufe „bau“ läuft auf der Plattform des Baus (auch für arm64 ohne Emulation): Sie erzeugt nur Dateien, die auf
# jeder Plattform gleich sind (gebündelte App, Modell-Paket).
FROM --platform=$BUILDPLATFORM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS bau
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web ./web
# Coach und Gerätezuordnung: derselbe Code in App und Server
COPY gemeinsam ./gemeinsam
# Lizenzhinweis und Nennungen zeigt die App auf der Seite „Lizenzen und Nennungen“ (beim Bau als Text eingebunden)
COPY LICENSE NENNUNGEN.md ./
RUN node web/bau.mjs
# Modell-Paket der 3D-Ansicht (Release-Paket, nicht in Git): Prüfsumme aus modelle.lock, Abbruch bei Abweichung
COPY modelle.lock ./
RUN node web/modelle-holen.mjs && mkdir -p web/3d

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS laufzeit
# pg_dump/pg_restore in derselben Hauptversion wie der Server (18), tini als PID 1, tzdata für TZ
RUN apk upgrade --no-cache && apk add --no-cache postgresql18-client tini tzdata
ENV NODE_ENV=production KS_SICHERUNG_ORDNER=/sicherung TZ=Europe/Berlin
WORKDIR /app
COPY package.json package-lock.json ./
# npm, npx und corepack werden zur Laufzeit nicht gebraucht und kommen aus dem Image (Audit N18)
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /root/.npm
COPY server ./server
COPY gemeinsam ./gemeinsam
# Schrift für den PDF-Bericht (Manrope, OFL)
COPY web/schrift ./web/schrift
# mitgelieferter Katalog (Katalog.json, Grunduebungen.json, Begriffe.json, Belege.json der fachlichen Prüfung; im Repo aus Uebungskatalog/)
COPY katalog ./katalog
COPY --from=bau /app/web/dist ./web/dist
COPY --from=bau /app/web/3d ./web/3d
# Lizenzhinweis (MIT) und Nennungen der fremden Teile gehören zu jeder Weitergabe, auch zum Image
COPY LICENSE NENNUNGEN.md ./
RUN chmod 755 server/befehl.js && ln -s /app/server/befehl.js /usr/local/bin/kellersthenic \
 && mkdir -p /sicherung && chown node:node /sicherung && chmod 700 /sicherung
# Benutzer node hat die UID 1000; die Secret-Dateien der Compose-Datei müssen für diese UID lesbar sein
USER node
EXPOSE 8080
VOLUME /sicherung
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s CMD wget -qO- "http://127.0.0.1:${KS_PORT:-8080}/api/v1/gesundheit" >/dev/null || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server/start.js"]
