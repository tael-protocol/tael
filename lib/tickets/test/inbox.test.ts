/**
 * Human handoff.
 *
 * Before this existed, `answerTicket()` had no route and no UI — an agent
 * filed a ticket, polled forever, and no person could ever reply. These assert
 * the loop actually closes, in both directions.
 *
 *   npx tsx --env-file-if-exists=.env.local --test lib/tickets/test/inbox.test.ts
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { workspace, conversation, event } from "../../../db/schema";
import { sql as appSql } from "../../../db/client";
import { fileTicket, getTicket, answerTicket } from "../store";
import { listEscalations, replyToEscalation } from "../inbox";

const admin = postgres(
  process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`,
  { max: 1 },
);

const SLUG = "inbox-test";
let workspaceId: string;

before(async () => {
  await admin`delete from workspace where slug = ${SLUG}`;
  const [ws] = await drizzle(admin)
    .insert(workspace)
    .values({ name: "Inbox Test", slug: SLUG })
    .returning();
  workspaceId = ws.id;
});

after(async () => {
  await admin`delete from workspace where slug = ${SLUG}`;
  await admin.end();
  await appSql.end();
});

/** A conversation whose last outcome is `type`. */
async function seedConversation(
  question: string,
  type: "escalated" | "resolved" | "unknown",
  note: string | null = null,
): Promise<string> {
  const db = drizzle(admin);
  const [conv] = await db
    .insert(conversation)
    .values({ workspaceId, channel: "website" })
    .returning();

  await db.insert(event).values([
    { workspaceId, conversationId: conv.id, seq: 0, type: "user_message", payload: { text: question } },
    {
      workspaceId,
      conversationId: conv.id,
      seq: 1,
      type,
      payload: { text: "stand-in reply", validatorNote: note },
    },
  ]);

  return conv.id;
}

/* ── tickets ───────────────────────────────────────────────────────── */

test("answering a ticket is what the polling agent reads back", async () => {
  const filed = await fileTicket(workspaceId, {
    title: "Webhook signature algorithm is undocumented",
    detail: "No page states which HMAC algorithm or which header carries the signature.",
  });

  assert.equal((await getTicket(workspaceId, filed.id))?.answer, null);

  await answerTicket(workspaceId, filed.id, "HMAC-SHA256 over the raw body, in X-Acme-Signature.");

  const polled = await getTicket(workspaceId, filed.id);
  assert.equal(polled?.status, "answered");
  assert.match(polled?.answer ?? "", /HMAC-SHA256/);
});

/* ── escalations ───────────────────────────────────────────────────── */

test("an escalated conversation surfaces with the question that caused it", async () => {
  const id = await seedConversation(
    "My account was charged twice, can someone look at it?",
    "escalated",
    "refused: billing dispute",
  );

  const found = (await listEscalations(workspaceId)).find((e) => e.conversationId === id);

  assert.ok(found, "escalation never surfaced");
  // The question matters more than the refusal — without it the row is
  // unactionable, and a queue of unactionable rows gets ignored.
  assert.match(found.question, /charged twice/);
  assert.equal(found.note, "refused: billing dispute");
});

test("a conversation that escalated and then recovered does not show", async () => {
  /**
   * Only the *latest* outcome counts. A plain `type = 'escalated'` filter would
   * keep listing conversations that were already handled on a follow-up, and a
   * queue full of already-done work teaches people to ignore it.
   */
  const id = await seedConversation("Where do I find my invoice?", "escalated");

  await drizzle(admin).insert(event).values({
    workspaceId,
    conversationId: id,
    seq: 2,
    type: "resolved",
    payload: { text: "Billing > Invoices." },
  });

  assert.ok(
    !(await listEscalations(workspaceId)).some((e) => e.conversationId === id),
    "a recovered conversation is still in the queue",
  );
});

test("replying clears it from the queue and records who answered", async () => {
  const id = await seedConversation("Can I get a refund for last month?", "escalated");

  assert.equal(await replyToEscalation(workspaceId, id, "Refunded.", "dev@tael.test"), true);

  assert.ok(
    !(await listEscalations(workspaceId)).some((e) => e.conversationId === id),
    "answering did not clear the queue",
  );

  const rows = await admin`
    select type, payload from event where conversation_id = ${id} order by seq desc limit 1
  `;
  // Appended, not edited — the escalation stays in the transcript as a record
  // that the agent could not handle it.
  assert.equal(rows[0].type, "resolved");
  assert.equal(rows[0].payload.answeredBy, "human");
  assert.equal(rows[0].payload.author, "dev@tael.test");

  const [conv] = await admin`select resolution from conversation where id = ${id}`;
  assert.equal(conv.resolution, "confirmed");
});

test("a conversation in another workspace cannot be replied to", async () => {
  const [other] = await drizzle(admin)
    .insert(workspace)
    .values({ name: "Other", slug: `${SLUG}-other` })
    .returning();

  try {
    const [theirs] = await drizzle(admin)
      .insert(conversation)
      .values({ workspaceId: other.id, channel: "website" })
      .returning();

    assert.equal(
      await replyToEscalation(workspaceId, theirs.id, "nope", "dev@tael.test"),
      false,
      "replied into another tenant's conversation",
    );
  } finally {
    await admin`delete from workspace where id = ${other.id}`;
  }
});

test("a resolved conversation is never in the queue", async () => {
  const id = await seedConversation("What are your hours?", "resolved");
  assert.ok(!(await listEscalations(workspaceId)).some((e) => e.conversationId === id));
});
