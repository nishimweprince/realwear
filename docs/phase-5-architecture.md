# Phase 5 messaging and operational insight architecture

Phase 5 adds durable workspace messaging and role-aware operational dashboards without weakening FIELDLINE's three principal boundaries. Tenant users can communicate only with active users in their own organization. Platform users see aggregate adoption and workload counts only; there is no platform route for message bodies, conversation membership, participant identity, or tenant audit content.

## Messaging model and authority

PostgreSQL is authoritative for `Conversation`, `ConversationParticipant`, `Message`, and `MessagingSocketTicket`. A direct conversation has a stable sorted `directKey`; a partial unique index on `(organizationId, directKey)` prevents duplicate active threads under races. Group membership is expanded to an explicit participant snapshot when the conversation is created. Later contact-group edits do not silently change that conversation.

Every persistence lookup includes `organizationId` or starts from the caller's participant row. Only active same-tenant users can be added. Messages accept a caller-generated UUID `clientMessageId`; the unique `(organizationId, senderUserId, clientMessageId)` key makes a retry return the committed message instead of creating a duplicate. History and conversation lists use opaque timestamp-plus-id cursors, not unstable offsets.

Read state is a per-participant monotonic `lastReadMessageId`/`lastReadAt` cursor. Unread counts compare messages from other senders against that cursor. A receipt event is emitted only after the cursor is persisted. Message bodies are never copied into tenant or platform audit context.

The normal tenant retention assumption is deliberately simple: messages and conversations live for the organization lifetime and use the shared soft-delete model. This release does not expire message content from `organization.settings.retentionDays`, which remains the evidence-asset policy. Organization purge removes messaging rows through cascading tenant deletion. A future content-retention policy must define legal hold, export, participant notification, and unread-cursor behavior before adding an automated sweep.

## REST contract

All routes are under `/api/v1/messaging` and appear under the **Messaging** Swagger tag:

| Method and path                    | Permission                  | Purpose                                                     |
| ---------------------------------- | --------------------------- | ----------------------------------------------------------- |
| `GET /directory`                   | `conversation.create`       | Active tenant people and contact-group participant prefills |
| `GET /conversations`               | `message.read`              | Cursor-paginated conversation summaries and unread counts   |
| `POST /conversations`              | `conversation.create`       | Create a group or resolve the unique direct thread          |
| `GET /conversations/:id`           | `message.read` + membership | One conversation summary                                    |
| `GET /conversations/:id/messages`  | `message.read` + membership | Cursor-paginated durable history and receipt state          |
| `POST /conversations/:id/messages` | `message.send` + membership | Idempotent message commit                                   |
| `PATCH /conversations/:id/read`    | `message.read` + membership | Advance the caller's read cursor                            |
| `GET /unread-count`                | `message.read`              | Navigation badge total                                      |
| `POST /gateway-ticket`             | `message.read`              | Short-lived, one-use WebSocket ticket                       |

Starter policy grants OrgAdmin all messaging permissions, Operator read/send/create, and Viewer read only. `conversation.manage` is reserved for later participant/title administration; this release never implies it from send access.

## WebSocket protocol

The browser first authenticates over REST and exchanges its tenant access token for an opaque one-use ticket. It opens `/messaging-gateway?ticket=…`; the ticket is stored only as SHA-256, expires after 60 seconds by default, and is atomically consumed. The gateway re-loads active user, active organization, roles, and `message.read` before accepting the upgrade.

Server events are JSON:

- `connection.ready`: heartbeat cadence, server time, and currently online shared peers;
- `message.created`: committed message projection and conversation id;
- `message.receipt.updated`: persisted read cursor;
- `presence.changed`: shared peer id and online boolean;
- `typing.started` / `typing.stopped`: ephemeral membership-checked signal;
- `conversation.created`: conversation snapshot for its fixed participants;
- `gateway.error`: bounded protocol code, never an exception or tenant content.

Client frames are `heartbeat`, `typing.started`, and `typing.stopped`. Frames are size-limited; typing is rate-limited and requires current conversation membership. Heartbeats refresh session presence. A missed event is not a data-loss condition: reconnect creates a fresh ticket, then React Query invalidates and reconciles from REST history using `clientMessageId`.

Redis provides cross-instance pub/sub and per-user sorted-set presence when `REDIS_URL` is configured. Without Redis, one API process uses deterministic in-memory dispatch for local development and tests. Production requires Redis plus sticky-independent websocket routing: any API instance may accept any connection because committed events fan out through `fieldline:messaging-events`. Before adding an API replica, run a two-instance smoke in the target environment: connect one user to each instance, verify bidirectional message/typing/presence, kill one instance, reconnect, and recover the missed message from REST.

Disable/delete and organization suspension call the gateway immediately, closing matching sockets with code `4001`; ticket consumption also re-checks state. The periodic sweep is defense in depth for stale heartbeats and state changes from another process.

## Dashboard data contract

`GET /api/v1/dashboard/summary?range=7d|30d|90d&timezone=…` returns `generatedAt`, the explicit range, metric definitions, attention items, and permission-filtered sections. It uses database aggregates rather than loading row collections. Current and prior windows are equal length and half-open. A comparison is `null` when the prior value is zero, avoiding a fabricated percentage.

Tenant sections include consultation flow/outcomes/active-now/medians, device availability, people, contact directory, messaging activity/unread, evidence state, readiness, and recent audit. A section is omitted when the caller lacks its source permission. Attention items are derived from only the included sections, so a hidden domain cannot leak through a warning count.

`GET /api/v1/platform/metrics` adds aggregate tenant-user, device, conversation, message, and 30-day consultation trend counts. It contains no tenant names in the trend, user/contact identities, participant records, message bodies, or audit content. Platform and tenant dashboards remain separate clients, stores, route trees, and token audiences.

Metric semantics are returned in `definitions` and displayed in the UI. Dates are bucketed using the requested IANA timezone for tenant operations; platform trends use UTC so fleet totals are stable across operators.

## Chart integration and interface boundary

TanStack Charts is pinned exactly at `0.14.0`. Its current release is pre-alpha, so all package imports and option construction are isolated in `apps/web/src/components/charts`. Feature pages pass stable FIELDLINE projections to `ActivityChart` and `HorizontalBarChart`; they do not know the package API. This makes a future chart upgrade or replacement a two-file change.

Charts are lazy-loaded below the operational pulse. Each has a programmatic name and description, keyboard-focusable SVG, intentional empty state, and an exact-value disclosure/list outside the graphic. Color is supplementary, not the only encoding. The dashboard keeps the established FIELDLINE shell, typography, blue/teal/amber palette, and dense operational tone; the signature element is the narrow multi-signal **operational pulse** rail rather than a generic KPI-card grid.

## Failure and recovery

- A failed optimistic send remains visible with **Retry** and reuses the same `clientMessageId`.
- A websocket outage reports degraded state while REST history and sending remain authoritative.
- An invalid/used ticket is rejected with HTTP 401 before upgrade; the client requests another ticket with bounded exponential backoff.
- Empty date ranges render a defined empty chart state and exact zero instruments.
- Dashboard query failure keeps the existing shell and offers an explicit retry.
- Redis loss degrades a single instance to local dispatch; a multi-instance production deployment must alert because cross-instance ephemeral delivery is then unavailable. Durable messages remain recoverable from PostgreSQL.

## Verification boundary

The API integration suite drops and recreates `consultation_test` and covers tenant isolation, direct-thread races through uniqueness, idempotency, cursor history, permission denial, one-use tickets, presence, typing, committed delivery, receipts, reconnect recovery, disabled/suspended disconnects, dashboard section filtering, and content-free platform aggregates. Web component tests cover chart empty/single/large/long-label cases and provider state. Playwright uses two browser contexts for a real message exchange and captures desktop/mobile messaging and dashboard evidence.

The repository cannot prove load-balancer upgrade behavior, managed Redis failover, deployment alerting, or multi-region latency. Those remain deployment checks using the two-instance smoke above.
