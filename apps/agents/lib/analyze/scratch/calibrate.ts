#!/usr/bin/env tsx
/**
 * Calibrate the clustering threshold.
 *
 * Picking a similarity cutoff by eye is how you ship a feed that is either one
 * useless mega-cluster or fifty clusters of one. This measures the actual
 * separation on question pairs where the right answer is known, and reports
 * the cutoff that maximises it.
 *
 *   npx tsx --env-file-if-exists=.env.local lib/analyze/scratch/calibrate.ts
 */

import { getEmbedder } from "../../ingest/embed";
import { cosine } from "../cluster";

/**
 * Pairs that MUST land in the same cluster.
 *
 * The hard cases are deliberate: different wording, different identifiers,
 * different levels of politeness, same documentation hole underneath.
 */
const SAME: [string, string][] = [
  [
    "What is the idempotency key format for /v1/transfers?",
    "POST /v1/transfers returns 400 idempotency_key_required but the format isn't documented",
  ],
  [
    "How do I paginate the list endpoint?",
    "Is there a cursor or offset parameter for listing records?",
  ],
  [
    "Where is my order A-77?",
    "Can you tell me the delivery status of order B-12?",
  ],
  [
    "What are the rate limits on the API?",
    "How many requests per minute am I allowed to make?",
  ],
  [
    "How do I authenticate requests?",
    "What header do I put my API key in?",
  ],
  [
    "Why does my webhook keep retrying?",
    "The webhook endpoint fires repeatedly even after I return 200",
  ],
  [
    "Does the SDK support streaming responses?",
    "Can I stream output instead of waiting for the full response?",
  ],
  // Added after a live run merged these with the retry question below. Two
  // ways of asking "how do I check a webhook is genuine" — one gap.
  [
    "What is the webhook signature algorithm?",
    "How do I verify that a webhook actually came from you?",
  ],
];

/**
 * Pairs that MUST NOT merge.
 *
 * Same product, same vocabulary, genuinely different gaps — this is where a
 * too-low threshold does its damage.
 */
const DIFFERENT: [string, string][] = [
  [
    "What is the idempotency key format for /v1/transfers?",
    "What are the rate limits on the API?",
  ],
  [
    "How do I authenticate requests?",
    "How do I paginate the list endpoint?",
  ],
  [
    "Where is my order A-77?",
    "How do I cancel my subscription?",
  ],
  [
    "Why does my webhook keep retrying?",
    "What currencies do you support for payouts?",
  ],
  [
    "Does the SDK support streaming responses?",
    "How long are refunds held before settling?",
  ],
  [
    "What header do I put my API key in?",
    "What is the maximum file upload size?",
  ],
  [
    "How do I set up SSO?",
    "What is the webhook signature algorithm?",
  ],
  /**
   * The hard cases, added after a live run merged them wrongly.
   *
   * Same noun, different problem. These share almost all their vocabulary —
   * "webhook", "my", the question shape — while being two separate
   * documentation holes: retry semantics and signature verification. An
   * embedding model keyed on topic finds them close. This is the pair that
   * decides the threshold, and the original fixture had nothing like it.
   */
  [
    "Why does my webhook keep retrying after I return 200?",
    "What is the webhook signature algorithm?",
  ],
  [
    "Why does my webhook keep retrying after I return 200?",
    "How do I verify that a webhook actually came from you?",
  ],
];

async function main() {
  const embedder = getEmbedder();
  const all = [...SAME, ...DIFFERENT].flat();
  const vectors = await embedder.embed(all, "query");

  const byText = new Map(all.map((t, i) => [t, vectors[i]]));
  const score = ([a, b]: [string, string]) => cosine(byText.get(a)!, byText.get(b)!);

  const same = SAME.map(score);
  const different = DIFFERENT.map(score);

  console.log(`embedder: ${embedder.name}\n`);

  console.log("SHOULD cluster together:");
  SAME.forEach((pair, i) => console.log(`  ${same[i].toFixed(3)}  ${pair[0].slice(0, 58)}`));
  console.log(`\n  min ${Math.min(...same).toFixed(3)}   median ${median(same).toFixed(3)}   max ${Math.max(...same).toFixed(3)}`);

  console.log("\nSHOULD stay apart:");
  DIFFERENT.forEach((pair, i) => console.log(`  ${different[i].toFixed(3)}  ${pair[0].slice(0, 58)}`));
  console.log(`\n  min ${Math.min(...different).toFixed(3)}   median ${median(different).toFixed(3)}   max ${Math.max(...different).toFixed(3)}`);

  /**
   * Sweep every candidate cutoff and report the error counts.
   *
   * A false merge is worse than a false split: two unrelated gaps in one
   * cluster produce a Suggestion that points at the wrong page, and a customer
   * who acts on it once stops trusting the feed. A split merely understates
   * frequency, which is recoverable.
   */
  console.log("\ncutoff   missed-merges   false-merges");
  let best = { cutoff: 0, errors: Infinity };
  for (let cutoff = 0.5; cutoff <= 0.95; cutoff += 0.01) {
    const missed = same.filter((s) => s < cutoff).length;
    const wrong = different.filter((s) => s >= cutoff).length;
    const errors = missed + wrong * 2; // false merges cost double
    if (errors < best.errors) best = { cutoff, errors };
    if (missed || wrong) console.log(`  ${cutoff.toFixed(2)}        ${missed}              ${wrong}`);
  }

  const gapWidth = Math.min(...same) - Math.max(...different);
  console.log(`\nseparation: ${gapWidth.toFixed(3)} ${gapWidth > 0 ? "(clean — every same-pair scores above every different-pair)" : "(OVERLAPPING — no cutoff separates them perfectly)"}`);
  console.log(`suggested CLUSTER_THRESHOLD: ${best.cutoff.toFixed(2)}`);
}

function median(xs: number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
