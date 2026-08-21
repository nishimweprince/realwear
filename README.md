# Virtual Consultation Platform — Phase 1

Phase 1 is a working administrative control plane for organizations preparing remote field consultations. It includes a tenant-scoped NestJS API, a responsive React control panel, PostgreSQL migrations and seed data, Cloudinary asset foundations, RBAC, audit history, and automated tests. It intentionally does **not** include WebRTC, LiveKit rooms, capture, recording, or headset software.

The source specification is [consultation-platform-spec.md](./consultation-platform-spec.md). The frontend exploration and critique are in [docs/phase-1-design-plan.md](./docs/phase-1-design-plan.md), and the reusable design/build prompt is in [docs/phase-1-implementation-prompt.md](./docs/phase-1-implementation-prompt.md).

## Workspace

```text
apps/api     NestJS control-plane API
apps/web     React + Vite control panel
docs         design plan and implementation prompt
screenshots  visual QA evidence
```

The API uses NestJS, TypeORM, PostgreSQL, Passport/JWT, Argon2, class-validator, Swagger, Pino, and the official Cloudinary SDK. The web app uses React, Vite, Tailwind, Radix-based local shadcn-style components, TanStack Query/Table, React Hook Form, Zod, Axios, React Router, and Zustand.

## Start locally

Prerequisites: Node.js 22+, npm 11+, and PostgreSQL 16+ (local or Docker Compose).

1. Install packages and create the environment file.

   ```bash
   npm install
   cp .env.example .env
   ```

2. Start PostgreSQL.

   ```bash
   docker compose up -d postgres
   ```

   The defaults expect database `consultation`, user `consultation`, password `consultation`, on port `5432`. Change `DATABASE_URL` if using another PostgreSQL instance.

3. Apply the schema and create demo data.

   ```bash
   npm run db:migration:run
   npm run db:seed
   ```

4. Start both applications.

   ```bash
   npm run dev
   ```

- Control panel: `http://localhost:5173`
- API: `http://localhost:3000/api/v1`
- Swagger UI: `http://localhost:3000/api/docs`
- Liveness: `http://localhost:3000/api/v1/health/live`
- Readiness: `http://localhost:3000/api/v1/health/ready`

The seed is idempotent for the demo workspace. Sign in with:

```text
Workspace: northstar
Email:     admin@northstar.example
Password:  ChangeMe123!
```

## Environment variables

| Variable                | Used by   | Purpose                                      |
| ----------------------- | --------- | -------------------------------------------- |
| `NODE_ENV`              | API       | `development`, `test`, or `production`       |
| `PORT`                  | API       | Listen port, default `3000`                  |
| `WEB_ORIGIN`            | API       | Exact CORS origin for the control panel      |
| `DATABASE_URL`          | API/tools | PostgreSQL connection string                 |
| `JWT_ACCESS_SECRET`     | API       | Access-token secret, at least 32 characters  |
| `JWT_REFRESH_SECRET`    | API       | Refresh-token secret, at least 32 characters |
| `JWT_ACCESS_TTL`        | API       | Short access-token lifetime, such as `15m`   |
| `JWT_REFRESH_TTL`       | API       | Refresh-session lifetime, such as `7d`       |
| `CLOUDINARY_CLOUD_NAME` | API       | Cloudinary product-environment name          |
| `CLOUDINARY_API_KEY`    | API       | Server-side Cloudinary API key               |
| `CLOUDINARY_API_SECRET` | API       | Server-only Cloudinary signing secret        |
| `VITE_API_URL`          | Web       | Optional API base URL override               |

Cloudinary variables may all be absent in development/test because Phase 1 exposes no upload UI. If any one is supplied, validation requires all three; production requires the complete provider configuration. Never put `CLOUDINARY_API_SECRET`, `CLOUDINARY_URL`, JWT secrets, or database credentials in a `VITE_*` variable.

## Architecture and security boundaries

Every Phase 1 user belongs to one organization. The access token resolves a request-scoped `TenantContext`; all tenant-owned repository operations include `organizationId`, while the global permissions guard enforces `@RequirePermissions()` metadata. Frontend `<Can>` checks improve the interface but are never treated as authorization.

Passwords use Argon2. Access JWTs are short lived, while refresh tokens are held in HTTP-only cookies and rotate on use; replaying an old refresh token is rejected. Mutations, sign-ins, call reads, role changes, and asset access create append-only audit rows. Normal tenant resources are soft deleted.

Cloudinary is the only durable file provider in v1. The `AssetProvider` contract supports signed uploads, response verification, authenticated delivery signing, server-stream upload, and deletion. The production adapter scopes public IDs as `organizations/{organizationId}/calls/{callId}/{assetId}` and always uses authenticated delivery. A fake adapter keeps provider tests deterministic.

PostgreSQL stores only Cloudinary identifiers and metadata: immutable provider asset ID, public ID, resource/delivery type, version, format, content type, byte size, capture metadata, and status. It never stores file bytes, secrets, upload signatures, staging paths, or durable delivery URLs. Folder paths aid operations; authorization always begins with a tenant-scoped `CallAsset` lookup and `asset.download` permission check.

## Commands

| Command                       | Result                                                              |
| ----------------------------- | ------------------------------------------------------------------- |
| `npm run dev`                 | Start API and web watchers                                          |
| `npm run build`               | Build every workspace                                               |
| `npm run typecheck`           | Type-check every workspace                                          |
| `npm run lint`                | Run API ESLint and web Oxlint                                       |
| `npm test`                    | Run API unit and web component tests                                |
| `npm run test:e2e`            | Run PostgreSQL API integration tests, then Playwright browser tests |
| `npm run format`              | Format the workspace                                                |
| `npm run format:check`        | Verify formatting                                                   |
| `npm run db:migration:run`    | Apply TypeORM migrations                                            |
| `npm run db:migration:revert` | Revert the latest migration                                         |
| `npm run db:seed`             | Create the demo tenant and operational records                      |

The API integration suite uses `consultation_test` by default and drops/recreates that database schema. The Playwright suite expects the seeded development database and reuses running API/web servers; otherwise its configuration starts them.

## Implemented Phase 1 surface

- Organization onboarding, settings, and a real readiness calculation
- Login, session restoration, rotating refresh, logout, and current-user API
- User CRUD, starter roles, role CRUD, permission matrix, and assignments
- Contact CRUD, contact-group CRUD/membership, and device CRUD
- Server pagination, sorting, search, supported filters, and column visibility
- Read-only call history, participant details, and Cloudinary asset placeholder
- Filterable audit viewer and health endpoints
- Consistent validation/error envelopes, structured redacted logging, and Swagger
- Responsive shell, mobile navigation, keyboard focus, semantic states, cached mutations, and permission-aware actions

## Assumptions and Phase 1 boundaries

- A user belongs to exactly one organization.
- Organization onboarding is public in the prototype so a first admin can be created; place an operator-controlled provisioning boundary around it before production use.
- Email delivery is not connected. `invited` users await a future invitation workflow; an `active` development user requires a temporary password.
- Starter roles are cloned into each organization from the fixed permission catalog.
- Calls and participants are seeded/read-only foundations. Media signaling, capture, recording, presence, and device pairing remain Phase 2/3 work.
- Cloudinary configuration and contract behavior are implemented and tested, but Phase 1 intentionally exposes no file-upload or capture UI.
- Compose starts PostgreSQL; API and web run through npm for fast iteration. Production containers and reverse-proxy/TLS configuration are deployment work.

## Visual QA

Final captures are under `screenshots/`: the desktop/mobile readiness dashboard, desktop permission matrix, and mobile people roster. Desktop and mobile routes were also checked for horizontal overflow and navigation behavior.
