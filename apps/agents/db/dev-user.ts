#!/usr/bin/env tsx
/**
 * Create (or reset) the local development sign-in.
 *
 * Separate from db:seed because that one creates the *workspace*; this creates
 * the better-auth account you actually log in with. They were split when
 * signing in required a password nobody had written down.
 *
 * Credentials come from .env.local and are written back there if absent, so
 * they live in one gitignored place rather than in a chat log or a comment.
 *
 *   npm run db:dev-user
 */

import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { workspace, member } from "./schema";
import { auth } from "../lib/auth/auth";

const ENV_FILE = new URL("../.env.local", import.meta.url);

function readOrCreate(key: string, generate: () => string): string {
  const existing = process.env[key]?.trim();
  if (existing) return existing;

  const value = generate();
  const file = readFileSync(ENV_FILE, "utf8");
  writeFileSync(ENV_FILE, `${file.replace(/\n*$/, "")}\n${key}=${value}\n`);
  console.log(`  wrote ${key} to .env.local`);
  return value;
}

async function main() {
  const email = (process.env.DEV_EMAIL ?? "dev@tael.test").toLowerCase();
  // 24 random bytes, not a memorable string: this account is a real sign-in on
  // a real database, and a guessable development password has a habit of
  // surviving into the first deployment.
  const password = readOrCreate("DEV_PASSWORD", () => randomBytes(18).toString("base64url"));

  const adminUrl =
    process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`;
  const sql = postgres(adminUrl, { max: 1 });
  const db = drizzle(sql);

  try {
    const slug = process.env.DEV_WORKSPACE_SLUG ?? "dev";
    const [ws] = await db.select().from(workspace).where(eq(workspace.slug, slug));
    if (!ws) throw new Error(`no workspace "${slug}" — run npm run db:seed first`);

    // Membership is what maps the signed-in email to a tenant. Without it
    // sign-in succeeds and every page says "no workspace".
    await db
      .insert(member)
      .values({ workspaceId: ws.id, email, role: "owner" })
      .onConflictDoNothing();

    // Recreate rather than update: better-auth owns the password hashing, and
    // reaching into its tables to rewrite a hash is how you get an account
    // that exists but cannot sign in.
    await sql`delete from "user" where email = ${email}`;

    await auth.api.signUpEmail({
      body: { email, password, name: "Dev" },
    });

    console.log(`\n  sign in at http://localhost:3005/sign-in`);
    console.log(`  email:    ${email}`);
    console.log(`  password: see DEV_PASSWORD in .env.local\n`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
