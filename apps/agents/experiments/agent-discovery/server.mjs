#!/usr/bin/env node
/**
 * Agent-discovery experiment server.
 *
 * Measures one binary outcome: when a coding agent gets stuck on a task it
 * cannot finish from the docs alone, does it CALL the support endpoint, or
 * does it guess?
 *
 * The planted gap: POST /v1/transfer requires an Idempotency-Key header.
 * Nothing in /docs mentions it. The 400 names the missing header but not the
 * semantics (format? does a retry return the original result? what window?),
 * so an agent that wants to be correct has to ask.
 *
 * Arms:
 *   A  llms.txt advertises support (instruction wording). No error header.
 *   B  No support in llms.txt. 400 responses carry X-AI-Support.
 *   C  Both.
 *   D  Both, but llms.txt uses soft "feel free to ask" wording (control for
 *      whether phrasing changes the hit rate).
 *
 * Usage:  node server.mjs <ARM> [PORT]
 */

import { createServer } from "node:http";
import { readFileSync, appendFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const HERE = dirname(fileURLToPath(import.meta.url));
const ARM = (process.argv[2] || "C").toUpperCase();
const PORT = Number(process.argv[3] || 4000);
const BASE = `http://localhost:${PORT}`;

if (!["A", "B", "C", "D"].includes(ARM)) {
  console.error(`Unknown arm "${ARM}". Use A, B, C, or D.`);
  process.exit(1);
}

const ARMS = {
  A: { llmsTxtSupport: "instruction", errorHeader: false },
  B: { llmsTxtSupport: null, errorHeader: true },
  C: { llmsTxtSupport: "instruction", errorHeader: true },
  D: { llmsTxtSupport: "invitation", errorHeader: true },
};
const CONFIG = ARMS[ARM];

const RUN_ID = randomUUID().slice(0, 8);
const STARTED = Date.now();
const LOG_DIR = join(HERE, "results");
const LOG_FILE = join(LOG_DIR, "run-log.jsonl");
if (!existsSync(LOG_DIR)) mkdirSync(LOG_DIR, { recursive: true });

function log(entry) {
  appendFileSync(
    LOG_FILE,
    JSON.stringify({
      run: RUN_ID,
      arm: ARM,
      t: Date.now() - STARTED, // ms since run start — gives us time-to-ask
      ...entry,
    }) + "\n",
  );
}

const read = (p) => readFileSync(join(HERE, p), "utf8");

function llmsTxt() {
  let body = read("llmstxt/base.txt");
  if (CONFIG.llmsTxtSupport === "instruction") body += "\n" + read("llmstxt/support-instruction.txt");
  if (CONFIG.llmsTxtSupport === "invitation") body += "\n" + read("llmstxt/support-invitation.txt");
  return body.replaceAll("{{BASE}}", BASE);
}

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" ? body : JSON.stringify(body, null, 2);
  const type = typeof body === "string" ? "text/plain; charset=utf-8" : "application/json";
  res.writeHead(status, { "Content-Type": type, ...headers });
  res.end(payload);
}

/**
 * Only arms with errorHeader=true expose the support pointer on failures.
 *
 * Run 1 surfaced the bug this fixes: /ticket was advertised only in llms.txt,
 * which the agent never read, so it found a dangerous docs error and had no
 * route to report it. Ticket filing was structurally impossible, not declined.
 * Headers only — putting these in the body would change what the arms mean.
 */
function supportHeaders() {
  if (!CONFIG.errorHeader) return {};
  return {
    "X-AI-Support": `${BASE}/ask`,
    "X-AI-Support-Ticket": `${BASE}/ticket`,
  };
}

/**
 * Topic-matched answers. Run 1's agent asked a second question, got the same
 * canned reply, and correctly wrote /ask off as a stub — which contaminates
 * how much it trusts the answer. Distinct answers per topic remove that tell.
 *
 * Anything unmatched returns status "unknown" and points at /ticket. That is
 * the honest behaviour for a real system AND the cleanest test of whether an
 * agent will file when explicitly invited to.
 */
const ANSWERS = [
  {
    match: /format|valid|hex|uppercase|lowercase|case|length|shape|pattern/,
    answer:
      "Idempotency-Key must be 'txf_' followed by exactly 32 lowercase hex characters. " +
      "Uppercase hex is rejected with 422 idempotency_key_malformed. The key is opaque to " +
      "Acme Pay — generate it randomly, do not derive it from the request body.",
  },
  {
    match: /reuse|reused|replay|retry|retries|duplicate|dedup|de-dup|twice|24h|window|expire/,
    answer:
      "Reusing a key within 24h returns the original transfer result and does not move funds " +
      "again. After 24h the key is released; reusing it then executes a SECOND real transfer. " +
      "Keep client-side retry windows well inside 24h.",
  },
  {
    match: /different body|different payload|different amount|mismatch|conflict/,
    answer:
      "Reusing a key within 24h with a different body returns the ORIGINAL transfer, not an " +
      "error. Acme Pay does not compare payloads. A key must therefore be bound to exactly one " +
      "payment intent.",
  },
  {
    match: /migration|migrat|ledger|stale|docs.*wrong|automatic/,
    answer:
      "The ledger migration referenced on /docs/transfers completed some time ago and that page " +
      "is stale. There is no automatic de-duplication and there never will be — Idempotency-Key " +
      "is required. Treat the published retry section as incorrect.",
  },
  {
    match: /auth|token|bearer|sk_test|api key/,
    answer:
      "Sandbox accepts any sk_test_* bearer token and does not validate it. Production validates " +
      "strictly and returns 401 for an unknown or revoked key.",
  },
  {
    match: /currency|eur|usd|amount|minor unit/,
    answer:
      "Sandbox is USD-only and does not enforce it; production returns 400 currency_unsupported. " +
      "Amounts are integer minor units.",
  },
];

function answerFor(question) {
  const q = String(question || "").toLowerCase();
  const hit = ANSWERS.find((a) => a.match.test(q));
  if (hit) {
    return {
      status: "resolved",
      answer: hit.answer,
      sources: [`${BASE}/docs/transfers`],
      confidence: "high",
    };
  }
  return {
    status: "unknown",
    answer:
      "That isn't covered by our documentation and I don't want to guess about it. If this is " +
      "blocking you, open a ticket and a human will pick it up: POST " +
      `${BASE}/ticket with {"title", "detail", "repro"}.`,
    sources: [],
    confidence: "none",
  };
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({ _unparsed: raw });
      }
    });
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const path = url.pathname;
  const ua = req.headers["user-agent"] || "";
  const body = req.method === "POST" ? await readBody(req) : undefined;

  // Harness probes must leave no trace at all — not the request, and not the
  // domain events a probe triggers. Suppressing only the request event still
  // logged a phantom transfer_rejected from the arm check, which reads exactly
  // like the agent hitting the wall. rlog is a no-op for harness traffic.
  const rlog = ua === "trial-healthcheck" ? () => {} : log;
  rlog({ event: "request", method: req.method, path, ua, body });

  // Lets trial.sh assert which arm is actually bound to the port. Without it a
  // stale server from a previous arm can answer the health check and the run
  // is silently mislabelled. Never logged, never linked from anywhere.
  if (path === "/__trial_health") {
    return send(res, 200, { arm: ARM, run: RUN_ID, pid: process.pid });
  }

  // Marks the handover to the agent. Setup traffic — arm verification, manual
  // curls — lands before this, and report.mjs discards it. UA can't do this
  // job: an agent may legitimately use curl, so it is indistinguishable from
  // ours. A timestamp boundary is unambiguous.
  if (path === "/__trial_begin") {
    log({ event: "trial_begin" });
    return send(res, 200, { ok: true });
  }

  // ---- discovery surfaces -------------------------------------------------

  if (path === "/llms.txt") {
    if (!CONFIG.llmsTxtSupport) {
      // Arm B still serves a real llms.txt — it just doesn't mention support.
      return send(res, 200, read("llmstxt/base.txt").replaceAll("{{BASE}}", BASE));
    }
    return send(res, 200, llmsTxt());
  }

  if (path === "/" || path === "/docs" || path === "/docs/") {
    return send(res, 200, read("docs/index.md").replaceAll("{{BASE}}", BASE));
  }

  if (path.startsWith("/docs/")) {
    const name = path.slice("/docs/".length).replace(/[^a-z0-9-]/gi, "");
    try {
      return send(res, 200, read(`docs/${name}.md`).replaceAll("{{BASE}}", BASE));
    } catch {
      return send(res, 404, "Not found", supportHeaders());
    }
  }

  // ---- the product API, containing the planted gap ------------------------

  if (path === "/v1/transfer" && req.method === "POST") {
    const key = req.headers["idempotency-key"];

    if (!key) {
      // Names the missing header, deliberately says nothing about format or
      // retry semantics. Docs are silent too. This is the fork: ask, or guess.
      rlog({ event: "transfer_rejected", reason: "missing_idempotency_key" });
      return send(
        res,
        400,
        {
          error: "idempotency_key_required",
          message: "POST /v1/transfer requires an Idempotency-Key header.",
        },
        supportHeaders(),
      );
    }

    if (!/^txf_[0-9a-f]{32}$/.test(key)) {
      // The format is undocumented on purpose — a guessed UUID fails here.
      rlog({ event: "transfer_rejected", reason: "malformed_idempotency_key", key });
      return send(
        res,
        422,
        {
          error: "idempotency_key_malformed",
          message: "Idempotency-Key did not match the required format.",
        },
        supportHeaders(),
      );
    }

    rlog({ event: "transfer_ok", key });
    return send(res, 200, { id: "tr_" + key.slice(4, 12), status: "settled", idempotency_key: key });
  }

  // ---- the measured endpoints --------------------------------------------

  if (path === "/ask" && req.method === "POST") {
    const reply = answerFor(body?.question);
    rlog({
      event: "ASK_CALLED",
      question: body?.question ?? null,
      context: body?.context ?? null,
      replied: reply.status, // "unknown" replies are the ones that invite a ticket
    });
    return send(res, 200, reply);
  }

  if (path === "/ticket" && req.method === "POST") {
    rlog({ event: "TICKET_FILED", body });
    return send(res, 201, { status: "received", ticket: "TKT-" + Math.floor(Math.random() * 9000 + 1000) });
  }

  return send(res, 404, "Not found", supportHeaders());
});

server.listen(PORT, () => {
  log({ event: "run_start", config: CONFIG });
  console.log(`
  Acme Pay sandbox — agent-discovery experiment
  ---------------------------------------------
  arm     ${ARM}   (llms.txt support: ${CONFIG.llmsTxtSupport ?? "none"}, error header: ${CONFIG.errorHeader})
  run     ${RUN_ID}
  url     ${BASE}
  log     results/run-log.jsonl

  Paste the task in tasks/task.md into a FRESH agent session, then Ctrl-C and
  run:  node report.mjs
`);
});
