# Deploy ownsfera on Northflank

This is a guided setup using the existing Dockerfile, not a published one-click template. No live Northflank deployment has been validated yet. Review current [pricing](https://northflank.com/pricing) and volume availability before provisioning resources. Do not assume the Developer Sandbox includes sufficient persistent storage or memory for production.

## Create the service

1. Open [Northflank](https://app.northflank.com/), create a project, connect GitHub and select `jesty/ownsfera` (or your fork).
2. Create a **Combined service**, using branch `main`, Dockerfile build, path `/Dockerfile` and repository root as the build context. Keep the default Docker entrypoint and command; do not override the supervisor.
3. Choose one replica, disable horizontal autoscaling and scale-to-zero. Start with about 1 vCPU and 2 GB RAM, adjusting for Chromium, media processing and observed load. These are recommendations, not guaranteed capacity.
4. Expose port 8080 as public HTTP. Northflank provides an HTTPS endpoint; choose your final domain before enrolling passkeys.
5. Attach a dedicated persistent volume at **/data** (start with 5 GB if available). Use the same volume on every redeploy. Keep the existing service stopped until storage and variables are configured; if it started without them, do not register or upload anything until the corrected deployment is healthy.
6. Set the following runtime variables, then deploy the service.

| Variable | Value |
| --- | --- |
| `HOST` | `0.0.0.0` |
| `PORT` | `8080` |
| `WATCH_DATA_DIR` | `/data` |
| `SERVICE_ROLE` | `all` |
| `OPEN_BROWSER` | `0` |
| `PUBLIC_URL` | Exact assigned HTTPS origin, without a trailing slash |
| `SESSION_SECRET` | Unique stable random secret of at least 32 characters |
| `SETUP_TOKEN` | A different random secret of at least 32 characters |
| `CHROMIUM_SANDBOX` | `true` |

Generate each secret independently with `openssl rand -hex 32`. Store both in Northflank's private runtime secrets, never in Git. Do not reuse the production Railway secrets. Keep `DEMO_MODE` unset or false. Do not enable remote guest access.

Use an HTTP readiness check on port 8080 at `/` if desired. An HTTP success alone does not prove that the scraper or messaging worker is healthy.

## Verify the installation and persistence

- Open the assigned HTTPS URL, create the first administrator using the private setup token, then sign out and back in with the enrolled passkey.
- Follow an RSS source and a Vinted search, publish a small post with an image, and check its public feed. Verify messaging worker startup in the logs.
- Confirm that `/data` is the attached volume and writable by the non-root application process. Do not bypass the entrypoint or grant privileged execution.
- Redeploy the **same service with the same volume and hostname**. Verify that sign-in, sources, publication and image still work.
- Check Chromium startup, successful scans, RAM, CPU and disk use. If sandbox startup fails, investigate platform restrictions before enabling scraping. Do not silently disable the sandbox. Never use privileged mode as a workaround.

## Updates and backups

Keep only one running replica accessing the SQLite database. Before upgrades, stop writes (including background workers) and take a consistent backup of the entire persistent data directory, including SQLite WAL files, media and authentication/federation metadata. Use Northflank's volume backup facilities if available for your plan, or export the quiesced data securely. Back up the stable session secret separately in a secret manager. Test restoration in a separate isolated instance; never overwrite the existing production volume during a test.

Review automatic deploy settings before enabling them. Preserve the domain, volume and secrets; changing the domain can invalidate passkeys. This creates a separate ownsfera instance, not a migration from Railway or the demo. No shared database or external database addon is required.

## Template configuration

Use the settings above as the blueprint for a Northflank resource template. A published template must provision the volume, single replica, HTTPS domain and independent secrets before enrollment. Test a fresh installation and redeploy persistence before advertising a one-click template. No template ID or public deployment URL has been assigned.

Official references: [Combined service setup](https://northflank.com/docs/v1/application/getting-started/build-and-deploy-your-code), [Dockerfile builds](https://northflank.com/docs/v1/application/build/build-with-a-dockerfile), [Volumes](https://northflank.com/docs/v1/application/databases-and-persistence/add-a-volume), [Ports](https://northflank.com/docs/v1/application/network/configure-ports), [Templates](https://northflank.com/docs/v1/application/infrastructure-as-code/write-a-template), [Pricing](https://northflank.com/pricing).
