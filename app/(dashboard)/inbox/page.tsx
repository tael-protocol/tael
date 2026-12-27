import type { Metadata } from "next";
import WorkspacePane from "@/components/site/WorkspacePane";
import Inbox from "@/components/site/Inbox";

export const metadata: Metadata = {
  title: "Inbox — Tael Agents",
};

export default function InboxPage() {
  return (
    <WorkspacePane title="Inbox">
      <Inbox />
    </WorkspacePane>
  );
}
