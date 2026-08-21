# Phase 3 device and remote control design note

## Product grounding

- **Subject:** a RealWear headset worn in the field, joined to an organization-scoped consultation, whose camera a remote colleague can operate with the wearer's permission.
- **Audience:** the wearer, whose hands are occupied and whose only reliable input is speech, and the portal observer guiding the work.
- **Single job:** move a headset from provisioning into a consultation, and make it continuously obvious who is holding its camera.
- **Character:** the Phase 1 control panel and the Phase 2 live instrument extended onto a monocular display, without becoming a consumer AR overlay.

## Pass 1 — exploration

### Two surfaces, one system

The portal keeps the authoritative tokens unchanged. The headset re-grounds them because it is a small display sitting a few centimetres from one eye, frequently in daylight:

| Token        | Portal role                     | Headset role                                      |
| ------------ | ------------------------------- | ------------------------------------------------- |
| Deep bay     | `#173B57` navigation, text      | `#0E2436` full-screen ground; the only background |
| Paper        | `#FFFFFF` working surfaces      | Primary text and command labels                   |
| Serene blue  | `#3F7CA6` primary action, focus | The active voice target, one at a time            |
| Water wash   | `#EAF2F7` selection, hover      | Not used; there is no hover and no pointer        |
| Harbor slate | `#667987` secondary status      | `#9FB3C0`, lightened to survive glare             |

Verified presence stays muted sea glass (`#4F8795`), attention stays ochre (`#A8742A`), and denial or failure stays mineral red (`#A54B4B`). Control custody, like capture state in Phase 2, is never communicated by color alone.

### Type

- **Interface — DM Sans 400/500:** unchanged on the portal, continuing the Phase 1 and Phase 2 refinement.
- **Headset minimums:** 22px body, 28px command labels, 34px for the one fact the wearer reads while moving. Weight changes stay restrained; size and spacing carry hierarchy.
- **Operational evidence — DM Sans tabular numerals:** zoom level, battery, elapsed time, and device identifiers stay aligned across both surfaces.
- **Voice commands are typography, not iconography.** A command appears as the literal utterance in quotation marks, always visible, never abbreviated to a symbol: `Say "Accept call"`.

### Layout alternatives

**A. Command rail with a custody strip**

```text
HEADSET                                 PORTAL
┌──────────────────────────────┐        ┌────────────────────────────────────┐
│ NAV-500 · you hold camera    │        │ connected · 2 verified · screenshots│
│                              │        │ camera held by Avery · 4:12 left    │
│      remote participants     │        ├──────────────────────┬─────────────┤
│      (small, peripheral)     │        │  participant field   │ custody     │
│                              │        │                      │ zoom torch  │
├──────────────────────────────┤        │                      │ capture     │
│ Say "Mute"   Say "End call"  │        ├──────────────────────┴─────────────┤
│ Say "Stop control"           │        │ mic  camera  devices  capture  end  │
└──────────────────────────────┘        └────────────────────────────────────┘
```

The headset shows one persistent custody line, the people it is talking to, and the utterances that are currently valid. The portal's Phase 2 evidence rail gains a custody segment, and the control panel docks into the existing evidence column rather than floating over video.

**B. Overlay HUD on the camera feed**

```text
┌──────────────────────────────┐
│  ⊕ zoom   ☀ torch   ⦿ rec    │
│                              │
│        live camera view      │
│                    [ hang up ]│
└──────────────────────────────┘
```

This is the familiar AR-glasses answer: floating round controls over the frame, icon-only affordances, a red hang-up. It fails this product on three counts — RealWear input is speech, not touch; overlays occlude exactly the work the wearer needs to see; and custody degrades into a small badge instead of a stated fact.

### Signature

The **control custody strip** is the memorable element, and it is deliberately the Phase 2 evidence rail extended rather than a new device. It states four things in text: which device is being controlled, who holds it, which actions that grant includes, and when the grant lapses. On the portal it is a segment of the existing rail. On the headset it is the single persistent line. Remove remote control from the product and the strip stops making sense.

## Pass 2 — critique and revision

Alternative B is rejected for the reasons above. Alternative A is retained with these revisions:

- **The headset inverts the palette, and that asymmetry is intentional.** Phase 2 argued that a permanently dark application would overstate urgency, and that still holds for the portal. On a monocular display in daylight a paper ground is a lamp against one eye, so the headset uses deep bay as its only background. This is a legibility decision, not a mood decision, and it does not migrate back to the portal.
- **Custody is granted, never seized.** The observer can request control; only the wearer grants it, by voice. The portal's request control is worded as a request throughout, and the resulting state names the holder rather than announcing success.
- **Every grant is time-boxed and visibly counting down** on both surfaces. A grant that lapses is a normal outcome with its own copy, not an error.
- **Every remote action is confirmed on the headset** — zoom level, torch state, and capture all report on the wearer's display in the same instant they report on the portal. The wearer is never told after the fact what happened to the camera.
- **Contacts, groups, and devices become real targets.** The Phase 2 panel reading "Device connectivity arrives in Phase 3" is replaced by a target picker, not deleted quietly. This also resolves a contradiction in the source documents: the specification places contact, device, and group targets in Phase 2 §13, while the Phase 2 design note defers them here. Phase 3 owns them.
- **Presence is authoritative, not optimistic.** A device reads `online`, `offline`, `unprovisioned`, or a stated last-seen time. A device that has stopped sending heartbeats is not drawn as online with a stale dot.
- **Motion stays out of the headset.** No transitions on a display worn on the face; state changes are instant. The portal keeps its single room-entry transition and collapses everything under `prefers-reduced-motion`.

The direction remains specific to consultation operations: if custody, presence, and consent were removed, the custody strip and the command rail would both stop carrying information.

## State and responsive plan

### Provisioning and pairing

- The portal generates a short numeric code against an existing device record and shows it once, with its expiry counting down and a copy control.
- Codes can be revoked before use, and a revoked or expired code has its own copy explaining how to issue another.
- The headset shows the code entry as the entire screen, one digit group at a time, with voice entry as the primary path.
- Paired, expired, revoked, already-paired, and wrong-organization outcomes each state what happened and the next concrete action.

### Device presence

- The device list gains a presence column reading `Online`, `Offline`, `Unprovisioned`, or `Last seen {time}`, with app version alongside.
- Presence never uses color alone; the label is the fact and the dot is redundant.
- Unpairing states its consequence before confirming: the credential stops working and the headset returns to unprovisioned.

### Calling a device

- The start-consultation dialog gains contacts, groups, and devices as target categories beside organization users.
- Selecting a group shows the devices and contacts it expands to before the call is created; the operator sees the actual invitation list, not a group name.
- Offline targets stay selectable but are labelled with their last-seen time and a plain warning that they may not answer. They are not hidden, and they are not styled as broken.

### Headset ring and hands-free answer

- The ring screen shows the caller, the organization, capture mode, and two utterances: `Say "Accept call"` and `Say "Decline"`.
- Capture mode appears before answering, never after, so consent is informed.
- Missed, expired, and cancelled invitations each end on their own screen rather than dropping the wearer into an empty room.

### Control custody

- The observer's panel is visible whenever a device participant is present and disabled with a stated reason when custody is not held.
- Request, grant, active, revoked, and lapsed are five distinct states with distinct copy on both surfaces.
- The wearer can end control at any moment with one utterance, and that utterance stays listed for the whole grant.
- Zoom reports its level as a number, torch reports on or off, and a remotely triggered capture reports on the headset as it is taken.
- Unsupported hardware — no torch, zoom at its limit — is reported as a device fact, not as a failed action.

### Device-initiated call

- The headset picks from a short list of organization targets, sized for voice selection rather than scrolling.
- Waiting, accepted, declined, and no-answer states mirror the portal's invitation vocabulary so both sides describe the same event the same way.

### Accessibility checks

- Voice order on the headset follows custody → participants → commands; the portal keyboard order extends Phase 2's to evidence → media → custody → controls → participant list.
- Every command is visible as text before it can be spoken; nothing is discoverable only by guessing.
- Status is never color-only on either surface, and remote actions carry an audible confirmation as well as a visible one.
- The headset assumes gloves and no touch: no drag, no long-press, no precise targets.
- Headset layouts respect the monocular safe area and keep the persistent line clear of the display edge.
- Reduced motion disables the portal's room-entry and reconnection transitions; the headset has none to disable.
