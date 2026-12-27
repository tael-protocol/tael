/**
 * Actions end to end: real database, real model, real HTTP endpoint.
 *
 * This is the phase's "done when" — the unit tests prove the gate's logic, but
 * they cannot prove the model actually calls the action, that the confirmation
 * boundary interrupts a real turn, or that an anonymous caller is refused. Only
 * a live run shows that.
 *
 * Costs a few cents in model calls.
 *
 *   npx tsx --env-file-if-exists=.env.local --test lib/actions/test/e2e.test.ts
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { workspace, action, type Action } from "../../../db/schema";
import { sql as appSql } from "../../../db/client";
import { loadActions, visibleTo } from "../registry";
import { ask, resume } from "../../answer/pipeline";

const admin = postgres(
  process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`,
  { max: 1 },
);
const adminDb = drizzle(admin);

const PORT = 4733;
const SLUG = "actions-e2e";

let workspaceId: string;
let server: Server;

/** Every request the fake customer API received. The audit the test checks. */
const received: { path: string; body: string }[] = [];

before(async () => {
  await admin`delete from workspace where slug = ${SLUG}`;
  const [ws] = await adminDb
    .insert(workspace)
    .values({ name: "Actions E2E", slug: SLUG })
    .returning();
  workspaceId = ws.id;

  await adminDb.insert(action).values([
    {
      workspaceId,
      name: "get_order_status",
      description:
        "Look up the current delivery status of an order by its order id. " +
        "Use this whenever someone asks where their order is.",
      inputSchema: { order_id: "string" },
      endpoint: `http://localhost:${PORT}/orders`,
      method: "POST",
      confirm: "never",
      audience: "identified",
    },
    {
      workspaceId,
      name: "refund_order",
      description: "Issue a refund for an order. Takes the order id and the amount in dollars.",
      inputSchema: {
        type: "object",
        properties: { order_id: { type: "string" }, amount: { type: "number" } },
        required: ["order_id", "amount"],
      },
      endpoint: `http://localhost:${PORT}/refunds`,
      method: "POST",
      confirm: "always",
      audience: "identified",
    },
  ]);

  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push({ path: req.url ?? "", body });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        req.url?.startsWith("/refunds")
          ? JSON.stringify({ refund_id: "rf_001", status: "issued" })
          : JSON.stringify({ order_id: "A-77", status: "out for delivery", eta: "Thursday" }),
      );
    });
  });
  await new Promise<void>((r) => server.listen(PORT, r));
});

after(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await admin`delete from workspace where slug = ${SLUG}`;
  await admin.end();
  await appSql.end();
});

const identified = () => ({ user: { id: "cust_1", claims: {} } });

test("a lookup runs and the answer uses what it returned", async () => {
  const actions = visibleTo(await loadActions(workspaceId), identified());
  assert.equal(actions.length, 2, "both actions should be visible to an identified caller");

  const answer = await ask(workspaceId, "Where is my order A-77?", { actions });

  const ran = answer.toolCalls.find((c) => c.name === "get_order_status");
  assert.ok(ran, `no lookup was attempted: ${JSON.stringify(answer.toolCalls)}`);
  assert.equal(ran.outcome, "ran");
  assert.equal(ran.ok, true);
  assert.equal(ran.input.order_id, "A-77");

  // The customer's endpoint actually got hit.
  assert.ok(received.some((r) => r.path.startsWith("/orders")), "the endpoint was never called");

  // And the answer reflects what came back, rather than being downgraded for
  // having no document citation.
  assert.equal(answer.status, "resolved", `answer: ${answer.answer}`);
  assert.match(answer.answer.toLowerCase(), /thursday|out for delivery/);
});

test("a refund stops at the confirmation boundary and runs only once approved", async () => {
  const actions = visibleTo(await loadActions(workspaceId), identified());
  const before = received.filter((r) => r.path.startsWith("/refunds")).length;

  const proposal = await ask(
    workspaceId,
    "Please refund order A-77 for $25. Go ahead and issue it.",
    { actions },
  );

  assert.equal(proposal.status, "proposed", `expected a pause, got: ${proposal.answer}`);
  assert.ok(proposal.pending, "no resume state was returned");

  const pending = proposal.pending.calls.find((c) => c.outcome === "proposed");
  assert.ok(pending);
  assert.equal(pending.name, "refund_order");

  // Nothing fired while waiting. This is the assertion the whole phase is for.
  assert.equal(
    received.filter((r) => r.path.startsWith("/refunds")).length,
    before,
    "the refund endpoint was called before anyone approved it",
  );

  const done = await resume(proposal.pending.resume, actions, true);

  assert.equal(
    received.filter((r) => r.path.startsWith("/refunds")).length,
    before + 1,
    "approving did not run the refund",
  );
  assert.ok(
    done.toolCalls.some((c) => c.name === "refund_order" && c.outcome === "ran" && c.ok),
    `refund did not run: ${JSON.stringify(done.toolCalls)}`,
  );
});

test("declining leaves the endpoint untouched and still answers the visitor", async () => {
  const actions = visibleTo(await loadActions(workspaceId), identified());
  const before = received.filter((r) => r.path.startsWith("/refunds")).length;

  const proposal = await ask(workspaceId, "Refund order B-12 for $40 please.", { actions });
  assert.equal(proposal.status, "proposed");
  assert.ok(proposal.pending);

  const done = await resume(proposal.pending.resume, actions, false);

  assert.equal(
    received.filter((r) => r.path.startsWith("/refunds")).length,
    before,
    "a declined refund was issued anyway",
  );
  assert.ok(
    done.toolCalls.some((c) => c.name === "refund_order" && c.outcome === "refused"),
    "the decline was not recorded",
  );
  // The visitor gets told, rather than the conversation simply stopping.
  assert.ok(done.answer.length > 0);
});

test("an anonymous caller is offered nothing and is told so", async () => {
  const all = await loadActions(workspaceId);
  const actions = visibleTo(all, { user: null });

  assert.deepEqual(actions, [], "actions leaked to an unauthenticated caller");

  const before = received.length;
  const answer = await ask(workspaceId, "Where is my order A-77?", { actions });

  assert.equal(received.length, before, "an anonymous caller reached the customer's API");
  assert.equal(answer.toolCalls.length, 0);
  assert.equal(answer.status, "unknown", `expected unknown, got: ${answer.answer}`);
});

test("an action disabled mid-flight cannot be approved into running", async () => {
  // The approval travels through an untrusted client and can arrive long after
  // the proposal. Turning an action off has to be effective immediately.
  const actions = visibleTo(await loadActions(workspaceId), identified());
  const before = received.filter((r) => r.path.startsWith("/refunds")).length;

  const proposal = await ask(workspaceId, "Refund order C-99 for $10.", { actions });
  assert.equal(proposal.status, "proposed");
  assert.ok(proposal.pending);

  // The workspace turns it off while the human is deciding.
  const stillEnabled: Action[] = actions.filter((a) => a.name !== "refund_order");
  const done = await resume(proposal.pending.resume, stillEnabled, true);

  assert.equal(
    received.filter((r) => r.path.startsWith("/refunds")).length,
    before,
    "a disabled action ran on approval",
  );
  assert.ok(done.toolCalls.some((c) => c.outcome === "refused"));
});
