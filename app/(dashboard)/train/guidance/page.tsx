import type { Metadata } from "next";
import WorkspacePane from "@/components/site/WorkspacePane";

export const metadata: Metadata = {
  title: "Guidance — Tael Agents",
};

export default function GuidancePage() {
  return <WorkspacePane title="Guidance" chat />;
}
