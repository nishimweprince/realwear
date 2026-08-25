# FIELDLINE Virtual Consultation Platform — Phase 5 Messaging and Operational Insight

Phase 5 adds persistent tenant messaging and role-aware operational dashboards while preserving the working tenant, consultation, asset, RealWear, and platform-administration workflows. Workspace users now have direct/group conversations with WebSocket-primary live sends, realtime presence, typing, receipts, a session-only reconnect queue, and REST history reconciliation. Tenant dashboards expose permission-filtered operational signals; the platform dashboard receives aggregate adoption and workload only.

Phase 5 is defined by [docs/phase-5-architecture.md](./docs/phase-5-architecture.md), [docs/phase-5-design-note.md](./docs/phase-5-design-note.md), and [docs/phase-5-implementation-handoff.md](./docs/phase-5-implementation-handoff.md). Earlier runtime and identity decisions remain documented under `docs/`.

## Workspace

```text
apps/api     NestJS control-plane API
apps/web     React + Vite control panel
apps/headset-android  Native voice-first RealWear reference client
docs         design plan and implementation prompt
screenshots  visual QA evidence
```

The API uses NestJS, TypeORM, PostgreSQL, Redis, WebSockets, Passport/JWT, Argon2, class-validator, Swagger, Pino, and the official Cloudinary SDK. The web app uses React, Vite, Tailwind, Radix-based local shadcn-style components, TanStack Query/Table, pinned TanStack Charts adapters, React Hook Form, Zod, Axios, React Router, and Zustand.

## Start locally

Prerequisites for the fast deterministic path: Node.js 22+, npm 11+, and PostgreSQL 16+. Docker is required only for the complete LiveKit/Redis/Coturn/Egress/Caddy stack.

1. Install packages and create the environment file.

   ```bash
   npm install
   cp .env.example .env
   ```

2. Start PostgreSQL for fake-provider development.

   ```bash
   docker compose up -d postgres
   ```

   The defaults expect database `consultation`, user `consultation`, password `consultation`, on port `5432`. Change `DATABASE_URL` if using another PostgreSQL instance.

3. Apply the schema and create demo data.

   ```bash
   npm run db:schema:log
   npm run db:schema:sync
   npm run db:seed
   ```

4. Start the API, recording/retention worker, and web application.

   ```bash
   npm run dev
   ```

- Control panel: `http://localhost:5173`
- API: `http://localhost:3000/api/v1`
- Swagger UI: `http://localhost:3000/api/docs`
- Platform console: `http://localhost:5173/platform`
- Liveness: `http://localhost:3000/api/v1/health/live`
- Readiness: `http://localhost:3000/api/v1/health/ready`

`MEDIA_PROVIDER=fake` is the default local/test boundary. It exercises real call/invitation/state/asset APIs without requiring a media server. To run the pinned complete stack instead, configure Cloudinary in `.env`, then use:

```bash
docker compose up --build -d
docker compose ps
```

Open `https://localhost` and trust Caddy’s local development certificate. See the [Phase 2 architecture guide](./docs/phase-2-architecture.md) before exposing the stack beyond one workstation.

The seed is idempotent for the demo workspace. Sign in with:

```text
Workspace: northstar
Email:     admin@northstar.example
Password:  ChangeMe123!
```

### Bootstrap and sign in to the platform console

Set `PLATFORM_OWNER_EMAIL`, `PLATFORM_OWNER_PASSWORD`, `PLATFORM_OWNER_FIRST_NAME`, and `PLATFORM_OWNER_LAST_NAME` in `.env`, then run the explicit idempotent bootstrap command:

```bash
npm run platform:bootstrap-owner -w @realwear/api
```

Open `http://localhost:5173/platform/login` and use those credentials. First sign-in requires authenticator-app enrollment: scan the QR code (or enter the text setup key), confirm one current six-digit code, and store the one-time recovery codes. Running bootstrap again verifies the same owner rather than creating another account. The command never prints the password, MFA secret, recovery codes, or a token.

Additional platform users are invitation-only from **Platform people**. Organization creation is also platform-only: it atomically creates the organization, clones the starter tenant roles, and sends the first `OrgAdmin` invitation. The former public `POST /organizations` onboarding route is unavailable.

### Transactional email locally

`EMAIL_PROVIDER=fake` is the default development and test boundary. It renders the backend-owned React Email component to HTML and plain text, persists safe delivery evidence, and captures the message in memory without making a network request. User creation is invitation-only: choose at least one role in **People**, then use the link captured by a test fixture or switch to Resend for an actual mailbox.

Preview all templates during development with:

```bash
npm run email:dev -w @realwear/api
```

The preview server runs on `http://localhost:3002`. Preview data is representative only; the API renders the same source-controlled components again at send time.

For real delivery, verify a sending domain in Resend, create an API key scoped to sending, and set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and `EMAIL_FROM` to an address on that domain. `EMAIL_REPLY_TO` is optional. Production validation rejects the fake provider or an absent key. A verified domain, authorized recipient, and actual inbox delivery are external deployment checks—not proven by the local suite.

## Environment variables

| Variable                                                                 | Used by    | Purpose                                                         |
| ------------------------------------------------------------------------ | ---------- | --------------------------------------------------------------- |
| `DATABASE_URL`, `REDIS_URL`                                              | API/worker | PostgreSQL authority and LiveKit/worker coordination            |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`                                | API        | Distinct secrets of at least 32 characters                      |
| `DEVICE_JWT_SECRET`                                                      | API        | Dedicated device-principal signing secret                       |
| `AUTH_TOKEN_SECRET`                                                      | API        | Dedicated HMAC secret for invitation/reset digests              |
| `PLATFORM_JWT_ACCESS_SECRET`, `PLATFORM_JWT_REFRESH_SECRET`              | API        | Independent platform access/refresh signing secrets             |
| `PLATFORM_JWT_ACCESS_TTL`, `PLATFORM_JWT_REFRESH_TTL`                    | API        | Platform token lifetimes; defaults `5m` and `24h`               |
| `PLATFORM_AUTH_TOKEN_SECRET`                                             | API        | HMAC secret for platform invitation token digests               |
| `PLATFORM_MFA_ENCRYPTION_KEY`                                            | API        | Base64-encoded 32-byte key for TOTP secret encryption           |
| `PLATFORM_MFA_CHALLENGE_TTL_SECONDS`, `PLATFORM_INVITATION_TTL_SECONDS`  | API        | MFA challenge and platform invitation lifetimes                 |
| `PLATFORM_OWNER_EMAIL`, `PLATFORM_OWNER_PASSWORD`                        | Bootstrap  | Explicit first-owner bootstrap credentials                      |
| `PLATFORM_OWNER_FIRST_NAME`, `PLATFORM_OWNER_LAST_NAME`                  | Bootstrap  | First-owner display name                                        |
| `ORGANIZATION_PURGE_GRACE_DAYS`                                          | API/worker | Delay between deletion scheduling and tenant purge              |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`                                       | API        | Deterministic fake delivery or production Resend                |
| `EMAIL_FROM`, `EMAIL_REPLY_TO`                                           | API        | Verified sender and optional support reply address              |
| `APP_PUBLIC_URL`                                                         | API        | Trusted base for fragment-based email action links              |
| `USER_INVITATION_TTL_SECONDS`, `PASSWORD_RESET_TTL_SECONDS`              | API        | 72-hour invitation and 30-minute recovery defaults              |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`   | API/worker | Sole durable asset provider and signing credentials             |
| `MEDIA_PROVIDER`                                                         | API        | `fake` for deterministic development/test or `livekit`          |
| `LIVEKIT_API_URL`, `LIVEKIT_WS_URL`                                      | API        | Internal server API and public browser signaling URLs           |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`                                  | API/Egress | Room API, token, and default webhook signing pair               |
| `LIVEKIT_WEBHOOK_KEY`, `LIVEKIT_WEBHOOK_SECRET`                          | API        | Optional dedicated webhook verification pair                    |
| `LIVEKIT_TOKEN_TTL_SECONDS`, `CALL_INVITATION_TTL_SECONDS`               | API        | Short-lived room grant and invitation lifetimes                 |
| `DEVICE_PROVISIONING_CODE_TTL_SECONDS`, `DEVICE_ACCESS_TTL_SECONDS`      | API        | One-time pairing and device access-token lifetimes              |
| `DEVICE_HEARTBEAT_INTERVAL_SECONDS`, `DEVICE_OFFLINE_AFTER_SECONDS`      | API/worker | Gateway heartbeat cadence and presence staleness                |
| `MESSAGING_HEARTBEAT_INTERVAL_SECONDS`, `MESSAGING_PRESENCE_TTL_SECONDS` | API        | Messaging heartbeat cadence and online staleness                |
| `MESSAGING_SOCKET_TICKET_TTL_SECONDS`                                    | API        | One-use tenant WebSocket ticket lifetime                        |
| `CONTROL_GRANT_TTL_SECONDS`                                              | API/worker | Wearer-granted camera custody lifetime                          |
| `SCREENSHOT_MAX_BYTES`                                                   | API        | Maximum verified screenshot upload response size                |
| `RECORDING_STAGING_DIR`, `RECORDING_EGRESS_MOUNT_PATH`                   | Worker/API | Derived worker path and Egress-visible mount path               |
| `RECORDING_UPLOAD_CHUNK_BYTES`, `RECORDING_MAX_ATTEMPTS`                 | Worker     | Chunked Cloudinary upload and retry policy                      |
| `CLOUDINARY_MAX_UPLOAD_BYTES`                                            | Worker     | Account upload ceiling; oversized recordings fail without retry |
| `WORKER_POLL_INTERVAL_MS`, `RETENTION_INTERVAL_MS`                       | Worker     | Durable job and retention sweep cadence                         |
| `VITE_API_URL`                                                           | Web build  | Non-secret API base URL only                                    |
| `VITE_MEDIA_PROVIDER`                                                    | Web build  | Fake preflight simulation or real browser devices               |

Cloudinary may be absent only in development/test when capture is not used; production requires the complete provider configuration and Redis. LiveKit fields are required whenever its adapter is selected. Never put Cloudinary/JWT/LiveKit secrets, database credentials, or `CLOUDINARY_URL` in a `VITE_*` variable.

## Architecture and security boundaries

Every user belongs to one organization. The access token resolves a request-scoped `TenantContext`; all tenant-owned repository operations include `organizationId`, while the global permissions guard enforces `@RequirePermissions()` metadata. Frontend `<Can>` checks improve the interface but are never treated as authorization.

A platform user is not a tenant user with an elevated flag. Platform entities have no `organizationId` and use independent credentials, access/refresh secrets, `aud: platform`, refresh sessions, permission tables, guards, MFA state, audit records, Axios client, Zustand store, cookie, and route shell. Tenant and device tokens are rejected by platform routes, and platform tokens are rejected by tenant and device routes. With no support-session mechanism in this phase, a platform user has no API path to tenant contacts, users, devices, calls, participants, assets, recordings, screenshots, media, or tenant audit.

Organization suspension is enforced at tenant login and refresh, on every authenticated tenant request, at device authentication/gateway access, call and media-token creation, and asset access. Suspension preserves data and provider assets but revokes refresh/device credentials and disconnects active device/media work. Deletion is a soft-delete plus grace-window schedule; the worker ends rooms, verifies provider deletion by immutable asset ID, then removes tenant rows in a retryable, idempotent order. Platform audit records survive tenant purge.

Passwords use Argon2 with a shared 12–128 character policy. Access JWTs are short lived, while refresh tokens are held in HTTP-only cookies and rotate on use. Refresh sessions belong to a family; replaying a rotated token revokes that family. A credential version is checked against the user row on every authenticated request, so password reset/change, disable/delete, and sign-out-everywhere invalidate existing access JWTs immediately. Mutations, sign-ins, invitation/recovery events, role changes, and asset access create append-only audit rows. Normal tenant resources are soft deleted.

Invitation and reset links put a 32-byte opaque token in the URL fragment. The browser removes that fragment from history before sending the token in a JSON body. PostgreSQL stores only a unique HMAC-SHA-256 digest keyed by `AUTH_TOKEN_SECRET`; raw tokens, complete token-bearing URLs, rendered email bodies, passwords, and provider secrets are neither persisted nor audited. Tokens are purpose-specific, single-use, expiring, replaced transactionally, and guarded by row locks on consumption.

Password recovery takes workspace slug plus email and always returns the same `202` response. Only active users in active organizations receive email. Provider failures remain operational evidence rather than an account-enumeration signal. Invitation delivery failures preserve the invited user and can be retried from **People**; resend revokes the prior link and creates a fresh delivery attempt.

Cloudinary is the only durable file provider in v1. The `AssetProvider` contract supports signed uploads, response verification, authenticated delivery signing, server-stream upload, and deletion. The production adapter scopes public IDs as `organizations/{organizationId}/calls/{callId}/{assetId}` and always uses authenticated delivery. A fake adapter keeps provider tests deterministic.

PostgreSQL stores only Cloudinary identifiers and metadata: immutable provider asset ID, public ID, resource/delivery type, version, format, content type, byte size, capture metadata, and status. It never stores file bytes, secrets, upload signatures, staging paths, or durable delivery URLs. Folder paths aid operations; authorization always begins with a tenant-scoped `CallAsset` lookup and `asset.download` permission check.

LiveKit webhooks—not browser claims—drive participant sessions and call activation/termination. Full recordings pass through a size-limited ephemeral volume shared only by Egress and the separate worker. See the architecture guide for failure recovery, firewall ports, production secret rotation, backup, and smoke procedures.

Persistent messaging is separate from consultation-room chat. PostgreSQL is authoritative for conversations, messages, membership, idempotency, and read cursors; Redis fans committed events and presence across API instances. The websocket accepts only short-lived one-use tickets obtained through authenticated REST. Disable/delete and organization suspension close live sockets immediately. See the [Phase 5 architecture guide](./docs/phase-5-architecture.md) for protocol, retention, metrics, and multi-instance verification.

## Commands

| Command                                                | Result                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------- |
| `npm run dev`                                          | Start API, worker, and web watchers                                 |
| `npm run build`                                        | Build every workspace                                               |
| `npm run typecheck`                                    | Type-check every workspace                                          |
| `npm run lint`                                         | Run API ESLint and web Oxlint                                       |
| `npm test`                                             | Run API unit and web component tests                                |
| `npm run test:e2e`                                     | Run PostgreSQL API integration tests, then Playwright browser tests |
| `npm run format`                                       | Format the workspace                                                |
| `npm run format:check`                                 | Verify formatting                                                   |
| `npm run db:schema:log`                                | Preview SQL needed to align PostgreSQL with the entities            |
| `npm run db:schema:sync`                               | Explicitly align PostgreSQL with the entities                       |
| `npm run db:seed`                                      | Create the demo tenant and operational records                      |
| `npm run platform:bootstrap-owner -w @realwear/api`    | Idempotently create or verify the initial platform owner            |
| `npm run backfill:contact-user-links -w @realwear/api` | Preview safe contact/user identity links                            |
| `npm run email:dev -w @realwear/api`                   | Preview backend React Email templates locally                       |

The API integration and Playwright suites use the disposable `consultation_test` database by default. API integration drops/recreates its schema; Playwright explicitly synchronizes and seeds that test database before starting its own API/web servers. Override with `PLAYWRIGHT_DATABASE_URL` only when it names another database you own and are willing to mutate.

This repository deliberately uses no database migrations. TypeORM entity metadata is the schema source of truth. For a shared deployment: stop API/worker writers, take and verify a `pg_dump` backup, point `DATABASE_URL` at an owned non-production clone and review `npm run db:schema:log`, explicitly approve and run `npm run db:schema:sync` once against the intended database, verify the resulting schema, then start the API and worker. Production runtime synchronization remains disabled; Compose starts `node dist/main` and never performs schema sync automatically. Never synchronize a database whose ownership or backup state is uncertain.

## Authentication workflows

1. An OrgAdmin opens **People**, selects one or more tenant roles, and sends an invitation. The user remains `invited`; no administrator-created password exists.
2. The email link opens `/accept-invitation#token=…`. The page validates without consuming, removes the fragment, and activates the account only after a compliant password is submitted. It then returns to login with the workspace prefilled.
3. `/forgot-password` accepts workspace plus email and shows a generic success state. `/reset-password#token=…` validates the one-time credential, changes the Argon2 hash, closes every session, and returns to login.
4. Every signed-in user can open **Security** to change their password, inspect bounded session metadata, revoke one browser, or sign out everywhere. Credential change and current/all-session revocation clear browser state and require login again.

Invitation resend and revoke are permission-checked tenant endpoints. Failed email attempts appear as `delivery failed`; an administrator retries with **Resend invitation**, which retires all older outstanding links. Password-reset delivery failure remains intentionally invisible to the public caller.

## Implemented surface

- Organization onboarding, settings, and a real readiness calculation
- Login, session restoration, rotating refresh, logout, and current-user API
- Tenant invitations with initial roles, resend/revoke/accept lifecycle, and delivery states
- Non-enumerating password recovery, authenticated password change, session ledger/revocation, and immediate credential-version invalidation
- Backend-owned React Email invitation/reset/change notices through fake or Resend providers, with safe persisted delivery evidence
- User administration, starter roles, role CRUD, permission matrix, last-OrgAdmin protection, and assignments
- Contact CRUD, contact-group CRUD/membership, and device CRUD
- Hashed single-use headset pairing, revocable device credentials, dedicated device JWTs, and WebSocket heartbeats
- Redis-fanned device rings/custody events with presence rebuilt from live sessions after restart
- Person-first user/contact identity mapping, unified server-owned target discovery and preview, logical invitees with multi-route delivery, immutable group expansion, device participants, and device-initiated calls
- Wearer-granted, time-boxed zoom/torch/capture custody with monotonic LiveKit data frames and action audits
- Voice-first native RealWear Kotlin source plus a device-protocol conformance harness
- Server pagination, sorting, search, supported filters, and column visibility
- Provider-isolated room creation, short-lived grants, same-org invitations, and strict call state machine
- Verified/idempotent media webhooks and authoritative participant/reconnect history
- Direct authenticated screenshot upload with server-side result verification
- LiveKit Egress recording jobs, chunked Cloudinary ingestion, backoff, and retention deletion
- Responsive pre-join/live room, persistent evidence rail, and protected asset gallery/playback
- Filterable audit viewer and health endpoints
- Separate MFA-protected platform identity, invitation, refresh-session, RBAC, and append-only audit models
- `/platform` console for overview, organization lifecycle, platform people/roles, operations, and platform audit
- Persistent same-tenant direct/group messaging with search, unread navigation badge, contact-group prefills, cursor history, optimistic retry, and receipts
- One-use-ticket WebSocket gateway with heartbeat presence, typing, Redis multi-instance fanout, reconnect recovery, throttles, and immediate revocation
- Role-aware tenant operational dashboard with explicit date ranges, prior-period comparisons, attention routing, readiness, evidence, and audit signals
- Aggregate-only platform adoption/workload dashboard with no tenant message, participant, identity, or audit content
- Exact-pinned, lazy-loaded TanStack Charts adapters with named charts, empty states, keyboard focus, and exact-value alternatives
- Platform-only atomic organization provisioning with the first `OrgAdmin` invitation and no public onboarding route
- Centrally enforced tenant suspension/reactivation plus soft deletion and resumable provider-aware purge
- Consistent validation/error envelopes, structured redacted logging, and Swagger
- Responsive shell, mobile navigation, keyboard focus, semantic states, cached mutations, and permission-aware actions

## Assumptions and boundaries

- A user belongs to exactly one organization.
- Organization onboarding is exclusively platform-controlled; there is no self-service organization creation route.
- Every onboarded organization receives the same capabilities. Billing, plans, quotas, differentiated access, payment providers, support sessions, impersonation, and cross-tenant access are not implemented in Phase 5.
- Workspace messages persist for the organization lifetime; asset `retentionDays` does not automatically delete chat content in this release.
- Contact groups prefill a fixed conversation membership snapshot. Later directory changes do not silently add or remove participants.
- Redis is optional only for single-process development/test. A replicated API deployment requires Redis and the documented two-instance websocket smoke.
- The fake email provider does not deliver to an inbox; production requires Resend configuration and a verified sending domain.
- Starter roles are cloned into each organization from the fixed permission catalog.
- User invitations are in-app and same-organization only. Device rings use the authenticated gateway; email and public join links are not connected.
- The native RealWear source is checked in, but this environment has no Android SDK or Gradle installation, so hardware APK validation remains a fleet/deployment step.
- The checked-in media/TURN key pair is local-development material. Rotate all deployment secrets and use a deployment-specific TLS/TURN config.
- Formal HIPAA/GDPR certification, BAAs/DPAs, E2EE, penetration testing, SSO, and data-residency guarantees remain explicit hardening work.

## Visual QA

Final captures are under `screenshots/`. The browser suite covers the established tenant administration and fake-media workflows, the platform lifecycle/MFA boundary, the organization dashboard on desktop/mobile, and a two-browser realtime messaging exchange with mobile master/detail. Real LiveKit/Cloudinary purge and load-balanced multi-instance Redis websocket smokes remain deployment checks.
