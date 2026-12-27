/**
 * P0's definition of done.
 *
 * These tests deliberately write SQL the way a careless engineer would — no
 * workspace filter at all — and assert the database refuses anyway. If any of
 * them fail, tenant data is reachable across tenants and nothing else in the
 * product matters.
 *
 *   npx tsx --test db/test/isolation.test.ts
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql as dsql } from "drizzle-orm";
import { withWorkspace, sql as appSql } from "../client";
import { workspace, member } from "../schema";

const adminUrl =
  process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`;
const admin = postgres(adminUrl, { max: 1 });
const adminDb = drizzle(admin);

let alpha: string;
let beta: string;

before(async () => {
  await admin`delete from workspace where slug in ('alpha', 'beta')`;

  const [a] = await adminDb.insert(workspace).values({ name: "Alpha", slug: "alpha" }).returning();
  const [b] = await adminDb.insert(workspace).values({ name: "Beta", slug: "beta" }).returning();
  alpha = a.id;
  beta = b.id;

  await adminDb.insert(member).values([
    { workspaceId: alpha, email: "a@alpha.test", role: "owner" },
    { workspaceId: beta, email: "b@beta.test", role: "owner" },
  ]);
});

after(async () => {
  await admin`delete from workspace where slug in ('alpha', 'beta')`;
  await admin.end();
  await appSql.end();
});

test("unfiltered select returns only the scoped tenant's rows", async () => {
  // No `where workspaceId = ...` anywhere. RLS is the only thing stopping this.
  const rows = await withWorkspace(alpha, (tx) => tx.select().from(member));

  assert.equal(rows.length, 1, "expected exactly Alpha's member");
  assert.equal(rows[0].email, "a@alpha.test");
});

test("the other tenant's rows are invisible even when named directly", async () => {
  const rows = await withWorkspace(alpha, (tx) =>
    tx.select().from(member).where(dsql`email = 'b@beta.test'`),
  );

  assert.equal(rows.length, 0, "Beta's member leaked into Alpha's scope");
});

test("an unscoped connection sees nothing at all", async () => {
  // current_workspace() is NULL, so every policy evaluates false. Failing
  // closed matters: a code path that forgets to scope must return nothing
  // rather than everything.
  const rows = await appSql`select * from member`;

  assert.equal(rows.length, 0, "unscoped connection could read tenant data");
});

test("a tenant cannot write a row stamped with another tenant's id", async () => {
  // Guards the `with check` half of the policy. Without it, Alpha could insert
  // rows into Beta's workspace.
  //
  // Assert against err.cause: Drizzle replaces the driver's message with the
  // failing query text, so matching on err.message would pass for ANY insert
  // error — including a plain typo — and quietly stop testing RLS at all.
  let caught: any;
  await withWorkspace(alpha, (tx) =>
    tx.insert(member).values({ workspaceId: beta, email: "smuggled@alpha.test" }),
  ).catch((e) => (caught = e));

  assert.ok(caught, "cross-tenant insert was allowed");
  assert.equal(caught.cause?.code, "42501", `blocked, but not by RLS: ${caught.cause?.message}`);
  assert.match(caught.cause.message, /row-level security/i);
});

test("deletes cannot reach across tenants", async () => {
  const deleted = await withWorkspace(alpha, (tx) =>
    tx.delete(member).where(dsql`email = 'b@beta.test'`).returning(),
  );
  assert.equal(deleted.length, 0, "Alpha deleted Beta's row");

  const survivors = await admin`select 1 from member where email = 'b@beta.test'`;
  assert.equal(survivors.length, 1, "Beta's member was destroyed");
});

test("scoping does not leak between sequential transactions", async () => {
  // The pooler failure mode in miniature: if app.workspace_id were set at
  // session level it would survive into the next transaction on the same
  // connection, and Beta's scope would still see Alpha.
  await withWorkspace(alpha, (tx) => tx.select().from(member));
  const rows = await withWorkspace(beta, (tx) => tx.select().from(member));

  assert.equal(rows.length, 1);
  assert.equal(rows[0].email, "b@beta.test", "previous transaction's scope leaked");
});

test("the app role cannot bypass RLS", async () => {
  // A BYPASSRLS or superuser app role makes every policy above decorative.
  const [role] = await appSql`select rolbypassrls, rolsuper from pg_roles where rolname = current_user`;

  assert.equal(role.rolbypassrls, false, "app role has BYPASSRLS");
  assert.equal(role.rolsuper, false, "app role is superuser");
});
