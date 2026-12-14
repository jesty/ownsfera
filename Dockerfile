# Match the Playwright package version to the browser binaries in this image.
FROM mcr.microsoft.com/playwright:v1.58.0-noble

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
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
COPY deploy/container-entrypoint.sh /usr/local/bin/secondwatch-entrypoint
RUN chmod 755 /usr/local/bin/secondwatch-entrypoint && mkdir -p /data && chown pwuser:pwuser /data
ENV HOME=/home/pwuser
ENV WATCH_DATA_DIR=/data
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/secondwatch-entrypoint"]
CMD ["node", "--import", "tsx", "src/supervisor.ts"]
