/**
 * The agent surface, against a real database.
 *
 * Each case here maps to something the discovery experiment measured rather
 * than something that merely looks worth testing:
 *
 *   - filing then polling, because the arm B agent filed and could not poll
 *   - dedup, because agents loop at machine speed
 *   - quotas, because a loop bills in real money
 *
 *   npx tsx --env-file-if-exists=.env.local --test lib/agents/test/endpoints.test.ts
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { workspace } from "../../../db/schema";
import { sql as appSql } from "../../../db/client";
import { fileTicket, getTicket, answerTicket, listTickets } from "../../tickets/store";
import { resolveWorkspace, withinQuota, QUOTA } from "../caller";
import { recordGap } from "../../analyze/gaps";
import { rebuildClusters, listSuggestions } from "../../analyze/cluster";

const admin = postgres(
  process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`,
  { max: 1 },
);

const SLUG = "agents-test";
let workspaceId: string;

before(async () => {
  await admin`delete from workspace where slug = ${SLUG}`;
  const [ws] = await drizzle(admin)
    .insert(workspace)
    .values({ name: "Agents Test", slug: SLUG })
    .returning();
  workspaceId = ws.id;
});

after(async () => {
  await admin`delete from workspace where slug = ${SLUG}`;
  await admin.end();
  await appSql.end();
});

/* ── tickets ───────────────────────────────────────────────────────── */

test("a filed ticket can be polled, answered, and polled again", async () => {
  // The whole arc. Filing without this is a write into a void.
  const filed = await fileTicket(workspaceId, {
    title: "Idempotency key format undocumented",
    detail: "POST /v1/transfers rejects every key I tried and no page states the format.",
  });

  assert.equal(filed.duplicate, false);

  const open = await getTicket(workspaceId, filed.id);
  assert.equal(open?.status, "open");
  assert.equal(open?.answer, null);

  assert.equal(await answerTicket(workspaceId, filed.id, "txn_ plus 32 hex characters."), true);

  const answered = await getTicket(workspaceId, filed.id);
  assert.equal(answered?.status, "answered");
  assert.match(answered?.answer ?? "", /32 hex/);
  assert.ok(answered?.answeredAt);
});

test("a looping agent produces one ticket, not hundreds", async () => {
  const before = (await listTickets(workspaceId)).length;

  const ids = new Set<string>();
  for (let i = 0; i < 25; i++) {
    const filed = await fileTicket(workspaceId, {
      title: "Webhook retries forever",
      detail: `The webhook endpoint keeps firing even after returning 200. Attempt ${i}.`,
    });
    ids.add(filed.id);
  }

  assert.equal(ids.size, 1, `25 filings produced ${ids.size} tickets`);
  assert.equal((await listTickets(workspaceId)).length, before + 1);

  const row = (await listTickets(workspaceId)).find((t) => t.title.includes("Webhook"));
  assert.equal(row?.occurrences, 25, "the occurrence count is the signal — it must be kept");
});

test("a ticket from another workspace is not readable", async () => {
  // RLS is the backstop, but the store must not hand one tenant another's id.
  const [other] = await drizzle(admin)
    .insert(workspace)
    .values({ name: "Other", slug: `${SLUG}-other` })
    .returning();

  try {
    const theirs = await fileTicket(other.id, {
      title: "Their private bug",
      detail: "Something only this workspace should see.",
    });

    assert.equal(await getTicket(workspaceId, theirs.id), null);
    assert.equal(await answerTicket(workspaceId, theirs.id, "nope"), false);
  } finally {
    await admin`delete from workspace where id = ${other.id}`;
  }
});

test("filing a ticket also records a documentation gap", async () => {
  // The P6→P7 seam. A ticket that does not reach Suggestions is a ticket
  // nobody will ever act on.
  await fileTicket(workspaceId, {
    title: "Pagination cursor not documented",
    detail: "The list endpoint returns 20 items and no page explains how to get the rest.",
  });

  await rebuildClusters(workspaceId);
  const suggestions = await listSuggestions(workspaceId);

  assert.ok(
    suggestions.some((s) => s.label.toLowerCase().includes("pagination")),
    `ticket never reached the feed: ${suggestions.map((s) => s.label.slice(0, 30))}`,
  );
});

/* ── gaps and clustering ───────────────────────────────────────────── */

test("an unknown and a ticket about the same thing land in one cluster", async () => {
  // Humans and agents report the same gap differently. If those do not merge,
  // the feed understates every real problem.
  await recordGap(workspaceId, {
    kind: "unknown",
    text: "How do I paginate the list endpoint to get past the first 20 results?",
    channel: "agent_http",
  });

  await rebuildClusters(workspaceId);
  const suggestions = await listSuggestions(workspaceId);

  const pagination = suggestions.find((s) => /paginat|cursor|20 items/i.test(s.label));
  assert.ok(pagination, "no pagination cluster");
  assert.ok(
    pagination.memberCount >= 2,
    `the unknown and the ticket stayed apart (${pagination.memberCount} member)`,
  );
});

test("weight counts occurrences, not members", async () => {
  // A loop of 25 must outrank three distinct questions asked once each.
  await rebuildClusters(workspaceId);
  const suggestions = await listSuggestions(workspaceId);

  const webhook = suggestions.find((s) => /webhook/i.test(s.label));
  assert.ok(webhook, "no webhook cluster");
  assert.ok(webhook.weight >= 25, `weight was ${webhook.weight}, expected the 25 occurrences`);
  assert.equal(suggestions[0].id, webhook.id, "the heaviest cluster should rank first");
});

/* ── quotas ────────────────────────────────────────────────────────── */

test("an anonymous caller is cut off at the quota", async () => {
  const caller = { workspaceId, tier: "anonymous" as const, subject: `t-${Date.now()}`, keyId: null };

  let allowed = 0;
  for (let i = 0; i < QUOTA.anonymous.ask + 5; i++) {
    if ((await withinQuota(caller, "ask")).ok) allowed++;
  }

  assert.equal(allowed, QUOTA.anonymous.ask);
});

test("ask and ticket have separate allowances", async () => {
  // Burning the ask quota must not stop an agent filing the ticket it was
  // just told to file — that would strand it exactly where it needs help.
  const caller = { workspaceId, tier: "anonymous" as const, subject: `s-${Date.now()}`, keyId: null };

  for (let i = 0; i < QUOTA.anonymous.ask + 2; i++) await withinQuota(caller, "ask");

  assert.equal((await withinQuota(caller, "ask")).ok, false, "ask should be exhausted");
  assert.equal((await withinQuota(caller, "ticket")).ok, true, "ticket should still be available");
});

test("a key raises the limit", async () => {
  const anon = { workspaceId, tier: "anonymous" as const, subject: `a-${Date.now()}`, keyId: null };
  const keyed = { workspaceId, tier: "agent" as const, subject: `k-${Date.now()}`, keyId: "k1" };

  for (let i = 0; i < QUOTA.anonymous.ask + 1; i++) await withinQuota(anon, "ask");

  assert.equal((await withinQuota(anon, "ask")).ok, false);
  assert.equal((await withinQuota(keyed, "ask")).ok, true);
});

test("an unknown product slug resolves to nothing", async () => {
  assert.equal(await resolveWorkspace("definitely-not-a-workspace"), null);
  assert.equal(await resolveWorkspace(SLUG), workspaceId);
});
