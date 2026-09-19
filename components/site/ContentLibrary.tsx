"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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

type ContentStatus = "enabled" | "syncing";

type OwnedSource = {
  id: string;
  label: string;
  meta?: string;
  status: ContentStatus;
  icon: ReactNode;
};

const iconClass = "flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-field text-ink-2";

const STATUS_PILL: Record<ContentStatus, { label: string; className: string }> = {
  enabled: { label: "Enabled", className: "border-[#c8dec5] bg-[#ceeece]" },
  syncing: { label: "Syncing", className: "border-[#ebe1b8] bg-[#f6eeb5]" },
};

const INITIAL_OWNED: OwnedSource[] = [
  {
    id: "documents",
    label: "Documents",
    meta: "1 of 1",
    status: "enabled",
    icon: <Attachment width={16} height={16} strokeWidth={1.8} aria-hidden />,
  },
  {
    id: "salesforce",
    label: "Salesforce",
    status: "enabled",
    icon: <Cloud width={16} height={16} strokeWidth={1.8} aria-hidden />,
  },
];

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
      className={`inline-flex h-[22px] items-center rounded-full border px-2.5 text-[12px] font-medium leading-none text-ink ${tone.className}`}
    >
      {tone.label}
    </span>
  );
}

export default function ContentLibrary() {
  const [owned, setOwned] = useState<OwnedSource[]>(INITIAL_OWNED);
  const [websiteOpen, setWebsiteOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const timeouts = useRef<number[]>([]);

  useEffect(() => {
    const ids = timeouts.current;
    return () => {
      ids.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const addWebsite = (url: string) => {
    const host = hostFromUrl(url);
    const id = `website-${host}`;
    setOwned((current) => {
      if (current.some((item) => item.id === id)) return current;
      return [
        ...current,
        {
          id,
          label: `Website: ${host}`,
          meta: "1",
          status: "syncing",
          icon: <Internet width={16} height={16} strokeWidth={1.8} aria-hidden />,
        },
      ];
    });
    setWebsiteOpen(false);
    markEnabled(id);
  };

  const markEnabled = (id: string) => {
    timeouts.current.push(
      window.setTimeout(() => {
        setOwned((current) =>
          current.map((item) => (item.id === id && item.status === "syncing" ? { ...item, status: "enabled" } : item)),
        );
      }, 2800),
    );
  };

  const addDocument = (_file: File) => {
    setOwned((current) => {
      const existing = current.find((item) => item.id === "documents");
      const count = Number(existing?.meta?.match(/^(\d+)/)?.[1] ?? "0") + 1;
      const next: OwnedSource = {
        id: "documents",
        label: "Documents",
        meta: `${count} of ${count}`,
        status: "syncing",
        icon: existing?.icon ?? <Attachment width={16} height={16} strokeWidth={1.8} aria-hidden />,
      };
      if (!existing) return [next, ...current];
      return current.map((item) => (item.id === "documents" ? { ...item, meta: next.meta, status: "syncing" } : item));
    });
    setUploadOpen(false);
    markEnabled("documents");
  };

  return (
    <div className="px-6 py-6">
      <section>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Your content</h2>
        <div className="mt-3 border-t border-line">
          {owned.map((item) => (
            <div key={item.id} className="flex h-[52px] items-center gap-3 border-b border-line">
              <span className={iconClass}>{item.icon}</span>
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink">
                {item.label}
                {item.meta ? <span className="font-normal text-ink-3"> ({item.meta})</span> : null}
              </span>
              <ContentStatusPill status={item.status} />
              <button
                type="button"
                aria-label={`${item.label} options`}
                className="flex size-7 items-center justify-center rounded-[8px] text-ink-3 transition-colors duration-100 hover:bg-hover hover:text-ink"
              >
                <MoreHoriz width={16} height={16} strokeWidth={2} aria-hidden />
              </button>
            </div>
          ))}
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
