/**
 * Reranking.
 *
 * Retrieval and ranking are different problems. Embeddings compress a passage
 * into one vector *before* seeing the query, so similarity is an approximation
 * — good enough to pull 30 plausible candidates out of 500, too coarse to say
 * which of those 30 actually answers the question.
 *
 * A cross-encoder reads the query and the passage together and scores the pair
 * directly. That is far more accurate and far too slow to run over a whole
 * corpus — which is exactly why it belongs here, over a shortlist, rather than
 * replacing retrieval.
 *
 * The failure this targets, observed on the real corpus: the right page was
 * retrieved but ranked below a near-miss, so the answer cited the wrong source.
 */

export type Reranker = {
  name: string;
  /** Returns a relevance score per passage, higher is better. Order matches input. */
  score(query: string, passages: string[]): Promise<number[]>;
};

/**
 * Cross-encoder, on-device. Small enough to be practical per query
 * (~90MB, 6 layers) and purpose-trained for exactly this reranking step.
 */
const LOCAL_MODEL = process.env.LOCAL_RERANK_MODEL ?? "Xenova/ms-marco-MiniLM-L-6-v2";

/**
 * Tokenizer + model directly, NOT the `text-classification` pipeline.
 *
 * That pipeline applies softmax across the label set and returns the winning
 * label's probability. A reranking cross-encoder has exactly one output label,
 * so softmax over it returns 1.0 for every pair — measured: all three test
 * passages scored 1.0000, including "The weather in Paris is mild in spring."
 * against an MCP query.
 *
 * The failure is invisible from the outside: scores come back, lengths match,
 * sorting succeeds, and the result is simply the input order. An A/B test
 * against it compares the fused ranking with itself and reports "no change" —
 * which is exactly what happened before this was caught.
 *
 * The raw logit is the relevance score, so we read it off the model output.
 */
type Loaded = {
  tokenizer: (
    text: string[],
    opts: { text_pair: string[]; padding: boolean; truncation: boolean },
  ) => Record<string, unknown>;
  model: (inputs: Record<string, unknown>) => Promise<{ logits: { tolist(): number[][] } }>;
};

let pipelinePromise: Promise<Loaded> | null = null;

function loadLocal(): Promise<Loaded> {
  if (!pipelinePromise) {
    pipelinePromise = (async () => {
      const { AutoTokenizer, AutoModelForSequenceClassification } = await import(
        "@huggingface/transformers"
      );
      console.warn(`[rerank] loading ${LOCAL_MODEL} (first run downloads it, then cached)`);
      const [tokenizer, model] = await Promise.all([
        AutoTokenizer.from_pretrained(LOCAL_MODEL),
        AutoModelForSequenceClassification.from_pretrained(LOCAL_MODEL),
      ]);
      return { tokenizer, model } as unknown as Loaded;
    })();
  }
  return pipelinePromise;
}

const local = (): Reranker => ({
  name: `local:${LOCAL_MODEL}`,
  async score(query, passages) {
    if (!passages.length) return [];
    const { tokenizer, model } = await loadLocal();

    // Passages are truncated: a cross-encoder has a fixed window, and the
    // relevant sentence is near the start of a well-chunked passage. Feeding
    // more costs latency without improving the judgement.
    const inputs = tokenizer(
      passages.map(() => query),
      { text_pair: passages.map((p) => p.slice(0, 2000)), padding: true, truncation: true },
    );

    const { logits } = await model(inputs);
    return logits.tolist().map((row) => row[0]);
  },
});

const VOYAGE_MODEL = "rerank-2";

const voyage = (apiKey: string): Reranker => ({
  name: `voyage:${VOYAGE_MODEL}`,
  async score(query, passages) {
    if (!passages.length) return [];
    const res = await fetch("https://api.voyageai.com/v1/rerank", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: VOYAGE_MODEL, query, documents: passages }),
    });
    if (!res.ok) throw new Error(`voyage rerank ${res.status}: ${(await res.text()).slice(0, 200)}`);

    const body = (await res.json()) as { data: { index: number; relevance_score: number }[] };
    // Response is sorted by score; restore input order so callers can zip it
    // against their own array.
    const scores = new Array<number>(passages.length).fill(0);
    for (const d of body.data) scores[d.index] = d.relevance_score;
    return scores;
  },
});

let cached: Reranker | null = null;

export function getReranker(): Reranker {
  if (cached) return cached;
  const provider = process.env.RERANK_PROVIDER ?? "local";
  if (provider === "voyage") {
    const apiKey = process.env.VOYAGE_API_KEY;
    if (!apiKey) throw new Error("RERANK_PROVIDER=voyage but VOYAGE_API_KEY is not set.");
    cached = voyage(apiKey);
  } else {
    cached = local();
  }
  return cached;
}

export function resetReranker(): void {
  cached = null;
  pipelinePromise = null;
}

/**
 * OFF by default — measured, not assumed.
 *
 * A/B on the 11-case real-corpus eval, local cross-encoder:
 *
 *   without   9/11 passed   3,247ms avg
 *   with      9/11 passed   5,132ms avg
 *
 * Identical quality on every axis — passed, answered, abstained, retrieval
 * misses, misgrounded — for 58% more latency. Per-query it helped one case and
 * broke another, so it is reordering rather than improving.
 *
 * Kept rather than deleted because the result is corpus-specific: this corpus
 * is small and already well separated by hybrid retrieval, which is the
 * situation where a reranker has least to add. On a larger or noisier corpus
 * the trade may invert. RERANK=1 turns it on; re-run the A/B before trusting
 * it, and prefer the hosted reranker (RERANK_PROVIDER=voyage) over the small
 * local model if quality is what you are after.
 */
export const rerankingEnabled = () => process.env.RERANK === "1";
