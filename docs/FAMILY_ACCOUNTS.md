# Family accounts — approved design

Status: integrated in the family feature branch; real-device E2E validation remains.

## Entities
- Instance administrator: the first verified account on a fresh instance; only this identity can authorize new people. Existing installations with exactly one persisted principal automatically assign that principal; ambiguous legacy installations with multiple principals and no administrator preserve existing access but cannot authorize new principals. Never use login order.
- Principal: independently authenticated person with their own passkeys and revocable browser sessions.
- Profile: existing account ID or new random ID owned by a principal. Each has independent search subscriptions, private feed settings/read state, publishing identity and public feed. A principal may switch between their profiles without reauthenticating.
- Family: voluntarily created membership group. An administrator manages membership metadata, not other adults' content. Adult can leave without losing profile or credentials. Minor is a role only; parental controls are a later feature.

## Required integration before activation
1. Persist the registry atomically in the existing volume; establish the instance administrator without guessing from login order or replacing legacy accounts. Bootstrap must serialize concurrent first registrations. Block unapproved signup at both options and verification after ownership established; preserve existing legacy recovery.
2. Keep the principal ID in signed cookies and revocation records. Resolve active profile server-side on every private request. Use a profile-specific request guard so another browser tab with an old profile cannot accidentally publish as the new active profile. Separate authentication routes (passkeys/devices/logout) from data routes. Never trust a client-supplied profile ID without authorization.
3. Reuse device pairing with one-time authorization for a new principal and scoped profiles; do not allow an existing synced key from a different principal to become that person's credential. Separate shared personal profiles from independent adult credentials.
4. UI: family creation, account invitation and QR approval, profile switcher, roles, adult leave. Keep family metadata private. Add localized strings and Help.
5. Tests: concurrent bootstrap, invitation replay, unauthorized profile switching, cross-profile write/read isolation, account switching in multiple tabs, revocation, legacy migration and smoke tests. Real devices must be tested before treating enrollment as production ready.

Migration and authentication changes preserve existing account IDs and credentials. No parental controls or new public visibility rules are implemented.

## First integration
Registry persists in shared/families.json. Existing identities are preserved; public standalone signup is closed on an existing installation. There is no setup token or manual claim endpoint. In the unexpected case of multiple existing principals without an administrator, existing accounts remain accessible but new account authorization is disabled. Fresh installations assign the first verified standalone account. Family member enrollment uses the existing QR device flow, selecting a pending new member. Profile selection uses an authorized request header and full reload, so stale tabs remain bound to their own profile. Native browser share target and direct authenticated image routes still need profile-aware handling; scoped passkeys within one principal and real-device validation are not complete.

## Credential scope and routing
New paired credentials can be restricted to selected profiles of the same principal; the scope is bound into WebAuthn registration and signed sessions. Restricted sessions cannot manage devices/family or escalate permissions. Existing keys retain full access to their own profiles. Private image URLs include validated profile selection. New family member credentials remain independent. Native share target defaults to the primary (or first allowed) profile; shares are drafts, not automatic publications. A sole existing principal becomes instance administrator automatically; family creation remains explicit.

## Initial credential choice
When creating a new independent family member, the instance/family administrator chooses Passkey (default, including existing pending invitations) or Access Key when enabled. The choice can be edited only while the invitation is pending and no credential is persisted. Changing it invalidates previous QR grants and requires a new approval. The choice is bound to the pending principal and QR approval; the new member completes enrollment on their own device within five minutes. Access Key registration generates a digest-only draft, shows the key only to the new member, and requires them to confirm saving it. The administrator never receives the key. An already activated principal cannot use an invitation to add an Access Key. Access Key accounts may later add passkeys through Devices.

If persistence is interrupted after the key is stored but before the member is activated, the pending account cannot sign in. A new approved QR can resume only by proving the original saved key; the administrator cannot retrieve or replace it.

## Family Security Management
The recovery controls appear as the final card in Family and Profiles (only for eligible unrestricted accounts). Personal access-key replacement and new device QR approvals remain in Devices. Family recovery defaults on for Access Key accounts; members can disable or re-enable it with fresh proof. The server enforces the persisted preference and manager authorization eligibility.

Family and Profiles provides its own `Scan new family member QR Code` action. It accepts a QR from the same instance and only targets pending family members; authorization requires the same fresh proof as Devices. Devices continues to support personal pairing. The new device page uses the selected locale for both static and dynamic messages.

Family and Profiles collapses the creation forms and edits the display name and birth date of owned additional profiles or administrator-managed family members with fresh proof. A pending member's enrollment method can change only before any credential is registered; stale QR grants are invalidated while holding the completion lock. Already active accounts keep their existing credentials and login username. The final Family Security Management card contains the new-family QR scanner first, followed by eligible recovery controls.
