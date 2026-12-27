import { NextResponse } from "next/server";
import { verifyKey, originAllowed, isLocalOrigin } from "@/lib/auth/apiKey";
import { resume } from "@/lib/answer/pipeline";
import { loadPendingProposal, recordResumption } from "@/lib/conversation/store";
import { checkRate } from "@/lib/auth/rateLimit";
import { loadActions, visibleTo } from "@/lib/actions/registry";
import { verifyEndUserToken } from "@/lib/actions/identity";
import { workspaceSecret } from "@/lib/actions/workspace";

/**
 * The second half of the confirmation boundary.
 *
 * Deliberately its own endpoint rather than another message on /ask. An
 * approval is not a chat turn — an agent caller needs a `proposed` → `confirmed`
 * exchange it can branch on programmatically, and a human clicking Approve
 * should not be able to express consent by typing "yes" into a text box where
 * the model gets to interpret it.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");

  try {
    const key = await verifyKey(request.headers.get("x-tael-key"));
    if (!key || key.kind !== "public") {
      return cors(NextResponse.json({ error: "Invalid key" }, { status: 401 }), origin);
    }

    if (!originAllowed(origin, key.domains) && !isLocalOrigin(origin)) {
      return cors(
        NextResponse.json({ error: "This key is not authorised for this domain" }, { status: 403 }),
        origin,
      );
    }

    const rate = await checkRate(`approve:${key.keyId}`, 30, 60_000);
    if (!rate.ok) {
      return cors(
        NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }),
        origin,
      );
    }

    const body = (await request.json()) as {
      conversationId?: string;
      callId?: string;
      approved?: boolean;
      userToken?: string;
    };

    if (!body.conversationId || !body.callId || typeof body.approved !== "boolean") {
      return cors(
        NextResponse.json({ error: "conversationId, callId, and approved are required" }, { status: 400 }),
        origin,
      );
    }

    const pending = await loadPendingProposal(key.workspaceId, body.conversationId);
    if (!pending) {
      /**
       * Nothing is waiting — the proposal was already answered, superseded, or
       * never existed. 409 rather than 404 so a double-click reads as "already
       * handled" instead of "that conversation is gone".
       */
      return cors(
        NextResponse.json({ error: "No action is waiting for approval" }, { status: 409 }),
        origin,
      );
    }

    /**
     * The callId must match what is actually pending.
     *
     * Without this, a client could approve an old, cheap action and have a
     * newer, expensive one execute — the approval has to name the thing it is
     * approving.
     */
    if (!pending.calls.some((c) => c.callId === body.callId)) {
      return cors(
        NextResponse.json({ error: "That is not the action waiting for approval" }, { status: 409 }),
        origin,
      );
    }

    /**
     * Identity is re-established, not carried over from the proposing turn.
     *
     * The approval is a fresh request and may arrive minutes later. If the
     * visitor's session expired in between, the action must not run on the
     * strength of who they used to be.
     */
    const identity = verifyEndUserToken(
      body.userToken,
      body.userToken ? await workspaceSecret(key.workspaceId) : null,
    );
    const actions = visibleTo(await loadActions(key.workspaceId), {
      user: identity.ok ? identity.user : null,
    });

    const answer = await resume(pending.resume, actions, body.approved);
    await recordResumption(key.workspaceId, body.conversationId, body.approved, answer);

    return cors(
      NextResponse.json({
        conversationId: body.conversationId,
        status: answer.status,
        answer: answer.answer,
        citations: answer.citations.map((c) => ({ url: c.url, heading: c.heading })),
      }),
      origin,
    );
  } catch (err) {
    console.error("[widget/approve]", err);
    return cors(NextResponse.json({ error: "Something went wrong" }, { status: 500 }), origin);
  }
}

export async function OPTIONS(request: Request) {
  return cors(new NextResponse(null, { status: 204 }), request.headers.get("origin"));
}

function cors(response: NextResponse, origin: string | null): NextResponse {
  if (origin) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Vary", "Origin");
  }
  response.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type, X-Tael-Key");
  response.headers.set("Access-Control-Max-Age", "86400");
  return response;
}
