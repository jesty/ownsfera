#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PUBLIC_URL:?Set PUBLIC_URL=https://your-domain.example}"
[[ "$PUBLIC_URL" =~ ^https://[a-zA-Z0-9][a-zA-Z0-9.-]+$ ]] || { echo 'Set an HTTPS hostname without a path' >&2; exit 1; }
[[ "$(id -u)" == 0 ]] || { echo 'Run as root' >&2; exit 1; }
command -v docker >/dev/null && docker compose version >/dev/null || { echo 'Use Hetzner Docker CE image with Docker Compose installed' >&2; exit 1; }
command -v git >/dev/null && command -v openssl >/dev/null || { apt-get update && apt-get install -y git openssl; }
dir=/opt/ownsfera
if [[ ! -d "$dir/.git" ]]; then git clone --branch main https://github.com/jesty/ownsfera.git "$dir"; fi
cd "$dir"
if [[ ! -f .env ]]; then
 printf 'PUBLIC_URL=%s\nSESSION_SECRET=%s\n' "$PUBLIC_URL" "$(openssl rand -hex 32)" > .env
fi
if ! grep -q '^SETUP_TOKEN=' .env; then printf 'SETUP_TOKEN=%s\n' "$(openssl rand -hex 32)" >> .env; fi
chmod 600 .env
grep -Fxq "PUBLIC_URL=$PUBLIC_URL" .env || { echo 'Existing URL differs; refusing to invalidate passkeys' >&2; exit 1; }
docker compose --project-name ownsfera --env-file "$dir/.env" -f deploy/hetzner/compose.yaml up -d --build
echo "ownsfera: $PUBLIC_URL (DNS must point to this server; allow ports 80/443)"
