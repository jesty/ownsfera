# ownsfera — unified feed

The React feed is integrated into the existing Node.js server and account system.

## User-facing design

- Follow news, creators, podcasts, public profiles and Vinted searches in one timeline. The signed-in root opens `/social`.
- Independent RSS and search icon toggles filter posts and stories. Both are enabled by default.
- One post per search and scan with swipeable results; one story per search with its images in sequence. Missing story images show source initials in previews only; full-screen stories have a plain background.
- Plus → Follow a new feed or search; pasted links, shared links and scanned URL QR codes use the same classification and follow flow.
- Menu → Followed contains searchable source and search lists, openable URLs, editing, removal, update timestamps and individual errors. My profile is a separate menu item.
- Timeline refreshes while open and renders cached posts in batches of 40. Phone push is planned, not implemented.
- The React 19 interface uses esbuild, ownsfera purple and the shared five-language catalogue.

## Backend and authentication

- The existing ownsfera HTTP server serves the precompiled Social SPA and `/api/social/*` APIs.
- **One login and one user ID**. Passkeys are standard; Google/Facebook are legacy recovery only.
- Personal content is isolated under `ROOT/social/users/u_<id>.json`; existing search subscription state and `shared/searches.json` are unchanged.
- The initial implementation uses atomic JSON writes plus per-user mutation serialization, matching ownsfera's current persistence strategy. SQLite is recommended before scaling to many concurrent users and a public social graph.
- A minimal offline timeline snapshot is cached in account-scoped browser storage. The full offline publishing queue from Social Engine is **not yet migrated**.

## Cross-server interactions

Authenticated comments and reactions can cross instance boundaries through signed server-to-server requests. Following remote profiles is a local feed subscription, not a federated social-graph operation. See [Cross-server security and federation](FEDERATION.md) for the protocol and security boundaries.

## External RSS/Atom readers

For an account with stable opaque ID `u_<40 hex>`:

- `/social/u/<id>/` — public, **static** HTML author profile
- `/social/u/<id>/rss.xml` — valid RSS 2.0
- `/social/u/<id>/atom.xml` — Atom 1.0
- `/social/u/<id>/feed.json` — JSON Feed 1.1
- `/social/u/<id>/post/<UUID>` — static permalink HTML for posts/stories
- `/social/media/<id>/<sha256>.webp|mp4|webm` — immutable author media

The system **materializes these files on publication/profile mutation**, with atomic writes. Public read requests serve the completed file (and ETag/304); on an unexpected missing file the server attempts a repair from the persistent source. The public paths do not require a ownsfera session or JavaScript; external feed readers can subscribe freely. RSS entries have stable GUIDs, pubDate, canonical links and a post/story category. Uploaded video appears in RSS as an enclosure, Atom as an enclosure link, and JSON Feed as an attachment.

Uploaded images are compressed to WebP; short MP4 and WebM files are supported (15 MB per file, 200 MB per account). Public media storage is separate from the FIFO-evicted Vinted thumbnail cache.

## RSS ingestion

- Sources are selected by each user.
- Users can paste Substack publication **or article** links, Mastodon profile **or public post** links, Bluesky profile **or post** links, website or RSS/Atom URLs; the server chooses the source automatically and presents multiple candidates only if a site exposes several feeds. Tracking parameters on recognized social links are ignored so a post share follows the author, not an individual post.
- Apple Podcasts show and episode-sharing links are normalized to the show and resolved to the original public RSS via the unauthenticated Apple iTunes Lookup API. Podcast RSS feeds also work directly regardless of listening app.
- Spotify and Amazon Music show links do not reliably expose the RSS URL and are not promised as direct follows: use the original public RSS URL. No private API, simulated login or browser scraping is used.
- **Bandcamp (experimental):** authorized instances can opt in with `BANDCAMP_AUTHORIZED_ACCESS=1`. Artist links normalize to `/music`, while post/story drafts keep the original link. Catalogue extraction supports embedded JSON, HTML music grids and JSON-LD, using the existing bounded HTTP client and shared feed cache. Missing dates are not fabricated; incomplete or changed upstream metadata can affect results. Access authorization is required; the integration is off by default.
- Bluesky presents original posts, excluding replies and reposts.
- Entries are parsed on the server, sorted by publication time and rendered within the React timeline; the first three per source form swipeable/clickable stories.
- RSS fetches have timeouts, response-size caps, redirect limits, public-network URL/DNS checks and a memory cache (five minutes for successful fetches, one minute after errors).
- Native ownsfera authors can be followed as feed sources without the backend HTTP-fetching its own static feeds.

## Development and validation

```bash
npm install
npm run build:social
npm run typecheck
npm run check:social
npm test
node scripts/smoke-social.mjs
npm start
```

The Dockerfile compiles `social/main.tsx` during build and `npm start` ensures the bundle exists for local launches. No extra service or port is required on Railway; retain the **existing persistent volume** (`WATCH_DATA_DIR=/data`, with `VINTED_WATCH_DATA_DIR` supported as a legacy fallback) and a single Node replica.

## Before merging to production

- Review UI on Android/iOS and desktop; confirm real passkey sign-in and legacy recovery.
- Smoke-test public RSS/Atom with an external reader (e.g. Feedly, NetNewsWire, Miniflux or FreshRSS).
- Review and harden arbitrary external RSS fetches against DNS rebinding/SSRF before broad public deployment, and add operation-wide rate limiting for feed discovery/upload.
- Add a proper account migration/import flow for any Social Engine data previously saved only in `localStorage` on its separate domain.
- Decide whether to retain/enhance Social Engine's advanced story fonts/gradient editor, video editor and full offline publishing queue. The current `main` implementation includes working core publishing, stories and offline **reading**, not every editor detail.
- Plan moderation/content-abuse policy and persistent file backup before opening a public microblogging service.
- Consider a relational database (SQLite on Railway volume initially) for larger multiuser relationships and update consistency.

The unified feed is being tested on `feature/unified-feed-auctions`, currently connected to Railway. `main` remains the intended release branch. Verify CI, deployment and real devices before merging.
