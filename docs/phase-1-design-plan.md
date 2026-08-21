# Phase 1 control panel design plan

## Serene-blue refinement — authoritative direction

### Product grounding

- **Subject:** a calm operational workspace for organizations preparing remote, hands-free field consultations.
- **Audience:** administrators and operators managing people, permissions, contacts, and RealWear endpoints.
- **Dashboard job:** state whether the organization is ready and point to the next concrete setup action.
- **Interface character:** serene, precise, and dependable—closer to a well-designed clinical instrument than a high-contrast mission-control display.

### Pass 1: exploration

#### Compact token system

| Token        | Value     | Purpose                               |
| ------------ | --------- | ------------------------------------- |
| Cloud        | `#F6F9FB` | Quiet application background          |
| Paper        | `#FFFFFF` | Forms, tables, and working surfaces   |
| Deep bay     | `#173B57` | Navigation and primary text           |
| Serene blue  | `#3F7CA6` | Primary actions, focus, and selection |
| Water wash   | `#EAF2F7` | Selected and hover states             |
| Harbor slate | `#667987` | Secondary copy and utility labels     |
| Mist rule    | `#D7E1E8` | Equal one-pixel borders and dividers  |

Status colors remain muted and semantic rather than decorative: sea-glass for verified readiness, ochre for attention, and mineral red for destructive or failed states. There are no gradients, glows, glass layers, or high-saturation cobalt surfaces.

#### Typography

- **Restrained display — Barlow Condensed 500:** page and section titles only, at 18–30px.
- **Interface — Source Sans 3 400:** navigation, buttons, forms, tables, and normal text. Regular weight is the default.
- **Operational data — IBM Plex Mono 400:** IDs, permission keys, timestamps, and serial numbers at 10–12px.

Weight communicates hierarchy sparingly: 500/600 is limited to page titles, compact section titles, and genuinely important record names. Buttons, labels, navigation, status text, and ordinary table values remain 400.

#### Layout alternatives

**A. Quiet shell with compact operational surfaces**

```text
┌───────────┬──────────────────────────────────────────────────────┐
│ workspace │ Page title                              one action  │
│           ├──────────────────────────────────────────────────────┤
│ nav       │ readiness sequence / compact filters                │
│           ├───────────────────┬──────────────────────────────────┤
│ account   │ selection catalog │ aligned working surface          │
└───────────┴───────────────────┴──────────────────────────────────┘
```

Navigation recedes into deep bay while the workspace uses paper surfaces on cloud. Every selected item uses a complete one-pixel outline plus water wash—never a thick edge stripe.

**B. Top navigation with full-width work surface**

```text
┌──────────────────────────────────────────────────────────────────┐
│ product  readiness  people  roles  contacts ...       account  │
├──────────────────────────────────────────────────────────────────┤
│ Page title                                            action     │
├──────────────────────────────────────────────────────────────────┤
│ full-width operational table or permission matrix               │
└──────────────────────────────────────────────────────────────────┘
```

This creates more width but loses the stable organization context that matters while switching among administrative areas.

#### Signature

The **organization readiness rail** remains the single memorable element because it encodes the product’s real setup sequence. It uses a fine connector drawn independently of container borders, compact evidence, and one orchestrated load transition. All other screens remain still and disciplined.

### Pass 2: critique and revision

The prior interface overused a generic cobalt/navy SaaS palette, semibold copy, large condensed headings, and blue-tinted selection cards. The roles screen also treated selection like an alert through a thick left border; native selects and date inputs broke the component language.

The revision chooses layout A but removes the visually heavy “control room” treatment:

- Deep bay is confined mainly to navigation and primary text; serene blue, not cobalt, owns interaction.
- Page headings drop to 28–30px desktop and 26px mobile. Section headings drop to 18–20px.
- Regular weight becomes the default for controls and body copy.
- Every container or selected surface uses an equal border on all four sides.
- Selects, searchable relationships, and dates use reusable Radix/shadcn-style popovers with the existing focus ring.
- The roles catalog becomes a stack of evenly outlined choices. The permission matrix becomes a regular grid of resource panels with headings inside the box, avoiding fieldset legends that interrupt alignment.
- Login becomes one quiet, centered authentication card; the marketing split panel is removed.

This is not a generic minimalist admin reskin: the readiness sequence, consultation copy, permission taxonomy, endpoint language, and operational data treatment remain specific to preparing field consultations.

### Interaction guardrails

- Every enabled click target shows a pointer cursor, including icon buttons, sortable headers, popover options, calendar days, and selection rows.
- Focus rings remain visible and use serene blue; hover is never the only indication of interactivity.
- Borders are one pixel and complete on all sides. Connector lines use pseudo-elements, not one-sided borders.
- Native `<select>` and date inputs are prohibited in application source.
- Status meaning always includes text or an icon, never color alone.
- Motion is limited to readiness progression and functional popover/dialog transitions, with reduced-motion support.
- Final acceptance requires desktop and mobile screenshots plus static searches for native controls, thick one-sided borders, and missing pointer affordances.

---

## Original Phase 1 direction (historical)

## Product grounding

- **Subject:** a mission-control workspace for organizations coordinating remote, hands-free field consultations.
- **Audience:** organization administrators and operators managing people, permissions, contacts, groups, and RealWear endpoints.
- **Dashboard job:** show whether the organization is ready to conduct a consultation and make the next setup action unmistakable.
- **Interface character:** precise field equipment translated into calm enterprise software: aligned, labeled, legible, and operational rather than futuristic.

## Pass 1: exploration

### Token system

| Token           | Value     | Purpose                                  |
| --------------- | --------- | ---------------------------------------- |
| Field white     | `#F4F7FA` | Main workspace and breathing room        |
| Optical navy    | `#14213D` | Navigation, headings, primary text       |
| Signal blue     | `#2764D7` | Primary actions and focus                |
| Instrument cyan | `#3B9FB8` | Ready/connected states and data accents  |
| Caution amber   | `#D9932E` | Incomplete setup and attention states    |
| Equipment slate | `#66748C` | Secondary copy, inactive controls, rules |

Supporting neutrals are derived from optical navy and field white rather than introduced as new brand colors. Surfaces use solid fills; there are no decorative gradients or translucent glass layers.

### Typography

- **Display/navigation — Barlow Condensed:** compact, equipment-label character. Use for page titles, navigation labels, and short section headings only.
- **Body/forms — Source Sans 3:** readable at operational densities and neutral enough to keep the interface calm.
- **Identifiers/data — IBM Plex Mono:** device serials, permission keys, timestamps, counts, and audit details.

The scale favors useful information density: 12px utility, 14px compact body, 16px body, 20px section title, 28–34px page title. Uppercase is limited to short utility labels with deliberate letter spacing.

### Layout alternatives

#### A. Persistent left navigation with a horizontal readiness rail

```text
┌─────────────┬──────────────────────────────────────────────────────┐
│ PRODUCT /   │ Page title                         Operator / Org    │
│ ORG         ├──────────────────────────────────────────────────────┤
│             │ ORGANIZATION ━ PEOPLE ━ PERMISSIONS ━ CONTACTS ... │
│ Dashboard   ├─────────────────────────────────┬────────────────────┤
│ People      │ Next setup action               │ Recent operations  │
│ Contacts    ├─────────────────────────────────┴────────────────────┤
│ Devices     │ Operational table / content                          │
│ Calls       │                                                       │
└─────────────┴──────────────────────────────────────────────────────┘
```

This makes the setup sequence the dashboard thesis and keeps management areas predictable.

#### B. Narrow instrument rail with a vertical readiness sequence

```text
┌──────┬───────────────────────────────┬─────────────────────────────┐
│ NAV  │ ORGANIZATION                 │ Current stage detail        │
│      │   ● People                   │                             │
│      │   ● Permissions              │ Recent operations           │
│      │   ○ Contacts                 │                             │
│      │   ○ Devices                  │                             │
│      │   ○ Ready                    │                             │
└──────┴───────────────────────────────┴─────────────────────────────┘
```

This is more unusual, but it consumes too much width and makes the ordered setup flow compete with primary navigation.

### Signature element

The **organization readiness rail** is a live, ordered diagnostic running from Organization to Ready. Each stage has a textual state, a short evidence line, and a direct action. Its left-to-right load sequence is the only orchestrated motion in the application and is disabled by `prefers-reduced-motion`.

## Pass 2: critique and revision

The first alternative risked becoming a normal admin shell with a decorative progress tracker. The revision makes the rail evidence-driven and structurally dominant: it occupies the first full-width content band, uses connected instrument nodes rather than cards, and ends in a physically distinct Ready terminal. Stages are numbered because this is a real setup sequence whose order matters—not as decoration.

The initial palette also risked looking like a generic blue SaaS dashboard. The revision reserves signal blue for interaction and uses instrument cyan only for verified readiness. Caution amber owns incomplete states. Navigation is optical navy, while the workspace remains field white with slate rules; no blue-tinted card field or gradient is allowed.

The final direction chooses layout A with these constraints:

- The rail, not summary cards, is the dashboard hero.
- Below the rail, one next-action panel and a recent-operations ledger provide context. Counts appear as supporting inline data, never as a four-card KPI row.
- Panels use restrained 6–10px radii, one-pixel rules, and nearly no shadow.
- A narrow equipment-label strip on key panels identifies their operational role (for example, `NEXT ACTION` or `AUDIT FEED`) and never carries decorative numbering.
- Tables remain conventional where convention helps scanning, but identifiers and timestamps use the mono face and statuses include text/icons in addition to color.
- On mobile, the rail becomes a vertical ordered diagnostic above the next action; navigation becomes a labeled drawer without hiding page context.

This choice is specific to consultation readiness: replacing the entities with a different SaaS product would make the rail’s sequence and evidence model stop making sense.

## Interaction and copy rules

- Actions use stable, active labels: “Add contact,” “Assign role,” “Register device,” “Save changes.”
- Success messages repeat the action in past tense: “Contact added,” “Role assigned,” “Changes saved.”
- Empty states explain why the information matters and present one next action.
- Errors identify the failed operation and recovery step without apologizing.
- Permission denial is visually and semantically distinct from an empty dataset.
- Focus rings use signal blue with sufficient offset; hover never becomes the only affordance.
- Loading skeletons preserve table and panel dimensions to prevent layout shift.

## Implementation guardrails

- Derive CSS variables from this token system and consume them through local UI components.
- Avoid selector patterns in which generic element selectors override component spacing.
- Respect `prefers-reduced-motion` globally and specifically disable rail sequencing.
- Validate desktop, tablet, and mobile screenshots before considering the visual work complete.
- During the final critique, remove any decoration that does not communicate hierarchy, readiness, or action.
