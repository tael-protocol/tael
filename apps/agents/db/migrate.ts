#!/usr/bin/env tsx
/**
 * Apply drizzle migrations, then (re)apply RLS.
 *
 * RLS runs last and every time: drizzle-kit does not know about policies, so a
 * newly generated table would otherwise land unprotected. Running rls.sql on
 * every migrate means a new table is only ever one `alter table` away from
 * being covered — and db/test/isolation.test.ts fails if it isn't.
 */

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PGBOSS_SCHEMA } from "../lib/jobs/queue";

const HERE = dirname(fileURLToPath(import.meta.url));

// Migrations and policies are DDL — they must run as the owner, not tael_app.
const adminUrl =
  process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`;

async function main() {
  const sql = postgres(adminUrl, { max: 1 });

  try {
    await migrate(drizzle(sql), { migrationsFolder: join(HERE, "migrations") });
    console.log("migrations applied");

    await sql.unsafe(readFileSync(join(HERE, "rls.sql"), "utf8"));
    console.log("RLS applied");

    await installJobQueue(sql);

    // rls.sql grants tael_app on ALL tables; claw the auth tables back so the
    // tenant-scoped role genuinely cannot read credentials or sessions.
    for (const t of ["user", "session", "account", "verification"]) {
      await sql.unsafe(`revoke all on table "${t}" from tael_app`).catch(() => {
        // Table not created yet — db:auth-migrate hasn't run. Not an error.
      });
    }

    /**
     * better-auth's tables are exempt, deliberately.
     *
     * Resolving a session is what *determines* the tenant, so there is no
     * workspace to scope those lookups by — RLS would make every sign-in
     * return nothing. They are protected instead by not being granted to the
     * tenant-scoped role at all: tael_app cannot read a session row, so a
     * compromised tenant query cannot reach another user's credentials.
     *
     * The list is explicit rather than a prefix match so a new table can never
     * drift into the exemption by being named carelessly.
     */
    const AUTH_TABLES = ["user", "session", "account", "verification"];

    /**
     * Infrastructure tables that hold no tenant data.
     *
     * `rate_window` counts requests per subject, and the subject is often an
     * unauthenticated client address that belongs to no workspace — scoping it
     * would leave exactly the callers that most need bounding unbounded. It
     * holds a key and an integer; there is nothing in it for a tenant to want.
     *
     * Same rule as the auth list: explicit names, so nothing drifts in.
     */
    const INFRA_TABLES = ["rate_window"];

    const EXEMPT = [...AUTH_TABLES, ...INFRA_TABLES];

    const unprotected = await sql`
      select tablename from pg_tables
      where schemaname = 'public'
        and tablename not like '__drizzle%'
        and tablename not like 'pgboss%'
        and tablename <> all(${EXEMPT}::text[])
        and not exists (
          select 1 from pg_class c
          where c.relname = tablename and c.relrowsecurity and c.relforcerowsecurity
        )
    `;

    if (unprotected.length) {
      console.error(
        `\n  RLS MISSING on: ${unprotected.map((r) => r.tablename).join(", ")}` +
          `\n  Add a policy in db/rls.sql before using these tables.\n`,
      );
      process.exitCode = 1;
      return;
    }
    console.log("every table has RLS forced");
  } finally {
    await sql.end();
  }
}

/**
 * Install pg-boss's schema, as admin.
 *
 * The queue's runtime connects as `tael_app`, which has no CREATE privilege —
 * correctly, since it is the tenant-scoped role. So the schema is created here
 * instead, and the worker starts with `migrate: false`.
 *
 * The grants matter as much as the install: without them the worker connects
 * fine and then fails on its first query, which reads like a queue bug rather
 * than a permissions one.
 */
async function installJobQueue(sql: postgres.Sql): Promise<void> {
  const { PgBoss } = await import("pg-boss");

  const boss = new PgBoss({ connectionString: adminUrl, schema: PGBOSS_SCHEMA });
  boss.on("error", () => {});
  await boss.start();
  await boss.stop({ graceful: false });

  await sql.unsafe(`grant usage on schema ${PGBOSS_SCHEMA} to tael_app`);
  await sql.unsafe(
    `grant select, insert, update, delete on all tables in schema ${PGBOSS_SCHEMA} to tael_app`,
  );
  await sql.unsafe(`grant usage, select on all sequences in schema ${PGBOSS_SCHEMA} to tael_app`);
  await sql.unsafe(`grant execute on all functions in schema ${PGBOSS_SCHEMA} to tael_app`);
  // Covers tables a future pg-boss upgrade adds, so an upgrade does not
  // silently break the worker's permissions.
  await sql.unsafe(
    `alter default privileges in schema ${PGBOSS_SCHEMA} ` +
      `grant select, insert, update, delete on tables to tael_app`,
  );

  console.log("job queue installed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
