# Tael Agents — Architecture

One knowledge base. Two audiences: humans on a website widget, AI agents over
plain HTTP. 30–40 tenants.

Grounded in three things: how Fin and Chatbase actually work, and what our own
discovery experiment measured (`experiments/agent-discovery/`).

---

## 1. What we copy, and what we don't

### Fin — copy the three-phase pipeline

Fin doesn't do naive RAG. Every message runs through:

1. **Refine Query** — resolve intent against conversation history and account
   context, check whether guidance or a workflow should trigger, apply safety
   filters.
2. **Generate Response** — retrieve, then draft a *grounded* answer or execute
   an action.
3. **Validate Accuracy** — quality-check the draft **before sending**. If
   confidence is low: ask a clarifying question, or hand off.

Phase 3 is the whole ballgame and it's what most clones skip. It's why Fin
reports ~67% resolution instead of confidently hallucinating. Copy it.

For us it does double duty: **phase 3 is where the agent-facing `status` field
comes from.** `resolved` when grounded and confident, `unknown` when not. Our
experiment showed `unknown` is what triggers ticket filing — so the validator
isn't a safety feature bolted on, it's the conversion mechanism.

### Fin — copy resolution measurement, because billing depends on it

Fin bills ~$0.99 per outcome, at most once per conversation, and defines it as:

- **Confirmed** — customer says something affirmative ("thanks", "that worked")
- **Assumed** — customer stops replying without asking for more help

With guardrails: no charge if the customer asks for a human, no charge if a
procedure fails, and a resolution is **deducted** if the conversation is
reopened later.

This is an architectural requirement, not a pricing detail: you cannot bill on
outcomes you don't detect. Resolution detection has to be in the core from day
one, not retrofitted.

For agents it's simpler and better — the agent gets an explicit `status`, so
"resolved" is a fact rather than an inference from silence.

### Chatbase — copy the ingestion shape, don't copy the ceiling

Standard and correct: ingest → chunk → embed → vector store → retrieve →
generate, with chunking offloaded to separate compute because it's the heavy
part. Sources: URLs, documents, Notion, and existing Zendesk/Salesforce tickets.

Ingesting **past tickets** is the cheapest quality win available and we should
have it early — real questions in real customer phrasing beat polished docs for
retrieval.

Chatbase's limit is that it stops at answering. No actions, no real escalation,
thin analytics. That's the gap we sit in.

### What neither does — our wedge

Neither serves agents. Both assume a human: visual widget, human pacing, chat
bubbles. Our measured result:

| Arm | Discovery surface | Asked | Tickets | Transfers burned |
| --- | --- | --- | --- | --- |
| A | `llms.txt` only | 0% | 0 | **443** |
| B | error header only | 100% | 1 | **9** |
| C | both | 100% | 0 | — |

`llms.txt` was fetched **zero times across all three runs**, including when it
was the only route. The error header is the product; llms.txt is decoration.

---

## 2. System shape

```
                 ┌─────────────── TRAIN ───────────────┐
   sources ──▶  crawl ─▶ extract ─▶ chunk ─▶ embed ─▶ index
   (site, docs,                                        │
    tickets, API spec)                                 ▼
                                            Postgres + pgvector
                                                       │
                 ┌─────────────── CORE ────────────────┼───────┐
                 │  1 refine  →  2 generate  →  3 validate     │
                 │       (guidance, actions, retrieval)        │
                 │                    │                        │
                 │            append-only event log            │
                 └────────────────────┼────────────────────────┘
                                      │
        ┌──────────────┬──────────────┼──────────────┬─────────────┐
        ▼              ▼              ▼              ▼             ▼
   widget (SSE)   agent HTTP      email         discord/tg    human inbox
    humans         /ask /ticket   (buffered)     (post+edit)   escalation
```

**One core, many transports.** The core emits an ordered event stream; each
channel decides how to deliver it. The widget subscribes and streams. The agent
endpoint buffers and returns complete JSON. Email sends the final text. This is
why website-first doesn't box in email later.

---

## 3. Data model

Shared schema, `workspace_id` on every row, **Postgres RLS enforced**. RLS is
not optional — it's the backstop that makes a forgotten `WHERE` clause a
non-event instead of a cross-tenant leak.

```sql
workspace            -- the tenant (a product using Tael)
member               -- dashboard users
api_key              -- public widget key, server keys, agent keys

-- TRAIN
source               -- website | document | snippet | tickets | openapi
document             -- a crawled page or uploaded file
chunk                -- text + embedding vector + tsvector, FK document
guidance             -- rules, tone, policy. versioned.
action               -- tool def: name, json schema, endpoint, auth, confirm policy
                     --   audience: identified | anonymous (defaults to identified)

-- RUNTIME
conversation         -- channel-agnostic thread
                     --   channel: website | agent_http | email | discord | telegram
                     --   visitor_id | agent_key_id, status, resolution
event                -- APPEND-ONLY: user_message, token, tool_call, tool_result,
                     --   approval_requested, handoff, resolved, unknown
run                  -- one agent turn: model, tokens, cost, latency, verdict

-- DEPLOY / ANALYZE
ticket               -- filed by agent or human. dedup_hash, cluster_id.
handoff              -- escalation to a human rep
```

**`event` is the spine.** Append-only. "Record every conversation" isn't a
feature you build — it's the storage format. Replay, analytics, evals, and
Suggestions all read from this one table.

`message` is a materialised view over `event` for fast reads.

---

## 4. Train — how the knowledge base is built

Where the real engineering time goes. Not the LLM call — that's an afternoon.

```
source ─▶ fetch ─▶ extract ─▶ clean ─▶ chunk ─▶ embed ─▶ upsert
```

- **Fetch** — sitemap-first, then crawl. Respect `robots.txt`. Per-domain
  concurrency cap. JS-rendered pages need a headless browser; most don't.
- **Clean** — strip nav, footers, cookie banners. Boilerplate poisons retrieval
  because it's identical across every page and eats top-k slots.
- **Chunk** — structure-aware, split on headings, not fixed character windows.
  Carry the heading path into the chunk text so a fragment knows its context.
- **Embed** — batch, cache by content hash.
- **Re-sync** — scheduled. Content-hash to skip unchanged pages; only changed
  chunks get re-embedded.

**Retrieval quality is entirely downstream of chunk quality.** No model rescues
bad chunks. Build this against one real customer's site, not a clean test case.

Sources worth having in v1: website crawl, document upload, snippets. Early v2:
past support tickets (highest quality-per-effort), and an **OpenAPI spec** —
which matters unusually much for us, since agent questions are disproportionately
about API semantics.

Retrieval is **hybrid**: pgvector for semantic + Postgres full-text for keyword,
fused with RRF, then reranked. Pure vector search misses exact identifiers —
error codes, header names, endpoint paths — which is exactly what agents ask about.

---

## 5. Core — the answer pipeline

### Phase 1 — Refine
Resolve the question against conversation history. Load workspace guidance.
Detect whether an action should fire. Apply safety filters. Expand the query for
retrieval (agents ask in precise jargon, humans in vague prose — both need work).

### Phase 2 — Generate
Hybrid retrieve → rerank → call Claude with guidance + chunks + action tools.
Emit events as they occur. Tool calls check their confirmation policy before
executing.

### Phase 3 — Validate  ← the part that matters
Before anything is sent:

- Is every claim grounded in a retrieved chunk?
- Do the citations actually support the answer?
- Confidence above threshold?

Then branch:

| Outcome | Human channel | Agent channel |
| --- | --- | --- |
| Grounded + confident | send answer | `status: resolved` + `sources` |
| Low confidence | ask a clarifying question | `status: unknown` + invite ticket |
| Out of scope / requested | hand off to human | `status: escalated` |

**Do not let the agent channel hedge.** A hedged half-answer is mildly annoying
to a human; to an agent it's poison — it treats it as fact and ships it. Our
experiment confirmed the honest-unknown path is what produces tickets.

---

## 6. Deploy — how each audience connects

### Humans: the widget
`<script>` tag, shadow DOM (host CSS must not leak in), SSE stream, public key
scoped to a domain allowlist. Identified users get a signed JWT so the agent can
run account-scoped actions.

The JWT is HS256, signed by the customer's backend with `workspace.end_user_secret`
and passed on the script tag as `data-tael-user-token`. We verify it (pinned
algorithm, `exp` plus a one-hour cap on `iat`) and never hold their user
database. Without a verifiable token the visitor is anonymous, and only actions
marked `audience: anonymous` — which must be read-only — are offered at all.

### Agents: plain HTTP, no install

MCP is deliberately **not** the primary. It requires the *user* to configure a
server, which defeats the premise — an agent mid-task should be able to ask with
zero setup. MCP can come later as an optional wrapper.

```
POST /v1/{product}/ask         {question, context}  → {status, answer, sources}
POST /v1/{product}/ticket      {title, detail, repro} → {ticket_id}
GET  /v1/{product}/ticket/:id  → {status, answer}      ← poll
GET  /v1/{product}/openapi.json
```

`GET /ticket/:id` exists because the experiment found the gap: the agent filed a
ticket, then **tried to poll it** and couldn't. It wanted to wait for an answer.
Without polling, a filed ticket is a dead end for the caller.

**Discovery, in priority order:**

1. **`X-AI-Support` + `X-AI-Support-Ticket` on the customer's 4xx/5xx.** The
   primary. Fires at the moment of failure, needs no ecosystem adoption, and is
   the only surface that worked in our tests.
2. `llms.txt` — emit the line, spend no engineering. 0 for 3.
3. `/.well-known/ai-support.json` — cheap, for agents that check.

Discovery lives on the **customer's domain** (the only one the agent knows);
execution runs on Tael. A pointer, not a proxy — no DNS work for the customer.

The descriptor must **price the call**, or an agent skips it and guesses:

```jsonc
{ "ask": "...", "ticket": "...", "auth": "none",
  "latency_p95_ms": 3000, "rate_limit": "60/hour" }
```

**Auth tiers:**

| Tier | Gets |
| --- | --- |
| Anonymous | public docs answers, hard rate limit |
| Web Bot Auth (RFC 9421 signature) | higher limits, ticket filing |
| Bearer (end user's key) | account state, real actions |

---

## 7. Analyze — where the defensible product is

Every `unknown` and every ticket is a **docs gap with coordinates**. Cluster by
embedding similarity and you get:

> *213 agents failed at this exact step this week.*

No docs team has ever had that. It feeds Suggestions directly, and it's likely
more valuable than the answering itself — it's the reason a support lead accepts
agent traffic instead of seeing it as inbound spam.

Also required here: resolution detection (confirmed/assumed, per Fin's
definition) because billing depends on it, and an **eval set** — a fixed question
list scored on every guidance change. Without it, every edit silently breaks
answers you already fixed.

---

## 8. Scale — be honest, it's small

40 tenants × ~500 conversations/day ≈ **20k conversations/day**, ~0.25/sec
average, single-digit peak. ~80k LLM calls/day. 40 sites × 5k pages × 3 chunks ≈
600k chunk rows, a few GB of vectors.

**This is one Postgres.** The failure mode here is over-engineering — Kafka,
microservices, Kubernetes, a dedicated vector DB. None of it is warranted.

```
Next.js          dashboard + widget host
Node service     runtime API + SSE          (persistent, not serverless —
Worker pool      crawl / chunk / embed       long jobs and streaming)
Postgres         data + pgvector + FTS + RLS
Redis            rate limits, cache, pub/sub for streaming
S3/R2            uploaded documents
Claude           @anthropic-ai/sdk, prompt caching on system+guidance
```

The real constraints aren't throughput. They are:

1. **Cost.** Agents don't get bored; a retry loop bills at machine speed.
   Quotas per key *and* a tenant ceiling. Prompt caching on the system prompt +
   guidance is a large, easy win.
2. **Ingestion spikes.** Crawling a 10k-page site must not starve live traffic.
   Separate worker pool, per-tenant concurrency caps.
3. **Noisy neighbours.** One tenant's crawl or traffic burst can't degrade
   another.

---

## 9. Build order

Each step is usable before the next starts.

**1. Foundations** — workspace, auth, schema, **RLS from migration one**.
Retrofitting multi-tenancy is the most expensive mistake available.

**2. Ingestion** — crawl → chunk → embed. Makes Train → Content real. Budget
the most time here.

**3. Retrieval + core loop + event log** — hybrid search, three-phase pipeline,
append-only events.

**4. Test preview** — *stop here and evaluate answer quality.*
The risk in this product is answer quality, not the embed. Widget work teaches
you nothing about whether the answers are good. Get them good in the dashboard
first.

**5. Widget** — script tag, SSE, conversation persistence. Ship to one real site.

**6. Actions** — schema, auth, confirmation boundary. `ApprovalCard` already
exists in the UI.

**7. Agent surface** — `/ask`, `/ticket`, `/ticket/:id`, OpenAPI, header
discovery, auth tiers.

**8. Analyze** — resolution detection, clustering, Suggestions.

Then: human inbox, email, Discord, Telegram.

---

## 10. Open risks

- **Customer adoption of the header is untested and unfixable by code.** Zero
  effort from the customer means zero value delivered. Ask two founder friends
  to add three lines to their error path before building phase 7.
- **Agent traffic frequency is unknown.** We proved an agent *will* ask when
  genuinely blocked. We have no data on how often that happens in normal traffic.
- **The experiment is n=1 per arm**, on localhost, on a payments task that
  biases toward caution. Strong signal, not proof.
- **Support leads may read agent traffic as spam.** The clustering story in §7
  has to ship with the agent surface, not after it.
