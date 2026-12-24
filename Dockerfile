# Marketplace collection is retired; only the Node runtime and media tools are required.
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg util-linux && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production
ENV OPEN_BROWSER=0

COPY package.json ./
# tsx is used by npm start and is currently declared as a dev dependency.
RUN npm install --include=dev --no-audit --no-fund

COPY src ./src
COPY social ./social
COPY web ./web
COPY scripts/build-social-css.mjs ./scripts/build-social-css.mjs
COPY scripts/build-i18n.mjs ./scripts/build-i18n.mjs
COPY scripts/demo-stats.mjs ./scripts/demo-stats.mjs
COPY tsconfig.json ./
RUN npm run build:social
COPY deploy/container-entrypoint.sh /usr/local/bin/ownsfera-entrypoint
RUN chmod 755 /usr/local/bin/ownsfera-entrypoint && mkdir -p /data && chown node:node /data
ENV HOME=/home/node
ENV WATCH_DATA_DIR=/data
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/ownsfera-entrypoint"]
CMD ["node", "--import", "tsx", "src/supervisor.ts"]
