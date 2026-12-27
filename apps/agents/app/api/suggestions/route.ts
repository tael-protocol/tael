import { NextResponse } from "next/server";
import { listSuggestions, rebuildClusters } from "@/lib/analyze/cluster";
import { currentWorkspaceId, NotAuthenticatedError, NoWorkspaceError } from "@/lib/auth/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const workspaceId = await currentWorkspaceId();
    return NextResponse.json({ suggestions: await listSuggestions(workspaceId) });
  } catch (err) {
    return fail(err);
  }
}

/**
 * Re-cluster on demand.
 *
 * Triggered by the dashboard rather than on every recorded gap: clustering is
 * a full rebuild, and doing it inline would put embedding maths on the path of
 * a visitor waiting for an answer. A scheduled job replaces this — the
 * interface is the same either way.
 */
export async function POST() {
  try {
    const workspaceId = await currentWorkspaceId();
    const result = await rebuildClusters(workspaceId);
    return NextResponse.json({
      ...result,
      suggestions: await listSuggestions(workspaceId),
    });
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
  console.error("[api/suggestions]", err);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}
