import { createHash } from "node:crypto";
import { eq, and, sql as dsql } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { gap } from "@/db/schema";
import { getEmbedder } from "@/lib/ingest/embed";
import type { Hit } from "@/lib/retrieval/search";

/**
 * Recording what we could not answer.
 *
 * This is the seam between P6 and P7: every `unknown` and every filed ticket
 * lands here, deduped, with an embedding and the page retrieval ranked first.
 * Clustering then reads from one table instead of re-deriving the history.
 *
 * Dedup happens here rather than at cluster time on purpose. One looping agent
 * asking the same question 400 times must appear as one gap of weight 400, not
 * 400 gaps — otherwise it drowns out every real signal in the Suggestions feed.
 */

export type RecordGap = {
  kind: "unknown" | "ticket";
  text: string;
  channel?: "website" | "agent_http" | "email" | "discord" | "telegram" | "preview" | null;
  conversationId?: string | null;
  ticketId?: string | null;
  /** What retrieval returned. The top hit is usually the page that should have covered it. */
  hits?: Pick<Hit, "url">[];
};

/**
 * Normalise before hashing.
 *
 * Agents vary a question by an id or a timestamp while the underlying gap is
 * identical — "where is order A-77" and "where is order B-12" are the same
 * documentation hole. Stripping digits and punctuation is crude, but it is the
 * difference between a Suggestions feed and a log.
 */
export function fingerprint(text: string): string {
  const normalised = text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, " ")
    // Split on punctuation first, so "A-77" becomes the two tokens "a" and
    // "77" rather than surviving as one.
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((token) => {
      if (!token) return false;
      // Anything with a digit in it is an identifier, a version, or a count —
      // "v1", "77", "2024". None of them distinguish one gap from another.
      if (/\d/.test(token)) return false;
      /**
       * Single letters go too. After the digits are stripped from "A-77" and
       * "B-12" all that remains is "a" and "b", and keeping them would make
       * two identical questions hash differently — which is exactly the
       * loop-becomes-N-gaps failure this function exists to prevent. The only
       * real single-letter English words are "a" and "I", both stopwords.
       */
      return token.length > 1;
    })
    .join(" ");

  return createHash("sha256").update(normalised).digest("hex").slice(0, 32);
}

/**
 * Record a gap, or bump the one that already exists.
 *
 * Never throws into the caller's path. A failure to record analytics must not
 * fail the answer the visitor is waiting on — this is bookkeeping, and the
 * conversation is the product.
 */
export async function recordGap(workspaceId: string, input: RecordGap): Promise<void> {
  const text = input.text.trim().slice(0, 2000);
  if (text.length < 8) return;

  try {
    const fp = fingerprint(text);
    const nearestUrl = input.hits?.[0]?.url ?? null;

    const bumped = await withWorkspace(workspaceId, (tx) =>
      tx
        .update(gap)
        .set({ occurrences: dsql`${gap.occurrences} + 1`, lastSeenAt: new Date() })
        .where(and(eq(gap.workspaceId, workspaceId), eq(gap.fingerprint, fp)))
        .returning({ id: gap.id }),
    );
    if (bumped.length) return;

    // Only embed when it is genuinely new. Re-embedding a looping agent's
    // question 400 times is pure cost for an identical vector.
    const [embedding] = await getEmbedder().embed([text], "query");

    await withWorkspace(workspaceId, (tx) =>
      tx
        .insert(gap)
        .values({
          workspaceId,
          kind: input.kind,
          text,
          fingerprint: fp,
          embedding,
          channel: input.channel ?? null,
          conversationId: input.conversationId ?? null,
          ticketId: input.ticketId ?? null,
          nearestUrl,
        })
        // A concurrent writer may have inserted between the update and here.
        .onConflictDoUpdate({
          target: [gap.workspaceId, gap.fingerprint],
          set: { occurrences: dsql`${gap.occurrences} + 1`, lastSeenAt: new Date() },
        }),
    );
  } catch (err) {
    console.error("[analyze] could not record gap:", err);
  }
}
