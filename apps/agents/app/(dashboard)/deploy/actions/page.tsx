import type { Metadata } from "next";
import WorkspacePane from "@/components/site/WorkspacePane";
import ActionsPanel from "@/components/site/ActionsPanel";

export const metadata: Metadata = {
  title: "Actions — Tael Agents",
};

export default function DeployActionsPage() {
  return (
    <WorkspacePane title="Actions">
      <ActionsPanel />
    </WorkspacePane>
  );
}
