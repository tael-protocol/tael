/**
 * Widget key authorisation.
 *
 * The public key is published in page source — anyone can read it. The Origin
 * allowlist is therefore the real authorisation boundary, and these tests
 * exist to keep it honest. Most of them are attacks.
 *
 *   npx tsx --test lib/auth/test/apiKey.test.ts
 */

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { generateKey, originAllowed, isLocalOrigin } from "../apiKey";
import { checkRate } from "../rateLimit";
import { sql as appSql } from "../../../db/client";

test("generated keys are prefixed, long, and unique", () => {
  const a = generateKey("public");
  const b = generateKey("public");

  assert.ok(a.plaintext.startsWith("tael_pk_"));
  assert.ok(generateKey("server").plaintext.startsWith("tael_sk_"));
  assert.ok(generateKey("agent").plaintext.startsWith("tael_ak_"));

  assert.ok(a.plaintext.length > 40, "key is too short to resist guessing");
  assert.notEqual(a.plaintext, b.plaintext);
  assert.notEqual(a.hash, b.hash);
});

test("the stored prefix cannot reconstruct the key", () => {
  const { plaintext, prefix, hash } = generateKey("public");

  assert.ok(plaintext.startsWith(prefix));
  assert.ok(prefix.length < plaintext.length / 2, "prefix reveals too much of the key");
  assert.ok(!hash.includes(plaintext), "the plaintext leaked into the stored hash");
});

test("an empty allowlist denies everything", () => {
  // A key created without domains configured must be inert, not open to the
  // internet. Defaulting the other way turns a misconfiguration into a breach.
  assert.equal(originAllowed("https://acme.test", []), false);
});

test("a missing Origin is denied", () => {
  // Browsers always send Origin on cross-origin POSTs. Its absence means a
  // non-browser caller, which a *public* key does not authorise.
  assert.equal(originAllowed(null, ["acme.test"]), false);
});

test("exact host matches are allowed", () => {
  assert.equal(originAllowed("https://acme.test", ["acme.test"]), true);
  assert.equal(originAllowed("https://acme.test:8443", ["acme.test"]), true);
  assert.equal(originAllowed("http://ACME.TEST", ["acme.test"]), true);
});

test("suffix attacks are rejected", () => {
  // The classic allowlist bypass: register a domain that ends with the
  // allowed one. A naive endsWith() check hands the attacker a valid key.
  assert.equal(originAllowed("https://acme.test.evil.net", ["acme.test"]), false);
  assert.equal(originAllowed("https://notacme.test", ["acme.test"]), false);
  assert.equal(originAllowed("https://evil.net/acme.test", ["acme.test"]), false);
});

test("subdomains are not implied by a bare domain", () => {
  // Allowing acme.com must not silently allow every subdomain — one of which
  // may be user-content hosting that anyone can publish to.
  assert.equal(originAllowed("https://app.acme.test", ["acme.test"]), false);
});

test("wildcards cover subdomains and the base, and nothing else", () => {
  assert.equal(originAllowed("https://app.acme.test", ["*.acme.test"]), true);
  assert.equal(originAllowed("https://deep.app.acme.test", ["*.acme.test"]), true);
  assert.equal(originAllowed("https://acme.test", ["*.acme.test"]), true);

  assert.equal(originAllowed("https://acme.test.evil.net", ["*.acme.test"]), false);
  assert.equal(originAllowed("https://evilacme.test", ["*.acme.test"]), false);
});

test("a malformed Origin is denied rather than throwing", () => {
  // An unhandled throw here would be a 500 on a public endpoint, which is a
  // cheap denial-of-service.
  for (const bad of ["not a url", "", "javascript:alert(1)", "//evil.net"]) {
    assert.equal(originAllowed(bad, ["acme.test"]), false, `accepted: ${bad}`);
  }
});

test("localhost is recognised for development only", () => {
  assert.equal(isLocalOrigin("http://localhost:3001"), true);
  assert.equal(isLocalOrigin("http://127.0.0.1:3000"), true);
  assert.equal(isLocalOrigin("https://acme.test"), false);
  assert.equal(isLocalOrigin("https://localhost.evil.net"), false);
});

test("rate limiting blocks past the limit and reports a retry delay", async () => {
  const key = `rl-${Date.now()}-${Math.random()}`;

  for (let i = 0; i < 3; i++) {
    const r = await checkRate(key, 3, 60_000);
    assert.equal(r.ok, true, `request ${i + 1} was blocked early`);
  }

  const blocked = await checkRate(key, 3, 60_000);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfterSec > 0, "no Retry-After guidance given");
});

test("rate limit buckets are per key", async () => {
  const a = `a-${Date.now()}-${Math.random()}`;
  const b = `b-${Date.now()}-${Math.random()}`;

  await checkRate(a, 1, 60_000);

  const other = await checkRate(b, 1, 60_000);
  assert.equal(other.ok, true, "one tenant's traffic throttled another's");
});

test("the window expires", async () => {
  const key = `w-${Date.now()}-${Math.random()}`;

  await checkRate(key, 1, 1);
  await new Promise((r) => setTimeout(r, 10));

  const after = await checkRate(key, 1, 1);
  assert.equal(after.ok, true, "the window never reset");
});

test("concurrent requests cannot both slip past the last slot", async () => {
  /**
   * The whole reason the counter moved to Postgres.
   *
   * Read-then-write lets two simultaneous callers both see "one slot left"
   * and both take it — and machine-speed callers arrive simultaneously by
   * definition, so this is the normal case rather than a rare race. Twenty
   * concurrent requests against a limit of five must allow exactly five.
   */
  const key = `race-${Date.now()}-${Math.random()}`;

  const results = await Promise.all(
    Array.from({ length: 20 }, () => checkRate(key, 5, 60_000)),
  );

  assert.equal(results.filter((r) => r.ok).length, 5);
});

test("the counter is shared, not per process", async () => {
  // A second "instance" is simulated by a separate call path — the point is
  // that nothing in this module holds state, so there is nothing for a deploy
  // to reset or for a second container to miss.
  const key = `shared-${Date.now()}-${Math.random()}`;

  await checkRate(key, 2, 60_000);
  await checkRate(key, 2, 60_000);

  assert.equal((await checkRate(key, 2, 60_000)).ok, false);
});

after(async () => {
  // The limiter now talks to Postgres, so the pool has to be closed or the
  // test runner hangs.
  await appSql.end();
});
