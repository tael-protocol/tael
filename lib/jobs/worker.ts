#!/usr/bin/env tsx
/**
 * The background worker.
 *
 * Runs as its own process, deliberately. Doing this work inside the web
 * process means a crawl that takes ten minutes is ten minutes of a request
 * handler's event loop competing with people waiting for answers — and a
 * deploy mid-crawl kills it with no record.
 *
 *   npm run worker
 *
 * Safe to run several of these: pg-boss hands each job to exactly one.
 */

import { eq } from "drizzle-orm";
import type { Job } from "pg-boss";
import { getQueue, stopQueue, QUEUES, type SyncSourceJob, type RebuildClustersJob } from "./queue";
import { syncSource } from "@/lib/ingest/run";
import { rebuildClusters } from "@/lib/analyze/cluster";
import { sweepRateWindows } from "@/lib/auth/rateLimit";
import { withWorkspace, withoutTenantScope, sql as appSql } from "@/db/client";
import { source, workspace } from "@/db/schema";

async function main() {
  const boss = await getQueue();
  console.log("[worker] started");

  await boss.work<SyncSourceJob>(
    QUEUES.syncSource,
    // One crawl at a time per worker. Crawls are network- and CPU-heavy
    // (embedding runs locally), and running several concurrently makes all of
    // them slow rather than any of them fast.
    { batchSize: 1 },
    async ([job]: Job<SyncSourceJob>[]) => {
      const { workspaceId, sourceId } = job.data;
      console.log(`[worker] sync ${sourceId}`);

      try {
        const result = await syncSource(workspaceId, sourceId);
        console.log(`[worker] sync ${sourceId} done:`, result);
      } catch (err) {
        /**
         * Mark the source failed before rethrowing.
         *
         * pg-boss will retry, but between now and then the UI has to show
         * something true. Leaving it in `syncing` is the exact failure this
         * queue was introduced to remove — rethrowing without this would just
         * relocate the stuck spinner.
         */
        const message = err instanceof Error ? err.message : String(err);
        await withWorkspace(workspaceId, (tx) =>
          tx
            .update(source)
            .set({ status: "failed", error: message.slice(0, 500) })
            .where(eq(source.id, sourceId)),
        ).catch(() => {});
        throw err;
      }
    },
  );

  /**
   * Cluster one workspace, or every workspace when the payload is empty.
   *
   * The empty case is what the nightly schedule fires. pg-boss keys a schedule
   * by queue name, not by payload, so scheduling once per workspace in a loop
   * silently overwrites — the last call wins and every earlier workspace is
   * never clustered. Enumerating inside the handler is what makes "nightly,
   * for everyone" actually mean that.
   */
  await boss.work<RebuildClustersJob>(
    QUEUES.rebuildClusters,
    { batchSize: 1 },
    async ([job]: Job<RebuildClustersJob>[]) => {
      const targets = job.data?.workspaceId
        ? [job.data.workspaceId]
        : (await withoutTenantScope((db) => db.select({ id: workspace.id }).from(workspace))).map(
            (w) => w.id,
          );

      for (const workspaceId of targets) {
        // One bad workspace must not stop the rest of the nightly run.
        try {
          const result = await rebuildClusters(workspaceId);
          console.log(`[worker] clustered ${workspaceId}:`, result);
        } catch (err) {
          console.error(`[worker] clustering ${workspaceId} failed:`, err);
        }
      }
    },
  );

  await boss.work(QUEUES.sweepRateWindows, { batchSize: 1 }, async () => {
    const removed = await sweepRateWindows();
    if (removed) console.log(`[worker] swept ${removed} rate windows`);
  });

  /**
   * Schedules.
   *
   * Clustering is nightly rather than on every recorded gap: it is a full
   * rebuild, and a support lead reads the feed once a day, not once a minute.
   * The dashboard still has a Re-group button for when they want it now.
   */
  await boss.schedule(QUEUES.sweepRateWindows, "17 * * * *");

  // One schedule, no payload — the handler fans out across workspaces, so a
  // workspace created tomorrow is covered without re-registering anything.
  await boss.schedule(QUEUES.rebuildClusters, "0 3 * * *");
  console.log("[worker] nightly clustering scheduled (all workspaces)");

  const shutdown = async (signal: string) => {
    console.log(`[worker] ${signal} — finishing current job`);
    await stopQueue();
    await appSql.end();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("[worker] fatal:", err);
  process.exit(1);
});
