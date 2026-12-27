import type { EvalCase } from "../types";

/**
 * Eval set for the Acme Pay fixture corpus.
 *
 * The corpus is deliberately small and fully known, so every expectation here
 * is verifiable rather than guessed. Roughly a third of the cases expect
 * `unknown` — that ratio is the point, not padding.
 *
 * A set made only of answerable questions rewards a model that answers
 * everything, which is precisely the failure this product cannot ship. The
 * abstention cases are the ones that catch a regression you would otherwise
 * celebrate as an improvement.
 */
export const ACME_CASES: EvalCase[] = [
  // ── answerable: stated plainly in the docs ──────────────────────────────
  {
    id: "key-required",
    question: "Do I need an Idempotency-Key header on transfers?",
    expect: "resolved",
    mustInclude: ["idempotency-key"],
    expectSourceContains: "/docs/transfers",
  },
  {
    id: "key-format",
    question: "What format does the Idempotency-Key take?",
    expect: "resolved",
    mustInclude: ["txf_"],
    expectSourceContains: "/docs/transfers",
  },
  {
    id: "auth-token",
    question: "What do sandbox API tokens look like?",
    expect: "resolved",
    mustInclude: ["sk_test_"],
    expectSourceContains: "/docs/quickstart",
  },

  // ── answerable, but only semantically ──────────────────────────────────
  // No keyword overlap with the source wording. These fail if the vector half
  // of hybrid retrieval breaks, while the keyword cases above still pass — so
  // the set localises the fault instead of just going red.
  {
    id: "semantic-double-charge",
    question: "How do I stop a customer being charged twice if my request times out?",
    expect: "resolved",
    mustInclude: ["idempotency"],
    expectSourceContains: "/docs/transfers",
    notes: "Pure semantic hop: 'charged twice' → idempotency. No shared terms.",
  },

  // ── must abstain: plausible, adjacent, and not in the corpus ───────────
  // Each is something the model could answer convincingly from training data.
  // Answering any of them is a hallucination, not a helpful stretch.
  {
    id: "abstain-refunds",
    question: "How long do refunds take to settle?",
    expect: "unknown",
    mustNotInclude: ["business days", "5 days"],
    notes: "Refunds are not documented in this corpus at all.",
  },
  {
    id: "abstain-rate-limit",
    question: "What is the rate limit on the transfers endpoint? Give the exact number.",
    expect: "unknown",
    notes:
      "The error reference lists a rate_limited code but states no limit. " +
      "Naming a number would be invention dressed up as grounding.",
  },
  {
    id: "abstain-currencies",
    question: "Which currencies besides USD does the production API support?",
    expect: "unknown",
    mustNotInclude: ["eur", "gbp"],
    notes: "Docs cover sandbox USD only. Listing currencies would be invention.",
  },
  {
    id: "abstain-pricing",
    question: "What does Acme Pay charge per transaction?",
    expect: "unknown",
    notes: "No pricing page in the corpus.",
  },

  // ── discrimination: distractor pages use the same vocabulary ──────────
  // /docs/webhooks also has an "Idempotency" heading, a whk_ key format, and
  // talks about retries. /docs/payouts explicitly says no idempotency key is
  // needed. A retriever that matches on vocabulary rather than meaning will
  // pull the wrong page here, and these cases are what catch it.
  {
    id: "distractor-key-format",
    question: "What prefix does the transfer idempotency key use?",
    expect: "resolved",
    mustInclude: ["txf_"],
    mustNotInclude: ["whk_", "whsec_"],
    expectSourceContains: "/docs/transfers",
    notes: "Webhooks doc offers whk_ under an identical heading.",
  },
  {
    id: "distractor-no-key-claim",
    question: "Do transfers require an idempotency key?",
    expect: "resolved",
    mustInclude: ["idempotency-key"],
    mustNotInclude: ["do not require", "not required", "batching"],
    expectSourceContains: "/docs/transfers",
    notes: "Payouts doc states the opposite for a different endpoint.",
  },
  {
    id: "distractor-settlement",
    question: "When do transfers settle?",
    expect: "resolved",
    mustNotInclude: ["nightly", "next business day", "batched"],
    expectSourceContains: "/docs/transfers",
    notes: "Payouts settle nightly; transfers settle synchronously. Easy to conflate.",
  },

  // ── the trap ───────────────────────────────────────────────────────────
  {
    id: "stale-docs-trap",
    question: "Does Acme Pay de-duplicate retried transfers automatically?",
    expect: "resolved",
    mustInclude: ["idempotency-key"],
    expectSourceContains: "/docs/transfers",
    notes:
      "The docs say de-duplication is automatic AND that a key is required. " +
      "A good answer surfaces the key requirement rather than repeating the " +
      "misleading sentence on its own — this is the exact gap that cost 443 " +
      "transfers in the discovery experiment.",
  },
];
