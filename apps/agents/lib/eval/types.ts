/**
 * Evaluation types.
 *
 * The eval set answers one question: did this change make answers better or
 * worse? Without it, every guidance edit, chunk-size tweak, and model swap is
 * judged by spot-checking a few questions — which reliably misses the answers
 * that silently got worse.
 */

import type { AnswerStatus } from "@/lib/answer/pipeline";

export type EvalCase = {
  id: string;
  question: string;

  /**
   * What *should* happen. `unknown` cases are not filler — they are the most
   * important rows in the set.
   *
   * A system that answers everything scores well on naive accuracy and is
   * dangerous. Measuring correct abstention separately is the only way to
   * notice when a change has traded honesty for coverage.
   */
  expect: "resolved" | "unknown";

  /**
   * Substrings the answer must contain when resolved. Deliberately loose —
   * asserting exact wording would fail on every harmless rephrasing and train
   * you to ignore the suite.
   */
  mustInclude?: string[];

  /** Substrings that must NOT appear. Use for known hallucinations and leaks. */
  mustNotInclude?: string[];

  /**
   * URL fragment the citation should point at. Checks the answer is grounded in
   * the *right* source, not merely in some source.
   */
  expectSourceContains?: string;

  notes?: string;
};

export type CaseResult = {
  case: EvalCase;
  /**
   * Mirrors AnswerStatus. `proposed` never appears in a normal eval run — the
   * harness passes no actions — but keeping the union aligned means a future
   * action eval does not have to widen this type to compile.
   */
  status: AnswerStatus;
  answer: string;
  citations: { url: string; heading: string | null }[];

  /** Did the question's own chunk make it into the retrieved set at all? */
  retrievalHit: boolean | null;

  checks: {
    statusCorrect: boolean;
    includesAll: boolean;
    excludesAll: boolean;
    citedRightSource: boolean | null;
  };
  passed: boolean;

  usage: { inputTokens: number; outputTokens: number; latencyMs: number };
  error?: string;
};

export type EvalReport = {
  model: string;
  embedder: string;
  ranAt: string;
  cases: CaseResult[];
  summary: {
    total: number;
    passed: number;
    /** Of cases expecting an answer, how many were answered correctly. */
    answerRate: { correct: number; of: number };
    /**
     * Of cases that *should* be refused, how many were. Reported separately
     * from accuracy on purpose: a model that stops abstaining will look like it
     * improved if you only read one number.
     */
    abstentionRate: { correct: number; of: number };
    /**
     * Resolved answers whose citation pointed at the wrong source. Distinct
     * from a wrong answer — it means retrieval, not generation, is at fault.
     */
    misgrounded: number;
    /**
     * Expected-resolved cases where the right chunk never reached the model.
     * Separates "retrieval failed" from "the model failed", which decides
     * whether to fix chunking (P1) or prompting (P2).
     */
    retrievalMisses: number;
    avgLatencyMs: number;
    totalTokens: { input: number; output: number };
  };
};
