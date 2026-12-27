import { eq, desc, isNotNull, and, sql as dsql } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { gap, cluster, type Gap } from "@/db/schema";

/**
 * Grouping gaps into the thing we actually sell.
 *
 * "213 agents failed at this exact step this week" is the output. Getting
 * there needs three properties, in order:
 *
 *   1. **Dedup first.** Handled upstream in gaps.ts. One looping agent must
 *      arrive as a single gap of weight 400, never 400 gaps — otherwise it
 *      dominates every cluster and the feed is a log of one bot.
 *   2. **Weight by occurrences, not members.** A cluster of 3 distinct
 *      questions asked 200 times each matters far more than 50 asked once.
 *   3. **Always attach a page.** A cluster with no suggested action is a
 *      complaint. `suggestedUrl` is what makes it a Suggestion.
 */

/**
 * Cosine similarity above which two gaps are "the same question".
 *
 * **Measured, and the margin is thin.** `npm run analyze:calibrate` scores
 * question pairs where the right grouping is known. On bge-small-en-v1.5:
 *
 *   should merge      0.656 – 0.881
 *   should stay apart 0.390 – 0.654
 *
 * That is 0.002 of daylight. It is enough to pick a cutoff but it is not a
 * safety margin — the hard pairs are ones sharing a noun and differing in
 * problem ("why does my webhook retry" vs "what is the webhook signature
 * algorithm"), and an embedding model keyed on topic puts those almost exactly
 * where it puts two phrasings of one question. **A single global cosine
 * threshold does not fully separate them**, and no amount of tuning this
 * number will change that. The real fix is a reranker or a cheap LLM pass on
 * borderline pairs; this is the honest first version.
 *
 * 0.66 errs toward splitting. A false split understates frequency, which is
 * recoverable; a false merge produces a Suggestion pointing at the wrong page,
 * and a customer who acts on one stops trusting the feed.
 *
 * Two earlier values are worth recording: 0.82 by intuition (would have missed
 * six of seven real merges) and 0.62 from a first calibration whose
 * "different" pairs were all easy — it shipped a live run where webhook
 * retries and webhook signatures merged into one cluster. The fixture is the
 * thing that matters, not the number.
 */
export const SIMILARITY_THRESHOLD = Number(process.env.CLUSTER_THRESHOLD ?? 0.66);


export type ClusterResult = {
  clusters: number;
  gapsPlaced: number;
  largest: number;
};

/**
 * Rebuild every cluster for a workspace from scratch.
 *
 * A full rebuild rather than incremental placement, because incremental
 * clustering drifts: a gap placed early against a sparse centroid stays
 * wherever it first landed, and the grouping slowly stops reflecting the data.
 * The gap set per workspace is small enough that rebuilding is cheap, and
 * correct beats clever here.
 */
export async function rebuildClusters(workspaceId: string): Promise<ClusterResult> {
  const gaps = await withWorkspace(workspaceId, (tx) =>
    tx
      .select()
      .from(gap)
      .where(and(eq(gap.workspaceId, workspaceId), isNotNull(gap.embedding)))
      // Heaviest first: the busiest gap seeds its cluster, so the centroid
      // starts where the mass is rather than on an outlier.
      .orderBy(desc(gap.occurrences), desc(gap.lastSeenAt)),
  );

  const groups = group(gaps);

  await withWorkspace(workspaceId, async (tx) => {
    // Detach before deleting: gap.cluster_id is ON DELETE SET NULL, but doing
    // it explicitly keeps the intent obvious and the order deterministic.
    await tx.update(gap).set({ clusterId: null }).where(eq(gap.workspaceId, workspaceId));
    await tx.delete(cluster).where(eq(cluster.workspaceId, workspaceId));

    for (const members of groups) {
      const weight = members.reduce((sum, m) => sum + m.occurrences, 0);

      const [row] = await tx
        .insert(cluster)
        .values({
          workspaceId,
          // The heaviest member is the most representative phrasing, and a real
          // question reads better in the feed than a generated summary.
          label: members[0].text.slice(0, 200),
          centroid: centroidOf(members),
          weight,
          memberCount: members.length,
          suggestedUrl: commonestUrl(members),
          firstSeenAt: earliest(members),
          lastSeenAt: latest(members),
        })
        .returning({ id: cluster.id });

      await tx
        .update(gap)
        .set({ clusterId: row.id })
        .where(dsql`${gap.id} in ${members.map((m) => m.id)}`);
    }
  });

  return {
    clusters: groups.length,
    gapsPlaced: gaps.length,
    largest: groups.reduce((max, g) => Math.max(max, g.length), 0),
  };
}

/**
 * Single-pass greedy grouping against running centroids.
 *
 * Not the most sophisticated clustering available, and deliberately so: the
 * result has to be explainable to a support lead looking at the feed. "These
 * questions are all within X of each other" is defensible; the output of a
 * tuned density algorithm is not, and nobody will trust a Suggestion they
 * cannot interrogate.
 */
export function group(gaps: Gap[], threshold = SIMILARITY_THRESHOLD): Gap[][] {
  /**
   * A gap must also resemble the cluster's *seed*, not just its centroid.
   *
   * Without this, clusters chain: A pulls in B, the centroid shifts toward B,
   * and C — which is nothing like A — joins because it is close to the moved
   * centroid. Anchoring to the seed bounds how far a cluster can walk away
   * from the question that started it. Slightly looser than the centroid
   * check, since the seed is one point rather than an average.
   */
  const seedThreshold = threshold - 0.04;
  const groups: { members: Gap[]; centroid: number[]; seed: number[] }[] = [];

  for (const g of gaps) {
    const embedding = g.embedding as number[] | null;
    if (!embedding) continue;

    let best: { index: number; score: number } | null = null;

    for (let i = 0; i < groups.length; i++) {
      const toCentroid = cosine(embedding, groups[i].centroid);
      if (toCentroid < threshold) continue;
      // And it must still resemble the question that started the cluster.
      if (cosine(embedding, groups[i].seed) < seedThreshold) continue;

      if (!best || toCentroid > best.score) best = { index: i, score: toCentroid };
    }

    if (best) {
      const target = groups[best.index];
      target.members.push(g);
      target.centroid = mean(target.members);
    } else {
      groups.push({ members: [g], centroid: embedding, seed: embedding });
    }
  }

  return groups.map((g) => g.members);
}

/**
 * The page that should have covered this.
 *
 * Taken from what retrieval actually ranked first across the members — the
 * page the search engine thought was closest is, almost by definition, the
 * page a reader would have landed on and found wanting.
 */
function commonestUrl(members: Gap[]): string | null {
  const counts = new Map<string, number>();
  let total = 0;

  for (const m of members) {
    if (!m.nearestUrl) continue;
    counts.set(m.nearestUrl, (counts.get(m.nearestUrl) ?? 0) + m.occurrences);
    total += m.occurrences;
  }

  let best: string | null = null;
  let bestCount = 0;
  for (const [url, count] of counts) {
    if (count > bestCount) {
      best = url;
      bestCount = count;
    }
  }

  /**
   * Only suggest a page the cluster actually agrees on.
   *
   * When five variants each surface a different page, the "winner" won with a
   * single vote and is noise. Pointing a docs team at a page chosen that way
   * is worse than pointing them nowhere — they open it, find nothing relevant,
   * and stop trusting the feed. "No page came close" is a real finding: it
   * usually means the topic is missing entirely rather than covered badly.
   */
  return total > 0 && bestCount / total >= MIN_URL_AGREEMENT ? best : null;
}

/** Fraction of a cluster's weight that must point at one page to suggest it. */
const MIN_URL_AGREEMENT = 0.4;

function centroidOf(members: Gap[]): number[] {
  return mean(members);
}

function mean(members: Gap[]): number[] {
  const vectors = members.map((m) => m.embedding as number[]).filter(Boolean);
  const out = new Array(vectors[0].length).fill(0);
  for (const v of vectors) {
    for (let i = 0; i < v.length; i++) out[i] += v[i];
  }
  for (let i = 0; i < out.length; i++) out[i] /= vectors.length;
  return out;
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

function earliest(members: Gap[]): Date {
  return members.reduce((min, m) => (m.firstSeenAt < min ? m.firstSeenAt : min), members[0].firstSeenAt);
}

function latest(members: Gap[]): Date {
  return members.reduce((max, m) => (m.lastSeenAt > max ? m.lastSeenAt : max), members[0].lastSeenAt);
}

/* ─────────────────────────── reading ─────────────────────────── */

export type Suggestion = {
  id: string;
  label: string;
  weight: number;
  memberCount: number;
  suggestedUrl: string | null;
  status: "open" | "addressed" | "dismissed";
  lastSeenAt: string;
  /** The question variants, so a reader can see what was actually asked. */
  variants: { text: string; occurrences: number; kind: "unknown" | "ticket" }[];
};

export async function listSuggestions(
  workspaceId: string,
  limit = 50,
): Promise<Suggestion[]> {
  const rows = await withWorkspace(workspaceId, (tx) =>
    tx
      .select()
      .from(cluster)
      .where(eq(cluster.workspaceId, workspaceId))
      // Frequency first, recency to break ties — a big cluster that stopped
      // happening last month matters less than one still happening today.
      .orderBy(desc(cluster.weight), desc(cluster.lastSeenAt))
      .limit(limit),
  );

  if (!rows.length) return [];

  const members = await withWorkspace(workspaceId, (tx) =>
    tx
      .select({
        clusterId: gap.clusterId,
        text: gap.text,
        occurrences: gap.occurrences,
        kind: gap.kind,
      })
      .from(gap)
      .where(and(eq(gap.workspaceId, workspaceId), isNotNull(gap.clusterId)))
      .orderBy(desc(gap.occurrences)),
  );

  const byCluster = new Map<string, Suggestion["variants"]>();
  for (const m of members) {
    if (!m.clusterId) continue;
    const list = byCluster.get(m.clusterId) ?? [];
    // Five is enough to recognise the shape of a cluster; a full dump turns
    // the feed into the log it is supposed to replace.
    if (list.length < 5) list.push({ text: m.text, occurrences: m.occurrences, kind: m.kind });
    byCluster.set(m.clusterId, list);
  }

  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    weight: row.weight,
    memberCount: row.memberCount,
    suggestedUrl: row.suggestedUrl,
    status: row.status,
    lastSeenAt: row.lastSeenAt.toISOString(),
    variants: byCluster.get(row.id) ?? [],
  }));
}

export async function setClusterStatus(
  workspaceId: string,
  id: string,
  status: "open" | "addressed" | "dismissed",
): Promise<boolean> {
  const updated = await withWorkspace(workspaceId, (tx) =>
    tx
      .update(cluster)
      .set({ status })
      .where(and(eq(cluster.workspaceId, workspaceId), eq(cluster.id, id)))
      .returning({ id: cluster.id }),
  );
  return updated.length > 0;
}
