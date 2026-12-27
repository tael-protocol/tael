import { PgBoss } from "pg-boss";

/**
 * Background work, on Postgres.
 *
 * What this replaces: `void syncSource(...).catch(console.error)` fired from a
 * route handler. That shape has three failure modes, all silent —
 *
 *   1. A server restart mid-crawl strands the source in `syncing` forever.
 *      Nothing retries it and the UI shows a spinner that never resolves.
 *   2. A crash loses the work with no record that it was ever attempted.
 *   3. Two concurrent requests run the same crawl twice.
 *
 * pg-boss fixes all three with the queue in the same database as the rows the
 * jobs act on, so enqueueing can share a transaction with the write that
 * caused it. That transactional property is the reason for pg-boss over a
 * Redis queue — it is worth more here than Redis' throughput, at volumes this
 * is nowhere near.
 */

export const QUEUES = {
  /** Crawl and index a source. Long-running: minutes, sometimes more. */
  syncSource: "sync-source",
  /** Re-group documentation gaps for one workspace. */
  rebuildClusters: "rebuild-clusters",
  /** Housekeeping: drop expired rate-limit windows. */
  sweepRateWindows: "sweep-rate-windows",
} as const;

/**
 * Per-queue policy. This is what actually makes duplicates collapse.
 *
 * `singletonKey` on `send()` does **nothing** on a standard queue — it is
 * recorded but never enforced, because the uniqueness is a partial index
 * predicated on the queue's policy. Three clicks of Re-sync queued three
 * crawls until this was set, while the code comment claimed otherwise.
 *
 * `stately` is unique on (queue, singletonKey) across created, retry, and
 * active — so at most one crawl per source is pending or running at a time,
 * which is the property wanted. (`short` would only dedup queued jobs and
 * still allow a second while one runs; `singleton` only dedups running ones
 * and would let a queue of duplicates pile up behind.)
 */
const POLICIES: Record<string, "standard" | "stately"> = {
  [QUEUES.syncSource]: "stately",
  [QUEUES.rebuildClusters]: "stately",
  [QUEUES.sweepRateWindows]: "standard",
};

/** Shared with db/migrate.ts, which installs it. */
export const PGBOSS_SCHEMA = "pgboss";

export type SyncSourceJob = { workspaceId: string; sourceId: string };
export type RebuildClustersJob = { workspaceId: string };

let boss: PgBoss | null = null;
let starting: Promise<PgBoss> | null = null;

function connectionString(): string {
  const url = process.env.DATABASE_URL ?? process.env.DATABASE_ADMIN_URL;
  if (!url) throw new Error("DATABASE_URL is not set — the job queue needs it.");
  return url;
}

/**
 * Start once per process, and only once even under concurrent callers.
 *
 * Next.js route handlers run concurrently from module scope, so a plain
 * `if (!boss)` guard would let two requests both begin starting and create two
 * schedulers. Memoising the *promise* rather than the result is what makes
 * this safe.
 */
export async function getQueue(): Promise<PgBoss> {
  if (boss) return boss;
  if (starting) return starting;

  starting = (async () => {
    const instance = new PgBoss({
      connectionString: connectionString(),
      schema: PGBOSS_SCHEMA,
      /**
       * The app role cannot create schemas, by design — it is the
       * tenant-scoped role and CREATE is not something it should have. The
       * pgboss schema is installed during `npm run db:migrate`, which runs as
       * admin, so there is nothing for the runtime to migrate.
       *
       * Without this, every worker boot fails with "permission denied for
       * database" and the queue silently never starts.
       */
      migrate: false,
    });

    instance.on("error", (err: unknown) => console.error("[jobs] pg-boss:", err));

    await instance.start();

    for (const queue of Object.values(QUEUES)) {
      /**
       * Policy is fixed at creation — pg-boss excludes it from updateQueue,
       * because the uniqueness is a partial index predicated on it. Changing a
       * policy therefore means dropping and recreating the queue, which is a
       * migration, not a restart. createQueue is a no-op if it already exists.
       */
      await instance.createQueue(queue, { policy: POLICIES[queue] });
    }

    boss = instance;
    return instance;
  })();

  return starting;
}

/**
 * Enqueue a source sync.
 *
 * `singletonKey` collapses duplicate requests for the same source: clicking
 * Re-sync three times queues one crawl, not three. Without it an impatient
 * user can trivially triple the ingestion cost.
 */
export async function enqueueSync(job: SyncSourceJob): Promise<string | null> {
  const queue = await getQueue();
  return queue.send(QUEUES.syncSource, job, {
    singletonKey: job.sourceId,
    retryLimit: 2,
    retryDelay: 30,
    retryBackoff: true,
    // A crawl that has not finished in an hour is stuck, not slow.
    expireInSeconds: 3600,
  });
}

export async function enqueueRebuild(job: RebuildClustersJob): Promise<string | null> {
  const queue = await getQueue();
  return queue.send(QUEUES.rebuildClusters, job, {
    singletonKey: job.workspaceId,
    retryLimit: 1,
    expireInSeconds: 600,
  });
}

export async function stopQueue(): Promise<void> {
  if (!boss) return;
  await boss.stop({ graceful: true });
  boss = null;
  starting = null;
}
