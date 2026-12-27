"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Xmark } from "iconoir-react";
import { Button } from "@/components/atoms/Button";
import { fieldClass } from "@/components/atoms/Field";

/**
 * Onboarding for the agent endpoints.
 *
 * The widget has a magic moment — paste the snippet, the widget appears. This
 * has none: an agent endpoint works the same before and after you add the
 * header, so nothing visibly happens. The Verify button is the manufactured
 * equivalent, and it only works if it genuinely fetches. A fake green check
 * would turn the whole screen into homework.
 *
 * Step one is weighted far more heavily than the others because the discovery
 * experiment measured why: llms.txt was fetched zero times across three runs,
 * including the run where it was the only route. The header is the product.
 */

type StepId = "header" | "well_known" | "llms";
type Result = { ok: boolean; detail: string };

export default function AgentSetup({ slug, origin }: { slug: string; origin: string }) {
  const [url, setUrl] = useState("");
  const [results, setResults] = useState<Partial<Record<StepId, Result>>>({});
  const [busy, setBusy] = useState<StepId | null>(null);

  const base = `${origin}/v1/${slug}`;

  const verify = async (step: StepId) => {
    if (!url.trim()) return;
    setBusy(step);
    try {
      const res = await fetch("/api/discovery/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, step }),
      });
      const body = await res.json();
      setResults((r) => ({
        ...r,
        [step]: res.ok ? body : { ok: false, detail: body.error ?? "Check failed" },
      }));
    } catch {
      setResults((r) => ({ ...r, [step]: { ok: false, detail: "Check failed" } }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="px-6 py-6">
      <section>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          Let agents reach your support
        </h2>
        <p className="mt-1.5 max-w-prose text-[12.5px] leading-relaxed text-ink-2">
          An AI agent working against your product hits an error and has no idea
          help exists. These three lines tell it — at the moment it fails, on
          your own domain, which is the only one it knows.
        </p>

        <label className="mt-5 block max-w-md">
          <span className="text-[13px] font-medium text-ink">Your site</span>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.currentTarget.value)}
            placeholder="https://api.acme.com/v1/transfers"
            className={`mt-1.5 h-9 ${fieldClass}`}
          />
          <span className="mt-1 block text-[12px] text-ink-3">
            For step one, use a URL that actually returns an error — that is
            where the header belongs.
          </span>
        </label>
      </section>

      <section className="mt-7 flex flex-col gap-3">
        <Step
          n={1}
          title="Add the header to your error responses"
          why="The one that works. Fires exactly when an agent is stuck, and needs nobody else to adopt anything."
          snippet={`X-AI-Support: ${base}/ask\nX-AI-Support-Ticket: ${base}/ticket`}
          result={results.header}
          busy={busy === "header"}
          disabled={!url.trim()}
          onVerify={() => void verify("header")}
        />

        <Step
          n={2}
          title="Serve a descriptor"
          why="Tells an agent what the endpoint costs before it commits — latency, rate limit, whether it needs a key. Without that it may skip the call and guess instead."
          path="/.well-known/ai-support.json"
          snippet={`# Proxy or redirect this path to:\n${base}/ai-support.json`}
          result={results.well_known}
          busy={busy === "well_known"}
          disabled={!url.trim()}
          onVerify={() => void verify("well_known")}
        />

        <Step
          n={3}
          title="Add a line to llms.txt"
          why="Costs nothing and helps an agent that reads it first. Measured as fetched zero times out of three runs, so do it last and expect little."
          path="/llms.txt"
          snippet={`## Support\nStuck? Ask ${base}/ask — answers come from this product's own docs.`}
          result={results.llms}
          busy={busy === "llms"}
          disabled={!url.trim()}
          onVerify={() => void verify("llms")}
        />
      </section>

      <section className="mt-8">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Try it now</h2>
        <p className="mt-1.5 max-w-prose text-[12.5px] leading-relaxed text-ink-2">
          The endpoint is already live. No key needed.
        </p>
        <Snippet
          text={`curl -s ${base}/ask \\\n  -H 'Content-Type: application/json' \\\n  -d '{"question": "How do I get started?"}'`}
        />
      </section>
    </div>
  );
}

function Step({
  n,
  title,
  why,
  path,
  snippet,
  result,
  busy,
  disabled,
  onVerify,
}: {
  n: number;
  title: string;
  why: string;
  path?: string;
  snippet: string;
  result?: Result;
  busy: boolean;
  disabled: boolean;
  onVerify: () => void;
}) {
  return (
    <div className="rounded-[10px] border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="setup-step-number">{n}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-medium text-ink">
            {title}
            {path ? <span className="ml-1.5 font-mono text-[12px] font-normal text-ink-3">{path}</span> : null}
          </div>
          <p className="mt-1 max-w-prose text-[12.5px] leading-relaxed text-ink-2">{why}</p>
        </div>
      </div>

      <Snippet text={snippet} className="mt-3" />

      <div className="mt-3 flex items-center gap-2.5">
        <Button type="button" variant="secondary" size="sm" onClick={onVerify} disabled={disabled || busy}>
          {busy ? "Checking…" : "Verify"}
        </Button>

        {result ? (
          <span className={`setup-result ${result.ok ? "ok" : "miss"}`}>
            {result.ok ? (
              <Check width={13} height={13} strokeWidth={2.6} aria-hidden />
            ) : (
              <Xmark width={13} height={13} strokeWidth={2.6} aria-hidden />
            )}
            {result.detail}
          </span>
        ) : disabled ? (
          <span className="text-[12px] text-ink-3">Enter your site above first.</span>
        ) : null}
      </div>
    </div>
  );
}

function Snippet({ text, className = "" }: { text: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(id);
  }, [copied]);

  return (
    <div className={`relative ${className}`}>
      <pre className="overflow-x-auto rounded-[8px] bg-inset px-3 py-2.5 pr-11 font-mono text-[12px] leading-relaxed text-ink">
        {text}
      </pre>
      <button
        type="button"
        aria-label={copied ? "Copied" : "Copy"}
        onClick={() => {
          void navigator.clipboard.writeText(text);
          setCopied(true);
        }}
        className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-[6px] text-ink-3 transition-colors duration-100 hover:bg-hover hover:text-ink"
      >
        {copied ? (
          <Check width={14} height={14} strokeWidth={2.2} aria-hidden />
        ) : (
          <Copy width={14} height={14} strokeWidth={1.8} aria-hidden />
        )}
      </button>
    </div>
  );
}
