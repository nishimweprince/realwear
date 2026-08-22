# Agenda-driven consultation queues

Agenda-driven queues extend the existing Phase 2/3 call and invitation lifecycle; they do not introduce a second call state machine. Every newly created portal or device call has an immutable, trimmed plain-text `agenda` of 1–500 characters. `Call.agenda` remains nullable only so pre-feature history can still be read and is rendered as `Agenda not recorded`.

## Domain and lifecycle invariants

- `CallInvitation` remains the durable source of who is waiting. There is no `Queue`, queue-position, hold, or transfer entity and no new `CallStatus`.
- A user queue contains that user's non-terminal `invited` or `accepted` deliveries whose calls are `ringing` or `active`, ordered by invitation `createdAt ASC, id ASC`. The stable id tie-breaker makes FIFO deterministic.
- Expiry remains the existing 15-minute invitation TTL. An unjoined invitation can expire after another invitee activates the call; a joined/accepted route remains available for rejoin until the call ends.
- Calls stay independent. Leaving or switching a participant session does not end either call while another participant remains. Only the existing terminal rules close a call.
- Client ownership is local: one browser tab or headset has one connected room. The API deliberately has no organization-wide or principal-wide single-room lock, so another browser session can remain in a different consultation.

## API contract

`POST /calls`, `POST /calls/preview`, and device-authenticated `POST /device/calls` require the agenda. Validation rejects missing, non-string, whitespace-only, or more-than-500-character values before any room or invitation is created. The normalized agenda is stored on `Call`, returned by preview/create/detail/history, included in history search, and published in `call.ring` with the caller display name.

`GET /calls/queue` requires `call.join` and returns a purpose-built projection rather than exposing participant internals:

- invitation/call ids, immutable agenda and legacy marker;
- mode, capture setting, invitation/call state, created/expiry timestamps;
- caller principal type, display name, and endpoint label;
- a derived `join`, `switch`, `rejoin`, or `none` action plus the current marker.

`POST /calls/:id/leave` requires `call.join`. It is idempotent for the actor's open participant session and accepts an optional `switchToCallId`. The target is tenant-scoped, non-terminal, and authorized for that user before the source participant is closed. Successful state changes append `call.left`; an actual source-to-target transition also appends `call.switched`. Repeated leave requests do not manufacture duplicate lifecycle changes or audit evidence.

## Failure-safe client switch

```text
current room stays connected
        |
        v
POST target /join ── rejected ──> show error; current room unchanged
        |
        v
POST current /leave { switchToCallId }
        | failed
        ├────────────> leave speculative target; retain current UI/media
        v
navigate with target media grant + reuse selected camera/microphone
```

This order makes authorization failure non-destructive. On success the old media component unmounts only after the target token exists and the source leave is recorded. The former call remains in the FIFO ledger as `Rejoin`/`Switch` while it remains active. A page refresh intentionally returns to device preflight because short-lived media grants and browser media ownership are not persisted.

## Surfaces

The portal treats the queue as a dispatch ledger, with agenda as the row heading and caller, endpoint, expiry, mode, and capture as supporting evidence. Outside a room it appears as a compact incoming-work ledger. In a live room it occupies the right rail on wide screens and an accessible dialog drawer on narrow screens. Loading, empty, retryable error, switching-progress, and failure-recovery states are explicit; motion is limited to a spinner with a reduced-motion override.

The RealWear flow remains voice-only. After `Call {target}`, the wearer chooses one compile-time quick agenda with `Agenda {choice}`. The full agenda is sent to the same device call endpoint and leads waiting, ringing, and active screens. The ring event carries agenda and caller name, so neither the browser-enrolled device nor native headset needs a second lookup during the expiring invitation window.

## Operations and verification

This feature adds one nullable column through the repository's development schema synchronization; production synchronization remains disabled. It adds no container, Redis structure, websocket, media-provider behavior, or migration framework. PostgreSQL still owns durable call/invitation truth, Redis remains disposable gateway fan-out, and LiveKit webhooks remain authoritative for attendance.

Deterministic verification covers agenda DTO boundaries, FIFO and tenant isolation, two independent callers, switch/rejoin without ending either call, idempotent leave, history search, device-originated agenda projection, queue loading/empty/error/action states, gateway payload parsing, and reduced-motion progress. Real LiveKit/TURN/device verification remains the existing optional smoke path.
