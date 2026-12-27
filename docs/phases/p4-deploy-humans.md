# P4 — Deploy → Humans (the widget)

**Goal:** live on one real customer's site, answering real visitors.

## Scope

**In** — embeddable widget, SSE streaming, conversation persistence, resolution
detection, human handoff.

**Out** — full agent inbox for human reps (later), other channels (P8).

## Approach

### The embed

One `<script>` tag. Non-negotiables:

- **Shadow DOM.** Host CSS must not leak in, and ours must not leak out. Without
  it the widget looks broken on half of all sites.
- **Public key + domain allowlist.** The key is visible in page source, so it
  must be worthless off the customer's domain.
- **SSE for streaming.** Core emits events; the transport subscribes via Redis
  pub/sub.
- **Signed JWT for identified users** so the agent can run account-scoped
  actions later (P5) without trusting the browser.

### Resolution detection

Billing depends on it, so it ships here, not later. Fin's definition, which is
the sane one:

- **Confirmed** — the visitor says something affirmative ("thanks", "that
  worked")
- **Assumed** — the visitor stops replying without asking for more help

Guardrails: at most one per conversation, no charge when the visitor asks for a
human, and **deduct it if the conversation is reopened**. That last rule is what
keeps the metric honest rather than gameable.

### Handoff

When the validator emits `escalated`, the conversation moves to a human with the
full event log attached. The rep sees what was asked, what was retrieved, and
what the agent said.

## Done when

Running on one real customer site with real traffic, and you can see resolution
rate in the dashboard.

## Watch out

- Answer quality is P3's job. If you're here and answers are mediocre, go back —
  shipping a widget does not improve them.
- Mobile and slow connections are most of real traffic. Test there, not on a
  desktop dev server.
- Handoff with no context attached makes reps hate the product. Ship the event
  log with it.
