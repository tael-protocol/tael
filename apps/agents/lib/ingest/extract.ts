import * as cheerio from "cheerio";

/**
 * HTML → an ordered list of blocks, each tagged with the heading path it sits
 * under.
 *
 * The heading path is what makes a chunk self-describing later: a fragment
 * reading "pass the header on every retry" is useless alone and precise under
 * "Transfers > Retries". We carry it into both the embedding text and the
 * citation.
 */

export type Block = {
  /** e.g. ["Transfers", "Retries"] — outermost heading first. */
  path: string[];
  text: string;
};

export type Extracted = {
  title: string | null;
  /**
   * `<link rel="canonical">`, when the page declares one.
   *
   * Sites routinely serve one page at several URLs (versioned and unversioned
   * paths, `/` and `/index`). Indexing each separately triples the embedding
   * spend and puts near-identical chunks in competition with each other in
   * top-k. Canonicalising collapses them to one document for free, using the
   * site's own declaration rather than a guess.
   */
  canonicalUrl: string | null;
  blocks: Block[];
};

/**
 * Stripped before extraction. Boilerplate is the single biggest retrieval
 * poison: it is byte-identical on every page, so it matches every query and
 * crowds real content out of top-k. Removing it beats any amount of prompt
 * tuning downstream.
 */
const CHROME = [
  "script", "style", "noscript", "iframe", "svg", "form",
  "nav", "header", "footer", "aside",
  '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
  '[aria-hidden="true"]',
  ".nav", ".navbar", ".sidebar", ".menu", ".breadcrumb",
  ".footer", ".header", ".cookie", ".banner", ".advertisement",
  "#nav", "#sidebar", "#footer", "#header",
  // Doc-site furniture. These sit *inside* <main>, so the container heuristic
  // below doesn't exclude them — "Was this page helpful?" was being indexed as
  // a retrievable chunk on every single page of a real site.
  ".feedback", ".page-feedback", ".rating", ".edit-page", ".pagination",
  "[data-feedback]", "[class*='feedback']", "[class*='was-this']",
].join(",");

/** Prefer a real content container when the page offers one. */
const MAIN = ["main", "article", '[role="main"]', "#content", ".content", ".markdown-body"];

/**
 * cheerio v1 does not re-export domhandler's element type, and the structural
 * shape is all this file needs: a tag name and enough identity to pass back to
 * the cheerio selector.
 */
type DomElement = { tagName?: string };

const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/**
 * Strip zero-width and bidi control characters before collapsing whitespace.
 *
 * Doc generators inject these as anchor-link markers, and they survive into
 * headings (a zero-width space before "Conduct of Meetings"), citations, and embeddings — where they
 * are invisible to a human reading the output but change the token stream.
 */
// Escaped, not literal: writing these characters directly into the source
// makes the regex unparseable and the file invisibly broken.
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

const clean = (s: string) => s.replace(INVISIBLE, "").replace(/\s+/g, " ").trim();

export function extract(html: string, pageUrl?: string): Extracted {
  const $ = cheerio.load(html);

  const title =
    clean($("meta[property='og:title']").attr("content") ?? "") ||
    clean($("title").first().text()) ||
    clean($("h1").first().text()) ||
    null;

  let canonicalUrl: string | null = null;
  const declared = $("link[rel='canonical']").attr("href");
  if (declared && pageUrl) {
    try {
      const resolved = new URL(declared, pageUrl);
      // Only honour same-origin canonicals. A cross-origin one would make us
      // store a URL we never fetched and cannot re-crawl.
      if (resolved.origin === new URL(pageUrl).origin) {
        resolved.hash = "";
        canonicalUrl = resolved.toString();
      }
    } catch {
      // Malformed canonical — fall back to the fetched URL.
    }
  }

  $(CHROME).remove();

  const root = MAIN.map((sel) => $(sel).first()).find((el) => el.length > 0) ?? $("body");

  const blocks: Block[] = [];
  // Index by heading level so an h2 resets everything below it but leaves the
  // h1 above intact — that's what produces a correct path rather than a flat list.
  const openHeadings: string[] = [];
  let buffer: string[] = [];

  const flush = () => {
    const text = clean(buffer.join(" "));
    buffer = [];
    if (text.length > 1) blocks.push({ path: [...openHeadings], text });
  };

  /**
   * Walk every element and read each one's OWN text nodes, rather than
   * selecting a fixed tag list.
   *
   * The previous version collected only from p/li/pre/td/… and assumed
   * semantic HTML. Measured against a real MDX docs site: `<main>` held 12,286
   * characters of text in exactly ONE `<p>`, so extraction returned ~800
   * characters — under 1% of the page — and every other page was being indexed
   * nearly empty. Retrieval cannot find what was never indexed, and nothing
   * about the failure was visible: the sync reported success and the pill went
   * green.
   *
   * Reading own-text-nodes rather than `.text()` is what makes this safe: a
   * wrapper div's `.text()` includes all its descendants, so emitting both
   * would duplicate the content at every nesting level. Own text nodes appear
   * exactly once, wherever they actually live.
   */
  const emitElement = (el: DomElement) => {
    const tag = el.tagName?.toLowerCase() ?? "";

    if (HEADINGS.has(tag)) {
      flush();
      const text = clean($(el as never).text());
      if (!text) return;
      const level = Number(tag[1]);
      openHeadings.length = Math.min(openHeadings.length, level - 1);
      openHeadings[level - 1] = text;
      // Levels can be skipped (h1 → h3); fill the hole so the path has no gaps.
      for (let i = 0; i < openHeadings.length; i++) openHeadings[i] ??= "";
      return;
    }

    // Code and tables are where API identifiers live — the exact strings agents
    // search for. Take the whole subtree so the chunker never splits an
    // endpoint path or header name, and don't descend into it again.
    if (tag === "pre" || tag === "table") {
      flush();
      const text = clean($(el as never).text());
      if (text) blocks.push({ path: openHeadings.filter(Boolean), text });
      return;
    }

    // This element's own text, excluding descendants.
    const own = clean(
      $(el as never)
        .contents()
        .filter((_, n) => n.type === "text")
        .text(),
    );
    if (own.length > 1) buffer.push(own);

    $(el as never).children().each((_, child) => emitElement(child as DomElement));
  };

  root.children().each((_, el) => emitElement(el as DomElement));
  flush();

  return {
    title,
    canonicalUrl,
    blocks: blocks.map((b) => ({ ...b, path: b.path.filter(Boolean) })),
  };
}

/** Stable hash of cleaned text — drives the skip-unchanged path on re-crawl. */
export async function contentHash(text: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}
