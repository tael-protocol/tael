import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { source } from "@/db/schema";
import { currentWorkspaceId, NotAuthenticatedError, NoWorkspaceError } from "@/lib/auth/workspace";
import { enqueueSync } from "@/lib/jobs/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Re-sync. Cheap when nothing changed — unchanged pages cost one hash each. */
export async function POST(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const workspaceId = await currentWorkspaceId();

    const [row] = await withWorkspace(workspaceId, (tx) =>
      tx.select().from(source).where(eq(source.id, id)),
    );
    // RLS already scopes the select, so a missing row means "not yours or not
    // there" — both are a 404 from the caller's point of view.
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await withWorkspace(workspaceId, (tx) =>
      tx.update(source).set({ status: "syncing", error: null }).where(eq(source.id, id)),
    );

    // singletonKey on the source id means an impatient triple-click queues
    // one crawl, not three.
    await enqueueSync({ workspaceId, sourceId: id });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const workspaceId = await currentWorkspaceId();

    // Documents and chunks cascade from the FK — no orphan rows left behind.
    const deleted = await withWorkspace(workspaceId, (tx) =>
      tx.delete(source).where(eq(source.id, id)).returning({ id: source.id }),
    );
    if (!deleted.length) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}

/**
 * Auth failures are 401/403, not 500.
 *
 * "Not signed in" and "signed in but no workspace" are different problems with
 * different fixes — collapsing both into a generic error leaves the dashboard
 * unable to tell the user which one happened.
 */
function fail(err: unknown): NextResponse {
  if (err instanceof NotAuthenticatedError) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  if (err instanceof NoWorkspaceError) {
    return NextResponse.json({ error: "Your account is not in a workspace yet" }, { status: 403 });
  }
  console.error("[api]", err);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}
