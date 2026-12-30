# ownsfera

ownsfera is a personal feed for news, creators, podcasts, public profiles and your own posts. Marketplace search collection has been retired; existing saved searches and cached results are retained. External services can change or stop working. The software is provided as-is, without guarantees of accuracy or availability.

## Follow what matters

- **Bandcamp (experimental, opt-in):** follow an artist's public music catalogue by pasting or sharing an artist, album or track URL. The follow action normalizes the source to the artist's `/music` page; sharing as a post or story preserves the original link. Instance administrators may enable `BANDCAMP_AUTHORIZED_ACCESS=1` only with authorization to retrieve Bandcamp pages. No Bandcamp account or external RSS service is required. Catalogue availability and publication dates depend on the public metadata.

- Use **+ → Follow a source**, scan a URL QR code, share a link from Android or use the bookmarklet. All use the same link recognition flow.
- **Menu → My algorithm** configures order, source balancing, diversity and read-post visibility; set individual source/search priorities in Followed. Preferences are saved per account. Mark read/unread explicitly on posts. Default order is chronological. **Favor less active sources** (off by default) optionally gives sources with fewer observed timeline posts in the last seven days a virtual recency bonus of up to 12 hours, without changing publication dates or hiding posts. Counts include read posts and are estimates from the available, bounded feed cache rather than complete publication histories. Existing priority/read groups and source diversity remain in effect.
- The two header icons independently show or hide feeds and searches, including stories. Both start enabled.
- Historical saved searches and their cached results remain in storage, but are no longer displayed in the main timeline or stories. Story previews without usable images show source initials; the full-screen story uses a plain background.
- **Menu → Followed** contains searchable lists of active sources, clickable URLs, name editing, removal and individual update errors. Active feeds show estimated next fetch. Use + to add new sources.
- The timeline refreshes while open and renders more cached posts as you scroll. Enable Web Push in Settings → Notifications. On compatible browsers, a notification already present is silently replaced by the latest summary for the same profile and category (feed, comments, reactions or private messages). Opening or dismissing it allows the next event to alert again. Existing batch timing and individual preferences are preserved. Counts include only newly detected activity since the current notification appeared, not older unread feed history; opening or dismissing it resets that notification count. Push summaries do not include publication or message text.
- The story viewer requests a screen wake lock on supported browsers (including public profiles). It releases the lock on close or when the page is hidden, and requests it again when visible. Browser or battery restrictions may prevent the lock.
- Share a story using its Share button in the authenticated viewer; playback pauses while the sharing or chat destination dialog is open.
- Save a story using its bookmark button in the story viewer. Saved stories appear in the existing Bookmarks section alongside saved posts and searches; a feed item shown both as a post and as a story shares one bookmark.
- **My profile** in the menu lets you publish posts and stories and share your public RSS, Atom or JSON Feed.

## Privacy, trusted circles and privacy stickers

- Publish publicly, only for yourself, or for one or more of up to three custom trusted circles. Circle members must be existing local or federated followers.
- Use **More → Audience → Edit circles** to manage your circles. Authorized private publications appear alongside public ones without duplicates.
- Place the 🫣 privacy sticker on a photo in a post or story to publish a masked version while allowing one selected circle per photo to see the version without the sticker. The author can later explicitly choose to publish all photos without the stickers in Edit; this is irreversible for copies already shared.
- Public feeds remain unchanged; private feeds and manifests are static, with authorization for private HTML and media and signed requests between compatible servers.
- Revocation controls future access, not previously saved copies. This is not end-to-end encryption.

See [Privacy and trusted circles](docs/PRIVACY.md) for user instructions, federation and security limitations.

## Official Docker image (GitHub Container Registry)

ownsfera can also be installed from the project's Docker image, built from the same GitHub source by [GitHub Actions](.github/workflows/publish-container.yml).

**Image:** `ghcr.io/jesty/ownsfera`

```bash
docker pull ghcr.io/jesty/ownsfera:main
```

The `:main` tag follows the current `main` branch and is **not a stable release**. Every published build also has an immutable-by-convention `:sha-<commit>` tag. The `:latest` and semantic-version tags are reserved for tagged releases (`v1.2.3` etc.), not for daily development builds.

**Important:** GHCR packages are initially private by default. Until the owner changes the image package's visibility to **Public** in GitHub Package settings, anonymous `docker pull` will fail; the example above is usable by everyone **only after the package is published and made public**. No real image is claimed available before its publish workflow succeeds.

To deploy the image with persistent user data, pass `PUBLIC_URL` (the final HTTPS origin), a stable random `SESSION_SECRET` (at least 32 characters), and mount a persistent volume at `/data` with `WATCH_DATA_DIR=/data`. See [Docker/GHCR self-hosting guide](docs/DEPLOY_DOCKER.md). Deploying a fresh image does not migrate accounts from any other instance.

## Deploy your own ownsfera on Railway (public GitHub source)

ownsfera is designed to be deployable as a **single Railway service** from this repository's root `Dockerfile`, with its **own HTTPS hostname**, **64-character generated session secret**, and **persistent volume** mounted at `/data`. This creates an independent installation of the unified feed, with passkey sign-in and data belonging to that installation.

**[Railway self-hosting and template setup guide](docs/DEPLOY_RAILWAY.md)** — includes the exact variable values and first-run checklist.

The repository is public and the official one-click Railway template **has not been published**. The template can use the `main` branch directly. We will add the real **Deploy on Railway** button only after the template is tested and assigned a URL.

## Other hosting providers

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Fjesty%2Fownsfera)

Render uses the included Blueprint with a paid persistent disk and generated secret. [Render setup guide](docs/DEPLOY_RENDER.md).

[Create Hetzner Docker server](https://console.hetzner.com/deploy/docker-ce) · [Hetzner automatic installation guide](docs/DEPLOY_HETZNER.md)

[Create Railway project](https://railway.com/new) · [Railway setup guide](docs/DEPLOY_RAILWAY.md)

[Open Northflank](https://app.northflank.com/) · [Northflank setup guide](docs/DEPLOY_NORTHFLANK.md) — guided Docker deployment with one persistent volume; live validation pending.

[Coolify documentation](https://coolify.io/docs/) · [Coolify setup guide](docs/DEPLOY_COOLIFY.md) — Git-based Docker Compose on your own server.

 See [hosting options](docs/DEPLOY_PROVIDERS.md) for Coolify, Fly.io and Docker Compose. Heroku and DigitalOcean App Platform are not supported with the current local persistent storage architecture.

## Multiuser edition

ownsfera uses one personal feed with passkey (FIDO2/WebAuthn) sign-up and sign-in. Google/Facebook are no longer standard login options; legacy OAuth is available only for recovering an existing account before adding a passkey. Without a configured public URL and session secret, the app starts in a local, single-user mode. The interface supports English, Italian, French, Spanish, and Portuguese and is mobile responsive.

## Setup

1. Node.js 22+ (`npm install`); FFmpeg and FFprobe are required for existing media preparation.
2. **Local mode (no login):** simply run `npm start`; no `.env`, `PUBLIC_URL` or OAuth credentials are required. The server binds to `127.0.0.1:3000` by default and opens the browser. Existing `the legacy data directory's `state.json`` searches are imported once into the persistent local account when its subscriptions are still empty; the original file is not deleted.
3. **Authenticated mode (passkeys):** copy `.env.example` to `.env` and set `PUBLIC_URL` and `SESSION_SECRET`. Google/Facebook credentials are only relevant to older account recovery. `npm start` does **not** load `.env` automatically: use `node --env-file=.env --import tsx src/server.ts` or export variables in your shell. For development `npm start` after exporting them.
4. Set `PUBLIC_URL` to the exact origin users visit. For production, use HTTPS and a reverse proxy (e.g. Caddy) with `HOST=127.0.0.1` if it is on the same host, or a protected Docker network. Configure the OAuth redirect URIs:
   - Google: `${PUBLIC_URL}/auth/google/callback` (configure OAuth web application in Google Cloud Console).
   - Facebook: `${PUBLIC_URL}/auth/facebook/callback` (configure Facebook Login for Web and valid OAuth redirect URI in Meta Developers).
5. Provide a strong stable `SESSION_SECRET` via a secret manager, not git.
6. In production point `WATCH_DATA_DIR` to a mounted persistent directory. Run a single application instance with the existing HTTP and messaging workers sharing the same persistent data root.

If neither OAuth nor a complete PUBLIC_URL/SESSION_SECRET pair is configured, login is entirely bypassed. Guest access is deliberately localhost-only by default: deploying it publicly without auth would expose everyone’s searches and administrative actions. For mobile/remote use, configure passkeys and HTTPS. An explicit `OWNSFERA_ALLOW_GUEST_REMOTE=1` override exists solely for a trusted private network (e.g. behind Tailscale). The app only enables configured identity providers otherwise. Accounts are identified by their provider-specific stable subject; different Google and Facebook identities are **not linked** automatically.

## Access key and family-assisted recovery

On authenticated installations, access key login and family-assisted recovery are available by default. From **Menu → Family and Profiles → Family Security Management**, family recovery is enabled by default for existing and new Access Key accounts; members can disable or re-enable it with fresh authentication. A dishonest manager can simulate a request, so disable family recovery if you do not trust your family manager. Only family managers see the authorization form. Access Keys are chosen at initial authorized account registration; passkey-only accounts cannot add an Access Key afterward. A current Access Key session offers **Replace access key** and can register passkeys on the same account. The family manager can authorize a recovery only using the code communicated directly by the requester; there is no pending-request inbox or automatic notification. Existing passkeys are retained. The instance administrator/setup-token gate still applies to new-account registration.

To disable either feature, set `ACCESS_KEY_AUTH=0` or `FAMILY_RECOVERY=0` in the server environment and restart. Disabling access key authentication also disables family recovery; make sure access-key-only users retain a working sign-in method before doing so. Guest and demo modes never offer these features. Telegram recovery is not affected.

## Passkey authentication (FIDO2 / WebAuthn)

Passkeys can be used **completely independently**: a person may create a new account and later sign in using only a passkey. Google/Facebook is recovery-only for existing accounts.

1. To create a standalone account, select **Create account with a passkey** on the public landing page and confirm on the device. For legacy accounts, use recovery and link a passkey to the existing account.
2. Once signed in, open **Menu → Devices** to enroll additional devices/passkeys, using biometrics, PIN, or compatible security keys.
3. On a later visit, choose **Sign in with a passkey**. The registered passkey restores the **same user ID and saved searches**.
4. Registered passkeys are listed in Devices and can be removed, but the last passkey on a standalone account cannot be removed. **There is no email/password recovery for standalone passkey accounts. Losing every registered passkey can permanently lock you out.** Create an additional passkey on another device or a synced passkey manager before relying exclusively on this login method.

The server checks challenge, origin, relying-party ID, user verification, cryptographic signature, and authenticator counter using `@simplewebauthn/server`. Only public credential material is saved in `shared/passkeys.json` on the persistent data volume, not any private key. Registration challenges are one-use and expire after five minutes. Passkeys require a secure origin (**HTTPS**, or localhost in development) and a compatible browser. The RP ID is derived from `PUBLIC_URL`: switching domains invalidates previously enrolled passkeys for the new domain. Keep `PUBLIC_URL`, `SESSION_SECRET`, and the persistent volume stable. The one-time challenges live in the Node process, so this implementation is for **one instance only**.

## Storage

```
${WATCH_DATA_DIR:-<legacy-data-directory>}/
  users/u_<sha256 prefix>/state.json         # own subscriptions and custom display names
  shared/searches.json                       # canonical URLs, scan cache, global scan timing
  shared/images/<sha256>                     # shared downloaded photos
  shared/passkeys.json                       # WebAuthn credential IDs, public keys and counters
```

## Historical saved searches

Automated marketplace collection and new search subscriptions are retired. Saved search subscriptions, stored settings, listing and photo caches, and the original source URLs remain stored for historical API compatibility. No server-side scraper browser is installed or launched, no new marketplace photos are downloaded, and historical cached images are not automatically evicted. Legacy `SCAN_*` environment variables no longer affect application startup; the new-watch, manual-scan and cache-clear endpoints return HTTP 410.

Historical URL canonicalization remains in memory when reading existing data so that previously equivalent filters continue to resolve to their stored results. Normal startup does not rewrite saved search settings or delete stored results. Legacy imports remain supported.

Existing legacy single-user data at `the legacy data directory's `state.json`` is **not auto-imported into an arbitrary account**. Back it up and explicitly migrate it to the correct user if necessary.

## Known limitations

- OAuth requires provider credentials, configured callback URLs, and HTTPS in production; third-party provider approval may be needed for general public availability.
- Facebook account information and IDs are validated server-side; only name and derived opaque ID are kept.
- The local SQLite and media architecture currently supports one deployment instance.

## Historical cross-country search grouping

The existing IT/FR canonical URL mapping is retained solely to look up historical results. Other country hosts and original subscription URLs are unchanged. No new scans or cross-country cache migration are scheduled.

## Authentication fallback

- **Neither OAuth nor PUBLIC_URL+SESSION_SECRET configured:** automatic local single-user mode; no login page, no sign-out button, localhost only by default. Persistent data lives under `users/<stable-local-id>/state.json` and the existing shared cache. Legacy searches from `ROOT/state.json` are imported on first local boot if the local account has no searches.
- **PUBLIC_URL and a 32+ character SESSION_SECRET configured:** multiuser authentication with standalone passkey signup/login, even without any OAuth credentials. Configured legacy providers are recovery-only.
- Do not expose guest mode publicly: every visitor would be the same user.


## Installable PWA and following links

Android (Chrome): serve the app over **HTTPS** and install ownsfera from the browser menu. Share a public website or feed using **Share → ownsfera**.

iOS/iPadOS: Web Share Target is **not supported** by Safari home-screen web apps. Continue to use **+ → Follow a new feed or search**, the desktop bookmarklet, or a separately configured Apple Shortcut accepting URLs from the iOS share sheet and opening the hosted HTTPS app's `/share-target?url=<URL-encoded-public-link>`. The shortcut is a workaround, not a native PWA share target.

Public web links use source discovery or a post draft. New marketplace search subscriptions are disabled. Existing subscriptions and cached results are retained.


## GitHub and versioning

This repository is intended to be **private**. Keep runtime data and secrets outside Git.
All app files are tracked except those listed in `.gitignore`.
After creating an empty **private** repository on GitHub, push it with:

```bash
git remote add origin https://github.com/YOUR_USERNAME/ownsfera.git
git push -u origin main
```

The application is not deployed merely by publishing the source to GitHub.


## Railway deployment (Docker + persistent volume)

The repository includes a `Dockerfile` based on the official Node.js 22 Debian slim image, with FFmpeg, FFprobe, CA certificates and privilege-dropping utilities. Railway should use the Dockerfile builder; the entrypoint runs the application as the non-root `node` user. On upgrade, keep the same mounted `/data` volume; the entrypoint repairs ownership if needed without changing file contents.

1. In Railway, add a **persistent volume** to the ownsfera service with mount path **`/data`**. The app automatically uses `RAILWAY_VOLUME_MOUNT_PATH` when `WATCH_DATA_DIR` is absent. Alternatively set `WATCH_DATA_DIR=/data` explicitly. Make sure both paths match exactly.
2. Set `PUBLIC_URL=https://YOUR-DOMAIN` and `SESSION_SECRET` for passkey authentication. Legacy OAuth credentials are only needed for existing-account recovery. Do not enable public guest access.
3. Set public networking / target port to match the actual `PORT` environment variable. The app binds to `0.0.0.0` automatically on Railway.
4. Deploy a **single replica** because the application uses local SQLite and media storage. Keep the data and the image cache on the mounted volume.
5. Check the startup log: `Data: /data` (or your chosen mount). If it still shows `the legacy default data directory`, the volume was not configured correctly.

**Important:** Files written to the old ephemeral path `the legacy default data directory` are not copied automatically to the volume. If a previous deployment's filesystem is gone, these files may not be recoverable. Switching between guest mode and Google OAuth also changes the identity and does not migrate guest searches into the Google account.

Do not create a new volume expecting Railway to migrate data from an old container. Back up the volume before making potentially destructive changes.


## Branding and install icons

`web/icon.svg` is the canonical ownsfera logo (white magnifying glass with clock hands, no star). The header, favicon and sign-in page use it. `/icon-192.png` and `/icon-512.png` are rendered as PNG from the same SVG at server startup using `@resvg/resvg-js`. The PWA manifest and Apple touch icon point at the new endpoints. After updating the PWA, an already installed home-screen shortcut may need to be removed and reinstalled to refresh its OS-managed icon.

The repository and environment variable names remain unchanged intentionally, so existing saved searches, OAuth identities, volumes, localStorage and share targets continue to work after the rebrand.

### Family and profiles
Create a family explicitly from the menu. Each person has independent credentials and data; personal/work profiles can share a credential. Pair new devices with all or selected own profiles. New independent members require instance administrator authorization. Existing installations with one account automatically assign its administrator role; no setup token is required. See [docs/FAMILY_ACCOUNTS.md](docs/FAMILY_ACCOUNTS.md).

### Publication editor
Posts support up to ten ordered photos. Stories use a vertical canvas with one image or short video, customizable background and movable text/emoji overlays. Choose from gallery, capture photo/video, share a link or open the editor. Video limit: 30 seconds in the browser, 15 MB per file.

Story photos can be moved with one finger and resized/rotated with two fingers; desktop controls provide size, rotation and reset. The post composer expands to the available viewport height.

Video stories advance when playback ends; their progress bar follows actual media playback rather than wall-clock time.

Personal stories appear in the story strip and personal posts in the timeline. My profile has separate Post and Story tabs with deletion. RSS and search previews retain existing behavior.

## Advertising (AdSense for Platforms)

Profile owners can create named Google AdSense configurations with their publisher ID and ad slot in Settings → Advertising. Select one separately for a public profile or each new publication. Selecting a publication provider forces the ADV disclosure even if the configuration is later removed. AI Generated and age labels are independent.

Actual Google ad requests are disabled by default. In the Advertising section, the instance administrator can configure AdSense platform settings: the platform publisher ID, privacy policy HTTPS URL, confirmation of Google platform/domain approval, confirmation that Google Privacy & messaging certified consent messages have been published and tested, and the enable switch. Settings are persisted atomically in the social data directory. No environment variables or restart are needed. The host publisher ads.txt entry is served at /ads.txt once an ID is saved. Confirm the required seller relationship and platform-domain whitelist with Google, and onboard child publishers before enabling. Google Privacy & messaging must be configured in the Google account; the confirmation checkbox is not itself a consent mechanism or approval verification. Disable Auto ads in Google to keep placements limited to selected pages. See https://developers.google.com/adsense/platforms/transparent/ad-tags and https://support.google.com/adsense/answer/13554116 .

Affiliate providers can be configured independently with a name, HTTPS affiliate URL and banner text, without Google setup or third-party scripts.

One responsive ad placement is appended to the standalone public post/story page or the public profile page, not the scrolling timeline. Sponsored stories can be opened as standalone pages; the timed story overlay does not automatically request or refresh Google ads. Age-labelled publications, and profiles containing them, do not request ads as a conservative eligibility rule. Ads are never embedded in RSS/Atom/JSON feeds. Ad delivery is subject to Google approval, consent, available inventory and browser blocking. Removing a provider stops delivery for its publications without removing ADV labels.

### Backend performance controls

Defaults for the 500 MB Railway volume and 1 GB RAM instance: `RSS_CACHE_MB=64` (estimated memory budget, max 1000 sources, 30 min idle eviction), `RSS_CONCURRENCY=4`, `SHARP_JOBS=1`, `SHARP_THREADS=1`, `MEDIA_UPLOAD_CONCURRENCY=2`. RSS freshness remains unchanged. Queues are bounded; overload can require retrying. Social image uploads now accept at most 40 megapixels. Existing social media is not evicted. The global volume may still fill with user media; monitor capacity separately. Runtime logs prefixed PERF include Node memory, cgroup memory where available, event loop delay and cache/queue counters every minute. Historical listing images remain read-only; their inventory is reported separately from active media. RSS cache bytes are an estimate, not a heap measurement.


## ownsfera rebranding (2026-12-01)

The official brand is `ownsfera` and the public GitHub Pages site is https://ownsfera.com. The repository is `jesty/ownsfera`. The existing Railway application hostname (`https://secondwatch.up.railway.app`), persistent volume, credentials and federation signing identities must remain compatible; the database and browser preference identifiers use the ownsfera brand; the public instance discovery URL is now `/.well-known/ownsfera.json` without an alias. GitHub Pages hosts only the static website, not the authenticated backend. Do not change the production `PUBLIC_URL` without an explicit passkey migration plan. The new GHCR package may need to be made public separately. Verify CI, Pages deployment and existing instance sign-in before declaring the migration complete.

### Interactions

See [Cross-server security and federation](docs/FEDERATION.md) for the signed interaction protocol, trust model, operational requirements and intentional absence of federated follows.

Ownsfera publications (posts and stories) support one authenticated reaction per actor, including Like and five emoji. RSS and Atom advertise `ownsfera:reactions`, JSON Feed uses `_ownsfera_reactions`. Public reaction endpoints expose counts; writes require local authentication or a signed ownsfera instance envelope. The model exposes ActivityStreams Like/EmojiReact representations, not full ActivityPub. Interactions settings apply globally and per publication. Notifications are stored in SQLite and marked read per profile.

### Video preparation

Video originals up to 60 MB are normalized to H.264/AAC MP4 before publication. Stories longer than 30 seconds require confirmation before physical trimming. Output stays within 15 MB; ordinary posts are not trimmed to story length, but have a bounded five-minute processing limit. FFmpeg and ffprobe must be installed for non-Docker installations. Conversion is serialized and temporary inputs are removed. Abandoned prepared uploads remain private and follow the existing orphan cleanup policy.

Family and Profiles collapses the creation forms and edits the display name and birth date of owned additional profiles or administrator-managed family members with fresh proof. A pending member's enrollment method can change only before any credential is registered; stale QR grants are invalidated while holding the completion lock. Already active accounts keep their existing credentials and login username. The final Family Security Management card contains the new-family QR scanner first, followed by eligible recovery controls.

### Upgrade to the ownsfera identifiers
Existing installations must back up their storage and stop all application processes before changing the SQLite filename and deployment volume configuration. Use the existing data directory with `WATCH_DATA_DIR`; preserve the public URL, secrets and account identifiers. The revised federation discovery and feed extensions require peers to upgrade together. Browser preferences may need to be set again. Never create a new empty volume for an existing account.

For an older self-hosted installation: stop every replica and back up the mounted volume, checkpoint the previous SQLite database with `PRAGMA wal_checkpoint(TRUNCATE)` and check `PRAGMA integrity_check` before renaming `secondwatch.db` to `ownsfera.db` in the same data directory. Do not copy or rename an active WAL database. Keep the existing volume mounted (or explicitly transfer its contents offline); do not allow Docker Compose to initialize a replacement empty volume. Reconfigure older environment variable names to the current names before starting. Keep the original backup until credentials and profile data have been verified.
