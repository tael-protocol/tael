"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Book,
  Check,
  EditPencil,
  Flask,
  Home,
  MailIn,
  LogOut,
  NavArrowDown,
  NavArrowRight,
  Plus,
  Rocket,
  Search,
  Settings,
  SidebarCollapse,
  Sparks,
  UserPlus,
  Xmark,
} from "iconoir-react";
import GlideMenu from "@/components/primitives/GlideMenu";

/* ─────────────────────────────────────────────────────────
 * SIDEBAR NAV
 * Shared by the design-system preview and the harness shell:
 * compact workspace switcher, primary navigation, searchable
 * chat history, and a collapse that preserves icon alignment.
 * ───────────────────────────────────────────────────────── */

const WORKSPACE = { key: "tael", name: "Tael", monogram: "T" };

const NAV_ITEMS = [
  { key: "home", label: "Home", icon: <Home width={18} height={18} strokeWidth={1.7} /> },
  { key: "invite", label: "Invite users", icon: <UserPlus width={18} height={18} strokeWidth={1.7} />, count: "3/10" },
];

type RailChild = { key: string; label: string };

const TRAIN_ITEMS: RailChild[] = [
  { key: "train-content", label: "Content" },
  { key: "train-guidance", label: "Guidance" },
  { key: "train-tasks", label: "Tasks" },
  { key: "train-suggestions", label: "Suggestions" },
];

const DEPLOY_ITEMS: RailChild[] = [
  { key: "deploy-humans", label: "Humans" },
  { key: "deploy-agents", label: "Agents" },
  { key: "deploy-actions", label: "Actions" },
];

function isChildNav(items: readonly RailChild[], nav: string) {
  return items.some((item) => item.key === nav);
}

export type SidebarRecent = {
  id: string;
  label: string;
  prompt?: string;
};

const DEFAULT_RECENTS: SidebarRecent[] = [
  { id: "suppliers", label: "Supplier records" },
  { id: "todos", label: "Urgent to-dos this morning" },
  { id: "flavor", label: "Flavor page ticket" },
  { id: "workload", label: "Workload summary" },
  { id: "offboarding", label: "Off-board a supplier" },
  { id: "restock", label: "Batch restock function" },
  { id: "edits", label: "Propose flavor edits" },
  { id: "subway", label: "Subway surfing" },
];

type SidebarNavProps = {
  activeTitle?: string | null;
  className?: string;
  fill?: boolean;
  onNewChat?: () => void;
  onPick?: (id: string, label: string, prompt?: string) => void;
  /** controlled primary-nav selection (e.g. "home" | "invite") */
  activeNav?: string;
  onNavigate?: (key: string) => void;
  /** footer call-to-action — defaults to the demo "Upgrade" button */
  footerLabel?: string;
  /** Wired by DashboardShell; the menu row is inert without it. */
  onSignOut?: () => void;
  footerIcon?: ReactNode;
  onFooterClick?: () => void;
  recents?: SidebarRecent[];
  variant?: string;
};

const SIDEBAR_MOTION = {
  expandedWidth: 224,
  collapsedWidth: 52,
  duration: 280,
  copyDuration: 180,
  copyOffset: 8,
  easing: "cubic-bezier(0.16, 1, 0.3, 1)",
};

/* ─────────────────────────────────────────────────────────
 * CHAT SEARCH STORYBOARD
 *
 *   0ms   search is triggered; Chats label begins fading
 *   0ms   field grows right → left from the search control
 * 180ms   field fills the row; cursor is focused and ready
 * ───────────────────────────────────────────────────────── */
const CHAT_SEARCH_MOTION = {
  duration: 180,
  closedWidth: 28,
  easing: "cubic-bezier(0.16, 1, 0.3, 1)",
};

function GlideGroup({ children }: { children: ReactNode }) {
  return (
    <GlideMenu
      rowSelector="[data-row]"
      highlightClassName="sidebar-glide-highlight rounded-[7px] bg-hover-2"
      className="group/glide flex flex-col gap-px"
    >
      {children}
    </GlideMenu>
  );
}

function RailButton({
  icon,
  label,
  active = false,
  count,
  trailing,
  expanded,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active?: boolean;
  count?: string;
  trailing?: ReactNode;
  expanded?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      data-row
      type="button"
      aria-expanded={expanded}
      onClick={onClick}
      className={`sidebar-row relative z-10 mx-2 flex h-8 items-center rounded-[8px] px-2 text-left
        transition-[width,background-color,color,transform] duration-150 active:scale-[0.98]
        ${active ? "bg-hover-2 group-hover/glide:bg-transparent" : ""}`}
    >
      <span className={`flex size-5 shrink-0 items-center justify-center ${active ? "text-ink" : "text-ink-2"}`}>
        {icon}
      </span>
      <span className={`sidebar-copy ml-1.5 min-w-0 flex-1 truncate text-[14px] font-medium ${active ? "text-ink" : "text-ink-2"}`}>
        {label}
      </span>
      {count && (
        <span className="sidebar-copy mr-2 shrink-0 text-[12px] font-medium tabular-nums text-ink-3">
          {count}
        </span>
      )}
      {trailing}
    </button>
  );
}

const RAIL_CHILD_ROW = 40;

function RailAccordion({
  icon,
  label,
  items,
  expanded,
  active,
  currentNav,
  collapsed,
  onToggle,
  onSelect,
}: {
  icon: ReactNode;
  label: string;
  items: readonly RailChild[];
  expanded: boolean;
  active: boolean;
  currentNav: string;
  collapsed: boolean;
  onToggle: () => void;
  onSelect: (key: string) => void;
}) {
  const open = !collapsed && expanded;
  const maxHeight = items.length * RAIL_CHILD_ROW;

  return (
    <>
      <RailButton
        icon={icon}
        label={label}
        active={active}
        expanded={open}
        onClick={onToggle}
        trailing={
          <span
            className={`sidebar-copy flex size-5 shrink-0 items-center justify-center text-ink-3 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              open ? "rotate-90" : ""
            }`}
          >
            <NavArrowRight width={14} height={14} strokeWidth={1.8} />
          </span>
        }
      />
      <div
        className={`overflow-hidden transition-[max-height] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          open ? "" : "pointer-events-none"
        }`}
        style={{ maxHeight: open ? maxHeight : 0 }}
        aria-hidden={!open}
      >
        <div className="flex flex-col gap-px pb-0.5">
          {items.map((item) => {
            const itemActive = currentNav === item.key;
            return (
              <button
                key={item.key}
                data-row
                type="button"
                tabIndex={open ? 0 : -1}
                onClick={() => onSelect(item.key)}
                className={`sidebar-row relative z-10 mx-2 flex h-8 items-center rounded-[8px] pr-2 pl-[34px] text-left
                  transition-[width,background-color,color,transform] duration-150 active:scale-[0.98]
                  ${itemActive ? "bg-hover-2 group-hover/glide:bg-transparent" : ""}`}
              >
                <span className={`sidebar-copy min-w-0 flex-1 truncate text-[14px] font-medium ${itemActive ? "text-ink" : "text-ink-2"}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

function WorkspaceMenu({
  onSignOut,
  position,
  onClose,
}: {
  onSignOut?: () => void;
  position: { top: number; left: number };
  onClose: () => void;
}) {
  return createPortal(
    <div
      data-workspace-menu
      className="fixed z-50 w-64 rounded-[14px] bg-surface p-1.5 shadow-overlay"
      style={{
        top: position.top,
        left: position.left,
        animation: "pop-in 180ms cubic-bezier(0.23,1,0.32,1) both",
        transformOrigin: "top left",
      }}
    >
      <GlideMenu className="flex flex-col gap-px" highlightClassName="inset-x-0 rounded-[8px] bg-hover-2">
        <button
          data-menu-row
          type="button"
          onClick={onClose}
          className="relative z-10 flex h-10 w-full items-center gap-1.5 rounded-[8px] px-2 text-left"
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-[7px] bg-ink text-[11px] font-semibold text-surface">
            {WORKSPACE.monogram}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink">{WORKSPACE.name}</span>
          <span className="shrink-0 text-ink"><Check width={18} height={18} strokeWidth={1.7} /></span>
        </button>
        <div className="my-1 h-px bg-line" />
        {[
          { label: "New workspace", icon: <Plus width={16} height={16} strokeWidth={1.7} /> },
          { label: "Workspace settings", icon: <Settings width={16} height={16} strokeWidth={1.7} /> },
          { label: "Invite team members", icon: <UserPlus width={16} height={16} strokeWidth={1.7} /> },
        ].map((item) => (
          <button
            key={item.label}
            data-menu-row
            type="button"
            onClick={onClose}
            className="relative z-10 flex h-9 w-full items-center gap-1.5 rounded-[8px] px-2 text-left"
          >
            <span className="flex size-5 shrink-0 items-center justify-center text-ink-2">{item.icon}</span>
            <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{item.label}</span>
          </button>
        ))}
        <div className="my-1 h-px bg-line" />
        <button
          data-menu-row
          type="button"
          onClick={() => {
            onClose();
            onSignOut?.();
          }}
          className="relative z-10 flex h-9 w-full items-center gap-1.5 rounded-[8px] px-2 text-left"
        >
          <span className="flex size-5 shrink-0 items-center justify-center text-ink-2"><LogOut width={16} height={16} strokeWidth={1.7} /></span>
          <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">Sign out</span>
        </button>
      </GlideMenu>
    </div>,
    document.body,
  );
}

export default function SidebarNav({
  activeTitle,
  className = "",
  fill = false,
  onNewChat,
  onPick,
  activeNav,
  onNavigate,
  footerLabel = "Upgrade",
  onSignOut,
  footerIcon,
  onFooterClick,
  recents = DEFAULT_RECENTS,
}: SidebarNavProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [internalNav, setInternalNav] = useState("chats");
  const currentNav = activeNav ?? internalNav;
  const selectNav = (key: string) => {
    setInternalNav(key);
    onNavigate?.(key);
  };
  const [trainExpanded, setTrainExpanded] = useState(() => isChildNav(TRAIN_ITEMS, activeNav ?? "chats"));
  const [deployExpanded, setDeployExpanded] = useState(() => isChildNav(DEPLOY_ITEMS, activeNav ?? "chats"));
  const trainActive = currentNav === "train" || isChildNav(TRAIN_ITEMS, currentNav);
  const deployActive = currentNav === "deploy" || isChildNav(DEPLOY_ITEMS, currentNav);
  const [demoActiveTitle, setDemoActiveTitle] = useState<string | null>(null);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [workspacePosition, setWorkspacePosition] = useState({ top: 0, left: 0 });
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const workspaceButtonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selectedTitle = activeTitle === undefined ? demoActiveTitle : activeTitle;
  const visibleRecents = recents.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    if (!workspaceOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!target.closest("[data-workspace-trigger]") && !target.closest("[data-workspace-menu]")) {
        setWorkspaceOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [workspaceOpen]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  const collapse = () => {
    setCollapsed(true);
    setWorkspaceOpen(false);
    setSearchOpen(false);
    setQuery("");
    setTrainExpanded(false);
    setDeployExpanded(false);
  };

  return (
    <aside
      data-sidebar-collapsed={collapsed}
      aria-label="Workspace navigation"
      className={`relative flex shrink-0 overflow-hidden transition-[width] ${fill ? "h-full" : "h-[600px]"} ${className}`}
      style={{
        width: collapsed ? SIDEBAR_MOTION.collapsedWidth : SIDEBAR_MOTION.expandedWidth,
        transitionDuration: `${SIDEBAR_MOTION.duration}ms`,
        transitionTimingFunction: SIDEBAR_MOTION.easing,
        "--sidebar-copy-duration": `${SIDEBAR_MOTION.copyDuration}ms`,
        "--sidebar-copy-offset": `${SIDEBAR_MOTION.copyOffset}px`,
        "--sidebar-easing": SIDEBAR_MOTION.easing,
      } as CSSProperties}
    >
      <div className="flex min-h-0 w-[224px] shrink-0 flex-col">
        <div className="relative mb-2.5 h-10 shrink-0">
          <button
            ref={workspaceButtonRef}
            data-workspace-trigger
            type="button"
            aria-expanded={workspaceOpen}
            aria-hidden={collapsed}
            tabIndex={collapsed ? -1 : 0}
            onClick={() => {
              if (!workspaceOpen && workspaceButtonRef.current) {
                const rect = workspaceButtonRef.current.getBoundingClientRect();
                setWorkspacePosition({ top: rect.bottom + 6, left: rect.left });
              }
              setWorkspaceOpen((open) => !open);
            }}
            className="sidebar-workspace-control absolute left-2 top-1 flex h-8 w-[164px] items-center rounded-[8px] px-2 text-left transition-[background-color,transform] duration-100 hover:bg-hover-2 active:scale-[0.99]"
          >
            <span className="sidebar-logo flex size-5 shrink-0 items-center justify-center text-ink">
              <Sparks width={18} height={18} strokeWidth={1.7} />
            </span>
            <span className="sidebar-copy ml-1.5 min-w-0 flex-1 truncate text-[14px] font-medium text-ink-2">
              {WORKSPACE.name}
            </span>
            <span className="sidebar-copy ml-1 flex shrink-0 text-ink-3">
              <NavArrowDown width={16} height={16} strokeWidth={1.7} />
            </span>
          </button>

          {workspaceOpen && <WorkspaceMenu position={workspacePosition} onClose={() => setWorkspaceOpen(false)} onSignOut={onSignOut} />}

          <button
            type="button"
            aria-label="Collapse sidebar"
            aria-hidden={collapsed}
            tabIndex={collapsed ? -1 : 0}
            onClick={collapse}
            className="sidebar-collapse-control absolute right-2 top-1 flex size-8 items-center justify-center rounded-[8px] text-ink-3 transition-[opacity,background-color,color] duration-150 hover:bg-hover-2 hover:text-ink"
          >
            <SidebarCollapse width={18} height={18} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            aria-label="Expand sidebar"
            aria-hidden={!collapsed}
            tabIndex={collapsed ? 0 : -1}
            onClick={() => setCollapsed(false)}
            className="sidebar-expand-control absolute left-2 top-0.5 flex size-9 items-center justify-center rounded-[8px] text-ink-3 transition-[opacity,background-color,color] duration-150 hover:bg-hover-2 hover:text-ink"
          >
            <SidebarCollapse width={18} height={18} strokeWidth={1.7} className="rotate-180" />
          </button>
        </div>

        <GlideGroup>
          <RailButton
            icon={<EditPencil width={18} height={18} strokeWidth={1.7} />}
            label="New chat"
            onClick={() => {
              if (activeTitle === undefined) setDemoActiveTitle(null);
              selectNav("chats");
              onNewChat?.();
            }}
          />
          <RailButton
            icon={NAV_ITEMS[0].icon}
            label={NAV_ITEMS[0].label}
            active={currentNav === "home"}
            onClick={() => selectNav("home")}
          />
          <RailAccordion
            icon={<Book width={18} height={18} strokeWidth={1.7} />}
            label="Train"
            items={TRAIN_ITEMS}
            expanded={trainExpanded}
            active={trainActive}
            currentNav={currentNav}
            collapsed={collapsed}
            onToggle={() => setTrainExpanded((open) => !open)}
            onSelect={(key) => {
              setTrainExpanded(true);
              selectNav(key);
            }}
          />
          <RailButton
            icon={<MailIn width={18} height={18} strokeWidth={1.7} />}
            label="Inbox"
            active={currentNav === "inbox"}
            onClick={() => selectNav("inbox")}
          />
          <RailButton
            icon={<Flask width={18} height={18} strokeWidth={1.7} />}
            label="Test"
            active={currentNav === "test"}
            onClick={() => selectNav("test")}
          />
          <RailAccordion
            icon={<Rocket width={18} height={18} strokeWidth={1.7} />}
            label="Deploy"
            items={DEPLOY_ITEMS}
            expanded={deployExpanded}
            active={deployActive}
            currentNav={currentNav}
            collapsed={collapsed}
            onToggle={() => setDeployExpanded((open) => !open)}
            onSelect={(key) => {
              setDeployExpanded(true);
              selectNav(key);
            }}
          />
          {/* <RailButton
            icon={NAV_ITEMS[1].icon}
            label={NAV_ITEMS[1].label}
            count={NAV_ITEMS[1].count}
            active={currentNav === "invite"}
            onClick={() => selectNav("invite")}
          /> */}
        </GlideGroup>

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          <div className="sidebar-copy relative mx-2 mb-1 h-8">
            <div
              aria-hidden={searchOpen}
              className={`absolute inset-0 flex items-center gap-1.5 px-2 text-[12.5px] font-medium text-ink-3 transition-[opacity,transform] ${searchOpen ? "pointer-events-none -translate-x-1 opacity-0" : "translate-x-0 opacity-100"}`}
              style={{ transitionDuration: `${CHAT_SEARCH_MOTION.duration}ms`, transitionTimingFunction: CHAT_SEARCH_MOTION.easing }}
            >
              <NavArrowDown width={16} height={16} strokeWidth={1.7} />
              <span>Chats</span>
            </div>

            <button
              type="button"
              aria-label="Search chats"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen(true)}
              className={`absolute right-0 top-0 z-10 flex size-8 items-center justify-center rounded-[8px] text-ink-3 transition-[opacity,background-color,color,transform] hover:bg-hover-2 hover:text-ink active:scale-[0.96] ${searchOpen ? "pointer-events-none opacity-0" : "opacity-100"}`}
              style={{ transitionDuration: `${CHAT_SEARCH_MOTION.duration}ms` }}
            >
              <Search width={16} height={16} strokeWidth={1.7} />
            </button>

            <div
              className={`absolute right-0 top-0 z-20 flex h-8 items-center overflow-hidden rounded-[8px] bg-field text-ink-3 shadow-hairline transition-[width,opacity] focus-within:text-ink-2 ${searchOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"}`}
              style={{
                width: searchOpen ? "100%" : CHAT_SEARCH_MOTION.closedWidth,
                transitionDuration: `${CHAT_SEARCH_MOTION.duration}ms`,
                transitionTimingFunction: CHAT_SEARCH_MOTION.easing,
              }}
            >
              <span className="ml-2 flex shrink-0 items-center justify-center">
                <Search width={15} height={15} strokeWidth={1.7} />
              </span>
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setSearchOpen(false);
                    setQuery("");
                  }
                }}
                placeholder="Search chats"
                aria-label="Search chat history"
                className="ml-1.5 min-w-0 flex-1 bg-transparent text-[13px] font-medium text-ink outline-none placeholder:text-ink-3"
              />
              <button
                type="button"
                aria-label="Close chat search"
                onClick={() => {
                  setSearchOpen(false);
                  setQuery("");
                }}
                className="flex size-8 shrink-0 items-center justify-center rounded-[8px] text-ink-3 transition-[background-color,color,transform] duration-150 hover:bg-hover-2 hover:text-ink active:scale-[0.96]"
              >
                <Xmark width={16} height={16} strokeWidth={1.7} />
              </button>
            </div>
          </div>

          <GlideGroup>
            {visibleRecents.map((item) => {
              const active = item.label === selectedTitle;
              return (
                <button
                  key={item.id}
                  data-row
                  type="button"
                  title={item.label}
                  onClick={() => {
                    selectNav("chats");
                    if (activeTitle === undefined) setDemoActiveTitle(item.label);
                    onPick?.(item.id, item.label, item.prompt);
                  }}
                  className={`sidebar-row relative z-10 mx-2 flex h-8 items-center rounded-[8px] px-2 text-left transition-[width,background-color,color,transform] duration-150 active:scale-[0.98] ${
                    active ? "bg-hover-2 group-hover/glide:bg-transparent" : ""
                  }`}
                >
                  <span className={`sidebar-copy min-w-0 flex-1 truncate text-[14px] font-medium ${active ? "text-ink" : "text-ink-2"}`}>
                    {item.label}
                  </span>
                </button>
              );
            })}
            {query && visibleRecents.length === 0 && (
              <div className="sidebar-copy mx-2 px-2 py-2 text-[12.5px] text-ink-3">No chats found</div>
            )}
          </GlideGroup>
        </div>

        <div className="sidebar-copy mx-2 mt-3 w-[208px] border-t border-line pt-3">
          <button
            type="button"
            onClick={onFooterClick ?? onNewChat}
            className="flex h-8 w-full items-center justify-center gap-1.5 rounded-control bg-hover-2 text-[12.5px] font-medium text-ink transition-[background-color,transform] duration-150 hover:bg-line-strong active:scale-[0.98]"
          >
            {footerIcon}
            {footerLabel}
          </button>
        </div>
      </div>
    </aside>
  );
}
