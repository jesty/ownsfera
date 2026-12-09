# Install ownsfera

Use one always-running container, a persistent local volume at /data, HTTPS and a unique stable session secret. Both the web process and scraper run under the supervisor. Do not copy secrets or data from another installation.

## Railway — preferred

Follow [the Railway guide](DEPLOY_RAILWAY.md). The repository is public; publish a separate clean template from main with one service, a persistent volume, generated domain and generated secret. The official template button requires its actual published URL.

## Render — Blueprint

[Deploy to Render](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Fjesty%2Fownsfera)

Follow the [Render setup guide](DEPLOY_RENDER.md). Review the paid service and disk costs before approving. The root render.yaml defines a Docker web service, one instance, a 1 GB persistent disk and a generated session secret. The supervisor uses RENDER_EXTERNAL_URL automatically unless PUBLIC_URL is explicitly configured. The standard plan is a starting point for Chromium, not a performance guarantee. Do not remove the disk or change the public hostname after enrolling passkeys.

## Northflank — guided Docker deployment

[Open Northflank](https://app.northflank.com/) and follow the [Northflank setup guide](DEPLOY_NORTHFLANK.md). Use one combined service and one persistent volume at `/data`, an HTTPS origin and unique secrets. Review plan limits; no live deployment or public template has been verified.

## Hetzner — Docker CE or Coolify

[Create Hetzner server](https://console.hetzner.com/deploy/docker-ce). Use the [automatic installation guide](DEPLOY_HETZNER.md) with cloud-init or the installer, including Caddy HTTPS and named persistent volumes.

## Coolify or Docker Compose

Follow the [dedicated Coolify guide](DEPLOY_COOLIFY.md) for the application, runtime secrets, proxy routing and backup checklist.

Import the public GitHub repository as a Docker Compose application. Use compose.yaml and set PUBLIC_URL to your final HTTPS origin and SESSION_SECRET to a unique random value of at least 32 characters (for example openssl rand -hex 32). Use the existing persistent named volume, one replica and an HTTPS proxy. The Compose host port binds to localhost; for Coolify route its proxy to container port 8080 on the managed network rather than exposing the host port publicly.

## Fly.io

Clone the repository and run fly launch --no-deploy. Choose a unique application name and review fly.toml. Set a stable secret using fly secrets set SESSION_SECRET="$(openssl rand -hex 32)". Verify a persistent volume named secondwatch_data exists in the configured region (create it if launch did not provision it), then fly deploy --ha=false. Verify exactly one Machine, attached volume and HTTPS. The default fly.dev origin is inferred automatically; set PUBLIC_URL explicitly for a custom domain. Automatic stopping is disabled to keep scans running.

## Koyeb

Koyeb supports deployment buttons and persistent volumes, but a button alone does not establish a safe persistent installation. Use a single compatible paid instance with a volume at /data, Dockerfile, HOST=0.0.0.0, WATCH_DATA_DIR=/data, SERVICE_ROLE=all, OPEN_BROWSER=0, stable SESSION_SECRET and PUBLIC_URL matching the assigned HTTPS domain. Disable scale-to-zero. This option is not yet validated.

## Not supported

Heroku dynos and DigitalOcean App Platform use ephemeral local filesystems. A deploy button for either would be misleading without redesigning SQLite, authentication metadata and media persistence. Do not use them for production ownsfera in its current form.

## Verify any fresh installation

- Open the assigned HTTPS address and enroll a passkey.
- Follow a source and search, publish a post and verify its public feed.
- Redeploy and confirm the same passkey and saved data still work.
- Check supervisor logs for both web and scraper processes.
- Configure backups and review CPU/RAM during scraping.

These provider configurations require end-to-end testing on fresh services; only the existing Railway installation has been exercised in production. Provider charges and plan limits vary.

Official references: [Railway templates](https://docs.railway.com/templates/create), [Render Blueprint](https://render.com/docs/blueprint-spec), [Render button](https://render.com/docs/deploy-to-render), [Fly volumes](https://fly.io/docs/volumes/), [Coolify](https://coolify.io/docs/), [Koyeb volumes](https://www.koyeb.com/docs/reference/volumes), [Heroku filesystem](https://devcenter.heroku.com/articles/preparing-a-codebase-for-heroku-deployment), [DigitalOcean storage](https://docs.digitalocean.com/products/app-platform/how-to/store-data/).

### First administrator and browser security

On new installations set a unique random `SETUP_TOKEN` (at least 32 characters). Render generates it automatically; the Hetzner installer stores it in the private `.env` file. Retrieve it privately for the first passkey enrollment. Existing accounts do not require a token. The container drops root privileges before starting Node and requires Chromium sandbox support; if the host denies sandbox startup, scraping fails without falling back to an unsandboxed browser. Check scraper logs after deployment. Do not grant privileged mode to bypass this restriction.

**Chromium compatibility:** `CHROMIUM_SANDBOX=true` is the secure default. On Railway the sandbox launch test failed with a Linux permissions error; set `CHROMIUM_SANDBOX=false` explicitly if you accept reduced isolation. On other providers keep it enabled unless testing demonstrates incompatibility. No automatic fallback occurs. Non-root execution and application-level browser network restrictions remain in either mode, but do not replace the Chromium sandbox or OS-level isolation.
