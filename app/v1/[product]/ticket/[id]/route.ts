import { NextResponse } from "next/server";
import { getTicket } from "@/lib/tickets/store";
import { identify, resolveWorkspace, withinQuota } from "@/lib/agents/caller";
import { agentCors, agentOptions } from "@/lib/agents/cors";

/**
 * Poll a ticket.
 *
 * The endpoint the arm B agent went looking for and could not find. Without
 * it, filing is a write into a void — the agent has no way to learn it was
 * answered, so it either gives up or goes back to guessing.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ product: string; id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const { product, id } = await params;
    const workspaceId = await resolveWorkspace(product);
    if (!workspaceId) {
      return agentCors(NextResponse.json({ error: "Unknown product" }, { status: 404 }));
    }

    const caller = await identify(request, workspaceId);
    const quota = await withinQuota(caller, "ticket");
    if (!quota.ok) {
      return agentCors(
        NextResponse.json(
          { error: "Rate limit exceeded", retry_after_s: quota.retryAfterSec },
          { status: 429, headers: { "Retry-After": String(quota.retryAfterSec) } },
        ),
      );
    }

    /**
     * The ticket id is the capability.
     *
     * An agent files anonymously and must be able to poll anonymously — it has
     * no credential to present later. The id is an unguessable uuid scoped to
     * this workspace by RLS, which is the same bearer-token-in-a-URL shape as
     * a password reset link, and acceptable for the same reason.
     */
    const found = await getTicket(workspaceId, id);
    if (!found) {
      return agentCors(NextResponse.json({ error: "Not found" }, { status: 404 }));
    }

    return agentCors(
      NextResponse.json({
        ticket_id: found.id,
        status: found.status,
        title: found.title,
        answer: found.answer,
        answered_at: found.answeredAt,
        created_at: found.createdAt,
        // Stop polling once it is answered; otherwise come back later.
        ...(found.status === "open" ? { poll_after_s: 300 } : {}),
      }),
    );
  } catch (err) {
    console.error("[v1/ticket/:id]", err);
    return agentCors(NextResponse.json({ error: "Something went wrong" }, { status: 500 }));
  }
}

export const OPTIONS = agentOptions;
