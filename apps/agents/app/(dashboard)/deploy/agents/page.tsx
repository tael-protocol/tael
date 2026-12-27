import type { Metadata } from "next";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import WorkspacePane from "@/components/site/WorkspacePane";
import AgentSetup from "@/components/site/AgentSetup";
import { withWorkspace } from "@/db/client";
import { workspace } from "@/db/schema";
import { currentWorkspaceId } from "@/lib/auth/workspace";

export const metadata: Metadata = {
  title: "Agents — Tael Agents",
};

export const dynamic = "force-dynamic";

export default async function DeployAgentsPage() {
  const workspaceId = await currentWorkspaceId();
  const [ws] = await withWorkspace(workspaceId, (tx) =>
    tx.select({ slug: workspace.slug }).from(workspace).where(eq(workspace.id, workspaceId)),
  );

  /**
   * The origin is read from the request rather than an env var, so the
   * snippets a customer copies always point at the host they are looking at.
   * A hardcoded base URL is how people end up pasting a localhost endpoint
   * into production.
   */
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3004";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");

  return (
    <WorkspacePane title="Agents">
      <AgentSetup slug={ws.slug} origin={`${proto}://${host}`} />
    </WorkspacePane>
  );
}
