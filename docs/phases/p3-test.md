# P3 — Test (quality gate)

**Goal:** know whether the answers are actually good, before building anything
that ships them.

## This is a stop, not a step

**Do not build the widget until this passes.**

The risk in this product is answer quality. Widget work — script tag, CORS, SSE,
shadow DOM, mobile — is a week of real plumbing that teaches you *nothing* about
whether the answers are any good. Build it first and you'll spend the week, then
discover retrieval is mediocre, then fix retrieval anyway.

Evaluate in the dashboard where it's cheap.

## Scope

**In** — preview panel in Test, event log view, an eval set with scoring.

**Out** — everything else.

## Approach

**Preview** — ask as a customer would, see the answer, sources, and the raw
event log side by side. The event log view matters as much as the answer: when
something is wrong you need to see whether it was retrieval or generation.

**Eval set** — 50–100 real questions with expected answers, drawn from the
customer's actual support history where possible. Scored on:

| Metric | Why |
| --- | --- |
| grounded | is every claim supported by a retrieved chunk |
| cited correctly | do the sources actually say it |
| correct abstention | does it say `unknown` when it should |
| retrieval hit | was the right chunk in top-k at all |

That last one separates the two failure modes. If the right chunk never got
retrieved, no prompt change will fix it — go back to P1 chunking.

**Correct abstention is a first-class metric**, not a footnote. A system that
answers everything confidently scores well on naive accuracy and is dangerous.

## Done when

The eval set runs on every guidance change, and answers are good enough that
you'd put them in front of a real customer without watching.

## Watch out

- Without an eval set, every guidance edit silently breaks answers you already
  fixed. There is no way to notice by hand.
- Score abstention or you'll optimise straight into confident hallucination.
- If quality is bad here, the fix is almost always P1 (chunking), not a better
  prompt. Check retrieval hit rate before touching the prompt.
