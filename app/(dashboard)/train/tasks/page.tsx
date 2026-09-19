import type { Metadata } from "next";
import WorkspacePane from "@/components/site/WorkspacePane";

export const metadata: Metadata = {
  title: "Tasks — Tael Agents",
};

export default function TasksPage() {
  return <WorkspacePane title="Tasks" chat />;
}
