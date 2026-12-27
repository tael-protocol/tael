import { eq } from "drizzle-orm";
import { withoutTenantScope } from "@/db/client";
import { workspace } from "@/db/schema";

/**
 * The workspace's end-user signing secret.
 *
 * Read outside tenant scope because it is needed *before* we know who the
 * caller is — verifying the token is what establishes the identity that the
 * scoped queries then run under. The lookup is by workspace id, which came from
 * the verified API key, so this does not widen what a caller can reach.
 */
export async function workspaceSecret(workspaceId: string): Promise<string | null> {
  const [row] = await withoutTenantScope((db) =>
    db
      .select({ secret: workspace.endUserSecret })
      .from(workspace)
      .where(eq(workspace.id, workspaceId))
      .limit(1),
  );
  return row?.secret ?? null;
}
