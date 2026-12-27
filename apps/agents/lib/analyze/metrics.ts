import { eq, and, gte, sql as dsql } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { conversation, event, ticket } from "@/db/schema";

/**
 * Resolution and cost.
 *
 * Human and agent traffic are reported **separately**, never summed. They
 * behave differently — agents ask precise questions and should resolve higher
 * — and a blended number hides both stories: a great agent rate papers over a
 * bad widget, and a bad agent rate looks like a general problem when it is a
 * missing API reference.
 */

export type ChannelMetrics = {
  channel: "human" | "agent";
  conversations: number;
  resolved: number;
  unknown: number;
  escalated: number;
  /** resolved / (resolved + unknown + escalated). Null when there is no traffic. */
  resolutionRate: number | null;
};

export type Metrics = {
  since: string;
  channels: ChannelMetrics[];
  tickets: { open: number; answered: number; total: number };
  cost: {
    inputTokens: number;
    outputTokens: number;
    /** Estimated USD. Sonnet 5 list price — see the note on RATES. */
    usd: number;
    answers: number;
  };
};

/**
 * Claude Sonnet 5 list price, USD per million tokens.
 *
 * Hardcoded deliberately rather than fetched: a cost figure that silently
 * changes under you is worse than one that is explicitly stale. Update it
 * alongside the model constant in lib/answer/pipeline.ts.
 */
const RATES = { input: 3.0, output: 15.0 };

const HUMAN_CHANNELS = ["website", "email", "discord", "telegram", "preview"];

export async function getMetrics(workspaceId: string, days = 30): Promise<Metrics> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const rows = await withWorkspace(workspaceId, (tx) =>
    tx
      .select({
        channel: conversation.channel,
        type: event.type,
        count: dsql<number>`count(*)::int`,
        inputTokens: dsql<number>`coalesce(sum((${event.payload}->'usage'->>'inputTokens')::int), 0)::int`,
        outputTokens: dsql<number>`coalesce(sum((${event.payload}->'usage'->>'outputTokens')::int), 0)::int`,
      })
      .from(event)
      .innerJoin(conversation, eq(event.conversationId, conversation.id))
      .where(and(eq(event.workspaceId, workspaceId), gte(event.createdAt, since)))
      .groupBy(conversation.channel, event.type),
  );

  const buckets: Record<"human" | "agent", { resolved: number; unknown: number; escalated: number }> = {
    human: { resolved: 0, unknown: 0, escalated: 0 },
    agent: { resolved: 0, unknown: 0, escalated: 0 },
  };

  let inputTokens = 0;
  let outputTokens = 0;
  let answers = 0;

  for (const row of rows) {
    const side = HUMAN_CHANNELS.includes(row.channel) ? "human" : "agent";

    if (row.type === "resolved" || row.type === "unknown" || row.type === "escalated") {
      buckets[side][row.type] += row.count;
      answers += row.count;
      inputTokens += row.inputTokens;
      outputTokens += row.outputTokens;
    }
  }

  const conversations = await withWorkspace(workspaceId, (tx) =>
    tx
      .select({ channel: conversation.channel, count: dsql<number>`count(*)::int` })
      .from(conversation)
      .where(and(eq(conversation.workspaceId, workspaceId), gte(conversation.createdAt, since)))
      .groupBy(conversation.channel),
  );

  const conversationCounts = { human: 0, agent: 0 };
  for (const row of conversations) {
    conversationCounts[HUMAN_CHANNELS.includes(row.channel) ? "human" : "agent"] += row.count;
  }

  const ticketCounts = await withWorkspace(workspaceId, (tx) =>
    tx
      .select({ status: ticket.status, count: dsql<number>`count(*)::int` })
      .from(ticket)
      .where(eq(ticket.workspaceId, workspaceId))
      .groupBy(ticket.status),
  );

  const tickets = { open: 0, answered: 0, total: 0 };
  for (const row of ticketCounts) {
    if (row.status === "open") tickets.open += row.count;
    if (row.status === "answered") tickets.answered += row.count;
    tickets.total += row.count;
  }

  return {
    since: since.toISOString(),
    channels: (["human", "agent"] as const).map((channel) => {
      const b = buckets[channel];
      const total = b.resolved + b.unknown + b.escalated;
      return {
        channel,
        conversations: conversationCounts[channel],
        ...b,
        // Null rather than 0 with no traffic: "0% resolved" and "nobody asked"
        // are very different things to show a customer.
        resolutionRate: total === 0 ? null : b.resolved / total,
      };
    }),
    tickets,
    cost: {
      inputTokens,
      outputTokens,
      usd: (inputTokens / 1_000_000) * RATES.input + (outputTokens / 1_000_000) * RATES.output,
      answers,
    },
  };
}
