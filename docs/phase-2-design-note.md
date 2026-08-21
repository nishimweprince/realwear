# Phase 2 communication design note

## Product grounding

- **Subject:** authenticated, organization-scoped expert consultations for field operations.
- **Audience:** operators starting a consultation and invited colleagues joining from a browser.
- **Single job:** move a user from a verified invitation and device check into an observable consultation, then make its evidence safely reviewable.
- **Character:** the Phase 1 serene-blue control panel becoming a live instrument without turning into a consumer video-chat surface.

## Pass 1 — exploration

### Compact token system

The existing refined tokens remain authoritative so the communication slice reads as one product:

| Token        | Value     | Phase 2 role                                     |
| ------------ | --------- | ------------------------------------------------ |
| Cloud        | `#F6F9FB` | Lobby and history background                     |
| Paper        | `#FFFFFF` | Device checks, invitations, and gallery surfaces |
| Deep bay     | `#173B57` | Room frame, navigation, and primary text         |
| Serene blue  | `#3F7CA6` | Primary actions, focus, and active controls      |
| Water wash   | `#EAF2F7` | Selection, quiet participant states, and hover   |
| Harbor slate | `#667987` | Device details, timestamps, and secondary status |

Verified presence continues to use muted sea glass (`#4F8795`), attention uses ochre (`#A8742A`), and denial/failure uses mineral red (`#A54B4B`). Capture state is never communicated by color alone.

### Type

- **Interface and headings — DM Sans 400/500/600:** continue the user’s current refinement; restrained weight changes and spacing provide hierarchy.
- **Operational evidence — DM Sans tabular numerals:** IDs, elapsed time, device labels, file sizes, and timestamps remain aligned without reintroducing a disconnected font family.
- Page titles remain compact (26–30px). The live room prioritizes names, status, and controls over a large conferencing-style title.

### Layout alternatives

**A. Evidence rail with a calm room field**

```text
┌────────────────────────────────────────────────────────────────┐
│ CONSULTATION  connected · 2 verified · screenshots enabled    │
├──────────────────────────────────────┬─────────────────────────┤
│                                      │ participant evidence    │
│  responsive participant field        │ invitation / reconnect  │
│                                      │ capture explanation     │
├──────────────────────────────────────┴─────────────────────────┤
│ microphone  camera  devices       capture          end call    │
└────────────────────────────────────────────────────────────────┘
```

The top rail persists the facts every participant must know. The right evidence column collapses below the room on smaller screens.

**B. Conventional full-bleed grid with a floating toolbar**

```text
┌────────────────────────────────────────────────────────────────┐
│                                                                │
│                full-bleed video tile grid                      │
│                                                                │
│          [ mic ] [ camera ] [ share ] [ hang up ]              │
└────────────────────────────────────────────────────────────────┘
```

This maximizes video area but hides the product’s important verified-participant, consent, and operational context behind familiar consumer-meeting chrome.

### Signature

The **consultation evidence rail** is the memorable element. It is a narrow, persistent line of textual/icon facts: connection state, verified participant count, capture mode, and elapsed state. In the lobby it becomes a readiness sequence (browser permission → selected devices → invitation validity). It reflects authoritative backend state rather than optimistic browser claims.

## Pass 2 — critique and revision

Alternative B is the generic video-conferencing answer: black canvas, anonymous tiles, circular floating buttons, and a red hang-up control. It could belong to any meeting product and would erase the consultation-readiness identity established in Phase 1.

Alternative A is retained with these revisions:

- Keep the room field deep bay, but keep device checks, invitation copy, and evidence on paper/cloud surfaces; a permanently dark application would overstate urgency.
- Make participant verification and capture consent structurally persistent in the evidence rail, not badges scattered over video.
- Use a grounded bottom control shelf with labeled rectangular controls. Icons support labels; they never replace them.
- Treat reconnect as a state transition in the rail and retain the last participant layout to reduce visual disruption.
- Contacts, groups, and RealWear devices appear only as unavailable target categories with the exact Phase 3 connectivity explanation. They are not styled as selectable but broken people.
- Use one functional room-entry transition only. Tile and status changes otherwise remain still, and all motion collapses under `prefers-reduced-motion`.

This direction is specific to consultation operations: if participant verification, capture consent, and retained evidence were removed, the signature rail would stop making sense.

## State and responsive plan

### Start consultation

- Eligible active organization users are the only selectable targets.
- Audio/video and capture mode use existing custom controls; no native select is introduced.
- Screenshots/full recording reveal a required consent acknowledgement and plain description visible before creation.
- Unavailable endpoints remain in a quiet explanatory panel: “Device connectivity arrives in Phase 3.”

### Invitations and lobby

- Bounded polling surfaces actionable invitations without global real-time infrastructure.
- Accept moves to the device check; decline keeps the user in context and confirms the action.
- The device check separately reports browser permission, selected microphone, selected camera, and preview state.
- Denial explains the browser recovery step. Missing hardware and expired/ended calls have distinct copy.

### Active room

- Desktop uses the video field plus a narrow evidence column; mobile stacks the evidence rail, video field, participant list, then controls.
- Tiles preserve a 16:9 bias but adapt to one, two, and multi-party layouts without horizontal overflow.
- Connection, reconnect, muted, camera-off, and verified presence all include text/icons.
- Every participant sees “Screenshots enabled” or “Full session recording” persistently when capture is active.
- End call is permission-aware and separated from routine media controls.

### Asset gallery

- Screenshots use authenticated short-lived previews; recordings use permission-checked playback URLs.
- Access URLs remain component-local and are refreshed near expiry, never persisted globally.
- Pending, failed, deleted/expired, unavailable, and permission-denied states use separate instructions.
- Each item shows type, capture time, format/size, and status without provider secrets or staging details.

### Accessibility checks

- Keyboard order follows evidence → media → controls → participant list.
- Every control has a visible label, pressed state where relevant, and visible serene-blue focus.
- Status is not color-only. Live updates use restrained `aria-live` regions.
- Mobile layouts avoid fixed control overlays that obscure content; safe-area padding is respected.
- Reduced motion disables room-entry and reconnection transitions.
