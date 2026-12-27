"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Attachment,
  Cloud,
  Headset,
  Internet,
  MoreHoriz,
  Page,
  Plus,
} from "iconoir-react";
import AddWebpagesModal from "@/components/site/AddWebpagesModal";
import UploadDocumentModal from "@/components/site/UploadDocumentModal";

/**
 * `failed` is as load-bearing as the others. A source that half-synced and then
 * errored produces confidently wrong answers, so partial failure has to be
 * visible here rather than only in a server log.
 */
type ContentStatus = "pending" | "syncing" | "enabled" | "failed";

/** Mirrors the `source` row returned by /api/sources. */
type ApiSource = {
  id: string;
  kind: "website" | "document" | "snippet";
  label: string;
  status: ContentStatus;
  error: string | null;
  documentCount: number;
  chunkCount: number;
  lastSyncedAt: string | null;
};

const iconClass = "flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-field text-ink-2";

// Colors live in the ContentLibrary block in globals.css so each pill can carry
// a dark-mode fill; a light-mode hex here would strand the label in dark mode.
const STATUS_PILL: Record<ContentStatus, { label: string; className: string }> = {
  pending: { label: "Queued", className: "content-status-syncing" },
  syncing: { label: "Syncing", className: "content-status-syncing" },
  enabled: { label: "Enabled", className: "content-status-enabled" },
  failed: { label: "Failed", className: "content-status-failed" },
};

const ICONS: Record<ApiSource["kind"], ReactNode> = {
  website: <Internet width={16} height={16} strokeWidth={1.8} aria-hidden />,
  document: <Attachment width={16} height={16} strokeWidth={1.8} aria-hidden />,
  snippet: <Page width={16} height={16} strokeWidth={1.8} aria-hidden />,
};

/** Shows what was actually indexed — the number that tells you retrieval will work. */
function describe(item: ApiSource): string | null {
  if (item.status === "failed") return null;
  if (item.status !== "enabled") return null;
  if (!item.documentCount) return "nothing indexed";
  const pages = `${item.documentCount} page${item.documentCount === 1 ? "" : "s"}`;
  return `${pages}, ${item.chunkCount} chunks`;
}

const ADD_ITEMS: {
  id: string;
  label: string;
  icon: ReactNode;
  opensWebsite?: boolean;
  opensDocument?: boolean;
}[] = [
  {
    id: "website",
    label: "Sync content from a website",
    icon: <Internet width={16} height={16} strokeWidth={1.8} aria-hidden />,
    opensWebsite: true,
  },
  {
    id: "zendesk",
    label: "Sync from Zendesk",
    icon: <Headset width={16} height={16} strokeWidth={1.8} aria-hidden />,
  },
  {
    id: "salesforce",
    label: "Sync from Salesforce",
    icon: <Cloud width={16} height={16} strokeWidth={1.8} aria-hidden />,
  },
  {
    id: "snippet",
    label: "Create a snippet",
    icon: <Page width={16} height={16} strokeWidth={1.8} aria-hidden />,
  },
  {
    id: "document",
    label: "Upload a document",
    icon: <Attachment width={16} height={16} strokeWidth={1.8} aria-hidden />,
    opensDocument: true,
  },
];

function hostFromUrl(url: string): string {
  try {
    const href = url.includes("://") ? url : `https://${url}`;
    return new URL(href).hostname || url;
  } catch {
    return url;
  }
}

function ContentStatusPill({ status }: { status: ContentStatus }) {
  const tone = STATUS_PILL[status];
  return (
    <span
      className={`inline-flex h-[22px] items-center rounded-full border border-transparent px-2.5 text-[12px] font-medium leading-none ${tone.className}`}
    >
      {tone.label}
    </span>
  );
}

export default function ContentLibrary() {
  const [owned, setOwned] = useState<ApiSource[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [websiteOpen, setWebsiteOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/sources");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to load content");
      setOwned(body.sources);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load content");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Poll only while something is in flight, and stop as soon as nothing is.
   * A crawl takes minutes, so the row has to settle on its own rather than
   * leaving the user to refresh — but an idle library shouldn't hit the API
   * every two seconds forever.
   */
  const working = owned.some((s) => s.status === "syncing" || s.status === "pending");
  useEffect(() => {
    if (!working) return;
    const id = window.setInterval(() => void load(), 2000);
    return () => window.clearInterval(id);
  }, [working, load]);

  const addWebsite = async (url: string) => {
    setWebsiteOpen(false);
    try {
      const res = await fetch("/api/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not add that website");
      // Render the new row immediately; polling takes over from here.
      setOwned((current) => [body.source, ...current]);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that website");
    }
  };

  const resync = async (id: string) => {
    setOwned((current) =>
      current.map((s) => (s.id === id ? { ...s, status: "syncing", error: null } : s)),
    );
    await fetch(`/api/sources/${id}`, { method: "POST" });
    void load();
  };

  const remove = async (id: string) => {
    setOwned((current) => current.filter((s) => s.id !== id));
    await fetch(`/api/sources/${id}`, { method: "DELETE" });
    void load();
  };

  // Document upload still has no ingestion path — see the note on the modal.
  const addDocument = (_file: File) => {
    setUploadOpen(false);
    setError("Document upload isn't wired to ingestion yet — website sync is.");
  };

  return (
    <div className="px-6 py-6">
      <section>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Your content</h2>

        {error ? (
          <p className="mt-3 rounded-[8px] border border-line bg-inset px-3 py-2 text-[13px] text-ink-2">
            {error}
          </p>
        ) : null}

        <div className="mt-3 border-t border-line">
          {loaded && owned.length === 0 ? (
            <p className="flex h-[52px] items-center text-[13.5px] text-ink-3">
              Nothing yet. Sync a website below to get started.
            </p>
          ) : null}

          {owned.map((item) => {
            const meta = describe(item);
            return (
              <div key={item.id} className="flex h-[52px] items-center gap-3 border-b border-line">
                <span className={iconClass}>{ICONS[item.kind]}</span>
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink">
                  {item.label}
                  {meta ? <span className="font-normal text-ink-3"> ({meta})</span> : null}
                  {/* The crawl error itself, not just a red pill — "failed" alone
                      leaves the user with nothing to act on. */}
                  {item.status === "failed" && item.error ? (
                    <span className="font-normal text-ink-3"> — {item.error}</span>
                  ) : null}
                </span>
                <ContentStatusPill status={item.status} />
                <button
                  type="button"
                  aria-label={`Re-sync ${item.label}`}
                  onClick={() => void resync(item.id)}
                  disabled={item.status === "syncing" || item.status === "pending"}
                  className="rounded-[8px] px-2 py-1 text-[12.5px] text-ink-3 transition-colors duration-100 hover:bg-hover hover:text-ink disabled:opacity-40"
                >
                  Re-sync
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${item.label}`}
                  onClick={() => void remove(item.id)}
                  className="flex size-7 items-center justify-center rounded-[8px] text-ink-3 transition-colors duration-100 hover:bg-hover hover:text-ink"
                >
                  <MoreHoriz width={16} height={16} strokeWidth={2} aria-hidden />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Add content</h2>
        <div className="mt-3 border-t border-line">
          {ADD_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={
                item.opensWebsite
                  ? () => setWebsiteOpen(true)
                  : item.opensDocument
                    ? () => setUploadOpen(true)
                    : undefined
              }
              className="flex h-[52px] w-full items-center gap-3 border-b border-line text-left transition-colors duration-100 hover:text-ink"
            >
              <span className={iconClass}>{item.icon}</span>
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink">{item.label}</span>
              <span className="flex size-7 items-center justify-center text-ink-3">
                <Plus width={16} height={16} strokeWidth={2} aria-hidden />
              </span>
            </button>
          ))}
        </div>
      </section>

      {websiteOpen ? <AddWebpagesModal onClose={() => setWebsiteOpen(false)} onSync={addWebsite} /> : null}
      {uploadOpen ? <UploadDocumentModal onClose={() => setUploadOpen(false)} onUpload={addDocument} /> : null}
    </div>
  );
}
