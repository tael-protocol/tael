# P8 — More channels

**Goal:** email, Discord, Telegram — as adapters, not as new products.

## Why this is cheap (if P2 was done right)

The core emits an ordered event stream and never writes to a socket. A channel
is a subscriber that decides how to deliver it. If that held, each new channel
is an adapter, not a rewrite.

If it didn't hold — if streaming assumptions leaked into the core — this phase
is where you find out, expensively.

## What each channel actually changes

| | Timing | Streaming | Identity | Threading |
| --- | --- | --- | --- | --- |
| Website | sync | yes | anonymous visitor | session |
| Email | async, hours | meaningless | email address | reply chains |
| Discord/Telegram | semi-sync | no (edit in place) | platform user id | channel + thread |

The core cares about none of this. Each adapter handles:

- **Delivery** — stream, buffer and send, or post-then-edit
- **Identity mapping** — platform user → `conversation`
- **Formatting** — Discord has a 2000-char limit; email needs quoting and a
  subject line; Telegram uses its own markdown dialect

## Order

**Email first.** Highest business value — it's where existing support volume
already lives, and it's the biggest test of the async assumption. If email works
cleanly, the core is genuinely channel-agnostic.

Then Discord and Telegram, which are close cousins of each other.

## Done when

A customer's existing support inbox is answered by the same trained agent, with
no changes to the core.

## Watch out

- **Email threading is harder than it looks.** `In-Reply-To`, `References`, and
  clients that mangle both. Budget real time.
- Async means the validator can't ask a clarifying question cheaply — a
  round trip costs hours. Bias toward answering with stated assumptions, or
  escalating.
- Rate limits and retries differ per platform. Discord will ban you for getting
  it wrong.
