import { eq, and, desc, inArray, sql as dsql } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { conversation, event } from "@/db/schema";
import type { Answer, ResumeState, ToolCall } from "@/lib/answer/pipeline";

/**
 * Conversation persistence over the append-only event log.
 *
 * Nothing here updates an event. The transcript is the record of what happened,
 * and a record you can edit is not a record — replay, analytics, evals, and the
 * P7 clustering all read from it and all assume it is immutable.
 */

export type Turn = { role: "user" | "assistant"; text: string };

export async function createConversation(
  workspaceId: string,
  channel: "website" | "agent_http" | "preview",
  externalId?: string | null,
): Promise<string> {
  const [row] = await withWorkspace(workspaceId, (tx) =>
    tx.insert(conversation).values({ workspaceId, channel, externalId: externalId ?? null }).returning({ id: conversation.id }),
  );
  return row.id;
}

/** Oldest first, shaped for the pipeline's `history` option. */
export async function loadHistory(workspaceId: string, conversationId: string, limit = 10): Promise<Turn[]> {
  const rows = await withWorkspace(workspaceId, (tx) =>
    tx
      .select({ type: event.type, payload: event.payload, seq: event.seq })
      .from(event)
      .where(eq(event.conversationId, conversationId))
      .orderBy(desc(event.seq))
      .limit(limit * 2),
  );

  const turns: Turn[] = [];
  for (const row of rows.reverse()) {
    const text = String((row.payload as { text?: string }).text ?? "");
    if (!text) continue;
    if (row.type === "user_message") turns.push({ role: "user", text });
    else if (row.type === "resolved" || row.type === "unknown") turns.push({ role: "assistant", text });
  }
  return turns.slice(-limit);
}

/**
 * Append a turn: the question, what retrieval returned, and the outcome.
 *
 * Sequence numbers are allocated inside the transaction from the current max,
 * so concurrent writers collide on the unique (conversation, seq) index rather
 * than silently producing a reordered transcript.
 */
export async function recordTurn(
  workspaceId: string,
  conversationId: string,
  question: string,
  answer: Answer,
): Promise<void> {
  await withWorkspace(workspaceId, async (tx) => {
    const [{ next }] = await tx
      .select({ next: dsql<number>`coalesce(max(${event.seq}), -1) + 1` })
      .from(event)
      .where(eq(event.conversationId, conversationId));

    let seq = Number(next);
    const rows: (typeof event.$inferInsert)[] = [
      {
        workspaceId,
        conversationId,
        seq: seq++,
        type: "user_message",
        payload: { text: question },
      },
      {
        workspaceId,
        conversationId,
        seq: seq++,
        type: "retrieval",
        // Chunk ids and scores, not the chunk text. The text is already in the
        // chunk table; duplicating it here would bloat the log and leave a
        // stale copy once content is re-synced.
        payload: {
          query: question,
          hits: answer.hits.map((h) => ({ chunkId: h.chunkId, url: h.url, score: h.score, via: h.via })),
        },
      },
    ];

    /**
     * Every action is logged, including the ones that never ran.
     *
     * This is the audit trail for "why did a refund happen" — and equally for
     * "why didn't it". A refusal that leaves no record is indistinguishable
     * from the model never trying.
     */
    for (const call of answer.toolCalls) {
      rows.push({
        workspaceId,
        conversationId,
        seq: seq++,
        type: "tool_call",
        payload: {
          callId: call.callId,
          actionId: call.actionId,
          name: call.name,
          input: call.input,
          outcome: call.outcome,
          reason: call.reason ?? null,
        },
      });

      if (call.outcome === "ran") {
        rows.push({
          workspaceId,
          conversationId,
          seq: seq++,
          type: "tool_result",
          payload: { callId: call.callId, ok: call.ok ?? false, result: call.result ?? "" },
        });
      }
    }

    rows.push({
      workspaceId,
      conversationId,
      seq: seq++,
      type: answer.status,
      payload: {
        text: answer.answer,
        citations: answer.citations,
        confidence: answer.confidence,
        validatorNote: answer.validatorNote ?? null,
        usage: answer.usage,
        /**
         * The paused turn's state, so an approval arriving minutes later can
         * carry on from exactly where the model stopped. It holds the prompt
         * and the retrieved sources, which is bulky — but reconstructing it
         * instead would let the model pick a different action than the one
         * the human approved.
         */
        ...(answer.status === "proposed" && answer.pending
          ? { pending: { calls: answer.pending.calls, resume: answer.pending.resume } }
          : {}),
      },
    });

    await tx.insert(event).values(rows);

    await tx
      .update(conversation)
      .set({ updatedAt: new Date() })
      .where(eq(conversation.id, conversationId));
  });
}

/**
 * The proposal a conversation is currently waiting on, if any.
 *
 * Reads the latest outcome event rather than searching for any `proposed` in
 * the history: a proposal that was already approved, declined, or superseded by
 * a later turn must not be executable a second time. Replaying an approval is
 * exactly how one click becomes two refunds.
 */
export async function loadPendingProposal(
  workspaceId: string,
  conversationId: string,
): Promise<{ calls: ToolCall[]; resume: ResumeState } | null> {
  const OUTCOMES = ["resolved", "unknown", "escalated", "proposed"] as const;

  const [latest] = await withWorkspace(workspaceId, (tx) =>
    tx
      .select({ type: event.type, payload: event.payload })
      .from(event)
      .where(and(eq(event.conversationId, conversationId), inArray(event.type, [...OUTCOMES])))
      .orderBy(desc(event.seq))
      .limit(1),
  );

  if (!latest || latest.type !== "proposed") return null;

  const pending = (latest.payload as { pending?: { calls: ToolCall[]; resume: ResumeState } }).pending;
  return pending ?? null;
}

/**
 * Record the outcome of an approval.
 *
 * Appends rather than editing the proposal event — the transcript is the record
 * of what happened, and "a human was asked, and said yes at 14:32" is part of
 * what happened.
 */
export async function recordResumption(
  workspaceId: string,
  conversationId: string,
  approved: boolean,
  answer: Answer,
): Promise<void> {
  await withWorkspace(workspaceId, async (tx) => {
    const [{ next }] = await tx
      .select({ next: dsql<number>`coalesce(max(${event.seq}), -1) + 1` })
      .from(event)
      .where(eq(event.conversationId, conversationId));

    let seq = Number(next);
    const rows: (typeof event.$inferInsert)[] = [];

    for (const call of answer.toolCalls) {
      if (call.outcome === "proposed") continue; // already logged at proposal time
      rows.push({
        workspaceId,
        conversationId,
        seq: seq++,
        type: call.outcome === "ran" ? "tool_result" : "tool_call",
        payload: {
          callId: call.callId,
          actionId: call.actionId,
          name: call.name,
          outcome: call.outcome,
          approved,
          ok: call.ok ?? false,
          reason: call.reason ?? null,
          result: call.result ?? null,
        },
      });
    }

    rows.push({
      workspaceId,
      conversationId,
      seq: seq++,
      type: answer.status,
      payload: {
        text: answer.answer,
        citations: answer.citations,
        confidence: answer.confidence,
        validatorNote: answer.validatorNote ?? null,
        usage: answer.usage,
        ...(answer.status === "proposed" && answer.pending
          ? { pending: { calls: answer.pending.calls, resume: answer.pending.resume } }
          : {}),
      },
    });

    await tx.insert(event).values(rows);
    await tx
      .update(conversation)
      .set({ updatedAt: new Date() })
      .where(eq(conversation.id, conversationId));
  });
}

/**
 * Resolution, per Fin's definition.
 *
 *   confirmed — the visitor said so
 *   assumed   — they stopped replying without asking for more help
 *
 * Billing depends on this, so the rule lives in one place rather than being
 * re-derived per channel. `escalated` is recorded but is explicitly NOT a
 * billable outcome: charging for a conversation you handed to a human is the
 * kind of detail that erodes trust in the whole metric.
 */
export async function markResolution(
  workspaceId: string,
  conversationId: string,
  resolution: "confirmed" | "assumed" | "escalated",
): Promise<void> {
  await withWorkspace(workspaceId, (tx) =>
    tx
      .update(conversation)
      .set({ resolution, updatedAt: new Date() })
      .where(eq(conversation.id, conversationId)),
  );
}

/**
 * Reopening clears a prior resolution.
 *
 * Without this, a conversation marked resolved and then continued stays
 * resolved — and if resolutions are billed, you have charged for an outcome
 * that did not happen. Fin deducts in exactly this case.
 */
export async function reopenIfResolved(workspaceId: string, conversationId: string): Promise<void> {
  await withWorkspace(workspaceId, (tx) =>
    tx
      .update(conversation)
      .set({ resolution: "open", updatedAt: new Date() })
      .where(eq(conversation.id, conversationId)),
  );
}
