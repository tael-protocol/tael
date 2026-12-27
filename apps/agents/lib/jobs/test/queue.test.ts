/**
 * The job queue, against the real pg-boss schema.
 *
 * Every case here is a failure the previous `void syncSource(...)` shape had
 * and could not be tested for, because there was nothing to inspect.
 *
 *   npx tsx --env-file-if-exists=.env.local --test lib/jobs/test/queue.test.ts
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { workspace, source } from "../../../db/schema";
import { sql as appSql } from "../../../db/client";
import { getQueue, stopQueue, enqueueSync, enqueueRebuild, QUEUES } from "../queue";

const admin = postgres(
  process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`,
  { max: 1 },
);

const SLUG = "queue-test";
let workspaceId: string;
let sourceId: string;

before(async () => {
  await admin`delete from workspace where slug = ${SLUG}`;
  const db = drizzle(admin);

  const [ws] = await db.insert(workspace).values({ name: "Queue Test", slug: SLUG }).returning();
  workspaceId = ws.id;

  const [src] = await db
    .insert(source)
    .values({
      workspaceId,
      kind: "website",
      label: "Queue test source",
      config: { url: "https://example.com", maxPages: 1 },
      status: "pending",
    })
    .returning();
  sourceId = src.id;

  await getQueue();
  await clearJobs();
});

after(async () => {
  await clearJobs();
  await admin`delete from workspace where slug = ${SLUG}`;
  await stopQueue();
  await admin.end();
  await appSql.end();
});

async function clearJobs() {
  await admin`delete from pgboss.job where data->>'workspaceId' = ${workspaceId}`;
}

async function pending(queue: string): Promise<number> {
  const [row] = await admin`
    select count(*)::int as n from pgboss.job
    where name = ${queue}
      and data->>'workspaceId' = ${workspaceId}
      and state in ('created', 'active', 'retry')
  `;
  return row.n;
}

test("the queues exist with the policy that makes dedup work", async () => {
  /**
   * The guard on the bug that shipped first.
   *
   * `singletonKey` is recorded but never enforced on a `standard` queue —
   * uniqueness is a partial index predicated on the policy. With the wrong
   * policy, enqueue dedup silently does nothing and three clicks run three
   * crawls. Policy cannot be changed by updateQueue, so this failing means a
   * queue needs dropping and recreating, not a config tweak.
   */
  const rows = await admin`
    select name, policy from pgboss.queue
    where name in (${QUEUES.syncSource}, ${QUEUES.rebuildClusters})
  `;

  assert.equal(rows.length, 2, "queues were never created");
  for (const row of rows) {
    assert.equal(row.policy, "stately", `${row.name} has policy ${row.policy}`);
  }
});

test("a triple-click queues one crawl, not three", async () => {
  await clearJobs();

  for (let i = 0; i < 3; i++) await enqueueSync({ workspaceId, sourceId });

  assert.equal(await pending(QUEUES.syncSource), 1);
});

test("work enqueued with no worker running is not lost", async () => {
  // The whole point. The previous shape ran the crawl inside the request
  // handler, so a restart between enqueue and completion lost it entirely and
  // left the source stuck in `syncing` with nothing to retry it.
  await clearJobs();
  await enqueueSync({ workspaceId, sourceId });

  const [row] = await admin`
    select state from pgboss.job
    where name = ${QUEUES.syncSource} and data->>'sourceId' = ${sourceId}
    order by created_on desc limit 1
  `;

  assert.equal(row.state, "created", "the job did not persist");
});

test("a different source gets its own job", async () => {
  await clearJobs();

  await enqueueSync({ workspaceId, sourceId });
  await enqueueSync({ workspaceId, sourceId: "11111111-1111-1111-1111-111111111111" });

  assert.equal(await pending(QUEUES.syncSource), 2, "one source's crawl blocked another's");
});

test("clustering dedups per workspace", async () => {
  await clearJobs();

  for (let i = 0; i < 4; i++) await enqueueRebuild({ workspaceId });

  assert.equal(await pending(QUEUES.rebuildClusters), 1);
});

test("a job carries its tenant, so the worker can scope its writes", async () => {
  // A background job is the usual multi-tenancy leak path. The workspace id
  // travels in the payload and the worker runs everything inside
  // withWorkspace, so RLS applies to the crawl exactly as it does to a request.
  await clearJobs();
  await enqueueSync({ workspaceId, sourceId });

  const [row] = await admin`
    select data from pgboss.job
    where name = ${QUEUES.syncSource} and data->>'sourceId' = ${sourceId}
    order by created_on desc limit 1
  `;

  assert.equal(row.data.workspaceId, workspaceId);
});
