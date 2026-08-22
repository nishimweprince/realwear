# Consultation queue design note

## Pass one: product and visual direction

The primary user is an expert already inside FIELDLINE who must triage several field requests without losing the live consultation. Their first decision is not “who is calling?” but “what needs attention next?”, so the agenda is the highest-emphasis text everywhere: creation, ring, queue, live room, history, and record.

The existing FIELDLINE system stays intact: DM Sans, deep-bay text, cloud/paper surfaces, serene blue actions, harbor status color, ochre caution, fine steel borders, and tabular time/count data. Two patterns were considered:

1. A floating stack of notification cards. It made every request look equally interruptive and read like a generic messaging product.
2. A continuous dispatch ledger beside the room. It makes FIFO, current position, waiting time, and return paths legible without competing with video.

The dispatch ledger is the chosen signature. A numbered vertical spine communicates order; a full inset outline marks the current session; agendas are sentence-case headings; caller and endpoint are compact evidence beneath. The wide live-room surface keeps the ledger in the existing evidence rail. Narrow screens expose the same semantic content through a labeled queue dialog rather than compressing video and controls.

## Pass two: critique and refinement

The initial ledger risked adding a new decorative language and making capture evidence secondary. The refined version uses only established palette, type, border, button, and dialog primitives. It shares the right rail with evidence rather than creating a third permanent column, so the live media stage retains priority at ordinary laptop widths.

The action vocabulary is deliberately small: `Join`, `Switch`, `Current`, `Rejoin`, and `Decline`. Color is never the only current-state cue; the disabled `Current` label, border, and queue position remain readable without color. Expiry uses a live timer, all mutations expose progress or an alert, and a failed switch explicitly says the current room is still connected. The sole continuous animation is the small progress spinner and it carries `motion-reduce:animate-none`.

The creation dialog puts a required agenda textarea before channel, capture, and recipients, with direct guidance, whitespace feedback, and a visible 500-character counter. This ordering matches the operational decision hierarchy and ensures the same immutable message drives both routing decisions and later history search.
