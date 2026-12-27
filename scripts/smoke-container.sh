#!/usr/bin/env bash
# Run only against an ephemeral CI image and volume. Never publish or deploy.
set -euo pipefail
image=ownsfera:ci
container=ownsfera-ci-smoke-${GITHUB_RUN_ID:-$$}
volume=ownsfera-ci-data-${GITHUB_RUN_ID:-$$}
cleanup(){
  local result=$?
  if [ "$result" -ne 0 ]; then docker logs "$container" 2>/dev/null || true; fi
  docker rm -f "$container" >/dev/null 2>&1 || true
  docker volume rm "$volume" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker build --tag "$image" .
docker volume create "$volume" >/dev/null

# Simulate a volume from a previous runtime user, without any real user data.
docker run --rm --network none --user 0:0 --entrypoint sh -v "$volume:/data" "$image" -ec '
  printf preserved >/data/legacy-marker
  chown 12345:12345 /data/legacy-marker
  chmod 600 /data/legacy-marker
'
docker run --rm --network none -v "$volume:/data" "$image" sh -ec '
  test "$(id -u)" -ne 0
  test "$(id -un)" = node
  test "$(cat /data/legacy-marker)" = preserved
  test "$(stat -c %u /data/legacy-marker)" = "$(id -u)"
  test "$(stat -c %a /data)" = 700
  if command -v chromium || command -v chromium-browser || command -v google-chrome; then exit 1; fi
  node -e "try { require.resolve(\"playwright\"); process.exit(1) } catch (e) { if (e.code !== \"MODULE_NOT_FOUND\") throw e }"
  ffmpeg -version >/dev/null
  ffprobe -version >/dev/null
  node --import tsx --test src/video-preparation.test.ts
'

# Start the actual supervisor using the same volume, in an isolated network.
docker run -d --name "$container" --network none -v "$volume:/data" \
  -e HOST=127.0.0.1 -e PORT=8080 -e PUBLIC_URL= -e SESSION_SECRET= \
  -e SERVICE_ROLE=all -e OPEN_BROWSER=0 "$image" >/dev/null
ready=0
for attempt in $(seq 1 60); do
  if docker exec "$container" node -e '
    fetch("http://127.0.0.1:8080/api/state").then(async response=>{
      if(!response.ok)process.exit(1);
      const data=await response.json();
      if(data.scanning!==false)process.exit(1);
    }).catch(()=>process.exit(1))
  ' >/dev/null 2>&1 && grep -q 'Messaging worker ready pid=' <<< "$(docker logs "$container" 2>&1)"; then
    ready=1
    break
  fi
  sleep 1
done
test "$ready" = 1
docker exec "$container" sh -ec '
  test "$(awk "/^Uid:/{print \$2}" /proc/1/status)" -ne 0
  test "$(cat /data/legacy-marker)" = preserved
'
if grep -q 'Supervisor started scraper' <<< "$(docker logs "$container" 2>&1)"; then
  echo "Retired scraper started unexpectedly" >&2
  exit 1
fi
echo "Container smoke passed: unprivileged runtime, preserved volume, media tools, HTTP and messaging"
