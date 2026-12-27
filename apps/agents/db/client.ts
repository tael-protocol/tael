import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql as dsql } from "drizzle-orm";
import * as schema from "./schema";

/**
 * Tenant-scoped database access.
 *
 * ---------------------------------------------------------------------------
 * Why every tenant query must run inside a transaction
 * ---------------------------------------------------------------------------
 * Supabase's pooler (Supavisor) in transaction mode — and PgBouncer likewise —
 * hands a different backend connection to each statement. A session-level
 * `SET app.workspace_id` therefore applies to a connection that the next query
 * may never see, and worse, may leak to whoever gets that connection next.
 *
 * `SET LOCAL` inside an explicit transaction is scoped to that transaction and
 * released on commit, which is correct under both direct and pooled
 * connections.
 *
 * This fails loudly in exactly the wrong way: a session-level SET works
 * perfectly against a direct local connection and breaks only once a pooler is
 * in front of it — i.e. in production. Hence the transaction, always.
 * ---------------------------------------------------------------------------
 */

const connectionString =
  process.env.DATABASE_URL ?? "postgres://tael_app:tael_dev_password@localhost:5432/tael_dev";

export const sql = postgres(connectionString, {
  // `set local` is per-transaction, so prepared statements are safe here, but
  // Supavisor transaction mode does not support them.
  prepare: false,
});

export const db = drizzle(sql, { schema });

export type TenantDb = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Run `fn` with every statement scoped to `workspaceId`.
 *
 * Queries inside receive a transaction-bound handle. Using the module-level
 * `db` instead would escape the scoping, so always use the handle passed in.
 */
export async function withWorkspace<T>(
  workspaceId: string,
  fn: (tx: TenantDb) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    // set_config(..., true) is the parameterised equivalent of SET LOCAL.
    // SET LOCAL itself cannot take a bind parameter, and interpolating a value
    // into DDL-ish SQL is how injection happens.
    await tx.execute(dsql`select set_config('app.workspace_id', ${workspaceId}, true)`);
    return fn(tx);
  });
}

/**
 * Escape hatch for genuinely cross-tenant work: provisioning a new workspace,
 * resolving an API key to its tenant, admin tooling.
 *
 * Runs as the owner, which bypasses RLS. Every call site is a potential leak,
 * so keep them few and obvious.
 */
export async function withoutTenantScope<T>(fn: (conn: typeof db) => Promise<T>): Promise<T> {
  const adminUrl = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
  if (!adminUrl) throw new Error("DATABASE_ADMIN_URL or DATABASE_URL required");
  const adminSql = postgres(adminUrl, { prepare: false });
  try {
    return await fn(drizzle(adminSql, { schema }));
  } finally {
    await adminSql.end();
  }
}
