/**
 * Embeddings.
 *
 * The one place we call a non-Anthropic model (Anthropic has no embeddings
 * endpoint), so it sits behind an interface — this is the component most
 * likely to be swapped.
 *
 * Changing provider or model changes the vector space: every existing chunk
 * must be re-embedded, and until it is, old and new vectors are not comparable.
 * Treat it as a migration, not a config change.
 */

/**
 * Must match the `vector(n)` column in db/schema.ts.
 *
 * Changing this is a migration, not a config tweak: vectors from different
 * models are not comparable, so every chunk must be re-embedded and the column
 * altered. Both are driven from this constant so they cannot drift apart.
 *
 *   local  bge-small-en-v1.5   384   ~130MB, fast — the development default
 *   local  bge-large-en-v1.5  1024   ~1.3GB, slower to fetch, better quality
 *   voyage voyage-3           1024   production
 */
export const EMBEDDING_DIMENSIONS = Number(process.env.EMBEDDING_DIMENSIONS ?? 384);

export type Embedder = {
  name: string;
  embed(texts: string[], kind: "document" | "query"): Promise<number[][]>;
};

const VOYAGE_MODEL = "voyage-3";

/**
 * Voyage asymmetrically encodes documents and queries — passing the wrong
 * input_type measurably degrades retrieval, so the call site must say which
 * it is rather than defaulting.
 */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Retries on 429 and 5xx with exponential backoff, honouring Retry-After.
 *
 * Rate limits are not an edge case here: a crawl of a few hundred pages is
 * hundreds of embedding requests back to back, and that is the normal path.
 * Without this, one 429 mid-crawl fails the whole source and leaves a
 * half-indexed knowledge base — the exact state that produces confidently
 * wrong answers.
 */
const MAX_ATTEMPTS = 6;

const voyage = (apiKey: string): Embedder => ({
  name: `voyage:${VOYAGE_MODEL}`,
  async embed(texts, kind) {
    if (!texts.length) return [];

    let lastError = "";
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const res = await fetch("https://api.voyageai.com/v1/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: VOYAGE_MODEL,
          input: texts,
          input_type: kind,
          output_dimension: EMBEDDING_DIMENSIONS,
        }),
      });

      if (res.ok) {
        const body = (await res.json()) as { data: { index: number; embedding: number[] }[] };
        // Order is documented but not guaranteed — sort by index rather than trust it.
        return body.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
      }

      lastError = (await res.text()).slice(0, 300);

      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt === MAX_ATTEMPTS - 1) {
        throw new Error(`voyage ${res.status}: ${lastError}`);
      }

      // Honour the server's own guidance when it gives any; otherwise back off
      // from 2s, which clears a 3-requests-per-minute floor within a few tries.
      const retryAfter = Number(res.headers.get("retry-after"));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : Math.min(2000 * 2 ** attempt, 30_000);

      console.warn(`[embed] voyage ${res.status}, retrying in ${Math.round(waitMs / 1000)}s`);
      await sleep(waitMs);
    }

    throw new Error(`voyage: exhausted retries: ${lastError}`);
  },
});

/**
 * Local embeddings — the default when no API key is set.
 *
 * Runs on-device: no API key, no rate limit, no network after the first load.
 * Quality is below voyage-3 but genuinely semantic, which is the property that
 * matters — unlike a hash, it retrieves passages that share meaning rather than
 * words.
 *
 * bge-small is the default because iteration speed beats peak quality while
 * developing: ~130MB and fast, against ~1.3GB for bge-large. Set
 * LOCAL_EMBED_MODEL + EMBEDDING_DIMENSIONS together to switch.
 */
const LOCAL_MODEL = process.env.LOCAL_EMBED_MODEL ?? "Xenova/bge-small-en-v1.5";

/**
 * BGE was trained with an instruction prefix on the query side only. Omitting
 * it measurably degrades retrieval — the same asymmetry Voyage expresses
 * through input_type.
 */
const BGE_QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";

type FeatureExtractor = (
  texts: string[],
  opts: { pooling: "cls" | "mean"; normalize: boolean },
) => Promise<{ tolist(): number[][] }>;

let pipelinePromise: Promise<FeatureExtractor> | null = null;

function loadLocal(): Promise<FeatureExtractor> {
  if (!pipelinePromise) {
    pipelinePromise = (async () => {
      const { pipeline } = await import("@huggingface/transformers");
      console.warn(`[embed] loading ${LOCAL_MODEL} (first run downloads the model, then cached)`);
      return (await pipeline("feature-extraction", LOCAL_MODEL)) as unknown as FeatureExtractor;
    })();
  }
  return pipelinePromise;
}

const local = (): Embedder => ({
  name: `local:${LOCAL_MODEL}`,
  async embed(texts, kind) {
    if (!texts.length) return [];
    const extract = await loadLocal();
    const input = kind === "query" ? texts.map((t) => BGE_QUERY_PREFIX + t) : texts;

    // CLS pooling + L2 normalisation is what BGE expects; mean pooling here
    // produces vectors that are valid-looking and measurably worse.
    const output = await extract(input, { pooling: "cls", normalize: true });
    const vectors = output.tolist();

    if (vectors[0]?.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(
        `${LOCAL_MODEL} returned ${vectors[0]?.length} dimensions, schema expects ` +
          `${EMBEDDING_DIMENSIONS}. Set EMBEDDING_DIMENSIONS to match, migrate the ` +
          `chunk.embedding column, and re-embed — vectors from different models ` +
          `are not comparable.`,
      );
    }
    return vectors;
  },
});

let cached: Embedder | null = null;

/**
 * Local is the default; Voyage is opt-in via EMBED_PROVIDER=voyage.
 *
 * Deliberately not "use the API key if one happens to be present": a key in
 * .env.local would otherwise silently route every development query through a
 * rate-limited paid endpoint. Switching providers should be a decision, not a
 * side effect of which variables are set.
 */
export function getEmbedder(): Embedder {
  if (cached) return cached;

  const provider = process.env.EMBED_PROVIDER ?? (process.env.NODE_ENV === "production" ? "voyage" : "local");

  if (provider === "voyage") {
    const apiKey = process.env.VOYAGE_API_KEY;
    if (!apiKey) throw new Error("EMBED_PROVIDER=voyage but VOYAGE_API_KEY is not set.");
    cached = voyage(apiKey);
    return cached;
  }

  cached = local();
  return cached;
}

/** Tests that swap providers need to drop the memoised instance. */
export function resetEmbedder(): void {
  cached = null;
  pipelinePromise = null;
}

/**
 * Batch by token budget, not by item count.
 *
 * Fixed-count batching is wrong whenever chunk sizes vary: 64 short chunks is a
 * small request and 64 long ones can exceed a provider's per-minute token
 * budget in a single call — which no retry can fix, because the request is too
 * big rather than too frequent. Capping tokens makes the request shape
 * predictable regardless of what the corpus looks like.
 *
 * EMBED_MAX_BATCH_TOKENS exists because the ceiling is account-dependent:
 * Voyage's free tier allows 10K tokens/minute, paid tiers far more.
 */
const MAX_BATCH_TOKENS = Number(process.env.EMBED_MAX_BATCH_TOKENS ?? 8000);
const MAX_BATCH_ITEMS = 64;

export async function embedBatched(
  texts: string[],
  kind: "document" | "query",
): Promise<number[][]> {
  const embedder = getEmbedder();
  const out: number[][] = [];

  let batch: string[] = [];
  let batchTokens = 0;

  const flush = async () => {
    if (!batch.length) return;
    out.push(...(await embedder.embed(batch, kind)));
    batch = [];
    batchTokens = 0;
  };

  for (const text of texts) {
    const tokens = Math.ceil(text.length / 4);
    if (batch.length && (batchTokens + tokens > MAX_BATCH_TOKENS || batch.length >= MAX_BATCH_ITEMS)) {
      await flush();
    }
    batch.push(text);
    batchTokens += tokens;
  }
  await flush();

  return out;
}
