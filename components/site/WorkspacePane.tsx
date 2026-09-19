import { ChatDock } from "@/components/site/AgentHarness";

type WorkspacePaneProps = {
  title?: string;
  chat?: boolean;
};

export default function WorkspacePane({ title, chat = false }: WorkspacePaneProps) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2.5">
      <div className="flex min-h-0 flex-1 gap-2.5">
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-line bg-page">
          {title ? (
            <div className="flex h-11 shrink-0 items-center border-b border-line px-3">
              <span className="text-[12.5px] font-medium text-ink">{title}</span>
            </div>
          ) : null}
        </section>
        {chat ? <ChatDock /> : null}
      </div>
    </div>
  );
}
