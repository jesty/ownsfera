# Cross-server security and federation

This document describes the **implemented ownsfera interaction protocol (version 1 with hybrid profile-key extension)**, its trust boundaries, and operational requirements. It is not a security certification or a promise of compatibility with other federation protocols.

## 1. Scope and design

ownsfera separates public content distribution from authenticated interactions. Every installation is independently operated and has its own accounts, sessions, storage and moderation policies. There is no central identity provider or federation registry required by this protocol.

| Capability | Cross-server behavior |
| --- | --- |
| Public profiles, posts and stories | Public HTML and RSS/Atom/JSON Feed |
| Following a remote profile | Local feed subscription; no remote follow message |
| Authenticated comments | Signed server-to-server add and delete |
| Reactions | Signed server-to-server set, change and remove |
| Private messages | Double-signed direct messages and receipts; persistent retry queue; see [MESSAGING.md](MESSAGING.md) |
| Interaction notifications | Recorded on the publication's home server |
| Followers and following statistics | Local ownsfera account relationships only |

**Federated follows are intentionally out of scope.** The remote server does not receive a signed follow/unfollow operation, a follower identity or a social-graph update merely because someone subscribes. The server may nevertheless observe ordinary HTTP feed requests, including their network metadata. A subscription is not an anonymity guarantee.

The protocol is ownsfera-specific. ActivityStreams Like/EmojiReact representations exist, but this is not a full ActivityPub implementation. Recognizing ownsfera feed metadata is discovery, not authentication.

## 2. How an authenticated interaction crosses servers

Suppose Alice is signed into instance A at `https://a.example`, and Bob publishes on instance B at `https://b.example`.

```mermaid
sequenceDiagram
    actor Alice
    participant A as Alice's home server A
    participant B as Bob's publication server B
    Alice->>A: Local session + comment or reaction
    A->>A: Derive author from authenticated account
    A->>A: Sign intent with instance and profile private keys
    A->>B: HTTPS POST (intent + signature)
    opt Public key not cached
        B->>A: GET /.well-known/ownsfera.json
        A-->>B: Origin, protocol version, public key
    end
    B->>A: GET current certified profile key
    A-->>B: Instance-signed profile certificate
    B->>B: Validate both signatures, nonce and policy
    B->>B: Store interaction and notify publication owner
    B-->>A: Interaction result or error
    A-->>Alice: Display result
```

Alice does not need an account or passkey on B. Her home server derives the author profile URL and name from her local authenticated identity; it does not accept a browser-supplied arbitrary author as the identity of a signed interaction. Passkeys, session cookies, session secrets and OAuth credentials are not forwarded to B by the federation request. The signed request contains public author information and the interaction itself.

On the receiving server, the publication must exist locally. The receiving server is authoritative for the interaction and its policy. The origin of the author profile must equal the signing issuer's origin, and the intended audience must equal the publication origin.

## 3. Instance identity and keys

Each server generates an Ed25519 key pair on demand and persists it in:

```text
<ROOT>/shared/comment-federation-key.json
```

The implementation creates the directory with mode 0700 and the key file with mode 0600. The private key is exported as PKCS#8 PEM and the public key as SPKI PEM. Keep this file private and on persistent storage; it is not a browser key or a per-user passkey.

Public key discovery:

```http
GET /.well-known/ownsfera.json
```

Illustrative response (placeholder key, not usable cryptographic material):

```json
{
  "version": 1,
  "profileKeys": true,
  "origin": "https://a.example",
  "publicKey": "-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----\n"
}
```

The receiving server fetches the key from the issuer's HTTPS origin. It checks the declared origin, version and bounded key length, and requires an Ed25519 key when verifying a signature. Successfully retrieved discovery keys are cached in a bounded in-memory cache with a five-minute TTL. For its own origin, the server uses its local public key.

The discovery endpoint uses the ownsfera name. The previous discovery URL is no longer served or queried; upgrade all federating instances together. The discovery response schema, signing keys and signature verification are unchanged.

### Per-profile keys (hybrid extension)

Each active profile has an independent Ed25519 key pair, initialized on first authenticated key-settings access or first signed remote interaction. The instance key remains the trust anchor. Profile keys are stored in the private SQLite database (record kind `federation-profile-key`); the private key is never returned by settings APIs or public discovery. The key ID is the lowercase SHA-256 digest of the DER-encoded SPKI public key.

The current profile certificate is available at `GET /social/u/<40-hex-id>/federation-key.json`. It returns `{certificate, signature}`, where the certificate contains `version: 1`, `issuer`, `profile`, `keyId`, `publicKey` (SPKI PEM) and `createdAt` (Unix milliseconds). The certificate is signed by the instance private key over UTF-8 JSON.stringify(certificate). The endpoint only serves existing keys; it never creates keys for arbitrary requested profile IDs.

New senders sign the same intent twice: the existing instance signature and a profile signature. The signed intent additionally contains `profileKeyId`; the envelope additionally contains `profileSignature`. The receiver verifies the instance signature, retrieves the current certificate directly from the author's origin, validates its signature, issuer, profile and fingerprint, and verifies the profile signature. Profile certificates are not cached by the receiver, so rotating a key invalidates old-key writes on upgraded peers immediately once the new key is served (a request already being verified can finish). Previously stored comments and reactions are not deleted.

Compatibility: the discovery document retains version 1 and advertises `profileKeys: true`. Old receivers can verify the existing instance signature and ignore extra fields. Upgraded receivers accept instance-only envelopes from legacy issuers that do not advertise profile keys; if either profile field is present or the issuer advertises profile keys, both signatures are required. No fallback is attempted after a failed profile verification. Cached legacy capability information can remain stale for up to five minutes. Legacy receivers cannot enforce per-profile rotation. This is a staged compatibility mechanism, not a way to remove trust in the issuer.

### Key rotation

- **Settings → Federation security:** view the current profile's fingerprint and creation date; confirm rotation to replace that profile's key pair.
- **System:** an unrestricted instance administrator can confirm rotation of all known profile signing keys. The server checks authorization independently of the UI; the operation updates keys atomically in SQLite.
- APIs: authenticated `GET /api/social/federation/key` returns the active profile fingerprint and timestamp, `POST /api/social/federation/key` rotates that profile, and administrator-only `POST /api/social/federation/rotate-all` returns a count. State-changing requests use the existing session and origin checks and are rate-limited.
- Rotation does not change the instance key, user passkeys, profile URL, existing content or social interactions. A new signed request must use the current profile key. Previously signed but undelivered requests may need to be recreated.

## 4. Wire protocol

### Endpoints

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/.well-known/ownsfera.json` | GET | Instance public key discovery |
| `/social/u/<40-hex-id>/post/<uuid>/comments` | GET | Public comments and effective policy |
| Same comments endpoint | POST | Signed comment add/delete, or explicitly anonymous operations where permitted |
| `/social/u/<40-hex-id>/post/<uuid>/reactions` | GET | Public reaction counts and disabled state |
| Same reactions endpoint | POST | Signed reaction set/remove |

The authenticated local app uses `/api/social/comments` and `/api/social/reactions` as its home-server interface. Remote writes are JSON POST requests with an envelope. Canonical publication URLs contain no query, fragment or credentials and have no trailing slash; author profile URLs have a trailing slash. Remote transport requires public HTTPS.

### Signed envelope

Example comment request (illustrative identifiers, timestamp and signature; generate fresh values and a real signature for actual requests):

```json
{
  "intent": {
    "issuer": "https://a.example",
    "audience": "https://b.example",
    "post": "https://b.example/social/u/2222222222222222222222222222222222222222/post/6c93a967-4f60-4f3d-b8c9-0be5b31f8f6c",
    "author": {
      "profile": "https://a.example/social/u/1111111111111111111111111111111111111111/",
      "name": "Alice"
    },
    "operation": "add",
    "text": "Great post!",
    "comment": "",
    "issued": 1780000000000,
    "nonce": "d0cfc6d7-3568-4a43-92a1-9c303fe58f42",
    "profileKeyId": "<64 lowercase hex characters>"
  },
  "signature": "<base64url instance Ed25519 signature>",
  "profileSignature": "<base64url profile Ed25519 signature>"
}
```

The current implementation signs the UTF-8 bytes of JavaScript `JSON.stringify(intent)` using Ed25519, and encodes the signature as base64url. Verification uses the same serialization of the received intent. This is **not** JSON Canonicalization Scheme (RFC 8785), an HTTP Message Signature, or a JWT. Preserve the serialized intent's property order and values; do not reformat the object into a different property order between signing and verification. The signature is over the intent, not the entire HTTP request.

| Field | Meaning and validation |
| --- | --- |
| issuer | Canonical origin of the sending instance |
| audience | Exact origin of the target publication |
| post | Exact canonical publication URL |
| author | Profile URL belonging to issuer, nonblank name of at most 100 characters; optional avatar field |
| operation | add or delete |
| text | Nonblank text of up to 2,000 characters for add; empty for delete |
| comment | Empty for add; target comment ID for delete |
| issued | Integer Unix timestamp in milliseconds, within ±120 seconds of receiver time |
| nonce | Fresh UUID generated for each intent; receiver validates a 36-character hex/hyphen format |
| profileKeyId | SHA-256 fingerprint of the current profile key (hybrid extension) |
| signature | Base64url-encoded Ed25519 signature, verified with issuer public key |
| profileSignature | Base64url Ed25519 signature over the same intent, verified against the current certified profile key |

For a comment deletion use `operation: "delete"`, empty text and the stored comment ID. The publication owner or the original authenticated author may delete a comment; anonymous comments can be deleted using their deletion token.

For reactions, reuse the same envelope with `operation: "add"`, empty `comment`, and the reserved text prefix `ownsfera-reaction:` followed by one of:

- `Like`, ❤️, 😂, 😮, 😢, 😡
- `remove` to remove the actor's current reaction

The comments endpoint rejects the reserved reaction prefix. Reactions are unique per publication and actor profile URL. Replacing a reaction changes that actor's existing reaction, rather than adding another one.

## 5. Receiving-server checks

A valid signature is necessary for an authenticated remote write, but not sufficient on its own.

| Control | Current behavior |
| --- | --- |
| Target binding | Signed audience and post must match the receiving publication |
| Author binding | Profile URL must belong to issuer origin |
| Signature | Ed25519 instance signature, plus current certified profile signature for hybrid issuers |
| Freshness | Absolute clock difference no greater than 120 seconds |
| Replay protection | Issuer + nonce hashed and recorded; old entries pruned after 240 seconds |
| Comment replay scope | Per-publication ledger, with serialized mutations |
| Reaction replay scope | SQLite nonce table, updated transactionally |
| Publication existence | Receiver verifies the local publication before applying changes |
| Comment policy | Global and per-publication restrictions combined; either can disable comments or block anonymous adds |
| Reaction policy | Global or per-publication disable applies to setting a reaction; removal remains available |
| Deletion authorization | Publication owner, original authenticated comment author, or valid anonymous deletion token |
| Resource limits | Bounded response sizes, queues, request timeouts, comment lengths and comment counts |

Rate limits in the current implementation include 60 signed verification attempts per issuer per minute (shared by comments and reactions), 12 comment requests per author per minute, 40 reaction writes per author per minute and 120 public requests per socket address per minute for each interaction endpoint category. Anonymous comment requests have a separate address limit. Comments are limited to 500 stored entries per publication. These are application-level limits, not comprehensive DDoS protection; socket-address limits may aggregate clients behind a reverse proxy.

Nonce records prevent ordinary replay of accepted signed writes within the freshness window. They are not a durable delivery receipt or a general exactly-once protocol. For comments and reactions, the sender performs synchronous remote calls without a persistent retry queue. Direct messages use a separate durable outbox and worker, described in [MESSAGING.md](MESSAGING.md).

## 6. Outbound network protections

Federation uses the shared `safeHttp` transport with additional restrictions:

- HTTPS only, default port 443, no embedded credentials or URL fragment.
- No redirects for federation requests, including key discovery.
- Public IPv4 DNS resolution; private, loopback, link-local and other explicitly disallowed ranges are rejected. IPv6-only hosts fail closed.
- The connection uses the validated IPv4 address rather than performing a second DNS lookup, reducing DNS-rebinding risk.
- A 10-second request deadline, response limit of 512,000 bytes and bounded concurrency (four active federation jobs, queue bound 24).
- Non-success HTTP responses and unsupported compressed response encodings are rejected.

These controls reduce server-side request forgery (SSRF) and resource-exhaustion risks. They do not replace network egress controls, reverse-proxy protection, patching or security testing.

Administrators can block remote instances using the comma-separated environment variable `SECONDWATCH_BLOCKED_INSTANCES`, matching an origin or hostname. It is consulted on signed incoming requests and federation outbound requests. Example:

```sh
SECONDWATCH_BLOCKED_INSTANCES=https://abusive.example,spam.example
```

This is not a claim that every ordinary RSS read is blocked by that variable, or that a block automatically deletes historical interactions.

## 7. Anonymous comments and public reads

Public comment and reaction reads do not require a local session. Authenticated reaction writes require a signed envelope on the public federation endpoint.

Comments additionally support a separate unsigned anonymous flow when the receiving publication's policy permits it. Anonymous comments have no authenticated author. The server issues a random deletion token and stores its SHA-256 hash, not the plaintext token. The token must be kept secret by the commenter. It is not an identity credential and must not be used to represent a registered user.

Public comments may be disabled entirely or restricted to authenticated authors through the effective comment policy. CORS on the comments endpoint is intentionally permissive for public access; it does not bypass signature verification or comment policy.

## 8. Trust model and limitations

This is **hybrid instance and profile authentication**, not end-to-end user signing. The receiving instance trusts the sending instance to correctly authenticate its users, certify the profile keys and protect both levels of private keys. Per-profile keys improve isolation and rotation granularity, but the instance can still impersonate its own users.

- A valid signature proves control of the private key corresponding to the issuer's discovered key. It does not independently prove possession of a particular user's passkey or that the asserted user really exists.
- A dishonest or compromised server can create identities and sign requests for profiles under its own origin. It cannot normally sign as an unrelated honest origin without control of that origin's key or its trusted discovery infrastructure.
- Public keys are discovered through HTTPS and normal TLS trust; there is no central certificate authority specific to ownsfera, permanent key pinning, user-key verification, or protocol-level trust registry.
- Profile key IDs and manual individual/bulk rotation are implemented. Automatic instance key rotation, instance key IDs, revocation lists and signed instance-key transition are not implemented. Replacing the instance key may cause verification failures while peers cache the previous key.
- Feed metadata and display names are not cryptographic proof of identity. The full profile URL, including origin, is the actor identifier.
- HTTPS protects data in transit; comments, public profile metadata and reactions are not end-to-end encrypted and may be stored or displayed by the receiving server.
- This is not a complete abuse-prevention system or a formally audited protocol. Rate limits and policies reduce risk but do not prevent all spam, impersonation within a malicious instance, or denial of service.

## 9. Deployment and verification checklist

For an independently hosted instance:

1. Set a stable public HTTPS `PUBLIC_URL` and configure local authentication and a strong session secret as described in the README.
2. Keep the persistent volume, database and instance private key protected and backed up. Never publish the key file or session secrets.
3. Ensure reliable clock synchronization, valid TLS certificates, public IPv4 DNS and HTTPS reachability between the two instances.
4. Verify that each instance's discovery document returns its own canonical origin and public key.
5. Sign into A, subscribe to a public profile on B, and send a comment and reaction from A. Verify B displays the correct remote author and records an interaction notification where supported.
6. Verify comment deletion, reaction replacement/removal, disabled interaction policies and rejection of anonymous comments when blocked.
7. Rotate a profile key; verify the fingerprint changes, other profiles remain unchanged, old profile certificates fail on upgraded receivers and the new signature works. Check that non-administrators cannot rotate all keys.
8. In a controlled test environment, check rejection of a modified signed payload, wrong audience, mismatched author origin, expired timestamp, repeated nonce, blocked issuer and disallowed outbound network target.
9. Verify that following/unfollowing the remote profile does not create a remote social-graph entry.

The checklist is a recommended validation procedure, not a statement that all combinations have already been tested. There is no automatic delivery guarantee when a remote instance is unreachable.

## 10. Demo mode

When `DEMO_MODE=true`, the instance accepts incoming signed comments and reactions on active demo publications, subject to the same signature, replay, policy and rate-limit checks as ordinary instances. Local demo authors must still have an active temporary account. Anonymous public comment writes and outgoing remote interaction writes are disabled. Demo accounts cannot use profile-key settings or bulk key rotation. Public feed reads remain available while the account is active; interaction data belonging to expired publications is removed during demo cleanup. These restrictions do not apply to ordinary installations with demo mode disabled.

## 11. Implementation references

- [Profile keys, certificates, fingerprints and rotation](../src/profile-federation.ts)
- [Instance keys, signed envelopes, comment ledger and rate limits](../src/comment-federation.ts)
- [Public endpoints, home-server API, feed subscriptions and profile relationships](../src/social.ts)
- [Reactions, replay protection and notifications](../src/interactions.ts)
- [Comment and reaction policy](../src/comment-policy.ts)
- [Outbound network validation and transport](../src/safe-http.ts)
- [Social integration and public feeds](social-integration.md)
- [Account configuration and deployment](../README.md)

When changing federation behavior, update this document alongside the implementation and retain backward compatibility with existing deployed instances where possible.
