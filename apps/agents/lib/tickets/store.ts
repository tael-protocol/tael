import { eq, and, desc, sql as dsql } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { ticket, type Ticket } from "@/db/schema";
import { fingerprint, recordGap } from "@/lib/analyze/gaps";

/**
 * Tickets filed when the agent could not resolve something.
 *
 * Two properties drive the design, both from the discovery experiment:
 *
 *   1. The filer polls. An agent filed a ticket 193s after an `unknown` and
 *      then tried to read it back. A ticket it cannot poll is a dead end.
 *   2. The filer loops. Agents do not get bored — the same issue arrives
 *      hundreds of times at machine speed, so dedup is not an optimisation.
 */

export type FileTicket = {
  title: string;
  detail: string;
  repro?: string | null;
  filedBy?: "agent" | "human";
  externalId?: string | null;
  conversationId?: string | null;
};

export type FiledTicket = {
  id: string;
  status: Ticket["status"];
  /** True when this matched an existing ticket rather than creating one. */
  duplicate: boolean;
  occurrences: number;
};

export async function fileTicket(
  workspaceId: string,
  input: FileTicket,
): Promise<FiledTicket> {
  const title = input.title.trim().slice(0, 300);
  const detail = input.detail.trim().slice(0, 8000);
  const fp = fingerprint(`${title}\n${detail}`);

  /**
   * Upsert on the fingerprint rather than select-then-insert.
   *
   * Two agents hitting the same bug at the same moment is the normal case at
   * machine speed, and a check-then-write would let both through.
   */
  const [row] = await withWorkspace(workspaceId, (tx) =>
    tx
      .insert(ticket)
      .values({
        workspaceId,
        title,
        detail,
        repro: input.repro?.trim().slice(0, 8000) ?? null,
        fingerprint: fp,
        filedBy: input.filedBy ?? "agent",
        externalId: input.externalId ?? null,
        conversationId: input.conversationId ?? null,
      })
      .onConflictDoUpdate({
        target: [ticket.workspaceId, ticket.fingerprint],
        set: { occurrences: dsql`${ticket.occurrences} + 1`, updatedAt: new Date() },
      })
      .returning({
        id: ticket.id,
        status: ticket.status,
        occurrences: ticket.occurrences,
      }),
  );

  // Every ticket is also a documentation gap. Recording it here rather than at
  // the route means a ticket filed through any channel feeds Suggestions.
  await recordGap(workspaceId, {
    kind: "ticket",
    text: `${title}\n${detail}`,
    conversationId: input.conversationId ?? null,
    ticketId: row.id,
  });

  return { ...row, duplicate: row.occurrences > 1 };
}

/**
 * What a poller sees.
 *
 * Deliberately narrow: an agent gets the status and the answer, never the
 * occurrence count or who else filed it. Those are the workspace's data about
 * its own users.
 */
export type TicketView = {
  id: string;
  status: Ticket["status"];
  title: string;
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
};

export async function getTicket(
  workspaceId: string,
  id: string,
): Promise<TicketView | null> {
  const [row] = await withWorkspace(workspaceId, (tx) =>
    tx
      .select({
        id: ticket.id,
        status: ticket.status,
        title: ticket.title,
        answer: ticket.answer,
        answeredAt: ticket.answeredAt,
        createdAt: ticket.createdAt,
      })
      .from(ticket)
      .where(and(eq(ticket.workspaceId, workspaceId), eq(ticket.id, id))),
  );

  if (!row) return null;

  return {
    ...row,
    answeredAt: row.answeredAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The dashboard's list. Busiest first — occurrences is the signal. */
export async function listTickets(workspaceId: string, limit = 100): Promise<Ticket[]> {
  return withWorkspace(workspaceId, (tx) =>
    tx
      .select()
      .from(ticket)
      .where(eq(ticket.workspaceId, workspaceId))
      .orderBy(desc(ticket.occurrences), desc(ticket.createdAt))
      .limit(limit),
  );
}

/**
 * Answer a ticket. This is what the polling agent is waiting for.
 */
export async function answerTicket(
  workspaceId: string,
  id: string,
  answer: string,
): Promise<boolean> {
  const updated = await withWorkspace(workspaceId, (tx) =>
    tx
      .update(ticket)
      .set({ answer, status: "answered", answeredAt: new Date(), updatedAt: new Date() })
      .where(and(eq(ticket.workspaceId, workspaceId), eq(ticket.id, id)))
      .returning({ id: ticket.id }),
  );
  return updated.length > 0;
}
