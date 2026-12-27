#!/usr/bin/env tsx
/**
 * Apply better-auth's own schema (user, session, account, verification).
 *
 * Separate from db:migrate because better-auth owns these tables and their
 * migrations — mixing them into our drizzle history would mean hand-porting
 * every upstream schema change.
 */

import { getMigrations } from "better-auth/db/migration";
import { auth } from "../lib/auth/auth";

async function main() {
  const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(
    (auth as unknown as { options: Parameters<typeof getMigrations>[0] }).options,
  );

  const creating = toBeCreated.map((t) => t.table);
  const adding = toBeAdded.map((t) => t.table);

  if (!creating.length && !adding.length) {
    console.log("auth schema up to date");
    return;
  }

  if (creating.length) console.log(`creating: ${creating.join(", ")}`);
  if (adding.length) console.log(`altering: ${adding.join(", ")}`);

  await runMigrations();
  console.log("auth schema applied");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
