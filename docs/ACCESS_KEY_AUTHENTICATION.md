# Access key authentication (design)

## Scope
Introduce server-generated high-entropy credentials as an alternative to existing WebAuthn authentication. Preserve existing account IDs, profiles, family permissions, administrator approval, legacy OAuth behavior and local-only mode. Recovery (including Telegram) is explicitly out of scope. The feature is available by default on authenticated non-demo instances; operators can set `ACCESS_KEY_AUTH=0` to disable it (which also disables family-assisted recovery). Enrollment remains voluntary. The following describes the approved design.

## Enrollment and login
- New accounts choose a unique, normalized username subject to existing instance enrollment rules. Generate 32 random bytes with Node crypto.randomBytes and encode base64url with an `os_` prefix. Show the secret once, with copy and password-manager guidance and a warning that loss may permanently lock out the account.
- Access keys are created only at initial authorized account registration. Accounts already using passkeys cannot add a new access key; preserve any existing dual-credential accounts and their stable IDs. Access-key users may register passkeys later with fresh authentication.
- Store only a SHA-256 digest of the random secret (or a domain-separated HMAC with a dedicated stable secret), not plaintext. Compare fixed-length digests in constant time. Never log credentials, put them in URLs, localStorage or service-worker caches. Use HTTPS, no-store responses, generic login errors and bounded rate limits by account and source. Protect state-changing endpoints against CSRF.
- Permit key replacement from an unrestricted Access Key session only after fresh credential verification; atomically invalidate the old key and revoke existing sessions. This is not lost-key recovery.

## Sessions
Use opaque independently generated 256-bit session tokens, storing only digests server-side in persistent storage. Integrate with existing authorization middleware and profile selection; do not treat a profile ID as proof of identity. Set host-only Secure, HttpOnly, SameSite=Lax cookies with Path=/ in production. Preserve explicit localhost development behavior.

Proposed defaults for review: 400-day idle expiry, rotation on the first authenticated request after 24 hours, maximum eight sessions per account, oldest session evicted on overflow. Rotate atomically and invalidate the predecessor; handle concurrent requests without issuing divergent successors or clearing a newly issued cookie. Define a bounded concurrency strategy and test it before rollout. Rotation alone does not prevent an attacker who uses a stolen token first from retaining access. Consider a configurable absolute session lifetime and replay detection; decide their policy before implementation. Logout revokes current session; global logout revokes all account sessions. Ensure revocation also applies to existing authentication paths or document and resolve compatibility gaps before release.

## Integration and rollout
Inspect current auth middleware, session format, account storage and family/device enrollment before choosing the persistence schema. Use the existing durable storage architecture and atomic writes/transactions; do not introduce a new service. Preserve existing user IDs, data directories, public URL and WebAuthn RP ID. Do not silently invalidate existing credentials or migrate accounts by username. Update localized UI (EN, IT, FR, ES, PT), README and deployment docs. Keep secrets out of Git and runtime logs. No production deployment or migration is authorized by this proposal.

## Acceptance tests
- Signup, login, wrong key, duplicate normalized username, rate limiting, and one-time key display.
- Existing passkey sign-in, same account/profile data after later passkey registration, family/admin enrollment restrictions and local mode unchanged.
- Session expiry, rotation, concurrent requests, stale-token rejection, restart persistence, session cap, current/global logout and key replacement revocation.
- CSRF, cookie flags, no credential leakage in logs/cache/storage, cross-account isolation and generic failure responses.
- Run existing test suite, type checking and build before marking an implementation PR ready.

## Deferred
Account recovery, Telegram, offline recovery keys and recovery UX are deliberately excluded. No new recovery endpoint or external dependency.

### Family invitations
The administrator chooses the initial method in Family when creating a pending member. For Access Key, approve the new member's QR in Devices; only the browser holding the pairing secret can generate and confirm its key. The pending member ID is reused, and no existing passkey account can enroll a key through this route. Passkey remains the default for older invitations. The optional feature flag still applies.
