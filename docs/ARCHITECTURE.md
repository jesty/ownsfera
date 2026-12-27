# Architecture

ownsfera is a modular monolith with one npm package and a self-hosted runtime. The supervisor starts HTTP, scraper and messaging processes. SQLite and media share the existing persistent data directory; workers wait for the migration marker. No separate database or service is required.

## Current boundaries

- `src/shared/`: browser-safe deterministic policy, URL parsing, feed ranking, publication presentation and sharing helpers. No Node built-ins, storage, network I/O or React. Legacy entry points in `src/` temporarily re-export these modules.
- `src/`: HTTP, domain logic, persistence and workers; future incremental extraction into `server/`, `modules/`, `workers/` and `infrastructure/`.
- `social/`: React client. Import runtime helpers from `src/shared/`, not server internals. Existing type-only server imports are transitional.
- `web/`: application HTML, static assets and generated bundle. `site/`: independently published public website.

## Migration plan

1. Establish shared boundary and CI baseline; generate and commit an npm lockfile using a real npm installation before switching to npm ci.
2. Group backend files by domain and move workers with path-sensitive tests, Docker and startup references updated atomically.
3. Extract HTTP route handlers and domain services from server.ts and social.ts. Preserve authentication, authorization, validation and public URLs.
4. Split the React app by feature; centralize API DTOs (do not expose private persistence fields), API clients and hooks.
5. Split styles and translations; generate shared Help content; add versioned migrations and reproducible production build.

## Compatibility and checks

Keep database filename, persistent volume, account IDs, environment variables, passkey origin, public paths and federation identifiers unchanged. No production migration is part of the shared-helper move. Run typecheck, check:social, build:social, npm test and smoke-social.mjs for each PR. Verify the exact CI commit before merging. Do not mix formatting-only changes with functional refactors.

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


## Transactional device session ledger (PR #82)
The web and messaging processes now use indexed SQLite browser-session records after storage initialization. The first ledger access imports the existing `shared/device-sessions.json` once, with its stable session IDs, revocations and legacy cookie digests; the retained JSON file is a backup, not an active store. Do not downgrade to a revision reading this stale JSON after the migration, because revocations could be lost. Back up the volume before upgrading. Global revocation also blocks previously unseen signed cookies without a session ID. Existing passkey and OAuth session duration and confirmation semantics are unchanged. The SQLite ledger can join a credential reset transaction; opaque access-key sessions, route integration, UI and recovery are still pending. No production deployment. CI must validate the exact commit and 80% changed-line coverage.


## Access-key HTTP integration (historical: initially opt-in)
The `ACCESS_KEY_AUTH=1` server flag enables `/api/access-key/{status,enroll,login,confirm,rotate,logout-all}`. Existing unrestricted accounts enroll after fresh passkey confirmation. A successful access-key login issues a 256-bit opaque cookie; only the token digest is stored, expiration is 400 days with rotation after 24 hours and stale-token rejection, maximum eight active sessions when using access-key login. Existing signed passkey/OAuth cookies retain their former lifetimes. Global logout and credential replacement revoke all sessions transactionally, including unseen legacy cookies. A request using an obsolete token concurrently with rotation may receive 401; it never clears the successor cookie. The flag is off by default; first-account access-key-only signup, frontend, actual browser checks and recovery remain pending. No production deployment. CI pending.

## Authentication feature availability

The HTTP server resolves instance access key and family-assisted recovery availability at startup using `src/server/auth-features.ts`. Both default on in authenticated non-demo mode; an explicit value other than `1` (apart from empty/unset) disables the feature. Family recovery depends on access keys. All HTTP dispatch and UI visibility use this same policy; account enrollment, recovery opt-in and authorization remain in their existing domains. No persistence or dependency changes.

## Device credential controls

Devices presents access key replacement through `social/features/devices/credential-settings.tsx`; Family and Profiles presents family-recovery functions through `social/features/family/family-access-key.tsx` using server-reported session method and permissions. Account creation remains in the registration domain; the previous post-signup enrollment endpoint is denied. Family recovery settings reports eligibility and current manager role, while all sensitive writes retain fresh proof and same-family authorization. Existing passkey creation remains available on the same principal.

Family recovery preference is owned by `src/modules/auth/family-recovery.ts`. Access Key accounts default enabled unless a persistent opt-out exists; the additive SQLite table preserves future disables and the legacy opt-in table stays compatible with older code. Sensitive preference changes and approval still require fresh proof; disabling atomically cancels outstanding grants.

Family and Profiles collapses the creation forms and edits the display name and birth date of owned additional profiles or administrator-managed family members with fresh proof. A pending member's enrollment method can change only before any credential is registered; stale QR grants are invalidated while holding the completion lock. Already active accounts keep their existing credentials and login username. The final Family Security Management card contains the new-family QR scanner first, followed by eligible recovery controls.

## Vinted scan availability and throttling

The sequential scraper now publishes each successful catalog to the existing shared cache before optional item-detail and image processing. A later metadata-only commit preserves first-seen IDs, scan batches and notification semantics (no duplicate events; first scan still initializes without notifications). Enrichment continues with the same browser session and existing per-scan limits (six details, twelve images) and yields between requests to a newly queued eligible search. The timeline's existing refresh behavior is unchanged; the catalog can appear on the next refresh without waiting for metadata. Uncached images may temporarily be unavailable or use the existing external-image fallback. A newly followed uninitialized or stale shared search gets one priority request.

Marketplace catalog or item-detail HTTP 403/429 responses open a persistent per-domain cooldown of 5, 15, 30 and at most 60 minutes as consecutive failures accumulate; a valid Retry-After can extend this up to 24 hours. Successful scans decay the failure history. The SQLite record is fenced by the existing scraper lease; restarts preserve the cooldown. Blocked requests remain queued and other eligible domains continue. Italy/France retain their existing canonical grouping. No proxy rotation, identity changes, more concurrent fetches, security bypasses, new dependencies or deployment configuration changes are introduced. CDN image-cache failures retain their existing independent handling. Followed searches show a pending first scan or marketplace cooldown and an estimated retry time. Logs identify the canonical search with a stable truncated SHA-256 fingerprint, phase, duration, count and HTTP status rather than the raw query, page content or user identifiers. The fingerprint is pseudonymous, not a secret or anonymization guarantee.

Refusal diagnostics live in `src/modules/searches/marketplace-http-error.ts` at the browser/error boundary and reach the existing `scan_failed` log only through the typed marketplace error. Catalog and item-detail 403/429 navigations classify a bounded title (256 characters) and document text sample (256 DOM nodes, 4,096 characters, script/style text excluded) with a 500 ms wait budget; timeout or navigation failure keeps header evidence and the original error. Only enumerated signals, known header names, coarse server classification, challenge/Retry-After presence and truncated SHA-256 fingerprints of selected, bounded request IDs are logged. Fingerprints are pseudonymous correlation hints, not support-ready raw IDs or anonymization guarantees. No raw HTML, title, credentials, cookies, URLs, IPs or arbitrary header values are logged; diagnostics are not persisted to watches or returned by the API. No new requests, dependencies, storage writes or changes to pacing/cooldown policy. Additional local error-path latency can reach the 500 ms wait budget (scheduler and browser cleanup time excluded); successful scans do not sample the DOM. Header/body hints may be misleading or incomplete, especially localized or JS-rendered denial pages; a 403 or provider marker alone does not establish an IP blacklist. Inspect the existing log stream after an approved deployment, comparing `diagnostic`, status, phase, duration and cooldown with successful catalogs.

Performance trade-off: the first catalog is visible sooner and futile requests are reduced; metadata updates may require a second bounded SQLite write and in-memory merge/sort. Enrichment still occupies the single worker until completion or the next eligible priority request, so this is not a parallel background service and ordinary scan frequency can rise if cycles complete sooner. Neither live marketplace timing nor the cause of an access denial is guaranteed. Security: existing URL validation, browser request restrictions, account/cache ownership and fenced writes remain in force; cooldown reduces traffic after a refusal. No production testing or deployment is included; verify the exact PR CI and diff coverage before merge.

## Trusted circles — static private publication and federation (draft)

Enabled by default on native authenticated instances; demo and guest modes remain excluded. Set `OWNSFERA_EXPERIMENTAL_CIRCLES=0` to opt out; an invalid explicit value fails closed. Existing posts without a visibility field retain public semantics; RSS, Atom, JSON and public HTML formats stay unchanged. SQLite creates the circle/member, snapshot revision and signature nonce tables additively. IDs are UUIDs; circle ownership and a maximum of three circles are validated transactionally. A circle has at most 500 member URLs; members may belong to more than one circle. Profile settings support creating, renaming, deleting and editing members using canonical local/federated profile URLs, and the composer offers public, owner-only or a union of selected circles.

Private JSON/HTML files are written only by mutations and startup recovery under the persistent `social/private/<owner>/<revision>/` directory, separate from public routes. Each circle has one file; the owner has a separate personal file and each member a manifest containing only their accessible circle IDs. Filenames are not credentials. The ready flag is cleared before a mutation and committed after atomic writes; a missing or invalidated revision is unavailable, not regenerated by a reader. Previous snapshot directories are removed after the new revision commits. Startup recovers incomplete or pre-revision snapshots and repairs missing/outdated public assets. Public feed HTTP GET never generates a missing file; the existing first-time account bootstrap still creates a public profile. Existing public HTML decoration of statistics, advertisements and comments remains unchanged.

The experimental federation GET endpoint is `/federation/private/<owner>/<manifest-or-circle-id-or-post-or-media>`, HTTPS only. Its deliberately narrow RFC 9421 application profile covers `@method`, `@target-uri`, and `x-ownsfera-actor`; it requires Ed25519, a certified profile key, a 60-second signature, and a persisted one-time nonce. Existing SSRF-safe discovery and certificate retrieval are reused; authorization is checked again after verification and before returning static bytes. Responses prohibit caching. No anonymous bearer URL grants access.

Private uploads use the existing bounded decoding/validation pipeline and quotas, but a separate private directory and URL namespace. A restricted publication accepts only its author's private media URLs (including galleries); public publications cannot attach private media URLs. Media requests validate the current publication ACL, including local family content policy, or allow the uploading owner to preview an unreferenced upload. Private media and static private HTML responses are no-store, never public RSS enclosures. The private HTML permalink has a static text summary and link to the authenticated full publication. Remote assets are fetched on demand through a bounded, authenticated, signed same-origin proxy; the proxy checks the currently followed author and a fresh authorized snapshot, then the origin independently checks membership. Remote HTML is sandboxed and cannot execute scripts; remote media is not stored in a public cache. Local timeline/detail/story views use only a lock beside the displayed author for restricted content. Bookmarks, public sharing and public comments/reactions are not offered for restricted entries.

A background job polls remote followed native profiles every 45 seconds. It reads a signed static manifest, up to three static feeds, then confirms the manifest revision before committing a recipient-scoped snapshot atomically to `social/remote-private`. All outbound requests are HTTPS, bounded, no redirects and signed by the local recipient's key. On mismatch, forbidden/missing response or transport error, the previous copy is removed; on expiry (120 seconds after successful sync), readers fail closed even if the worker has stalled. Unfollowed sources are excluded immediately and their cache files cleaned on the next poll. No private feed/manifest is fetched or generated in response to a timeline read. Public and private items are unioned by canonical publication link for remote authors and publication ID for local authors. Pagination checks current ACLs or the fresh remote snapshot, and the browser discards revoked entries on refresh/offline failure. Remote text revocation is therefore bounded by cache TTL plus a client's refresh schedule, not instantaneous; remote asset reads check the origin again.

Performance: the background poll handles up to 24 viewer/author pairs per cycle, four concurrent requests, 4 MB JSON and 20 MB remote asset response caps, with a round-robin cursor. Large instances can miss a refresh window and temporarily hide private entries rather than serving expired content. There is additional disk I/O proportional to circle members and posts at mutation time, and certificate/discovery requests per signed read. No production benchmark or multi-instance deployment has been run. Private media counts toward existing global and owner quotas.

Security/release limitations: TLS/signatures are not end-to-end encryption; an authorized remote instance, recipient, local administrator or backup can retain plaintext, and no revocation can retract a copy already delivered. For instances not ready for experimental use, opt out until independent review and two-real-instance HTTPS testing are complete, including remote key rotation, timing, media ranges and failure recovery. Remote media proxy currently returns a bounded full response rather than forwarding Range. Protect the entire persistent volume and backups, and do not expose private paths through an external web server. The feature remains experimental even though enabled by default.
