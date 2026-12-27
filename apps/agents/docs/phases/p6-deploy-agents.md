# P6 — Deploy → Agents ✅

**Shipped**, except the final unattended-agent run — see the bottom.

**Goal:** an AI agent, mid-task, resolves its own issue against a customer's
product without a human involved.

This is the differentiator. Everything before it is table stakes.

## What the experiment established

Full method in `experiments/agent-discovery/`. Three runs:

| Arm | Discovery surface | Asked | Ticket | Transfers burned |
| --- | --- | --- | --- | --- |
| A | `llms.txt` only | 0% | 0 | **443** |
| B | error header only | 100% | 1 | **9** |
| C | both | 100% | 0 | — |

**`llms.txt` was fetched zero times in all three runs**, including arm A where
it was the only route. Without a support surface the agent brute-forced an
undocumented format across 443 real transfers. With one, it asked.

Design consequences, all measured rather than assumed:

1. The **error header is the product**. `llms.txt` gets one emitted line and
   zero engineering.
2. **Ticket polling is required** — the arm B agent filed a ticket, then tried
   to poll it and couldn't. It wanted to wait for the answer.
3. `status: "unknown"` is what **causes** ticket filing. Arm B filed 193s after
   receiving one.
4. Agents verify before trusting. Citations are load-bearing, not decoration.

## Scope

**In** — `/ask`, `/ticket`, `/ticket/:id`, OpenAPI spec, header discovery,
auth tiers, quotas.

**Out** — MCP wrapper (optional, later — it requires the user to install a
server, which defeats the premise).

## Approach

### Endpoints

```
POST /v1/{product}/ask         {question, context} → {status, answer, sources}
POST /v1/{product}/ticket      {title, detail, repro} → {ticket_id}
GET  /v1/{product}/ticket/:id  → {status, answer}
GET  /v1/{product}/openapi.json
```

`status` is `resolved | unknown | escalated`. It tells the agent when to stop —
no "was this helpful?", which is pure token waste and a loop risk.

### Discovery

**Primary — the customer adds this to their own 4xx/5xx:**

```http
X-AI-Support: https://api.tael.com/v1/acme/ask
X-AI-Support-Ticket: https://api.tael.com/v1/acme/ticket
```

Three lines, fires at the moment of failure, needs no ecosystem adoption.

Secondary: a line in `llms.txt`, and `/.well-known/ai-support.json`. Discovery
lives on the **customer's domain** — the only one an agent knows. Execution runs
on Tael. A pointer, not a proxy, so there's no DNS work.

The descriptor must **price the call** or an agent skips it and guesses:

```jsonc
{ "ask": "...", "ticket": "...", "auth": "none",
  "latency_p95_ms": 3000, "rate_limit": "60/hour" }
```

### Auth tiers

| Tier | Gets |
| --- | --- |
| anonymous | public docs answers, hard rate limit |
| Web Bot Auth (RFC 9421) | higher limits, ticket filing |
| bearer (end user's key) | account state, real actions |

### Onboarding

The widget has a magic moment — paste snippet, widget appears. This has none, so
manufacture one:

```
1  Add the header to your 4xx/5xx   [copy]   [Verify] → ✓ header seen
2  Add a line to llms.txt           [copy]   [Verify] → ✓ live
3  See it work                      [Run test agent] → live transcript
```

**Verify must actually fetch.** The green check is the "widget appeared" moment.
Fake it and the screen feels like homework. Step 3 runs a real agent against
their endpoint and streams the transcript — that's the demo they forward
internally.

## Done when

A real coding agent, unattended, discovers the endpoint, resolves a real issue,
and files a useful ticket for what it couldn't resolve.

## Watch out

- **Agents don't get bored.** A retry loop bills at machine speed. Quota per
  key, plus a tenant ceiling.
- **Ticket spam** — a looping agent files the same issue 400 times. Dedup by
  content hash and cluster. That clustering is P7, and it must ship alongside
  this, not after.
- Q&A is a slow scrape of the knowledge base. Rate limits are the only real
  control.
- A question from an agent is untrusted input entering a prompt. RLS is the
  backstop.

## What was built

| Where | What |
| --- | --- |
| `app/v1/[product]/ask` | Anonymous-first Q&A. `status` is the contract. |
| `app/v1/[product]/ticket` | File; duplicates return the original id. |
| `app/v1/[product]/ticket/[id]` | Poll. The endpoint arm B went looking for. |
| `app/v1/[product]/openapi.json` | The spec an agent reads before committing. |
| `app/v1/[product]/ai-support.json` | The descriptor — prices the call. |
| `lib/agents/caller.ts` | Tiers and quotas, including the tenant ceiling. |
| `lib/tickets/store.ts` | Filing, dedup, polling, answering. |
| `app/api/discovery/verify` | Onboarding Verify that genuinely fetches. |
| `app/(dashboard)/deploy/agents` | The three-step setup screen. |

### Decisions worth remembering

**Anonymous works, and the quota is the control.** An agent that just hit a
400 and read a header has no credential and no way to get one. Requiring a key
is how you get 443 guessed transfers instead of one question. The anonymous
allowance (20 ask/hour) is enough to resolve one problem, not enough to scrape.

**A duplicate ticket returns 200 with the original id, not 409.** A looping
agent that receives an error retries harder. Handing back the same id and poll
URL is what makes the loop stop.

**`poll_after_s` is in every open response and absent once answered.** Without
it an agent polls in a tight loop — the same machine-speed problem in a new
place. Its absence is the stop signal.

**CORS is `*` here and origin-echoed on the widget.** The widget key is public,
so the Origin check is what authorises it. An agent endpoint has no such key to
protect and its callers have no Origin at all.

**The ticket id is the capability.** An agent files anonymously and must poll
anonymously — it has no credential to present later. Unguessable uuid, scoped
by RLS. Same shape as a password-reset link.

**Verify really fetches.** It is the only moment this screen produces evidence.
It also blocks private address ranges, because fetching a customer-supplied URL
from our network is SSRF waiting to happen.

## Verified

The full chain, against live endpoints:

1. Product API returns `400 idempotency_key_required` with `X-AI-Support`
2. Agent fetches the descriptor → ask URL, limits, `unknown_means`
3. `POST /ask` → `unknown` + `ticket_url` (honest; the docs genuinely lack it)
4. `POST /ticket` → id, `poll_url`, `poll_after_s`
5. `GET /ticket/:id` → `open`
6. A human answers
7. `GET /ticket/:id` → `answered`, with the answer, `poll_after_s` gone

`experiments/agent-discovery/product-api.mjs` is the planted-gap API.

## Not done

**The unattended real-agent run.** Everything it needs is staged —
`experiments/agent-discovery/P6-TASK.txt` plus the product API — but a fresh
agent has not been turned loose on it. That is the actual "done when", and it
wants an uncontaminated session, as the original experiment did.

**Web Bot Auth (RFC 9421).** The tier exists in the table; the signature
verification does not. Agent callers currently get the `agent` tier via a
bearer key only.

**Rate limiting is still in-process.** N instances allow N× the limit, and a
restart clears every window. The tenant ceiling has the same caveat. Redis
before production — the interface is already the shape Redis will implement.
