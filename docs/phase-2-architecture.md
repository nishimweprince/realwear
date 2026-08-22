# Phase 2 communication architecture

Phase 2 adds real-time, same-organization consultations without moving media through the NestJS control plane. LiveKit is the v1 SFU, Coturn supplies relay fallback, Cloudinary remains the only durable asset store, and PostgreSQL remains the authoritative business/audit store.

## Runtime boundary

```text
Browser ── HTTPS ──> Caddy ──> React web
   │                    ├─────> NestJS API ──> PostgreSQL
   │                    └─ WS ─> LiveKit ─────> Redis
   ├──── WebRTC media ─────────> LiveKit / Coturn
   └──── signed image upload ──> Cloudinary

LiveKit ── signed raw webhook ─> API
LiveKit Egress ── MP4 ──> ephemeral staging volume ──> worker
worker ── chunked authenticated upload ──> Cloudinary
worker ── verified metadata / retention result ──> PostgreSQL
```

The API creates rooms, issues five-minute participant grants, validates raw signed webhooks, and stores lifecycle metadata. It never proxies audio, video, screenshots, or recordings. `MediaProvider` isolates LiveKit-specific operations from call business logic; fake media and asset adapters keep integration tests deterministic.

## Call and invitation lifecycle

- Every new call requires an immutable 1–500 character agenda. Agenda-driven recipient queues are derived from actionable invitations rather than stored as a parallel lifecycle; see [consultation-queues-architecture.md](./consultation-queues-architecture.md).
- `created -> ringing` occurs only after the media provider creates the room. Provider setup failure compensates by ending the room when possible and marks the call `failed`.
- Invitations are limited to active users in the initiating user’s organization and expire after 15 minutes by default. Each participant receives their own token only after accepting/joining.
- The host’s provider-confirmed join is logged, but the call remains `ringing`. The first invited participant’s verified media webhook moves it to `active` and sets `startedAt`.
- Duplicate webhook event IDs are ignored. Reconnects create new participant sessions keyed by provider SID. Out-of-order leaves cannot manufacture a join.
- Host end is idempotent. A verified provider room-finished event also closes remaining participant sessions and moves a non-terminal call to `ended` or `failed` as appropriate.

Tokens are returned only in create/join responses and are never persisted. Grants are room-scoped, identity-scoped, short-lived, publish/subscribe only, and do not permit room administration or data publishing.

## Evidence flows

### Screenshots

1. An authorized participant requests a pending asset and narrowly scoped signed Cloudinary upload parameters.
2. The browser captures a current video frame and uploads it directly with `type=authenticated`.
3. The API treats the browser result as untrusted. It verifies the response signature, expected public ID, image resource type, authenticated delivery, MIME/format allowlist, byte limit, call/tenant ownership, and finalization idempotency.
4. The asset becomes ready only after verification. The API stores identifiers and metadata, never the returned delivery URL or upload signature.

### Full recording

The first remote join creates one recording asset/job and requests one room-composite MP4 from Egress. Egress writes `{assetId}.mp4` into the staging mount. A separate worker claims durable database jobs, checks that the staging target is a non-empty regular file, performs a chunked authenticated Cloudinary upload, verifies immutable `asset_id`, expected public ID, MP4 type/format, and exact byte count, then commits ready metadata before removing the temporary file.

Failures remain in `retry` with exponential backoff. After the configured attempt ceiling, the job and asset become operator-recoverable `failed` records. A process restart is safe because job ownership and progress are stored in PostgreSQL; staging paths are derived from asset IDs and are never persisted or returned.

### Protected access and retention

The gallery requests `/assets/:id/access` only when a ready item is opened. That endpoint rechecks tenant scope and `asset.download`, appends an audit event, and returns a five-minute authenticated Cloudinary URL. The browser holds it only in component state and refreshes shortly before expiry.

Retention scans ready assets against `Organization.settings.retentionDays`. It deletes by immutable Cloudinary `asset_id`; `deleted` and provider `not found` are both successful idempotent outcomes. The database is marked deleted only after provider confirmation. Partial failures remain ready for the next sweep and produce a non-secret audit event.

## Compose deployment

[`compose.yaml`](../compose.yaml) pins PostgreSQL, Redis, LiveKit, Coturn, LiveKit Egress, API, worker, web, and Caddy images. The recording volume is a 4 GiB memory-backed, size-limited volume shared only by Egress and the worker. On Azure, replace that local prototype volume with a quota-controlled directory on an encrypted managed disk; retain the same two-service mount boundary.

The committed LiveKit and TURN credentials are development-only and intentionally match `.env.example`. Before any shared deployment:

1. Rotate JWT, LiveKit, TURN, database, and Cloudinary credentials through Azure Key Vault/environment injection. Update the LiveKit key map, Egress/API environment, webhook key, and TURN shared secret atomically.
2. Set `APP_DOMAIN`, `WEB_ORIGIN`, and the public `LIVEKIT_WS_URL` to the TLS hostname. Set `rtc.use_external_ip: true`, the external TURN hostname, and TURN/TLS certificates in a deployment-specific LiveKit/Coturn config.
3. Allow TCP 80/443, LiveKit TCP 7881, LiveKit UDP 50000–50100, TURN TCP/UDP 3478 (or production TURN/TLS 5349/443), and TURN relay UDP 49160–49200 in the VM firewall and Azure NSG. PostgreSQL and Redis must remain private.
4. Confirm the Cloudinary product environment supports authenticated image/video delivery, expected recording sizes/durations, backup/export, region, and bandwidth. Do not put production health data in it until legal/vendor review is complete.

Start the full stack with `docker compose up --build -d`. Caddy provisions local HTTPS for `localhost`; production hostnames use ACME automatically when DNS and ports are correct. Run `docker compose config` before deployment and inspect service health with `docker compose ps`.

## Smoke and recovery checklist

- Run migrations and the idempotent seed, then sign in as the demo admin and operator in separate browsers.
- Start a video consultation, accept the in-app invite, grant camera/microphone access, and confirm both browsers connect.
- Start two consultations with distinct agendas for one recipient, confirm FIFO order, switch and rejoin without ending either call, and verify a rejected target leaves the current room connected.
- Confirm PostgreSQL changes `ringing -> active`, records distinct participant SIDs, and accepts a duplicate webhook only once.
- In screenshot mode, capture a still, open it from the evidence rail, and verify Cloudinary reports authenticated delivery.
- In full mode, confirm Egress writes an MP4, the worker marks the job completed, the staging file disappears, and protected playback opens.
- End twice and confirm one terminal call result. Temporarily stop Cloudinary access to observe retry/backoff, restore it, and confirm recovery.
- An optional real-LiveKit smoke is intentionally separate from deterministic CI because it requires Docker, open UDP/TURN ports, browser media devices, and Cloudinary credentials.

Back up PostgreSQL with scheduled encrypted `pg_dump` snapshots and rehearse restore to an isolated database. Cloudinary files require a separately tested provider export/backup and recovery procedure; a database restore alone does not restore media. For rollback, stop API/worker writes, retain PostgreSQL and staging volumes, deploy the prior images, and revert only the latest migration if its new rows are no longer needed and a verified backup exists.
