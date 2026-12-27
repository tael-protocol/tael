"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HelpCircle, Xmark } from "iconoir-react";
import { Button } from "@/components/atoms/Button";
import { fieldClass } from "@/components/atoms/Field";
import type { ApiAction } from "@/components/site/ActionsPanel";

/**
 * Register an endpoint the customer already owns.
 *
 * The form is ordered by consequence, not by how the data is stored: what it
 * does, when the model should reach for it, and only then where it lives and
 * how it authenticates. The confirmation policy sits in the middle rather than
 * tucked under an "advanced" fold, because it is the field most likely to be
 * set wrong and most expensive when it is.
 */

type Props = {
  onClose: () => void;
  onCreated: (action: ApiAction) => void;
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

const CONFIRM_OPTIONS = [
  {
    value: "never" as const,
    label: "Never",
    hint: "Read-only lookups. Runs without asking anyone.",
  },
  {
    value: "always" as const,
    label: "Always",
    hint: "Anything with a side effect — a refund, a cancellation, a write.",
  },
  {
    value: "over_threshold" as const,
    label: "Over a limit",
    hint: "Runs on its own below the limit, asks above it.",
  },
];

const selectClass = `h-9 ${fieldClass} appearance-none pr-8`;

export default function AddActionModal({ onClose, onCreated }: Props) {
  const titleId = useId();
  const nameId = useId();
  const descId = useId();
  const schemaId = useId();
  const endpointId = useId();
  const nameRef = useRef<HTMLInputElement>(null);

  const [confirm, setConfirm] = useState<"never" | "always" | "over_threshold">("always");
  const [authKind, setAuthKind] = useState<"none" | "bearer" | "header">("none");
  const [audience, setAudience] = useState<"identified" | "anonymous">("identified");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const previous = document.activeElement;
    nameRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [onClose]);

  const submit = async () => {
    if (saving || !form.current) return;
    const data = Object.fromEntries(new FormData(form.current).entries());

    setSaving(true);
    try {
      const res = await fetch("/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, confirm, authKind, audience }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not save");
      onCreated(body.action);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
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
            Add action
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

        <form
          ref={form}
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pb-2">
            <div>
              <FieldHint
                htmlFor={nameId}
                title="Name"
                hint="What the model calls. Letters, digits, and underscores."
              />
              <input
                ref={nameRef}
                id={nameId}
                name="name"
                type="text"
                placeholder="get_order_status"
                className={`mt-2 h-9 font-mono ${fieldClass}`}
              />
            </div>

            <div>
              <FieldHint
                htmlFor={descId}
                title="When to use it"
                hint="The model reads this to decide when to call. This is a prompt, not documentation — a vague description is the usual cause of an action firing at the wrong moment."
              />
              <textarea
                id={descId}
                name="description"
                rows={3}
                placeholder="Look up the delivery status of an order by its id. Use whenever someone asks where their order is."
                className={`mt-2 resize-y py-2 ${fieldClass}`}
              />
            </div>

            <div>
              <FieldHint
                title="Confirmation"
                hint="Whether a person has to approve the call before it runs."
              />
              <div className="mt-2 flex flex-col gap-1">
                {CONFIRM_OPTIONS.map((option) => (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-start gap-2.5 rounded-[8px] px-2 py-1.5 transition-colors duration-100 hover:bg-hover"
                  >
                    <input
                      type="radio"
                      name="confirm-choice"
                      checked={confirm === option.value}
                      onChange={() => setConfirm(option.value)}
                      className="mt-0.5 accent-[var(--ink)]"
                    />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-ink">{option.label}</span>
                      <span className="block text-[12.5px] leading-relaxed text-ink-2">{option.hint}</span>
                    </span>
                  </label>
                ))}
              </div>

              {confirm === "over_threshold" ? (
                <div className="mt-2 flex gap-2 pl-2">
                  <input
                    name="thresholdField"
                    type="text"
                    placeholder="amount"
                    aria-label="Field to compare"
                    className={`h-9 flex-1 font-mono ${fieldClass}`}
                  />
                  <input
                    name="thresholdValue"
                    type="number"
                    placeholder="50"
                    aria-label="Limit"
                    className={`h-9 w-28 ${fieldClass}`}
                  />
                </div>
              ) : null}
            </div>

            <div>
              <FieldHint
                htmlFor={schemaId}
                title="Inputs"
                hint='JSON Schema, or the shorthand {"order_id": "string"}. Anything not declared here is rejected before the request is made.'
              />
              <textarea
                id={schemaId}
                name="inputSchema"
                rows={3}
                defaultValue={'{ "order_id": "string" }'}
                className={`mt-2 resize-y py-2 font-mono text-[12px] ${fieldClass}`}
              />
            </div>

            <div>
              <FieldHint
                htmlFor={endpointId}
                title="Endpoint"
                hint="Your own URL. Must be https, except on localhost."
              />
              <div className="mt-2 flex gap-2">
                <select name="method" aria-label="HTTP method" className={`w-24 ${selectClass}`}>
                  <option value="POST">POST</option>
                  <option value="GET">GET</option>
                </select>
                <input
                  id={endpointId}
                  name="endpoint"
                  type="url"
                  placeholder="https://api.acme.com/orders"
                  className={`h-9 flex-1 ${fieldClass}`}
                />
              </div>
            </div>

            <div>
              <FieldHint
                title="Authentication"
                hint="Stored here and attached server-side. The secret never reaches a visitor's browser."
              />
              <div className="mt-2 flex gap-2">
                <select
                  aria-label="Auth type"
                  value={authKind}
                  onChange={(event) => setAuthKind(event.target.value as typeof authKind)}
                  className={`w-32 ${selectClass}`}
                >
                  <option value="none">None</option>
                  <option value="bearer">Bearer</option>
                  <option value="header">Header</option>
                </select>
                {authKind === "header" ? (
                  <input
                    name="authHeader"
                    type="text"
                    placeholder="X-Api-Key"
                    aria-label="Header name"
                    className={`h-9 w-40 font-mono ${fieldClass}`}
                  />
                ) : null}
                {authKind !== "none" ? (
                  <input
                    name="authSecret"
                    type="password"
                    placeholder="Secret"
                    aria-label="Secret"
                    autoComplete="off"
                    className={`h-9 flex-1 ${fieldClass}`}
                  />
                ) : null}
              </div>
            </div>

            <div className="pb-2">
              <FieldHint
                title="Who can trigger it"
                hint="Signed-in visitors are identified by a token your backend signs. Anonymous actions are limited to read-only, because a visitor we cannot name must not be able to change anything."
              />
              <select
                aria-label="Audience"
                value={audience}
                onChange={(event) => setAudience(event.target.value as typeof audience)}
                className={`mt-2 w-full ${selectClass}`}
              >
                <option value="identified">Signed-in visitors only</option>
                <option value="anonymous">Anyone, including anonymous</option>
              </select>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 px-5 py-4">
            <p className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">{error}</p>
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              {saving ? "Saving…" : "Add action"}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
