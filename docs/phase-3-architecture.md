# Phase 3 device and remote control architecture

> Historical note: Phase 3 introduced polymorphic contact invitations. The current person-first resolver supersedes that call-target section: new calls use logical `CallInvitee` rows and authenticated user/device delivery routes, never bare contact invitations. See [person-first-consultation-architecture.md](./person-first-consultation-architecture.md).

Phase 3 introduces a second class of authenticated principal. Until now every request came from a user session; a headset is an unattended device that must authenticate, report presence, ring, join, and accept camera instructions without a person signing in. LiveKit remains the SFU, Cloudinary remains the only durable asset store, and the API still carries no media. Nothing in the tenant model changes: a device belongs to a contact, a contact belongs to an organization, and every new row carries `organizationId`.

## Runtime boundary

```text
Browser ── HTTPS ──> Caddy ──> React web
   │                    ├─────> NestJS API ──> PostgreSQL
   │                    ├─ WSS ─> device gateway ──> Redis pub/sub
   │                    └─ WS ─> LiveKit ─────> Redis
   └──── WebRTC media ─────────> LiveKit / Coturn

Headset ── WSS device token ──> Caddy ──> device gateway
   ├──── WebRTC media ────────> LiveKit / Coturn
   └──── control channel <───── observer, carrying a server-issued grant

LiveKit ── signed raw webhook ─> API   (still the authority on participation)
```

The device gateway is a new module inside the existing API process, not a new service. It terminates authenticated device WebSockets, publishes ring and custody events through the Redis instance Egress already requires, and writes nothing the LiveKit webhook is responsible for.

## Device identity and provisioning

Devices do not hold user credentials and never receive a user JWT.

1. An operator with `device.provision` requests a provisioning code for an existing `Device` row. The API returns a short numeric code once and stores only its Argon2 hash, an expiry (`DEVICE_PROVISIONING_CODE_TTL_SECONDS`, default 900), and an attempt counter.
2. The headset exchanges the code for a device credential. The exchange is single-use, rate-limited per device and per organization, and burns the code on a fixed attempt ceiling.
3. The credential is a long-lived refresh secret stored hashed in `device_credentials`, exchanged for short-lived device access tokens (`DEVICE_ACCESS_TTL_SECONDS`, default 900). Device tokens are signed with a dedicated secret and carry `aud: device`, `sub: device:{deviceId}`, and `organizationId`; the user JWT guard rejects them and the device guard rejects user tokens.
4. Revocation is immediate and total. Unpairing, deleting the device, or suspending the organization deletes the credential row, drops the gateway session, and returns the device to `unprovisioned`.

Provisioning, rotation, and revocation each append an audit event. Codes and credentials never appear in logs, list responses, or the device detail payload.

## Presence and heartbeats

Presence is derived from server-held state, never from a client claim.

- A device is `online` while it holds an authenticated gateway session and has sent a heartbeat within `DEVICE_OFFLINE_AFTER_SECONDS` (default 90, at a `DEVICE_HEARTBEAT_INTERVAL_SECONDS` cadence of 30).
- `lastSeenAt` is written at a bounded interval rather than on every heartbeat, so a fleet of headsets cannot turn presence into a write storm.
- A sweep in the existing jobs service marks sessions stale, sets `offline`, and closes orphaned gateway entries after a restart. Presence is recomputed on boot from live sessions only.
- `appVersion` is reported at session start and stored as an operational fact; it is never used for authorization.

## Device-targeted calls and invitations

`CallInvitation` today requires `invitedUserId` and enforces `@Index(['callId', 'invitedUserId'], { unique: true })`. Phase 3 migrates it to a polymorphic target:

- `invitedUserId` becomes nullable, and `invitedDeviceId` and `invitedContactId` are added, each nullable with its own foreign key.
- A check constraint requires exactly one target column to be set, and the single unique index becomes three partial unique indexes, one per target type.
- Group targets are expanded at creation time into concrete device and contact invitations. The group is recorded in the call's context for history; it is never stored as a live reference, so later membership edits cannot change who was invited.

Invitation expiry, the `ringing → failed` path when no invitee remains, and the 15-minute `CALL_INVITATION_TTL_SECONDS` default all apply to device invitations unchanged. A ring is delivered over the gateway; if the device is offline at creation, the invitation is still recorded and expires normally.

## Device participants and join

The media identity convention extends from `user:{id}` to `device:{id}`. The identity parser in `calls.service.ts` becomes a principal parser returning a discriminated `{ type, id }` rather than a user id, and every call site that assumes a user updates with it.

On a verified `participant_joined` webhook the API writes a `CallParticipant` with `participantType: device`, `deviceId`, and the owning `contactId` denormalized for history. The LiveKit webhook remains the sole authority on joins, leaves, and duration, exactly as in Phase 2 — the gateway never writes participation. Device grants stay room-scoped, identity-scoped, publish/subscribe only, and short-lived.

## Device-initiated calls

An outbound call from the headset posts a required immutable agenda to a device-authenticated endpoint and runs the same service path as a portal call: organization scope, active-target validation, room creation before `ringing`, and compensation to `failed` when provider setup fails. The native voice flow selects a target and then one of the managed compile-time quick agendas; waiting and ringing screens lead with the full agenda. Device ring events carry both agenda and caller display name. The device's capability set — stored on the credential, not inferred — determines whether it may initiate at all, and a device can never enable capture on a call it starts. Recording mode falls back to the organization default and is subject to the same consent rule as `call.record`.

## Remote camera control

The data channel carries instructions; it does not carry authority.

1. An observer with `call.control` requests control of a device participant. The API checks tenancy, that both are active participants of the same live call, and that no other grant is open for that device.
2. The wearer accepts. The API writes a `control_grants` row — call, device, holder, granted actions, `CONTROL_GRANT_TTL_SECONDS` expiry (default 600) — and pushes the grant id to both parties. One holder per device at a time; a new grant requires the previous one to be released or lapsed.
3. Control messages travel over a LiveKit data channel on a `control` topic as `{ v, grantId, seq, action, args }`. The headset accepts a message only when the grant id matches, the sequence is monotonic, and the action is inside the granted set. Out-of-order and replayed frames are dropped.
4. `zoom` and `torch` are bounded and clamped on the device; unsupported hardware answers with a stated capability response rather than silence.
5. `capture` does not invent a path. It triggers the Phase 2 screenshot endpoints, so signed upload parameters, response verification, and finalization idempotency are unchanged, and the resulting asset records the wearer's device as the capture source and the observer as the requester.

Grant, revoke, lapse, and every executed action append audit events. Revocation by the wearer, host end, participant leave, and call end all close open grants.

## Schema additions

| Table                       | Purpose                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| `device_provisioning_codes` | Hashed one-time code, expiry, attempt counter, issuing user                                   |
| `device_credentials`        | Hashed long-lived secret, capability set, rotation and revocation timestamps                  |
| `device_sessions`           | Gateway session, connected/last heartbeat timestamps, reported app version                    |
| `control_grants`            | Call, device, holder, granted actions, issued/expires/released timestamps                     |
| `call_invitations`          | Nullable `invitedUserId`, new `invitedDeviceId` and `invitedContactId`, one-target constraint |
| `call_participants`         | No change; `participantType: device` rows begin to be written                                 |

## Permission catalog additions

Four keys join `PERMISSION_CATALOG`: `call.control`, `device.provision`, `device.revoke`, and `device.call` for authorizing device-initiated sessions. The migration follows the pattern established by `PermissionCatalogExpansion1787284000000` — insert the rows, then grant each new key to every non-deleted role that already holds the permission it derives from (`call.control` from `call.join`, `device.provision` and `device.revoke` from `device.update`, `device.call` from `call.create`), so existing seeded and custom roles keep working. Starter roles gain them for OrgAdmin and Operator; Viewer gains none.

## Compose and deployment changes

No new containers. Caddy gains a `handle /device-gateway/*` route reverse-proxied to the API, and the WebSocket upgrade must survive it. Headsets on field networks reach LiveKit through the existing Coturn relay, so the TURN ports already opened in Phase 2 cover them; verify UDP reachability from the mobile networks the fleet actually uses, not only from the office LAN. The headset must trust the deployment's TLS chain, which rules out Caddy's internal CA for anything beyond a lab bench. The Android app is distributed through RealWear's own device management rather than a public store, and its build pins the API origin.

## Smoke and recovery checklist

- Issue a provisioning code, pair a headset, and confirm the code cannot be redeemed twice.
- Confirm presence flips to `online`, survives a brief network drop, and returns to `offline` after the heartbeat window rather than instantly.
- Call the device from the portal, answer by voice, and confirm PostgreSQL records a `device` participant with a distinct media SID and moves the call `ringing → active` on the webhook.
- Start a headset call by saying a target and quick agenda; confirm the recipient's FIFO queue and both ringing/waiting surfaces lead with that exact agenda.
- Request control, grant it from the headset, zoom, toggle torch, and trigger a capture; confirm the asset verifies through the Phase 2 path and the audit trail names both the wearer's device and the requesting observer.
- Revoke control by voice, then confirm a stale grant id is rejected by the headset.
- Let a grant lapse untouched and confirm both surfaces report it as a lapse, not a failure.
- Unpair the device and confirm the gateway session drops, the device token is rejected, and presence returns to `unprovisioned`.
- Restart the API and confirm presence is rebuilt from live sessions rather than trusted from the last known value.

Recovery follows the Phase 2 posture: gateway state is disposable and rebuilt on reconnect, credentials and grants live in PostgreSQL and are covered by the existing encrypted `pg_dump` schedule, and a lost or stolen headset is handled by revoking its credential, which requires no device cooperation.
