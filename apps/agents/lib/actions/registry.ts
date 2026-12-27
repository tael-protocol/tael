import { eq, and } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { action, type Action } from "@/db/schema";
import { normaliseSchema } from "./execute";
import type { EndUser } from "./identity";

/**
 * Which actions a given caller is allowed to see, and what they look like to
 * the model.
 *
 * The gate is here rather than at execution time on purpose: an action the
 * caller may not run should not be in the tool list at all. Offering it and
 * refusing afterwards teaches the model to keep trying, and tells an anonymous
 * visitor that a `refund_order` endpoint exists.
 */

export type Caller = {
  /** Null when we could not verify who this is. */
  user: EndUser | null;
};

export async function loadActions(workspaceId: string): Promise<Action[]> {
  return withWorkspace(workspaceId, (tx) =>
    tx
      .select()
      .from(action)
      .where(and(eq(action.workspaceId, workspaceId), eq(action.enabled, "on"))),
  );
}

/**
 * Anonymous callers get the anonymous-safe actions and nothing else.
 *
 * This is the "correctly refused for an unauthenticated caller" half of the
 * phase, and it is a filter rather than a check so there is no path that
 * forgets to apply it.
 */
export function visibleTo(actions: Action[], caller: Caller): Action[] {
  if (caller.user) return actions;
  return actions.filter((a) => a.audience === "anonymous");
}

/**
 * Translate to the Anthropic tool shape.
 *
 * `description` is passed through verbatim because it is a prompt — the
 * customer wrote it to tell the model when to fire, and editorialising here
 * would change behaviour they tuned.
 */
export function toTools(actions: Action[]) {
  return actions.map((a) => ({
    name: a.name,
    description: a.description,
    input_schema: normaliseSchema(a.inputSchema),
  }));
}
