/**
 * Widget styles, injected into the shadow root.
 *
 * Self-contained by necessity: no inherited custom properties, no external
 * fonts, no reset. The host page cannot reach in here and this cannot reach
 * out — that is the entire reason for the shadow root.
 *
 * Motion follows a few rules rather than being decided per-element:
 *   - only transform and opacity animate (GPU, skips layout and paint)
 *   - entering elements use ease-out, so movement starts immediately
 *   - nothing enters from scale(0); things that appear from nothing read as
 *     broken rather than animated
 *   - everything stays under 300ms
 */
export const styles = `
:host, * { box-sizing: border-box; }

:host {
  /* Stronger than the built-in curves, which are too weak to feel deliberate. */
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);

  --bg: #f7f7f8;
  --card: #ffffff;
  --ink: #1c1c1e;
  --ink-2: #6b6b70;
  --ink-3: #9b9ba1;
  --line: #ebebed;
  --bubble: #ececee;
  --send: #e7e7ea;
  --send-ink: #35353a;
  --accent: #5566d6;
  --shadow: 0 1px 2px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.08);

  /* The smile is punched out of the bubble in the launcher's own ground
     colour, so it reads as a hole rather than a drawn stroke. */
  --launcher-bg: #ffffff;
  --launcher-ink: #15151a;

  /* The app's radii, from app/globals.css. Matching them is what makes the
     widget read as the same product rather than a bolt-on. */
  --r-chip: 6px;
  --r-control: 8px;
  --r-card: 10px;
  --r-window: 14px;
}

/* ── launcher ─────────────────────────────────────────────────── */

.launcher {
  position: fixed; right: 18px; bottom: 18px; z-index: 2147483000;
  display: grid; place-items: center;
  width: 48px; height: 48px; border-radius: 50%;
  border: none; cursor: pointer; padding: 0;
  background: var(--launcher-bg); color: var(--launcher-ink);
  box-shadow: 0 2px 6px rgba(0,0,0,.10), 0 10px 28px rgba(0,0,0,.16);
  transition: transform 160ms var(--ease-out);
}
.launcher .icon { width: 21px; height: 21px; display: block; }
/* Instant feedback on press — the interface confirming it heard you. */
.launcher:active { transform: scale(0.94); }
.launcher:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }

@media (hover: hover) and (pointer: fine) {
  .launcher:hover { transform: translateY(-1px); }
}

/* ── panel ────────────────────────────────────────────────────── */

.panel {
  position: fixed; right: 18px; bottom: 76px; z-index: 2147483000;
  display: flex; flex-direction: column;
  width: 384px; height: min(620px, calc(100vh - 110px));
  background: var(--bg); color: var(--ink);
  border: 1px solid var(--line); border-radius: var(--r-window);
  box-shadow: 0 2px 8px rgba(0,0,0,.05), 0 20px 56px rgba(0,0,0,.14);
  /* 13px is the app's body size — see the text-[13px] density across
     components/primitives. 15px read as a different product. */
  font: 13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
  overflow: hidden;

  /* Scales out of the launcher it came from, not the middle of itself.
     A panel that grows from its own centre reads as unanchored. */
  transform-origin: bottom right;
  animation: panel-in 220ms var(--ease-out);
}

@keyframes panel-in {
  from { opacity: 0; transform: scale(0.96) translateY(6px); }
  to   { opacity: 1; transform: scale(1) translateY(0); }
}

/* A fixed 396px column is unusable on a phone, and most support traffic
   is mobile. */
@media (max-width: 460px) {
  .panel {
    right: 8px; left: 8px; bottom: 8px;
    width: auto; height: calc(100vh - 92px); max-height: none;
  }
}

/* ── header ───────────────────────────────────────────────────── */

.header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 11px 12px 11px 14px;
  border-bottom: 1px solid var(--line);
  flex-shrink: 0;
}
.title { font-size: 13px; font-weight: 600; letter-spacing: -.005em; }

.reset {
  display: grid; place-items: center;
  width: 26px; height: 26px; border-radius: var(--r-control);
  border: none; cursor: pointer; background: transparent; color: var(--ink-2);
  transition: background-color 140ms ease, transform 140ms var(--ease-out);
}
.reset:active { transform: scale(0.92); }
.reset:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.reset svg { width: 14px; height: 14px; display: block; }

@media (hover: hover) and (pointer: fine) {
  .reset:hover { background: #ececee; color: var(--ink); }
}

/* ── thread ───────────────────────────────────────────────────── */

.thread {
  flex: 1; overflow-y: auto; padding: 14px;
  display: flex; flex-direction: column; gap: 10px;
}

/* Centred in the empty panel, not stranded at the top. */
.empty {
  margin: auto; padding: 0 20px;
  display: flex; flex-direction: column; align-items: center; gap: 14px;
}
.empty p {
  margin: 0; text-align: center; text-wrap: balance;
  color: var(--ink-2); font-size: 13px; line-height: 1.5;
}

/* Starter prompts.
   
   An empty chat asks the visitor to invent a question, which is the hardest
   moment in the whole interaction. Offering a few real ones turns a blank
   box into a first click — and they are drawn from the indexed content, so
   they can't suggest something the agent cannot answer. */
.starters { display: flex; flex-direction: column; gap: 6px; width: 100%; }
.starter {
  width: 100%; text-align: left; cursor: pointer;
  padding: 8px 11px; border-radius: var(--r-card);
  border: 1px solid var(--line); background: var(--card);
  font: inherit; font-size: 12.5px; color: var(--ink);
  transition: transform 140ms var(--ease-out), border-color 140ms ease;
}
.starter:active { transform: scale(0.98); }
.starter:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
@media (hover: hover) and (pointer: fine) {
  .starter:hover { border-color: var(--ink-3); }
}

.msg { display: flex; flex-direction: column; gap: 5px; max-width: 84%; }
.msg.user { align-self: flex-end; align-items: flex-end; }
.msg.assistant { align-self: flex-start; }

/* Enters from 4px away, not from nothing. */
.msg {
  animation: msg-in 200ms var(--ease-out) both;
}
@keyframes msg-in {
  from { opacity: 0; transform: translateY(4px); }
  to   { opacity: 1; transform: translateY(0); }
}

.bubble {
  padding: 8px 11px; border-radius: var(--r-card);
  white-space: pre-wrap; word-break: break-word;
  font-size: 13px; line-height: 1.5;
}
.msg.user .bubble { background: var(--ink); color: #fff; border-bottom-right-radius: var(--r-chip); }
.msg.assistant .bubble { background: var(--bubble); border-bottom-left-radius: var(--r-chip); }

/* Chips that wrap, not a stack of full-width links.
   
   Three citations as blue block links took more vertical space than the
   answer itself and pushed it off screen. A citation is a reference, not a
   result — it should sit quietly under the answer and be there when wanted. */
.cites {
  list-style: none; margin: 0; padding: 0;
  display: flex; flex-wrap: wrap; gap: 4px;
}
.cites a {
  display: inline-flex; align-items: center; gap: 4px;
  max-width: 168px;
  padding: 3px 7px; border-radius: var(--r-chip);
  background: var(--bubble); color: var(--ink-2);
  font-size: 11px; line-height: 1.35; text-decoration: none;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  transition: color 140ms ease, background-color 140ms ease;
}
.cites a svg { width: 10px; height: 10px; flex-shrink: 0; opacity: .7; }
@media (hover: hover) and (pointer: fine) {
  .cites a:hover { color: var(--ink); background: var(--send); }
}

/* The repo's loader, ported from components/primitives/LoadingState.tsx and
   the pixel-on keyframes in app/globals.css.
   
   A 3x3 grid where cells light in a chevron wavefront moving right. The 650ms
   cycle is shorter than the sweep, so two fronts are always in flight — it
   reads as work in progress rather than a timer counting down.
   
   Re-implemented rather than imported: the widget is a standalone Preact
   bundle and cannot pull in a React component from the app. The delays and
   timing are copied exactly so the two stay visually identical. */
.loader {
  display: grid; grid-template-columns: repeat(3, 3px); gap: 1.5px;
  padding: 9px 11px; width: fit-content;
}
.loader span {
  width: 3px; height: 3px; border-radius: 1px;
  background: var(--ink); opacity: .15;
  animation: pixel-on 650ms ease-in-out infinite;
}
/* Chevron wavefront: (column + |row - 1|) * 90ms */
.loader span:nth-child(1) { animation-delay:  90ms; }
.loader span:nth-child(2) { animation-delay: 180ms; }
.loader span:nth-child(3) { animation-delay: 270ms; }
.loader span:nth-child(4) { animation-delay:   0ms; }
.loader span:nth-child(5) { animation-delay:  90ms; }
.loader span:nth-child(6) { animation-delay: 180ms; }
.loader span:nth-child(7) { animation-delay:  90ms; }
.loader span:nth-child(8) { animation-delay: 180ms; }
.loader span:nth-child(9) { animation-delay: 270ms; }

@keyframes pixel-on {
  0%, 100% { opacity: .15; }
  18%, 42% { opacity: 1; }
  62%      { opacity: .15; }
}

/* ── approval ─────────────────────────────────────────────────── */

/* The confirmation boundary, in the thread.

   A card rather than a bubble, because this is not the assistant talking — it
   is a control the visitor has to operate. It borrows the composer's grammar
   (white card, hairline, --r-card) so it reads as something you act on, and
   deliberately does NOT get the bubble's tail. */
.approve {
  margin-top: 6px;
  background: var(--card); border: 1px solid var(--line);
  border-radius: var(--r-card); overflow: hidden;
}

.approve-head { padding: 9px 11px 10px; }

/* The action name is the one thing that must be unambiguous — it is what the
   visitor is being asked to authorise, so it is set as code, not prose. */
.approve-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px; color: var(--ink); word-break: break-all;
}

.approve-args {
  display: flex; flex-direction: column; gap: 2px;
  margin-top: 7px; font-size: 12px; line-height: 1.45;
}
.approve-args > div { display: flex; gap: 6px; }
.approve-args dt { color: var(--ink-3); flex-shrink: 0; }
.approve-args dd {
  margin: 0; color: var(--ink-2); word-break: break-word;
  font-variant-numeric: tabular-nums;
}

.approve-why { margin-top: 8px; font-size: 12px; color: var(--ink-3); line-height: 1.45; }

.approve-foot {
  display: flex; gap: 6px; justify-content: flex-end;
  padding: 8px 8px 8px 11px; border-top: 1px solid var(--line);
}

.approve-btn {
  padding: 6px 11px; border-radius: var(--r-control);
  border: none; cursor: pointer; font: inherit; font-size: 12.5px; font-weight: 500;
  /* transform and background only — both composite, neither reflows the thread
     while the panel is scrolling. */
  transition: transform 140ms var(--ease-out), background-color 140ms ease, opacity 140ms ease;
}
.approve-btn:active { transform: scale(0.98); }
.approve-btn:disabled { opacity: .5; cursor: default; }
.approve-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }

.approve-btn.no { background: var(--send); color: var(--send-ink); }
/* Dark for the committing action — the same weight the composer gives send. */
.approve-btn.yes { background: var(--ink); color: var(--card); }

@media (hover: hover) and (pointer: fine) {
  .approve-btn.no:hover { background: var(--bubble); }
  .approve-btn.yes:not(:disabled):hover { background: #000; }
}

/* Settled: the card stays in the thread as a record of what was decided.
   Removing it would erase the only place the visitor can see what they
   authorised. */
.approve.settled { background: transparent; }
.approve.settled .approve-head { padding-bottom: 9px; }
.approve-settled-row {
  display: flex; align-items: center; gap: 6px;
  padding: 8px 11px; border-top: 1px solid var(--line);
  font-size: 12px; color: var(--ink-2);
  animation: settle-in 160ms ease both;
}
.approve-settled-row svg { width: 12px; height: 12px; flex-shrink: 0; }

@keyframes settle-in { from { opacity: 0 } to { opacity: 1 } }

/* ── composer ─────────────────────────────────────────────────── */

/* A white card floating on the grey panel — the input is the object you
   reach for, so it sits above the surface rather than inside it. */
/* A card with the input above and an action row below.
   
   The left slot carries attribution rather than sitting empty — a widget on
   someone else's site needs a mark, and giving the row something real to hold
   is what stops the send button floating alone in dead space. */
.composer {
  flex-shrink: 0; margin: 0 10px 10px;
  background: var(--card); border-radius: 16px;
  box-shadow: var(--shadow);
  transition: box-shadow 160ms ease;
}
.composer:focus-within { box-shadow: 0 1px 2px rgba(0,0,0,.05), 0 6px 18px rgba(0,0,0,.10); }

.composer textarea {
  display: block; width: 100%; resize: none;
  padding: 12px 14px 4px; border: none; background: transparent;
  font: inherit; font-size: 13px; line-height: 1.5; color: var(--ink);
  height: 38px; min-height: 38px; max-height: 108px;
}
.composer textarea:focus { outline: none; }
.composer textarea::placeholder { color: var(--ink-3); }

.actions {
  display: flex; align-items: center; justify-content: space-between;
  gap: 8px; padding: 2px 8px 8px 12px;
}

.brand {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 11px; color: var(--ink-3); user-select: none;
}
.brand svg { width: 11px; height: 11px; display: block; opacity: .75; }

.send {
  display: grid; place-items: center; flex-shrink: 0;
  width: 28px; height: 28px; border-radius: var(--r-control);
  border: none; cursor: pointer;
  background: var(--send); color: var(--send-ink);
  transition: transform 150ms var(--ease-out), opacity 150ms ease, background-color 150ms ease;
}
.send:active { transform: scale(0.93); }
.send:disabled { opacity: .4; cursor: default; }
.send:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.send svg { width: 14px; height: 14px; display: block; }

/* Ready to send reads as ready: the control darkens once there is input. */
.send:not(:disabled) { background: var(--ink); color: #fff; }

@media (hover: hover) and (pointer: fine) {
  .send:not(:disabled):hover { background: #000; }
}

/* ── dark ─────────────────────────────────────────────────────── */
/* The widget sits on someone else's site. A glaring white panel on a dark
   page reads as broken, so it follows the visitor's own preference. */

@media (prefers-color-scheme: dark) {
  :host {
    --bg: #161619;
    --card: #202024;
    --ink: #ededf0;
    --ink-2: #a0a0a8;
    --ink-3: #6f6f78;
    --line: #2a2a2f;
    --bubble: #2a2a2f;
    --send: #32323a;
    --send-ink: #ededf0;
    --accent: #96a4ff;
    --shadow: 0 1px 2px rgba(0,0,0,.4), 0 8px 24px rgba(0,0,0,.45);
  }
  .panel { box-shadow: 0 2px 8px rgba(0,0,0,.4), 0 20px 56px rgba(0,0,0,.5); }
  /* The launcher stays white in both themes. It sits on the host page, not
     on ours, so it needs to read as a consistent mark rather than invert
     with a surface it isn't part of. */
  .msg.user .bubble { background: #ededf0; color: #161619; }
  .send:not(:disabled) { background: #ededf0; color: #161619; }
  /* --ink is the page's text colour, which inverts; the approve button needs
     the light-on-dark pairing to invert with it rather than going white-on-white. */
  .approve-btn.yes { background: #ededf0; color: #161619; }
  @media (hover: hover) and (pointer: fine) {
    .approve-btn.yes:not(:disabled):hover { background: #fff; }
  }
  .reset:hover { background: #2a2a2f; }
  @media (hover: hover) and (pointer: fine) {
    .send:not(:disabled):hover { background: #fff; }
  }
}

/* Fewer and gentler, not none: opacity still aids comprehension, movement
   is what causes motion sickness. */
@media (prefers-reduced-motion: reduce) {
  .panel, .msg { animation: none; }
  .launcher, .send, .reset { transition: none; }
  /* The settle row keeps its fade — opacity aids comprehension and causes no
     motion. Only the button's movement goes. */
  .approve-btn { transition: background-color 140ms ease, opacity 140ms ease; }
  /* Freeze the grid dim rather than stopping mid-flash — matches
     LoadingState's reduced-motion behaviour. */
  .loader span { animation: none; opacity: .28; }
}
`;
