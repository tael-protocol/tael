# P2 — Answer core

**Goal:** a question in, a grounded cited answer out — channel-agnostic.

## Scope

**In** — hybrid retrieval, the three-phase pipeline, guidance, append-only event
log.

**Out** — actions (P5), any channel/transport (P4, P6).

## Approach

### Retrieval must be hybrid

pgvector for semantic **+** Postgres full-text for keyword, fused with RRF, then
reranked.

Pure vector search misses exact identifiers — error codes, header names,
endpoint paths. That is disproportionately what agents ask about
(`idempotency_key_required`, `X-AI-Support`), so semantic-only retrieval fails
exactly the audience that differentiates us.

### The three-phase pipeline (Fin's shape)

**1. Refine** — resolve the question against conversation history, load
workspace guidance, expand the query for retrieval. Humans ask vaguely, agents
ask in precise jargon; both need work before search.

**2. Generate** — retrieve → rerank → Claude with guidance + chunks. Emit events
as they occur.

**3. Validate** — *before sending*, check every claim is grounded in a retrieved
chunk and the citations actually support it. Then branch:

| Confidence | Emits |
| --- | --- |
| grounded + confident | `resolved` + answer + sources |
| low | `unknown` |
| out of scope | `escalated` |

**Phase 3 is the whole point.** It's why Fin reports ~67% resolution instead of
hallucinating confidently, and it's the step most clones skip. For us it's also
the conversion mechanism — `unknown` is what makes an agent file a ticket
instead of shipping a guess.

### Events are the storage format

One append-only `event` table: `user_message`, `token`, `tool_call`,
`tool_result`, `resolved`, `unknown`, `handoff`.

"Record every conversation" isn't a feature built later — it's how state is
stored. Replay, analytics, evals, and Suggestions all read from this one table.
`message` is a materialised view over it.

The core **emits**; it never writes to a socket. That's what lets P4 stream it
and P6 buffer it without a rewrite.

## Done when

A question returns a cited answer, and any turn can be replayed end to end from
the event log alone.

## Watch out

- Prompt-cache the system prompt + guidance. Large, easy cost win.
- Never let the pipeline hedge. A hedged half-answer is mildly annoying to a
  human; to an agent it's poison — it treats it as fact and ships it.
- Record model, tokens, cost, and latency per run from day one. Retrofitting
  cost attribution across tenants is painful.
