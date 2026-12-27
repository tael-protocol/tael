import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { action } from "@/db/schema";
import { currentWorkspaceId, NotAuthenticatedError, NoWorkspaceError } from "@/lib/auth/workspace";
import { parseDefinition } from "@/lib/actions/definition";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Actions a workspace has registered.
 *
 * `authSecret` is never in a response. It is the customer's own API credential
 * and the dashboard has no reason to display it — showing it would put a live
 * key in a browser tab, a screenshot, and a support ticket.
 */
const PUBLIC_COLUMNS = {
  id: action.id,
  name: action.name,
  description: action.description,
  inputSchema: action.inputSchema,
  endpoint: action.endpoint,
  method: action.method,
  authKind: action.authKind,
  authHeader: action.authHeader,
  confirm: action.confirm,
  thresholdField: action.thresholdField,
  thresholdValue: action.thresholdValue,
  audience: action.audience,
  enabled: action.enabled,
  createdAt: action.createdAt,
};

export async function GET() {
  try {
    const workspaceId = await currentWorkspaceId();
    const rows = await withWorkspace(workspaceId, (tx) =>
      tx.select(PUBLIC_COLUMNS).from(action).orderBy(desc(action.createdAt)),
    );
    return NextResponse.json({ actions: rows });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(request: Request) {
  try {
    const workspaceId = await currentWorkspaceId();
    const body = (await request.json()) as Record<string, unknown>;

    const parsed = parseDefinition(body);
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const [created] = await withWorkspace(workspaceId, (tx) =>
      tx.insert(action).values({ workspaceId, ...parsed.value }).returning(PUBLIC_COLUMNS),
    );

    return NextResponse.json({ action: created }, { status: 201 });
  } catch (err) {
    // A duplicate name is the user's mistake, not a server fault, and the tool
    // name must be unique because it is what the model calls.
    if (err instanceof Error && "cause" in err && (err.cause as { code?: string })?.code === "23505") {
      return NextResponse.json({ error: "An action with that name already exists" }, { status: 409 });
    }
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
