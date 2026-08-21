# Reusable Phase 1 design and implementation prompt

```text
Design and implement Phase 1 of the Virtual Consultation Platform from consultation-platform-spec.md as a complete backend and frontend administrative control panel. Treat the specification as the source of truth and build working software, not static mockups.

Scope Phase 1 to organization onboarding/settings, authentication, users, RBAC, contacts, contact groups and membership, devices, audit, health, read-only call/participant/asset foundations, and a Cloudinary-backed AssetProvider contract. Do not implement WebRTC, LiveKit rooms, capture, recording, headset software, or remote camera control.

Use a TypeScript workspace with:
- NestJS, TypeORM migrations, PostgreSQL, class-validator, Passport/JWT, rotating refresh sessions, Argon2, Swagger, and Pino for the API.
- React + Vite, Tailwind, local shadcn/Radix components, TanStack Query/Table, React Hook Form, Zod, React Router, Axios, and small Zustand session state for the web app.
- Docker Compose for local PostgreSQL, an environment example with no secrets, migrations, realistic seed data, shared checks, unit/integration/component/browser tests, and a complete README.

Use the $frontend-design skill at /Users/nishimweprince/.agents/skills/frontend-design/SKILL.md before designing or coding the interface. Read it completely and follow its two-pass process: first produce a compact plan covering tokens, typography, at least two layout alternatives with ASCII wireframes, and one signature element; then critique the plan for generic dashboard conventions and revise it before implementation.

Ground the design in a mission-control workspace for organization administrators and operators coordinating remote, hands-free field consultations. The dashboard has one job: show whether the organization is ready to conduct consultations and identify the next setup action. Use field white #F4F7FA, optical navy #14213D, signal blue #2764D7, instrument cyan #3B9FB8, caution amber #D9932E, and equipment slate #66748C. Use Barlow Condensed for restrained display/navigation, Source Sans 3 for body/forms, and IBM Plex Mono for identifiers, serials, timestamps, and audit data.

Make the organization readiness rail the signature element and derive every stage from real API data:
Organization → People → Permissions → Contacts → Devices → Ready.
Each incomplete stage must link to its concrete action. Use one meaningful rail-load transition, honor prefers-reduced-motion, and keep all other motion functional. Avoid KPI-card-grid dashboards, glassmorphism, decorative gradients, oversized marketing headings, excessive rounded cards/shadows, arbitrary labels, and color-only status communication.

Implement every REST endpoint in Section 10 under /api/v1. Resolve the tenant from the authenticated session into a request-scoped context and include organizationId in every tenant-owned query/mutation. Enforce a seeded resource.action permission catalog with @RequirePermissions() and a global guard; never depend on frontend checks. Add append-only audit records for auth events, mutations, role changes, sensitive reads, and asset access.

Cloudinary is the only durable file provider in v1 even though capture UI is out of scope. Implement production and fake AssetProvider adapters for signed upload parameters, result verification, authenticated signed access, server-stream upload, and deletion. Store only provider identifiers and metadata in PostgreSQL—never bytes, secrets, signatures, staging paths, CLOUDINARY_URL, or durable secure_url values. All access must start with a tenant-scoped asset lookup and asset.download authorization.

Build Login, Dashboard, Users, Roles/permission matrix, Contacts, Contact groups/membership, Devices, read-only Call history/detail with asset placeholder, Audit log, and Organization settings. Standardize the app shell, navigation, DataTable, filters/pagination, RHF fields, CRUD dialogs, confirmations, <Can>, status badges, and loading/empty/error/permission-denied states before duplicating feature patterns.

Finish the whole vertical slice. Run and pass migrations, seeds, formatting, linting, type-checking, production builds, backend unit/integration tests, frontend component tests, and at least one Playwright login-plus-complete-CRUD flow. Inspect desktop and mobile screenshots, refine visual problems, document assumptions and Cloudinary boundaries, and report only genuine remaining gaps.
```
