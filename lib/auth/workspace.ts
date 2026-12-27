import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { withoutTenantScope } from "@/db/client";
import { member, workspace } from "@/db/schema";
import { auth } from "./auth";

/**
 * Resolve the workspace for the current request, from the signed-in user.
 *
 * This replaces the development stand-in that read a slug from an environment
 * variable and ignored who was asking. Everything downstream already goes
 * through withWorkspace() with RLS underneath, so swapping the body of this
 * function was the entire change — no call site moved.
 *
 * Auth identity and tenancy are separate tables joined by email: better-auth
 * owns `user`, we own `member`. A user with no member row has an account but
 * no workspace, which is a real state (invited, not yet provisioned) and is
 * reported as such rather than silently falling back to some default.
 */

export class NotAuthenticatedError extends Error {
  constructor() {
    super("Not signed in");
    this.name = "NotAuthenticatedError";
  }
}

export class NoWorkspaceError extends Error {
  constructor(email: string) {
    super(`${email} is signed in but belongs to no workspace`);
    this.name = "NoWorkspaceError";
  }
}

export type CurrentUser = {
  userId: string;
  email: string;
  workspaceId: string;
  role: "owner" | "admin" | "agent";
};

export async function currentUser(): Promise<CurrentUser> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email) throw new NotAuthenticatedError();

  const email = session.user.email.toLowerCase();

  // Unscoped by necessity — this query is what determines the scope.
  const rows = await withoutTenantScope((db) =>
    db
      .select({ workspaceId: member.workspaceId, role: member.role })
      .from(member)
      .where(eq(member.email, email))
      .limit(1),
  );

  const row = rows[0];
  if (!row) throw new NoWorkspaceError(email);

  return {
    userId: session.user.id,
    email,
    workspaceId: row.workspaceId,
    role: row.role as CurrentUser["role"],
  };
}

/** Most call sites only need the id. */
export async function currentWorkspaceId(): Promise<string> {
  return (await currentUser()).workspaceId;
}

/**
 * Provision a user into a workspace.
 *
 * Separate from sign-up on purpose: an account and a workspace membership are
 * different facts, and conflating them is how someone ends up silently joined
 * to the wrong tenant.
 */
export async function addMember(
  workspaceId: string,
  email: string,
  role: CurrentUser["role"] = "agent",
): Promise<void> {
  await withoutTenantScope(async (db) => {
    const [ws] = await db.select().from(workspace).where(eq(workspace.id, workspaceId)).limit(1);
    if (!ws) throw new Error(`workspace ${workspaceId} not found`);

    await db
      .insert(member)
      .values({ workspaceId, email: email.toLowerCase(), role })
      .onConflictDoNothing();
  });
}
