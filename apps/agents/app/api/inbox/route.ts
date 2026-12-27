import { NextResponse } from "next/server";
import { listTickets, answerTicket } from "@/lib/tickets/store";
import { listEscalations, replyToEscalation } from "@/lib/tickets/inbox";
import {
  currentUser,
  currentWorkspaceId,
  NotAuthenticatedError,
  NoWorkspaceError,
} from "@/lib/auth/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Everything waiting on a person: tickets an agent is polling, and
 * conversations that stopped dead.
 */
export async function GET() {
  try {
    const workspaceId = await currentWorkspaceId();
    const [tickets, escalations] = await Promise.all([
      listTickets(workspaceId),
      listEscalations(workspaceId),
    ]);

    return NextResponse.json({
      tickets: tickets.map((t) => ({
        id: t.id,
        title: t.title,
        detail: t.detail,
        repro: t.repro,
        status: t.status,
        occurrences: t.occurrences,
        answer: t.answer,
        createdAt: t.createdAt,
      })),
      escalations,
    });
  } catch (err) {
    return fail(err);
  }
}

/**
 * Answer one.
 *
 * The two kinds are different enough to keep apart: answering a ticket
 * unblocks an agent that is actively polling, while replying to an escalation
 * only records the answer — the visitor has usually gone. Collapsing them into
 * one endpoint would hide that difference from whoever is typing.
 */
export async function POST(request: Request) {
  try {
    const workspaceId = await currentWorkspaceId();
    const me = await currentUser();
    const body = (await request.json()) as {
      kind?: "ticket" | "escalation";
      id?: string;
      answer?: string;
    };

    const answer = (body.answer ?? "").trim();
    if (!body.id || !answer) {
      return NextResponse.json({ error: "An id and an answer are required" }, { status: 400 });
    }

    const done =
      body.kind === "escalation"
        ? await replyToEscalation(workspaceId, body.id, answer, me.email)
        : await answerTicket(workspaceId, body.id, answer);

    if (!done) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}

function fail(err: unknown): NextResponse {
  if (err instanceof NotAuthenticatedError) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  if (err instanceof NoWorkspaceError) {
    return NextResponse.json({ error: "Your account is not in a workspace yet" }, { status: 403 });
  }
  console.error("[api/inbox]", err);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}
