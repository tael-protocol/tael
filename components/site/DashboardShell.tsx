"use client";

import { Suspense, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "@/lib/auth/client";
import SidebarNav from "@/components/primitives/SidebarNav";
import { AgentChatProvider } from "@/components/site/AgentHarness";

const NESTED_SECTIONS = ["train", "deploy"] as const;

function navFromPath(pathname: string): string {
  if (pathname === "/") return "home";
  if (pathname === "/test") return "test";
  for (const section of NESTED_SECTIONS) {
    const prefix = `/${section}/`;
    if (pathname.startsWith(prefix)) {
      return `${section}-${pathname.slice(prefix.length)}`;
    }
  }
  if (pathname.startsWith("/inbox")) return "inbox";
  return "chats";
}

function hrefForNav(key: string): string | null {
  if (key === "test") return "/test";
  if (key === "inbox") return "/inbox";
  for (const section of NESTED_SECTIONS) {
    const prefix = `${section}-`;
    if (key.startsWith(prefix)) return `/${section}/${key.slice(prefix.length)}`;
  }
  if (key === "home" || key === "chats") return "/";
  return null;
}

export default function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <Suspense fallback={null}>
      <AgentChatProvider>
        <main className="flex h-[100dvh] gap-0 bg-canvas p-2.5 text-ink lg:pl-0">
          <SidebarNav
            fill
            className="hidden lg:flex"
            activeNav={navFromPath(pathname)}
            onNavigate={(key) => {
              const href = hrefForNav(key);
              if (href) router.push(href);
            }}
            onNewChat={() => {
              window.dispatchEvent(new Event("tael-new-chat"));
            }}
            onPick={(id, label, prompt) => {
              window.dispatchEvent(new CustomEvent("tael-pick-recent", { detail: { id, label, prompt } }));
            }}
            footerLabel="Gallery"
            onFooterClick={() => router.push("/gallery")}
            onSignOut={async () => {
              await signOut();
              // replace, not push — the dashboard must not be reachable with
              // the back button once the session is gone.
              router.replace("/sign-in");
              // refresh() so the server layout re-evaluates the absent session
              // instead of serving a cached authenticated render.
              router.refresh();
            }}
          />
          {children}
        </main>
      </AgentChatProvider>
    </Suspense>
  );
}
