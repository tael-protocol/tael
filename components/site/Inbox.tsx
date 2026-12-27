"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { fieldClass } from "@/components/atoms/Field";

/**
 * What is waiting on a person.
 *
 * Tickets first, and that ordering is the point: an agent that filed one is
 * **polling right now** and will keep polling until someone types. An
 * escalation has already gone quiet. Both need answering; only one has someone
 * still on the line.
 */

type Ticket = {
  id: string;
  title: string;
  detail: string;
  repro: string | null;
  status: "open" | "answered" | "closed";
  occurrences: number;
  answer: string | null;
  createdAt: string;
};

type Escalation = {
  conversationId: string;
  channel: string;
  question: string;
  reply: string;
  note: string | null;
  at: string;
};

export default function Inbox() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [escalations, setEscalations] = useState<Escalation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/inbox");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not load the inbox");
      setTickets(body.tickets);
      setEscalations(body.escalations);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the inbox");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async (kind: "ticket" | "escalation", id: string) => {
    const answer = draft.trim();
    if (!answer || saving) return;

    setSaving(true);
    try {
      const res = await fetch("/api/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, id, answer }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not send");

      setDraft("");
      setOpen(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send");
    } finally {
      setSaving(false);
    }
  };

  const openTickets = tickets.filter((t) => t.status === "open");
  const answered = tickets.filter((t) => t.status !== "open");

  return (
    <div className="px-6 py-6">
      <section>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          Waiting on you
        </h2>
        <p className="mt-1.5 max-w-prose text-[12.5px] leading-relaxed text-ink-2">
          Questions the agent could not answer. An agent that filed a ticket is
          polling for your reply and will pick it up automatically.
        </p>

        {error ? (
          <p className="mt-3 rounded-[8px] border border-line bg-inset px-3 py-2 text-[13px] text-ink-2">
            {error}
          </p>
        ) : null}

        <div className="mt-4 border-t border-line">
          {loaded && openTickets.length === 0 && escalations.length === 0 ? (
            <p className="flex h-[52px] items-center text-[13.5px] text-ink-3">
              Nothing waiting. The agent handled everything.
            </p>
          ) : null}

          {openTickets.map((t) => {
            const id = `t-${t.id}`;
            return (
              <Row
                key={id}
                expanded={open === id}
                onToggle={() => {
                  setOpen(open === id ? null : id);
                  setDraft("");
                }}
                badge={<span className="inbox-badge waiting">{t.occurrences}× polling</span>}
                title={t.title}
                meta={`Filed ${when(t.createdAt)}`}
              >
                <Detail label="What happened" body={t.detail} />
                {t.repro ? <Detail label="Steps" body={t.repro} mono /> : null}

                <Reply
                  placeholder="The idempotency key must be txn_ followed by 32 hex characters."
                  hint="Sent straight back to the agent the next time it polls."
                  value={draft}
                  onChange={setDraft}
                  onSend={() => void send("ticket", t.id)}
                  saving={saving}
                />
              </Row>
            );
          })}

          {escalations.map((e) => {
            const id = `e-${e.conversationId}`;
            return (
              <Row
                key={id}
                expanded={open === id}
                onToggle={() => {
                  setOpen(open === id ? null : id);
                  setDraft("");
                }}
                badge={<span className="inbox-badge quiet">{e.channel}</span>}
                title={e.question}
                meta={`Gave up ${when(e.at)}`}
              >
                <Detail label="What we said" body={e.reply} />
                {e.note ? <Detail label="Why" body={e.note} /> : null}

                <Reply
                  placeholder="Write the answer this should have given."
                  /* Honest about the limitation rather than implying delivery
                     that does not happen yet. */
                  hint="Recorded on the conversation. Delivery to the visitor arrives with the email channel."
                  value={draft}
                  onChange={setDraft}
                  onSend={() => void send("escalation", e.conversationId)}
                  saving={saving}
                />
              </Row>
            );
          })}
        </div>
      </section>

      {answered.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Answered</h2>
          <div className="mt-3 border-t border-line">
            {answered.map((t) => (
              <div key={t.id} className="flex items-start gap-3 border-b border-line py-3">
                <span className="inbox-badge done">answered</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-medium text-ink">{t.title}</div>
                  <div className="mt-0.5 truncate text-[12.5px] text-ink-2">{t.answer}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Row({
  expanded,
  onToggle,
  badge,
  title,
  meta,
  children,
}: {
  expanded: boolean;
  onToggle: () => void;
  badge: React.ReactNode;
  title: string;
  meta: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-line">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="flex w-full items-start gap-3 py-3 text-left transition-colors duration-100 hover:bg-hover"
      >
        {badge}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-medium text-ink">{title}</span>
          <span className="mt-0.5 block text-[12px] text-ink-3">{meta}</span>
        </span>
      </button>

      {expanded ? <div className="flex flex-col gap-3 pb-4 pl-[92px] pr-3">{children}</div> : null}
    </div>
  );
}

function Detail({ label, body, mono = false }: { label: string; body: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-[12px] font-medium text-ink-3">{label}</div>
      <p
        className={`mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-2 ${
          mono ? "font-mono text-[12px]" : ""
        }`}
      >
        {body}
      </p>
    </div>
  );
}

function Reply({
  placeholder,
  hint,
  value,
  onChange,
  onSend,
  saving,
}: {
  placeholder: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  saving: boolean;
}) {
  return (
    <div>
      <textarea
        value={value}
        rows={3}
        placeholder={placeholder}
        onChange={(e) => onChange(e.currentTarget.value)}
        onKeyDown={(e) => {
          // Cmd/Ctrl+Enter sends. Plain Enter breaks the line — this is a
          // considered written answer, not a chat message.
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onSend();
          }
        }}
        className={`resize-y py-2 ${fieldClass}`}
      />
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="text-[12px] text-ink-3">{hint}</span>
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={!value.trim() || saving}
          onClick={onSend}
        >
          {saving ? "Sending…" : "Send"}
        </Button>
      </div>
    </div>
  );
}

function when(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
