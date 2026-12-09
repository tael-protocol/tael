"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { AgentCharacter, AGENT_CHARACTER_COLORS } from "./agent-character";

/**
 * The "agents show up" layer. A scene plays in one corner of a white canvas:
 * someone's cursor flies in and points, their request to @Tael types out
 * where it points, the agent answers, a teammate adds a follow-up, and everyone
 * leaves. Two tracks run on offset clocks so two corners are always alive.
 */

const MENTION = "@Tael";
const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const TYPE_MS = 25; // per character, prompts and replies
const CODE_MS = 7; // per character, background code

type Point = { x: number; y: number };

type Scene = {
  style: CSSProperties; // where the thread's top-left corner sits
  author: string;
  prompt: string;
  reply: string;
  followUp?: { author: string; prompt: string; indent?: boolean };
  enter: Point; // off-canvas point the author's cursor arrives from
  park: Point; // where it rests after pointing
  exit: Point; // off-canvas point it leaves to
  guestEnter: Point; // same, for the follow-up's cursor
  code: { offset: Point; lines: string[] };
};

const TRACKS: { delay: number; gap: number; className?: string; scenes: Scene[] }[] = [
  {
    delay: 400,
    gap: 1400,
    scenes: [
      {
        style: { left: "5%", top: "6%" },
        author: "Maya",
        prompt: "Reply to the refund request in ticket 4821.",
        reply: "I'll draft the reply.",
        followUp: { author: "Idris", prompt: "Offer store credit first." },
        enter: { x: 40, y: -190 },
        park: { x: -8, y: 150 },
        exit: { x: -220, y: 120 },
        guestEnter: { x: 120, y: -200 },
        code: {
          offset: { x: 300, y: -30 },
          lines: [
            "const ticket = await tickets.get(4821);",
            "const order = await orders.find(ticket.orderId);",
            " ",
            "if (order.refundable) {",
            "  await reply(ticket, { offer: store credit });",
            "}",
          ],
        },
      },
      {
        style: { left: "77%", top: "64%" },
        author: "Sofia",
        prompt: "Find every ticket about the login error.",
        reply: "I'll pull the matching tickets.",
        followUp: { author: "Kenji", prompt: "Only ones from this week.", indent: true },
        enter: { x: 120, y: 330 },
        park: { x: -24, y: -56 },
        exit: { x: 420, y: -20 },
        guestEnter: { x: 380, y: 150 },
        code: {
          offset: { x: 20, y: -150 },
          lines: [
            "const matches = await tickets.search({",
            "  query: login error,",
            "  since: 7d,",
            "});",
            "return groupBy(matches, cause);",
          ],
        },
      },
      {
        style: { left: "5%", top: "6%" },
        author: "Priya",
        prompt: "How long does a Stellar payment take?",
        reply: "About five seconds to confirm.",
        enter: { x: 40, y: -190 },
        park: { x: -8, y: 110 },
        exit: { x: -220, y: 120 },
        guestEnter: { x: 120, y: -200 },
        code: {
          offset: { x: 300, y: -30 },
          lines: [
            "const answer = await tael.answer({",
            "  question: payment time,",
            "  source: stellar docs,",
            "});",
            " ",
            "return reply(customer, answer);",
          ],
        },
      },
      {
        style: { left: "77%", top: "64%" },
        author: "Noor",
        prompt: "Why is 1 XLM locked in my wallet?",
        reply: "That's the minimum balance every account keeps.",
        enter: { x: 120, y: 330 },
        park: { x: -24, y: -56 },
        exit: { x: 420, y: -20 },
        guestEnter: { x: 380, y: 150 },
        code: {
          offset: { x: 20, y: -150 },
          lines: [
            "const account = await stellar.account(id);",
            "const reserve = account.subentries * 0.5 + 1;",
            " ",
            "return explain(reserve, {",
            "  tone: plain,",
            "});",
          ],
        },
      },
    ],
  },
  {
    delay: 4200,
    gap: 2000,
    className: "hidden lg:block",
    scenes: [
      {
        style: { left: "76%", top: "9%" },
        author: "Kenji",
        prompt: "Summarize this thread before I jump in.",
        reply: "I'll write a short summary.",
        followUp: { author: "Lena", prompt: "Flag anything we promised." },
        enter: { x: 60, y: -200 },
        park: { x: 150, y: 130 },
        exit: { x: 420, y: 40 },
        guestEnter: { x: 300, y: -180 },
        code: {
          offset: { x: 0, y: -150 },
          lines: [
            "const thread = await tickets.thread(id);",
            "const summary = await summarize(thread, {",
            "  maxSentences: 3,",
            "  include: promises,",
            "});",
            "return note(summary);",
          ],
        },
      },
      {
        style: { left: "5%", top: "70%" },
        author: "Lena",
        prompt: "Escalate this bug to engineering.",
        reply: "I'll open an escalation.",
        followUp: { author: "Maya", prompt: "Include the steps to reproduce.", indent: true },
        enter: { x: 90, y: 300 },
        park: { x: -18, y: -58 },
        exit: { x: -230, y: -30 },
        guestEnter: { x: -200, y: 220 },
        code: {
          offset: { x: 190, y: 96 },
          lines: [
            "await escalate(ticket, {",
            "  team: engineering,",
            "  severity: high,",
            "  steps: reproduce(ticket),",
            "});",
          ],
        },
      },
      {
        style: { left: "76%", top: "9%" },
        author: "Tomas",
        prompt: "Why can't I receive USDC yet?",
        reply: "Your account needs a USDC trustline first.",
        enter: { x: 60, y: -200 },
        park: { x: 150, y: 110 },
        exit: { x: 420, y: 40 },
        guestEnter: { x: 300, y: -180 },
        code: {
          offset: { x: 0, y: -150 },
          lines: [
            "const lines = await stellar.trustlines(id);",
            "if (!lines.includes(usdc)) {",
            "  return guide(customer, {",
            "    step: add trustline,",
            "  });",
            "}",
          ],
        },
      },
      {
        style: { left: "5%", top: "70%" },
        author: "Aiko",
        prompt: "What does it cost to send XLM?",
        reply: "0.00001 XLM per operation.",
        enter: { x: 90, y: 300 },
        park: { x: -18, y: -58 },
        exit: { x: -230, y: -30 },
        guestEnter: { x: -200, y: 220 },
        code: {
          offset: { x: 190, y: 96 },
          lines: [
            "const fee = await stellar.baseFee();",
            "return reply(customer, {",
            "  fee: stroops(fee),",
            "  per: operation,",
            "});",
          ],
        },
      },
    ],
  },
];

// Which colour of character answers each person.
const AGENT_COLOR: Record<string, string> = {
  Maya: AGENT_CHARACTER_COLORS[0],
  Sofia: AGENT_CHARACTER_COLORS[1],
  Kenji: AGENT_CHARACTER_COLORS[2],
  Lena: AGENT_CHARACTER_COLORS[3],
  Idris: AGENT_CHARACTER_COLORS[4],
  Priya: AGENT_CHARACTER_COLORS[5],
  Noor: AGENT_CHARACTER_COLORS[6],
  Tomas: AGENT_CHARACTER_COLORS[4],
  Aiko: AGENT_CHARACTER_COLORS[0],
};

/** Runs `run` once per mount. `wait` rejects after unmount, ending the run. */
function useTimeline(run: (wait: (ms: number) => Promise<void>) => Promise<void>) {
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = (ms: number) =>
      new Promise<void>((resolve, reject) => {
        if (!alive) return reject(new Error("cancelled"));
        timer = setTimeout(() => (alive ? resolve() : reject(new Error("cancelled"))), ms);
      });
    run(wait).catch(() => {});
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // The timeline is started once per mount and owns its own clock.
  }, []);
}

/** A collaborator's pointer: the arrow with their name on a black tag. */
export function CursorMark({ name }: { name: string }) {
  return (
    <>
      <svg width="24" height="25" viewBox="0 0 24 25" fill="none" className="block">
        <path
          d="M2 2 21.5 10.4l-8.7 2.8-3.3 9L2 2Z"
          fill="#000"
          stroke="#fff"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      </svg>
      <span className="absolute left-[19px] top-[20px] whitespace-nowrap rounded-[2px] bg-black px-[7px] py-[4px] font-[family-name:var(--font-mono),ui-monospace,monospace] text-[11px] uppercase leading-[13.75px] tracking-[0.015em] text-white">
        {name}
      </span>
    </>
  );
}

function Cursor({
  name,
  to,
  visible,
  travel = 1,
}: {
  name: string;
  to: Point;
  visible: boolean;
  travel?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className="absolute left-0 top-0 z-10 will-change-transform"
      initial={false}
      animate={{ x: to.x, y: to.y, opacity: visible ? 1 : 0 }}
      transition={{
        x: { duration: travel, ease: EASE_IN_OUT },
        y: { duration: travel, ease: EASE_IN_OUT },
        opacity: { duration: 0.3, ease: EASE_OUT },
      }}
    >
      {/* A hand never holds perfectly still. */}
      <motion.div
        animate={reduce ? undefined : { x: [0, 1.5, -1, 0], y: [0, -2, 1, 0] }}
        transition={{ duration: 5, ease: "easeInOut", repeat: Infinity }}
      >
        <CursorMark name={name} />
      </motion.div>
    </motion.div>
  );
}

/** A request addressed to the agent. Untyped text keeps its space so lines never reflow. */
function Prompt({ text, typed, shown }: { text: string; typed: number; shown: boolean }) {
  return (
    <p
      className="max-w-[20.4em] leading-[1.85] transition-[opacity,transform] duration-300 ease-out"
      style={{ opacity: shown ? 1 : 0, transform: shown ? "none" : "translate(7px, 5px)" }}
    >
      <span className="bg-[#F3F0EA] py-[0.22em] pl-[0.45em] text-[#0C0A08]">{MENTION}</span>
      <span className="bg-[#F3F0EA] box-decoration-clone px-[0.45em] py-[0.22em] text-[#54524D]">
        {text.slice(0, typed)}
      </span>
      <span className="invisible">{text.slice(typed)}</span>
    </p>
  );
}

/**
 * On screens where the form is stacked (phones, small tablets) the corners
 * are taken by the logo and the form. A scene then plays in one of two bands,
 * above the logo or below the form, measured from where those really are, and
 * drops its follow-up so the thread stays short enough to fit.
 */
function forSmallScreen(scene: Scene): Scene {
  if (!window.matchMedia("(max-width: 1023px)").matches) return scene;
  const main = document.querySelector("main");
  const form = document.getElementById("early-access-email")?.closest("form");
  const logo = main?.querySelector("canvas");
  if (!main || !form || !logo) return scene;

  const origin = main.getBoundingClientRect().top;
  const above = parseFloat(String(scene.style.top)) < 50;
  const threadHeight = 84; // a two-line request and a reply
  const base = { ...scene, followUp: undefined };
  if (above) {
    const top = Math.max(72, logo.getBoundingClientRect().top - origin - threadHeight - 20);
    return {
      ...base,
      style: { left: 56, top },
      enter: { x: 140, y: -(top + 60) },
      park: { x: -6, y: -46 },
      exit: { x: -180, y: -70 },
      code: { offset: { x: 0, y: -(scene.code.lines.length * 19 + 62) }, lines: scene.code.lines },
    };
  }
  return {
    ...base,
    style: { left: 56, top: form.getBoundingClientRect().bottom - origin + 60 },
    enter: { x: 220, y: 260 },
    park: { x: 28, y: threadHeight + 8 },
    exit: { x: -180, y: 150 },
    code: { offset: { x: 0, y: 0 }, lines: [] },
  };
}

function SceneView({ scene: given, onDone }: { scene: Scene; onDone: () => void }) {
  const reduce = useReducedMotion();
  // Decided once, as the scene starts.
  const [scene] = useState(() => forSmallScreen(given));
  const followRef = useRef<HTMLDivElement>(null);

  const [author, setAuthor] = useState<"off" | "point" | "park" | "exit">("off");
  const [guest, setGuest] = useState<"off" | "point" | "gone">("off");
  const [guestTarget, setGuestTarget] = useState<Point>({ x: 0, y: 0 });
  const [promptOn, setPromptOn] = useState(false);
  const [typed, setTyped] = useState(0);
  const [replyOn, setReplyOn] = useState(false);
  const [replyTyped, setReplyTyped] = useState(0);
  const [followOn, setFollowOn] = useState(false);
  const [followTyped, setFollowTyped] = useState(0);
  const [codeTyped, setCodeTyped] = useState(0);
  const [leaving, setLeaving] = useState(false);

  const codeLength = scene.code.lines.join("").length;

  useTimeline(async (wait) => {
    const type = async (length: number, set: (n: number) => void, ms: number) => {
      if (reduce) return set(length);
      for (let c = 1; c <= length; c++) {
        set(c);
        await wait(ms);
      }
    };

    // The follow-up is laid out (invisibly) from the start, so its corner is known.
    const follow = followRef.current;
    if (follow) setGuestTarget({ x: follow.offsetLeft + 2, y: follow.offsetTop + 2 });

    await wait(60);
    setAuthor("point");
    await wait(reduce ? 300 : 1000);

    setPromptOn(true);
    void type(codeLength, setCodeTyped, CODE_MS).catch(() => {});
    await wait(220);
    setAuthor("park");
    await type(scene.prompt.length, setTyped, TYPE_MS);

    await wait(420);
    setReplyOn(true);
    await wait(260);
    await type(scene.reply.length, setReplyTyped, TYPE_MS);

    if (scene.followUp) {
      await wait(350);
      setGuest("point");
      await wait(reduce ? 300 : 950);
      setFollowOn(true);
      await wait(200);
      await type(scene.followUp.prompt.length, setFollowTyped, TYPE_MS);
      await wait(500);
      setGuest("gone");
    }

    await wait(2600);
    setAuthor("exit");
    await wait(450);
    setLeaving(true);
    await wait(650);
    onDone();
  });

  const still = reduce ? scene.park : null;
  const authorAt =
    still ??
    (author === "off"
      ? scene.enter
      : author === "point"
        ? { x: 2, y: 2 }
        : author === "park"
          ? scene.park
          : scene.exit);
  const guestAt =
    (reduce ? guestTarget : null) ??
    (guest === "off"
      ? scene.guestEnter
      : guest === "point"
        ? guestTarget
        : { x: guestTarget.x + 70, y: guestTarget.y - 110 });

  let remaining = codeTyped;

  return (
    <div className="absolute" style={scene.style} aria-hidden="true">
      <div
        className="transition-opacity duration-500 ease-out"
        style={{ opacity: leaving ? 0 : 1 }}
      >
        <pre
          className="absolute left-0 top-0 font-[family-name:var(--font-mono),ui-monospace,monospace] text-[0.856em] uppercase leading-[1.68] tracking-[-0.03em] text-[#C0C0C0]"
          style={{ transform: `translate(${scene.code.offset.x}px, ${scene.code.offset.y}px)` }}
        >
          {scene.code.lines.map((line, i) => {
            const shown = line.slice(0, Math.max(0, remaining));
            remaining -= line.length;
            return <div key={i}>{shown || " "}</div>;
          })}
        </pre>

        {/* The whole thread drifts a few pixels over its lifetime. */}
        <motion.div
          className="relative flex flex-col items-start gap-[0.2em]"
          animate={reduce ? undefined : { y: -6 }}
          transition={{ duration: 14, ease: "linear" }}
        >
          <Prompt text={scene.prompt} typed={typed} shown={promptOn} />

          <div
            className="-ml-[2.75em] flex min-h-[1.55em] items-start gap-[0.45em] text-[#6D6A65] transition-opacity duration-300 ease-out"
            style={{ opacity: replyOn ? 1 : 0 }}
          >
            <AgentCharacter
              color={AGENT_COLOR[scene.author] ?? AGENT_CHARACTER_COLORS[0]}
              className="-my-[0.4em] h-[2.3em] w-[2.3em] shrink-0 overflow-visible"
            />
            {/* Untyped text keeps its space, so a reply that wraps never reflows as it types. */}
            <span className="max-w-[20.4em] pt-[0.08em] leading-[1.4]">
              {scene.reply.slice(0, replyTyped)}
              <span className="invisible">{scene.reply.slice(replyTyped)}</span>
            </span>
          </div>

          {scene.followUp ? (
            <div ref={followRef} className={scene.followUp.indent ? "ml-[3em]" : undefined}>
              <Prompt text={scene.followUp.prompt} typed={followTyped} shown={followOn} />
            </div>
          ) : null}
        </motion.div>
      </div>

      <Cursor
        name={scene.author}
        to={authorAt}
        visible={reduce ? author === "point" || author === "park" : author !== "off"}
        travel={author === "park" ? 0.9 : 1}
      />
      {scene.followUp ? (
        <Cursor
          name={scene.followUp.author}
          to={guestAt}
          visible={guest === "point"}
          travel={0.95}
        />
      ) : null}
    </div>
  );
}

function Track({ track }: { track: (typeof TRACKS)[number] }) {
  // `run` counts scenes played; null means the canvas is resting between scenes.
  const [run, setRun] = useState<number | null>(null);
  const next = useRef(0);

  useEffect(() => {
    if (run !== null) return;
    const timer = setTimeout(
      () => setRun(next.current++),
      next.current === 0 ? track.delay : track.gap,
    );
    return () => clearTimeout(timer);
  }, [run, track.delay, track.gap]);

  if (run === null) return null;
  return (
    <div className={track.className}>
      <SceneView
        key={run}
        scene={track.scenes[run % track.scenes.length]!}
        onDone={() => setRun(null)}
      />
    </div>
  );
}

export function AgentCanvas() {
  return (
    <div className="pointer-events-none absolute inset-0 select-none overflow-hidden text-[13px]">
      {TRACKS.map((track, i) => (
        <Track key={i} track={track} />
      ))}
    </div>
  );
}
