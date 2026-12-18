# Deploy your own ownsfera on Railway

ownsfera is a single-service, self-hostable web app with one personal feed for sources, followed Vinted searches and personal posts. Each Railway installation must have its **own persistent volume, public HTTPS domain, session secret and user data**. It does not share accounts or data with the hosted demonstration instance.

> **Availability:** The GitHub repository is public. A working public **Deploy on Railway** button requires an official Railway template to be created and published. No template URL has been assigned yet.

## Install now using GitHub

[Open a new Railway project](https://railway.com/new). Select Deploy from GitHub, connect or fork the public repository, choose main, and configure the service below. Attach the persistent volume, generate the public domain and set a stable secret before starting. The repository includes railway.toml for Docker build, health check and restart policy; it cannot provision the volume or secret by itself.

## Public-repository template blueprint

Create a template through the [Railway template composer](https://docs.railway.com/templates/create) using the public GitHub repository.

| Setting | Value |
| --- | --- |
| Template name | ownsfera — Your personal feed |
| Source type | **GitHub repository**, not a prebuilt image |
| Source repository | `https://github.com/jesty/ownsfera` |
| Branch | **`main`** — the canonical branch for future public releases and deployment templates. |
| Root directory | `/` |
| Build | Detect the repository's root `Dockerfile` automatically (Playwright v1.58.0 browsers included) |
| Start | Dockerfile supervisor entrypoint |
| Public networking | **HTTP**, generate an HTTPS `*.up.railway.app` domain |
| Volume | Attach **one persistent volume** to the app service, mounted at `/data` |
| Service replicas | **1** (SQLite and media use a single local volume) |

Configure **service variables** in the template editor:

| Variable | Value | Notes |
| --- | --- | --- |
| `PUBLIC_URL` | `https://${{RAILWAY_PUBLIC_DOMAIN}}` | Railway substitutes the hostname of **the user's newly created service**. A bare hostname is not enough. |
| `SESSION_SECRET` | `${{secret(64)}}` | Railway template secret generator; every installation needs an independent strong secret. |
| `SETUP_TOKEN` | `${{secret(64)}}` | Required for first administrator registration only; retrieve privately from service variables. |
| `WATCH_DATA_DIR` | `/data` | Must exactly match the persistent volume mount point. |
| `HOST` | `0.0.0.0` | Listen on the container network; omit to use the automatic Railway default. Bracketed IPv6 is normalized by the application. |
| `OPEN_BROWSER` | `0` | No interactive browser launch on a server. |
| `SCAN_INTERVAL_SECONDS` | `180` | Optional starting scan cadence. |
| `SCAN_DELAY_SECONDS` | `5` | Optional delay between scans. |

**What is `SESSION_SECRET`?** ownsfera uses it to cryptographically sign and verify the browser's authenticated session cookie. It is not a passkey, not a password and not stored in a user's device; each deployment must generate its own random value. **Keep it unchanged across restarts/redeploys:** rotating it signs users out (previous cookies become invalid) but does not erase the stored profiles, watches or passkeys. Store it as a secret, never in the GitHub repository.

**Do not copy** the production `SESSION_SECRET`, OAuth secrets, credentials, data volume or account files into the template. Do not set `OWNSFERA_ALLOW_GUEST_REMOTE=1`; production access should require passkeys. Do not configure Google or Facebook for new installs. Avoid adding `.env` files containing secrets to the repository.

Railway defines `RAILWAY_PUBLIC_DOMAIN` as a hostname, not a full URL, and can generate a per-installation secret with `${{secret(64)}}`. The app uses `PUBLIC_URL` to validate secure WebAuthn origins, relying-party IDs and signed cookies. **Generate the public domain before deploying and check the variable resolves**.

### Why the volume is required

The app writes SQLite, authentication metadata, image caches, public profile files, uploaded media and passkey metadata to the application data directory. These files are **not** safely stored in a stateless Docker container. The default `src/multi-store.ts` path uses `WATCH_DATA_DIR` first, then Railway's `RAILWAY_VOLUME_MOUNT_PATH`, then a local development directory.

A missing/misconfigured volume risks data loss during redeployment. Back up the volume before upgrades; also back up the **stable** `SESSION_SECRET` securely. Do not use multiple replicas with the same SQLite volume.

### First-use verification

1. Deploy from the public GitHub source with the HTTPS domain and persistent volume attached.
2. Open the **new** `PUBLIC_URL`; expect the public homepage, not the unauthenticated guest feed.
3. Choose **Create account with a passkey**; enroll it on the new domain, then sign out and sign back in.
4. Follow a Vinted search and a public source from the same plus menu. Publish a small post, then redeploy **the same service** and verify all data persists.
5. Check **Devices**, register an additional passkey if available, and test account recovery with the registered credential.
6. Verify the app is running as **one replica** and keep volume backups enabled as appropriate for the Railway plan.

**Important limitations:** If you change the public hostname, existing passkeys may no longer work because the WebAuthn relying-party ID changes. A Railway redeployment does not migrate account data between completely separate installations. OAuth Google/Facebook remain a *recovery-only* migration path for historical instances and are not necessary for newly deployed personal instances.

## Publish the actual one-click template

With the current version on `main`:

1. Go to [Railway Templates](https://railway.com/templates) / your workspace's templates editor and create a template with the single GitHub service above. **Do not clone an existing production service's credentials or data.**
2. Set the volume, service variables, generated domain and service configuration.
3. Test the template by deploying it into a **fresh separate Railway project**, creating a passkey and verifying persistence after redeploy.
4. Publish the template. Railway will provide its **real template URL** and deployment button embed code.
5. Only then add the official **Deploy on Railway** button to `README.md` and the ownsfera public homepage. Do not invent a URL or point a deployment button at the production instance.

### Repository source

`main` remains the intended public template and release branch. Point new GitHub-source Railway templates at `main`; create versioned tags for reproducible releases. Publishing the repository does not automatically publish a Railway template. Test the template independently and use the real template URL only once created.

Documentation: [Create Railway template](https://docs.railway.com/templates/create), [Template best practices](https://docs.railway.com/templates/best-practices), [Railway variables](https://docs.railway.com/variables/reference), [Volume persistence](https://docs.railway.com/volumes).

First administrator registration requires the installation-specific SETUP_TOKEN. Never share it or include it in URLs or logs. Existing initialized installations do not require it. Generate it with `openssl rand -hex 32` for manual installations.

**Chromium compatibility:** `CHROMIUM_SANDBOX=true` is the secure default. On Railway the sandbox launch test failed with a Linux permissions error; set `CHROMIUM_SANDBOX=false` explicitly if you accept reduced isolation. On other providers keep it enabled unless testing demonstrates incompatibility. No automatic fallback occurs. Non-root execution and application-level browser network restrictions remain in either mode, but do not replace the Chromium sandbox or OS-level isolation.

### Railway installation preflight

For the public template, explicitly select `HOST=0.0.0.0`, one replica, a dedicated `/data` volume, a generated public HTTPS domain, independent generated secrets, and the Dockerfile entrypoint. Keep Chromium sandbox enabled when supported; if Railway rejects sandbox initialization, the administrator must explicitly accept `CHROMIUM_SANDBOX=false` before enabling Vinted scans. Never silently disable sandboxing. Check both the HTTP healthcheck and a successful Vinted scan, not just the image build. For testing the demo branch use a separate project and volume with `DEMO_MODE=true`; the normal public installation must leave demo mode off.


Demo federation accepts authenticated incoming comments and reactions on active temporary publications, but blocks unsigned public writes and outgoing remote writes. See [FEDERATION.md](FEDERATION.md). Keep production's `DEMO_MODE` unset or false.
