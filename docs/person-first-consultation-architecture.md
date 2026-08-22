# Person-first consultation architecture

## Decision

`User`, `Contact`, and `Device` remain separate because they answer different questions and have different security lifecycles:

- A **User** is an authenticated workspace principal. Credentials, sessions, roles, and permissions belong here.
- A **Contact** is the organization’s operational record for a real person. Groups, external references, phone/email, devices, and business metadata belong here. A contact may exist without portal access.
- A **Device** is an independently authenticated endpoint. Pairing, capability, presence, revocation, hardware profile, and device tokens belong here. It is not a user account.

The entities are connected, not collapsed. `Contact.linkedUserId` is an optional, tenant-scoped one-to-one identity bridge. Linking does not grant access and unlinking does not revoke a user. A device remains assigned to one contact in this incremental model, but assignment does not make the device the same authenticated principal as the linked user or another assigned device. All consultation code reads that ownership through the target resolver so a future time-bounded `DeviceAssignment` can replace it without changing call APIs.

## Consultation mapping

```text
selection (person/group/advanced device)
                    │
                    ▼
       server-owned target resolver
         │ identity dedupe + policy
         ▼
 CallInvitee (one logical person, snapshotted)
         │
         ├── CallInvitation → invitedUserId
         └── CallInvitation → invitedDeviceId
              delivery routes, never bare contacts
```

The web picker does not assemble joins across `/users`, `/contacts`, `/groups`, and `/devices`. `GET /calls/targets` returns a bounded, tenant-scoped projection with availability, route labels, and an explicit unavailable reason. `POST /calls/preview` expands groups, resolves identity links, rejects self and cross-tenant targets, deduplicates the same person reached through multiple selections, and returns the logical-invitee and route counts. `POST /calls` re-runs the same resolver in the transaction boundary; the preview is explanatory, not authorization.

Self-exclusion applies to the exact authenticated route, not the entire contact. A portal host excludes only their own `user:{id}` route, so a separately authenticated device assigned to their linked contact remains callable. A device host excludes only its own `device:{id}` route, so the linked portal account and other devices assigned to the same contact remain callable. Person and group selections filter the host route before invitation creation; if no route remains, the target reports `No other callable endpoint`. The contact still becomes one logical `CallInvitee`, and the first accepted delivery continues to supersede its sibling routes.

Callability is credential and policy based:

- A user route requires an active user holding `call.join` through an assigned role.
- A device route requires a non-unprovisioned device, a live credential, and the `call` capability. Offline is a delivery condition, not a missing identity, so provisioned offline devices remain callable and ring when their gateway reconnects within the invitation lifetime.
- `deviceCount` is presentation-only and is never readiness or call authorization evidence.

Direct devices are an advanced endpoint target. The ordinary workflow is person-first. Groups are saved collections of contacts, expanded to snapshotted logical invitees when a call is created; later membership or identity changes cannot rewrite call history.

## Invitation and participation lifecycle

`CallInvitee` is the per-call logical person record. `CallInvitation` is a delivery attempt to one authenticated user or device route. New calls never create a contact-only invitation; nullable `invitedContactId` remains solely for historical rows created by the Phase 3 model.

All routes may ring. The first accepted or joined route moves the logical invitee forward and marks sibling deliveries `superseded`. A decline only declines the logical invitee when no sibling route remains invited or accepted. Expiry, call cancellation, and provider setup failure close both invitees and outstanding deliveries. Call failure is based on unresolved logical invitees, not phantom contact rows.

Recipient consultation queues preserve this person-first model. They are FIFO projections over each user's actionable `CallInvitation` deliveries, not stored queue rows, and lead with the immutable call agenda. Caller identity is projected from the initiating user or the initiating device's assigned contact. Switching validates and joins the target before leaving the current client room; it never transfers ownership, rewrites invitees, or ends an otherwise active call. See [consultation-queues-architecture.md](./consultation-queues-architecture.md).

Only the host or a user delivery on that specific call may join. List and detail responses expose server-derived `joinability` (`canJoin`, `action`, `role`); the UI renders Join/Rejoin from that value, while `POST /calls/:id/join` independently enforces it. A global `call.join` permission alone never grants access to an unrelated room.

Verified media webhooks remain authoritative for attendance. `CallParticipant` stores display-name and endpoint-label snapshots at join time, so contact renames, device reassignment, unlinking, or deletion do not rewrite consultation history. `participant_connection_aborted` is recorded separately from a normal leave. Browser connection failures surface a debounced retry state, and the worker terminally fails stale recording jobs instead of leaving permanent pending assets.

## Readiness, lifecycle, and migration

Workspace readiness requires at least one callable remote target for some distinct active host. It is derived from the same resolver rules, not from raw contact or device counts.

- A contact with assigned devices cannot be deleted until those devices are reassigned or removed.
- Deleting or unlinking a contact does not delete its user account.
- Unpairing a device removes its call route immediately; historical invitations and attendance remain.
- The bridge has a partial unique index on `(organizationId, linkedUserId)` for non-deleted contacts.

After applying the entity schema, preview exact normalized-email links with:

```bash
npm run backfill:contact-user-links -w @realwear/api
```

The idempotent script skips existing links, missing emails, duplicate contact emails, duplicate user emails, and already-reserved users. After reviewing its tenant-by-tenant output, apply it explicitly:

```bash
npm run backfill:contact-user-links -w @realwear/api -- --apply
```

Manual linking in **Contacts** is the authority for every ambiguous case.
