# Install ownsfera on Hetzner Cloud

## Option 1 — Docker CE with automatic HTTPS (recommended)

[Create a Hetzner Docker CE server](https://console.hetzner.com/deploy/docker-ce)

Choose an x86-64 server (start with 2 vCPU and 4 GB RAM), SSH key and firewall. Allow TCP 80/443 from the internet and SSH only from trusted addresses. Point your DNS A record (and AAAA only if configured) to the server. Keep one app instance. Server charges apply.

**Automatic first boot:** paste [cloud-init.yaml](../deploy/hetzner/cloud-init.yaml) into the cloud-init field when creating the server, replacing the example HTTPS hostname. The script clones main, generates a unique secret, creates persistent volumes, builds ownsfera and configures Caddy TLS. DNS must resolve to the server for certificate issuance.

**Alternatively**, SSH into the Docker CE server as root and run:

```bash
git clone --branch main https://github.com/jesty/ownsfera.git /opt/secondwatch
cd /opt/secondwatch
PUBLIC_URL=https://your-domain.example bash deploy/hetzner/install.sh
```

Replace the example domain. The installer preserves the .env file and named volumes on repeat runs. Do not delete the volumes or change the hostname/secret. For upgrades review the changes, back up data and run git pull --ff-only followed by the same installer. Back up the secondwatch-data volume and .env securely. Never publish .env. The Caddy container handles TLS; do not expose the app directly.

## Option 2 — Coolify

See the [dedicated Coolify guide](DEPLOY_COOLIFY.md) for the full setup and persistence checklist.

[Create a Hetzner Coolify server](https://console.hetzner.com/deploy/coolify) (see [official setup instructions](https://docs.hetzner.com/cloud/apps/list/coolify/)).

Finish Coolify setup, add a public GitHub repository resource, select Docker Compose and the root compose.yaml on main. Assign a final HTTPS domain to the secondwatch service on port 8080, set PUBLIC_URL to that origin, and set SESSION_SECRET to a unique random value of at least 32 characters. Keep the existing named volume at /data, one instance and no scale-to-zero. Coolify handles HTTPS; do not use the Caddy-specific compose file here.

## Verify

Open the HTTPS domain, register a passkey, follow a source and publish a post. Redeploy and verify that the same account and content remain. Check both worker and web logs and monitor RAM during scans. The provided configurations require a fresh real-server test.

### First administrator and browser security

On new installations set a unique random `SETUP_TOKEN` (at least 32 characters). Render generates it automatically; the Hetzner installer stores it in the private `.env` file. Retrieve it privately for the first passkey enrollment. Existing accounts do not require a token. The container drops root privileges before starting Node and requires Chromium sandbox support; if the host denies sandbox startup, scraping fails without falling back to an unsandboxed browser. Check scraper logs after deployment. Do not grant privileged mode to bypass this restriction.

**Chromium compatibility:** `CHROMIUM_SANDBOX=true` is the secure default. On Railway the sandbox launch test failed with a Linux permissions error; set `CHROMIUM_SANDBOX=false` explicitly if you accept reduced isolation. On other providers keep it enabled unless testing demonstrates incompatibility. No automatic fallback occurs. Non-root execution and application-level browser network restrictions remain in either mode, but do not replace the Chromium sandbox or OS-level isolation.
