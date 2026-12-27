/** @jsxImportSource preact */
import { render } from "preact";
import { useState, useRef, useEffect, useCallback } from "preact/hooks";
import { styles } from "./styles";

/**
 * The embeddable widget.
 *
 * Runs on someone else's page, which drives every decision here:
 *
 *   - Shadow DOM, so the host's CSS cannot reach in and ours cannot leak out.
 *     Without it the widget looks broken on roughly half of all sites.
 *   - Preact, not React: ~4KB against ~45KB. A third-party script is a tax on
 *     the host page's load time and should be apologetically small.
 *   - No global styles, no font loading, no CSS reset. We touch nothing
 *     outside our own root.
 */

type Citation = { url: string; heading: string | null };

/** An action waiting for the visitor to authorise it. */
type Pending = {
  callId: string;
  name: string;
  input: Record<string, unknown>;
  reason: string | null;
};

type Message = {
  role: "user" | "assistant";
  text: string;
  citations?: Citation[];
  status?: "resolved" | "unknown" | "escalated" | "proposed";
  pending?: Pending[];
  /** Set once the visitor answers, so the card stays as a record. */
  settled?: "approved" | "declined";
};

/**
 * The last segment of a heading path.
 *
 * Retrieval stores the full path ("Example > Data Layer > How This Works in AI
 * Applications") because it disambiguates during search. In a 372px panel that
 * wraps to three lines and buries the answer above it. The leaf is what a
 * reader needs to recognise the section; the full path stays in the tooltip.
 */
function leafOf(heading: string | null): string | null {
  if (!heading) return null;
  const parts = heading.split(">").map((p) => p.trim()).filter(Boolean);
  return parts[parts.length - 1] ?? null;
}

/**
 * Render a tool argument for a human.
 *
 * The visitor is authorising this specific call, so the values have to be
 * legible — `{"amount":25}` beside an Approve button is not consent, it is a
 * dialog box people click through.
 */
function showValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

type Config = {
  key: string;
  endpoint: string;
  approveEndpoint: string;
  /** Signed by the customer's backend. Null means the visitor is anonymous. */
  userToken: string | null;
  title: string;
  greeting: string;
  /** Starter prompts, from data-tael-starters as a pipe-separated list. */
  starters: string[];
};

function Widget({ config }: { config: Config }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const conversationId = useRef<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  // Keep the newest message in view as the thread grows.
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  const send = useCallback(async (override?: string) => {
    const question = (override ?? input).trim();
    if (!question || busy) return;

    setInput("");
    setMessages((m) => [...m, { role: "user", text: question }]);
    setBusy(true);

    try {
      const res = await fetch(config.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Tael-Key": config.key },
        body: JSON.stringify({
          question,
          conversationId: conversationId.current ?? undefined,
          userToken: config.userToken ?? undefined,
        }),
      });
      const body = await res.json();

      if (!res.ok) throw new Error(body.error ?? "Request failed");
      conversationId.current = body.conversationId;

      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          text: body.answer,
          citations: body.citations,
          status: body.status,
          pending: body.pending,
        },
      ]);
    } catch {
      // Never surface the raw error to a visitor — it is the customer's own
      // site, and an internal message there reads as the site being broken.
      setMessages((m) => [
        ...m,
        { role: "assistant", text: "Sorry — something went wrong. Please try again.", status: "escalated" },
      ]);
    } finally {
      setBusy(false);
    }
  }, [input, busy, config]);

  /**
   * Answer a pending action.
   *
   * The card is marked settled immediately, before the request resolves. A
   * second Approve click must be impossible from the moment of the first —
   * waiting for the server round trip is how one refund becomes two.
   */
  const answer = useCallback(
    async (index: number, callId: string, approved: boolean) => {
      if (busy) return;

      setMessages((m) =>
        m.map((msg, i) =>
          i === index ? { ...msg, settled: approved ? "approved" : "declined" } : msg,
        ),
      );
      setBusy(true);

      try {
        const res = await fetch(config.approveEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Tael-Key": config.key },
          body: JSON.stringify({
            conversationId: conversationId.current,
            callId,
            approved,
            userToken: config.userToken ?? undefined,
          }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "Request failed");

        setMessages((m) => [
          ...m,
          { role: "assistant", text: body.answer, citations: body.citations, status: body.status },
        ]);
      } catch {
        setMessages((m) => [
          ...m,
          { role: "assistant", text: "Sorry — something went wrong. Please try again.", status: "escalated" },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [busy, config],
  );

  const reset = useCallback(() => {
    conversationId.current = null;
    setMessages([]);
    setInput("");
  }, []);

  return (
    <>
      <button
        class="launcher"
        aria-label={open ? "Close support chat" : "Open support chat"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        ) : (
          /* An SVG, not an emoji: emoji render differently on every platform
             and drag a colour palette we don't control onto the launcher. */
          <svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M5.4 3h13.2A2.4 2.4 0 0 1 21 5.4v8.7a2.4 2.4 0 0 1-2.4 2.4H10l-3.9 3.6a.9.9 0 0 1-1.5-.66V16.5H5.4A2.4 2.4 0 0 1 3 14.1V5.4A2.4 2.4 0 0 1 5.4 3Z" />
            <path d="M8.8 9.6a.95.95 0 0 1 1.46-.3 2.8 2.8 0 0 0 3.48 0 .95.95 0 1 1 1.18 1.49 4.7 4.7 0 0 1-5.84 0 .95.95 0 0 1-.28-1.19Z"
                  fill="var(--launcher-bg)" />
          </svg>
        )}
      </button>

      {open && (
        <div class="panel" role="dialog" aria-label={config.title}>
          <header class="header">
            <span class="title">{config.title}</span>
            <button
              class="reset"
              type="button"
              aria-label="Start a new conversation"
              onClick={reset}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                   stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-3.5-7.1" />
                <path d="M21 3v6h-6" />
              </svg>
            </button>
          </header>

          <div class="thread" ref={scroller}>
            {messages.length === 0 && (
              <div class="empty">
                <p>{config.greeting}</p>
                {config.starters.length > 0 && (
                  <div class="starters">
                    {config.starters.map((text, i) => (
                      <button
                        key={i}
                        class="starter"
                        type="button"
                        onClick={() => void send(text)}
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} class={`msg ${m.role}`}>
                <div class="bubble">{m.text}</div>

                {/* The confirmation boundary. The visitor sees the exact call —
                    name and every argument — because that is what they are
                    authorising. */}
                {m.pending?.map((p) => (
                  <div key={p.callId} class={`approve${m.settled ? " settled" : ""}`}>
                    <div class="approve-head">
                      <div class="approve-name">{p.name}</div>
                      {Object.keys(p.input).length > 0 && (
                        <dl class="approve-args">
                          {Object.entries(p.input).map(([k, v]) => (
                            <div key={k}>
                              <dt>{k}</dt>
                              <dd>{showValue(v)}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                      {p.reason && <div class="approve-why">{p.reason}</div>}
                    </div>

                    {m.settled ? (
                      <div class="approve-settled-row">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
                             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          {m.settled === "approved"
                            ? <path d="M20 6 9 17l-5-5" />
                            : <path d="M18 6 6 18M6 6l12 12" />}
                        </svg>
                        {m.settled === "approved" ? "You approved this" : "You declined this"}
                      </div>
                    ) : (
                      <div class="approve-foot">
                        <button
                          type="button"
                          class="approve-btn no"
                          disabled={busy}
                          onClick={() => void answer(i, p.callId, false)}
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          class="approve-btn yes"
                          disabled={busy}
                          onClick={() => void answer(i, p.callId, true)}
                        >
                          Approve
                        </button>
                      </div>
                    )}
                  </div>
                ))}

                {/* Citations are the difference between an answer and a claim.
                    Showing them lets a visitor check the source themselves. */}
                {m.citations && m.citations.length > 0 && (
                  <ul class="cites">
                    {m.citations.map((c, j) => (
                      <li key={j}>
                        <a href={c.url} target="_blank" rel="noopener noreferrer" title={c.heading ?? c.url}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
                            <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
                          </svg>
                          {leafOf(c.heading) ?? "Source"}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}

            {busy && (
              <div class="msg assistant">
                {/* The app's own loader, not a generic spinner — same grid,
                    same chevron timing as components/primitives/LoadingState. */}
                <div class="bubble loader" role="status" aria-label="Thinking">
                  <span /><span /><span />
                  <span /><span /><span />
                  <span /><span /><span />
                </div>
              </div>
            )}
          </div>

          <form
            class="composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              value={input}
              rows={1}
              placeholder="Reply"
              aria-label="Your question"
              onInput={(e) => {
                const el = e.target as HTMLTextAreaElement;
                setInput(el.value);
                // Grow with the content rather than scrolling a one-line box.
                el.style.height = "38px";
                el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
              }}
              onKeyDown={(e) => {
                // Enter sends, Shift+Enter breaks the line — the convention
                // every chat interface has trained people to expect.
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <div class="actions">
              <span class="brand">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M5.4 3h13.2A2.4 2.4 0 0 1 21 5.4v8.7a2.4 2.4 0 0 1-2.4 2.4H10l-3.9 3.6a.9.9 0 0 1-1.5-.66V16.5H5.4A2.4 2.4 0 0 1 3 14.1V5.4A2.4 2.4 0 0 1 5.4 3Z" />
                </svg>
                Tael
              </span>
              <button class="send" type="submit" disabled={busy || !input.trim()} aria-label="Send">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
                     stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 19V5" />
                  <path d="m5 12 7-7 7 7" />
                </svg>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

/**
 * Boot from the script tag's own data attributes, so embedding is one line and
 * needs no inline configuration block.
 */
function boot() {
  const script =
    (document.currentScript as HTMLScriptElement | null) ??
    document.querySelector<HTMLScriptElement>("script[data-tael-key]");

  const key = script?.dataset.taelKey;
  if (!key) {
    console.error("[tael] missing data-tael-key on the script tag");
    return;
  }

  const endpoint =
    script?.dataset.taelEndpoint ??
    new URL("/api/widget/ask", script?.src ?? location.href).toString();

  /**
   * Approvals go to a sibling route, derived from whatever the ask endpoint is
   * so a custom data-tael-endpoint keeps working. Deriving beats a second data
   * attribute nobody would remember to set.
   */
  const approveEndpoint = endpoint.replace(/\/ask(\?|$)/, "/approve$1");

  /**
   * The customer's backend mints this; the widget only carries it. See
   * lib/actions/identity. Without it the visitor is anonymous and only
   * anonymous-safe actions are offered.
   */
  const userToken = script?.dataset.taelUserToken ?? null;

  const host = document.createElement("div");
  host.setAttribute("data-tael-widget", "");
  document.body.appendChild(host);

  // Closed, not open: the host page has no reason to reach into our tree, and
  // an open root invites someone to style or script against our internals and
  // then break when they change.
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = styles;
  root.appendChild(style);

  const mount = document.createElement("div");
  root.appendChild(mount);

  render(
    <Widget
      config={{
        key,
        endpoint,
        approveEndpoint,
        userToken,
        title: script?.dataset.taelTitle ?? "Chat",
        greeting: script?.dataset.taelGreeting ?? "Ask a question and I'll answer from our docs.",
        starters: (script?.dataset.taelStarters ?? "")
          .split("|")
          .map((t) => t.trim())
          .filter(Boolean),
      }}
    />,
    mount,
  );
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
