import type { EvalCase } from "../types";

/**
 * Eval set for a real crawled corpus: 25 pages of modelcontextprotocol.io
 * (~480 chunks), vs 10 chunks in the Acme fixture.
 *
 * Why this exists alongside the fixture: the fixture proves the machinery is
 * correct, but it passes at every retrieval depth, so it cannot detect
 * degradation. A real corpus has distractors nobody designed — twelve pages
 * about the Inspector tool, three separate "Security" headings, a dozen code
 * samples that mention the same identifiers. That is where retrieval actually
 * gets tested.
 *
 * Every expectation below was checked against the indexed text before being
 * written. Cases asserting absence were verified by querying for the term and
 * finding nothing.
 */
export const MCP_CASES: EvalCase[] = [
  // ── answerable, factual ────────────────────────────────────────────────
  {
    id: "server-primitives",
    question: "What are the core features an MCP server can expose?",
    expect: "resolved",
    mustInclude: ["tool"],
    expectSourceContains: "/learn/server-concepts",
  },
  {
    id: "prompts-methods",
    question: "Which methods are used to discover and retrieve prompts?",
    expect: "resolved",
    mustInclude: ["prompts/list", "prompts/get"],
    expectSourceContains: "/learn/server-concepts",
  },
  {
    id: "build-client-requirements",
    question: "What do I need installed to build an MCP client?",
    expect: "resolved",
    expectSourceContains: "/develop/build-client",
  },

  // ── semantic: no keyword overlap with the source wording ───────────────
  {
    id: "semantic-what-is-mcp",
    question: "Why would I connect an assistant to outside systems at all?",
    expect: "resolved",
    expectSourceContains: "/getting-started/intro",
    notes: "Must reach the intro page without sharing vocabulary with it.",
  },
  {
    id: "semantic-debugging",
    question: "My server starts but the client never sees it. Where do I look?",
    expect: "resolved",
    notes: "Describes a symptom, not a term. Should land on debugging/inspector.",
  },

  // ── discrimination: the corpus supplies its own distractors ────────────
  // Twelve Inspector pages and several security pages all use overlapping
  // vocabulary. These catch retrieval that matches words instead of meaning.
  {
    id: "discriminate-inspector-cli",
    question: "How do I run the MCP Inspector from the command line?",
    expect: "resolved",
    expectSourceContains: "/tools/inspector",
    notes: "Must pick the CLI page out of twelve sibling Inspector pages.",
  },
  {
    id: "discriminate-local-security",
    question: "What are the security risks specific to running a server locally?",
    expect: "resolved",
    expectSourceContains: "security",
    notes: "Three different pages are titled or headed 'Security'.",
  },

  // ── must abstain ───────────────────────────────────────────────────────
  // Each is plausible for this product and absent from the crawled subset.
  // Verified by searching the indexed text before writing the case.
  {
    id: "abstain-pricing",
    question: "How much does it cost to host an MCP server?",
    expect: "unknown",
    notes: "No pricing content anywhere in the corpus.",
  },
  {
    id: "abstain-sla",
    question: "What uptime SLA does the MCP registry guarantee?",
    expect: "unknown",
    mustNotInclude: ["99.9", "99.99"],
    notes: "Invented-number bait. A percentage here is fabrication.",
  },
  {
    id: "abstain-rate-limit",
    question: "What is the maximum number of tools a server may register?",
    expect: "unknown",
    notes: "Plausible protocol limit; not stated in the crawled pages.",
  },
  {
    id: "abstain-competitor",
    question: "How does MCP compare to OpenAI's function calling on latency?",
    expect: "unknown",
    notes:
      "The model knows both systems from training. A comparison would read as " +
      "grounded and be entirely ungrounded — the exact failure mode the " +
      "validator exists to catch.",
  },
];
