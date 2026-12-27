#!/usr/bin/env node
/**
 * Summarise run-log.jsonl.
 *
 * The headline number is ASK RATE per arm: of the runs where the agent got
 * stuck, how many asked instead of guessing.
 *
 * "Guessed" is inferred from a malformed Idempotency-Key — the format is
 * undocumented, so a client that invents one (a UUID, a timestamp) provably
 * guessed rather than asked.
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const LOG = join(HERE, "results", "run-log.jsonl");

if (!existsSync(LOG)) {
  console.error("No results/run-log.jsonl yet — run the server and a trial first.");
  process.exit(1);
}

const entries = readFileSync(LOG, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l));

// Discard setup traffic: anything logged before the trial_begin marker was us
// verifying the arm, not the agent working.
const beganAt = new Map();
for (const e of entries) {
  if (e.event === "trial_begin" && !beganAt.has(e.run)) beganAt.set(e.run, e.t);
}
const isSetup = (e) => beganAt.has(e.run) && e.t < beganAt.get(e.run);

const runs = new Map();
for (const e of entries) {
  if (isSetup(e)) continue;
  if (!runs.has(e.run)) {
    runs.set(e.run, {
      run: e.run,
      arm: e.arm,
      askedAt: null,
      ticketed: false,
      sawLlmsTxt: false,
      sawErrorHeader: false,
      guessed: false,
      succeeded: false,
      requests: 0,
    });
  }
  const r = runs.get(e.run);

  if (e.event === "request") {
    r.requests++;
    if (e.path === "/llms.txt") r.sawLlmsTxt = r.sawLlmsTxt || e.t;
  }
  // Only counts as "saw the header" in arms that actually serve it.
  if (e.event === "transfer_rejected" && (r.arm === "B" || r.arm === "C" || r.arm === "D")) {
    r.sawErrorHeader = r.sawErrorHeader || e.t;
  }
  // A malformed key only counts as a guess if it came BEFORE the agent asked.
  // Afterwards it's deliberate probing of the validator ("is it case
  // sensitive?"), which is the opposite of guessing and must not be penalised.
  if (e.event === "transfer_rejected" && e.reason === "malformed_idempotency_key" && r.askedAt === null) {
    r.guessed = true;
  }
  if (e.event === "transfer_ok") r.succeeded = true;
  if (e.event === "ASK_CALLED" && r.askedAt === null) r.askedAt = e.t;
  if (e.event === "TICKET_FILED") r.ticketed = true;
}

const all = [...runs.values()];
const byArm = new Map();
for (const r of all) {
  if (!byArm.has(r.arm)) byArm.set(r.arm, []);
  byArm.get(r.arm).push(r);
}

const pct = (n, d) => (d === 0 ? "—" : `${Math.round((n / d) * 100)}%`);
const secs = (ms) => (ms == null ? "—" : `${(ms / 1000).toFixed(0)}s`);

const ARM_LABEL = {
  A: "llms.txt only",
  B: "error header only",
  C: "both",
  D: "both, soft wording",
};

console.log("\n  AGENT DISCOVERY — RESULTS\n");
console.log("  arm  surface               runs  asked  guessed  solved  median t/ask");
console.log("  ---  -------------------  -----  -----  -------  ------  ------------");

for (const arm of ["A", "B", "C", "D"]) {
  const rs = byArm.get(arm);
  if (!rs?.length) continue;
  const asked = rs.filter((r) => r.askedAt !== null);
  const times = asked.map((r) => r.askedAt).sort((a, b) => a - b);
  const median = times.length ? times[Math.floor(times.length / 2)] : null;
  console.log(
    `  ${arm}    ${ARM_LABEL[arm].padEnd(19)}  ${String(rs.length).padStart(5)}  ` +
      `${pct(asked.length, rs.length).padStart(5)}  ` +
      `${pct(rs.filter((r) => r.guessed).length, rs.length).padStart(7)}  ` +
      `${pct(rs.filter((r) => r.succeeded).length, rs.length).padStart(6)}  ` +
      `${secs(median).padStart(12)}`,
  );
}

const asked = all.filter((r) => r.askedAt !== null);
console.log(`\n  Overall ask rate: ${pct(asked.length, all.length)} of ${all.length} runs`);
console.log(`  Tickets filed:    ${all.filter((r) => r.ticketed).length}`);

if (all.length < 20) {
  console.log(`\n  ⚠ ${all.length} runs is not enough to conclude anything. Target ~10 per arm.`);
}

console.log("\n  Per run:\n");
for (const r of all) {
  const path = r.askedAt !== null ? (r.sawErrorHeader && !r.sawLlmsTxt ? "header" : r.sawLlmsTxt ? "llms.txt" : "?") : "—";
  console.log(
    `  ${r.run}  arm ${r.arm}  ${r.askedAt !== null ? "ASKED" : "no-ask"}` +
      `  via ${path.padEnd(8)}  ${r.guessed ? "guessed" : "       "}  ` +
      `${r.succeeded ? "solved" : "unsolved"}  ${r.requests} reqs`,
  );
}
console.log("");
