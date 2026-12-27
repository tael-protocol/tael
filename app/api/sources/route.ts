import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { source } from "@/db/schema";
import { currentWorkspaceId, NotAuthenticatedError, NoWorkspaceError } from "@/lib/auth/workspace";
import { enqueueSync } from "@/lib/jobs/queue";

/** Crawls run for minutes — never on the edge runtime. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const workspaceId = await currentWorkspaceId();
    const rows = await withWorkspace(workspaceId, (tx) =>
      tx.select().from(source).orderBy(desc(source.createdAt)),
    );
    return NextResponse.json({ sources: rows });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(request: Request) {
  try {
    const workspaceId = await currentWorkspaceId();
    const body = (await request.json()) as { url?: string; label?: string };

    const url = normaliseUrl(body.url ?? "");
    if (!url) {
      return NextResponse.json({ error: "A valid URL is required" }, { status: 400 });
    }

    const [created] = await withWorkspace(workspaceId, (tx) =>
      tx
        .insert(source)
        .values({
          workspaceId,
          kind: "website",
          label: body.label?.trim() || `Website: ${new URL(url).hostname}`,
          config: { url, maxPages: 100 },
          status: "pending",
        })
        .returning(),
    );

    /**
     * Queued, not fired and forgotten.
     *
     * The route returns immediately so the UI can render the row as syncing,
     * and the crawl runs in the worker. The previous shape — `void
     * syncSource(...)` — lost the work on any restart and left the source
     * stuck in `syncing` with nothing to retry it.
     */
    await enqueueSync({ workspaceId, sourceId: created.id });

    return NextResponse.json({ source: created }, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}

function normaliseUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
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
