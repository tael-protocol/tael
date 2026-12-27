import { NextResponse } from "next/server";
import { getMetrics } from "@/lib/analyze/metrics";
import { currentWorkspaceId, NotAuthenticatedError, NoWorkspaceError } from "@/lib/auth/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const workspaceId = await currentWorkspaceId();
    const days = Number(new URL(request.url).searchParams.get("days") ?? 30);
    return NextResponse.json(await getMetrics(workspaceId, Number.isFinite(days) ? days : 30));
  } catch (err) {
    if (err instanceof NotAuthenticatedError) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    if (err instanceof NoWorkspaceError) {
      return NextResponse.json({ error: "Your account is not in a workspace yet" }, { status: 403 });
    }
    console.error("[api/metrics]", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
