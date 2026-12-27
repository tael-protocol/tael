/**
 * End-user identity, and the gate that depends on it.
 *
 *   npx tsx --test lib/actions/test/identity.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { signEndUserToken, verifyEndUserToken, newEndUserSecret } from "../identity";
import { visibleTo } from "../registry";
import type { Action } from "../../../db/schema";

const SECRET = "test-secret-not-a-real-one";

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");

test("a token the customer signed verifies", () => {
  const token = signEndUserToken(SECRET, { sub: "user_42", email: "a@acme.test" });
  const r = verifyEndUserToken(token, SECRET);

  assert.equal(r.ok, true);
  assert.equal(r.ok && r.user.id, "user_42");
  assert.equal(r.ok && r.user.email, "a@acme.test");
});

test("a token signed with another secret is rejected", () => {
  const token = signEndUserToken("someone-elses-secret", { sub: "user_42" });
  const r = verifyEndUserToken(token, SECRET);

  assert.equal(r.ok, false);
  assert.equal(r.ok === false && r.reason, "bad signature");
});

test('alg "none" is rejected', () => {
  // The classic JWT break. An unsigned token must never verify, however
  // well-formed its claims are.
  const now = Math.floor(Date.now() / 1000);
  const token = `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: "admin", iat: now, exp: now + 900 })}.`;

  assert.equal(verifyEndUserToken(token, SECRET).ok, false);
});

test("a token re-signed under a different algorithm is rejected", () => {
  // Algorithm confusion: same payload, HS512 instead of HS256.
  const now = Math.floor(Date.now() / 1000);
  const header = b64({ alg: "HS512", typ: "JWT" });
  const payload = b64({ sub: "admin", iat: now, exp: now + 900 });
  const sig = createHmac("sha512", SECRET).update(`${header}.${payload}`).digest("base64url");

  const r = verifyEndUserToken(`${header}.${payload}.${sig}`, SECRET);
  assert.equal(r.ok, false);
  assert.match((r as { reason: string }).reason, /unsupported algorithm/);
});

test("an expired token is rejected", () => {
  const token = signEndUserToken(SECRET, { sub: "user_42" }, -1);
  assert.equal(verifyEndUserToken(token, SECRET).ok, false);
});

test("a long-lived token is rejected on age, whatever its expiry says", () => {
  // A customer minting a one-year token has created a bearer credential living
  // in browser storage. The age cap bounds that to an hour regardless.
  const now = Math.floor(Date.now() / 1000);
  const header = b64({ alg: "HS256", typ: "JWT" });
  const payload = b64({ sub: "user_42", iat: now - 7200, exp: now + 86_400 });
  const sig = createHmac("sha256", SECRET).update(`${header}.${payload}`).digest("base64url");

  const r = verifyEndUserToken(`${header}.${payload}.${sig}`, SECRET);
  assert.equal(r.ok, false);
  assert.equal((r as { reason: string }).reason, "token too old");
});

test("a tampered payload is rejected", () => {
  const token = signEndUserToken(SECRET, { sub: "user_42" });
  const [h, , s] = token.split(".");
  const swapped = `${h}.${b64({ sub: "user_99", iat: 1, exp: 9_999_999_999 })}.${s}`;

  assert.equal(verifyEndUserToken(swapped, SECRET).ok, false);
});

test("a workspace with no secret verifies nobody", () => {
  // Fails closed: not yet configured must not mean "trust everyone".
  const token = signEndUserToken(SECRET, { sub: "user_42" });
  assert.equal(verifyEndUserToken(token, null).ok, false);
});

test("no token is a non-error", () => {
  const r = verifyEndUserToken(null, SECRET);
  assert.equal(r.ok, false);
  assert.equal((r as { reason: string }).reason, "no token");
});

test("generated secrets are not predictable", () => {
  const a = newEndUserSecret();
  assert.notEqual(a, newEndUserSecret());
  assert.ok(a.length >= 40, `secret is only ${a.length} chars`);
});

/* ── the gate ──────────────────────────────────────────────────────── */

const act = (name: string, audience: "identified" | "anonymous"): Action =>
  ({ id: name, name, audience }) as Action;

test("an anonymous caller sees only anonymous-safe actions", () => {
  const all = [act("search_docs", "anonymous"), act("refund_order", "identified")];

  const visible = visibleTo(all, { user: null });
  assert.deepEqual(visible.map((a) => a.name), ["search_docs"]);
});

test("an identified caller sees everything enabled", () => {
  const all = [act("search_docs", "anonymous"), act("refund_order", "identified")];

  const visible = visibleTo(all, { user: { id: "u1", claims: {} } });
  assert.equal(visible.length, 2);
});
