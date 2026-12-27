#!/usr/bin/env tsx
/**
 * Drive realistic agent traffic at the live endpoints, then cluster it.
 *
 * The point is to see whether the Suggestions feed is actually useful on
 * traffic that looks like traffic — a few real gaps asked several ways, one
 * looping agent, and some questions the docs do cover. Reading the output is
 * the test; a green assertion would not tell you whether the feed reads well.
 *
 *   npx tsx --env-file-if-exists=.env.local lib/analyze/scratch/traffic.ts
 */

const BASE = process.env.TRAFFIC_BASE ?? "http://localhost:3000/v1/dev";

/** Three genuine gaps, each asked the way different agents would phrase it. */
const GAPS = [
  [
    "What is the idempotency key format for the transfers endpoint?",
    "POST to transfers returns 400 idempotency_key_required — what format does the key need?",
    "Do I generate the idempotency key myself or does the API return one?",
  ],
  [
    "How do I paginate results from the list endpoint?",
    "Is there a cursor parameter for listing records?",
    "The list endpoint only returns 20 items, how do I get the rest?",
  ],
  [
    "What is the webhook signature algorithm?",
    "How do I verify that a webhook actually came from you?",
  ],
];

/** Covered by the MCP corpus, so these should resolve and never reach the feed. */
const ANSWERABLE = [
  "What are prompts/list and prompts/get used for?",
  "What is an MCP server?",
];

/** One agent stuck in a retry loop on a single question. */
const LOOP = { question: "Why does my webhook keep retrying after I return 200?", times: 40 };

async function ask(question: string) {
  const res = await fetch(`${BASE}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  return res.json() as Promise<{ status: string; answer: string }>;
}

async function main() {
  let resolved = 0;
  let unknown = 0;

  const record = (status: string) => (status === "resolved" ? resolved++ : unknown++);

  console.log("asking…");
  for (const variants of GAPS) {
    for (const q of variants) record((await ask(q)).status);
  }
  for (const q of ANSWERABLE) record((await ask(q)).status);

  /**
   * The loop runs against the live endpoint, so it also exercises the rate
   * limiter. Anything 429'd is the quota doing its job, not a failure.
   */
  console.log(`looping agent: ${LOOP.times} identical questions…`);
  let limited = 0;
  for (let i = 0; i < LOOP.times; i++) {
    const res = await fetch(`${BASE}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: LOOP.question }),
    });
    if (res.status === 429) limited++;
    else record(((await res.json()) as { status: string }).status);
  }

  console.log(`\nresolved ${resolved}   unknown ${unknown}   rate-limited ${limited}`);
  console.log("\nNow cluster:  npx tsx --env-file-if-exists=.env.local lib/analyze/scratch/show.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
