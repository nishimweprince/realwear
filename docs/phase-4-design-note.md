# Phase 4 platform administration design note

## Product grounding

- **Subject:** the operator plane where the FIELDLINE platform team provisions and governs customer organizations without entering their consultation content.
- **Audience:** platform owners, operators, and auditors responsible for tenant lifecycle and service health.
- **Single job:** make each organization's lifecycle state and next safe operator action unmistakable.
- **Character:** the serene-blue clinical instrument widened into a vendor operations bench, visibly separate from a customer's workspace but never styled as an unrelated product.

## Pass 1 — exploration

### Compact token system

The tenant system remains the base, with one operator-only copper signal that names platform responsibility rather than generic warning:

| Token           | Value     | Platform role                            |
| --------------- | --------- | ---------------------------------------- |
| Cloud           | `#F6F9FB` | console ground                           |
| Paper           | `#FFFFFF` | tables and working surfaces              |
| Deep bay        | `#173B57` | primary type and navigation              |
| Serene blue     | `#3F7CA6` | interaction and focus                    |
| Water wash      | `#EAF2F7` | selection and hover                      |
| Harbor slate    | `#667987` | timestamps and supporting facts          |
| Operator copper | `#9A6738` | platform-plane marker and deletion grace |

Sea glass remains healthy/active, ochre remains attention, and mineral red remains failure or destructive action. Operator copper never replaces semantic status and is never the sole carrier of meaning.

### Type

- **Interface and headings — DM Sans 400/500/600:** retained so the two planes remain FIELDLINE.
- **Operational identifiers — DM Sans with tabular numerals:** slugs, timestamps, attempts, and audit ids align without adding a decorative technical face.
- Page titles stay 26–30px. The route context, tenant slug, lifecycle state, and next action receive hierarchy before counts.

### Layout alternatives

**A. Lifecycle line with an operator ledger**

```text
┌──────────────┬──────────────────────────────────────────────────────┐
│ FIELDLINE    │ PLATFORM PLANE · authenticated operator             │
│ platform nav ├──────────────────────────────────────────────────────┤
│              │ Organization title                     safe action  │
│ orgs         ├──────────────────────────────────────────────────────┤
│ people       │ provisioned ─ active ─ deletion grace ─ purged      │
│ operations   ├──────────────────────────────┬───────────────────────┤
│ audit        │ organization facts           │ operator ledger       │
└──────────────┴──────────────────────────────┴───────────────────────┘
```

The lifecycle line changes shape from a fleet summary on the overview to one authoritative sequence on organization detail. Mutations sit beside their consequence rather than in an anonymous action menu.

**B. Conventional admin dashboard**

```text
┌─────────────────────────────────────────────────────────────────────┐
│ Tenants  Users  Revenue  Usage                                      │
├──────────────┬──────────────┬──────────────┬────────────────────────┤
│ active 42    │ suspended 2  │ calls 1,240  │ storage 8.2 TB         │
├──────────────┴──────────────┴──────────────┴────────────────────────┤
│ tenant table                                                        │
└─────────────────────────────────────────────────────────────────────┘
```

This is familiar but materially wrong: billing and quotas are deferred, calls/storage are not the operator's content, and four metric cards would make the product indistinguishable from generic SaaS administration.

### Signature

The **organization lifecycle line** is the memorable element. It states provisioned, active or suspended, deletion grace, purge attempt, and terminal outcome as a connected sequence backed by server state. On the fleet view it becomes a compact inline trace for every organization; on detail it becomes the main operational instrument. Remove tenant lifecycle responsibility and the line stops making sense.

## Pass 2 — critique and revision

Alternative B is rejected because it turns deferred commercial concepts into the visual thesis and encourages platform staff to treat customer activity as inventory. Alternative A is retained with these revisions:

- The platform plane is distinguished by a narrow copper equipment line and the literal label `Platform plane`, not by a dark-theme swap or decorative gradient.
- The lifecycle line is not a stepper that implies operators must progress every tenant toward deletion. Active is the normal resting point; suspension and deletion branch from it and state consequences in full text.
- Platform overview shows bounded operational totals in one ledger line, never a KPI-card grid and never samples of tenant content.
- Organization detail shows metadata and lifecycle controls only. Contacts, devices, consultations, media, assets, and tenant audit have no links or preview counts that could be mistaken for access.
- Destructive actions live in a separate, fully outlined consequence panel. Suspension, deletion scheduling, cancellation, and purge failure each use stable verbs and distinct recovery copy.
- Platform user and role screens reuse the quiet catalog/matrix rhythm from Phase 1, but permission keys come only from the platform catalog.
- Motion is limited to one initial lifecycle-line reveal and functional dialog transitions; reduced motion removes both.

The frontend-design review changes one initial idea: an amber top bar would have made every platform screen feel like an incident. Copper is instead confined to the route marker and lifecycle branch, leaving semantic warning colors available for actual suspension or failure.

## Screen and state plan

### Authentication and MFA

- `/platform/login` says `Platform access` and never asks for a workspace.
- Password success advances inside the same quiet card to a six-digit authenticator challenge.
- First access explains enrollment, displays the authenticator URI as a QR code plus copyable setup key, and requires one valid code before recovery codes appear.
- Recovery codes appear once with download/copy acknowledgement. Invalid, expired, replayed, and rate-limited challenges each identify the recovery step.
- Tenant login and platform login link to one another only through a low-emphasis context switch, never automatic redirection.

### Overview

- The lifecycle ledger is the thesis: active, suspended, deletion scheduled, and purge failed counts share one horizontal evidence line.
- The next-action panel prioritizes failed purges, then scheduled deletions, then incomplete first-admin invitations.
- Operations facts show worker freshness and provider health without tenant content.

### Organizations

- The table leads with name/slug, textual lifecycle state, first-admin invitation state, updated time, and one direct detail link.
- Creation is a full-page task because it provisions both an organization and its first administrator. A confirmation preview names the default roles and common access policy.
- Detail uses the lifecycle line above organization settings. Suspension and reactivation remain near the current state; deletion is isolated below.
- Pending deletion shows the exact purge time and `Cancel deletion`. Failed purge shows the bounded failure code, last attempt, and retry status.

### Platform people and roles

- People distinguish invited, MFA enrollment required, active, and disabled in text.
- Role assignment never shows tenant permissions. The matrix groups tenant lifecycle, platform identity, audit, and operations.
- Disabling the current operator or last owner is prevented with a stated reason.

### Operations and audit

- Operations is a ledger of provider and worker facts, not observability theater. Healthy, delayed, retrying, and failed states each say what the operator can do next.
- Audit uses the existing dense table/detail approach. Actor, action, target, organization reference, request origin, and bounded context remain readable after tenant deletion.

## Responsive and accessibility checks

- Desktop keeps a 248px platform rail; mobile uses the established labeled drawer with a persistent `Platform plane` header.
- Lifecycle lines wrap into an ordered vertical trace below 640px without horizontal scrolling.
- Keyboard order follows route context, page action, lifecycle evidence, working surface, then destructive controls.
- Every status includes text; copper, sea glass, ochre, and mineral red are redundant signals only.
- Dialog focus returns to the invoking action. Deletion requires typing the organization slug and checking the irreversible-after-grace acknowledgement.
- QR enrollment has an equivalent text setup key. Recovery codes are real text, not an image.
- Focus stays serene blue and visible on copper or deep-bay surfaces. Reduced motion disables lifecycle entry.
