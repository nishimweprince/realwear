# Phase 5 design note

The new surfaces extend the existing FIELDLINE visual language instead of introducing a second dashboard aesthetic. They retain the compact equipment labels, restrained navy/teal/amber palette, fine dividers, modest radii, and operational copy already used by the consultation and platform consoles.

The organization overview is organized around an **operational pulse**: one narrow rail connecting live consultations, reachable field devices, unread messages, and readiness. It gives the first screen a recognizable shape and a scan order before the deeper charts, attention queue, instruments, readiness route, and audit evidence. Charts use TanStack Charts but always include exact values and text definitions so insight is not trapped in hover behavior or color.

Messaging is framed as a **signal queue**. The left rail is persistent work, the center is the selected signal, and the optional right rail is the fixed participant roster. Online dots, connection state, typing, optimistic state, failure/retry, and receipts use consistent signal semantics. On narrow screens this becomes a master/detail flow with a clear back action rather than compressing three columns into unusable slivers.

Accessibility choices are structural: semantic sections, an `aria-live` message log and typing region, named controls, keyboard-focusable named charts, exact-value disclosures, visible focus from the shared primitives, and reduced-motion behavior from the application stylesheet. Desktop and 390px captures are part of the browser suite.

TanStack Charts `0.14.0` is intentionally pinned and isolated because the library is pre-alpha. FIELDLINE feature code owns metric meaning, palette, copy, loading/empty/error behavior, and accessibility; the adapter owns only chart-library options and rendering.
