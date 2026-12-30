# ownsfera — project handoff for a new ChatGPT/Codex/AI coding session

**Updated:** 2026-11-30. This is a living handoff, not a deployment guarantee. Start by reading the root [AGENTS.md](../AGENTS.md), then verify the latest commit, code and CI status rather than trusting this snapshot.

## How to resume without the old chat

Tell the new agent:

> Work on GitHub repository `jesty/ownsfera`, branch `feature/family-accounts`. Read root `AGENTS.md` and `docs/PROJECT_HANDOFF.md` **before editing**. Verify current GitHub Actions and Railway deployment. Continue from the open work listed there; keep `main` as the release branch; do not merge without approval.

Give the agent GitHub/Railway access (or upload those two files) if the tools cannot access the repository. Neither this Markdown nor an assistant's memory automatically gives a new chat access to private code.

## Product vision and decisions

ownsfera is a cohesive PWA with one personal feed of followed publications, creators, podcasts, plus personal posts and stories. The user is Italian.

### Shared links and Android share sheet

- Followable RSS/site/podcast/social source → discover and follow in Feed. Spotify show links should resolve to public podcast RSS if available (sometimes via Apple Podcasts). A publication homepage (notably `https://www.repubblica.it`) is a follow source even if it is not itself an RSS URL.
- Already-followed feed → create a new post **with explanatory, dismissible notice** and original URL in post.
- Everything else → draft a new post, with embedded YouTube video or Open Graph preview where possible; files (image, video, PDF, TXT, ZIP, Word, Excel) can be attached. Never auto-publish.
- If discovery is ambiguous, ask to follow or publish; don't silently guess.
- Relevant source files: `src/share.ts`, `src/share-upload.ts`, `src/server.ts`, `src/social.ts`, `social/main.tsx`, `social/link-preview.tsx`, `web/manifest.webmanifest`.

### Feed UX

- One-tap photo icon next to plus button. Camera photo opens New post and focuses message; photo filename hidden.
- Photo preview **without purple mat**; Edit photo bottom-left overlay, delete X top-right, both translucent.
- Image editor offers crop, rotate, zoom, drag for posts and avatar. Photo-only posts allowed.
- Profile editing under **My Profile** via textual Edit beside Public profile, not pencil icon. Avatar can be changed. QRcode beside Edit shows QR for public profile URL.
- `+` includes follow via scanning QR; device pairing QR is handled separately.
- Search among followed sources and searches, open links, edit names, remove follows, show last and estimated next fetch and per-row errors with an errors-only filter.
- Independent RSS and search header checkboxes; no header title or separate search screen. Group search matches per scan into swipeable posts and one story per search. Show source initials for missing images in story previews only; keep the full-screen background plain and the text/link clickable with explicit previous/next arrows above it. Timeline refresh while open and progressive rendering (40 posts).
- Phone push notifications with per-follow switches remain requested but not implemented; no sound notifications.

### Shared identity, appearance and Devices

- All follows and posts use **one** identity/account, session, and persisted passkeys.
- Shared localStorage key: `ownsfera-theme`; one compact settings menu.
- A dedicated **Devices** menu item opens `/social/devices`, manages passkey list/name/removal and scans pairing QR.
- Logged-out/new device: `/devices/add` (“Add this device” on login), immediately generates 120-second QR. Already authenticated existing device scans this code via Devices, reviews and approves. New device creates a separate WebAuthn credential tied to original account ID, then signs into that account.
- Do not silently merge or delete account data. If new device was already on a different account, warn that data do not transfer and could become inaccessible if its old passkey is lost.
- Protect the currently used credential from removal, and protect last passkey in any account. Show editable names for each.
- Pairing code is public QR request ID only; a different random secret stays on the new device; POST requests carry secret in body, not URL. Server pairing is in memory (single instance). See `src/device-link.ts` and `src/device-link.test.ts`.

## Synced passkeys: pairing recovery (2026-11-30)

Some Android/iCloud credential managers synchronize an existing ownsfera passkey to another device. Attempting to create another credential with the same RP/excluded credential returns WebAuthn `InvalidStateError`: "The user attempted to register an authenticator that contains one of the credentials already registered with the relying party." This is **not a QR expiry**.

The new-device screen now exposes **Accedi con una passkey già disponibile**. After QR approval it obtains account-scoped WebAuthn authentication options from `/api/devices/link/existing/options`, authenticates an existing credential with `navigator.credentials.get`, and verifies against the exact approved owner's account ID via `/api/devices/link/existing/verify`. If validated, it signs into the primary account without creating a duplicate key or touching any other account's data. For genuinely new credentials, the existing `navigator.credentials.create` route remains. A credential for another account must **never** be reassigned or accepted.

Keep both client-side allowCredentials conversion and server-side approved-account validation. Do not remove the existing credential exclusion list to suppress the error. The same synced passkey is **one credential** across devices, not two separately removable credentials. Recheck CI, deploy, and real-device flow after any changes.

## Important outstanding engineering work / verification

These are **not claims of completed deployment or full device test**:

1. **Device name field wired:** `web/device-link.js` sends the new device's optional name to `/api/devices/link/verify`, and `src/passkeys.ts` stores a trimmed maximum-60-character name for the new credential. Verify end-to-end on actual devices.
2. **Security and UX review of current credential protection.** The signed session has `credentialId` for direct passkey logins; OAuth sessions or older sessions may not have one. Ensure the UI does not mislabel an unidentifiable current credential and that deletion is safe. Consider requiring a recent WebAuthn assertion for sensitive deletion/pairing approvals, rather than relying solely on a long-lived session. Don't remove protections.
3. **Account coexistence behavior:** linking the new device switches its session to primary account. It does NOT delete the previous account data or existing passkeys. The warning must accurately say data are **not transferred** and could become inaccessible, not claim guaranteed deletion. A new device with previously stored credentials but no active session cannot be reliably distinguished from a brand-new device.
4. **120-second QR semantics:** the QR approval expires after 120 seconds; after approval, new device has a separate short (currently 120-second) WebAuthn window. The UI can renew expired QR.
5. **Device pairing durability:** server keeps pairing in a process-local Map; valid for one Railway replica, requests die if process restarts. Don't scale to multi-replica without a shared store/atomic consume.
6. **Re-check final CI and Railway deployment for the latest branch commit**; previous jobs passing does not prove a later commit passed. Test actual Android two-device camera and passkey flows in person.
7. Make sure language translations stay in sync; new device onboarding page currently has English copy and should ultimately use shared i18n language preferences.
8. Test that `/social/devices?approve=...` is preserved when a signed-in device navigates there; the React page reads the query once, then clears it on success/reject. Use actual mobile PWA tests when possible.
9. Passkey cloud-sync nuance: a passkey can sync across hardware. 'Device' is a user-facing label for credential, not guaranteed cryptographic proof of a physical device. Avoid asserting one key always equals one physical device.

## Devices: separate signed-in browser sessions from registered passkeys (2026-11-30)

**Why:** Logging in on a laptop with a passkey on a phone does not create an additional WebAuthn credential. Both browsers can use the same synced/cross-device credential while having **separate authenticated sessions**. The user explicitly wants Devices to show the laptop too.

- Backend `src/device-sessions.ts` tracks server-enforced, revocable **browser sessions** with random session IDs in signed HttpOnly cookies. Stored at `ROOT/shared/device-sessions.json`, with atomic writes. No secret tokens, full user-agent or IP addresses are exposed to browser UI. `src/auth.ts` issues these for passkey/OAuth login; existing valid legacy cookies are migrated on next authenticated use (and a revoked legacy token cannot silently re-create a session).
- API `GET /api/devices/sessions`, `PATCH /api/devices/sessions/:id`, `DELETE /api/devices/sessions/:id`. Users may rename or revoke other browser sessions; revoking the current one is intentionally blocked (sign out instead). Every subsequent authenticated request must validate the session ID against the server-side active registry.
- UI `social/devices.tsx` includes **Active sessions** (with labels, last seen, current device and revoke actions) and **Registered passkeys** separately. A passkey may be used for several sessions and appears only once in credential list; revocation of a session does *not* remove the passkey.
- User expectation: old logged-in browsers appear **after their next request**; the system cannot retroactively discover every earlier device. Browser user-agent labels are **approximate**, and a browser session is not a hardware-verified device identity.
- Tests: `src/device-sessions.test.ts` covers two sessions using one passkey and server-enforced revocation.

**Review notes:** Sessions are persisted synchronously in a JSON store, matching existing single-process deployment. Do not run multiple Railway replicas without adding an atomic shared datastore. Expiry is tied to the 30-day signed session cookie. Privacy: do not record precise IPs or fingerprint devices. Test revocation and cookie upgrade on actual browsers, especially Android PWA and laptop. Do not promise that deleting a passkey closes all previously signed-in sessions.

## Public homepage / Help (2026-11-30)

- **The logged-out homepage uses `web/home.html`; `/help` uses `web/help.html`.** Both are rendered by `src/server.ts` through `helpPage`, but homepage edits must not change Help. The signed-in root redirects to `/social`; legacy paths redirect too.
- Keep both animated demonstrations, three-step guide, mobile sharing tutorial and bookmarklet, with copy and mock screens reflecting the unified feed.
- Feed now has a substantial dedicated public section (`#social`) with source examples and external provider logo icons (la Repubblica, Substack, Bluesky, Mastodon, YouTube, Spotify and Apple Podcasts, RSS/Atom), link-follow and Android Share explanation, CSS **animated illustrative news-website → system share sheet → Feed follow** (16-second loop with Replay and reduced-motion support), creator posts preview and explanation of public RSS/Atom/JSON feeds.
- Public roadmap copy must be carefully worded: following/subscriptions and public author feeds **are available**; user-controlled algorithms, an open-source **public release**, easy independent hosting, comprehensive data export and user-defined advertising management **are goals, not shipped features**. The project is currently a private GitHub repo. Do not promise current public open-source availability or ADV controls.
- English source UI with translations in `web/i18n.js`. Provider logos represent examples, not affiliations.
- Regression checks in `src/help-landing.test.ts`; they verify product clarity, animation, examples, disclaimers, future-vs-current labels. If editing the help page, keep animation accessible and responsive.

### Homepage refresh: Feed first, fictional news demo, mobile navigation

- User explicitly requested the claim **"Your interest, your data. Everything in a safe place."**. Keep this copy until the user chooses a different English version; note the stylistic suggestion that plural "interests" is more idiomatic and "safe" could be too strong a security claim. The claim is in a global opening section, `#welcome`.
- Homepage order: multiline claim → feed overview → three-slide tutorial carousel (news sharing, followed searches, personal publishing; `#tutorials` / `#searches` / `#publish`) → three-step guide → self-hosting → CTA. Help is a task-oriented guide with a responsive topic index, both independent animations, account/device instructions, followed management, troubleshooting and browser shortcuts; marketing copy is omitted. Help-only content is absent from the homepage template; both demos are preserved and joined by an animated publishing preview; slides alternate on CSS animation completion (16/24/12 seconds), with direct slide selection and replay; no arrows or separate pause button. Clicking the animation itself pauses/resumes it with one-second feedback, preserving playback position. Reduced-motion mode disables automatic advancement.
- The two top chips have been removed from the homepage.
- The previous real publication example (la Repubblica) was deliberately removed from the public landing and the animated demo uses the **fictional** URL `https://www.myfaken.ews`. Do not insert this fictional domain into backend source discovery or claim it has a real public RSS endpoint. The news → Share → Feed onboarding demo is labeled illustrative, and its visual content and site name are entirely fictional.
- The actual supported-source example list uses logos for Substack, Bluesky, Mastodon, YouTube, Spotify and Apple Podcasts, plus RSS/Atom. The real publication has been removed. The user's request for a similar video was satisfied by an inline looping CSS animation, with Replay/reduced-motion support; a separate video file is not needed unless explicitly requested.
- Keep honest future-only tags on public release, algorithm controls, self-hosting and advertising management; do not imply those are shipped.

### Open-web mission statement in Feed landing

- The user explicitly requested a small, opinionated manifesto explaining **the project's perspective** that platform capitalism successfully absorbed parts of the open web, moving independent communities into privately controlled platforms, and that ownsfera aims, on a small scale, to return some control to people who create, read and share.
- `web/help.html` includes the manifesto in `#social .feed-principles .feed-manifesto`, under "WHY WE'RE BUILDING THIS", with introductory **"We believe"** wording to distinguish the project's interpretation from settled or objectively established fact.
- The immediate actions are follow by URL and public feeds, not a claim that the full open-source/self-hosting/algorithm/ADV roadmap is already implemented. Keep the closing "Not a promise to change the internet overnight" qualification.
- Translations in `web/i18n.js`; regression assertion in `src/help-landing.test.ts`.

## Login modernization: passkeys first, legacy OAuth recovery only (2026-11-30)

- The user requested removing **Google and Facebook as normal authentication choices** while **not breaking access to any pre-existing search and feed account data**. The public homepage and Help now show only passkey sign-up/sign-in and device pairing as standard methods.
- Existing sessions signed with Google/Facebook remain valid until normal cookie expiration; existing identity IDs and all user data stay untouched. Do **not** forcibly log them out, delete OAuth account files, or change account IDs.
- The homepage includes a discreet **Recover an existing account** link only if a legacy provider is configured. `GET /auth/recover` is a localized recovery-only page that offers the original providers for *existing* accounts and instructs the user to register a passkey on the same account before signing out. This path is temporary so existing users do not get locked out.
- OAuth callback `src/auth.ts:oauthFinish` accepts an asynchronous existing-account verifier that executes **before** creating a new signed session. `src/server.ts` checks existing search user folders, WebAuthn passkeys, and `ROOT/social/users/<id>.json` for Feed-only accounts. OAuth callbacks **may not create new accounts**. The algorithm generating OAuth account IDs remains unchanged (`sha256(provider:subject)`); do not change it.
- `social/devices.tsx` detects an active legacy session and shows an explicit warning to add a passkey before sign-out. WebAuthn registration under the existing session writes a credential owned by the *same* account ID, so future passkey logins use original posts, follows and searches.
- Keep the fallback recovery option until all old users have migrated. The user asked to *remove Google/Facebook authentication*; once an explicit migration/sunset plan exists and affected users have moved, remove OAuth credentials and recovery endpoints separately. Never silently strand users without a passkey.
- Homepage and Help use separate HTML templates (`web/home.html` and `web/help.html`). They use `web/i18n.js` to choose browser language automatically (Italian, English, French, Spanish, Portuguese), with a flag picker at top right; user-selected language is saved in `ownsfera-language`. Also show language picker in legacy recovery.
- Previously missing provider logos were loaded from `cdn.simpleicons.org`, which was blocked by the homepage CSP `img-src 'self' data:`. Feed provider icons are now **inline branded SVG** instead of remote images; do not reintroduce external images without proper security review.
- Shared three-step onboarding with step 2 **Copy or Share the URL** lives after homepage claim in the unified overview. Browser bookmarklet uses `/share-target?url=` and supports source discovery; ambiguous links ask the user.
- `src/help-landing.test.ts` covers the unified homepage, provider icons, translations, bookmarklet and legacy recovery. Run all CI checks for the final commit.

## Public GitHub repository / Railway one-click deployment preparation (2026-11-30)

- User decided **use the future public GitHub repository as the Railway template source** rather than a separate prebuilt/private Docker image. Repository is still private until the user explicitly changes visibility. **Do not change its visibility, merge to `main`, change production Railway credentials, or publish a public template before the user makes the repository public.**
- Created `docs/DEPLOY_RAILWAY.md` and linked it from `README.md`. This is the exact template blueprint for a single source-GitHub service using the existing root `Dockerfile`, public Railway HTTPS domain, attached persistent volume `/data`, `WATCH_DATA_DIR=/data`, `PUBLIC_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}`, `SESSION_SECRET=${{secret(64)}}`, `OPEN_BROWSER=0`. Do not reuse the production volume or secret; avoid deploying as guest on a public host.
- Previous integration was merged to `main`; the unified feed work is on `feature/family-accounts`, currently the Railway source. Future public templates use `main` after approved merge. No fake/unverified deploy button URL should be published; Railway generates it once the official template is published.
- **Do not add `railway.json` or `railway.toml` just for the public template:** Railway's Config as Code is deprecated for newly created services. The existing root Dockerfile is detected automatically. Configure the volume/domain/variables in the template editor.
- Only implement production-facing UI button once a working template URL and clean-install test exist.

## GHCR public Docker image preparation and alternative hosts (2026-11-30)

- User requested an image **anyone can download** through GitHub (GHCR) and, previously, deployment alternatives to Railway. Added `.github/workflows/publish-container.yml` to build/push the existing Playwright-based Docker image to `ghcr.io/jesty/ownsfera`, from `main` and `v*` tags. The mutable development tag is `:main`; release tags are semantic versions plus `:latest`, not produced by feature commits. Workflow uses `GITHUB_TOKEN` with `packages: write` and uses the root Dockerfile.
- **Critical caveat:** GitHub Container Registry packages are created **private by default**. The user/account owner must change the package visibility through **GitHub profile → Packages → ownsfera → Package settings → Change visibility → Public**. Only after that can external users pull anonymously. The current connected GitHub tools cannot change package visibility, so do **not** claim anonymous download works unless externally verified. This is separate from changing the repository visibility; DO NOT change the repository visibility without user action.
- Documented `ghcr.io/jesty/ownsfera:main` and `docker pull` in README. Detailed `docs/DEPLOY_DOCKER.md` includes Docker run with TLS reverse proxy, persistent `/data`, server-only secret, and alternatives **Railway, Render, Fly.io, Coolify**. The existing `docs/DEPLOY_RAILWAY.md` remains the separate public-GitHub-source template guide (user also wants source installs).
- Only `linux/amd64` is published currently. The image includes Playwright Chromium and is large. If adding arm64, verify the upstream Playwright image supports it and configure multi-architecture builds.
- **No LICENSE file is currently present.** Public container distribution is not an explicit open-source license. Ask user to choose a license before publicly claiming the project is OSS. Do not silently add an arbitrary license.
- **No production data or secrets** are baked into the image; Dockerfile only copies application sources. No GitHub public Docker image is assumed available until workflow success + package made Public.
- `main` is the release branch; the hosted instance currently uses `feature/family-accounts`.

## Public homepage self-host Quick Start (2026-11-30)

- `web/home.html` serves the public logged-out homepage; `web/help.html` serves Help. A new **Self-host ownsfera · Quick start** section (`#self-host`) is placed **after the unified feed explanations and before the final account CTA**. The hero includes a "Deploy your own ↓" anchor to the section.
- The section presents **Railway (recommended, from future public GitHub source)**, **Render**, **Fly.io**, and **Coolify**, plus GHCR Docker image `ghcr.io/jesty/ownsfera:main`. Links point to the existing GitHub deployment guides `docs/DEPLOY_RAILWAY.md` and `docs/DEPLOY_DOCKER.md` on `main`. Each visitor can understand HTTPS `PUBLIC_URL`, stable secret, persistent `/data`, isolated accounts, and one-replica caveats.
- **Do not invent a Railway deployment URL** or imply GHCR is anonymously accessible until a real public template/image and validation exist. While the repo remains private, deployment guide links may require repository access; the site discloses this. Once public deployment URLs exist, update the homepage buttons to the verified real URLs, and consider versioned release links for stable installs.
- Styling supports desktop cards and mobile stacking; all new text has translations in `web/i18n.js` (EN/IT/FR/ES/PT). Regression test in `src/help-landing.test.ts` covers providers, honest link statuses, required configuration and localization.

## Canonical branch update (2026-11-30)

- After integration PR #1 and sync PR #3 were merged, **`main` remains the release branch** and Railway currently builds from `feature/family-accounts`, keeping its original `/data` persistent volume, hostname, and environment variables.
- The previous integration branch is retired. Public installation guides and rolling image tags continue to reference `main`; development remains on the active feature branch.
- The GitHub Container Registry workflow should publish the rolling `:main` image and version tags on releases; public package visibility still needs owner verification.
- `WATCH_DATA_DIR` sets the persistent data root. Preserve the existing mounted directory when upgrading.

## Architecture / file lookup

| Concern | Files |
|---|---|
| Shared HTTP router, auth endpoints and web routes | `src/server.ts` |
| Session cookies / identity | `src/auth.ts` |
| WebAuthn credential storage and verification | `src/passkeys.ts`, `web/passkeys.js` |
| QR pairing protocol and short-lived requests | `src/device-link.ts`, `src/device-link.test.ts` |
| New-device page and browser actions | `web/device-add.html`, `web/device-link.js` |
| Device management and QR scanner | `social/devices.tsx`, `social/qr-tools.tsx` |
| Shared user storage / scanner | `src/multi-store.ts`, `src/scraper.ts` |
| Feed backend | `src/social.ts`, `src/social-media.ts` |
| Feed React UI / CSS | `social/main.tsx`, `web/social.css`, `web/social.html` |
| Search grouping for the unified feed | `src/auction-feed.ts` |
| Locale strings | `web/i18n.js` |
| PWA shares | `src/share.ts`, `src/share-upload.ts`, `web/manifest.webmanifest` |
| Feed rich link preview | `social/link-preview.tsx` |
| Image editing | `social/photo-editor.tsx` |

## Repository and deployment

- **Branch to edit:** `feature/family-accounts` until approved merge. Integration PR #1 and final sync PR #3 have both been merged.
- **Railway live URL:** https://secondwatch.up.railway.app
- The Railway service is configured to automatically deploy `feature/family-accounts` commits with persistent `/data` volume.
- Main commands: `npm run typecheck`, `npm run check:social`, `npm run build:social`, `npm test`, `node scripts/smoke-social.mjs`.
- Check actual deployment status by commit hash; do not infer success from a previous successful build. Do not edit production secrets or data.
- Preserve `src/social.ts` and the existing user storage instead of adding independent social databases.

## Documentation maintenance checklist

After any meaningful change, update this handoff with **what changed, what's next, known blockers, and whether CI/deploy was actually checked**. Keep long technical policies in root `AGENTS.md`, while this document captures the state and decisions. Never include a password, OAuth secret, pairing token, real user ID or private dataset.

- Mobile installation invitation: `web/install-app.js` is shared by homepage, Help and authenticated feed. It uses native Chromium installation when available and manual instructions on iOS/other mobile browsers, suppresses the invitation in standalone mode or after known installation, and remembers dismissal for seven days. Browser limitations prevent reliable detection of an independently installed app in every ordinary browser tab.

## Configurable feed algorithm
- Settings menu → My algorithm, stored privately per account in social user JSON. Defaults preserve chronology. Priority controls in Followed apply to sources and searches; ranking is deterministic with bounded look-ahead, no hidden profiling. Read status is explicit (mark read/unread), separate from story seen state. No Why am I seeing this feature. No phone push changes.

## Outbound post sharing
- Timeline and personal publications have Share; individual search slides share the currently selected listing URL, not private search history. On compatible mobile browsers use navigator.share with title and URL; cancellation does not open a second dialog. Desktop fallback offers ownsfera draft composer, Facebook/X/Bluesky/Mastodon link intents, and manual text/link copy plus original media link for TikTok/Instagram. No social credentials or automatic publishing. Public author posts share their canonical permalink. Five languages.

## Family accounts (new branch)
- User approved explicit family creation, quick profile switching, per-person credentials, adult privacy, admin/adult/minor roles, QR authorization, adult departure preserving data, and instance-admin-only new accounts. See `docs/FAMILY_ACCOUNTS.md`. Pure authorization model/tests added; not wired into authentication or persisted yet. Ownership must not be inferred from first login after upgrade.

- Family registry/API and Family and profiles screen added. Profile data routes use validated per-tab header; device/passkey routes remain principal-scoped. New member QR selects pending principal. Remaining: scoped credentials, native share/image profile routing, full integration tests and real-device verification.

- Credential scope, quick profile selector, profile-aware uploads/images, migration and access tests added. Native share defaults to the first authorized profile; no parental controls yet. Check CI and physical device pairing before merge.

- Single-account migration: startup assigns the sole existing principal as instance administrator without manual setup, deduplicating account IDs across credential and data inventories and excluding secondary profiles. Multiple existing principals without an administrator retain access but cannot authorize new accounts. Existing administrator is never replaced. Family creation remains explicit. Added isolated regression test.

- Removed administrator setup token, claim API, setup form and translations. Sole existing principal becomes administrator on startup; fresh installation uses the first verified account. Ambiguous multi-account legacy installs fail closed for new invitations, preserving existing logins. Added regression test.

## Post and story editors
Family PR #6 merged. Active branch and Railway source: feature/post-story-editor. Backend supports ordered owned image galleries (10 max), validated story overlay metadata and public profile/feed rendering. Existing publications remain compatible. UI integration and real-device validation pending.

- React composer integrated: ordered photo gallery, per-photo crop/edit, camera photo/video choice, movable story overlays, background color, text styling, preview and viewer. Native capture and URL shares reuse the same composer. Video duration checked from browser metadata before publishing. Physical-device capture and final CI remain to verify.

- Full-height post composer expands message space to fill the dynamic viewport, with natural scrolling for media and keyboard. Story photos are independent transformed overlays: one-finger drag, two-finger midpoint pinch/rotation, desktop size/rotation controls and reset. Validated transform persisted with the story and rendered in timeline, story viewer and public permalink. Gesture geometry regression tests added.

- Story composer simplified: tap an overlay to select it, tap photo/background or Close to deselect. Add text opens a focused field only on demand; editing controls appear only for a selected overlay. Removed the selection dropdown and separate photo editor from stories; posts retain individual photo editing.

- Contextual story controls now appear over the canvas near the selected media/text/emoji; tapping empty canvas deselects. Compact Aa and background color toolbar, photo/video/gallery in one row for both publication types.

- Post composer uses a wider responsive workspace, larger photo previews and the per-photo index/max counter immediately below the photo and above its edit controls.

- PR #7 merged; Railway follows main again. Video stories (legacy and designed) advance on HTML media ended only, with progress tied to actual currentTime/duration rather than an independent timer. Still images retain 6.5s. No video loop in viewer.

- Personal and followed ownsfera user stories are exclusive to the story strip; their posts (including legacy unspecified type) appear only in timeline. Filter stories before limiting/seen selection so newer posts cannot hide them. External RSS/Bluesky and auction preview behavior unchanged. My profile has separate Post/Story tabs, opens the matching tab after publishing, and retains per-publication deletion. Placement unit tests added.

## Comments branch
User approved automatic read after 5 continuous seconds at 50% visibility (half of the viewport for very tall cards). Background, overlays and loss of visibility reset the timer. Read state saved without full reload; newly read entries stay in place until timeline context changes. Manual mark-read button removed.

- Federation backend: persistent Ed25519 instance keys and public discovery, signed audience/post/action/author/text/timestamp/nonce, persistent per-post replay ledger, anonymous hashed deletion tokens, author/owner moderation, domain blocklist environment variable, bounded DNS-pinned HTTPS calls (IPv4 only). Remote native RSS sources and external RSS comment metadata recognized. UI integration pending.

- Global and individual publication comment policy is persisted per profile; global restrictions take precedence. Disabling creation retains existing comments and moderation/deletion. Enforcement applies to local, signed remote and anonymous public requests, including a recheck after signature lookup.

- React comment button in timeline, own profile and story viewer; panel fetches only on open, anonymous optional with browser deletion tokens, own/author deletion, external read-only comments and RSS counts. Global moderation in Settings; own publication dropdown in timeline/viewer. Story still timer and video pause while menu or comments panel is open. Added five-language UI labels. CI and real-device validation pending.

- Comment UI: use a right-aligned × for authorized deletion with confirmation; remove anonymous checkbox from signed-in composer, which always submits authenticated comments. Anonymous public API and existing anonymous deletion tokens remain supported.


## ownsfera rebranding (2026-12-01)

The official brand is `ownsfera` and the public GitHub Pages site is https://ownsfera.com. The repository was renamed to `jesty/ownsfera` on 2026-12-02. The existing Railway application hostname (`https://secondwatch.up.railway.app`), persistent volume, credentials and federation signing identities must remain compatible; the database and browser preference identifiers use the ownsfera brand; the public instance discovery URL is now `/.well-known/ownsfera.json` without an alias. GitHub Pages hosts only the static website, not the authenticated backend. Do not change the production `PUBLIC_URL` without an explicit passkey migration plan. The new GHCR package may need to be made public separately. Verify CI, Pages deployment and existing instance sign-in before declaring the migration complete.

## Public demo landing (2026-12-03)

The public website's Try live demo buttons navigate to `#live-demo`, a white section before the lavender self-hosting section, with a 60-minute temporary account explanation, limitations, and an explicit link to https://demo.ownsfera.com. Keep the public site's alternating section backgrounds and five-language catalogue. Demo remains separately deployed; this static website update does not merge its application branch.

## Demo system sources

Demo news and video feeds retain their existing cache. Marketplace collection is disabled.

## Modular architecture foundation

The refactoring branch establishes `src/shared/` for nine browser-safe modules with compatibility re-exports and updates React imports. See `docs/ARCHITECTURE.md` for the staged plan. No runtime, data or deployment changes are intended. CI must be checked on the final PR commit; lockfile generation and further domain moves remain pending.

## Backend domain grouping — phase 2

Twelve existing modules now live under `src/modules/{family,searches,publications,notifications}/` and `src/server/`. Root compatibility exports preserve existing consumers and test paths. No behavior, storage schema or process entry points are changed. Remaining route extraction, larger modules, dependency lockfile and frontend restructuring are separate steps. Validate the PR before merge.

## HTTP boundary — phase 3

HTTP response helpers, bounded JSON parsing, security headers and health reporting are extracted into `src/server/http.ts` and `src/server/health.ts`. Existing route order and authorization remain unchanged. Added focused HTTP boundary tests. Validate the PR before merge; route handlers and larger social modules remain pending.

## Static HTTP routes — phase 4

Static asset loading and PWA/device-page routes now live in `src/server/static-routes.ts`. The handler is called at the same point after demo and authentication rate guards; URL allowlist, response headers, cache policy and legacy icon aliases are preserved. Added focused regression tests. No changes to public site or persistent state. CI pending before merge.

## Public HTTP routes — phase 5

Public media, ads.txt, federation dispatch and public profile/feed responses now live in `src/server/public-routes.ts`. The handler remains after demo guards and before authenticated routing. Existing media ownership checks, federation ordering, ETags, cache behavior and successful-feed read tracking are retained. Added focused regression tests; CI pending before merge. No storage or deployment changes.

## Authenticated HTTP routes — phase 6

Push settings/subscriptions and authenticated device/session/passkey management now live in `src/server/push-routes.ts` and `src/server/device-routes.ts`. Their call sites retain the existing upstream origin, profile authorization and sensitive-action guards. Route matching, storage calls and status codes are unchanged. Four focused regression tests cover guard behavior and fallthrough. CI pending before merge. Family settings and pairing/signup routes remain in the main server.

## Family HTTP routes — phase 7

Family management, blacklist and parental controls are extracted into `src/server/family-routes.ts`. The existing principal/profile resolution and sensitive-action guards remain upstream, and search removals retain the shared user cache and ordered persistence callback. Four regression tests cover unauthenticated, restricted and non-admin access, unsupported methods and fallthrough. CI pending before merge. No storage or deployment changes.

## Social feed parser extraction

RSS/Atom parsing and backend social data types are extracted into `src/modules/feed/parser.ts` and `types.ts`. Existing exports from social.ts remain compatible. Parser security options, federation marker recognition and media URL validation are unchanged. Existing social tests plus three new focused parser tests validate the extraction. CI pending before merge; source discovery, cache and persistence remain in social.ts.

## Source discovery extraction

External source normalization and discovery now live in `src/modules/feed/discovery.ts`, with shared public URL and bounded HTTP helpers. Local profile names are resolved via a callback to the existing social store; blacklist checks remain at the original call sites. Existing exports, network safety and request limits are preserved. Three regression tests added. CI pending before merge.

## External feed cache extraction

RSS and Bluesky fetches, bounded cache, in-flight deduplication and demo feed warming now live in `src/modules/feed/cache.ts`. Existing cache statistics and demo warming exports remain available through social.ts. Callers use a narrow cachedFeed lookup rather than the cache object. Existing five-minute success and one-minute failure refresh intervals, stale results and demo persistence are retained. CI pending before merge.

## Social statistics extraction

Follower graph, rolling 24-hour feed reads and their persistence now live in `src/modules/profiles/stats.ts`. Startup still loads advertising and profiles before initializing read counters; existing persistence keys, legacy paths and 30-second flush interval remain unchanged. Social routes use read-only graph accessors. Added a graph regression test. CI pending before merge.

## Public publication rendering extraction

Public profile HTML, individual publication pages and personal RSS/Atom/JSON generation now live in `src/modules/publications/render.ts`. Existing rendering, public URLs, XML namespaces, disclosure metadata, stale permalink cleanup and public profile version marker are preserved. Atomic text writes are shared via `src/infrastructure/atomic-text.ts`. The legacy generatePublicFiles export remains available. Added projection and escaping tests alongside existing public feed tests. CI pending before merge.

## Social repository extraction

Social record defaults, reads, transactional writes, legacy JSON fallback and per-user mutation serialization now live in `src/modules/profiles/repository.ts`. The existing publication regeneration and post-save graph/ad indexing order is preserved via a callback within the mutation queue. Demo cleanup still waits for pending mutations. No schema, filename or persistence format changes. Added two focused default/path regression tests; CI pending before merge.

## Advertising domain extraction

Advertising settings, provider management, rendering and profile index now live in `src/modules/advertising/service.ts`. Social HTTP helpers retain their original JSON response and 64 KB body parser semantics in `src/server/social-http.ts`. Demo guard, admin authorization, route order, mutation queue and persistence remain unchanged. Three focused regression tests added; CI pending before merge.

## Federation and interaction routes extraction

Public federation endpoints, key rotation, notifications, comments and reactions now live in `src/modules/federation/routes.ts`. Publication preview is shared via `src/modules/publications/preview.ts`. Preserve route ordering, caller error handling, signatures, rate limits, age and blacklist checks, and existing mutation queue. Three focused route regression tests added; CI pending before merge.

## Social domain routing — backend extraction milestone

`social.ts` is now a compatibility facade and ordered dispatcher. Bookmark, profile, publication, source and timeline handlers live in domain modules; feed aggregation, public files and coordinated profile mutation have dedicated modules. Preserve existing route precedence, outer error mapping, authentication boundary, age/blacklist checks, storage and public exports. Added three focused routing regression tests; CI pending before merge. Remaining backend maintenance includes removing transitional entry points, migrations and build reproducibility; no deployment changes.

## PR coverage quality gate

User requires at least 80% changed executable line coverage for new PRs, not an immediate global legacy threshold. c8 reports total coverage and diff-cover compares PR changes against the base SHA. Reports are uploaded by CI. Existing Node tests remain in use; browser-specific tests will be needed for new UI code. Verify CI before enabling any required branch-protection check. No production changes.

## Frontend modularization: JSON API transport

The existing social and watch JSON request helpers now share `social/api/client.ts`. Preserve endpoint prefixes, selected-profile header, request body serialization and error messages. Three regression tests exercise success, request defaults and server errors. Keep remaining frontend behavior unchanged. Validate changed-line coverage before merge.

## Frontend model and browser helpers

Frontend DTOs now live in `social/model/types.ts`; browser declarations, translation/date helpers, navigation and source initials have focused modules under `social/shared/`. Existing DTO shapes and navigation behavior are preserved. Added four regression tests for translations, delegated profiles, origin checks and Unicode initials. Validate diff coverage before merge.

## Frontend media preparation

Photo resizing, JPEG encoding and upload error translation are extracted into `social/features/media/`. The existing browser decoder fallback, maximum dimensions, encoding quality, file names and translated error messages are preserved. Added five focused tests covering non-image passthrough, scaling, legacy decode fallback, bitmap cleanup and error mapping. Raw upload transport and UI orchestration remain unchanged. Validate 80% diff coverage before merge.

## Frontend browser lifecycle hooks

Theme persistence and cross-tab synchronization, demo expiry, menu viewport sizing and online/offline listeners now have focused hooks under `social/hooks/`. Small lifecycle helpers are tested independently of React, including cleanup and legacy storage fallback. Existing storage keys, colors, timer intervals, expiry redirects and viewport offsets remain unchanged. Bookmark state is a separate follow-up. Validate the final commit and 80% changed-line coverage before merge.

## Frontend bookmarks feature

Bookmark transport, state hook and button are now owned by `social/features/bookmarks/`. Preserve selected profile, kind/URL matching, mutation/reload order and errors. Tests cover save/delete, kind matching, failure and initial rendering. Validate diff coverage before merge.

## Frontend component boundaries

Extracted image and disclosure components, sharing dialog and story viewer into dedicated modules. Preserve existing markup, callbacks, public story navigation and labels. Added server-render regression tests; interactive browser paths require additional coverage before merge.

## Frontend followed sources

Followed list, priority picker, notification bell and filtering now live in `social/features/sources/`. Preserve source ordering, error filtering, labels, accessibility and navigation. Added filtering and React rendering regression tests. Validate final CI and changed-line coverage before merge.

## Frontend advertising and federation settings

Extracted advertising platform/provider settings and federation key settings into domain modules. Preserve existing API calls, passkey confirmation, administrator checks in the app, confirmation dialogs and error handling. Added interactive regression tests for provider creation, selection, removal, platform approval and key rotation. Require 80% changed-line coverage before merge.

## Frontend profile, publication and feed components

Extracted PeerTube player, auction carousel, social counters and publication detail from the app entry point. Preserve API contracts, media restrictions, profile navigation and advertising disclosures. Added interactive regression tests for video activation, carousel controls, profile pagination and publication rendering. Require 80% changed-line coverage before merge.

## Publication draft hook

Extracted composer draft state, attachment selection, gallery limits and asynchronous media preview lifecycle from App into `social/features/publications/use-publication-draft.ts`. Preserve upload preparation, cancellation and object URL cleanup. Interactive tests cover attachment restrictions, gallery limits, focus and preview failures. Require 80% changed-line coverage.

## App decomposition

Separate navigation, overlay dismissal, push preferences, followed watches, blacklist access and profile drafts into focused hooks. Preserve existing route and account scope, request contracts and effect cleanup. Continue all App decomposition on this single PR, with changed-line coverage of at least 80%.

## App action controllers

Extract publication submission and follow-link orchestration into domain modules. Preserve attachment preparation, API payloads, duplicate detection and account-aware navigation. Regression tests cover submission, validation, upload and follow decisions.

## Settings pages

Move preferences navigation and timeline algorithm controls into `social/pages/preferences.tsx` and `social/pages/algorithm.tsx`. Keep role visibility and API mutation ownership in existing controllers. Test navigation, access visibility, settings patches, reset confirmation and busy controls.

## Composer and follow pages

Extract publication composer and follow-source forms into `social/pages/composer.tsx` and `social/pages/follow.tsx`. Keep shared draft state and navigation in the existing application hooks, with typed page props. Preserve form validation, file controls, disclosures, ambiguous follow decisions and candidate actions. Add interactive regression tests.

## Personal profile page

Extract the personal profile screen into `social/pages/profile.tsx` with typed props and reuse of the profile draft hook. Preserve editing, interaction preferences, avatar and QR actions, publication tabs, media, permalinks, comments, sharing and confirmed deletion. Add interactive regression tests.

## Timeline presentation

Extract `TimelinePage`, `FeedProfileHeader` and `TimelineEntry` from App. Keep session, pagination and read tracking in existing controllers; page receives explicit refresh and load-more actions. Preserve feed priorities, notifications, profile links, media, interactions and reading pause semantics. Add interactive regression tests.

## Global application header

Extract `AppHeader` and `GlobalMenu` into `social/app/`. Keep navigation, overlay state, draft reset and sign-out orchestration in App through typed callbacks. Preserve account selection, filters, camera shortcuts, language, theme, notification badges and role visibility. Add interactive regression tests.

## Followed sources and searches page

Extract `FollowedPage` into `social/pages/followed.tsx` and reusable row projections into `social/features/sources/followed-rows.ts`. Preserve source grouping, local-server badges, fetch estimates, errors, priorities, notification keys, blacklist permissions and source/search mutation endpoints. Remove duplicated source projection and action callbacks. Add regression tests.

## Creation and photo editing overlays

Extract the creation choice dialog and photo editing overlay into `social/app/create-picker.tsx` and `social/features/media/photo-editing-overlays.tsx`. Keep draft updates, upload actions, QR routing and focus orchestration in App. Preserve backdrop and Escape behavior, file input clearing and avatar saving feedback. Add interactive regression tests.

## Sharing and publication overlays

Extract sharing/chat dialogs and story/comment overlays into focused application components. Keep state, read tracking, navigation, comment counts and mutation ownership in App. Preserve dialog ordering, messaging availability and family restrictions. Add regression tests for overlay visibility.

## Bookmarks and PWA share lifecycle

Extract the bookmarks screen and PWA startup/shared composer effects into dedicated page and hooks. Preserve URLs, legacy storage keys, delegated profile headers, share token validation and draft initialization. Remove obsolete imports from App. Add regression tests for bookmarks, navigation and incoming PWA shares.

## Avatar and publication interaction controllers

Extract avatar validation/upload and publication comment/reaction/menu actions into domain hooks. Keep account-scoped headers, upload validation, permission checks, publication mutation endpoints, reload and local state semantics unchanged. Add regression tests for upload, selection and publication interactions.

## Publication creation actions

Extract creation, quick camera capture and share-to-composer actions into a typed publication action factory. Preserve draft reset order, private image protection, native permalink title handling, ambiguous follow choices and navigation. Add regression tests for all entry points.

## Feed scope and story read actions

Extract timeline scope and pagination reset lifecycle, algorithm mutation actions and story seen batching into focused modules. Preserve shared scope refs, pagination size, reload behavior, priority normalization, session deduplication and 1000-key request batches. Add regression tests.

## Application orchestration cleanup

Extract common page status presentation, mutation execution, menu profile discovery and photo apply actions. Preserve loading/error states, guest restrictions, mutation reload and busy semantics, gallery edits and composer focus. Add focused regression tests.

## Shared social stylesheet

The authenticated React app and generated public profile pages use the same `/social.css` URL. Maintain ordered source modules in `web/styles/` and regenerate the checked-in `web/social.css` with `npm run build:css`. `npm run build:social` assembles CSS before bundling JavaScript; Docker copies the assembler. Keep the existing cascade, public profile/story rules and static URL/cache contract. Never introduce a second incompatible public stylesheet. Generated per-publication inline CSS remains unchanged. The regression test compares assembled CSS to the checked-in asset byte for byte; update both in future style changes.

## Shared internationalization asset

Maintain the ordered internationalization source fragments in `web/i18n/` and regenerate the checked-in `web/i18n.js` using `npm run build:i18n`. The social build and Docker build assemble the shared browser asset. Keep the existing public `/i18n.js` URL, SW_I18N API, stable English translation keys, five languages, duplicate-key precedence, stored `ownsfera-language` preference, browser fallback and DOM behavior for both application and public pages. Fragments are not standalone JavaScript modules; the assembled script is the executable code and retains existing coverage configuration. Do not edit the generated asset alone. Regression tests verify byte identity and language behavior.

## Northflank hosting option

The guided setup in [DEPLOY_NORTHFLANK.md](DEPLOY_NORTHFLANK.md) uses the existing Dockerfile, one replica and persistent `/data`. Public template publication and a fresh live deployment/persistence test remain outstanding. Do not copy production credentials or alter Railway deployment settings.

Coolify is also listed as a guided hosting option; see [DEPLOY_COOLIFY.md](DEPLOY_COOLIFY.md). It uses the unchanged root Compose file and existing named volume. Live deployment validation remains pending.

## Demo registration statistics (database and operator CLI)

SQLite table `demo_registration_daily` retains anonymous/passkey registration counts and peak simultaneously valid accounts by UTC day. Account creation and increment share one transaction; demo cleanup never deletes aggregate rows. Counts start at deployment of this change, with no historical backfill. The statistic counts allocated demo accounts, even if subsequent seeding fails. No UI, HTTP endpoint, account IDs or IP addresses are added. Current active accounts are derived from unexpired demo-account records; weekly/monthly/lifetime totals are sums of daily rows. The lifetime peak is the maximum daily peak.

Read-only SQL for operators on the persistent database:

```sql
SELECT COALESCE(SUM(anonymous+passkey),0) AS total,
       COALESCE(SUM(anonymous),0) AS anonymous,
       COALESCE(SUM(passkey),0) AS passkey,
       COALESCE(MAX(peak_active),0) AS peak_active
FROM demo_registration_daily;
SELECT count(*) AS active FROM records
WHERE kind='demo-account' AND json_extract(data,'$.expires')>unixepoch()*1000;
SELECT * FROM demo_registration_daily ORDER BY day DESC;
```

Operators can run `npm run demo:stats` inside the demo container (Railway SSH, `/app`) or locally with Node 22+. Use `npm run demo:stats -- /path/to/ownsfera.db` to select a database explicitly. The CLI respects the existing data-root environment variables, opens SQLite read-only and prints lifetime totals, current active accounts, lifetime peak and daily UTC rows. It needs no database password, exposes no HTTP endpoint, and fails if the database or statistics schema is missing. Docker includes the script. No historical backfill is performed.

## Frequency-aware timeline ranking

My algorithm now offers an opt-in `frequencyBoost` preference (0, 25, 50, 75 or 100; legacy/default 0). The shared ranker counts eligible cached timeline entries per source slug in the preceding seven days before read filtering. Each source with a recent observation receives a virtual recency bonus of at most 12 hours, scaled by the selected strength and the inverse square root of the observed count. Sources with no recent observations get no bonus. Invalid timestamps do not contribute; future timestamps get no bonus. The original publishedAt value is unchanged. Read/priority groups remain stronger than the score; existing diversity runs afterward. The server ranks its existing bounded snapshot before pagination, and the unpaged client uses the same shared ranker. External feeds and native followed profiles can retain only a bounded sample (e.g. 40 entries); this is an estimate, not a complete seven-day posting history. No new fetching, persistence schema, deployment or tracking changes. CI and the mandatory 80% changed-line coverage gate must pass before merge.


## Access-key authentication foundation (PR #82)
A draft credential repository and focused Node/SQLite tests are added under `src/modules/auth/` and `src/access-key-repository.test.ts`. It has no production call site: no HTTP endpoint, UI, session changes, recovery, startup migration or deployment. The existing session ledger uses signed cookies, JSON persistence and legacy migration; integrating credential replacement with global session revocation requires transactional design and tests, including the messaging worker and restricted profiles. Enrollment must preserve the setup-token/administrator gate and existing family pairing. The executor failed to provision; validation is delegated to the existing PR CI and must be checked before further integration. Telegram remains unconfigured. Separate recovery implementation PRs are still pending.


## Transactional device session ledger (PR #82)
The web and messaging processes now use indexed SQLite browser-session records after storage initialization. The first ledger access imports the existing `shared/device-sessions.json` once, with its stable session IDs, revocations and legacy cookie digests; the retained JSON file is a backup, not an active store. Do not downgrade to a revision reading this stale JSON after the migration, because revocations could be lost. Back up the volume before upgrading. Global revocation also blocks previously unseen signed cookies without a session ID. Existing passkey and OAuth session duration and confirmation semantics are unchanged. The SQLite ledger can join a credential reset transaction; opaque access-key sessions, route integration, UI and recovery are still pending. No production deployment. CI must validate the exact commit and 80% changed-line coverage.


## Access-key HTTP integration (historical: initially opt-in)
The `ACCESS_KEY_AUTH=1` server flag enables `/api/access-key/{status,enroll,login,confirm,rotate,logout-all}`. Existing unrestricted accounts enroll after fresh passkey confirmation. A successful access-key login issues a 256-bit opaque cookie; only the token digest is stored, expiration is 400 days with rotation after 24 hours and stale-token rejection, maximum eight active sessions when using access-key login. Existing signed passkey/OAuth cookies retain their former lifetimes. Global logout and credential replacement revoke all sessions transactionally, including unseen legacy cookies. A request using an obsolete token concurrently with rotation may receive 401; it never clears the successor cookie. The flag is off by default; first-account access-key-only signup, frontend, actual browser checks and recovery remain pending. No production deployment. CI pending.


## Access-key first-account registration and UI
The opt-in access-key page supports login, two-step first account creation (installation setup token, server-generated key, explicit saved-key confirmation), enrollment, replacement and global logout. Registration retains the existing instance administrator gate and passkey concurrency guard. A partial bootstrap credential is not accepted for login until its principal is authorized; the setup token and saved key can finish interrupted bootstrap. Existing independent family members still enroll via the approved passkey pairing or existing account, without changing their IDs. An access-key session can confirm sensitive operations with fresh key proof. The page and controls are translated into five languages. No recovery yet. Local checkout TLS validation blocked repository cloning; inline scripts were checked locally and GitHub CI is pending. No production changes.


### Family-assisted recovery (historical: initially member opt-in)

Initially enabled by instance flags `ACCESS_KEY_AUTH=1` and `FAMILY_RECOVERY=1`; see the updated default policy below. Each member must opt in with fresh authentication. The anonymous browser obtains an eight-digit code and an HttpOnly token, communicates the code directly to the manager, and retrieves the newly generated key only from the same browser after current manager approval. No manager notifications or request inbox exist. Requests expire in 15 minutes; approvals expire in 5 minutes or at request expiry, whichever is earlier. Redemption atomically replaces the previous access key and revokes sessions. Per-IP/browser limits are in-memory; manager/target guess limits persist in SQLite. A dishonest manager can simulate a requester, so members must explicitly trust their manager. No production rollout or Telegram changes in this PR.

### Default availability of access keys and family recovery

Access key authentication and family-assisted recovery are available by default on authenticated non-demo instances. The server resolves both flags through `src/server/auth-features.ts` at startup so UI links, landing page, API and page routes agree. Unset/empty or `1` enables; `0` or any other explicit value disables. Disabling access keys also disables family recovery. No enrollment, member recovery consent, manager authorization, origin checks, rate limits, session revocation, signup gate or guest/demo restriction changes. Do not disable access keys for access-key-only members without arranging another login method. Telegram remains separate and unconfigured. CI must pass before merge; real deployment verification remains separate.

### Shared credential page appearance

Access-key login, enrollment, management and family recovery use the shared `src/server/auth-page-shell.ts` and existing `/social.css` design tokens, header, card and button styles. The shell reads only the stored theme preference (`ownsfera-theme`); when absent it follows device appearance just like the public login page. It sets the root theme and browser theme color before paint, and styles the existing language picker and fresh-authentication dialog. No credential persistence, API, authorization, consent, session or recovery behavior changes. Telegram remains a separate draft and must adopt the shared shell when integrated.

### Devices credential and recovery controls

Access keys are chosen at authorized initial account creation, not added by already authenticated accounts: the former enrollment endpoint rejects requests. Existing dual-credential accounts retain both methods. Devices shows the replacement action only for the current access-key session, and the standalone page is replacement-only for signed-in users; rotation requires fresh proof, revokes sessions, and the new key is shown once with explicit saved-key confirmation. Adding passkeys from an access-key session continues to use existing fresh-authentication and WebAuthn registration. The Family Security Management card at the bottom of Family and Profiles independently shows a consent toggle to key holders and an authorization form to current family managers (including passkey-authenticated managers); settings returns server-authoritative canEnable/canApprove values. Anonymous recovery remains separate. No manager inbox or unsolicited reset. New family members currently use the existing passkey pairing path; a first-time family access-key invitation flow needs separate design/implementation if requested. No Telegram changes. Existing dual-credential accounts and passkeys are never removed.

### Family member initial sign-in choice (PR #87)
Family creation now records the initial authentication method (passkey by default, Access Key when enabled). Existing member IDs and credentials are preserved. QR approval retains fresh confirmation and binds the pending principal, manager and method; the family member creates and saves the key on their own device. Access key and passkey routes are mutually exclusive for that invitation. Test the actual mobile QR, key saving and subsequent login before production rollout; no Telegram configuration or deployment changes.

### Family UI follow-up (PR #87)
Family and Profiles includes a direct QR scanner for new pending family members, requiring fresh proof and same-instance QR validation. The add-device page localizes static copy, status, controls and errors in all supported languages. Family recovery UI clarifies prior opt-in and Access Key username; generic error behavior and the backend consent/security policy are unchanged.

Family recovery approval diagnostics now log a fixed reason code after fresh authentication; no account or credential data is logged, and external error semantics and authorization rules are unchanged. A missing row may have already expired or been purged; see ACCOUNT_RECOVERY.md.

### Default member recovery preference (PR #87)
Family-assisted recovery now defaults on for eligible existing and new Access Key accounts. The legacy table only recorded opt-ins, so historical explicit disables cannot be distinguished from no prior choice. SQLite adds a persistent opt-out table; disabling deletes pending and approved grants, re-enabling needs fresh proof, and legacy explicit opt-ins remain for safe downgrade. Manager trust limitations are disclosed in enrollment and settings. Instance feature flags, passkey-only ineligibility, code verification, rate limits and authorization remain unchanged. Previously issued decoy codes cannot become valid retroactively.

Fresh Access Key confirmation now uses the shared native dialog class in `web/styles/06-qr-passkeys.css` on both authenticated and standalone credential pages, keeping normal form, button, focus and dark-theme styling. The public family recovery page omits the header language picker while preserving the stored/browser locale. Other authentication pages keep their picker.

Family and Profiles collapses the creation forms and edits the display name and birth date of owned additional profiles or administrator-managed family members with fresh proof. A pending member's enrollment method can change only before any credential is registered; stale QR grants are invalidated while holding the completion lock. Already active accounts keep their existing credentials and login username. The final Family Security Management card contains the new-family QR scanner first, followed by eligible recovery controls.

Family & Profiles uses accessible compact pencil and switch-arrow icons. Opening any profile/member editor closes both creation forms while preserving unsaved creation drafts. AGENTS.md records the preference for clear icons over compact text controls.

## Retired marketplace collection

New marketplace subscriptions and automated collection are disabled. Existing subscriptions, cached results and database schema are retained. The supervisor starts only HTTP and messaging workers. Legacy scraper-only deployments stay idle; no scanner polling, queue consumption or new demo marketplace subscriptions are performed. The state/feed API keeps displaying saved search results. The video resources and links are unchanged and will be revisited separately.


### Retirement: browser and container cleanup (PR #95)
The marketplace runtime has no Playwright dependency, image-download path or browser process sampling. Historical listing images are read-only and inventoried without eviction. Legacy scan timing/queue/status records remain unchanged; normal startup no longer overwrites scan settings or rejects obsolete `SCAN_*` environment values. The Dockerfile uses Node.js 22 Debian slim, retains FFmpeg/FFprobe and serves from the existing `/data` mount as unprivileged `node` after ownership repair. The PR's non-publishing container CI checks a synthetic upgrade volume, no server browser, video preparation, and actual HTTP/messaging startup. Do not merge or deploy before final CI; preserve the real volume, hostname and secrets. Video feeds, links and assets are explicitly out of scope.

### Retired search UI follow-up
The test deployment revealed legacy search controls still visible. Remove the search toggle and Saved searches management from the authenticated React UI; the RSS toggle and all active sources remain. The frontend explicitly requests `auctions=0` for initial state, refresh and pagination; the server skips historical auction feed construction for that request. Old watch subscriptions, cached items, cached images, bookmark compatibility and existing API routes remain persisted and unchanged. No deletion, schema change or feed-source integration change.

The user subsequently removed the remaining RSS icon because the feed is always active. The authenticated timeline always requests `feeds=1&auctions=0`; back navigation remains available on scoped feeds and other screens. No server/API, source integration, video asset or stored data changes.

## Trusted circles (draft, feature/trusted-circles)

See the static private publication and federation section in [ARCHITECTURE.md](ARCHITECTURE.md), PR #96. The feature includes additive SQLite circle/member storage, max three customizable circles, multi-circle composer, local and remote profiles, static ACL-gated JSON/HTML manifests and publication snapshots, isolated protected media uploads and serving, RFC 9421 Ed25519 requests, background remote snapshot synchronization with expiry and revocation, deduplicated aggregation and a restricted-publication lock. Public feed GET no longer performs repair; startup handles missing/stale assets. The experimental flag defaults to enabled; set `OWNSFERA_EXPERIMENTAL_CIRCLES=0` to opt out. Local tests exercise mocked federation, security, static asset isolation and UI. Two-real-instance HTTPS integration, production-scale benchmarking and an independent security audit are still release gates. Do not merge or deploy this draft without approval; no E2EE or retroactive deletion of received copies is claimed.

The composer places Audience below Labels, with Public / Only me / Trusted circles radio buttons and multi-select member-circle checkboxes. Edit opens an independent native dialog reusing the profile circle manager (create, rename, delete, member URLs). Closing does not reset the draft. Removing a selected circle prunes the ID; an empty selection remains restricted and blocks publishing instead of reverting to public.

Composer update: three equal-width dropdowns (No labels / Public / No ad by default) with truncated summaries and full multi-selection panels. Edit circles navigates within the app to a dedicated management page; draft state remains in the mounted App during browser/header Back. Existing profile graph tracks local followers only: new circle grants must be current local followers, checked transactionally in the repository. Existing grants (including federated or no-longer-following members) remain removable, not silently revoked; new remote grants are blocked until authenticated cross-instance follow discovery exists. No URL input.
 Circle management is available only through the composer; My Profile no longer displays the circle section.

Composer selects: actual native HTML select controls in a three-column row. Labels and circle choices toggle through repeated selections (checkmarks denote active options); the closed select displays a summary. Advertising options are fetched from the authenticated profile ad-providers endpoint when the composer opens, with current session state as fallback; private publications still forbid advertising providers.

### Editing the audience of published posts and stories (trusted circles branch)
Owners can tap the eye (public), crossed-out eye (only me), or circle (one or more trusted circles) in My Profile and on their own timeline/story viewer. The owner-scoped PUT publication visibility route validates the audience inside the serialized mutation. Changing the public/private boundary copies only locally owned media into the appropriate access-controlled namespace, retaining the publication ID and creation date. External attachments cannot be privatized reliably, so such changes are rejected; changing to restricted removes the publication's ad-provider association (not the provider). Before a public-to-restricted commit, the existing static aggregate files are invalidated; static public/private snapshots are rebuilt on the mutation, never on a read. Previous downloaded/cached public copies cannot be recalled, and media still referenced by another public publication remains public independently. Old unreferenced media are eligible for the existing orphan cleanup; copying is subject to storage quotas.

### Selective face masks in public photo stories
The face-mask tool after the background swatch adds opaque, movable and resizable stickers. All stickers in one photo share a single selected owned circle; an unset/deleted circle blocks submission. Text editing does not apply to these stickers. Only public **photo** stories support the tool (no video); switching publication/media type requires removing the masks first. The browser uploads the source exclusively to the protected media namespace. On publication the server rasterizes the transformed photo into a bounded 720×1280 canvas and writes two newly encoded WebP files: public with opaque stickers baked into pixels, restricted without them. The persisted publication JSON gains an optional `maskedVariant` (circle ID + private image URL); existing SQL columns and records are compatible. Public HTML/RSS/Atom/JSON Feed expose only the masked file and a non-identifying masked-story marker, never the circle ID, original source, private URL or sticker coordinates. The same canonical ID/link in the static private snapshot takes precedence over the public copy for authorized followers; existing signed federation, ACL media routes, revocation and no-store handling apply. The private permalink projection is also static. Ordinary audience changes are blocked while these dual variants exist. PR #102 permits the authenticated author to explicitly publish the existing unmasked raster from the edit dialog; see the editing section below. Manual coverage is the author's responsibility; recipients can retain already received copies. No face recognition, automatic anonymity guarantee or E2EE.

### Story lifetime and private archive
Native stories expire 48 hours after creation (not after an audience change). Only active stories are projected into public or protected static snapshots, profile previews and the top story strip. A single background task checks an indexed creation-time cutoff every 15 seconds, groups due rows by owner, archives them transactionally and regenerates affected snapshots through the existing serialized mutation path. Durable pending jobs retry failed regenerations. Startup repairs legacy snapshots and archives expired existing stories. Static reads never generate feeds: expiry deadlines reject stale snapshots until regeneration finishes, and expired permalink/media authorization is denied independently. A public feed may briefly return unavailable rather than expose expired stories; ordinary posts are not deleted. Public RSS, Atom, JSON and private federation items expose the expiry timestamp, and compatible clients filter cached stories and their preview after the deadline. Recipients can retain already downloaded files; external media URLs remain outside the instance's control.
My Profile → Stories shows active and archived stories in the same list (no separate archive filter). Archived stories are owner-scoped in SQLite with keyset pagination (30 at a time); ordinary state refreshes do not load them. Archived photos and both masked variants remain referenced for media cleanup. Only the owner can delete archived items; their original permalink, reactions, sharing and audience changes are disabled. The previous 500-publication retention limit applies to ordinary posts, not stories awaiting archival.

### Consistent flat icons
Use the shared flat SVG catalog (including static HTML). A circle indicates circle-only publications and the unmasked variant of a selectively masked story; a crossed eye indicates owner-only visibility, an eye indicates public visibility in the visibility editor, and a flat lock is reserved for unknown restricted audiences. Restricted snapshots expose only the audience kind, not circle IDs or names; startup regenerates older snapshots and remote private items are circle-scoped. All delete/remove actions touched in the story editor, post profile and publication menu reuse the same trash geometry. Emoji chosen as story content and the actual face-mask sticker remain unchanged. See the mandatory icon rule in AGENTS.md.

### Face mask sticker artwork
The shared editor/server artwork is a yellow peeking face with transparent corners instead of a brown rectangular tile. The approved peeking face has wider fingers with the eye rendered behind the hand, visible only through the gap. Its face and the area between the fingers are fully opaque; users must cover the entire face within the opaque silhouette. Editor and server use the same SVG, preserving static raster generation and separate protected unmasked media. Existing published masked images are already rasterized and are not rewritten (the original sticker coordinates were intentionally not retained).

### Compact post and story composer
Media selection controls appear before the message. The right-aligned More... link toggles the link, title, preview, and three native publication selects (labels, audience, ADV). New blank or media-only drafts start collapsed; links shared through any existing share/discovery flow open the details automatically, even when re-sharing the same link. The disclosure state lives with the draft and is preserved when editing circles or switching post/story. Collapsing does not clear values or bypass audience and URL validation.

### Static publication permalinks
Public and authorized private post/story HTML use one generated detail template and the app's shared social.css card, author/avatar, media, flat audience icon, theme and comment styles. Only an explicitly authored title appears in the detail view; RSS/Atom/JSON metadata retains its legacy fallback. The public index version and private snapshot metadata version trigger startup repair of the old HTML, never regeneration during a read. Browser-bound private URLs carry the authorized delegated profile; the federated snapshot remains unchanged. Private responses are no-store, and masked-public responses vary on Cookie. Public comments continue to use the existing bounded public ledger below the static article; both variants of a public masked story share that ledger, with an explicit public-comment notice in the unmasked view. Entirely restricted publications show a disabled comments section without querying the public ledger or enabling a new private-comment protocol. Public controls retain Open in ownsfera and Open in ownsfera to comment; protected HTML is still gated by membership, age, blocking, expiry and media authorization.

### Compact profile headers
Public static author pages, viewed personal/source feeds and My Profile use the same avatar-left/name-right row. The split primary Follow/Unfollow button performs the existing authenticated source mutation; the independent flat chevron opens the other links, including RSS, Atom, JSON Feed, website and navigation. Own profiles show only Links (no Follow or Unfollow); anonymous public visitors use the existing sign-in/follow navigation. On public HTML responses only the action is personalized from the authorized active profile, with private no-store and Vary: Cookie so cached HTML cannot reveal another account's follow state. Static feed and publication snapshots are unchanged by reads; the version bump repairs old static HTML at startup. My Profile retains Public profile, Edit, QRcode and editable avatar; active story preview replaces the avatar in viewed profiles. Existing share-link duplicate behavior is unchanged.

Unfollowing from an in-app person feed replaces the subscription-only route with that same author’s canonical static public profile; the public header now shows Follow without retaining the removed subscription’s cached circle content. Delegated profile context stays on same-origin URLs only. Non-person sources retain the existing return to the timeline.

### Selective face masks in public photo posts
The same approved sticker is available on each photo in the post gallery (up to 10 photos). The compact gallery action bar places the privacy sticker button directly beside the flat edit pencil; circle and resize controls are only shown when applicable. Masks are bound to draft File identity, not gallery order; all stickers on one photo share a single selected owned circle, but another photo can use another circle. Crop/rotation is performed before masking: removing the stickers is required before editing a masked photo, to avoid accidentally moving its protected region. Masked inputs upload exclusively to protected media; unmasked slots use the existing public upload. The server validates all indices, sticker coordinates, owned media namespaces and circles, preserves the photo aspect ratio, rasterizes both versions, and stores the optional per-index `maskedImages` array in publication JSON. Legacy `maskedVariant` stories remain supported. Public RSS/Atom/JSON and HTML contain only public image URLs and the generic masked-media marker; old story markers remain. No circle names, IDs, private source bytes or geometry appear in public projections.

Private snapshots are versioned and generated at startup or mutation, never on a read. For each distinct circle-membership set actually used (bounded by three circles), static circle feeds and post HTML contain exactly the authorized unmasked slots, while other slots keep their public version. All the circle feeds for one recipient agree on gallery contents; the existing ID-based deduplication and signed federation protocol remain valid. Private media ACLs check grants per image rather than the union of a post's grants; revoked memberships invalidate snapshot selection and cached pagination. Remote sync permits only author-owned public WebP slots on marked mixed galleries, while private slots keep the signed proxy. Old remote clients may reject mixed galleries and fall back to the public view until upgraded. Both variants share one public comment ledger and canonical ID. Masked posts are not archived after 48 hours; ordinary audience changes are blocked while masks remain, just like masked stories; explicit unmask-and-publish is supported in the editor. No retroactive masking of already-published originals, videos or arbitrary external media. The author must ensure the sticker covers the face; already downloaded copies cannot be recalled.

**Privacy tool exception:** Use the native 🫣 emoji for the add-mask controls in both post and story editors and the story mask panel. Keep other controls flat and retain the shared opaque SVG for actual image masking and server rasterization.


### Replaceable Web Push notifications
Web Push now uses one stable opaque profile-scoped notification tag per feed, comments, reactions and private-message category. The service worker serializes deliveries, rejects stale counts while the notification is present and uses `renotify: false`; a dismissed/opened notification can alert again. Older payloads and test notifications remain untagged. Counts now represent newly detected pending activity, capped by eligible unread content, never the older cached unread total. Each category accumulates only while its notification is present on that device; opening/dismissing it starts the next count from the next batch without changing feed read state. A stable opaque batch identifier is stored before delivery and avoids counting the same retry twice while visible. DM jobs each contribute one eligible new message. Legacy absolute-count notifications are not reused as an accumulation base; unsupported notification lookup falls back to the newest batch only. No source names, publication text, sender names or private message text are sent. Feed grouping deadlines and independent message queue remain unchanged; mixed feed/interaction batches send one push per category, with successful categories removed before retry. A push transmission is still needed for each update; read/dismissal does not send an extra background push or guarantee platform-specific sound behavior. No database migration or deployment configuration change.


### Editing published posts and stories (PR #101)
Authors may edit a published post or non-expired story from the personal profile, the publication's options menu or its own detail. The owner-scoped PUT /api/social/posts/:id mutates authored title, body, external link, audience and, for stories, validated visual design. Published media cannot be replaced with uploads or caller-provided URLs in the edit dialog. Face-mask geometry cannot be added or replaced on an already published story. The original createdAt, publication ID, comments and story expiry remain unchanged. PR #102 updates the same editor to allow owner-only/circle posts to become public with explicit confirmation, or to change to a restricted audience, preserving the original media bytes via the existing locally owned media rehoming path. The full edit and legacy visibility routes share the same validated transition; an audience-only change stamps editedAt, while equivalent audience selections (including reordered circle IDs) do not. For masked publications, the explicit unchecked-by-default 'Publish all photos without masks' confirmation sends only a literal publishUnmasked:true command (no visibility or image URLs); the owner-scoped mutation validates the stored photo indices and copies the existing sanitized unmasked WebP derivatives through the owned-media quota path. It preserves unmasked gallery slots and ordering, clears the mask metadata, stamps editedAt, and keeps the existing ID, original date, story expiry and interaction ledger. Ordinary visibility changes remain blocked until the masks are explicitly removed; edits to text alone never expose protected media. The command cannot recreate the masks or recall copies. Public RSS, Atom and JSON Feed expose only the newly public URL(s); native XML feed parsing preserves author-owned public gallery slots without requiring a mask marker. Private snapshots are invalidated/regenerated; authorized cached remote projections may remain briefly until the ordinary TTL/refresh and copies already received cannot be recalled. Static public and private feeds regenerate through the existing mutation; previously received private/public copies cannot be recalled. The old standalone visibility control was superseded by the pencil editor and removed with its unused CSS; the profile regression test now opens the real editor, selects multiple circles, saves and cancels. Actual changes stamp an optional editedAt ISO timestamp (in addition to updatedAt), but no-ops do not stamp it and legacy records do not infer edits from updatedAt. Feed/HTML/story/profile/detail labels display the literal "(edited)" only if editedAt exists, next to the original publication timestamp. Public RSS and Atom emit ownsfera:editedAt and JSON Feed date_modified; private and owner feeds include it in their projections. Expired archived stories remain read-only. No schema or deployment settings change.
