# FIELDLINE Virtual Consultation Platform — Phase 3 + Auth Management

Phase 3 is a working headset and remote-control vertical slice: RealWear endpoints can be provisioned as separate device principals, report authoritative presence, ring and initiate consultations, join through LiveKit, and accept time-boxed camera instructions only after wearer approval. The platform now also includes the tenant invitation, password recovery/change, session-management, React Email, and Resend delivery vertical slice while preserving every Phase 1–3 workflow.

The source specification is [consultation-platform-spec.md](./consultation-platform-spec.md). Phase 2’s runtime/security design is in [docs/phase-2-architecture.md](./docs/phase-2-architecture.md), and its two-pass visual design note is in [docs/phase-2-design-note.md](./docs/phase-2-design-note.md). Phase 3 is defined by [docs/phase-3-architecture.md](./docs/phase-3-architecture.md), [docs/phase-3-design-note.md](./docs/phase-3-design-note.md), and [docs/phase-3-implementation-prompt.md](./docs/phase-3-implementation-prompt.md). The current identity and invitation model is documented in [docs/person-first-consultation-architecture.md](./docs/person-first-consultation-architecture.md).

## Workspace

```text
apps/api     NestJS control-plane API
apps/web     React + Vite control panel
apps/headset-android  Native voice-first RealWear reference client
docs         design plan and implementation prompt
screenshots  visual QA evidence
```

The API uses NestJS, TypeORM, PostgreSQL, Passport/JWT, Argon2, class-validator, Swagger, Pino, and the official Cloudinary SDK. The web app uses React, Vite, Tailwind, Radix-based local shadcn-style components, TanStack Query/Table, React Hook Form, Zod, Axios, React Router, and Zustand.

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

### Transactional email locally

`EMAIL_PROVIDER=fake` is the default development and test boundary. It renders the backend-owned React Email component to HTML and plain text, persists safe delivery evidence, and captures the message in memory without making a network request. User creation is invitation-only: choose at least one role in **People**, then use the link captured by a test fixture or switch to Resend for an actual mailbox.

Preview all templates during development with:

```bash
npm run email:dev -w @realwear/api
```

The preview server runs on `http://localhost:3002`. Preview data is representative only; the API renders the same source-controlled components again at send time.

For real delivery, verify a sending domain in Resend, create an API key scoped to sending, and set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and `EMAIL_FROM` to an address on that domain. `EMAIL_REPLY_TO` is optional. Production validation rejects the fake provider or an absent key. A verified domain, authorized recipient, and actual inbox delivery are external deployment checks—not proven by the local suite.

## Environment variables

| Variable                                                               | Used by    | Purpose                                                |
| ---------------------------------------------------------------------- | ---------- | ------------------------------------------------------ |
| `DATABASE_URL`, `REDIS_URL`                                            | API/worker | PostgreSQL authority and LiveKit/worker coordination   |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`                              | API        | Distinct secrets of at least 32 characters             |
| `DEVICE_JWT_SECRET`                                                    | API        | Dedicated device-principal signing secret              |
| `AUTH_TOKEN_SECRET`                                                    | API        | Dedicated HMAC secret for invitation/reset digests     |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`                                     | API        | Deterministic fake delivery or production Resend       |
| `EMAIL_FROM`, `EMAIL_REPLY_TO`                                         | API        | Verified sender and optional support reply address     |
| `APP_PUBLIC_URL`                                                       | API        | Trusted base for fragment-based email action links     |
| `USER_INVITATION_TTL_SECONDS`, `PASSWORD_RESET_TTL_SECONDS`            | API        | 72-hour invitation and 30-minute recovery defaults     |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | API/worker | Sole durable asset provider and signing credentials    |
| `MEDIA_PROVIDER`                                                       | API        | `fake` for deterministic development/test or `livekit` |
| `LIVEKIT_API_URL`, `LIVEKIT_WS_URL`                                    | API        | Internal server API and public browser signaling URLs  |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`                                | API/Egress | Room API, token, and default webhook signing pair      |
| `LIVEKIT_WEBHOOK_KEY`, `LIVEKIT_WEBHOOK_SECRET`                        | API        | Optional dedicated webhook verification pair           |
| `LIVEKIT_TOKEN_TTL_SECONDS`, `CALL_INVITATION_TTL_SECONDS`             | API        | Short-lived room grant and invitation lifetimes        |
| `DEVICE_PROVISIONING_CODE_TTL_SECONDS`, `DEVICE_ACCESS_TTL_SECONDS`    | API        | One-time pairing and device access-token lifetimes     |
| `DEVICE_HEARTBEAT_INTERVAL_SECONDS`, `DEVICE_OFFLINE_AFTER_SECONDS`    | API/worker | Gateway heartbeat cadence and presence staleness       |
| `CONTROL_GRANT_TTL_SECONDS`                                            | API/worker | Wearer-granted camera custody lifetime                 |
| `SCREENSHOT_MAX_BYTES`                                                 | API        | Maximum verified screenshot upload response size       |
| `RECORDING_STAGING_DIR`, `RECORDING_EGRESS_MOUNT_PATH`                 | Worker/API | Derived worker path and Egress-visible mount path      |
| `RECORDING_UPLOAD_CHUNK_BYTES`, `RECORDING_MAX_ATTEMPTS`               | Worker     | Chunked Cloudinary upload and retry policy             |
| `WORKER_POLL_INTERVAL_MS`, `RETENTION_INTERVAL_MS`                     | Worker     | Durable job and retention sweep cadence                |
| `VITE_API_URL`                                                         | Web build  | Non-secret API base URL only                           |
| `VITE_MEDIA_PROVIDER`                                                  | Web build  | Fake preflight simulation or real browser devices      |

Cloudinary may be absent only in development/test when capture is not used; production requires the complete provider configuration and Redis. LiveKit fields are required whenever its adapter is selected. Never put Cloudinary/JWT/LiveKit secrets, database credentials, or `CLOUDINARY_URL` in a `VITE_*` variable.

## Architecture and security boundaries

Every user belongs to one organization. The access token resolves a request-scoped `TenantContext`; all tenant-owned repository operations include `organizationId`, while the global permissions guard enforces `@RequirePermissions()` metadata. Frontend `<Can>` checks improve the interface but are never treated as authorization.

Passwords use Argon2 with a shared 12–128 character policy. Access JWTs are short lived, while refresh tokens are held in HTTP-only cookies and rotate on use. Refresh sessions belong to a family; replaying a rotated token revokes that family. A credential version is checked against the user row on every authenticated request, so password reset/change, disable/delete, and sign-out-everywhere invalidate existing access JWTs immediately. Mutations, sign-ins, invitation/recovery events, role changes, and asset access create append-only audit rows. Normal tenant resources are soft deleted.

Invitation and reset links put a 32-byte opaque token in the URL fragment. The browser removes that fragment from history before sending the token in a JSON body. PostgreSQL stores only a unique HMAC-SHA-256 digest keyed by `AUTH_TOKEN_SECRET`; raw tokens, complete token-bearing URLs, rendered email bodies, passwords, and provider secrets are neither persisted nor audited. Tokens are purpose-specific, single-use, expiring, replaced transactionally, and guarded by row locks on consumption.

Password recovery takes workspace slug plus email and always returns the same `202` response. Only active users in active organizations receive email. Provider failures remain operational evidence rather than an account-enumeration signal. Invitation delivery failures preserve the invited user and can be retried from **People**; resend revokes the prior link and creates a fresh delivery attempt.

Cloudinary is the only durable file provider in v1. The `AssetProvider` contract supports signed uploads, response verification, authenticated delivery signing, server-stream upload, and deletion. The production adapter scopes public IDs as `organizations/{organizationId}/calls/{callId}/{assetId}` and always uses authenticated delivery. A fake adapter keeps provider tests deterministic.

PostgreSQL stores only Cloudinary identifiers and metadata: immutable provider asset ID, public ID, resource/delivery type, version, format, content type, byte size, capture metadata, and status. It never stores file bytes, secrets, upload signatures, staging paths, or durable delivery URLs. Folder paths aid operations; authorization always begins with a tenant-scoped `CallAsset` lookup and `asset.download` permission check.

LiveKit webhooks—not browser claims—drive participant sessions and call activation/termination. Full recordings pass through a size-limited ephemeral volume shared only by Egress and the separate worker. See the architecture guide for failure recovery, firewall ports, production secret rotation, backup, and smoke procedures.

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
| `npm run backfill:contact-user-links -w @realwear/api` | Preview safe contact/user identity links                            |
| `npm run email:dev -w @realwear/api`                   | Preview backend React Email templates locally                       |

The API integration suite uses `consultation_test` by default and drops/recreates that database schema. The Playwright suite expects the seeded development database and reuses running API/web servers; otherwise its configuration starts them.

This repository deliberately uses no database migrations. TypeORM entity metadata is the schema source of truth. For shared deployment, review `npm run db:schema:log` against an owned non-production/staging database, then run the explicitly approved `npm run db:schema:sync`. Never point schema synchronization at a database whose ownership or backup state is uncertain.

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
- Consistent validation/error envelopes, structured redacted logging, and Swagger
- Responsive shell, mobile navigation, keyboard focus, semantic states, cached mutations, and permission-aware actions

## Assumptions and boundaries

- A user belongs to exactly one organization.
- Organization onboarding is public in the prototype so a first admin can be created; place an operator-controlled provisioning boundary around it before production use.
- The fake email provider does not deliver to an inbox; production requires Resend configuration and a verified sending domain.
- Starter roles are cloned into each organization from the fixed permission catalog.
- User invitations are in-app and same-organization only. Device rings use the authenticated gateway; email and public join links are not connected.
- The native RealWear source is checked in, but this environment has no Android SDK or Gradle installation, so hardware APK validation remains a fleet/deployment step.
- The checked-in media/TURN key pair is local-development material. Rotate all deployment secrets and use a deployment-specific TLS/TURN config.
- Formal HIPAA/GDPR certification, BAAs/DPAs, E2EE, penetration testing, SSO, and data-residency guarantees remain explicit hardening work.

## Visual QA

Final captures are under `screenshots/`. The browser suite covers the established administration flow plus a two-context fake-media consultation lifecycle; the optional real-LiveKit smoke remains separate because it requires Docker, network ports, media devices, and Cloudinary credentials.
