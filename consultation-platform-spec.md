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
- Platform-level super admin: tenant provisioning, suspension, and cross-tenant support access (later phase, specced in Phase 4).
- Device-initiated (outbound-from-headset) calling. v1 is portal-initiated only.
- EHR / FHIR integration, billing, and SSO / OIDC federation.
- Horizontal scaling and multi-region media. v1 is single-host.

## 3. Architecture principles

1. **Separate the control plane from the media plane.** The NestJS backend never carries audio or video bytes. It creates rooms, mints access tokens, receives webhooks, and records metadata. Media rides a dedicated media server (SFU) plus TURN/STUN.
2. **The media provider is a swappable adapter.** All code depends on a `MediaProvider` interface, not on a concrete vendor. v1 targets self-hosted LiveKit. A Pexip adapter can be added later for enterprise deployments without touching business logic.
3. **Multi-tenant by row scoping.** Shared schema, every tenant-owned row carries `organizationId`, and access is enforced centrally so a query can never cross tenant boundaries by accident. The only sanctioned way across a tenant boundary is the Phase 4 platform plane: a separate identity holding an explicit, expiring, reason-coded grant, never a bigger role inside a tenant.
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

| Phase       | Theme                     | Delivers                                                                                                                                                          |
| ----------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 1** | Control plane             | Backend + web portal: orgs, users, RBAC, contacts, groups, devices, auth, audit. Call/asset schema stubbed.                                                       |
| **Phase 2** | Communication             | Media adapter + LiveKit, multi-party portal-initiated calls, presence, participant logging via webhooks, screenshots, configurable recording, asset gallery.      |
| **Phase 3** | RealWear + remote control | Native headset app, device pairing/provisioning, presence from devices, observer-controlled camera (zoom, flashlight, record).                                    |
| **Phase 4** | Platform administration   | Super admin plane: separate platform identity, tenant provisioning/suspension/deletion, quotas and usage, time-boxed cross-tenant support access, platform audit. |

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

- `organizationId`, `displayName`, `email`, `phone`, `externalRef` (optional), `metadata` (jsonb). A contact is the person/endpoint you consult (may or may not be a platform user).

**ContactGroup**

- `organizationId`, `name`, `description`.

**ContactGroupMembership** (join)

- `contactGroupId`, `contactId`. Unique composite.

**Device**

- `contactId`, `organizationId` (denormalized for scoping), `label`, `type` (`realwear` | `web` | `mobile` | `other`), `identifier` (hardware/serial, unique per org), `status` (`unprovisioned` | `online` | `offline`), `lastSeenAt`, `appVersion`. Pairing credentials land in Phase 3.

**Call** (schema created in Phase 1, populated in Phase 2)

- `organizationId`, `initiatedByUserId`, `mode` (`audio` | `video`), `recordingMode` (`off` | `screenshots` | `full`), `status` (`created` | `ringing` | `active` | `ended` | `failed`), `roomName` (media-plane room id), `startedAt`, `endedAt`, `endReason`.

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
- There is deliberately no permission that reads across tenants. The Phase 4 platform plane reaches tenant data only by populating this same context with one target organization under an expiring grant (Section 22), so the auto-injection above still applies to every query.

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
  platform/          # platform identity, tenant lifecycle, support sessions (P4)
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
- `POST /organizations` is unauthenticated self-serve onboarding in Phases 1-3. Phase 4 moves tenant creation behind the platform plane (Section 21); treat the open endpoint as a prototype affordance, not a shipping one.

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
2. Backend creates a `Call` row, calls `MediaProvider.createRoom`, sets status `created`.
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

# PHASE 4: Platform Administration (Super Admin)

Phases 1-3 have no actor above `OrgAdmin`. Every permission in the catalog is a verb inside one tenant, tenant creation is an unauthenticated endpoint, and nothing in the system can answer "how many organizations are there" without a database session. Phase 4 adds the operator-side plane: the people who run the platform rather than use it.

The governing constraint is that a super admin is precisely the actor who breaks the invariant in Section 8. So this phase does not add a larger role. It adds a **separate identity, a separate credential, a separate audit stream, and an explicit expiring grant per tenant** — because a permission key that reads across tenants would sit one misconfigured role assignment away from every customer's data.

```mermaid
erDiagram
    PLATFORM_USER ||--o{ PLATFORM_USER_ROLE : assigned
    PLATFORM_ROLE ||--o{ PLATFORM_USER_ROLE : to
    PLATFORM_ROLE ||--o{ PLATFORM_ROLE_PERMISSION : grants
    PLATFORM_PERMISSION ||--o{ PLATFORM_ROLE_PERMISSION : in
    PLATFORM_USER ||--o{ SUPPORT_SESSION : opens
    ORGANIZATION ||--o{ SUPPORT_SESSION : targets
    PLATFORM_USER ||--o{ PLATFORM_AUDIT_LOG : records
    ORGANIZATION ||--o{ TENANT_PLAN : constrained_by
```

## 20. Platform identity

### 20.1 A separate table, not a flag

**PlatformUser** carries no `organizationId`.

- `email` (globally unique), `passwordHash`, `firstName`, `lastName`, `status` (`invited` | `active` | `disabled`), `mfaEnrolledAt`, `lastLoginAt`, `disabledReason`.

It is a distinct table from `User` for two reasons. A boolean like `isSuperAdmin` on `User` would make escalation a single-column write reachable from any tenant-scoped user update path. And the repository layer from Section 8 auto-injects `organizationId`, so a tenant query can never accidentally return a platform identity that has no such column.

**PlatformRole**, **PlatformPermission**, **PlatformRolePermission**, **PlatformUserRole** mirror the Phase 1 RBAC shape with a separate catalog:

`tenant.read`, `tenant.create`, `tenant.update`, `tenant.suspend`, `tenant.delete`, `tenant.usage.read`, `support.session.open`, `support.session.approve`, `support.session.revoke`, `platform.user.manage`, `platform.role.manage`, `platform.audit.read`, `platform.metrics.read`.

The two catalogs never merge. `OrgAdmin`'s "everything within the org" therefore cannot grow a platform verb, and a platform role cannot express `contact.read`.

| Platform role   | Permissions summary                                                                                  |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| PlatformOwner   | Everything, including platform user management, tenant deletion, and support-session approval.       |
| PlatformSupport | Read tenants and usage, open read-only support sessions, read platform audit. No delete, no approve. |
| PlatformAuditor | Read-only: platform audit, metrics, tenant list. Opens no sessions.                                  |

### 20.2 Credential separation

- Platform login is its own route (`POST /platform/auth/login`) signing tokens with a dedicated `PLATFORM_JWT_SECRET` and `aud: platform`.
- The tenant `PermissionsGuard` rejects any token whose audience is `platform`, and the platform guard rejects tenant tokens. A platform JWT can never satisfy `@RequirePermissions('contact.read')`; the only path to tenant data is Section 22.
- MFA enrolment is required before a `PlatformUser` reaches `active`. Access tokens are shorter-lived than tenant tokens (suggested 5 minutes) and refresh is bound to the originating IP where deployment allows.
- One break-glass owner credential is held offline, excluded from routine use, and alerts on every login.

## 21. Tenant lifecycle

Tenant creation moves off the public endpoint in Section 10 and into the platform plane. Self-serve signup, if wanted later, becomes an invite-token flow rather than an open `POST`.

**TenantPlan** constrains a tenant: `organizationId`, `seats`, `concurrentCalls`, `storageBytes`, `retentionDaysMax`, `mediaMinutesPerMonth`. Limits are enforced where the resource is created — user invitation, room creation, asset finalization — not only reported after the fact.

| Transition     | Effect                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Create**     | Provisions the organization, seeds its roles from the catalog, and creates the first `OrgAdmin` invitation. Idempotent by slug.                                                                                                |
| **Suspend**    | `Organization.status = suspended`. Tenant logins fail with a distinct `organization_suspended` code, refresh sessions are revoked, and the media provider refuses new rooms and tokens. Data and files are retained untouched. |
| **Reactivate** | Restores `active`. No data migration, because suspension never deleted anything.                                                                                                                                               |
| **Delete**     | Soft-deletes and schedules a purge after a grace window (suggested 30 days). Requires the two-person rule in Section 22.3.                                                                                                     |
| **Purge**      | Ends live rooms, deletes Cloudinary assets by `providerAssetId`, verifies each deletion, then removes rows. Irreversible, idempotent, and resumable after partial failure.                                                     |

Suspension must be checked at authentication, at media-token issue, and at asset access, not only in the portal, so a suspended tenant cannot keep using an already-issued token to start work.

## 22. Cross-tenant access is a grant, not a role

### 22.1 SupportSession

**SupportSession** is the only mechanism by which a platform identity reads tenant rows.

- `platformUserId`, `organizationId`, `reason` (required free text plus a coded category), `scope` (`read` | `read_write`), `approvedByPlatformUserId` (nullable), `expiresAt`, `revokedAt`, `createdAt`.
- Sessions are short by default (suggested 60 minutes) and expire on their own. There is no indefinite session.
- Opening one is itself an audited event, visible to the tenant.

### 22.2 How it reaches the data

The session does **not** disable the tenant guard. It populates `TenantContext.organizationId` with the session's single target organization, so the auto-injecting repository behaves exactly as it does for a tenant user, and there is still no query path that returns rows from two tenants at once. Platform-wide numbers come from dedicated aggregate queries in the `platform/` module that return counts and totals, never tenant row content.

Every request carrying a session is tagged with its id, and writes are rejected unless `scope` is `read_write`.

### 22.3 Limits that hold even for an owner

- **Consultation media is out of reach by default.** A platform identity may read `CallAsset` metadata, but `asset.download` is a tenant permission and platform tokens do not satisfy it. Reading a customer's screenshots or recordings requires a separate, tenant-approved grant that is logged in both audit streams. Running the platform does not mean watching the consultations.
- **`read_write` requires two people.** A second `PlatformUser` holding `support.session.approve` must approve before a writing session activates, and the approver cannot be the requester.
- **The tenant can see it.** Every support session and every read performed under it writes to the tenant's own `AuditLog` as well as the platform log, so a customer can answer "did anyone at the vendor look at our data" from their own audit screen.

### 22.4 PlatformAuditLog

Append-only, separate from the tenant `AuditLog` because that table is org-scoped and readable by `OrgAdmin`.

- `platformUserId`, `action`, `targetType`, `targetId`, `organizationId` (nullable, set when the action targets a tenant), `supportSessionId` (nullable), `ip`, `userAgent`, `context` (jsonb), `createdAt`.
- Records platform authentication, tenant lifecycle transitions, plan changes, session open/approve/revoke, and every read performed under a session. No update, no delete, and no purge on tenant deletion — the record that a tenant existed and who touched it outlives the tenant.

## 23. Platform console

A separate surface, not a hidden section of the tenant portal. It mounts under its own route namespace (`/platform`, ideally its own hostname), never inside the tenant shell, so no tenant session can render a platform control even in a broken state.

**API surface**, versioned under `/api/v1/platform`:

- **Auth**: `POST /platform/auth/login`, `/refresh`, `/logout`, `GET /platform/auth/me`.
- **Tenants**: `GET /platform/tenants`, `POST /platform/tenants`, `GET /platform/tenants/:id`, `PATCH /platform/tenants/:id`, `POST /platform/tenants/:id/suspend`, `POST /platform/tenants/:id/reactivate`, `DELETE /platform/tenants/:id`, `GET /platform/tenants/:id/usage`.
- **Support sessions**: `GET /platform/support-sessions`, `POST /platform/support-sessions`, `POST /platform/support-sessions/:id/approve`, `POST /platform/support-sessions/:id/revoke`.
- **Platform users**: `GET /platform/users`, `POST /platform/users`, `PATCH /platform/users/:id`, `PUT /platform/users/:id/roles`.
- **Observability**: `GET /platform/metrics`, `GET /platform/operations`, `GET /platform/audit`.

Screens: platform login (MFA), tenant list and detail with lifecycle actions, plan and quota editor, support-session console with the reason prompt and live expiry, platform user and role management, operations view (ingestion backlog, retention job status, media/asset provider health), and the platform audit viewer. All of it reuses the Phase 1 `DataTable`, field wrappers, and `CrudPage` pattern; the permission-aware UI reads platform permissions rather than tenant ones.

Aggregate metrics are counts and totals per tenant — active users, calls, media minutes, storage, failed ingestions — deliberately not samples of tenant content.

## 24. Open questions to resolve before Phase 4

1. Does self-serve onboarding survive at all, or does every tenant get created by the platform team? The answer decides whether `POST /organizations` is deleted or converted to an invite-token flow.
2. Is the platform console a route on the same deployment or a separate host with its own TLS name and network policy? A separate host is stronger and costs an extra certificate and proxy rule.
3. Should support sessions require tenant-side approval before activation, not just tenant-side visibility after the fact? Stronger for trust, worse for a 2am incident.
4. Where do billing and plan enforcement live if a payment provider enters later — inside `TenantPlan`, or synchronized from an external system of record?
5. Retention of `PlatformAuditLog` and whether it is exported to a write-once store outside the application database.

---

## 25. Deployment (v1, single Azure VM)

- One VM, Docker Compose, reverse proxy (**Caddy** or nginx) terminating TLS via Let's Encrypt.
- Services: `api` (NestJS), `worker` (background jobs), `postgres`, and `web` (built React static assets served by the proxy). Cloudinary is external; there is no MinIO service in v1.
- Phase 2 adds: `livekit`, `redis` (required by self-hosted Egress), `coturn`, and `livekit-egress`, plus an encrypted, size-limited recording staging volume shared only by `livekit-egress` and `worker`. Open the media ports (UDP range for WebRTC, TURN ports) in the Azure network security group.
- Secrets via environment / Azure Key Vault. Store `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` only in backend/worker configuration; expose only the cloud name where a browser integration requires it.
- Phase 4 adds `PLATFORM_JWT_SECRET` (distinct from both tenant JWT secrets) and, preferably, a second TLS hostname for the platform console so the operator surface is separable at the proxy and the network policy.
- Backups: scheduled `pg_dump`; Cloudinary asset backup/export and recovery procedures must be documented and tested separately because files are no longer on the VM.

## 26. Security posture (prototype)

Included in v1: TLS everywhere, hashed passwords (argon2), JWT with short-lived access + refresh rotation, RBAC enforcement, tenant scoping, audit log, encrypted VM disks and recording staging volume, authenticated Cloudinary assets with permission-checked signed access, upload-result verification, recording indicator + consent flag.

Phase 4 adds: platform identity separated from tenant identity by table and token audience, mandatory MFA for platform users, cross-tenant access only through expiring reason-coded grants, a two-person rule for writing into a tenant, an append-only platform audit stream, and tenant-visible records of every support access. Consultation media stays outside the platform identity's default reach.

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
