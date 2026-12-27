import { NextResponse } from "next/server";
import { fileTicket } from "@/lib/tickets/store";
import { identify, resolveWorkspace, withinQuota } from "@/lib/agents/caller";
import { agentCors, agentOptions } from "@/lib/agents/cors";

/**
 * File a ticket for what could not be resolved.
 *
 * The experiment's second finding: the arm B agent filed a ticket 193 seconds
 * after receiving an `unknown`, then tried to poll it and could not. Filing
 * without polling is a dead end, so the response leads with the poll URL.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ product: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const { product } = await params;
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

    const body = (await request.json().catch(() => ({}))) as {
      title?: string;
      detail?: string;
      repro?: string;
      conversation_id?: string;
    };

    const title = (body.title ?? "").trim();
    const detail = (body.detail ?? "").trim();

    if (!title || !detail) {
      return agentCors(
        NextResponse.json({ error: "title and detail are required" }, { status: 400 }),
      );
    }

    const filed = await fileTicket(workspaceId, {
      title,
      detail,
      repro: body.repro,
      filedBy: "agent",
      externalId: caller.keyId ?? caller.subject,
      conversationId: body.conversation_id ?? null,
    });

    const pollUrl = new URL(`/v1/${product}/ticket/${filed.id}`, request.url).toString();

    /**
     * A duplicate returns 200 with the existing ticket, not 409.
     *
     * A looping agent that gets an error retries harder. Handing back the same
     * ticket id and poll URL is what makes the loop stop — it got what it
     * asked for, and the occurrence count carries the real signal to P7.
     */
    return agentCors(
      NextResponse.json(
        {
          ticket_id: filed.id,
          status: filed.status,
          duplicate: filed.duplicate,
          poll_url: pollUrl,
          /**
           * Tell it when to come back. Without this an agent polls in a tight
           * loop, which is the same machine-speed problem in a new place.
           */
          poll_after_s: 300,
        },
        { status: filed.duplicate ? 200 : 201 },
      ),
    );
  } catch (err) {
    console.error("[v1/ticket]", err);
    return agentCors(NextResponse.json({ error: "Something went wrong" }, { status: 500 }));
  }
}

export const OPTIONS = agentOptions;
