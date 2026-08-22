# Phase 4 platform administration architecture

Phase 4 adds the operator plane used by the FIELDLINE platform team to create and manage customer organizations. It does not add a larger tenant role. Platform people, credentials, permissions, sessions, and audit records are separate from tenant identities, and the two token audiences are rejected at each other's boundaries.

Support sessions, tenant impersonation, billing, plans, quotas, and differentiated feature access are deferred. Consequently, a platform principal can manage organization metadata and lifecycle but has no route into contacts, devices, consultations, assets, recordings, screenshots, or tenant audit records.

## Runtime and trust boundary

```text
Browser /platform ── platform JWT + platform refresh cookie ──> /api/v1/platform
                                                                  │
                                                                  ├─ platform identities/RBAC
                                                                  ├─ organization metadata/lifecycle
                                                                  ├─ non-content operations totals
                                                                  └─ platform audit

Browser tenant UI ── tenant JWT + tenant refresh cookie ────────> /api/v1/*
Headset ───────────── device JWT ────────────────────────────────> /api/v1/device/*

platform JWT ──X──> tenant or device controller
tenant/device JWT ─X──> platform controller
platform plane ───X──> tenant contacts, calls, media, assets, or audit
```

The platform console is a separate route tree and shell inside the existing React deployment at `/platform`. It uses its own Zustand state, Axios client, refresh cookie path, route guard, and permission checks. Sharing a hostname is a deployment choice, not an identity shortcut.

## Entity model

```mermaid
erDiagram
    PLATFORM_USER ||--o{ PLATFORM_USER_ROLE : assigned
    PLATFORM_ROLE ||--o{ PLATFORM_USER_ROLE : to
    PLATFORM_ROLE ||--o{ PLATFORM_ROLE_PERMISSION : grants
    PLATFORM_PERMISSION ||--o{ PLATFORM_ROLE_PERMISSION : includes
    PLATFORM_USER ||--o{ PLATFORM_REFRESH_SESSION : owns
    PLATFORM_USER ||--o{ PLATFORM_INVITATION : receives
    PLATFORM_USER ||--o{ PLATFORM_MFA_RECOVERY_CODE : owns
    PLATFORM_USER ||--o{ PLATFORM_AUDIT_LOG : acts
    ORGANIZATION ||--o{ PLATFORM_AUDIT_LOG : referenced_by
```

`PlatformUser` has globally unique normalized email, password hash, name, status (`invited`, `active`, `disabled`), credential version, encrypted TOTP secret, MFA enrollment time, last login, and optional disable reason. It never has `organizationId`.

`PlatformPermission` and `PlatformRole` are an independent catalog. The role joins cannot reference tenant permissions or roles. The Phase 4 catalog is:

- `tenant.read`, `tenant.create`, `tenant.update`, `tenant.suspend`, `tenant.reactivate`, `tenant.delete`
- `platform.user.manage`, `platform.role.manage`, `platform.audit.read`, `platform.metrics.read`

Seeded roles are `PlatformOwner`, `PlatformOperator`, and `PlatformAuditor`. Only the owner holds destructive tenant deletion and platform-identity administration by default.

`PlatformRefreshSession` follows tenant rotation and family-replay revocation, but uses a dedicated signing secret and cookie. `PlatformInvitation` stores only an HMAC digest of its single-use activation token. MFA recovery codes are individually Argon2 hashed and consumed once.

`PlatformAuditLog` is append-only and stored in PostgreSQL under the existing backup and retention posture. Its optional `organizationId` is an historical reference value rather than a cascading relation, so deleting a tenant cannot delete the platform record.

Organizations use their existing soft-delete column plus explicit deletion state: scheduled purge time, purge state, last attempt, and bounded failure code. This makes a grace-window purge observable and retryable without inventing a second job service.

## Authentication, MFA, and token audiences

Platform access tokens carry `aud: platform`, `type: access`, the platform user id, and credential version. Platform refresh tokens carry the same audience plus session and family ids. They are signed by `PLATFORM_JWT_ACCESS_SECRET` and `PLATFORM_JWT_REFRESH_SECRET`; tenant and device secrets cannot verify them.

The global guards route requests by endpoint metadata:

- public endpoints skip all principal guards;
- device endpoints run only the device guard;
- platform endpoints run only the platform guard and platform permission guard;
- all other protected endpoints run the tenant user guard and tenant permission guard.

Platform login is a two-step exchange. Password verification produces a short-lived, single-purpose MFA challenge rather than an application session. A user without enrolled MFA receives an enrollment challenge and an `otpauth://` URI; the server reveals the decrypted secret only within that authenticated enrollment transaction. Confirmation consumes a valid TOTP code, saves the enrollment time, creates hashed one-time recovery codes, activates the account, and issues the normal session. Enrolled users complete a login challenge with either a TOTP code or one unused recovery code.

TOTP verification uses a maintained RFC-compatible library. Secret encryption uses authenticated encryption with a deployment key; recovery codes, passwords, refresh tokens, and invitation tokens are one-way hashed. A challenge is short-lived, audience-scoped, purpose-scoped, and carries a random id whose successful use is persisted to prevent replay. Password and MFA endpoints have both network throttles and bounded identity-based failure accounting.

The first owner is created by an idempotent CLI command using explicit environment input. There is no HTTP bootstrap route. Subsequent platform users are invitation-only.

## Organization provisioning

Unauthenticated `POST /organizations` is removed. `POST /platform/tenants` performs one transaction that:

1. locks or rejects the normalized slug and initial-admin email;
2. creates the active organization with common default settings;
3. ensures the fixed tenant permission catalog exists;
4. creates the standard `OrgAdmin`, `Operator`, and `Viewer` roles;
5. creates the first invited tenant user assigned to `OrgAdmin`;
6. stores a single-use invitation digest.

Email delivery happens after the transaction using the existing provider boundary. Delivery failure leaves a safe, visible invited state and operational delivery evidence; it does not roll back an already committed tenant. Idempotency is keyed by normalized slug, and a retry returns the existing provisioning result only when the identifying input matches. Phase 4 does not expose a platform-side invitation-resend route.

All organizations receive the same product functionality. Tenant user roles still control what people inside one organization may do.

## Suspension and reactivation

Suspension is a server invariant rather than a portal decoration. The lifecycle transaction changes organization status, increments tenant users' credential versions, revokes their refresh sessions, revokes device credentials/sessions, closes gateway sockets, and records a platform audit event. Central JWT validation already loads the organization on every tenant or device request, so existing access tokens stop working immediately.

Call creation, join-token issue, asset access, invitation acceptance, and password recovery also explicitly require an active organization. Reactivation changes only organization status; credentials deliberately revoked during suspension are not silently recreated. Tenant users can sign in again with their password, while devices must be provisioned again because suspension is a security revocation event.

## Deletion and purge

Deletion is available only to `tenant.delete`. The UI requires the exact organization slug plus an explicit consequence acknowledgement. The API soft-deletes the organization, sets `purgeStatus=scheduled`, and schedules purge after the configured grace period. A platform owner may cancel deletion before purge by reactivating the record.

The worker claims due organizations with a pessimistic lock. Each attempt is idempotent:

1. end non-terminal media rooms through `MediaProvider`;
2. delete every ready provider asset by immutable `providerAssetId`, treating provider `not found` as success;
3. mark each confirmed asset deleted so a retry skips it;
4. remove tenant-owned rows in foreign-key-safe order inside a transaction;
5. remove the organization last and mark the preserved platform audit event complete.

Provider or room failures leave the organization soft-deleted with `purgeStatus=failed`, a bounded failure code, attempt count, and next retry time. No database rows are removed until provider deletion has been confirmed for every durable asset. The fake providers prove retry and already-absent behavior; the real provider smoke remains a deployment check.

## Platform audit

The platform audit service exposes create, list, and detail only. No controller or service method updates or deletes audit rows. It records authentication/security events, platform user and role mutations, tenant lifecycle transitions, purge attempts/results, and significant permission denials. Context contains identifiers and bounded operational facts, never passwords, tokens, MFA material, asset URLs, tenant content, or provider secrets.

This phase does not copy platform events into tenant audit because platform users never enter tenant content. It also does not add external export or write-once storage.

## API boundary

The Phase 4 API is versioned under `/api/v1/platform`:

- auth: login, MFA enrollment/verification, refresh, logout, current user, sessions and revocation;
- tenants: list, create, detail, update, suspend, reactivate/cancel deletion, delete;
- platform users: list, invite, update/disable, and assign roles;
- roles: permission catalog, role list/create/update, and permission assignment;
- operations: bounded health and job counts without tenant content;
- audit: paginated list and detail.

There are deliberately no support-session, impersonation, plan, quota, billing, usage-content, contact, call, participant, asset, or tenant-audit platform routes.

## Console route and design boundary

The platform route owns `/platform/login`, MFA enrollment/challenge, overview, organizations, organization detail, platform users, platform roles, operations, and platform audit. Unknown platform paths remain within `/platform`; they never fall through to the tenant shell.

Stable tenant primitives may be reused, but the platform shell, navigation, session state, permissions, and data hooks are independent. The signature interface is an **organization lifecycle line**: a narrow operational sequence showing provisioned, active/suspended, deletion grace, and purge state from authoritative data. It replaces generic KPI-card grids with the one sequence platform operators are responsible for.

## Configuration and deployment

Phase 4 adds:

- `PLATFORM_JWT_ACCESS_SECRET`, `PLATFORM_JWT_REFRESH_SECRET`
- `PLATFORM_JWT_ACCESS_TTL`, `PLATFORM_JWT_REFRESH_TTL`
- `PLATFORM_AUTH_TOKEN_SECRET`
- `PLATFORM_MFA_ENCRYPTION_KEY`
- `PLATFORM_MFA_CHALLENGE_TTL_SECONDS`
- `PLATFORM_INVITATION_TTL_SECONDS`
- `ORGANIZATION_PURGE_GRACE_DAYS`
- first-owner bootstrap name/email/password inputs for the explicit bootstrap command

Only non-secret API origins enter Vite configuration. Caddy already falls back to the web single-page application, so `/platform` needs no second host. Compose must not run schema synchronization in the API startup command: shared deployments preview the entity diff, take a PostgreSQL backup, explicitly run one schema-sync task, then start API and worker with production runtime synchronization disabled.

## Threat analysis

- **Token confusion:** independent secrets, explicit audiences, endpoint metadata, and mutual rejection tests prevent confused-deputy access.
- **Privilege escalation:** the platform catalog has separate tables and decorators; no tenant mutation can set platform roles.
- **MFA theft/replay:** authenticated encryption, short challenges, persisted single use, TOTP replay tracking, hashed recovery codes, throttling, and credential-version invalidation bound the risk.
- **Cross-tenant browsing:** the platform module has no repositories or routes for tenant content. Aggregate queries return counts only.
- **Suspended-token reuse:** organization status and credential version are checked on every authenticated request.
- **Destructive mistakes:** owner-only permission, typed confirmation, soft deletion, grace time, retryable purge, and preserved platform audit make deletion deliberate and observable.
- **Secret leakage:** request/response log redaction covers platform cookies, tokens, MFA secrets, recovery codes, enrollment URIs, and bootstrap credentials.

## Smoke and recovery checklist

- Bootstrap the first owner twice; confirm one identity and no returned password or MFA secret in logs.
- Enroll MFA, consume a recovery code once, rotate a refresh token, and confirm replay revokes the family.
- Present tenant, device, and platform tokens to every other principal boundary and confirm rejection.
- Create a tenant; confirm starter roles and one invited `OrgAdmin`, then confirm the old public onboarding route is unavailable.
- Suspend the tenant and verify tenant login/refresh/access, device gateway, call token issue, and asset access fail; reactivate and verify a legitimate user can sign in.
- Schedule deletion, verify the grace state is visible, cancel it once, then schedule again and run the worker with the fake providers.
- Force one provider deletion failure; confirm no tenant rows disappear, the failure is visible, and retry completes idempotently.
- Inspect platform audit for every lifecycle transition and confirm no update/delete API exists.
- Verify platform UI on desktop and mobile, including keyboard focus, permission denial, empty, failed purge, and confirmation states.

Recovery uses the existing encrypted PostgreSQL backup posture and provider export procedure. Before purge, reactivation cancels deletion. After purge, recovery requires restoring PostgreSQL to an isolated environment plus the separately retained Cloudinary backup; a database restore alone cannot recreate media.
