import type { Block } from "./extract";

/**
 * Blocks → retrievable chunks.
 *
 * Split on structure, never on a fixed character window. A window cuts
 * mid-sentence and mid-identifier, and `Idempotency-` + `Key` retrieves for
 * neither query. Blocks are atomic here: a chunk is a run of whole blocks under
 * one heading path.
 */

export type DraftChunk = {
  heading: string | null;
  text: string;
  tokens: number;
  ordinal: number;
};

/** Target size. Big enough to carry an explanation, small enough that top-k stays specific. */
const TARGET_TOKENS = 450;
const MAX_TOKENS = 700;

/**
 * ~4 chars per token. Deliberately a heuristic: the real tokenizer is a network
 * call, and this only decides where to cut. Retrieval quality is insensitive to
 * being 10% off on chunk size; it is very sensitive to cutting mid-sentence.
 */
export const estimateTokens = (s: string) => Math.ceil(s.length / 4);

const headingOf = (path: string[]) => (path.length ? path.join(" > ") : null);

export function chunkBlocks(blocks: Block[]): DraftChunk[] {
  const out: DraftChunk[] = [];
  let buf: Block[] = [];
  let bufTokens = 0;

  const flush = () => {
    if (!buf.length) return;
    const heading = headingOf(buf[0].path);
    const body = buf.map((b) => b.text).join("\n\n");
    // The heading path is prepended to the embedded text, not just stored
    // alongside it — the embedding should encode where the passage lives.
    const text = heading ? `${heading}\n\n${body}` : body;
    out.push({ heading, text, tokens: estimateTokens(text), ordinal: out.length });
    buf = [];
    bufTokens = 0;
  };

  for (const block of blocks) {
    const tokens = estimateTokens(block.text);

    // A single oversized block (a long code sample, a dense table) can't be
    // merged with anything. Emit it alone rather than splitting it — half an
    // API example retrieves for nothing.
    if (tokens > MAX_TOKENS) {
      flush();
      const heading = headingOf(block.path);
      out.push({
        heading,
        text: heading ? `${heading}\n\n${block.text}` : block.text,
        tokens,
        ordinal: out.length,
      });
      continue;
    }

    // A heading change is a topic change. Starting a fresh chunk keeps a
    // passage from carrying a heading it doesn't belong to.
    const pathChanged = buf.length > 0 && headingOf(buf[0].path) !== headingOf(block.path);
    if (pathChanged || bufTokens + tokens > TARGET_TOKENS) flush();

    buf.push(block);
    bufTokens += tokens;
  }
  flush();

  return out.map((c, i) => ({ ...c, ordinal: i }));
}
