"use client";

import { useCallback, useEffect, useState } from "react";
import { NavArrowDown, NavArrowRight, Refresh } from "iconoir-react";
import { Button } from "@/components/atoms/Button";

/**
 * Documentation gaps, ranked by how often they cost someone an answer.
 *
 * The feed is ordered by weight because that is the question a docs team
 * actually has — not "what went wrong" but "what should I fix first". Every
 * row leads with the count for the same reason.
 */

type Variant = { text: string; occurrences: number; kind: "unknown" | "ticket" };

type Suggestion = {
  id: string;
  label: string;
  weight: number;
  memberCount: number;
  suggestedUrl: string | null;
  status: "open" | "addressed" | "dismissed";
  lastSeenAt: string;
  variants: Variant[];
};

type Metrics = {
  channels: {
    channel: "human" | "agent";
    conversations: number;
    resolved: number;
    unknown: number;
    escalated: number;
    resolutionRate: number | null;
  }[];
  tickets: { open: number; answered: number; total: number };
  cost: { usd: number; answers: number };
};

export default function SuggestionsFeed() {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([fetch("/api/suggestions"), fetch("/api/metrics")]);
      const sBody = await s.json();
      const mBody = await m.json();
      if (!s.ok) throw new Error(sBody.error ?? "Could not load suggestions");
      setSuggestions(sBody.suggestions);
      if (m.ok) setMetrics(mBody);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load suggestions");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rebuild = async () => {
    setRebuilding(true);
    try {
      const res = await fetch("/api/suggestions", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not rebuild");
      setSuggestions(body.suggestions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rebuild");
    } finally {
      setRebuilding(false);
    }
  };

  return (
    <div className="px-6 py-6">
      {metrics ? <Scoreboard metrics={metrics} /> : null}

      <section className="mt-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
            Documentation gaps
          </h2>
          <Button type="button" variant="secondary" size="sm" onClick={() => void rebuild()} disabled={rebuilding}>
            <Refresh width={13} height={13} strokeWidth={2} aria-hidden />
            {rebuilding ? "Grouping…" : "Re-group"}
          </Button>
        </div>

        <p className="mt-1.5 max-w-prose text-[12.5px] leading-relaxed text-ink-2">
          Every question we could not answer, grouped. Ranked by how many times
          each gap cost someone an answer — the biggest is the one worth writing.
        </p>

        {error ? (
          <p className="mt-3 rounded-[8px] border border-line bg-inset px-3 py-2 text-[13px] text-ink-2">
            {error}
          </p>
        ) : null}

        <div className="mt-4 border-t border-line">
          {loaded && suggestions.length === 0 ? (
            <p className="flex h-[52px] items-center text-[13.5px] text-ink-3">
              Nothing yet — every question so far has been answerable.
            </p>
          ) : null}

          {suggestions.map((item) => {
            const expanded = open === item.id;
            return (
              <div key={item.id} className="border-b border-line">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : item.id)}
                  className="flex w-full items-start gap-3 py-3 text-left transition-colors duration-100 hover:bg-hover"
                >
                  {/* The count leads. It is the entire reason to read the row. */}
                  <span className="gap-weight">{item.weight}×</span>

                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-ink">
                      {firstLine(item.label)}
                    </span>
                    <span className="mt-0.5 block text-[12.5px] text-ink-2">
                      {item.memberCount} way{item.memberCount === 1 ? "" : "s"} of asking
                      {item.suggestedUrl ? (
                        <>
                          {" · should be covered by "}
                          <span className="text-ink">{pathOf(item.suggestedUrl)}</span>
                        </>
                      ) : (
                        /* Not a shrug — it usually means the topic is missing
                           entirely rather than written badly, which is a
                           different and bigger job. */
                        <span className="text-ink-3"> · no page came close</span>
                      )}
                    </span>
                  </span>

                  <span className="mt-0.5 shrink-0 text-ink-3">
                    {expanded ? (
                      <NavArrowDown width={15} height={15} strokeWidth={2} aria-hidden />
                    ) : (
                      <NavArrowRight width={15} height={15} strokeWidth={2} aria-hidden />
                    )}
                  </span>
                </button>

                {expanded ? (
                  <div className="pb-3.5 pl-[52px] pr-3">
                    <ul className="flex flex-col gap-1.5">
                      {item.variants.map((v, i) => (
                        <li key={i} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-2">
                          <span className="mt-[3px] shrink-0 text-[11px] tabular-nums text-ink-3">
                            {v.occurrences}×
                          </span>
                          <span className="min-w-0">{v.text}</span>
                          {v.kind === "ticket" ? (
                            <span className="gap-kind shrink-0">ticket</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>

                    {item.suggestedUrl ? (
                      <a
                        href={item.suggestedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-block text-[12.5px] font-medium text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-100 hover:decoration-ink"
                      >
                        Open the page
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/**
 * Human and agent side by side, never summed.
 *
 * Agents should resolve higher — they ask precise questions. Seeing the two
 * numbers apart is what tells a customer whether their problem is the widget
 * or the API reference.
 */
function Scoreboard({ metrics }: { metrics: Metrics }) {
  return (
    <section>
      <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Last 30 days</h2>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.channels.map((c) => (
          <Stat
            key={c.channel}
            label={c.channel === "human" ? "People" : "Agents"}
            value={c.resolutionRate === null ? "—" : `${Math.round(c.resolutionRate * 100)}%`}
            hint={
              c.resolutionRate === null
                ? "no questions yet"
                : `${c.resolved} resolved · ${c.unknown} unknown`
            }
          />
        ))}
        <Stat
          label="Tickets"
          value={String(metrics.tickets.open)}
          hint={`${metrics.tickets.answered} answered · ${metrics.tickets.total} total`}
        />
        <Stat
          label="Spend"
          value={metrics.cost.usd < 0.01 && metrics.cost.usd > 0 ? "<$0.01" : `$${metrics.cost.usd.toFixed(2)}`}
          hint={`${metrics.cost.answers} answer${metrics.cost.answers === 1 ? "" : "s"}`}
        />
      </div>
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-[10px] border border-line bg-surface px-3.5 py-3">
      <div className="text-[12px] font-medium text-ink-2">{label}</div>
      <div className="mt-1 text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-ink">
        {value}
      </div>
      <div className="mt-1.5 text-[11.5px] text-ink-3">{hint}</div>
    </div>
  );
}

/** Ticket labels carry a title and a detail; the list wants the title. */
function firstLine(text: string): string {
  return text.split("\n")[0];
}

function pathOf(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname === "/" ? parsed.host : parsed.pathname;
  } catch {
    return url;
  }
}
