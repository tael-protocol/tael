import type { Metadata } from "next";
import WorkspacePane from "@/components/site/WorkspacePane";
import SuggestionsFeed from "@/components/site/SuggestionsFeed";

export const metadata: Metadata = {
  title: "Suggestions — Tael Agents",
};

export default function SuggestionsPage() {
  return (
    <WorkspacePane title="Suggestions">
      <SuggestionsFeed />
    </WorkspacePane>
  );
}
