#!/usr/bin/env tsx
/**
 * Local demo for the confirmation boundary.
 *
 * Registers two actions against a throwaway endpoint, gives the dev workspace
 * an end-user secret, mints a token, and writes a demo page wired to all of it.
 * Nothing here runs outside development.
 *
 *   npx tsx --env-file-if-exists=.env.local lib/actions/scratch/seed-demo.ts
 *
 * Then: node lib/actions/scratch/fake-api.mjs   (the endpoint the actions call)
 */

import { writeFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, and } from "drizzle-orm";
import { workspace, action } from "../../../db/schema";
import { newEndUserSecret, signEndUserToken } from "../identity";

const SLUG = process.env.DEV_WORKSPACE_SLUG ?? "dev";
const KEY = process.env.DEMO_PUBLIC_KEY ?? "";
const API_PORT = 4780;
const APP = "http://localhost:3000";

async function main() {
  const sql = postgres(
    process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`,
    { max: 1 },
  );
  const db = drizzle(sql);

  try {
    const [ws] = await db.select().from(workspace).where(eq(workspace.slug, SLUG));
    if (!ws) throw new Error(`no workspace "${SLUG}" — run npm run db:seed first`);

    const secret = ws.endUserSecret ?? newEndUserSecret();
    if (!ws.endUserSecret) {
      await db.update(workspace).set({ endUserSecret: secret }).where(eq(workspace.id, ws.id));
      console.log("generated an end-user secret for the dev workspace");
    }

    const defs = [
      {
        name: "get_order_status",
        description:
          "Look up the current delivery status of an order by its order id. Use this " +
          "whenever someone asks where their order is or when it will arrive.",
        inputSchema: { order_id: "string" } as Record<string, unknown>,
        endpoint: `http://localhost:${API_PORT}/orders`,
        confirm: "never" as const,
      },
      {
        name: "refund_order",
        description:
          "Issue a refund for an order. Takes the order id and the refund amount in dollars.",
        inputSchema: {
          type: "object",
          properties: { order_id: { type: "string" }, amount: { type: "number" } },
          required: ["order_id", "amount"],
        } as Record<string, unknown>,
        endpoint: `http://localhost:${API_PORT}/refunds`,
        confirm: "always" as const,
      },
    ];

    for (const def of defs) {
      const [existing] = await db
        .select()
        .from(action)
        .where(and(eq(action.workspaceId, ws.id), eq(action.name, def.name)));

      if (existing) {
        await db.update(action).set(def).where(eq(action.id, existing.id));
        console.log(`updated action ${def.name}`);
      } else {
        await db.insert(action).values({ workspaceId: ws.id, ...def, audience: "identified" });
        console.log(`created action ${def.name}`);
      }
    }

    // Long enough to click around with, short enough to be a demo token.
    const token = signEndUserToken(secret, { sub: "cust_demo", email: "demo@acme.test" }, 3600);

    if (!KEY) {
      console.log("\nSet DEMO_PUBLIC_KEY to a public key's plaintext to write the demo page.");
      console.log(`token (expires in 1h):\n${token}`);
      return;
    }

    writeFileSync(
      new URL("../../../public/widget/actions-demo.html", import.meta.url),
      page(KEY, token),
    );
    console.log(`\nwrote public/widget/actions-demo.html`);
    console.log(`open ${APP}/widget/actions-demo.html`);
  } finally {
    await sql.end();
  }
}

function page(key: string, token: string): string {
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Actions demo</title>
<style>
  body { background: #0b1020; color: #e7e7ea; padding: 40px;
         font: 14px/1.6 system-ui, sans-serif; }
  code { background: #1a2036; padding: 2px 6px; border-radius: 4px; font-size: 12px; }
  li { margin: 6px 0; }
</style></head>
<body>
  <h1>Actions demo</h1>
  <p>Signed in as <code>demo@acme.test</code>, so account actions are offered.</p>
  <ul>
    <li><code>Where is my order A-77?</code> — a lookup, runs with no prompt</li>
    <li><code>Refund order A-77 for $25</code> — stops for approval</li>
  </ul>
  <p>Remove <code>data-tael-user-token</code> from the script tag to see the
     anonymous case: neither action is offered at all.</p>
  <script src="/widget/tael.js"
          data-tael-key="${key}"
          data-tael-title="Acme Support"
          data-tael-endpoint="${APP}/api/widget/ask"
          data-tael-user-token="${token}"
          data-tael-greeting="Ask about an order, or request a refund."
          data-tael-starters="Where is my order A-77?|Refund order A-77 for $25"></script>
</body></html>
`;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
