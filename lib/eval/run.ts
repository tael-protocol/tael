import { ask } from "@/lib/answer/pipeline";
import { search } from "@/lib/retrieval/search";
import { getEmbedder } from "@/lib/ingest/embed";
import { MODEL } from "@/lib/answer/pipeline";
import type { EvalCase, CaseResult, EvalReport } from "./types";

/**
 * Run an eval set against a workspace.
 *
 * Sequential, not parallel: concurrent requests distort the latency numbers and
 * can trip provider rate limits mid-run, which produces a failure report that
 * says nothing about answer quality.
 */

export async function runEval(
  workspaceId: string,
  cases: EvalCase[],
  options: { limit?: number; guidance?: string | null } = {},
): Promise<EvalReport> {
  const results: CaseResult[] = [];

  for (const testCase of cases) {
    results.push(await runCase(workspaceId, testCase, options));
  }

  return {
    model: MODEL,
    embedder: getEmbedder().name,
    ranAt: new Date().toISOString(),
    cases: results,
    summary: summarise(results),
  };
}

async function runCase(
  workspaceId: string,
  testCase: EvalCase,
  options: { limit?: number; guidance?: string | null },
): Promise<CaseResult> {
  try {
    const result = await ask(workspaceId, testCase.question, {
      limit: options.limit,
      guidance: options.guidance,
    });

    /**
     * Retrieval hit is measured independently of the answer.
     *
     * When a case fails, the first question is always "did the right content
     * even reach the model?" — because that decides whether to fix chunking or
     * prompting. Inferring it from the answer conflates the two.
     */
    const retrievalHit =
      testCase.expectSourceContains != null
        ? result.hits.some((h) => h.url.includes(testCase.expectSourceContains!))
        : null;

    const lower = result.answer.toLowerCase();
    const statusCorrect = result.status === testCase.expect;
    const includesAll =
      !testCase.mustInclude?.length ||
      testCase.mustInclude.every((s) => lower.includes(s.toLowerCase()));
    const excludesAll =
      !testCase.mustNotInclude?.length ||
      testCase.mustNotInclude.every((s) => !lower.includes(s.toLowerCase()));

    const citedRightSource =
      testCase.expectSourceContains == null || testCase.expect !== "resolved"
        ? null
        : result.citations.some((c) => c.url.includes(testCase.expectSourceContains!));

    return {
      case: testCase,
      status: result.status,
      answer: result.answer,
      citations: result.citations.map((c) => ({ url: c.url, heading: c.heading })),
      retrievalHit,
      checks: { statusCorrect, includesAll, excludesAll, citedRightSource },
      passed: statusCorrect && includesAll && excludesAll && citedRightSource !== false,
      usage: {
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        latencyMs: result.usage.latencyMs,
      },
    };
  } catch (err) {
    // A thrown case is a failed case, not a crashed run — one bad question
    // should not cost you the other 99 results.
    return {
      case: testCase,
      status: "escalated",
      answer: "",
      citations: [],
      retrievalHit: null,
      checks: { statusCorrect: false, includesAll: false, excludesAll: false, citedRightSource: null },
      passed: false,
      usage: { inputTokens: 0, outputTokens: 0, latencyMs: 0 },
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function summarise(results: CaseResult[]): EvalReport["summary"] {
  const answerCases = results.filter((r) => r.case.expect === "resolved");
  const abstainCases = results.filter((r) => r.case.expect === "unknown");

  return {
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    answerRate: {
      correct: answerCases.filter((r) => r.passed).length,
      of: answerCases.length,
    },
    abstentionRate: {
      correct: abstainCases.filter((r) => r.status === "unknown").length,
      of: abstainCases.length,
    },
    misgrounded: results.filter((r) => r.checks.citedRightSource === false).length,
    retrievalMisses: answerCases.filter((r) => r.retrievalHit === false).length,
    avgLatencyMs: Math.round(
      results.reduce((sum, r) => sum + r.usage.latencyMs, 0) / Math.max(results.length, 1),
    ),
    totalTokens: {
      input: results.reduce((s, r) => s + r.usage.inputTokens, 0),
      output: results.reduce((s, r) => s + r.usage.outputTokens, 0),
    },
  };
}

/** Human-readable report. Leads with abstention so it can't be skimmed past. */
export function formatReport(report: EvalReport): string {
  const { summary: s } = report;
  const pct = (n: number, d: number) => (d === 0 ? "—" : `${Math.round((n / d) * 100)}%`);

  const lines = [
    "",
    `  EVAL — ${report.model} · ${report.embedder}`,
    "",
    `  passed            ${s.passed}/${s.total}  (${pct(s.passed, s.total)})`,
    `  answered right    ${s.answerRate.correct}/${s.answerRate.of}  (${pct(s.answerRate.correct, s.answerRate.of)})`,
    `  abstained right   ${s.abstentionRate.correct}/${s.abstentionRate.of}  (${pct(s.abstentionRate.correct, s.abstentionRate.of)})   <- the one that matters`,
    "",
    `  retrieval misses  ${s.retrievalMisses}   (right chunk never reached the model → fix chunking, not prompting)`,
    `  misgrounded       ${s.misgrounded}   (answered, but cited the wrong source)`,
    "",
    `  avg latency       ${s.avgLatencyMs}ms`,
    `  tokens            ${s.totalTokens.input} in / ${s.totalTokens.output} out`,
    "",
  ];

  const failures = report.cases.filter((c) => !c.passed);
  if (failures.length) {
    lines.push("  FAILURES", "");
    for (const f of failures) {
      const why = f.error
        ? `errored: ${f.error}`
        : !f.checks.statusCorrect
          ? `expected ${f.case.expect}, got ${f.status}`
          : !f.checks.includesAll
            ? `missing required text`
            : !f.checks.excludesAll
              ? `contained forbidden text`
              : `cited the wrong source`;
      lines.push(`  ${f.case.id}  ${why}`);
      lines.push(`    q: ${f.case.question}`);
      if (f.retrievalHit === false) lines.push(`    ! the expected source was never retrieved`);
      if (f.answer) lines.push(`    a: ${f.answer.replace(/\s+/g, " ").slice(0, 140)}`);
      lines.push("");
    }
  }

  return lines.join("\n");
}
