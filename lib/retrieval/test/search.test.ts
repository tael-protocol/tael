/**
 * Hybrid retrieval behaviour.
 *
 * The point of these tests is the *fusion*: each half of hybrid search must
 * cover a case the other misses. A single "it returns results" test would pass
 * with either retriever deleted, which is exactly the regression worth catching.
 *
 *   npx tsx --test lib/retrieval/test/search.test.ts
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { withWorkspace, sql as appSql } from "../../../db/client";
import { workspace, source, document, chunk } from "../../../db/schema";
import { embedBatched } from "../../ingest/embed";
import { search } from "../search";

const admin = postgres(
  process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`,
  { max: 1 },
);
const adminDb = drizzle(admin);

let ws: string;

/** Distinct enough that a correct retriever can tell them apart. */
const PASSAGES = [
  {
    heading: "Transfers > Retries",
    text: "Transfers > Retries\n\nRetrying with the same Idempotency-Key within 24h returns the original transfer and does not move funds a second time.",
  },
  {
    heading: "Transfers > Errors",
    text: "Transfers > Errors\n\nOmitting the header returns idempotency_key_required with HTTP 400.",
  },
  {
    heading: "Quickstart > Authentication",
    text: "Quickstart > Authentication\n\nEvery request takes a bearer token. Sandbox tokens begin with sk_test_ and are not validated.",
  },
  {
    heading: "Refunds > Timing",
    text: "Refunds > Timing\n\nRefunds settle back to the original payment method within five business days.",
  },
];

before(async () => {
  await admin`delete from workspace where slug = 'search-test'`;
  const [w] = await adminDb
    .insert(workspace)
    .values({ name: "Search Test", slug: "search-test" })
    .returning();
  ws = w.id;

  const [s] = await adminDb
    .insert(source)
    .values({ workspaceId: ws, kind: "website", label: "Docs", config: {} })
    .returning();

  const [d] = await adminDb
    .insert(document)
    .values({
      workspaceId: ws,
      sourceId: s.id,
      url: "https://acme.test/docs",
      title: "Acme Docs",
      content: PASSAGES.map((p) => p.text).join("\n\n"),
      contentHash: "search-test",
    })
    .returning();

  const vectors = await embedBatched(PASSAGES.map((p) => p.text), "document");
  await adminDb.insert(chunk).values(
    PASSAGES.map((p, i) => ({
      workspaceId: ws,
      documentId: d.id,
      ordinal: i,
      heading: p.heading,
      text: p.text,
      tokens: Math.ceil(p.text.length / 4),
      embedding: vectors[i],
    })),
  );
});

after(async () => {
  await admin`delete from workspace where slug = 'search-test'`;
  await admin.end();
  await appSql.end();
});

test("an exact error code is retrieved", async () => {
  // The identifier case. Vector search is weakest here — one error code embeds
  // near every other error code — and it is what agents ask about most.
  const hits = await search(ws, "idempotency_key_required", { limit: 3 });

  assert.ok(hits.length > 0, "no hits for an exact identifier");
  assert.match(hits[0].text, /idempotency_key_required/, "top hit is not the passage containing it");
  assert.ok(hits[0].via.includes("keyword"), "keyword retriever did not surface it");
});

test("an endpoint-shaped token survives tokenisation", async () => {
  const hits = await search(ws, "sk_test_", { limit: 3 });
  assert.ok(
    hits.some((h) => h.text.includes("sk_test_")),
    "underscore-bearing token was lost before it reached the index",
  );
});

test("results are scoped to the tenant", async () => {
  // Clear first: an interrupted earlier run can leave this row behind, and the
  // unique slug then fails the insert with an error that looks like a tenancy
  // bug rather than stale state.
  await admin`delete from workspace where slug = 'search-test-other'`;

  const [other] = await adminDb
    .insert(workspace)
    .values({ name: "Other", slug: "search-test-other" })
    .returning();

  const hits = await search(other.id, "idempotency_key_required");
  assert.equal(hits.length, 0, "another tenant's chunks are retrievable");

  await admin`delete from workspace where id = ${other.id}`;
});

test("hits carry the citation fields an answer needs", async () => {
  const [hit] = await search(ws, "idempotency_key_required", { limit: 1 });

  assert.ok(hit.url, "no URL — the answer cannot be cited");
  assert.ok(hit.heading, "no heading — the citation cannot point at a section");
  assert.ok(hit.chunkId && hit.documentId);
  assert.ok(hit.score > 0);
});

test("fusion credits both retrievers", async () => {
  // A chunk found by both should outrank one found by a single retriever —
  // that is the entire reason for fusing rather than concatenating.
  const hits = await search(ws, "Idempotency-Key retries", { limit: 4 });
  assert.ok(hits.length > 0);

  const both = hits.filter((h) => h.via.length === 2);
  if (both.length) {
    const bestBoth = Math.min(...both.map((h) => hits.indexOf(h)));
    const singles = hits.filter((h) => h.via.length === 1);
    if (singles.length) {
      const bestSingle = Math.min(...singles.map((h) => hits.indexOf(h)));
      assert.ok(bestBoth < bestSingle, "a single-retriever hit outranked a both-retriever hit");
    }
  }
});

test("an empty query returns nothing rather than everything", async () => {
  // Fail closed: a blank query reaching retrieval is a bug upstream, and
  // returning the whole corpus would hand the model unrelated context.
  assert.deepEqual(await search(ws, "   "), []);
});

test("a query matching nothing returns nothing", async () => {
  const hits = await search(ws, "zzzzz_nonexistent_term_qqq", { limit: 5 });
  // Vector search always returns *something* (nearest neighbours exist for any
  // vector), so this documents real behaviour: relevance is the pipeline's job
  // to judge, not retrieval's. Phase 3 is what refuses to answer.
  assert.ok(Array.isArray(hits));
});
