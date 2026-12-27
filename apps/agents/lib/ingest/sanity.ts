/**
 * Ingestion sanity checks.
 *
 * Every ingestion bug found so far reported success: the crawl completed, the
 * status went `enabled`, chunk counts looked plausible, and the knowledge base
 * was nearly empty. Nothing threw, so nothing noticed.
 *
 *   - extraction returned 800 of 314,000 bytes on every page (tag-list
 *     assumption vs a div-based docs site)
 *   - keyword retrieval matched nothing for natural-language questions
 *   - the reranker scored every passage 1.0
 *
 * The common shape is a pipeline that cannot tell "produced nothing useful"
 * from "produced something". These checks close that gap for ingestion: they
 * assert the output is *plausible*, not merely that no exception was raised.
 *
 * A half-indexed knowledge base is worse than a failed one. A failed sync is
 * visible and someone fixes it; a half-indexed one answers confidently from
 * the 5% that made it in.
 */

export type PageStat = {
  url: string;
  /** Bytes of HTML fetched. */
  htmlBytes: number;
  /** Characters of text extracted after cleaning. */
  textChars: number;
};

export type SanityResult = {
  ok: boolean;
  /** Set when ok is false — surfaced on the source row and shown in the UI. */
  reason?: string;
  warnings: string[];
  stats: {
    pages: number;
    emptyPages: number;
    medianYieldPct: number;
  };
};

/**
 * Pages legitimately shorter than this are common (redirects, stubs, index
 * pages), so a single one proves nothing. The signal is the proportion.
 */
const EMPTY_TEXT_CHARS = 120;

/**
 * Fraction of pages yielding almost nothing before we call the crawl broken.
 *
 * Set high deliberately. The failure being caught is systemic — an extractor
 * that does not understand the site's markup fails on *every* page, not a few.
 * A lower threshold would fire on sites that genuinely have thin pages and
 * train people to ignore it.
 */
const MAX_EMPTY_RATIO = 0.6;

/**
 * Text as a share of HTML bytes. Real pages land well under 10% — markup,
 * scripts and inline styles dominate — so this is a floor for "we got
 * essentially nothing", not a quality measure.
 */
const SUSPICIOUS_YIELD_PCT = 0.3;

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

export function checkIngestion(pages: PageStat[]): SanityResult {
  const warnings: string[] = [];

  if (!pages.length) {
    return {
      ok: false,
      reason: "crawl returned no pages",
      warnings,
      stats: { pages: 0, emptyPages: 0, medianYieldPct: 0 },
    };
  }

  const empty = pages.filter((p) => p.textChars < EMPTY_TEXT_CHARS);
  const yields = pages
    .filter((p) => p.htmlBytes > 0)
    .map((p) => (p.textChars / p.htmlBytes) * 100);
  const medianYieldPct = median(yields);

  const stats = {
    pages: pages.length,
    emptyPages: empty.length,
    medianYieldPct: Number(medianYieldPct.toFixed(2)),
  };

  const emptyRatio = empty.length / pages.length;

  // Most pages yielded nothing — the extractor does not understand this site.
  if (emptyRatio > MAX_EMPTY_RATIO) {
    return {
      ok: false,
      reason:
        `${empty.length} of ${pages.length} pages produced almost no text. ` +
        `The site's markup may not be supported — nothing useful was indexed.`,
      warnings,
      stats,
    };
  }

  // Pages have content but we extracted a sliver of it. This is the exact
  // signature of the tag-list extraction bug: plausible chunk counts, 1% of
  // the actual page.
  if (medianYieldPct < SUSPICIOUS_YIELD_PCT && pages.length >= 3) {
    return {
      ok: false,
      reason:
        `Extracted only ${medianYieldPct.toFixed(2)}% of page content on average. ` +
        `Expected well above ${SUSPICIOUS_YIELD_PCT}% — most of this site was not indexed.`,
      warnings,
      stats,
    };
  }

  // Below the failure bar but worth surfacing rather than hiding.
  if (empty.length > 0) {
    warnings.push(`${empty.length} of ${pages.length} pages produced almost no text`);
  }

  return { ok: true, warnings, stats };
}
