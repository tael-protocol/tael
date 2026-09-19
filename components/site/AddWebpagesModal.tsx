"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HelpCircle, NavArrowDown, NavArrowRight, Plus, Xmark } from "iconoir-react";
import { Button } from "@/components/atoms/Button";

type AddWebpagesModalProps = {
  onClose: () => void;
  onSync: (url: string) => void;
};

function FieldHint({ title, hint, htmlFor }: { title: string; hint: string; htmlFor?: string }) {
  return (
    <div>
      <div className="flex items-center gap-1">
        <label htmlFor={htmlFor} className="text-[13.5px] font-semibold text-ink">
          {title}
        </label>
        <span title={hint} className="text-ink-3">
          <HelpCircle width={14} height={14} strokeWidth={1.8} aria-hidden />
        </span>
      </div>
      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{hint}</p>
    </div>
  );
}

const fieldClass =
  "w-full rounded-[8px] bg-page px-3 text-[13px] text-ink shadow-hairline outline-none placeholder:text-ink-3 focus:shadow-btn";

export default function AddWebpagesModal({ onClose, onSync }: AddWebpagesModalProps) {
  const titleId = useId();
  const extraId = useId();
  const cssId = useId();
  const clickableId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [globs, setGlobs] = useState<string[]>([]);

  useEffect(() => {
    const previous = document.activeElement;
    inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [onClose]);

  const submit = () => {
    const url = inputRef.current?.value.trim() ?? "";
    if (!url) {
      inputRef.current?.focus();
      return;
    }
    onSync(url);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button type="button" aria-label="Dismiss" className="absolute inset-0 bg-ink/25" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex max-h-[min(720px,calc(100dvh-48px))] w-full max-w-[640px] flex-col overflow-hidden rounded-[14px] bg-surface shadow-overlay"
      >
        <div className="flex shrink-0 items-center justify-between px-5 py-3.5">
          <h2 id={titleId} className="text-[16px] font-semibold tracking-[-0.01em] text-ink">
            Add webpages
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex size-7 items-center justify-center rounded-[8px] text-ink-3 transition-colors duration-100 hover:bg-hover hover:text-ink"
          >
            <Xmark width={16} height={16} strokeWidth={2} aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-2">
          <div className="grid gap-5 sm:grid-cols-[1fr_200px] sm:items-start">
            <div>
              <p className="text-[13.5px] font-medium text-ink">Enter the URL of the content you want to sync</p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[12.5px] leading-relaxed text-ink-2">
                <li>Please use a public URL. We’ll search for all pages nested under that URL and add them to Tael’s available content.</li>
                <li>Top-level domains like https://myhelpcenter.com will give better results than https://myhelpcenter.com/home.</li>
              </ul>
              <input
                ref={inputRef}
                type="url"
                placeholder="https://myhelpcenter.com"
                className={`mt-4 h-9 ${fieldClass}`}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submit();
                  }
                }}
              />
            </div>

            <div className="hidden overflow-hidden rounded-[10px] border border-line bg-page sm:block">
              <div className="flex h-7 items-center gap-1.5 border-b border-line px-2.5">
                <span className="size-1.5 rounded-full bg-red" />
                <span className="size-1.5 rounded-full bg-orange" />
                <span className="size-1.5 rounded-full bg-green" />
                <span className="ml-1 h-3.5 flex-1 rounded-[4px] bg-field" />
              </div>
              <div className="space-y-2 p-3">
                <div className="h-2 w-3/5 rounded-full bg-line" />
                <div className="h-2 w-full rounded-full bg-line" />
                <div className="h-2 w-4/5 rounded-full bg-line" />
                <div className="mt-3 h-16 rounded-[8px] bg-field" />
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((current) => !current)}
            className="mt-4 flex items-center gap-1 text-[13.5px] font-medium text-ink transition-colors duration-100 hover:text-ink-2"
          >
            Advanced settings
            {advancedOpen ? (
              <NavArrowDown width={14} height={14} strokeWidth={2} aria-hidden />
            ) : (
              <NavArrowRight width={14} height={14} strokeWidth={2} aria-hidden />
            )}
          </button>

          {advancedOpen ? (
            <div className="mt-5 flex flex-col gap-6 pb-3">
              <div>
                <FieldHint
                  htmlFor={extraId}
                  title="Additional URLs"
                  hint="Add comma-separated URLs of the additional pages you want to sync."
                />
                <textarea
                  id={extraId}
                  rows={4}
                  placeholder="https://intercom.com/pricing, https://intercom.com"
                  className={`mt-2 resize-y py-2 ${fieldClass}`}
                />
              </div>

              <div>
                <FieldHint
                  title="URL globs to exclude"
                  hint="Add a list of URL globs to exclude certain pages you don't want to sync content from."
                />
                <div className="mt-2 flex flex-col gap-2">
                  {globs.map((glob, index) => (
                    <input
                      key={index}
                      value={glob}
                      onChange={(event) => {
                        const next = [...globs];
                        next[index] = event.target.value;
                        setGlobs(next);
                      }}
                      aria-label={`URL glob to exclude ${index + 1}`}
                      placeholder="https://example.com/blog/*"
                      className={`h-9 ${fieldClass}`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setGlobs((current) => [...current, ""])}
                  className="mt-2 flex items-center gap-1 text-[13.5px] font-medium text-ink-2 transition-colors duration-100 hover:text-ink"
                >
                  <Plus width={14} height={14} strokeWidth={2} aria-hidden />
                  Add
                </button>
              </div>

              <div>
                <FieldHint
                  htmlFor={cssId}
                  title="CSS selectors to exclude"
                  hint="Add a list of the CSS selectors you want to ignore to avoid scraping content from specific sections."
                />
                <input
                  id={cssId}
                  type="text"
                  placeholder="header, footer, navbar"
                  className={`mt-2 h-9 ${fieldClass}`}
                />
              </div>

              <div>
                <FieldHint
                  htmlFor={clickableId}
                  title="Clickable CSS selector"
                  hint="A CSS selector for buttons Tael should click to load more content, such as pagination."
                />
                <input id={clickableId} type="text" className={`mt-2 h-9 ${fieldClass}`} />
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 px-5 py-4">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="primary" size="sm" onClick={submit}>
            Sync
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
