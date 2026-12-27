/**
 * Auth-to-tenancy boundary.
 *
 * Two separate guarantees, both worth asserting:
 *
 *   1. A signed-in user resolves to their OWN workspace and no other.
 *   2. The tenant-scoped database role cannot read credentials or sessions —
 *      auth tables are exempt from RLS, so grants are the only thing
 *      protecting them.
 *
 * The second is easy to lose silently: rls.sql grants tael_app on ALL tables,
 * and db:migrate revokes the auth ones afterwards. If that revoke is ever
 * dropped, nothing breaks and every tenant query can read password hashes.
 *
 *   npx tsx --test lib/auth/test/tenancy.test.ts
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { workspace, member } from "../../../db/schema";
import { sql as appSql } from "../../../db/client";
import { addMember } from "../workspace";

const admin = postgres(
  process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`,
  { max: 1 },
);
const adminDb = drizzle(admin);

const AUTH_TABLES = ["user", "session", "account", "verification"];

let alpha: string;
let beta: string;

before(async () => {
  await admin`delete from workspace where slug in ('auth-alpha', 'auth-beta')`;
  const [a] = await adminDb.insert(workspace).values({ name: "Alpha", slug: "auth-alpha" }).returning();
  const [b] = await adminDb.insert(workspace).values({ name: "Beta", slug: "auth-beta" }).returning();
  alpha = a.id;
  beta = b.id;
});

after(async () => {
  await admin`delete from workspace where slug in ('auth-alpha', 'auth-beta')`;
  await admin.end();
  await appSql.end();
});

test("better-auth tables exist", async () => {
  const rows = await admin<{ tablename: string }[]>`
    select tablename from pg_tables where schemaname = 'public' and tablename = any(${AUTH_TABLES})`;
  assert.equal(rows.length, AUTH_TABLES.length, "run: npm run db:auth-migrate");
});

test("the tenant role cannot read credentials or sessions", async () => {
  // The whole protection for these tables. RLS does not apply to them, so if
  // the grant is ever restored this is the only thing that notices.
  for (const table of AUTH_TABLES) {
    const [row] = await admin<{ allowed: boolean }[]>`
      select has_table_privilege('tael_app', ${table}, 'SELECT') as allowed`;
    assert.equal(row.allowed, false, `tael_app can SELECT from "${table}"`);
  }
});

test("the tenant role genuinely gets an error, not an empty result", async () => {
  // has_table_privilege is the catalogue's view; this is the real attempt.
  await assert.rejects(
    () => appSql`select 1 from "session" limit 1`,
    /permission denied/i,
    "a tenant-scoped query reached the session table",
  );
});

test("a member resolves to their own workspace", async () => {
  await addMember(alpha, "owner@alpha.test", "owner");

  const rows = await adminDb
    .select({ workspaceId: member.workspaceId, role: member.role })
    .from(member)
    .where(eq(member.email, "owner@alpha.test"));

  assert.equal(rows.length, 1);
  assert.equal(rows[0].workspaceId, alpha);
  assert.equal(rows[0].role, "owner");
});

test("email is normalised, so case cannot create a second identity", async () => {
  // Sign-in emails arrive in whatever case the user typed. Storing them raw
  // would let Owner@Alpha.test and owner@alpha.test become different members
  // of possibly different workspaces.
  await addMember(beta, "Mixed.Case@Beta.TEST", "admin");

  const rows = await adminDb
    .select({ email: member.email })
    .from(member)
    .where(eq(member.workspaceId, beta));

  assert.equal(rows[0].email, "mixed.case@beta.test");
});

test("adding the same member twice is a no-op, not a crash", async () => {
  await addMember(alpha, "dupe@alpha.test");
  await addMember(alpha, "dupe@alpha.test");

  const rows = await adminDb
    .select()
    .from(member)
    .where(eq(member.email, "dupe@alpha.test"));

  assert.equal(rows.length, 1);
});

test("a member of one workspace is not a member of another", async () => {
  await addMember(alpha, "only-alpha@test.test");

  const inBeta = await adminDb
    .select()
    .from(member)
    .where(eq(member.workspaceId, beta));

  assert.ok(
    !inBeta.some((m) => m.email === "only-alpha@test.test"),
    "a member leaked across workspaces",
  );
});

test("provisioning into a workspace that does not exist fails loudly", async () => {
  await assert.rejects(
    () => addMember("00000000-0000-0000-0000-000000000000", "ghost@test.test"),
    /not found/,
    "a member was attached to a non-existent workspace",
  );
});
