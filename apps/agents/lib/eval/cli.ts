#!/usr/bin/env tsx
/**
 * Run the eval set against a throwaway workspace.
 *
 *   npm run eval              # default: limit 8
 *   npm run eval -- --limit 4 # sweep retrieval depth
 *
 * Builds its own corpus from a local fixture server rather than crawling a real
 * site: the set asserts what is and is not present, so the corpus has to be
 * exactly known. A live site that adds a refunds page would silently turn the
 * abstention cases into failures that say nothing about the pipeline.
 */

import { createServer } from "node:http";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { workspace, source } from "../../db/schema";
import { sql as appSql } from "../../db/client";
import { syncSource } from "../ingest/run";
import { runEval, formatReport } from "./run";
import { ACME_CASES } from "./sets/acme";
import { MCP_CASES } from "./sets/mcp-docs";

const PORT = 4411;
const BASE = `http://localhost:${PORT}`;
const SLUG = "eval-run";

const page = (title: string, body: string) => `<!doctype html>
<html><head><title>${title}</title></head><body>
<nav class="navbar">Home Docs</nav>
<main>${body}</main>
<footer class="footer">© Acme</footer>
</body></html>`;

const PAGES: Record<string, string> = {
  "/docs/transfers": page(
    "Transfers",
    `<h1>Transfers</h1>
     <p>POST /v1/transfer moves funds between held accounts. Transfers settle synchronously.</p>
     <h2>Idempotency</h2>
     <p>POST /v1/transfer requires an Idempotency-Key header. Omitting it returns idempotency_key_required with HTTP 400.</p>
     <pre>Idempotency-Key: txf_0123456789abcdef0123456789abcdef</pre>
     <p>The key is txf_ followed by exactly 32 lowercase hexadecimal characters. Uppercase is rejected with 422.</p>
     <h2>Retries</h2>
     <p>Acme Pay de-duplicates repeated transfer requests. Retrying with the same Idempotency-Key within 24 hours returns the original transfer and does not move funds a second time. After 24 hours the key is released and a retry executes a second transfer.</p>`,
  ),
  "/docs/quickstart": page(
    "Quickstart",
    `<h1>Quickstart</h1>
     <h2>Authentication</h2>
     <p>Every request takes a bearer token. Sandbox tokens begin with sk_test_ and the sandbox accepts any such token.</p>
     <h2>Amounts</h2>
     <p>Amounts are integer minor units. The sandbox supports USD only.</p>`,
  ),

  /**
   * Distractors — semantically adjacent, factually wrong for the questions asked.
   *
   * Without these the corpus is so small that retrieving one chunk and
   * retrieving eight give the same answer, and the suite reports 100% at every
   * depth. A set that cannot fail is not measuring anything.
   *
   * Each page below is near-miss content a real docs site would genuinely have:
   * the same vocabulary, a different subject. Retrieval now has to discriminate
   * rather than just return the only thing present.
   */
  "/docs/webhooks": page(
    "Webhooks",
    `<h1>Webhooks</h1>
     <h2>Idempotency</h2>
     <p>Webhook deliveries are retried up to five times with exponential backoff. Each delivery carries a Webhook-Id header, formatted as whk_ followed by 24 characters. Handlers must be idempotent because the same event may be delivered more than once.</p>
     <h2>Signatures</h2>
     <p>Verify the Webhook-Signature header before processing. Signing secrets begin with whsec_.</p>`,
  ),
  "/docs/payouts": page(
    "Payouts",
    `<h1>Payouts</h1>
     <h2>Timing</h2>
     <p>Payouts to a connected bank account are batched nightly and settle on the next business day. Payout amounts are integer minor units, same as transfers.</p>
     <h2>Retries</h2>
     <p>A failed payout is retried automatically the following night. Payouts do not require an idempotency key because batching de-duplicates them server side.</p>`,
  ),
  "/docs/errors": page(
    "Error reference",
    `<h1>Error reference</h1>
     <p>insufficient_funds — the source balance is below the requested amount.</p>
     <p>unknown_account — the from or to account does not exist.</p>
     <p>currency_unsupported — the sandbox accepts USD only.</p>
     <p>rate_limited — too many requests. Not currently returned by the sandbox.</p>`,
  ),
};

async function main() {
  const limitArg = process.argv.indexOf("--limit");
  const limit = limitArg > -1 ? Number(process.argv[limitArg + 1]) : 8;

  /**
   * --real runs against an existing crawled corpus instead of the fixture.
   *
   * The fixture proves the machinery; it passes at every retrieval depth and
   * so cannot detect degradation. A real corpus has distractors nobody
   * designed, which is where retrieval is actually tested. Seed it with
   * scratch-corpus.ts first.
   */
  const useReal = process.argv.includes("--real");

  const server = createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0];
    if (path === "/sitemap.xml") {
      res.writeHead(200, { "Content-Type": "application/xml" });
      res.end(`<urlset>${Object.keys(PAGES).map((p) => `<loc>${BASE}${p}</loc>`).join("")}</urlset>`);
      return;
    }
    const body = PAGES[path];
    if (!body) return void res.writeHead(404).end("nope");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(body);
  });
  await new Promise<void>((r) => server.listen(PORT, r));

  const admin = postgres(
    process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`,
    { max: 1 },
  );
  const db = drizzle(admin);

  try {
    await admin`delete from workspace where slug = ${SLUG}`;
    const [ws] = await db.insert(workspace).values({ name: "Eval", slug: SLUG }).returning();
    const [src] = await db
      .insert(source)
      .values({
        workspaceId: ws.id,
        kind: "website",
        label: "Acme fixture",
        config: { url: `${BASE}/docs/transfers`, maxPages: 10 },
      })
      .returning();

    /**
     * --empty is the negative control.
     *
     * A suite that has only ever been green tells you nothing — it might be
     * asserting correctly, or it might be asserting nothing at all. Running the
     * same cases against an empty corpus must turn every expect-resolved case
     * red while the expect-unknown cases stay green. If that doesn't happen,
     * the suite is decorative and every green run above it was meaningless.
     */
    if (process.argv.includes("--empty")) {
      console.log("  NEGATIVE CONTROL — no corpus indexed");
      console.log("  expect: all 'resolved' cases fail, all 'unknown' cases pass\n");
    } else {
      process.stdout.write("  indexing fixture corpus… ");
      const ingest = await syncSource(ws.id, src.id);
      console.log(`${ingest.documentsChanged} docs, ${ingest.chunksIndexed} chunks`);
    }

    const report = await runEval(ws.id, ACME_CASES, { limit });
    console.log(formatReport(report));

    await admin`delete from workspace where slug = ${SLUG}`;

    // Non-zero exit on failure so this can gate a commit or CI step.
    process.exitCode = report.summary.passed === report.summary.total ? 0 : 1;
  } finally {
    await admin.end();
    await appSql.end();
    await new Promise<void>((r) => server.close(() => r()));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
