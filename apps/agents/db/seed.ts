#!/usr/bin/env tsx
/**
 * Create the local development workspace.
 *
 * Idempotent — safe to re-run. Seeds no content: sources are added through the
 * UI so the real ingestion path gets exercised rather than bypassed.
 */

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { workspace, member } from "./schema";

const SLUG = process.env.DEV_WORKSPACE_SLUG ?? "dev";

async function main() {
  const adminUrl =
    process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`;
  const sql = postgres(adminUrl, { max: 1 });
  const db = drizzle(sql);

  try {
    const email = (process.env.DEV_EMAIL ?? "dev@tael.test").toLowerCase();

    const [existing] = await db.select().from(workspace).where(eq(workspace.slug, SLUG));
    if (existing) {
      // Idempotent: make sure the dev account is a member even when the
      // workspace predates it. Signing up and finding yourself in no
      // workspace is a confusing first run.
      await db
        .insert(member)
        .values({ workspaceId: existing.id, email, role: "owner" })
        .onConflictDoNothing();
      console.log(`workspace "${SLUG}" exists (${existing.id}); ${email} is a member`);
      return;
    }

    const [ws] = await db
      .insert(workspace)
      .values({ name: "Development", slug: SLUG })
      .returning();

    await db.insert(member).values({
      workspaceId: ws.id,
      // Must be a valid address — better-auth validates the format on sign-up,
      // and the member row is joined to the auth user by email.
      email: (process.env.DEV_EMAIL ?? "dev@tael.test").toLowerCase(),
      role: "owner",
    });

    console.log(`created workspace "${SLUG}" (${ws.id})`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
