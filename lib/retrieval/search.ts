import { sql as dsql } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { embedBatched } from "@/lib/ingest/embed";
import { getReranker, rerankingEnabled } from "./rerank";

/**
 * Hybrid retrieval: semantic + keyword, fused.
 *
 * Neither half is sufficient on its own.
 *
 *   Vector search understands "how do I stop double charges" → a passage about
 *   idempotency, with no shared words. It is weak on exact strings: an
 *   embedding of `idempotency_key_required` sits near every other error code.
 *
 *   Keyword search nails exact strings and nothing else. It cannot connect
 *   "double charges" to "idempotency" at all.
 *
 * Agents disproportionately ask about identifiers — error codes, header names,
 * endpoint paths — which is precisely the case vector search handles worst, and
 * that audience is the differentiator. So both run, always, and the ranks are
 * fused.
 */

export type Hit = {
  chunkId: string;
  documentId: string;
  url: string;
  title: string | null;
  heading: string | null;
  text: string;
  /** Fused rank score. Comparable within one result set, not across queries. */
  score: number;
  /** Which retriever(s) surfaced it — useful when debugging a bad answer. */
  via: ("vector" | "keyword")[];
};

export type SearchOptions = {
  /** Final result count handed to the model. */
  limit?: number;
  /** Candidates pulled from each retriever before fusion. */
  candidates?: number;
  /**
   * Max chunks any single document may contribute to the final result.
   * Stops one page monopolising the context budget.
   */
  perDocument?: number;
  /** Skip the cross-encoder. Used by the eval to measure its contribution. */
  rerank?: boolean;
};

/**
 * Reciprocal Rank Fusion.
 *
 * Combines ranked lists without needing their scores to be comparable — cosine
 * distance and ts_rank are on entirely different scales, and normalising them
 * against each other requires tuning that drifts as the corpus changes. RRF
 * only reads positions, so it needs no tuning at all.
 *
 * k=60 is the value from the original paper and the usual default. It damps the
 * difference between ranks 1 and 2 so one retriever being confidently wrong
 * cannot dominate the fused list.
 */
const RRF_K = 60;

export async function search(
  workspaceId: string,
  query: string,
  { limit = 8, candidates = 30, perDocument = 3, rerank }: SearchOptions = {},
): Promise<Hit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const useRerank = rerank ?? rerankingEnabled();

  /**
   * Pull a wider shortlist when reranking, then cut to `limit` after scoring.
   *
   * Reranking can only reorder what retrieval handed it — a passage outside
   * the shortlist is unreachable no matter how relevant it is. Widening the
   * shortlist is what gives the cross-encoder something to rescue.
   */
  const shortlist = useRerank ? Math.max(limit * 3, 24) : limit;

  // "query", not "document" — Voyage encodes the two asymmetrically, and using
  // the wrong input_type measurably degrades retrieval.
  const [queryVector] = await embedBatched([trimmed], "query");

  const rows = await withWorkspace(workspaceId, async (tx) => {
    /**
     * Both retrievers run in one statement so the planner sees the whole job
     * and we pay one round trip. RLS applies to each branch independently —
     * the CTEs cannot reach outside the tenant.
     */
    const result = await tx.execute(dsql`
      with vector_hits as (
        select
          c.id,
          row_number() over (order by c.embedding <=> ${JSON.stringify(queryVector)}::vector) as rank
        from chunk c
        where c.embedding is not null
        order by c.embedding <=> ${JSON.stringify(queryVector)}::vector
        limit ${candidates}
      ),
      /**
       * Terms are OR'd, then ranked — not AND'd.
       *
       * websearch_to_tsquery ANDs every term, so
       *   "What are the core features an MCP server can expose?"
       * becomes 'core' & 'featur' & 'mcp' & 'server' & 'expos' and matches
       * nothing, because no single chunk contains all five. Measured on a real
       * 480-chunk corpus: 0 matches AND'd, 385 OR'd.
       *
       * That made hybrid retrieval silently vector-only for every
       * natural-language question. It went unnoticed because the fixture tests
       * used short identifier lookups ("idempotency_key_required"), which are
       * the one shape where ANDing works.
       *
       * Lexemes come from to_tsvector rather than client-side splitting, so
       * stemming and stop-word removal match the index exactly and the query
       * is built by Postgres rather than by string concatenation.
       */
      query_terms as (
        select array_to_string(
          tsvector_to_array(to_tsvector('english', ${trimmed})), ' | '
        ) as expr
      ),
      keyword_hits as (
        select
          c.id,
          row_number() over (
            order by ts_rank(c.search_vector, to_tsquery('english', q.expr)) desc
          ) as rank
        from chunk c, query_terms q
        where q.expr <> ''
          and c.search_vector @@ to_tsquery('english', q.expr)
        order by ts_rank(c.search_vector, to_tsquery('english', q.expr)) desc
        limit ${candidates}
      ),
      fused as (
        select
          coalesce(v.id, k.id) as id,
          coalesce(1.0 / (${RRF_K} + v.rank), 0) + coalesce(1.0 / (${RRF_K} + k.rank), 0) as score,
          (v.id is not null) as via_vector,
          (k.id is not null) as via_keyword
        from vector_hits v
        full outer join keyword_hits k on v.id = k.id
      ),
      /**
       * Cap how many chunks any one document contributes.
       *
       * Measured without this: a single page supplied 4 of the top 5 results
       * for one query — adjacent chunks of the same section all scoring
       * similarly — which crowded out the page that actually answered it.
       * Top-k is a context budget, and spending most of it on one section is
       * the retrieval equivalent of reading the same paragraph four times.
       *
       * A blunt per-document cap rather than full MMR: it costs one window
       * function, needs no tuning, and addresses the failure actually observed.
       * MMR is the upgrade if diversity turns out to need more than this.
       */
      ranked as (
        select
          f.id, f.score, f.via_vector, f.via_keyword,
          c.heading, c.text, c.document_id,
          row_number() over (partition by c.document_id order by f.score desc) as per_doc
        from fused f
        join chunk c on c.id = f.id
      )
      select
        r.id            as chunk_id,
        r.score         as score,
        r.via_vector    as via_vector,
        r.via_keyword   as via_keyword,
        r.heading       as heading,
        r.text          as text,
        d.id            as document_id,
        d.url           as url,
        d.title         as title
      from ranked r
      join document d on d.id = r.document_id
      where r.per_doc <= ${perDocument}
      order by r.score desc
      limit ${shortlist}
    `);

    return result as unknown as {
      chunk_id: string;
      score: string | number;
      via_vector: boolean;
      via_keyword: boolean;
      heading: string | null;
      text: string;
      document_id: string;
      url: string;
      title: string | null;
    }[];
  });

  const hits: Hit[] = rows.map((r) => ({
    chunkId: r.chunk_id,
    documentId: r.document_id,
    url: r.url,
    title: r.title,
    heading: r.heading,
    text: r.text,
    score: Number(r.score),
    via: [
      ...(r.via_vector ? (["vector"] as const) : []),
      ...(r.via_keyword ? (["keyword"] as const) : []),
    ],
  }));

  if (!useRerank || hits.length <= 1) return hits.slice(0, limit);

  try {
    const scores = await getReranker().score(trimmed, hits.map((h) => h.text));
    return hits
      .map((h, i) => ({ ...h, score: scores[i] ?? 0 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  } catch (err) {
    /**
     * Degrade to the fused order rather than failing the query.
     *
     * Reranking is a quality improvement, not a correctness requirement — a
     * model that fails to load should cost relevance, never the answer. The
     * warning matters though: silent degradation would look like an
     * unexplained quality regression later.
     */
    console.warn(`[rerank] failed, falling back to fused order: ${err instanceof Error ? err.message : err}`);
    return hits.slice(0, limit);
  }
}
