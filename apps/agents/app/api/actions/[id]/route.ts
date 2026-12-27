import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { action } from "@/db/schema";
import { currentWorkspaceId, NotAuthenticatedError, NoWorkspaceError } from "@/lib/auth/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * Enable or disable. The only in-place edit the dashboard offers.
 *
 * Turning an action off has to be immediate and obvious — it is the lever you
 * reach for when something is firing when it shouldn't, and burying it inside
 * a full edit form is the wrong shape for that moment.
 */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const workspaceId = await currentWorkspaceId();
    const body = (await request.json()) as { enabled?: string };

    if (body.enabled !== "on" && body.enabled !== "off") {
      return NextResponse.json({ error: "enabled must be on or off" }, { status: 400 });
    }

    const updated = await withWorkspace(workspaceId, (tx) =>
      tx
        .update(action)
        .set({ enabled: body.enabled as "on" | "off" })
        .where(eq(action.id, id))
        .returning({ id: action.id, enabled: action.enabled }),
    );
    // RLS already scopes the update, so no rows means "not yours or not there".
    if (!updated.length) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ action: updated[0] });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const workspaceId = await currentWorkspaceId();

    const deleted = await withWorkspace(workspaceId, (tx) =>
      tx.delete(action).where(eq(action.id, id)).returning({ id: action.id }),
    );
    if (!deleted.length) return NextResponse.json({ error: "Not found" }, { status: 404 });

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
  console.error("[api/actions]", err);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}
