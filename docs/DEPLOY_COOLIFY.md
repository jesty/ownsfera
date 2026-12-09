# Deploy ownsfera on Coolify

Use an existing Coolify server or install Coolify on a dedicated Linux VPS following the [official instructions](https://coolify.io/docs/). Hetzner also offers a [Coolify server image](https://console.hetzner.com/deploy/coolify). Start with an x86-64 server with 2 vCPU and 4 GB RAM for the host and application; monitor actual resource use. This is a recommended starting point, not a capacity guarantee. Live installation and redeploy testing are still pending.

## Create the application

1. Open a Coolify project, choose **New → Public Repository**, and select the target server. Enter `https://github.com/jesty/ownsfera.git` (or your fork).
2. Select branch `main`, build pack **Docker Compose**, base directory `/` and Compose file `/compose.yaml`. The service is named `secondwatch` for historical compatibility. It builds the existing Dockerfile; keep its entrypoint and supervisor.
3. Configure DNS for your chosen domain (A record, plus AAAA only if IPv6 is configured). In Domains, add an HTTPS domain for service `secondwatch`, internal port **8080**, and no path prefix. Enable HTTP-to-HTTPS redirection. The public URL must not include the internal port. The root Compose file binds the host port only to loopback; let the Coolify proxy route directly to the container on its managed network. If port 8080 conflicts with another host service, remove the host port mapping in a deployment-specific Compose file in your fork, retaining the container port and persistent volume. Do not publish the app directly over plain HTTP.
4. Configure runtime environment variables before deploying. Generate two different random secrets with `openssl rand -hex 32`. Store them privately and never commit them to Git.

| Variable | Value |
| --- | --- |
| `PUBLIC_URL` | Exact public HTTPS origin (e.g. `https://feed.example.com`), without a trailing slash |
| `SESSION_SECRET` | Unique stable random secret of at least 32 characters |
| `SETUP_TOKEN` | A different random secret of at least 32 characters |
| `CHROMIUM_SANDBOX` | `true` (default) |

The existing Compose file already sets `HOST=0.0.0.0`, `PORT=8080`, `WATCH_DATA_DIR=/data`, `SERVICE_ROLE=all` and `OPEN_BROWSER=0`. Keep secrets runtime-only, not build arguments. Do not reuse the Railway or demo credentials.

5. Under Persistent Storage verify that the Compose-managed named volume `secondwatch-data` is mounted at **/data**. Coolify may prefix the actual Docker volume name. Do not create a second mount or change the volume name. Keep one replica on one server; disable scaling to multiple instances. Do not enable preview deployments against the production data volume.
6. Deploy and inspect build/runtime logs. Check the HTTPS homepage before enrolling the first administrator. Keep the final hostname unchanged after enrollment.

## First use and verification

- Register the first passkey using the private setup token, sign out, then sign in again.
- Follow an RSS source and Vinted search, publish a small post with an image, and check its public feed.
- Verify web, scraper and messaging worker startup. Monitor CPU, RAM and disk. Keep Chromium sandbox enabled; investigate permission errors rather than granting privileged mode or silently disabling the sandbox.
- Redeploy the **same resource with the same volume and hostname**, then verify passkey login, saved sources, post and image still work. Do not delete the resource or its storage to update it.

## Updates and backups

Use the same Compose resource and volume for upgrades. Public-repository imports do not automatically configure deploy-on-push; enable the Git webhook in Coolify only if desired. Review changes and take backups before deploying. Stop writes including background workers before copying the entire persistent data directory (SQLite database and WAL files, media, passkey and federation metadata). Use an eligible Coolify storage backup or a secure host-level export. Keep the stable session secret and setup token separately in a secret manager. Test restoration in a separate isolated instance; never overwrite live data for a test. Do not use `docker compose down -v` or remove persistent storage.

An alternative is a Docker Image application using a verified published tag of `ghcr.io/jesty/ownsfera`; see [Docker image guide](DEPLOY_DOCKER.md). Set the container HTTP port explicitly and configure a persistent volume at `/data`. This guide recommends Git-based Compose to avoid depending on image registry visibility. No extra database is needed.

Official references: [Public repositories](https://coolify.io/docs/applications/sources/public-repositories), [Docker Compose](https://coolify.io/docs/applications/builds/docker-compose), [Domains and internal ports](https://coolify.io/docs/applications/configuration/general), [Environment variables](https://coolify.io/docs/applications/configuration/environment-variables), [Persistent storage](https://coolify.io/docs/applications/configuration/persistent-storage).
