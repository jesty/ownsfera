# AGENTS.md — ownsfera coding-agent instructions

> Read this file **before touching code**. Then read [docs/PROJECT_HANDOFF.md](docs/PROJECT_HANDOFF.md) for user-facing decisions, work in progress, and pitfalls. Also read [README.md](README.md) for setup and current features.

## Project and repository

- **App:** ownsfera. One personal feed for followed sources, posts and stories.
- **GitHub:** `jesty/ownsfera`, private.
- **Canonical development branch:** `main`. The previous integration branch was merged and retired. Editor PR #7 merged; user approved direct maintenance on `main`.
- **Production:** Railway at https://secondwatch.up.railway.app, currently automatically deploying `feature/comments`. Preserve the production service's persistent `/data` volume, domains and secrets. Do not change deployment settings unless explicitly requested.
- **User language:** Italian. Prefer concise, action-focused communication, then verify GitHub CI and Railway deployment. Never claim a deployment or test succeeded without checking.

## Stack and main entry points

- Node.js **22+**, TypeScript, `tsx`, built-in Node HTTP server; SQLite persistence with legacy JSON migration/fallback and serialized writes. The supervisor runs separate HTTP and messaging processes; the retired scraper role stays idle for compatibility.
- Backend/routes: `src/server.ts`. OAuth/sessions: `src/auth.ts`. Passkeys/WebAuthn: `src/passkeys.ts`. Device pairing: `src/device-link.ts`. Persistent user data: `src/multi-store.ts`.
- Historical saved-search storage and read compatibility: `src/multi-store.ts`, `src/images.ts` and `src/server.ts`. New collection is disabled.
- Feed API, discovery, follow, public feeds and posts: `src/social.ts`. Feed React UI: `social/main.tsx`; styling: `web/social.css`; HTML shell: `web/social.html`; image editor: `social/photo-editor.tsx`; QR tools: `social/qr-tools.tsx`; Devices UI: `social/devices.tsx`.
- WebAuthn browser functionality: `web/passkeys.js`, new device browser flow: `web/device-link.js` + `web/device-add.html`.
- Shared Android/PWA URL and file routing: `src/share.ts`, `src/share-upload.ts`, `web/manifest.webmanifest`, and `web/sw.js`.
- Link embeds and cards: `social/link-preview.tsx`; RSS thumbnail/media: `src/social-media.ts`.
- Internationalization: `web/i18n.js` (source keys in English, five languages including Italian). Update translations alongside new UI copy.

## Commands and validation

```bash
npm install --include=dev
npm run typecheck
npm run check:social
npm run build:social
npm test
node scripts/smoke-social.mjs
```

- GitHub Actions workflow: `.github/workflows/typecheck.yml`. Check the **final commit** and its exact run before reporting success.
- Railway automatically redeploys branch pushes. Verify deployed commit/hash and `SUCCESS` status rather than assuming it.
- `npm start` builds the Feed React bundle via `prestart`. Do not commit generated `web/social-app.js` unless repository policy changes.
- Avoid extra frameworks or creating a second Feed subsystem; extend the existing React app, backend and CSS.
- Test Feed routing and account isolation. Production volume must never be destroyed or overwritten.

## Product rules to preserve

1. **Share target:**
   - Followable RSS, site, Substack, Bluesky, Mastodon, YouTube channel, Apple Podcasts, Spotify show etc. → source discovery/follow in the same feed. A known publication homepage such as `https://www.repubblica.it` follows its homepage feed.
   - An already-followed feed shared again → open **New post**, preserve the link, and explain *why* using a dismissible notice.
   - Ordinary shared link, text, photo/video/document → New post with prefilled content and embedded preview when available.
   - **When ambiguous, ask the person to choose** between following a feed and creating a post. Never silently follow an unrelated source.
2. **Feed My Profile:** profile editing via textual **Edit** beside **Public profile** in the shared Links dropdown (other profiles show a split Follow/Unfollow action and independent flat chevron; own profiles never show Follow/Unfollow), plus **QRcode** to show public profile URL. Avatar is tappable to choose a photo. Camera shortcut beside `+` opens a photo post; focus the message after taking a photo. Photo editor supports crop, rotate, zoom, drag. Keep image controls translucent, directly over the image.
3. **QR scanning:** `+` → scan URL to follow; profile QR and source scans are distinct from the **device pairing QR**.
4. **UI:** one always-active feed, without obsolete header filters, and one compact settings menu; retired marketplace searches are not exposed in the authenticated UI. Prefer clear, familiar icons over textual action labels for compact controls (e.g. pencil for edit, bidirectional arrows for switch). Provide localized accessible names, titles/tooltips and adequate touch targets; retain text for ambiguous actions or when a product requirement explicitly specifies it. Followed lists expose active source URLs, edit/remove, timestamps and errors. No sound notifications; phone push is not yet implemented.
**Icon rule (mandatory):** use flat, monochrome SVG icons with consistent stroke, never system emoji or pictographic glyphs as UI controls/status badges. Reuse shared icon geometry for the same action or concept, in React and static HTML. Visibility: eye = public, crossed eye = only me, circle = trusted circles; a flat lock is only a generic restricted-access fallback. Delete/remove always uses the same trash icon. Preserve accessible labels/tooltips. User-authored emoji, emoji-picker choices and face-mask stickers are actual content, not UI icons.

5. **Account / data safety:** User data belongs to stable `u_<40 hex>` account IDs, not individual keys. Never silently merge, delete, reassign or overwrite an account's data when adding a device.

## Passkeys and Devices: security-critical

- **Menu → Devices** is a shared page, `/social/devices`, used from the settings menu.
- A signed-out new device selects **Add this device** (`/devices/add`) and shows a **120-second QR**. Existing, authenticated device scans QR and explicitly approves; the new device then creates a WebAuthn credential for the **existing account ID**, verified server-side. The pairing secret is *not* embedded in QR; QR has public request ID only. New-device proof stays local.
- The active credential ID is embedded in the signed session; **never allow removing the credential used for this session or the account's last passkey**. Device/passkey labels are editable.
- Pairing requests currently use an **in-memory Map**, thus single-instance only; a process restart invalidates pending requests. Enrollment window after approval is two minutes. Treat the 120-second QR expiry as enforced server-side.
- New devices may have another account already: show explicit warning that data are **not merged or transferred** and could become inaccessible if their old passkey is lost. No account data are automatically deleted. Never promise irreversible destruction when implementation only switches sessions.
- All new requests and WebAuthn registration must be origin-checked, one-time, authenticated/approved where appropriate, and have tests. **Do not introduce a “merge accounts” or delete-account behavior casually.**
- Review the open work and caveats in [docs/PROJECT_HANDOFF.md](docs/PROJECT_HANDOFF.md) before changes.

## Working method

1. Fetch latest files and SHA from the active feature branch.
2. Make narrowly-scoped commits; avoid conflicting concurrent writes and preserve all current routes.
3. Run/inspect TypeScript, React build, tests, smoke and Railway deploy. Fix regressions before declaring finished.
4. Update `docs/PROJECT_HANDOFF.md` whenever product decisions, architecture, open issues or constraints materially change.
5. Never include secret credentials, live user data, account IDs, cookies or tokens in documentation or chat.

- Family design: read `docs/FAMILY_ACCOUNTS.md`. Do not activate new signup gates or profile switching until server ownership and authorization are integrated and tested.


## ownsfera rebranding (2026-12-01)

The official brand is `ownsfera` and the public GitHub Pages site is https://ownsfera.com. The repository is `jesty/ownsfera`. The existing Railway application hostname (`https://secondwatch.up.railway.app`), persistent volume, credentials and federation signing identities must remain compatible; the database and browser preference identifiers use the ownsfera brand; the public instance discovery URL is now `/.well-known/ownsfera.json` without an alias. GitHub Pages hosts only the static website, not the authenticated backend. Do not change the production `PUBLIC_URL` without an explicit passkey migration plan. The new GHCR package may need to be made public separately. Verify CI, Pages deployment and existing instance sign-in before declaring the migration complete.

## Mandatory architecture and engineering principles

These rules apply to **every future code change**, including bug fixes, new features, frontend, backend, workers and infrastructure. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before choosing where code belongs.

### Modular architecture by domain

- Continue the incremental modular-monolith approach. Extend the existing domain module rather than adding unrelated responsibilities to a central file or creating a parallel subsystem.
- Backend domain logic belongs in `src/modules/<domain>/`; HTTP transport and cross-cutting request guards in `src/server/`; technical persistence and infrastructure helpers in `src/infrastructure/`. Keep entry points and dispatchers such as `src/server.ts` and `src/social.ts` focused on orchestration, not business logic.
- Organize React changes by feature, with focused components, hooks, API clients and styles; progressively extract responsibilities from `social/main.tsx` rather than expanding it into another monolith.
- Browser-safe shared contracts, types and deterministic helpers belong in `src/shared/`. Do not introduce Node-only dependencies, storage or network side effects there. Avoid duplicating frontend/backend contracts or domain rules.
- Keep module boundaries explicit: narrow public interfaces, clear ownership of state, directional dependencies, and no circular imports. Separate transport, business rules and persistence where useful. Prefer composition and existing abstractions over new frameworks or speculative layers.
- A module should have one coherent responsibility. Split growing files when they mix responsibilities; do not enforce arbitrary file-size limits or split cohesive code just to increase file count.
- Preserve API contracts, authorization, account identity, persisted data, public URLs and federation compatibility. Keep transitional entry points only as needed; remove them in verified, deliberate migrations. Do not introduce microservices or new runtime dependencies merely to achieve modularity.

### SOLID principles (mandatory for new and changed code)

Apply SOLID pragmatically to TypeScript functions, modules, interfaces and React components, not only to classes:

- **S — Single Responsibility:** each unit has one coherent purpose and reason to change; separate rendering, validation, orchestration, business rules and persistence as appropriate.
- **O — Open/Closed:** make anticipated extensions possible through composition and stable contracts, without repeatedly modifying unrelated core logic. Avoid speculative abstractions.
- **L — Liskov Substitution:** interchangeable implementations must honor the same contracts, invariants, error semantics and observable behavior.
- **I — Interface Segregation:** expose small, consumer-specific interfaces and DTOs; avoid broad service objects and dependencies on unused capabilities.
- **D — Dependency Inversion:** high-level policy should not depend directly on incidental implementation details. Use explicit dependencies and narrow interfaces at meaningful boundaries; avoid global mutable state and heavyweight dependency-injection frameworks where simple composition is enough.

Favor readable, strongly typed code, explicit error handling, low coupling, high cohesion and minimal duplication. SOLID does not justify unnecessary indirection, classes, abstractions or dependencies.

### Boy Scout Rule (mandatory on every change)

**Always leave the code you touch better than you found it.** While making a feature or fix, improve nearby code where the improvement is safe, relevant and proportionate: clarify names, remove verified dead code or duplication, tighten types, simplify control flow, extract misplaced responsibilities, improve tests and update misleading documentation.

- Do not add new technical debt or extend an existing architectural violation just because the surrounding code already does so. Where feasible, correct the affected boundary as part of the change.
- Keep cleanup local, behavior-preserving and reviewable. Do not turn a small fix into a repository-wide rewrite or mix unrelated formatting changes with functional changes. Record larger deferred improvements in the handoff or a follow-up issue.
- Preserve existing behavior unless a functional change is explicitly intended. Add or update regression tests for changed behavior and important invariants, especially security, persistence and compatibility.
- For substantial changes, use small focused commits and PRs; validate the exact final commit with the existing checks before merging or claiming success. Update architecture documentation and the project handoff when boundaries or decisions change.

### Definition of done for code changes

Before considering a change complete, verify that it belongs to the correct domain, respects SOLID and the Boy Scout Rule, introduces no avoidable duplication or circular dependencies, preserves compatibility and security invariants, and has appropriate tests and documentation. Run the existing validation commands and report any failures or checks that could not be run.

### Mandatory pull request coverage

Every new PR must achieve at least **80% line coverage on new or modified executable application code (diff coverage)**. This is a minimum gate, not a target for the entire legacy codebase. Run `npm run test:coverage` and inspect the reports in `coverage/`; the CI compares the LCOV report with the PR base commit and fails below 80%. Include backend, shared code and frontend/browser code; unexecuted source files must be represented in coverage. Add meaningful behavior and regression tests, particularly for error paths, security and persistence. Do not game coverage with trivial assertions, exclusions, or ignore directives. Documentation-only changes have no executable-line threshold. Track overall line, branch, function and statement coverage as a baseline; improve it progressively under the Boy Scout Rule. Do not merge a PR with a failing coverage check.

When a PR fails its coverage gate, the agent must inspect the uncovered executable lines, add meaningful tests or improve testability, and rerun validation autonomously. Do not stop at reporting insufficient coverage or wait for separate approval to add tests within the existing task. Merge only after the final commit passes the coverage threshold and all other required checks. Keep pure type-only declarations in declaration files when appropriate; never exclude executable code to meet the threshold.

### Mandatory performance and security impact assessment for every pull request

- Evaluate the performance and security impact of every PR against its base branch, including bug fixes, refactors, configuration, dependencies, infrastructure and documentation changes. Record a conclusion for each area, even when no material impact is identified.
- **Performance:** assess relevant CPU and memory usage, algorithmic complexity, latency, throughput, concurrency, database queries, disk I/O, network requests, cache behavior, payload/bundle size and scalability. For hot paths or material changes, run representative before/after benchmarks or profiling where feasible; report the workload, environment, results and limitations. Distinguish measured results from estimates; never claim an unexecuted benchmark passed.
- **Security:** assess relevant authentication, authorization, account/tenant isolation, input validation, data exposure and privacy, secret handling, external requests/SSRF, injection, dependency risks, resource exhaustion and changed trust boundaries. Add focused regression tests and run appropriate security checks where feasible.
- If any actual or potential material impact is identified (positive or negative), explicitly notify the user **both in a top-level comment in the GitHub PR Conversation and in the current user conversation**. Include the affected components, expected or measured impact, evidence, severity, mitigations and remaining uncertainty. A PR description alone is not a substitute for the comment. If either assessment cannot be completed, disclose the limitation in both places rather than assuming no impact.
- Reassess after significant changes to the PR and update the notifications if the conclusions change. Resolve unacceptable regressions and security risks before merge; obtain explicit approval for any accepted material trade-off. Never expose secrets, private data or exploitable vulnerability details in public comments; use an appropriately restricted security reporting channel for sensitive details and provide a safe summary.

### Mandatory pull request and merge naming

- Give every pull request a concise, meaningful title describing the actual change and affected feature or domain. Use an action-oriented title, optionally with a conventional prefix such as `refactor:`, `fix:`, `feat:` or `docs:`. Examples: `refactor: extract timeline pagination and read tracking`, `fix: preserve account scope during navigation`.
- Never use generic titles such as `Merge`, `Merge pull request`, `Update`, `Changes`, or a branch name alone. For squash merges, explicitly set a descriptive commit title based on the PR title when the merge interface permits it; do not accept a generic merge title. If a PR's scope changes materially, update its title and description before merging.
- Ensure the PR description explains the purpose, main changes, tests and validation results. Titles and merge messages must make the repository history understandable without opening the diff.

## Shared social stylesheet

The authenticated React app and generated public profile pages use the same `/social.css` URL. Maintain ordered source modules in `web/styles/` and regenerate the checked-in `web/social.css` with `npm run build:css`. `npm run build:social` assembles CSS before bundling JavaScript; Docker copies the assembler. Keep the existing cascade, public profile/story rules and static URL/cache contract. Never introduce a second incompatible public stylesheet. Generated per-publication inline CSS remains unchanged. The regression test compares assembled CSS to the checked-in asset byte for byte; update both in future style changes.

## Shared internationalization asset

Maintain the ordered internationalization source fragments in `web/i18n/` and regenerate the checked-in `web/i18n.js` using `npm run build:i18n`. The social build and Docker build assemble the shared browser asset. Keep the existing public `/i18n.js` URL, SW_I18N API, stable English translation keys, five languages, duplicate-key precedence, stored `ownsfera-language` preference, browser fallback and DOM behavior for both application and public pages. Fragments are not standalone JavaScript modules; the assembled script is the executable code and retains existing coverage configuration. Do not edit the generated asset alone. Regression tests verify byte identity and language behavior.

- Privacy face stickers: public photo posts and stories publish opaque rasterized public copies and protected unmasked variants. In galleries the selected circle is per photo; all stickers on that photo share it. Never authorize every private image merely because a reader belongs to one of the post's circles. Generate membership-set snapshots statically on mutation/startup; preserve the canonical publication ID and never expose the original upload or coordinates in public feeds.
