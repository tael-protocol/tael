import { NextResponse } from "next/server";
import { resolveWorkspace, QUOTA } from "@/lib/agents/caller";
import { agentCors, agentOptions } from "@/lib/agents/cors";

/**
 * The descriptor an agent fetches after reading the X-AI-Support header.
 *
 * The customer serves this (or a redirect to it) at
 * `/.well-known/ai-support.json` on their own domain — the only domain an
 * agent knows. A pointer, not a proxy: no DNS work, no certificate to manage.
 *
 * It must **price the call**. An agent decides between asking and guessing on
 * cost and latency. A descriptor that does not say how slow or how limited the
 * endpoint is gets skipped, and the agent goes back to brute force — which is
 * precisely the 443-transfer failure the experiment measured.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ product: string }> };

export async function GET(request: Request, { params }: Params) {
  const { product } = await params;
  const workspaceId = await resolveWorkspace(product);
  if (!workspaceId) {
    return agentCors(NextResponse.json({ error: "Unknown product" }, { status: 404 }));
  }

  const base = new URL(`/v1/${product}`, request.url).toString();

  return agentCors(
    NextResponse.json({
      version: "1",
      product,
      ask: `${base}/ask`,
      ticket: `${base}/ticket`,
      openapi: `${base}/openapi.json`,

      auth: "none",
      auth_optional: "bearer",

      // The price of asking. Measured, not aspirational — see docs/phases/p3.
      latency_p95_ms: 4000,
      rate_limit: `${QUOTA.anonymous.ask}/hour`,
      cost: "free",

      /**
       * Stated plainly because it is the one behaviour that distinguishes this
       * from a search box: an `unknown` means the information does not exist,
       * so rephrasing is wasted effort. An agent that does not know this will
       * retry the same question five ways.
       */
      semantics: {
        status: ["resolved", "unknown", "escalated"],
        unknown_means:
          "Not covered by the documentation. Rephrasing will not help — file a ticket.",
        grounded: true,
        sources_returned: true,
      },
    }),
  );
}

export const OPTIONS = agentOptions;
