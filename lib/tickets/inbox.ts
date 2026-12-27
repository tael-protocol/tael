import { eq, and, desc, inArray, sql as dsql } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { conversation, event } from "@/db/schema";

/**
 * The human side of handoff.
 *
 * Two things reach a person, and they arrive from opposite directions:
 *
 *   **Tickets** are pull. An agent filed one and is polling for an answer. It
 *   will keep polling. Answering closes a loop that is already open.
 *
 *   **Escalations** are push. Someone asked, the model refused or failed, and
 *   the conversation stopped dead. Nobody is waiting on a poll — the visitor
 *   simply left. These are the ones that rot quietly, which is why they belong
 *   in the same list as tickets rather than in an analytics page nobody opens.
 */

export type Escalation = {
  conversationId: string;
  channel: string;
  /** What they asked. */
  question: string;
  /** What we said instead of answering. */
  reply: string;
  /** Why the validator or the model gave up. */
  note: string | null;
  at: string;
};

/**
 * Conversations whose most recent outcome was an escalation.
 *
 * Deliberately the *latest* outcome rather than any escalation in history: a
 * conversation that escalated and then resolved on a follow-up is handled, and
 * showing it would train people to ignore the list.
 */
export async function listEscalations(
  workspaceId: string,
  limit = 50,
): Promise<Escalation[]> {
  const rows = await withWorkspace(workspaceId, (tx) =>
    tx
      .select({
        conversationId: event.conversationId,
        channel: conversation.channel,
        payload: event.payload,
        seq: event.seq,
        createdAt: event.createdAt,
      })
      .from(event)
      .innerJoin(conversation, eq(event.conversationId, conversation.id))
      .where(
        and(
          eq(event.workspaceId, workspaceId),
          eq(event.type, "escalated"),
          /**
           * Only if nothing later superseded it. A plain `type = 'escalated'`
           * filter would keep listing conversations that recovered.
           */
          dsql`not exists (
            select 1 from ${event} later
            where later.conversation_id = ${event.conversationId}
              and later.seq > ${event.seq}
              and later.type in ('resolved', 'unknown', 'escalated', 'proposed')
          )`,
        ),
      )
      .orderBy(desc(event.createdAt))
      .limit(limit),
  );

  if (!rows.length) return [];

  // The question lives in the user_message immediately before the outcome.
  const questions = await withWorkspace(workspaceId, (tx) =>
    tx
      .select({
        conversationId: event.conversationId,
        payload: event.payload,
        seq: event.seq,
      })
      .from(event)
      .where(
        and(
          eq(event.workspaceId, workspaceId),
          eq(event.type, "user_message"),
          inArray(
            event.conversationId,
            rows.map((r) => r.conversationId),
          ),
        ),
      )
      .orderBy(desc(event.seq)),
  );

  const latestQuestion = new Map<string, string>();
  for (const q of questions) {
    // Ordered newest first, so the first one seen per conversation wins.
    if (!latestQuestion.has(q.conversationId)) {
      latestQuestion.set(q.conversationId, String((q.payload as { text?: string }).text ?? ""));
    }
  }

  return rows.map((row) => {
    const payload = row.payload as { text?: string; validatorNote?: string | null };
    return {
      conversationId: row.conversationId,
      channel: row.channel,
      question: latestQuestion.get(row.conversationId) ?? "(question not recorded)",
      reply: payload.text ?? "",
      note: payload.validatorNote ?? null,
      at: row.createdAt.toISOString(),
    };
  });
}

/**
 * Record a human's reply to an escalated conversation.
 *
 * Appended to the same event log as everything else, so the transcript reads
 * as one conversation rather than splitting into "what the bot said" and "what
 * support said" in two systems.
 *
 * Note what this does NOT do: deliver. A website visitor who closed the tab is
 * gone, and pretending otherwise would be worse than being honest about it.
 * Delivery arrives with the email channel in P8 — until then this is a record
 * and a way to clear the queue, which is still better than the nothing that
 * was here before.
 */
export async function replyToEscalation(
  workspaceId: string,
  conversationId: string,
  text: string,
  author: string,
): Promise<boolean> {
  return withWorkspace(workspaceId, async (tx) => {
    const [exists] = await tx
      .select({ id: conversation.id })
      .from(conversation)
      .where(and(eq(conversation.workspaceId, workspaceId), eq(conversation.id, conversationId)));

    if (!exists) return false;

    const [{ next }] = await tx
      .select({ next: dsql<number>`coalesce(max(${event.seq}), -1) + 1` })
      .from(event)
      .where(eq(event.conversationId, conversationId));

    await tx.insert(event).values({
      workspaceId,
      conversationId,
      seq: Number(next),
      // `resolved` rather than a new type: from the asker's point of view the
      // question was answered. That it was answered by a person is in the
      // payload, and keeps the resolution metrics honest.
      type: "resolved",
      payload: { text, citations: [], confidence: "high", answeredBy: "human", author },
    });

    await tx
      .update(conversation)
      .set({ resolution: "confirmed", updatedAt: new Date() })
      .where(eq(conversation.id, conversationId));

    return true;
  });
}
