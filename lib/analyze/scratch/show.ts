#!/usr/bin/env tsx
/**
 * Rebuild the clusters for a workspace and print the Suggestions feed.
 *
 *   npx tsx --env-file-if-exists=.env.local lib/analyze/scratch/show.ts [slug]
 */

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { workspace } from "../../../db/schema";
import { sql as appSql } from "../../../db/client";
import { rebuildClusters, listSuggestions } from "../cluster";

async function main() {
  const slug = process.argv[2] ?? "dev";
  const admin = postgres(
    process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`,
    { max: 1 },
  );

  try {
    const [ws] = await drizzle(admin).select().from(workspace).where(eq(workspace.slug, slug));
    if (!ws) throw new Error(`no workspace "${slug}"`);

    const result = await rebuildClusters(ws.id);
    console.log(
      `${result.gapsPlaced} gaps → ${result.clusters} clusters (largest ${result.largest})\n`,
    );

    for (const s of await listSuggestions(ws.id)) {
      console.log(`[${String(s.weight).padStart(3)}×]  ${s.label}`);
      console.log(`        ${s.memberCount} variant${s.memberCount === 1 ? "" : "s"}` +
        (s.suggestedUrl ? ` · should be covered by ${s.suggestedUrl}` : " · no page came close"));
      for (const v of s.variants.slice(1)) {
        console.log(`          ↳ ${v.occurrences}× ${v.text.slice(0, 76)}`);
      }
      console.log();
    }
  } finally {
    await admin.end();
    await appSql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
