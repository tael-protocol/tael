import type { Metadata } from "next";
import ContentLibrary from "@/components/site/ContentLibrary";
import WorkspacePane from "@/components/site/WorkspacePane";

export const metadata: Metadata = {
  title: "Content — Tael Agents",
};

export default function ContentPage() {
  return (
    <WorkspacePane title="Content">
      <ContentLibrary />
    </WorkspacePane>
  );
}
