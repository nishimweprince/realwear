# Reusable Phase 3 design and implementation prompt

> Historical prompt: the current person-first consultation and invitation model supersedes the contact-invitation instructions below. See [person-first-consultation-architecture.md](./person-first-consultation-architecture.md).

```text
Implement Phase 3 of the FIELDLINE Virtual Consultation Platform: RealWear headset endpoints and observer-controlled camera. Treat docs/phase-3-architecture.md and docs/phase-3-design-note.md as the source of truth, with consultation-platform-spec.md Sections 18-19 behind them, and build working software rather than mockups. Read all three documents completely before writing code, and follow the design note's revised Pass 2 direction exactly.

Scope Phase 3 to: device provisioning and pairing, device credentials and revocation, presence and heartbeats, contact/device/group call targets, device participants and rings, device-initiated calls, and remote camera control with server-issued grants. Keep every Phase 1 and Phase 2 workflow intact and passing. Do not weaken tenant scoping, do not move media through the API, and do not add a durable file store beside Cloudinary.

Build the backend in the existing apps/api NestJS workspace:
- A device-gateway module inside the API process terminating authenticated device WebSockets, fanning ring and custody events through the existing Redis instance. It never writes participation; the LiveKit webhook stays authoritative.
- Device authentication as a separate principal: hashed single-use provisioning codes with expiry and an attempt ceiling, hashed long-lived credentials, short-lived device access tokens carrying aud=device and sub=device:{deviceId}, and a device guard that rejects user tokens while the user guard rejects device tokens.
- Presence derived from live gateway sessions plus heartbeats, with lastSeenAt written at a bounded interval, a staleness sweep in the existing jobs service, and presence rebuilt from live sessions on boot.
- A polymorphic CallInvitation: nullable invitedUserId plus invitedDeviceId and invitedContactId, a check constraint requiring exactly one target, and three partial unique indexes replacing the current [callId, invitedUserId] index. Expand group targets into concrete invitations at creation time and record the group only as call context.
- Media identity extended from user:{id} to device:{id} by replacing the identity parser in calls.service.ts with a principal parser returning a discriminated type, updating every call site that assumes a user.
- Control grants as the authorization record: one open grant per device, granted by the wearer only, time-boxed, revocable, closed by revoke, leave, host end, or call end. The data channel carries {v, grantId, seq, action, args} instructions that the device validates against the grant id, a monotonic sequence, and the granted action set. Remote capture reuses the Phase 2 screenshot endpoints unchanged.
- Four permission keys added to PERMISSION_CATALOG (call.control, device.provision, device.revoke, device.call) with starter-role updates, plus a migration following PermissionCatalogExpansion1787284000000: insert the rows, then grant each key to every non-deleted role already holding the permission it derives from.
- Audit events for provisioning, pairing, rotation, revocation, grant, revoke, lapse, and every executed control action. Never log or return codes, credentials, or tokens.

Build the portal in the existing apps/web workspace, extending Phase 2 components instead of duplicating them:
- Provisioning UI on the devices page: issue a code shown once with a live expiry countdown, revoke before use, and unpair with its consequence stated before confirmation.
- A presence column reading Online, Offline, Unprovisioned, or Last seen {time}, never using color alone.
- Contacts, groups, and devices as start-consultation target categories, replacing the "Device connectivity arrives in Phase 3" panel. Show the concrete expansion of a group before creating the call, and keep offline targets selectable but labelled with their last-seen time.
- The control custody strip as the signature element: a segment of the existing Phase 2 evidence rail naming the controlled device, the holder, the granted actions, and the time remaining. The control panel docks into the evidence column and is disabled with a stated reason when custody is not held. Request, granted, active, revoked, and lapsed are five distinct states with distinct copy.

Deliver the headset client as a native Android app using the LiveKit Android SDK, voice-first per the design note: deep bay as the only background, 22px body and 28px command minimums, every command visible as a literal utterance in quotation marks, no touch targets, no motion, and a persistent custody line. Cover code entry, ring with hands-free accept/decline, the active room, grant and revoke by voice, on-device confirmation of every remote zoom, torch, and capture, and device-initiated calls. If a full Android build is out of reach in this environment, implement and test the complete device-facing API and gateway protocol first, ship a conformance harness that exercises it exactly as the headset would, and say plainly what remains.

Add DEVICE_PROVISIONING_CODE_TTL_SECONDS, DEVICE_ACCESS_TTL_SECONDS, DEVICE_HEARTBEAT_INTERVAL_SECONDS, DEVICE_OFFLINE_AFTER_SECONDS, and CONTROL_GRANT_TTL_SECONDS to the environment schema and .env.example with the documented defaults, and add the Caddy device-gateway route. Add no new Compose services.

Finish the whole vertical slice. Write migrations, extend the seed with a paired demo headset, and run formatting, linting, type-checking, production builds, API unit and integration tests, web component tests, and Playwright coverage of pairing, calling a device, and a full control grant lifecycle. Work through the smoke and recovery checklist at the end of docs/phase-3-architecture.md, then report honestly on anything still missing.
```
