"use client";

import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";
import { CursorMark } from "./agent-canvas";
import { DotLogo } from "./dot-logo";
import { checkEmail } from "./email-check";
import { AgentCharacter, AGENT_CHARACTER_COLORS } from "./agent-character";

type Status = "idle" | "loading" | "success" | "error";

const PREVIEW_EMAIL = "mayank@gmail.com";

// Button colour on trial: yellow #FFF78B (hover #FFFAB0, lighter, as the reference lightens on hover).
// The orange it replaced, to go back to: #F27923 (hover #F58D43).

/** The hero's one-line pitch and early-access form. Posts to the existing waitlist endpoint. */
export function Signup() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");

  // The address someone chose to keep after we suggested a different spelling.
  const [keptAsTyped, setKeptAsTyped] = useState("");
  const reduce = useReducedMotion();
  const sent = status === "success";
  const buttonRef = useRef<HTMLButtonElement>(null);
  const thanksRef = useRef<HTMLDivElement>(null);

  // Success: an orange panel starts as the exact shape of the button and opens out
  // over the whole field. Nothing is resized, so the layout never moves and the
  // corners and text never stretch; only a clipping edge travels.
  useLayoutEffect(() => {
    const panel = thanksRef.current;
    const button = buttonRef.current;
    if (!sent || !panel || !button) return;
    const words = panel.firstElementChild;
    if (reduce) {
      panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease" });
      return;
    }
    const outer = panel.getBoundingClientRect();
    const start = button.getBoundingClientRect();
    const from = `inset(${start.top - outer.top}px ${outer.right - start.right}px ${outer.bottom - start.bottom}px ${start.left - outer.left}px round 8px)`;
    panel.animate([{ clipPath: from }, { clipPath: "inset(0px 0px 0px 0px round 8px)" }], {
      duration: 520,
      easing: "cubic-bezier(0.32, 0.72, 0, 1)",
      fill: "both",
    });
    // The words wait until there is room for them, then settle into focus.
    words?.animate(
      [
        { opacity: 0, filter: "blur(4px)", transform: "translateY(4px)" },
        { opacity: 1, filter: "blur(0px)", transform: "translateY(0px)" },
      ],
      { duration: 320, delay: 170, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "both" },
    );
  }, [sent, reduce]);

  const locked = status === "loading" || status === "success";
  const check = checkEmail(email);
  const suggestion = check.suggestion;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    if (!check.valid) {
      setStatus("error");
      setMessage(
        email.trim()
          ? "That doesn't look like an email. Check the spelling."
          : "Enter your email address.",
      );
      return;
    }
    // A likely misspelling stops the first attempt; sending again keeps it as typed.
    if (suggestion && keptAsTyped !== email) {
      setKeptAsTyped(email);
      return;
    }
    setStatus("loading");
    setMessage("");
    // TEMPORARY, for previewing the flow: this one address skips the server, shows the
    // loader for a moment, then succeeds. Development only; remove before launch.
    if (process.env.NODE_ENV !== "production" && email.trim().toLowerCase() === PREVIEW_EMAIL) {
      await new Promise((resolve) => setTimeout(resolve, 1400));
      setStatus("success");
      setEmail("");
      return;
    }
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatus("error");
        setMessage(data.error ?? "Something went wrong. Try again.");
        return;
      }
      // The button itself carries the thank-you, so no note is needed.
      setStatus("success");
      setEmail("");
    } catch {
      setStatus("error");
      setMessage("Couldn't reach the server. Try again.");
    }
  }

  // One note at a time: an error or confirmation, else a spelling suggestion.
  let note: { key: string; color: string; body: ReactNode } | null = null;
  if (message) {
    note = {
      key: message,
      color: status === "error" ? AGENT_CHARACTER_COLORS[6] : AGENT_CHARACTER_COLORS[0],
      body: message,
    };
  } else if (suggestion && !locked) {
    note = {
      key: `suggest-${suggestion}-${keptAsTyped === email}`,
      color: AGENT_CHARACTER_COLORS[3],
      body: (
        <>
          Did you mean{" "}
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => {
              setEmail(suggestion);
              setKeptAsTyped("");
            }}
          >
            {suggestion}
          </button>
          ?{keptAsTyped === email ? " Apply again to keep yours." : ""}
        </>
      ),
    };
  }

  return (
    <div className="relative z-10 w-[min(1145.574px,calc(100%-32px))] text-center text-[#0C0A08]">
      {/* The eyebrow and headline slots keep their final heights, so the form already sits where it will. */}
      <div aria-hidden="true" className="mb-[clamp(20px,2.2vw,32px)] h-6" />
      <div className="flex h-[calc(2*0.8785*min(13.2vw,191.803px))] items-center justify-center max-[600px]:items-end">
        <DotLogo className="h-full max-[600px]:h-[150px]" />
      </div>

      <p className="mb-8 mt-[clamp(40px,4vw,64px)] text-pretty text-[18px] leading-[24px] max-[600px]:mb-7 max-[600px]:mt-8">
        Conversational agents for human and AI.
      </p>

      <form onSubmit={onSubmit} noValidate className="relative mx-auto w-full max-w-[500px]">
        <div className="relative flex w-full flex-col items-center justify-center gap-x-1 rounded-xl text-center lg:flex-row lg:border lg:border-[rgba(33,33,33,0.1)] lg:bg-white lg:p-1 lg:focus-within:border-[rgba(33,33,33,0.2)]">
          <label htmlFor="early-access-email" className="sr-only">
            Email
          </label>
          <div className="relative w-full min-w-0 grow">
            <input
              id="early-access-email"
              type="email"
              name="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (status === "error") {
                  setStatus("idle");
                  setMessage("");
                }
              }}
              disabled={locked}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="What's your email?"
              aria-label="Enter your email"
              aria-invalid={status === "error" || undefined}
              aria-describedby="early-access-status"
              className="h-[48px] w-full rounded-[8px] border border-[rgba(33,33,33,0.1)] bg-white px-4 text-left text-[16px] leading-[22px] text-[#0C0A08] outline-none transition-colors duration-150 placeholder:text-[rgba(12,10,8,0.6)] focus:border-[rgba(33,33,33,0.2)] disabled:opacity-60 lg:h-[52px] lg:rounded-[10px] lg:border-0 lg:bg-transparent lg:pl-5"
            />
          </div>
          <button
            ref={buttonRef}
            type="submit"
            disabled={status === "loading" || sent}
            aria-busy={status === "loading"}
            className="relative mt-2 flex h-[48px] w-full min-w-[144px] shrink-0 items-center justify-center whitespace-nowrap rounded-[8px] bg-[#FFF78B] px-4 text-[16px] leading-none text-[#0C0A08] [transition:background-color_300ms_cubic-bezier(0.4,0,0.2,1),transform_160ms_cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-black/10 active:scale-[0.97] lg:mt-0 lg:h-[52px] lg:w-auto lg:px-5 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#FFFAB0]"
          >
            {/* The label keeps its place while the loader shows, so the button never changes width. */}
            <span className={status === "loading" ? "invisible" : undefined}>
              Apply for early access
            </span>
            {status === "loading" ? (
              <>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="absolute h-5 w-5 animate-spin [animation-duration:0.8s] motion-reduce:[animation-duration:1.6s]"
                >
                  <circle
                    cx="12"
                    cy="12"
                    r="9"
                    stroke="currentColor"
                    strokeOpacity="0.28"
                    strokeWidth="4"
                  />
                  <path d="M21 12a9 9 0 0 1-9 9" stroke="currentColor" strokeWidth="4" />
                </svg>
                <span className="sr-only">Sending</span>
              </>
            ) : null}
          </button>
          {sent ? (
            <div
              ref={thanksRef}
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center rounded-[8px] bg-[#FFF78B] px-4 text-[16px] leading-[1.25] text-[#0C0A08] will-change-[clip-path] lg:inset-1"
            >
              <span className="block">Thanks for applying. We&apos;ll be in touch.</span>
            </div>
          ) : null}
        </div>
        {/* Messages arrive the way the agents on the canvas speak: a character, a highlighted line, a pointer. */}
        <div
          id="early-access-status"
          role="status"
          className="absolute inset-x-0 top-full mt-3 flex items-center justify-center gap-2"
        >
          {sent ? (
            <span className="sr-only">Thanks for applying. We&apos;ll be in touch.</span>
          ) : null}
          {note ? (
            <div
              key={note.key}
              className="flex items-center gap-2 duration-300 ease-out animate-in fade-in slide-in-from-top-1 motion-reduce:animate-none"
            >
              <AgentCharacter
                color={note.color}
                className="h-[30px] w-[30px] shrink-0 overflow-visible"
              />
              <span className="relative">
                {/* The same highlighted line the canvas uses: a black mention, then the message. */}
                <p className="text-left text-[13px] leading-[1.85]">
                  <span className="bg-[#F3F0EA] py-[0.22em] pl-[0.45em] text-[#0C0A08]">@user</span>
                  <span
                    className="bg-[#F3F0EA] box-decoration-clone px-[0.45em] py-[0.22em]"
                    style={{ color: note.color }}
                  >
                    {note.body}
                  </span>
                </p>
                {/* Maya's pointer arrives at the end of the note, as on the canvas. */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-16 top-full duration-500 sm:left-full sm:right-auto sm:top-1/2 sm:ml-1 ease-out animate-in fade-in slide-in-from-bottom-4 slide-in-from-right-8 motion-reduce:animate-none"
                >
                  <CursorMark name="Maya" />
                </span>
              </span>
            </div>
          ) : null}
        </div>
      </form>
    </div>
  );
}
