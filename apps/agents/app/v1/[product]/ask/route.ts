import { NextResponse } from "next/server";
import { ask } from "@/lib/answer/pipeline";
import {
  createConversation,
  loadHistory,
  recordTurn,
  reopenIfResolved,
} from "@/lib/conversation/store";
import { recordGap } from "@/lib/analyze/gaps";
import { identify, resolveWorkspace, withinQuota, QUOTA } from "@/lib/agents/caller";
import { agentCors, agentOptions } from "@/lib/agents/cors";

/**
 * The agent endpoint. No install, no account, no human.
 *
 * Shaped entirely by what the discovery experiment measured:
 *
 *   - Anonymous works. An agent that just hit a 400 and read a header has no
 *     credential, and requiring one is how you get 443 guessed transfers
 *     instead of one question.
 *   - `status` is the whole contract. It tells the caller when to stop. No
 *     "was this helpful?" — that is token waste and a loop risk.
 *   - Citations are load-bearing. Agents verify before trusting; an answer
 *     without sources gets re-derived from scratch.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_QUESTION_CHARS = 4000;

type Params = { params: Promise<{ product: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const { product } = await params;
    const workspaceId = await resolveWorkspace(product);
    if (!workspaceId) {
      return agentCors(NextResponse.json({ error: "Unknown product" }, { status: 404 }));
    }

    const caller = await identify(request, workspaceId);
    const quota = await withinQuota(caller, "ask");
    if (!quota.ok) {
      /**
       * Tell the caller how to get a bigger allowance.
       *
       * An agent that hits a wall with no stated way past it goes back to
       * guessing, which is the failure this product exists to prevent.
       */
      return agentCors(
        NextResponse.json(
          {
            error: "Rate limit exceeded",
            scope: quota.scope,
            retry_after_s: quota.retryAfterSec,
            ...(caller.tier === "anonymous"
              ? { hint: "Send an API key as a bearer token for a higher limit." }
              : {}),
          },
          { status: 429, headers: { "Retry-After": String(quota.retryAfterSec) } },
        ),
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      question?: string;
      context?: string;
      conversation_id?: string;
    };

    const question = (body.question ?? "").trim();
    if (!question) {
      return agentCors(
        NextResponse.json({ error: "A question is required" }, { status: 400 }),
      );
    }
    if (question.length > MAX_QUESTION_CHARS) {
      return agentCors(
        NextResponse.json(
          { error: `Question must be under ${MAX_QUESTION_CHARS} characters` },
          { status: 400 },
        ),
      );
    }

    const conversationId =
      body.conversation_id ??
      (await createConversation(workspaceId, "agent_http", caller.keyId ?? caller.subject));

    const history = body.conversation_id
      ? await loadHistory(workspaceId, conversationId)
      : [];
    if (history.length) await reopenIfResolved(workspaceId, conversationId);

    /**
     * `context` is the agent's own framing — the error it hit, the version it
     * is on. Appended rather than merged into the question so retrieval still
     * embeds the question itself, and so it is visible as caller-supplied text
     * in the transcript rather than indistinguishable from what we asked.
     */
    const enriched = body.context?.trim()
      ? `${question}\n\nCaller context: ${body.context.trim().slice(0, 2000)}`
      : question;

    /**
     * No actions for agent callers yet.
     *
     * An agent presents no end-user identity, so under the P5 rule it would
     * see only anonymous-safe actions anyway. Passing none makes that explicit
     * rather than incidental.
     */
    const answer = await ask(workspaceId, enriched, { history });
    await recordTurn(workspaceId, conversationId, question, answer);

    // An unknown is the signal P7 clusters on. Recorded here rather than
    // inside the pipeline so the eval harness does not pollute the feed.
    if (answer.status === "unknown") {
      await recordGap(workspaceId, {
        kind: "unknown",
        text: question,
        channel: "agent_http",
        conversationId,
        hits: answer.hits,
      });
    }

    return agentCors(
      NextResponse.json({
        conversation_id: conversationId,
        status: answer.status,
        answer: answer.answer,
        sources: answer.citations.map((c) => ({ url: c.url, section: c.heading })),
        /**
         * Only on an unknown, and only the URL — an agent that cannot be
         * helped should be told exactly where to go next, and anything more
         * is noise it has to parse.
         */
        ...(answer.status === "unknown"
          ? { ticket_url: new URL(`/v1/${product}/ticket`, request.url).toString() }
          : {}),
        quota: { tier: caller.tier, limit: QUOTA[caller.tier].ask, window: "1h" },
      }),
    );
  } catch (err) {
    console.error("[v1/ask]", err);
    return agentCors(NextResponse.json({ error: "Something went wrong" }, { status: 500 }));
  }
}

export const OPTIONS = agentOptions;
