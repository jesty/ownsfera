# Install ownsfera from its Docker image

ownsfera's GitHub Actions workflow publishes OCI/Docker images to **GitHub Container Registry (GHCR)**. The application provides one feed for following sources and Vinted searches and publishing personal posts.

**Image:** `ghcr.io/jesty/ownsfera`

> GHCR packages may be **private by default** even if this documentation is public. The repository owner must first set the container package visibility to **Public**. Until then, anonymous downloads will fail. This guide describes the intended public artifact, not proof that its first publication has succeeded.

## Images and versions

| Tag | Meaning |
| --- | --- |
| `ghcr.io/jesty/ownsfera:main` | Continuous snapshot from the `main` branch, subject to change |
| `ghcr.io/jesty/ownsfera:sha-<short-git-sha>` | Specific published source commit |
| `ghcr.io/jesty/ownsfera:1.2.3` | Stable, version-tagged release once `v1.2.3` is published |
| `ghcr.io/jesty/ownsfera:latest` | Only updated when a `v*` release is tagged; not updated on feature pushes |

The current build targets **linux/amd64**, using the Playwright browser image already specified by the project's Dockerfile. Other platforms should build from GitHub source until supported by the publisher. Use an explicit release or SHA tag for reproducible installations.

## Required configuration

Every installation must use **its own** independent settings:

| Environment variable | Purpose |
| --- | --- |
| `PUBLIC_URL=https://your-domain.example` | Must match the HTTPS origin used by browsers and passkeys |
| `SESSION_SECRET=<random-secret>` | Generate a unique stable random secret of at least 32 characters; do not copy any existing instance's secret |
| `WATCH_DATA_DIR=/data` | All user data, passkeys, posts, media and scans on the persistent volume |

The legacy environment variable `VINTED_WATCH_DATA_DIR` is still accepted for existing deployments; do not move the volume or rename the underlying data directory when changing the variable name.
| `OPEN_BROWSER=0` | Do not launch an interactive browser on the server |

Generate a secret locally, for example `openssl rand -hex 32`. Put it in a private environment file or your hosting provider's secret manager; never check it into git or paste it into public logs.

You **must** expose the service through an **HTTPS reverse proxy or a hosting platform with TLS**. The app listens for plain HTTP on port **3000** by default and cannot perform WebAuthn passkey registration on an ordinary public HTTP origin. Set `PUBLIC_URL` to the final browser-accessible HTTPS origin, **not** to the container's internal hostname. Changing the origin/hostname later can invalidate existing passkeys.

## Download and run (for an existing TLS reverse proxy)

```bash
docker pull ghcr.io/jesty/ownsfera:main

docker volume create secondwatch_data
docker run -d --name secondwatch --restart unless-stopped \
  -p 127.0.0.1:3000:3000 \
  -e HOST=0.0.0.0 \
  -e PORT=3000 \
  -e PUBLIC_URL=https://secondwatch.example.com \
  -e SESSION_SECRET="<replace-with-your-unique-64-character-hex-secret>" \
  -e WATCH_DATA_DIR=/data \
  -e OPEN_BROWSER=0 \
  -v secondwatch_data:/data \
  ghcr.io/jesty/ownsfera:main
```

Replace the example domain and secret. Route `https://secondwatch.example.com` to `http://127.0.0.1:3000` through Caddy, Traefik, Nginx or your hosting provider's HTTPS proxy. **Do not** expose port 3000 publicly without HTTPS. A persistent volume is required; application data inside a temporary container will be lost on redeploy.

### Public package visibility on GitHub (owner action)

1. Let [Publish ownsfera Docker image](../.github/workflows/publish-container.yml) finish successfully on `main` or a version tag.
2. Open **GitHub → profile → Packages → secondwatch → Package settings**.
3. In **Danger Zone → Change package visibility**, choose **Public** and confirm. This changes **the container package**, not the GitHub repository visibility.
4. Verify anonymously (in a terminal without a `docker login ghcr.io` session): `docker pull ghcr.io/jesty/ownsfera:main`.

See [GitHub: package visibility](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility). Once public, anyone can pull the image anonymously on the supported architecture. The package is independently configurable from the source repository.

### Host a copy on other services

- **Railway:** choose **Deploy from Docker Image** using `ghcr.io/jesty/ownsfera:<tag>`, attach a persistent volume at `/data`, create a Railway HTTPS domain, and set `PUBLIC_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}`, `WATCH_DATA_DIR=/data` and a generated `SESSION_SECRET`. The [GitHub-source Railway template guide](DEPLOY_RAILWAY.md) is a separate option.
- **Render:** use a **web service** backed by the public GHCR image, add a **persistent disk** at `/data` on a plan that supports disks, configure an HTTPS Render domain and the same environment variables. Persistent disks and deployment behavior depend on Render plan; use one instance.
- **Fly.io:** deploy the GHCR image to a single Fly Machine, mount a Fly Volume at `/data` (do not rely on the ephemeral root filesystem), configure the web service's internal port as 3000, and set the stable app URL in `PUBLIC_URL`. Volumes are region-bound: back them up.
- **Coolify:** see the [Coolify setup guide](DEPLOY_COOLIFY.md). Alternatively, configure a Docker Image-based application with the GHCR image, a persistent volume at `/data`, a HTTPS domain and `PUBLIC_URL` matching it. Keep one replica. Docker Compose/self-managed VPS with Caddy is also possible.

All hosting services run **independent user accounts and data**; image updates will never automatically transfer data between installations. For persistent JSON and single-process pairing flows, **keep one active replica**. Confirm backups and a full sign-out/sign-in flow before treating a deployment as reliable.

### Release and licensing notes

The current application lives on `main`; the `:main` image is a continuously updated snapshot rather than a stable release. Do not tag `:latest` from ordinary `main` pushes. Once a tested version is intentionally released, publish a version tag (for example `v1.0.0`) and verify the corresponding image.

The repository does not yet include a top-level **LICENSE** file. Publishing an image does not by itself grant open-source redistribution rights. Before announcing an open-source release, the project owner should deliberately choose a license and confirm all source/dependencies and redistribution notices are appropriate.
