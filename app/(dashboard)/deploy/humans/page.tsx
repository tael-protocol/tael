import type { Metadata } from "next";
import WorkspacePane from "@/components/site/WorkspacePane";

export const metadata: Metadata = {
  title: "Humans — Tael Agents",
};

export default function DeployHumansPage() {
  return <WorkspacePane />;
}
