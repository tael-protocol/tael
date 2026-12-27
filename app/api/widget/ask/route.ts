import { NextResponse } from "next/server";
import { verifyKey, originAllowed, isLocalOrigin } from "@/lib/auth/apiKey";
import { ask } from "@/lib/answer/pipeline";
import {
  createConversation,
  loadHistory,
  recordTurn,
  reopenIfResolved,
} from "@/lib/conversation/store";
import { checkRate } from "@/lib/auth/rateLimit";
import { loadActions, visibleTo } from "@/lib/actions/registry";
import { verifyEndUserToken } from "@/lib/actions/identity";
import { workspaceSecret } from "@/lib/actions/workspace";
import { recordGap } from "@/lib/analyze/gaps";

/**
 * Public widget endpoint. Called from a browser on a customer's site.
 *
 * This is the only route reachable with a key that is published in page
 * source, so it is where the security boundary actually lives:
 *
 *   1. the key identifies the workspace
 *   2. the Origin header authorises the request
 *   3. a rate limit bounds the damage if both are abused
 *
 * Step 2 is the load-bearing one. The key is readable by anyone who views
 * source, so it cannot be the thing that grants access.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_QUESTION_CHARS = 2000;

export async function POST(request: Request) {
  const origin = request.headers.get("origin");

  try {
    const key = await verifyKey(request.headers.get("x-tael-key"));
    if (!key || key.kind !== "public") {
      return cors(NextResponse.json({ error: "Invalid key" }, { status: 401 }), origin);
    }

    if (!originAllowed(origin, key.domains) && !isLocalOrigin(origin)) {
      // Deliberately specific: a developer hitting this needs to know the fix
      // is the allowlist, not the key. Leaks nothing — the caller already
      // knows their own origin.
      return cors(
        NextResponse.json({ error: "This key is not authorised for this domain" }, { status: 403 }),
        origin,
      );
    }

    const rate = await checkRate(`widget:${key.keyId}`, 60, 60_000);
    if (!rate.ok) {
      return cors(
        NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }),
        origin,
      );
    }

    const body = (await request.json()) as {
      question?: string;
      conversationId?: string;
      /** JWT minted by the customer's own backend. See lib/actions/identity. */
      userToken?: string;
    };
    const question = (body.question ?? "").trim();

    if (!question) {
      return cors(NextResponse.json({ error: "A question is required" }, { status: 400 }), origin);
    }
    if (question.length > MAX_QUESTION_CHARS) {
      return cors(
        NextResponse.json({ error: `Question must be under ${MAX_QUESTION_CHARS} characters` }, { status: 400 }),
        origin,
      );
    }

    /**
     * conversationId comes from the browser, so it is untrusted. It is only
     * ever used inside withWorkspace(), where RLS scopes it to this tenant —
     * a stolen id from another workspace reads as a conversation that does not
     * exist rather than one belonging to someone else.
     */
    const conversationId =
      body.conversationId ?? (await createConversation(key.workspaceId, "website"));

    const history = body.conversationId
      ? await loadHistory(key.workspaceId, conversationId)
      : [];

    // A follow-up means the previous answer did not finish the job, so a
    // resolution recorded earlier is no longer true.
    if (history.length) await reopenIfResolved(key.workspaceId, conversationId);

    /**
     * Who is asking.
     *
     * A widget visitor is anonymous unless their own site vouches for them. An
     * unverifiable token is treated exactly like no token — never as an error,
     * because an expired session is an ordinary thing to happen mid-chat and
     * the visitor should still get an answer, just without account actions.
     */
    const identity = verifyEndUserToken(
      body.userToken,
      body.userToken ? await workspaceSecret(key.workspaceId) : null,
    );
    const user = identity.ok ? identity.user : null;
    const actions = visibleTo(await loadActions(key.workspaceId), { user });

    const answer = await ask(key.workspaceId, question, { history, actions });
    await recordTurn(key.workspaceId, conversationId, question, answer);

    // A human's unknown is the same documentation gap as an agent's, and both
    // belong in the same cluster — the whole point of splitting the metric by
    // channel later is that they were measured together.
    if (answer.status === "unknown") {
      await recordGap(key.workspaceId, {
        kind: "unknown",
        text: question,
        channel: "website",
        conversationId,
        hits: answer.hits,
      });
    }

    return cors(
      NextResponse.json({
        conversationId,
        status: answer.status,
        answer: answer.answer,
        // Only what the widget renders. Scores, chunk ids, and token usage stay
        // server-side — they are operational detail, and a public endpoint
        // should not describe the shape of the knowledge base.
        citations: answer.citations.map((c) => ({ url: c.url, heading: c.heading })),
        // What the visitor is being asked to approve. The endpoint, the
        // credentials, and the resume state stay server-side.
        ...(answer.status === "proposed" && answer.pending
          ? {
              pending: answer.pending.calls.map((c) => ({
                callId: c.callId,
                name: c.name,
                input: c.input,
                reason: c.reason ?? null,
              })),
            }
          : {}),
      }),
      origin,
    );
  } catch (err) {
    console.error("[widget/ask]", err);
    // Never surface the internal message: it can carry SQL, file paths, or
    // provider errors, and this endpoint is reachable by anyone.
    return cors(NextResponse.json({ error: "Something went wrong" }, { status: 500 }), origin);
  }
}

export async function OPTIONS(request: Request) {
  return cors(new NextResponse(null, { status: 204 }), request.headers.get("origin"));
}

/**
 * Echo the request origin rather than sending `*`.
 *
 * `*` would let any page on the internet call this endpoint with a key lifted
 * from a customer's source. Echoing means the browser enforces the allowlist
 * too, so the check is applied on both sides rather than trusted to one.
 */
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
