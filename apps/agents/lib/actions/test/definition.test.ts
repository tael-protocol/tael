/**
 * What the dashboard will and will not accept as an action definition.
 *
 * Validation here is not about tidy data — each rule below stops a specific
 * way an action can be dangerous or quietly broken.
 *
 *   npx tsx --test lib/actions/test/definition.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDefinition } from "../definition";

const valid = {
  name: "get_order_status",
  description: "Look up the delivery status of an order by its id.",
  inputSchema: '{"order_id":"string"}',
  endpoint: "https://api.acme.com/orders",
  confirm: "never",
  audience: "anonymous",
};

const err = (r: ReturnType<typeof parseDefinition>) => ("error" in r ? r.error : "");

test("a complete definition parses", () => {
  const r = parseDefinition(valid);
  assert.ok("value" in r, err(r));
  assert.deepEqual(r.value.inputSchema, { order_id: "string" });
});

test("a name the model API would reject is refused", () => {
  for (const name of ["get-order", "2fast", "get order", ""]) {
    assert.match(err(parseDefinition({ ...valid, name })), /Name must/, `accepted "${name}"`);
  }
});

test("a throwaway description is refused", () => {
  // The description is the prompt that decides when the action fires.
  assert.match(err(parseDefinition({ ...valid, description: "refund" })), /Describe when/);
});

test("a plain-http endpoint is refused, but localhost is allowed", () => {
  assert.match(err(parseDefinition({ ...valid, endpoint: "http://api.acme.com/x" })), /https/);
  assert.ok("value" in parseDefinition({ ...valid, endpoint: "http://localhost:4000/x" }));
});

test("a half-configured threshold is refused at definition time", () => {
  // decide() fails closed on this, but silently requiring approval for
  // everything is not what the person configuring it meant.
  const r = parseDefinition({
    ...valid,
    audience: "identified",
    confirm: "over_threshold",
    thresholdField: "amount",
  });
  assert.match(err(r), /field and a limit/);
});

test("an anonymous action may not have side effects", () => {
  // An anonymous visitor approving a refund is still an anonymous visitor
  // issuing a refund — the approval prompt does not fix the identity problem.
  assert.match(
    err(parseDefinition({ ...valid, audience: "anonymous", confirm: "always" })),
    /read-only/,
  );
});

test("auth without a secret is refused", () => {
  assert.match(err(parseDefinition({ ...valid, authKind: "bearer" })), /secret is required/);
  assert.match(
    err(parseDefinition({ ...valid, authKind: "header", authSecret: "s" })),
    /header name is required/,
  );
});

test("a malformed input schema is refused", () => {
  assert.match(err(parseDefinition({ ...valid, inputSchema: "not json" })), /JSON object/);
  assert.match(err(parseDefinition({ ...valid, inputSchema: "[1,2]" })), /JSON object/);
});

test("threshold fields are dropped when the policy does not use them", () => {
  // Otherwise a stale limit sits in the row, invisible in the UI, waiting to
  // take effect if someone switches the policy back.
  const r = parseDefinition({ ...valid, thresholdField: "amount", thresholdValue: 50 });
  assert.ok("value" in r);
  assert.equal(r.value.thresholdField, null);
  assert.equal(r.value.thresholdValue, null);
});
