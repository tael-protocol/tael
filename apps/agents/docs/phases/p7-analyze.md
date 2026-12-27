# P7 — Analyze ✅

**Shipped alongside P6**, as it had to be. See the bottom for what the
clustering can and cannot do.

**Goal:** turn everything the agent *couldn't* answer into the most valuable
thing we sell.

## Ships with P6, not after

Without this, a support lead reads agent traffic as inbound spam — *"you want
random bots filing tickets at me?"* This is the answer to that objection, so it
cannot arrive a quarter later.

## The idea

Every `unknown` and every ticket is a documentation gap **with coordinates**.
Cluster them by embedding similarity and you get:

> **213 agents failed at this exact step this week.**

No docs team has ever had that. Human users don't report gaps — they bounce.
Agents report them precisely, with the version, the error, and the line where
the docs misled them.

This is plausibly worth more than the answering itself.

## Scope

**In** — resolution metrics, unknown/ticket clustering, Suggestions feed, cost
per tenant.

**Out** — full BI, custom dashboards, data export.

## Approach

**Cluster** unknowns and tickets by embedding similarity. Rank by frequency ×
recency. Each cluster shows the question variants, what was retrieved, and which
source page *should* have covered it.

**Suggestions** — each cluster becomes an actionable item: *"add a section on
idempotency to /docs/transfers"*, with the failing questions attached. Wires
into the existing Train → Suggestions screen.

**Resolution metrics** — rate over time, split by channel (human vs agent).
Agent resolution should run higher; agents ask precise questions.

**Cost per tenant** — tokens and spend per workspace. You cannot price usage you
don't measure, and one looping agent can distort a month.

## Done when

A customer fixes a documentation page because of a cluster we surfaced, and we
can see the cluster shrink afterwards.

That last half is the proof the loop closes.

## Watch out

- Dedup before clustering. One looping agent filing 400 identical tickets must
  appear as one cluster of weight 400, not 400 clusters.
- A cluster with no suggested action is just a complaint. Always attach the
  source page that should have covered it.
- Split human and agent metrics. Mixing them hides both stories.

## What was built

| Where | What |
| --- | --- |
| `db/schema.ts` → `gap`, `cluster` | Deduped gaps with embeddings; their groups |
| `lib/analyze/gaps.ts` | Records every unknown and ticket, deduped |
| `lib/analyze/cluster.ts` | Grouping, ranking, suggested page |
| `lib/analyze/metrics.ts` | Resolution split by channel, tickets, spend |
| `components/site/SuggestionsFeed.tsx` | The feed, ranked by weight |

### The threshold is measured, and the margin is thin

`npm run analyze:calibrate` scores question pairs where the right grouping is
known. On `bge-small-en-v1.5`:

```
should merge       0.656 – 0.881
should stay apart  0.390 – 0.654
```

**0.002 of daylight.** Enough to pick a cutoff; not a safety margin.

Three values were tried, and the history is the point:

| Value | How chosen | Result |
| --- | --- | --- |
| 0.82 | Intuition | Would have missed 6 of 7 real merges |
| 0.62 | First calibration | Shipped a live run merging webhook *retries* with webhook *signatures* |
| 0.66 | Calibration with hard pairs added | Current |

The fixture is what mattered, not the number. The first calibration's
"different" pairs were all easy (`webhook` vs `payouts`); the pair that
actually decides the threshold is same-noun-different-problem.

**A single global cosine threshold does not fully separate these**, and no
amount of tuning changes that. The real fix is a reranker or a cheap LLM pass
on borderline pairs. `lib/analyze/test/cluster.test.ts` has a `KNOWN MISS` case
asserting the current wrong-but-safe behaviour; it will fail when that lands,
which is the signal to delete it.

0.66 errs toward splitting. A false split understates frequency and is
recoverable; a false merge points a docs team at the wrong page, and a customer
who acts on one stops trusting the feed.

### Other decisions

**Dedup before clustering, upstream in `gaps.ts`.** Fingerprints strip digits,
urls, uuids, and single letters — so "where is my order A-77" and "where is my
order B-12" are one gap. Without the single-letter rule the identifier's letter
prefix survives and a loop becomes N gaps.

**A seed check as well as a centroid check.** Clusters otherwise chain: A pulls
in B, the centroid drifts, and C joins despite being nothing like A.

**No suggested page unless 40% of the cluster agrees on one.** When five
variants each surface a different page, the winner won with one vote. "No page
came close" is a real finding — usually the topic is missing entirely.

**Human and agent metrics are never summed.** A blended rate hides both
stories.

## Not done

- **Clustering runs on demand**, from a dashboard button. It wants a schedule.
- **No "cluster shrank after a fix" tracking.** That second half is the proof
  the loop closes, and it needs history the `cluster` table does not keep.
- **`suggestedUrl` is retrieval's top hit**, which can be a page that is merely
  the closest of several poor matches. The 40% rule filters disagreement, not
  shared irrelevance.
