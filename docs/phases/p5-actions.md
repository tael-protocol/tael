# P5 — Actions ✅

**Shipped.** See "What was built" at the bottom for where things live and what
was deliberately left out.


**Goal:** the agent does things, not just answers. Look up an order, check a
plan, file a refund.

## Why it matters

Answering is table stakes — Chatbase does it and stops there. Actions are where
resolution rate jumps, because most support questions are account-specific:
*"where's my order"* cannot be answered from documentation at all.

## Scope

**In** — action definitions (schema, endpoint, auth), execution, the
confirmation boundary, approval UI.

**Out** — an action marketplace, customer-authored code execution.

## Approach

### Definition

A customer registers an HTTP endpoint they already own:

```jsonc
{
  "name": "get_order_status",
  "description": "Look up an order by id",        // the model reads this — it is a prompt
  "input_schema": { "order_id": "string" },
  "endpoint": "https://api.acme.com/orders/{order_id}",
  "auth": "bearer",
  "confirm": "never"        // never | always | over_threshold
}
```

`description` is a prompt, not documentation. Vague descriptions are the usual
cause of an action firing at the wrong moment.

### The confirmation boundary

The one thing that must not be wrong.

| `confirm` | Behaviour |
| --- | --- |
| `never` | read-only lookups, runs silently |
| `always` | any side effect — refund, cancel, write |
| `over_threshold` | value-gated (refunds over $50) |

Humans confirm through `ApprovalCard`, which already exists in
`components/primitives/`. **Agents need programmatic confirmation semantics** —
a two-step `proposed` → `confirmed` exchange, never a chat bubble. Getting this
shape wrong means rewriting every action later.

### Identity

An action runs **as the end user**, never as the workspace. The website widget
passes its signed JWT; an AI agent passes a bearer token. Anonymous callers get
read-only actions or none at all.

## Done when

An action runs end to end from a real conversation, including one that requires
approval and one that is correctly refused for an unauthenticated caller.

## Watch out

- Log every action call as an event, including refusals. This is the audit trail
  when someone asks why a refund happened.
- Timeouts and failures need a defined surface. An action that hangs must not
  hang the conversation.
- Never let a tool result be treated as instructions. A hostile API response is
  a prompt-injection vector.

## What was built

| Where | What |
| --- | --- |
| `db/schema.ts` → `action` | Definition, confirmation policy, auth, `audience` |
| `lib/actions/execute.ts` | `decide()`, `validateInput()`, `execute()`, result fencing |
| `lib/actions/identity.ts` | HS256 end-user tokens the customer's backend signs |
| `lib/actions/registry.ts` | Loads actions, filters by caller, converts to tool defs |
| `lib/actions/definition.ts` | What the dashboard will accept |
| `lib/answer/pipeline.ts` | `ask()` tool loop + `resume()` for an approved call |
| `app/api/widget/approve` | The `proposed` → `confirmed` exchange |
| `app/(dashboard)/deploy/actions` | Register, enable/disable, remove |
| `widget/src/` | The approval card in the thread |

### Decisions worth remembering

**The batch pauses as a unit.** If the model asks to look something up *and*
refund in one turn, nothing runs. Executing half a plan and then asking leaves
a message list the API rejects — every `tool_use` needs a result — and leaves
the user approving something already half-done.

**Identity is re-established on approval, not carried over.** The approval is a
fresh request minutes later. An expired session must not execute on the
strength of who someone used to be.

**A misconfigured threshold confirms.** `Number(null)` is `0`, which would read
as "well under the limit". Only a number, or a string that is entirely a
number, is compared; everything else asks.

**An uncited `resolved` is allowed when an action succeeded.** The grounding is
the customer's API, not a document. Without this, every action-answered
question would be downgraded to `unknown`.

**Anonymous actions must be `confirm: never`.** An approval prompt does not fix
an identity problem — an anonymous visitor approving a refund is still an
anonymous visitor issuing one. Rejected at definition time.

### Known gaps

- **Resume state is stored in the event payload.** It carries the prompt and
  retrieved sources, so a paused turn's row is bulky. Reconstructing it instead
  would let the model pick a different action than the one approved, so the
  size is the deliberate trade — but it wants a side table if proposals become
  common.
- **No dashboard approval queue.** A proposal can only be answered by the
  conversation that raised it. A workspace member cannot approve on a
  visitor's behalf.
- **`MAX_TURNS = 4`.** Enough for look-up-then-answer with a retry. A genuinely
  multi-step action chain would hit it and return `unknown`.
- **The widget's visuals are unverified.** Built and type-checked, flows proven
  over HTTP, but never seen in a browser — the Chrome extension is not
  connected in this environment.

### Local demo

```
node lib/actions/scratch/fake-api.mjs
DEMO_PUBLIC_KEY=<public key> npx tsx --env-file-if-exists=.env.local lib/actions/scratch/seed-demo.ts
# then open /widget/actions-demo.html
```

`npm run actions:test` is the unit suite; `npm run actions:e2e` is the live run
(real database, real model, a few cents).
