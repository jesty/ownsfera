#!/bin/sh
set -eu
data="${WATCH_DATA_DIR:-${RAILWAY_VOLUME_MOUNT_PATH:-/data}}"
export WATCH_DATA_DIR="$data"
if [ "$(id -u)" = 0 ]; then
  # Only the dedicated data mount is eligible for automatic ownership repair.
  case "$data" in /data) ;; *) echo "Mount persistent storage at /data" >&2; exit 1;; esac
  mkdir -p "$data"
  chown --no-dereference node:node "$data"
  find "$data" -xdev ! -user node -exec chown --no-dereference node:node {} +
  chmod 700 "$data"
  exec setpriv --reuid=node --regid=node --init-groups --no-new-privs "$@"
fi
exec "$@"
