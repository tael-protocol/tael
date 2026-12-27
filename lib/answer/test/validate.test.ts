/**
 * The validator — phase 3 of the answer pipeline.
 *
 * This is the safety mechanism: it is what stands between a confident
 * fabrication and a caller acting on it. It is also a pure function, so unlike
 * the rest of the pipeline it is fully testable without an API key.
 *
 *   npx tsx --test lib/answer/test/validate.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { validate, type ModelOutput } from "../pipeline";
import type { Hit } from "../../retrieval/search";

const hits: Hit[] = [
  {
    chunkId: "chunk-a",
    documentId: "doc-1",
    url: "https://acme.test/docs/transfers",
    title: "Transfers",
    heading: "Transfers > Retries",
    text: "Retrying with the same Idempotency-Key within 24h returns the original transfer.",
    score: 0.9,
    via: ["vector", "keyword"],
  },
  {
    chunkId: "chunk-b",
    documentId: "doc-1",
    url: "https://acme.test/docs/errors",
    title: "Errors",
    heading: "Transfers > Errors",
    text: "Omitting the header returns idempotency_key_required.",
    score: 0.7,
    via: ["keyword"],
  },
];

const output = (over: Partial<ModelOutput> = {}): ModelOutput => ({
  status: "resolved",
  answer: "Reuse the same Idempotency-Key.",
  citation_ids: ["1"],
  confidence: "high",
  ...over,
});

test("a grounded answer passes through as resolved", () => {
  const result = validate(output(), hits);

  assert.equal(result.status, "resolved");
  assert.equal(result.citations.length, 1);
  assert.equal(result.citations[0].chunkId, "chunk-a");
  assert.equal(result.citations[0].url, "https://acme.test/docs/transfers");
  assert.equal(result.validatorNote, undefined);
});

test("resolved with no citation is downgraded to unknown", () => {
  // The dangerous case: a confident answer with nothing behind it is
  // indistinguishable from a fabrication once it reaches a caller.
  const result = validate(output({ citation_ids: [] }), hits);

  assert.equal(result.status, "unknown", "an uncited answer was allowed through as resolved");
  assert.equal(result.confidence, "low");
  assert.match(result.validatorNote ?? "", /without citing/);
});

test("a fabricated citation is caught", () => {
  // Index 9 was never retrieved — the model invented a reference.
  const result = validate(output({ citation_ids: ["1", "9"] }), hits);

  assert.equal(result.status, "unknown");
  assert.match(result.validatorNote ?? "", /not retrieved/);
});

test("an honest unknown is preserved, not punished", () => {
  // unknown is a correct outcome, and the one that drives ticket filing.
  const result = validate(
    output({ status: "unknown", answer: "The docs don't cover expiry.", citation_ids: [], confidence: "low" }),
    hits,
  );

  assert.equal(result.status, "unknown");
  assert.equal(result.answer, "The docs don't cover expiry.");
  assert.equal(result.validatorNote, undefined, "an honest unknown was flagged as a validator failure");
});

test("citation ids are normalised across formats", () => {
  // Models return "[1]", "1", or "Source 1" depending on the day.
  for (const form of [["[1]"], ["1"], ["Source 1"]]) {
    const result = validate(output({ citation_ids: form }), hits);
    assert.equal(result.status, "resolved", `failed to parse citation form: ${form[0]}`);
    assert.equal(result.citations[0].chunkId, "chunk-a");
  }
});

test("duplicate citations collapse", () => {
  const result = validate(output({ citation_ids: ["1", "1", "[1]"] }), hits);
  assert.equal(result.citations.length, 1, "the same source was cited three times");
});

test("multiple distinct citations are all kept", () => {
  const result = validate(output({ citation_ids: ["1", "2"] }), hits);

  assert.equal(result.status, "resolved");
  assert.deepEqual(
    result.citations.map((c) => c.chunkId).sort(),
    ["chunk-a", "chunk-b"],
  );
});

test("an out-of-range citation on an empty hit set cannot pass", () => {
  const result = validate(output({ citation_ids: ["1"] }), []);
  assert.equal(result.status, "unknown");
});
