/**
 * End-to-end ingestion against a local fixture site.
 *
 * Deterministic and dependency-free on purpose: a test that crawls a real site
 * fails when that site changes, and loads someone else's server on every run.
 *
 *   npx tsx --test lib/ingest/test/pipeline.test.ts
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, sql as dsql } from "drizzle-orm";
import { withWorkspace, sql as appSql } from "../../../db/client";
import { workspace, source, document, chunk } from "../../../db/schema";
import { syncSource } from "../run";
import { extract } from "../extract";
import { chunkBlocks } from "../chunk";
import { EMBEDDING_DIMENSIONS } from "../embed";

const adminUrl =
  process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`;
const admin = postgres(adminUrl, { max: 1 });
const adminDb = drizzle(admin);

const PORT = 4311;
const BASE = `http://localhost:${PORT}`;

const page = (title: string, body: string) => `<!doctype html>
<html><head><title>${title}</title></head><body>
  <nav class="navbar"><a href="/">Home</a><a href="/docs/transfers">Transfers</a></nav>
  <header class="header">Acme Pay — site-wide boilerplate that must not be indexed</header>
  <main>${body}</main>
  <footer class="footer">© Acme. Boilerplate that must not be indexed.</footer>
</body></html>`;

const PAGES: Record<string, string> = {
  "/docs/transfers": page(
    "Transfers",
    `<h1>Transfers</h1>
     <p>Move funds between held accounts.</p>
     <h2>Retries</h2>
     <p>Transfers are safe to retry when you supply a key.</p>
     <pre>Idempotency-Key: txf_0123456789abcdef0123456789abcdef</pre>
     <h2>Errors</h2>
     <p>A missing key returns idempotency_key_required.</p>`,
  ),
  "/docs/quickstart": page(
    "Quickstart",
    `<h1>Quickstart</h1>
     <h2>Authentication</h2>
     <p>Every request takes a bearer token starting with sk_test_.</p>`,
  ),
};

let server: Server;
let ws: string;
let src: string;
let version = 0;

before(async () => {
  server = createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0];
    if (path === "/sitemap.xml") {
      res.writeHead(200, { "Content-Type": "application/xml" });
      res.end(
        `<urlset>${Object.keys(PAGES).map((p) => `<loc>${BASE}${p}</loc>`).join("")}</urlset>`,
      );
      return;
    }
    const body = PAGES[path];
    if (!body) {
      res.writeHead(404).end("nope");
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    // version lets a later test mutate one page and prove the hash-skip path
    res.end(version === 0 ? body : body.replace("Move funds", "Move funds instantly"));
  });
  await new Promise<void>((r) => server.listen(PORT, r));

  await admin`delete from workspace where slug = 'ingest-test'`;
  const [w] = await adminDb
    .insert(workspace)
    .values({ name: "Ingest Test", slug: "ingest-test" })
    .returning();
  ws = w.id;

  const [s] = await adminDb
    .insert(source)
    .values({
      workspaceId: ws,
      kind: "website",
      label: "Fixture docs",
      config: { url: `${BASE}/docs/transfers`, maxPages: 10 },
    })
    .returning();
  src = s.id;
});

after(async () => {
  await admin`delete from workspace where slug = 'ingest-test'`;
  await admin.end();
  await appSql.end();
  await new Promise<void>((r) => server.close(() => r()));
});

test("extract strips boilerplate and builds heading paths", () => {
  const { title, blocks } = extract(PAGES["/docs/transfers"]);

  assert.equal(title, "Transfers");

  const all = blocks.map((b) => b.text).join(" ");
  assert.ok(!all.includes("boilerplate"), "nav/header/footer leaked into content");

  const retries = blocks.find((b) => b.text.includes("safe to retry"));
  assert.deepEqual(retries?.path, ["Transfers", "Retries"], "heading path wrong");
});

test("chunker keeps a code block whole and prepends its heading", () => {
  const { blocks } = extract(PAGES["/docs/transfers"]);
  const chunks = chunkBlocks(blocks);

  const withKey = chunks.find((c) => c.text.includes("txf_0123456789abcdef"));
  assert.ok(withKey, "the key example was lost or split");
  assert.ok(
    withKey.text.startsWith("Transfers > Retries"),
    "heading path not prepended to chunk text",
  );
});

test("sync indexes the fixture site", async () => {
  const result = await syncSource(ws, src);

  assert.equal(result.pagesFetched, 2, "sitemap should yield both pages");
  assert.equal(result.documentsChanged, 2);
  assert.ok(result.chunksIndexed > 0);

  const rows = await withWorkspace(ws, (tx) =>
    tx.select().from(source).where(eq(source.id, src)),
  );
  assert.equal(rows[0].status, "enabled");
  assert.equal(rows[0].documentCount, 2);
});

test("re-sync skips unchanged pages", async () => {
  const result = await syncSource(ws, src);

  assert.equal(result.documentsChanged, 0, "unchanged pages were re-embedded");
  assert.equal(result.documentsSkipped, 2);
});

test("a changed page is re-indexed, its neighbour is not", async () => {
  version = 1; // mutates only /docs/transfers
  const result = await syncSource(ws, src);

  assert.equal(result.documentsChanged, 1, "exactly one page changed");
  assert.equal(result.documentsSkipped, 1);
});

test("every chunk is retrievable by exact identifier", async () => {
  // The case vector search is weakest at, and what agents actually ask about.
  const hits = await withWorkspace(ws, (tx) =>
    tx
      .select({ text: chunk.text })
      .from(chunk)
      .where(dsql`${chunk.searchVector} @@ websearch_to_tsquery('english', 'idempotency_key_required')`),
  );
  assert.ok(hits.length > 0, "exact error code not retrievable by keyword search");
});

test("chunks carry embeddings of the declared dimension", async () => {
  // Read the constant rather than hardcoding a number — the schema, the
  // embedder, and this assertion must move together or vectors silently stop
  // being comparable.
  const [row] = await withWorkspace(ws, (tx) =>
    tx
      .select({ dims: dsql<number>`vector_dims(${chunk.embedding})` })
      .from(chunk)
      .limit(1),
  );
  assert.equal(row.dims, EMBEDDING_DIMENSIONS);
});

test("the same page served at several URLs is stored once", () => {
  // Real sites serve one page at versioned and unversioned paths. Indexing
  // each separately triples embedding spend and puts near-identical chunks in
  // competition in top-k.
  const html = PAGES["/docs/transfers"].replace(
    "</head>",
    `<link rel="canonical" href="${BASE}/docs/transfers"></head>`,
  );

  const a = extract(html, `${BASE}/docs/transfers`);
  const b = extract(html, `${BASE}/v2/docs/transfers`);

  assert.equal(a.canonicalUrl, `${BASE}/docs/transfers`);
  assert.equal(b.canonicalUrl, `${BASE}/docs/transfers`, "canonical not resolved from a variant path");
});

test("a cross-origin canonical is ignored", () => {
  // Honouring it would store a URL we never fetched and cannot re-crawl.
  const html = PAGES["/docs/transfers"].replace(
    "</head>",
    `<link rel="canonical" href="https://elsewhere.example/docs"></head>`,
  );
  const { canonicalUrl } = extract(html, `${BASE}/docs/transfers`);
  assert.equal(canonicalUrl, null);
});

test("ingested rows are tenant-isolated", async () => {
  // Same guarantee as P0, now over content the pipeline wrote.
  const [other] = await adminDb
    .insert(workspace)
    .values({ name: "Other", slug: "ingest-test-other" })
    .returning();

  const leaked = await withWorkspace(other.id, (tx) => tx.select().from(chunk));
  assert.equal(leaked.length, 0, "another tenant can read ingested chunks");

  await admin`delete from workspace where id = ${other.id}`;
});
