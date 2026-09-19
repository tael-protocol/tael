import type { Metadata } from "next";
import WorkspacePane from "@/components/site/WorkspacePane";

export const metadata: Metadata = {
  title: "Agents — Tael Agents",
};

export default function DeployAgentsPage() {
  return <WorkspacePane />;
}
