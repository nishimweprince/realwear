# Virtual Consultation Platform, Technical Specification

**Status:** Draft v0.2 (v1 prototype scope; Cloudinary file architecture)
**Working title:** Consultation Platform (rename later)
**Author reference model:** Hippo Virtual Care + RealWear + Pexip

---

## 1. Purpose

A platform for real-time, multi-party virtual consultation. A person in a web portal connects to a remote device (initially a RealWear head-mounted headset) and exchanges low-latency audio and video. The system manages organizations, users, role-based access control, contacts, contact groups, and the devices tied to those contacts. Calls are logged with their participants, screenshots and optional full recordings are stored, and complete call history is retained.

Because the platform handles personally identifiable information (PII), the real-time media layer is an integration that is open-source and self-hostable. The control and media services are deployable on infrastructure the operator controls (an Azure VM for v1); Cloudinary is the explicit managed-service exception for file storage and delivery in v1.

## 2. Scope and non-goals

### In scope for v1 (prototype)

- Control plane: org onboarding, users, RBAC, contacts, contact groups, devices.
- Auth (email + password, JWT sessions).
- Call and asset data model, plus the media-plane integration (Phase 2).
- Multi-party consultation calls initiated from the web portal.
- Configurable capture: full-session recording OR on-demand screenshots.
- Participant logging and full call history.
- Basic audit logging.
- Self-hosted single-VM deployment (Azure).

### Explicit non-goals for v1

- Formal HIPAA / GDPR certification (design leaves room, but certification is out of scope).
- Native RealWear device app and Hippo-style remote camera control (later phase, specced in Phase 3).
- Platform-level administration: tenant provisioning and lifecycle governance (implemented in Phase 4). Cross-tenant support access remains deferred.
- Device-initiated (outbound-from-headset) calling. v1 is portal-initiated only.
- EHR / FHIR integration, billing, and SSO / OIDC federation.
- Horizontal scaling and multi-region media. v1 is single-host.

## 3. Architecture principles

1. **Separate the control plane from the media plane.** The NestJS backend never carries audio or video bytes. It creates rooms, mints access tokens, receives webhooks, and records metadata. Media rides a dedicated media server (SFU) plus TURN/STUN.
2. **The media provider is a swappable adapter.** All code depends on a `MediaProvider` interface, not on a concrete vendor. v1 targets self-hosted LiveKit. A Pexip adapter can be added later for enterprise deployments without touching business logic.
3. **Multi-tenant by row scoping.** Shared schema, every tenant-owned row carries `organizationId`, and access is enforced centrally so a query can never cross tenant boundaries by accident. Phase 4 adds a separate platform identity for organization metadata and lifecycle operations only; it does not create a path into tenant content.
4. **Files live in Cloudinary, not Postgres.** All uploaded or generated files in v1, including screenshots and recordings, use Cloudinary. Assets use the `authenticated` delivery type; Postgres stores Cloudinary identifiers and metadata, never file bytes, API secrets, upload signatures, or durable delivery URLs.
5. **History and audit are distinct.** Call history is a business record. The audit log is an append-only compliance record of who accessed what.
6. **Do not use database migrations.** TypeORM entity metadata is the schema source of truth. No migration directory, migration file, generator, runner, or revert workflow may be added in this or any future phase. Development and test may synchronize automatically; every shared or production deployment must preview the entity diff, back up PostgreSQL, and run the explicit schema-sync command once before the API and worker start. Runtime `synchronize` remains disabled in production.

### High-level architecture

```mermaid
flowchart TB
    subgraph Client["Clients (cloud-accessed)"]
        Web["Web Portal (React + Vite + shadcn/ui)"]
        Device["RealWear headset (Phase 3 native app)"]
    end

    subgraph Host["Self-hosted (Azure VM)"]
        RP["Reverse proxy + TLS (Caddy / nginx)"]
        API["NestJS API (control plane)"]
        DB[("PostgreSQL")]
        STAGE[("Encrypted recording staging volume")]
        INGEST["Asset ingestion worker"]
        subgraph Media["Media plane (Phase 2)"]
            SFU["LiveKit SFU"]
            TURN["coturn (STUN/TURN)"]
            EGRESS["LiveKit Egress (recording)"]
        end
    end

    subgraph Managed["Managed file service (v1)"]
        CLD[("Cloudinary: authenticated assets")]
    end

    Web -->|HTTPS REST| RP --> API
    API --> DB
    API -->|signed upload and delivery parameters| CLD
    Web -->|signed upload / signed delivery| CLD
    API -->|create room, mint token, webhooks| SFU
    Web -->|WebRTC media + token| SFU
    Device -.->|WebRTC media| SFU
    SFU <--> TURN
    EGRESS -->|temporary MP4| STAGE --> INGEST -->|chunked authenticated upload| CLD
    INGEST -->|asset metadata| API
```

## 4. Technology stack

### Backend (Phase 1)

- **NestJS** (modular, dependency-injected).
- **TypeORM** with **PostgreSQL**, using entity metadata plus the explicit `db:schema:log` and `db:schema:sync` deployment workflow defined above; migrations are prohibited.
- **@nestjs/config** for env config, **class-validator** / **class-transformer** for DTO validation.
- **@nestjs/jwt** + Passport for auth, **argon2** (or bcrypt) for password hashing.
- **@nestjs/swagger** for OpenAPI docs.
- **Pino** logging.
- **Cloudinary Node.js SDK** behind an `AssetProvider` interface. Only the backend holds `CLOUDINARY_API_SECRET`; browser uploads use short-lived server-generated signatures.

### Frontend (Phase 1)

- **React + Vite** (TypeScript).
- **shadcn/ui** component library, built on Radix + Tailwind, wrapped in a local reusable component layer.
- **react-hook-form** + **zod** (via `@hookform/resolvers`) for all forms.
- **@tanstack/react-table** wrapped in one reusable `DataTable` component (sorting, pagination, column visibility, server-side data).
- **@tanstack/react-query** for data fetching, caching, and mutation state.
- **react-router-dom** for routing, **axios** wrapper for the API client with auth interceptors.
- Light global state via **zustand** (auth/session, active tenant) rather than heavy state libraries.

### Media plane (Phase 2)

- **LiveKit** (self-hosted, MIT licensed) as the SFU, with client SDKs for web and Android.
- **coturn** for STUN/TURN (NAT traversal).
- **LiveKit Egress** for full-session recording to a mounted temporary volume, followed by worker ingestion into Cloudinary.

## 5. Phased roadmap

| Phase       | Theme                     | Delivers                                                                                                                                                                                                  |
| ----------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 1** | Control plane             | Backend + web portal: orgs, users, RBAC, contacts, groups, devices, auth, audit. Call/asset schema stubbed.                                                                                               |
| **Phase 2** | Communication             | Media adapter + LiveKit, multi-party calls, required agendas, derived recipient queues and client-scoped switching, participant logging via webhooks, screenshots, configurable recording, asset gallery. |
| **Phase 3** | RealWear + remote control | Native headset app, device pairing/provisioning, presence from devices, observer-controlled camera (zoom, flashlight, record).                                                                            |
| **Phase 4** | Platform administration   | Separate platform identity, MFA, tenant provisioning/suspension/deletion, operational aggregates, platform RBAC, and platform audit. No tenant-content access.                                            |

---

# PHASE 1: Control Plane

The goal of Phase 1 is a fully working admin/control panel with no media yet. Everything an operator needs to onboard an org and manage its people, contacts, groups, and devices.

## 6. Domain model

### 6.1 Entity overview (ERD)

```mermaid
erDiagram
    ORGANIZATION ||--o{ USER : has
    ORGANIZATION ||--o{ ROLE : defines
    ORGANIZATION ||--o{ CONTACT : owns
    ORGANIZATION ||--o{ CONTACT_GROUP : owns
    ROLE ||--o{ ROLE_PERMISSION : grants
    PERMISSION ||--o{ ROLE_PERMISSION : in
    USER ||--o{ USER_ROLE : assigned
    ROLE ||--o{ USER_ROLE : to
    CONTACT ||--o{ DEVICE : has
    CONTACT_GROUP ||--o{ CONTACT_GROUP_MEMBERSHIP : contains
    CONTACT ||--o{ CONTACT_GROUP_MEMBERSHIP : in
    ORGANIZATION ||--o{ CALL : hosts
    CALL ||--o{ CALL_PARTICIPANT : logs
    CALL ||--o{ CALL_ASSET : produces
    ORGANIZATION ||--o{ AUDIT_LOG : records
```

### 6.2 Entities and key fields

All entities share a base of `id` (uuid), `createdAt`, `updatedAt`, and a soft-delete `deletedAt`. All tenant-owned entities carry `organizationId`.

**Organization** (the tenant)

- `name`, `slug` (unique), `status` (`active` | `suspended`), `settings` (jsonb: default recording mode, retention days, timezone).

**User**

- `organizationId`, `email` (unique per org), `passwordHash`, `firstName`, `lastName`, `status` (`invited` | `active` | `disabled`), `lastLoginAt`.

**Permission** (global catalog, not tenant-scoped)

- `key` (e.g. `contact.create`), `description`, `resource`, `action`. Created and maintained by the idempotent seed.

**Role**

- `organizationId` (nullable for built-in system roles), `name`, `description`, `isSystem` (bool). System roles (`OrgAdmin`, `Operator`, `Viewer`) are seeded and cloneable per org.

**RolePermission** (join)

- `roleId`, `permissionId`. Unique composite.

**UserRole** (join)

- `userId`, `roleId`. Unique composite.

**Contact**

- `organizationId`, `displayName`, `email`, `phone`, `externalRef` (optional), `metadata` (jsonb), `linkedUserId` (optional). A contact is the logical person used for assignment, routing, deduplication, and history; it may or may not be linked to a platform user.

**ContactGroup**

- `organizationId`, `name`, `description`.

**ContactGroupMembership** (join)

- `contactGroupId`, `contactId`. Unique composite.

**Device**

- `contactId`, `organizationId` (denormalized for scoping), `label`, `type` (`realwear` | `web` | `mobile` | `other`), `identifier` (hardware/serial, unique per org), `status` (`unprovisioned` | `online` | `offline`), `lastSeenAt`, `appVersion`. Every device has an assigned person, but remains an independently authenticated endpoint with its own credentials, presence, and consultation identity. Pairing credentials land in Phase 3.

Consultation self-exclusion is exact-principal based. A portal host cannot invite their own user route but may call devices assigned to their linked contact. A device host cannot invite that exact device but may call the contact's linked portal account or another assigned device. Person and group selections remove the initiating route and remain callable when another route exists; all remaining routes still resolve to one logical person invitee.

**Call** (schema created in Phase 1, populated in Phase 2)

- `organizationId`, `initiatedByUserId`, `initiatedByDeviceId`, `agenda` (immutable trimmed plain text, 1–500 characters for all new calls; nullable only for legacy history), `mode` (`audio` | `video`), `recordingMode` (`off` | `screenshots` | `full`), `status` (`created` | `ringing` | `active` | `ended` | `failed`), `roomName` (media-plane room id), `startedAt`, `endedAt`, `endReason`.

**CallParticipant**

- `callId`, `participantType` (`user` | `device` | `contact`), `userId` / `deviceId` / `contactId` (nullable per type), `joinedAt`, `leftAt`, `role` (`host` | `participant` | `observer`).

**CallAsset**

- `callId`, `type` (`screenshot` | `recording`), `provider` (v1: `cloudinary`), `providerAssetId` (Cloudinary immutable `asset_id`), `publicId`, `resourceType` (`image` | `video` | `raw`), `deliveryType` (v1: `authenticated`), `version`, `format`, `contentType`, `sizeBytes`, `capturedByUserId`, `capturedAt`, `status` (`pending` | `ready` | `failed` | `deleted`), `metadata` (jsonb: width, height, duration, egress id, ingestion error). The file lives in Cloudinary; do not persist `secure_url` or a signature.
- `providerAssetId` is unique. `publicId` follows `organizations/{organizationId}/calls/{callId}/{assetId}` for operability, but the path is not an authorization boundary.

**AuditLog** (append-only)

- `organizationId`, `actorUserId`, `action`, `targetType`, `targetId`, `ip`, `userAgent`, `context` (jsonb), `createdAt`. No update or delete.

## 7. RBAC design

- **Permissions** are a fixed, seeded catalog keyed as `resource.action` (`user.read`, `user.create`, `role.assign`, `contact.delete`, `device.create`, `call.view`, `asset.download`, and so on).
- **Roles** bundle permissions and are org-scoped, except seeded system roles.
- Enforcement is a `@RequirePermissions('contact.create')` decorator read by a global **PermissionsGuard**, which resolves the caller's effective permission set (union across their assigned roles) and checks membership.
- Effective permissions are computed once per request and cached on the request context.

Suggested starter roles:

| Role     | Permissions summary                                                         |
| -------- | --------------------------------------------------------------------------- |
| OrgAdmin | Everything within the org, including role and user management.              |
| Operator | Manage contacts, groups, devices; initiate and view calls; download assets. |
| Viewer   | Read-only on contacts, groups, devices, call history.                       |

## 8. Multi-tenancy enforcement

- Every request resolves an **organization context** from the authenticated user (v1: a user belongs to exactly one org).
- A request-scoped `TenantContext` provider holds `organizationId`.
- A **TenantGuard** rejects any request whose target resource `organizationId` does not match the context.
- Repository access goes through a thin base repository (or a TypeORM subscriber) that auto-injects `organizationId` into `where` clauses and `insert` values, so cross-tenant leakage is structurally hard.
- There is deliberately no permission that reads across tenants. The Phase 4 platform plane queries organization lifecycle metadata and purpose-built non-content aggregates through its own services; it cannot populate tenant context or query tenant contacts, devices, consultations, assets, or tenant audit.

## 9. Backend module structure (NestJS)

```
src/
  common/            # base entity, guards, interceptors, decorators, pagination, filters
  config/            # env schema + config module
  auth/              # login, JWT, password reset, guards
  organizations/     # onboarding, org settings
  users/             # CRUD, invitations
  rbac/              # permissions catalog, roles, role-permission, user-role
  contacts/          # contacts CRUD
  contact-groups/    # groups + membership
  devices/           # device registry
  calls/             # entities + read APIs in P1; lifecycle in P2
  assets/            # asset metadata + AssetProvider; Cloudinary adapter in v1
  jobs/              # background jobs; recording ingestion and retention in P2
  audit/             # audit interceptor + query API
  health/            # liveness/readiness
  media/             # MediaProvider interface + adapters (P2)
  platform/          # platform identity, tenant lifecycle, operations, audit (P4)
```

Cross-cutting pieces:

- **Global exception filter** returning a consistent error envelope.
- **Validation pipe** (whitelist, transform).
- **Audit interceptor** that records mutating actions.
- **Pagination + filtering helper** shared by all list endpoints (page, pageSize, sort, filter), matching the frontend TanStack Table server model.
- **`AssetProvider` interface** with Cloudinary as the only v1 adapter: create signed upload parameters, verify upload results/webhooks, generate authorized signed delivery URLs, ingest a server-side stream, and delete an asset. This keeps file workflows testable without leaking provider details into domain modules.

## 10. API surface (Phase 1)

REST, JSON, versioned under `/api/v1`. All list endpoints support `?page&pageSize&sort&search&filter`.

**Auth**

- `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`.

**Organizations**

- `POST /organizations` (onboard), `GET /organizations/current`, `PATCH /organizations/current`.
- `POST /organizations` was an unauthenticated prototype affordance in Phases 1-3. Phase 4 removes it: every organization is provisioned by an authorized platform user through `POST /platform/tenants`.

**Users**

- `GET /users`, `POST /users` (invite), `GET /users/:id`, `PATCH /users/:id`, `DELETE /users/:id`.

**RBAC**

- `GET /permissions`, `GET /roles`, `POST /roles`, `PATCH /roles/:id`, `DELETE /roles/:id`,
- `PUT /roles/:id/permissions` (set role permissions), `PUT /users/:id/roles` (assign user roles).

**Contacts**

- `GET /contacts`, `POST /contacts`, `GET /contacts/:id`, `PATCH /contacts/:id`, `DELETE /contacts/:id`.

**Contact groups**

- `GET /contact-groups`, `POST /contact-groups`, `PATCH /contact-groups/:id`, `DELETE /contact-groups/:id`,
- `PUT /contact-groups/:id/members` (set membership).

**Devices**

- `GET /devices`, `POST /devices`, `GET /devices/:id`, `PATCH /devices/:id`, `DELETE /devices/:id`.

**Calls (read-only in P1)**

- `GET /calls`, `GET /calls/:id`, `GET /calls/:id/participants`, `GET /calls/:id/assets`.

**Assets (foundation in P1; capture in P2)**

- `GET /assets/:id/access` checks tenant scope plus `asset.download`, writes an audit entry, and returns short-lived signed Cloudinary access details. Upload-signing and capture endpoints are added with the Phase 2 workflows.

**Audit**

- `GET /audit` (filterable by actor, action, target, date range).

## 11. Frontend structure (Phase 1)

```
src/
  app/               # router, providers (QueryClient, auth, theme)
  api/               # axios client, endpoint hooks (react-query)
  components/
    ui/              # shadcn primitives
    data-table/      # reusable DataTable (TanStack) + column helpers
    form/            # reusable RHF field wrappers (TextField, SelectField, etc.)
    layout/          # shell, sidebar, topbar
  features/
    auth/            # login, guard, session
    organizations/   # settings
    users/           # list + form
    roles/           # role editor + permission matrix
    contacts/        # list + form
    contact-groups/  # list + membership editor
    devices/         # list + form
    calls/           # history list + detail (assets gallery placeholder)
    audit/           # audit log viewer
  lib/               # zod schemas, formatters, permission helpers
  stores/            # zustand (auth, tenant)
```

Reusable building blocks to standardize first:

- **`DataTable`**: one TanStack-based component driving every list. Props for columns, server-side pagination/sort/filter, row actions, empty and loading states.
- **RHF field wrappers**: `TextField`, `TextareaField`, `SelectField`, `SwitchField`, `MultiSelectField`, each bound to `react-hook-form` context with zod validation and inline errors.
- **`CrudPage` pattern**: list (DataTable) + create/edit dialog (RHF form) + delete confirm, reused across users, contacts, groups, devices.
- **Permission-aware UI**: a `usePermissions()` hook and `<Can permission="contact.create">` wrapper to hide/disable actions the user lacks.
- **API hooks**: typed `useQuery` / `useMutation` per resource with cache invalidation.

Screens to ship in Phase 1: Login, Dashboard shell, Users, Roles and permission matrix, Contacts, Contact groups, Devices, Call history (read-only), Audit log, Org settings.

---

# PHASE 2: Communication (Media Plane)

Adds real-time multi-party calling, initiated from the portal, plus capture and history population. Media integration is LiveKit self-hosted, behind the `MediaProvider` interface.

## 12. Media provider abstraction

```typescript
export interface CreateRoomOptions {
  organizationId: string;
  callId: string;
  recordingMode: "off" | "screenshots" | "full";
}

export interface JoinToken {
  token: string;
  url: string; // media server URL
  roomName: string;
  identity: string; // participant identity
}

export interface MediaProvider {
  createRoom(opts: CreateRoomOptions): Promise<{ roomName: string }>;
  issueToken(params: {
    roomName: string;
    identity: string;
    role: "host" | "participant" | "observer";
    canPublish: boolean;
    canSubscribe: boolean;
  }): Promise<JoinToken>;
  startRecording(roomName: string): Promise<{ egressId: string }>;
  stopRecording(egressId: string): Promise<void>;
  endRoom(roomName: string): Promise<void>;
  verifyWebhook(rawBody: Buffer, signature: string): boolean;
}
```

`LiveKitMediaProvider` implements this with the LiveKit server SDK. A future `PexipMediaProvider` implements the same interface for enterprise self-hosting, and nothing in `calls/` changes.

## 13. Call lifecycle

Recipient queues are derived from actionable invitations in stable FIFO order and do not add a queue table or call status. A client switches by authorizing the target, leaving its own current participant session without ending that call, and connecting to the target; the previous call remains rejoinable while active. The complete contract and recovery sequence are in [`docs/consultation-queues-architecture.md`](docs/consultation-queues-architecture.md), with UI decisions in [`docs/consultation-queues-design-note.md`](docs/consultation-queues-design-note.md).

```mermaid
stateDiagram-v2
    [*] --> created: operator starts call
    created --> ringing: participants invited
    ringing --> active: first remote participant joins
    ringing --> failed: timeout / all rejected
    active --> active: join / leave / screenshot
    active --> ended: host ends or last participant leaves
    ended --> [*]
    failed --> [*]
```

**Initiation flow (portal-initiated, v1)**

1. Operator selects a contact/device (or a group) and starts an audio or video call.
2. Backend validates and stores the immutable agenda, creates a `Call` row, calls `MediaProvider.createRoom`, and sets status `created`.
3. Backend issues a join token for the operator and returns room details; the operator's browser connects to the SFU.
4. Invited endpoints are notified (Phase 3 devices via push; in v1, other web participants via a join link or in-app invite) and receive their own scoped tokens.
5. Status transitions to `ringing`, then `active` on first remote join.

## 14. Participant logging

- Do not trust the client to report joins and leaves. The media server emits **webhooks** (`participant_joined`, `participant_left`, `room_finished`).
- A `POST /media/webhooks` endpoint verifies the signature, then writes `CallParticipant` rows and updates `Call` status and timestamps.
- This gives an authoritative participant log and accurate call duration.

## 15. Capture: screenshots and recording (configurable)

`recordingMode` is resolved per call from the call request, falling back to the org default in `Organization.settings`.

- **`screenshots`**: a participant requests a short-lived signed upload from the backend, then uploads the frame directly to Cloudinary as an authenticated image. The backend verifies the signed upload result before marking the `CallAsset` ready and recording who captured it.
- **`full`**: on call start, the backend calls `startRecording`; LiveKit Egress writes the MP4 to a dedicated local staging volume because Egress has no native Cloudinary output. After egress completion, an ingestion worker performs a chunked authenticated Cloudinary upload as `resource_type: video`, verifies the response, marks the `CallAsset` ready, and deletes the temporary file. Failed ingestion remains retryable and never exposes the staging path to clients.
- **`off`**: no capture.

**Consent note (prototype-level):** when `recordingMode !== 'off'`, the UI must show a recording indicator to all participants and the call detail must store a consent flag. Full legal consent workflows are a later hardening step, but the indicator and flag ship in Phase 2 so the prototype is not silently recording people.

## 16. Cloudinary file storage and asset access

- **Cloudinary is the sole durable file store for v1.** Use one environment-specific Cloudinary product environment and the official Node.js SDK behind `AssetProvider`; do not add MinIO, Azure Blob, or a second durable file store.
- Upload every consultation asset with `type: authenticated`. Cloudinary's default `upload` delivery type is public and must not be used for PII-bearing assets. Enable strict delivery controls and pre-generate only the image/video derivatives the product actually needs.
- The API secret remains server-side in Azure Key Vault/environment injection. Browser clients receive only narrowly scoped, short-lived signed upload parameters; never ship `CLOUDINARY_URL` or `CLOUDINARY_API_SECRET` to Vite.
- Asset access begins at the backend. It checks organization scope and `asset.download`, appends an audit entry, then generates short-lived signed Cloudinary delivery/access details. The database and API never return a durable unsigned `secure_url`.
- Treat a client upload response as untrusted until its signature and expected `publicId`, `resourceType`, byte limit, MIME type, and organization/call ownership are verified. Use idempotency on asset finalization and Cloudinary notification/webhook handling.
- Cloudinary folders and tags aid search and lifecycle operations but do not enforce tenancy. Authorization always uses the `CallAsset` row and request tenant context.
- Full recordings use an encrypted, size-limited staging volume only while moving completed Egress output to Cloudinary. The worker uses chunked upload for large videos, retries with backoff, and securely removes the local file after verified success or terminal retention expiry.
- The Phase 1 "Call history" detail screen gains an **asset gallery** (screenshots and recording playback) in Phase 2.

## 17. Retention

- `Organization.settings.retentionDays` drives a scheduled job that deletes expired Cloudinary resources by `providerAssetId`, records the result, and then marks the asset row deleted. Sensible prototype default: keep history rows, purge heavy files on a configurable schedule. Deletion jobs are idempotent and retry partial failures.

---

# PHASE 3: RealWear Device and Remote Control (Later)

Specced for completeness, not built in v1. The runtime/security design is in [`docs/phase-3-architecture.md`](docs/phase-3-architecture.md), and the two-pass visual design note is in [`docs/phase-3-design-note.md`](docs/phase-3-design-note.md). Those documents also move contact, device, and group call targets — described in Section 13 as Phase 2 — into Phase 3, matching what Phase 2 actually shipped.

## 18. Device app and provisioning

- Native Android app on the RealWear headset using the LiveKit Android SDK, voice-driven navigation (RealWear's command model), hands-free answer/join.
- **Pairing**: device registers with a one-time provisioning code tied to a `Device` row; receives a long-lived device credential; reports presence (`online`/`offline`) and heartbeats that update `lastSeenAt`.
- Enables device-initiated calls (outbound from the headset), deferred from v1.

## 19. Remote camera control (Hippo-style)

- A WebRTC **data channel** carries control messages from a remote observer to the headset: zoom level, flashlight toggle, and trigger record/screenshot.
- Backend authorizes which participants may control which device (a new `call.control` permission and per-participant capability flag).
- This mirrors Hippo's model where the headset user grants control to a remote observer.

---

# PHASE 4: Platform Administration Core

Phases 1-3 have no actor above `OrgAdmin`. Phase 4 adds an operator plane for the platform team to create organizations, govern their lifecycle, manage platform identities, inspect non-content operational aggregates, and review platform audit. It does not add a larger tenant role and does not grant platform staff access to tenant content.

The governing constraint is identity separation: platform users have their own entities, credentials, JWT secrets and audience, refresh sessions, permission catalog, guards, audit stream, and browser state. No platform token enters a tenant controller, and no tenant or device token enters the platform plane.

```mermaid
erDiagram
    PLATFORM_USER ||--o{ PLATFORM_USER_ROLE : assigned
    PLATFORM_ROLE ||--o{ PLATFORM_USER_ROLE : to
    PLATFORM_ROLE ||--o{ PLATFORM_ROLE_PERMISSION : grants
    PLATFORM_PERMISSION ||--o{ PLATFORM_ROLE_PERMISSION : in
    PLATFORM_USER ||--o{ PLATFORM_REFRESH_SESSION : owns
    PLATFORM_USER ||--o{ PLATFORM_INVITATION : receives
    PLATFORM_USER ||--o{ PLATFORM_MFA_CHALLENGE : verifies
    PLATFORM_USER ||--o{ PLATFORM_MFA_RECOVERY_CODE : owns
    PLATFORM_USER ||--o{ PLATFORM_AUDIT_LOG : records
```

## 20. Platform identity

### 20.1 A separate table, not a flag

**PlatformUser** carries no `organizationId`. It has a globally unique email, Argon2 password hash, name, invited/active/disabled status, MFA state, credential version, last login, and bounded disable reason.

It is a distinct table from `User` for two reasons. A boolean like `isSuperAdmin` on `User` would make escalation a single-column write reachable from any tenant-scoped user update path. And the repository layer from Section 8 auto-injects `organizationId`, so a tenant query can never accidentally return a platform identity that has no such column.

**PlatformRole**, **PlatformPermission**, **PlatformRolePermission**, **PlatformUserRole** mirror the Phase 1 RBAC shape with a separate catalog:

`tenant.read`, `tenant.create`, `tenant.update`, `tenant.suspend`, `tenant.reactivate`, `tenant.delete`, `platform.user.manage`, `platform.role.manage`, `platform.audit.read`, `platform.metrics.read`.

The two catalogs never merge. `OrgAdmin`'s "everything within the org" therefore cannot grow a platform verb, and a platform role cannot express `contact.read`.

| Platform role    | Permissions summary                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| PlatformOwner    | Every Phase 4 platform permission, including platform identity/role management and organization deletion.               |
| PlatformOperator | Organization read/create/update/suspend/reactivate plus operational metrics; no platform-user administration or delete. |
| PlatformAuditor  | Read-only organization metadata, platform audit, and operational metrics; no mutation permissions.                      |

### 20.2 Credential separation

- Platform login signs access and refresh tokens with distinct platform-only secrets and `aud: platform`.
- Tenant and device guards reject platform tokens; the platform guard rejects tenant and device tokens. A platform JWT cannot satisfy tenant permissions.
- MFA enrollment is required before a `PlatformUser` reaches `active`. TOTP secrets use authenticated encryption; recovery codes are Argon2-hashed, single-use credentials.
- Platform access tokens default to five minutes. HTTP-only refresh credentials rotate on use, and replay revokes the token family.
- The first `PlatformOwner` is created by an explicit, idempotent, non-public bootstrap command.

## 21. Tenant lifecycle

There is no self-service onboarding. Tenant creation moves off the public endpoint in Section 10 and into the platform plane.

| Transition     | Effect                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Create**     | Provisions the organization, seeds its roles from the catalog, and creates the first `OrgAdmin` invitation. Idempotent by slug.                                                                                                |
| **Suspend**    | `Organization.status = suspended`. Tenant logins fail with a distinct `organization_suspended` code, refresh sessions are revoked, and the media provider refuses new rooms and tokens. Data and files are retained untouched. |
| **Reactivate** | Restores `active` without rewriting tenant data. Devices remain unprovisioned and must be paired again because suspension removed their credentials.                                                                           |
| **Delete**     | Requires `tenant.delete`, the organization slug, and the literal confirmation `DELETE`; soft-deletes and schedules purge after the configured grace window.                                                                    |
| **Purge**      | Ends live rooms, deletes Cloudinary assets by `providerAssetId`, verifies each deletion, then removes rows. Irreversible, idempotent, and resumable after partial failure.                                                     |

Suspension is centrally checked for tenant login, refresh, existing access tokens, device authentication/gateway access, calls, media-token issuance, and asset access. Refresh and device credentials are revoked, gateways and active rooms are disconnected, while tenant data and provider assets remain intact.

All onboarded organizations receive the same capabilities. Plans, quotas, differentiated feature access, billing, usage enforcement, and payment-provider integration are deferred.

## 22. Tenant-content boundary and platform audit

Platform users cannot assume a tenant identity, populate tenant context, or query tenant contacts, users, devices, calls, participants, screenshots, recordings, assets, or tenant audit. There are no support sessions, impersonation routes, cross-tenant grants, or platform media permissions in Phase 4. Platform tenant views expose organization metadata, lifecycle state, first-admin invitation state, and non-content operational aggregates only.

### 22.1 PlatformAuditLog

Append-only, separate from the tenant `AuditLog` because that table is org-scoped and readable by `OrgAdmin`.

- `platformUserId` (nullable for bootstrap/system events), `action`, `targetType`, `targetId`, `organizationId` (nullable), `ip`, `userAgent`, `context` (jsonb), `createdAt`.
- Records platform authentication/session security, user and role mutation, tenant lifecycle transitions, purge attempts/results, and significant permission denials. No update, delete, or purge-on-tenant-deletion API exists.
- Uses the same PostgreSQL storage, backup, operational handling, and retention posture as tenant audit. No external or write-once store is introduced.

## 23. Platform console

A separate surface, not a hidden section of the tenant portal. It mounts under `/platform` in the existing web application, hostname, build, and deployment, never inside the tenant shell. Its shell, session state, client, refresh cookie, route guard, and permission checks are independent.

**API surface**, versioned under `/api/v1/platform`:

- **Auth**: login, MFA enrollment/verification, refresh, logout, current user, session list/revoke/revoke-all, and invitation inspect/accept.
- **Tenants**: `GET /platform/tenants`, `POST /platform/tenants`, `GET /platform/tenants/:id`, `PATCH /platform/tenants/:id`, `POST /platform/tenants/:id/suspend`, `POST /platform/tenants/:id/reactivate`, `DELETE /platform/tenants/:id`.
- **Platform users**: `GET /platform/users`, `POST /platform/users`, `PATCH /platform/users/:id`, `PUT /platform/users/:id/roles`.
- **Platform RBAC**: permission catalog, role list/create/update, and role-permission assignment.
- **Observability**: `GET /platform/metrics`, `GET /platform/operations`, `GET /platform/audit`, `GET /platform/audit/:id`.

Screens: platform login and MFA enrollment/challenge/recovery, overview, tenant list/create/detail/edit/lifecycle actions, platform users, platform roles and permission matrix, operations/health, and platform audit list/detail. Billing, plan, quota, support-session, impersonation, and tenant-content controls are absent.

Aggregate metrics are bounded platform-level counts and provider/worker status, never samples of tenant content.

## 24. Resolved Phase 4 decisions

1. Every organization is created by the platform team; no self-service route remains.
2. The console is served at `/platform` by the existing web deployment and hostname.
3. Support sessions, impersonation, and every form of cross-tenant content access are deferred to an unspecified later phase.
4. Billing, plans, quotas, differentiated access, and payment-provider integration are deferred. All organizations have the same capabilities.
5. Platform audit is a separate entity in the same PostgreSQL database with the current audit system's operational and retention posture; no WORM storage is added.

---

## 25. Deployment (v1, single Azure VM)

- One VM, Docker Compose, reverse proxy (**Caddy** or nginx) terminating TLS via Let's Encrypt.
- Services: `api` (NestJS), `worker` (background jobs), `postgres`, and `web` (built React static assets served by the proxy). Cloudinary is external; there is no MinIO service in v1.
- Phase 2 adds: `livekit`, `redis` (required by self-hosted Egress), `coturn`, and `livekit-egress`, plus an encrypted, size-limited recording staging volume shared only by `livekit-egress` and `worker`. Open the media ports (UDP range for WebRTC, TURN ports) in the Azure network security group.
- Secrets via environment / Azure Key Vault. Store `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` only in backend/worker configuration; expose only the cloud name where a browser integration requires it.
- Phase 4 adds distinct platform access/refresh JWT secrets, invitation-token signing, MFA-secret encryption, and first-owner bootstrap inputs. The console remains on the existing hostname under `/platform`; no extra proxy host is required.
- Backups: scheduled `pg_dump`; Cloudinary asset backup/export and recovery procedures must be documented and tested separately because files are no longer on the VM.

## 26. Security posture (prototype)

Included in v1: TLS everywhere, hashed passwords (argon2), JWT with short-lived access + refresh rotation, RBAC enforcement, tenant scoping, audit log, encrypted VM disks and recording staging volume, authenticated Cloudinary assets with permission-checked signed access, upload-result verification, recording indicator + consent flag.

Phase 4 adds platform identity separated from tenant identity by table, credentials, token secret/audience, refresh sessions, permission catalog, guard, and UI state; mandatory MFA; centrally enforced organization suspension; recoverable deletion scheduling and resumable purge; and a separate append-only platform audit stream. Platform users have no tenant-content or consultation-media access.

Deferred (documented, not certified): formal HIPAA/GDPR controls, BAAs/DPAs with Azure and Cloudinary, confirmation that the selected Cloudinary plan and product environment meet required security and data-residency obligations, end-to-end encryption of media, penetration testing, SSO/OIDC, and data-residency guarantees. Do not place production health data in Cloudinary until that vendor review is complete.

## 27. Open questions to resolve before Phase 2

1. Confirm LiveKit as the media provider, or evaluate Pexip if enterprise/EHR interop is a near-term goal.
2. Confirm Cloudinary account/plan constraints for maximum recording size, video duration, authenticated delivery, backup/export, region, and expected bandwidth before implementing Phase 2 recording.
3. In v1 (before the device app), how do non-operator participants join, join link, or in-app user-to-user only.
4. Retention defaults per asset type and how Cloudinary-derived assets are included in deletion verification.
5. One-org-per-user in v1, or should users belong to multiple orgs from the start.

---

## Appendix A: suggested build order for Phase 1

1. Project scaffolding (NestJS + config + Postgres + explicit entity-schema sync; Vite + shadcn + query client). Do not create migrations.
2. Auth + User + Organization + tenant context and guards.
3. RBAC (permissions seed, roles, role-permission, user-role) + PermissionsGuard.
4. Reusable frontend `DataTable`, RHF field wrappers, `CrudPage` pattern.
5. Contacts, Contact groups, Devices (CRUD end to end).
6. Call + CallParticipant + Cloudinary-backed CallAsset + AuditLog schema and read-only history screens; implement and unit-test the `AssetProvider` contract without exposing upload UI yet.
7. Audit interceptor and audit viewer.
8. Deployment to the Azure VM behind TLS.

## Appendix B: Phase 1 implementation prompt

A reusable prompt for designing and implementing the first backend and frontend control-plane phase—including the required `$frontend-design` two-pass workflow—is maintained in [`docs/phase-1-implementation-prompt.md`](docs/phase-1-implementation-prompt.md).
