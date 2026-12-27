import { eq, and, inArray, sql as dsql } from "drizzle-orm";
import { withWorkspace, type TenantDb } from "@/db/client";
import { source, document, chunk } from "@/db/schema";
import { crawl } from "./crawl";
import { extract, contentHash } from "./extract";
import { chunkBlocks } from "./chunk";
import { embedBatched } from "./embed";
import { checkIngestion, type PageStat } from "./sanity";

/**
 * source → crawl → extract → chunk → embed → index.
 *
 * Runs inside withWorkspace, so every write is tenant-scoped by the database
 * rather than by remembering to add a filter. Background jobs are the usual
 * leak path for multi-tenancy; this one cannot leak.
 */

export type SyncResult = {
  pagesFetched: number;
  documentsChanged: number;
  documentsSkipped: number;
  chunksIndexed: number;
};

export async function syncSource(workspaceId: string, sourceId: string): Promise<SyncResult> {
  const row = await withWorkspace(workspaceId, async (tx) => {
    const [s] = await tx.select().from(source).where(eq(source.id, sourceId));
    if (!s) throw new Error(`source ${sourceId} not found in workspace`);
    await tx.update(source).set({ status: "syncing", error: null }).where(eq(source.id, sourceId));
    return s;
  });

  try {
    const result = await runSync(workspaceId, row.id, row.config);

    await withWorkspace(workspaceId, async (tx) => {
      const [counts] = await tx
        .select({
          documents: dsql<number>`count(distinct ${document.id})::int`,
          chunks: dsql<number>`count(${chunk.id})::int`,
        })
        .from(document)
        .leftJoin(chunk, eq(chunk.documentId, document.id))
        .where(eq(document.sourceId, sourceId));

      await tx
        .update(source)
        .set({
          status: "enabled",
          error: null,
          documentCount: counts?.documents ?? 0,
          chunkCount: counts?.chunks ?? 0,
          lastSyncedAt: new Date(),
        })
        .where(eq(source.id, sourceId));
    });

    return result;
  } catch (err) {
    // Surface the failure on the row. A source that silently half-synced
    // produces confidently wrong answers, so partial failure must be visible
    // in the UI rather than logged and forgotten.
    const message = err instanceof Error ? err.message : String(err);
    await withWorkspace(workspaceId, (tx) =>
      tx.update(source).set({ status: "failed", error: message.slice(0, 500) }).where(eq(source.id, sourceId)),
    );
    throw err;
  }
}

async function runSync(
  workspaceId: string,
  sourceId: string,
  config: Record<string, unknown>,
): Promise<SyncResult> {
  const rootUrl = String(config.url ?? "");
  if (!rootUrl) throw new Error("source.config.url is required for a website source");

  const pages = await crawl(rootUrl, {
    maxPages: Number(config.maxPages ?? 200),
    concurrency: Number(config.concurrency ?? 4),
  });

  if (!pages.length) {
    throw new Error(`crawl found no pages at ${rootUrl} — check the URL is reachable`);
  }

  // Hash first, then compare against what's stored. Unchanged pages cost one
  // hash and nothing else: no extraction, no chunking, and no embedding spend.
  const extracted = await Promise.all(
    pages.map(async (page) => {
      const { title, canonicalUrl, blocks } = extract(page.html, page.url);
      const content = blocks.map((b) => b.text).join("\n\n");
      return {
        url: canonicalUrl ?? page.url,
        title,
        blocks,
        content,
        hash: await contentHash(content),
        htmlBytes: page.html.length,
      };
    }),
  );

  /**
   * Refuse to mark a source `enabled` when extraction clearly failed.
   *
   * Checked before anything is written: the alternative is a knowledge base
   * holding 5% of the site that answers confidently from the fragment that
   * made it in. A visible failure gets fixed; a silent one does not.
   */
  const pageStats: PageStat[] = extracted.map((d) => ({
    url: d.url,
    htmlBytes: d.htmlBytes,
    textChars: d.content.length,
  }));
  const sanity = checkIngestion(pageStats);
  if (!sanity.ok) throw new Error(sanity.reason ?? "ingestion sanity check failed");
  for (const w of sanity.warnings) console.warn(`[ingest] ${w}`);

  /**
   * Collapse duplicates. Canonical URLs catch most of it; the content hash
   * catches the rest (sites that serve the same page at several paths without
   * declaring a canonical). Without this, one page crawled under three URLs is
   * embedded three times and then competes with itself in top-k.
   */
  const byKey = new Map<string, (typeof extracted)[number]>();
  for (const doc of extracted) {
    if (doc.content.length <= 50) continue;
    const existing = byKey.get(doc.hash);
    // Keep the shortest URL — the unversioned, un-parameterised form is almost
    // always the one a human would cite.
    if (!existing || doc.url.length < existing.url.length) byKey.set(doc.hash, doc);
  }
  const usable = [...byKey.values()];

  const existing = await withWorkspace(workspaceId, (tx) =>
    tx
      .select({ url: document.url, hash: document.contentHash })
      .from(document)
      .where(eq(document.sourceId, sourceId)),
  );
  const known = new Map(existing.map((d) => [d.url, d.hash]));

  const changed = usable.filter((d) => known.get(d.url) !== d.hash);
  const skipped = usable.length - changed.length;

  let chunksIndexed = 0;

  for (const doc of changed) {
    const drafts = chunkBlocks(doc.blocks);
    if (!drafts.length) continue;

    // Embed before opening the transaction — this is a network call measured in
    // seconds, and holding a tenant-scoped transaction open across it would pin
    // a pooled connection for the duration.
    const vectors = await embedBatched(drafts.map((d) => d.text), "document");

    await withWorkspace(workspaceId, async (tx) => {
      const [saved] = await tx
        .insert(document)
        .values({
          workspaceId,
          sourceId,
          url: doc.url,
          title: doc.title,
          content: doc.content,
          contentHash: doc.hash,
          fetchedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [document.sourceId, document.url],
          set: {
            title: doc.title,
            content: doc.content,
            contentHash: doc.hash,
            fetchedAt: new Date(),
          },
        })
        .returning({ id: document.id });

      // Replace rather than diff. Chunk boundaries shift when the page changes,
      // so there is no stable identity to update against.
      await tx.delete(chunk).where(eq(chunk.documentId, saved.id));

      await tx.insert(chunk).values(
        drafts.map((d, i) => ({
          workspaceId,
          documentId: saved.id,
          ordinal: d.ordinal,
          heading: d.heading,
          text: d.text,
          tokens: d.tokens,
          embedding: vectors[i],
        })),
      );

      chunksIndexed += drafts.length;
    });
  }

  // Pages that vanished from the site must vanish from retrieval too, or the
  // agent keeps citing a page that 404s.
  const liveUrls = usable.map((d) => d.url);
  if (liveUrls.length) {
    await withWorkspace(workspaceId, (tx) =>
      tx
        .delete(document)
        .where(and(eq(document.sourceId, sourceId), dsql`${document.url} not in ${liveUrls}`)),
    );
  }

  return {
    pagesFetched: pages.length,
    documentsChanged: changed.length,
    documentsSkipped: skipped,
    chunksIndexed,
  };
}

export { inArray };
