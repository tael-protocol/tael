import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { withWorkspace, sql as appSql } from "../../../db/client";
import { workspace, source, document, chunk } from "../../../db/schema";
import { syncSource } from "../../ingest/run";
const admin = postgres(process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`, { max: 1 });
const db = drizzle(admin);
async function main() {
  await admin`delete from workspace where slug='real'`;
  const [w] = await db.insert(workspace).values({ name: "Real", slug: "real" }).returning();
  const [s] = await db.insert(source).values({
    workspaceId: w.id, kind: "website", label: "MCP docs",
    config: { url: "https://modelcontextprotocol.io/docs/2026-07-28/", maxPages: 25, concurrency: 4 },
  }).returning();
  const t0 = Date.now();
  const r = await syncSource(w.id, s.id);
  console.log(`${r.pagesFetched} pages → ${r.documentsChanged} docs, ${r.chunksIndexed} chunks in ${((Date.now()-t0)/1000).toFixed(0)}s`);
  const docs = await withWorkspace(w.id, tx => tx.select({u:document.url,t:document.title}).from(document));
  console.log(`\nPAGES (${docs.length}):`);
  docs.forEach(d => console.log(`  ${(d.t??"").slice(0,48).padEnd(50)} ${d.u.replace("https://modelcontextprotocol.io","")}`));
  await admin.end(); await appSql.end();
}
main().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
