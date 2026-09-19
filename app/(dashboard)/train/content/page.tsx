import type { Metadata } from "next";
import WorkspacePane from "@/components/site/WorkspacePane";

export const metadata: Metadata = {
  title: "Content — Tael Agents",
};

export default function ContentPage() {
  return <WorkspacePane title="Content" chat />;
}
