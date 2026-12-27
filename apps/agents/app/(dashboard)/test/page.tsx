import type { Metadata } from "next";
import WorkspacePane from "@/components/site/WorkspacePane";

export const metadata: Metadata = {
  title: "Test — Tael Agents",
};

export default function TestPage() {
  return <WorkspacePane />;
}
