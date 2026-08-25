# Phase 5 implementation handoff

## Delivered surface

- Durable same-organization direct and group conversations with fixed participant snapshots.
- Cursor history, unread counts, monotonic read receipts, idempotent sends, and soft-delete-ready entities.
- Authenticated `/messaging-gateway` with one-use tickets, heartbeats, presence, typing, Redis fanout, reconnect recovery, throttles, and immediate user/tenant revocation.
- Responsive two/three-pane messaging UI with search, new-conversation composition, contact-group prefills, optimistic reconciliation, failure/retry, typing, presence, and read state.
- Permission-filtered tenant operational snapshot with 7/30/90-day ranges, prior-period comparisons, explicit definitions, attention routing, readiness, and audit signals.
- Content-free platform adoption/workload aggregates.
- Exact pinned TanStack Charts adapters, lazy loading, accessible descriptions/exact values, and deterministic empty states.
- Idempotent Northstar sample direct/group conversations and messages.

## Configuration

`MESSAGING_HEARTBEAT_INTERVAL_SECONDS` defaults to `25`, `MESSAGING_PRESENCE_TTL_SECONDS` to `75`, and `MESSAGING_SOCKET_TICKET_TTL_SECONDS` to `60`. Production requires a valid `REDIS_URL`; local/test mode can use one process without Redis. No raw websocket ticket is stored or logged.

The tenant web client sends live message commands over `/messaging-gateway`; the REST message POST remains a compatibility surface rather than the browser fallback. Initial thread history and authenticated-session reconciliation remain REST reads, ensuring messages committed while a recipient was offline appear after login. The unsent outbox is intentionally memory-only, so reconnects retry idempotently during the current page session without persisting message bodies to browser storage.

## Schema rollout

This repository uses TypeORM entity metadata rather than migrations. Stop writers, back up PostgreSQL, run `npm run db:schema:log` against an owned clone, review the conversation/participant/message/ticket tables and indexes, then explicitly run `npm run db:schema:sync`. Production runtime synchronization remains disabled. Run `npm run db:seed` afterward only where demo data is appropriate.

## Verification commands

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e -w @realwear/api
npm run test:e2e -w @consultation/web
npm run build
npm run format:check
```

The browser suite writes Phase 5 desktop/mobile captures under `screenshots/`. Deployment verification must additionally use two API instances behind the real load balancer with Redis enabled, one websocket on each instance, deliberate instance termination, and REST recovery after reconnect.

## Operational checks

- Alert on Redis connection errors, repeated websocket reconnects, gateway `4000/4001` close rates, message-send 5xx rates, ticket rejection spikes, and dashboard query latency.
- Keep PostgreSQL and Redis clocks synchronized; ticket expiry, heartbeats, presence scores, and time buckets depend on credible time.
- Dashboard aggregates should be query-plan reviewed with production-scale data. Current indexes cover message/conversation cursors; add measured indexes rather than speculative ones.
- Message content retention is organization-lifetime in this release. Do not repurpose asset `retentionDays` for chat without a reviewed legal-hold/export policy.
- The platform console must remain aggregate-only. Any request to show tenant names beside message or participant metrics is a trust-boundary change, not a harmless dashboard enhancement.
