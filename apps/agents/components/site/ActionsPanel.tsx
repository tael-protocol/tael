"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "iconoir-react";
import { Button } from "@/components/atoms/Button";
import AddActionModal from "@/components/site/AddActionModal";

/**
 * Actions a workspace has registered.
 *
 * The list is deliberately blunt about the confirmation policy and the
 * audience. Everything else on a row is detail; those two are what decide
 * whether an action can fire unattended, and for whom.
 */

export type ApiAction = {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  method: "GET" | "POST";
  authKind: "none" | "bearer" | "header";
  confirm: "never" | "always" | "over_threshold";
  thresholdField: string | null;
  thresholdValue: number | null;
  audience: "identified" | "anonymous";
  enabled: "on" | "off";
};

const CONFIRM_PILL: Record<ApiAction["confirm"], { label: string; className: string }> = {
  never: { label: "Runs unattended", className: "action-confirm-never" },
  always: { label: "Needs approval", className: "action-confirm-always" },
  over_threshold: { label: "Approval over limit", className: "action-confirm-threshold" },
};

export default function ActionsPanel() {
  const [actions, setActions] = useState<ApiAction[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/actions");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not load actions");
      setActions(body.actions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load actions");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (item: ApiAction) => {
    const next = item.enabled === "on" ? "off" : "on";
    // Optimistic: turning an action off is the panic lever, and it should look
    // like it worked the instant you press it.
    setActions((list) => list.map((a) => (a.id === item.id ? { ...a, enabled: next } : a)));

    try {
      const res = await fetch(`/api/actions/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Could not update");
    } catch (err) {
      setActions((list) => list.map((a) => (a.id === item.id ? { ...a, enabled: item.enabled } : a)));
      setError(err instanceof Error ? err.message : "Could not update");
    }
  };

  const remove = async (item: ApiAction) => {
    try {
      const res = await fetch(`/api/actions/${item.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json()).error ?? "Could not remove");
      setActions((list) => list.filter((a) => a.id !== item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove");
    }
  };

  return (
    <div className="px-6 py-6">
      <section>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Actions</h2>
          <Button type="button" variant="secondary" size="sm" onClick={() => setAddOpen(true)}>
            <Plus width={14} height={14} strokeWidth={2} aria-hidden />
            Add action
          </Button>
        </div>

        <p className="mt-1.5 max-w-prose text-[12.5px] leading-relaxed text-ink-2">
          An endpoint you already own. The agent calls it to answer questions
          documentation cannot — where an order is, what a plan includes.
        </p>

        {error ? (
          <p className="mt-3 rounded-[8px] border border-line bg-inset px-3 py-2 text-[13px] text-ink-2">
            {error}
          </p>
        ) : null}

        <div className="mt-4 border-t border-line">
          {loaded && actions.length === 0 ? (
            <p className="flex h-[52px] items-center text-[13.5px] text-ink-3">
              No actions yet. The agent can only answer from your content.
            </p>
          ) : null}

          {actions.map((item) => (
            <div
              key={item.id}
              className={`flex min-h-[52px] items-center gap-3 border-b border-line py-2.5 ${
                item.enabled === "off" ? "action-row-off" : ""
              }`}
            >
              <div className="action-row-text min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-mono text-[13px] text-ink">{item.name}</span>
                  <span className="shrink-0 text-[12px] text-ink-3">
                    {item.method} {hostOf(item.endpoint)}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[12.5px] text-ink-2">{item.description}</p>
              </div>

              <span className={`action-pill ${CONFIRM_PILL[item.confirm].className}`}>
                {item.confirm === "over_threshold" && item.thresholdField
                  ? `Approval over ${item.thresholdField} ${item.thresholdValue}`
                  : CONFIRM_PILL[item.confirm].label}
              </span>

              {/* Only shown when it is true. An identified-only action is the
                  default, and a pill on every row saying so is noise. */}
              {item.audience === "anonymous" ? (
                <span className="action-pill action-audience-anonymous">Anyone</span>
              ) : null}

              <button
                type="button"
                onClick={() => void toggle(item)}
                className="rounded-[8px] px-2 py-1 text-[12.5px] text-ink-3 transition-colors duration-100 hover:bg-hover hover:text-ink"
              >
                {item.enabled === "on" ? "Disable" : "Enable"}
              </button>
              <button
                type="button"
                aria-label={`Remove ${item.name}`}
                onClick={() => void remove(item)}
                className="rounded-[8px] px-2 py-1 text-[12.5px] text-ink-3 transition-colors duration-100 hover:bg-hover hover:text-ink"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      </section>

      {addOpen ? (
        <AddActionModal
          onClose={() => setAddOpen(false)}
          onCreated={(created) => {
            setActions((list) => [created, ...list]);
            setAddOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
