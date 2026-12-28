# Privacy, trusted circles and privacy stickers

## Choose who sees a publication

Open the post or story editor, expand **More**, then choose **Audience**:
- **Public**: the regular public feeds and public page.
- **Only me**: visible only to the author.
- **Trusted circles**: select one or several circles. Overlapping memberships do not duplicate a publication.

Choose **Edit circles** from Audience to create, rename or delete up to three custom circles and manage their members. Members must already follow the profile; arbitrary profile URLs cannot be added. Local followers and followers on compatible ownsfera instances are supported. Use the visibility control on your own post to change its audience.

Stories appear in the story strip for 48 hours; older personal stories remain in My profile.

## Reveal a photo only to a chosen circle

In the photo editor for a post, or in the story editor, select the 🫣 privacy sticker. Choose one trusted circle for that photo. Move and resize the sticker until it covers the entire detail you want to conceal. Masks on that photo use the same reveal circle. Different photos in a post can use different reveal circles.

The masked and unmasked versions are separate media representations. The masked version is rendered with the opaque sticker baked into the image; it is not a removable browser overlay. The unmasked version is kept private. The author and authorized members of the selected circle can see it; other viewers who may access the publication get the masked version. The sticker never overrides the publication's own audience restrictions. It is not a face detector: check placement before publishing.

## Static feeds and federation

Existing public feeds do not contain circle-only publications or unmasked private media. Private feeds and manifests are generated at update time, not on request. The server checks authorization before serving private static artifacts (including HTML and media); private data must not be exposed through an unauthenticated static directory or shared public cache.

Compatible ownsfera servers authenticate federated private requests using Ed25519 HTTP Message Signatures (RFC 9421). Authorized feeds are synchronized and combined with public feeds using the canonical publication identity. Membership changes and visibility changes update authorization and synchronization. A removed member must not continue to receive newly requested private content, unless another authorized circle still grants access.

Use HTTPS on every participating instance. See [Federation](FEDERATION.md) for the federation model.

## What this does not protect against

- Access control is not end-to-end encryption. The hosting server and authorized recipient servers must be trusted.
- Revocation cannot retract screenshots, downloads, backups, previously public content or copies made outside the service. Synchronization may be delayed when remote servers are offline.
- The sticker obscures only the area it covers; other visual details can still identify a person or location.
- Do not use ordinary editable text or emoji overlays as a substitute for the privacy sticker.
