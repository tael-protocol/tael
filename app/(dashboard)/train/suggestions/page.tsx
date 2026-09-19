import type { Metadata } from "next";
import WorkspacePane from "@/components/site/WorkspacePane";

export const metadata: Metadata = {
  title: "Suggestions — Tael Agents",
};

export default function SuggestionsPage() {
  return <WorkspacePane title="Suggestions" chat />;
}
