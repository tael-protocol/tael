"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { ChatDock } from "@/components/site/AgentHarness";

type TrainChatContextValue = {
  open: boolean;
  toggle: () => void;
};

const TrainChatContext = createContext<TrainChatContextValue | null>(null);

export function useTrainChat(): TrainChatContextValue | null {
  return useContext(TrainChatContext);
}

export default function TrainWorkspace({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const toggle = useCallback(() => {
    setOpen((current) => !current);
  }, []);
  const value = useMemo(() => ({ open, toggle }), [open, toggle]);

  return (
    <TrainChatContext.Provider value={value}>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex min-h-0 flex-1 gap-2.5">
          {children}
          <ChatDock open={open} />
        </div>
      </div>
    </TrainChatContext.Provider>
  );
}
