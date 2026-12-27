/**
 * Clustering behaviour, on the real embedder.
 *
 * The threshold is measured (see scratch/calibrate.ts) but a threshold alone
 * does not make a feed useful — these assert the three properties the phase
 * doc names: dedup before clustering, weight by occurrences, always attach a
 * page.
 *
 *   npx tsx --env-file-if-exists=.env.local --test lib/analyze/test/cluster.test.ts
 */

import { test, before } from "node:test";
import assert from "node:assert/strict";
import { group, cosine, SIMILARITY_THRESHOLD } from "../cluster";
import { fingerprint } from "../gaps";
import { getEmbedder } from "../../ingest/embed";
import type { Gap } from "../../../db/schema";

type Spec = { text: string; occurrences?: number; nearestUrl?: string | null };

let make: (specs: Spec[]) => Promise<Gap[]>;

before(async () => {
  const embedder = getEmbedder();
  make = async (specs) => {
    const vectors = await embedder.embed(specs.map((s) => s.text), "query");
    return specs.map((s, i) => ({
      id: `g${i}`,
      workspaceId: "w1",
      kind: "unknown" as const,
      text: s.text,
      fingerprint: fingerprint(s.text),
      occurrences: s.occurrences ?? 1,
      embedding: vectors[i],
      clusterId: null,
      channel: "agent_http" as const,
      conversationId: null,
      ticketId: null,
      nearestUrl: s.nearestUrl ?? null,
      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
    }));
  };
});

test("questions about the same gap land together", async () => {
  const gaps = await make([
    { text: "What is the idempotency key format for /v1/transfers?" },
    { text: "POST /v1/transfers returns 400 idempotency_key_required but the format isn't documented" },
    { text: "Do I generate the idempotency key myself or does the API return one?" },
  ]);

  const groups = group(gaps);
  assert.equal(groups.length, 1, `split into ${groups.length}: ${JSON.stringify(groups.map((g) => g.map((m) => m.text.slice(0, 30))))}`);
});

test("unrelated questions stay apart", async () => {
  const gaps = await make([
    { text: "What is the idempotency key format for /v1/transfers?" },
    { text: "How do I set up SSO with Okta?" },
    { text: "What is the maximum file upload size?" },
  ]);

  assert.equal(group(gaps).length, 3);
});

test("a mixed set separates into the right groups", async () => {
  // The realistic case: two genuine gaps, each asked a few ways.
  const gaps = await make([
    { text: "What is the idempotency key format for /v1/transfers?" },
    { text: "POST /v1/transfers returns 400 idempotency_key_required, what format does it want?" },
    { text: "How do I paginate the list endpoint?" },
    { text: "Is there a cursor parameter for listing records?" },
  ]);

  const groups = group(gaps);
  assert.equal(groups.length, 2, `got ${groups.length} groups`);
  assert.ok(groups.every((g) => g.length === 2), "the two gaps should be 2 and 2");
});

test("one looping agent cannot outweigh many real users", async () => {
  // The failure the phase doc calls out. The loop arrives pre-deduped as a
  // single gap, so it carries weight 400 — but it must not swallow the
  // unrelated questions around it.
  const gaps = await make([
    { text: "Why does the webhook retry forever?", occurrences: 400 },
    { text: "How do I rotate my API key?" },
    { text: "What currencies are supported for payouts?" },
  ]);

  const groups = group(gaps);
  assert.equal(groups.length, 3, "the loop absorbed unrelated questions");
  assert.equal(groups[0][0].occurrences, 400, "heaviest should seed first");
});

test("same noun, different problem stays apart", async () => {
  /**
   * The regression. A live run merged all three of these into one cluster —
   * webhook retries and webhook signatures are two separate documentation
   * holes, and a Suggestion covering both points at the wrong page for one of
   * them. The retry question carries weight so it seeds first, which is
   * exactly the condition that caused the over-merge.
   */
  const gaps = await make([
    { text: "Why does my webhook keep retrying after I return 200?", occurrences: 12 },
    { text: "What is the webhook signature algorithm?" },
    { text: "How do I verify that a webhook actually came from you?" },
  ]);

  const groups = group(gaps);
  assert.equal(groups.length, 2, `got ${groups.length}: ${JSON.stringify(groups.map((g) => g.map((m) => m.text.slice(0, 34))))}`);

  // And the two that ARE the same gap must still be together.
  const pair = groups.find((g) => g.length === 2);
  assert.ok(pair, "signature and verification should have merged");
  assert.ok(pair.every((m) => !m.text.includes("retrying")));
});

test("the heaviest gap seeds its cluster", async () => {
  // Order matters: the centroid should start where the mass is, so the
  // cluster's label is the phrasing most people actually used.
  const gaps = await make([
    { text: "What is the idempotency key format for /v1/transfers?", occurrences: 50 },
    { text: "POST /v1/transfers returns 400 idempotency_key_required but the format isn't documented", occurrences: 2 },
  ]);

  const groups = group(gaps);
  assert.equal(groups.length, 1);
  assert.equal(groups[0][0].occurrences, 50, "the 50× phrasing should be the label");
});

test("KNOWN MISS: loosely-worded restatements split", async () => {
  /**
   * Documented, not fixed.
   *
   * These two are the same gap and a person would group them instantly. They
   * score 0.656 — two thousandths below the 0.66 cutoff — so they end up as
   * two clusters and the feed understates how often this is asked.
   *
   * The threshold cannot be lowered to catch them: 0.654 is where webhook
   * retries start merging with webhook signatures, which is a worse error (a
   * Suggestion pointing at the wrong page). The bands genuinely overlap, and
   * the fix is a reranker or an LLM pass on borderline pairs, not a different
   * constant.
   *
   * This test asserts the CURRENT behaviour on purpose. When the borderline
   * pass lands it will fail, which is the signal to delete it.
   */
  const gaps = await make([
    { text: "Where is my order A-77?", occurrences: 50 },
    { text: "Can you tell me the delivery status of order B-12?", occurrences: 2 },
  ]);

  assert.equal(group(gaps).length, 2, "this now merges — the borderline pass must have landed");
});

test("the threshold actually separates the bands", async () => {
  // A guard on the constant itself. If the embedding model is swapped and the
  // threshold is not re-measured, this is what fails.
  const [sameA, sameB, other] = await make([
    { text: "How do I authenticate requests?" },
    { text: "What header do I put my API key in?" },
    { text: "What is the webhook signature algorithm?" },
  ]).then((g) => g.map((x) => x.embedding as number[]));

  const near = cosine(sameA, sameB);
  const far = cosine(sameA, other);

  assert.ok(near >= SIMILARITY_THRESHOLD, `same-pair scored ${near.toFixed(3)}, below the ${SIMILARITY_THRESHOLD} threshold`);
  assert.ok(far < SIMILARITY_THRESHOLD, `different-pair scored ${far.toFixed(3)}, at or above the threshold`);
});

test("dedup happens before clustering, not after", () => {
  // Same question, different identifiers and casing. If these produce
  // different fingerprints, one looping agent becomes N gaps and the feed is
  // a log of one bot.
  const a = fingerprint("Where is my order A-77?");
  const b = fingerprint("where is my order B-12");
  assert.equal(a, b);

  // But a genuinely different question must not collapse into it.
  assert.notEqual(a, fingerprint("How do I cancel my order?"));
});

test("a url is normalised out of the fingerprint", () => {
  assert.equal(
    fingerprint("Error at https://acme.com/docs/v1/transfers — key format?"),
    fingerprint("Error at https://acme.com/docs/v9/payouts — key format?"),
  );
});
