"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/atoms/Button";
import { useTrainChat } from "@/components/site/TrainWorkspace";

type WorkspacePaneProps = {
  title?: string;
  children?: ReactNode;
};

export default function WorkspacePane({ title, children }: WorkspacePaneProps) {
  const trainChat = useTrainChat();

  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-line bg-page">
      {title ? (
        <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-line px-3">
          <span className="text-[12.5px] font-medium text-ink">{title}</span>
          {trainChat ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="hidden border border-line-strong shadow-none lg:inline-flex"
              aria-pressed={trainChat.open}
              onClick={trainChat.toggle}
            >
              Test
            </Button>
          ) : null}
        </div>
      ) : null}
      {children ? <div className="min-h-0 flex-1 overflow-y-auto">{children}</div> : null}
    </section>
  );
}
