/**
 * Ingestion sanity checks.
 *
 * The first test is the one that matters: it replays the exact numbers from the
 * extraction bug that shipped — 800 characters out of 314,000 bytes, on every
 * page — and asserts the pipeline now refuses instead of reporting success.
 *
 * The rest guard the other direction. A check that fires on healthy sites gets
 * disabled within a week, so most of these assert it stays quiet.
 *
 *   npx tsx --test lib/ingest/test/sanity.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { checkIngestion, type PageStat } from "../sanity";

const page = (htmlBytes: number, textChars: number, i = 0): PageStat => ({
  url: `https://acme.test/docs/${i}`,
  htmlBytes,
  textChars,
});

test("catches the extraction bug that shipped", () => {
  // Real numbers from the failure: a 314KB MDX docs page yielding ~800 chars
  // because the extractor only read a fixed tag list. The sync reported
  // success, the pill went green, and the knowledge base was empty.
  const pages = Array.from({ length: 25 }, (_, i) => page(314_000, 800, i));
  const result = checkIngestion(pages);

  assert.equal(result.ok, false, "the 0.25%-yield crawl was accepted as healthy");
  assert.match(result.reason ?? "", /Extracted only/);
  assert.ok(result.stats.medianYieldPct < 0.3);
});

test("catches a site whose markup is not understood at all", () => {
  const pages = Array.from({ length: 10 }, (_, i) => page(50_000, 10, i));
  const result = checkIngestion(pages);

  assert.equal(result.ok, false);
  assert.match(result.reason ?? "", /produced almost no text/);
});

test("catches an empty crawl", () => {
  const result = checkIngestion([]);
  assert.equal(result.ok, false);
  assert.match(result.reason ?? "", /no pages/);
});

test("passes a healthy crawl", () => {
  // Realistic ratio: markup, scripts and styles dominate, so a few percent of
  // text is normal and healthy.
  const pages = Array.from({ length: 20 }, (_, i) => page(60_000, 2_400, i));
  const result = checkIngestion(pages);

  assert.equal(result.ok, true, `healthy crawl rejected: ${result.reason}`);
  assert.equal(result.warnings.length, 0);
});

test("tolerates a few genuinely thin pages", () => {
  // Redirect stubs and index pages are normal. Firing on these would train
  // people to ignore the check, which is worse than not having it.
  const pages = [
    ...Array.from({ length: 15 }, (_, i) => page(60_000, 2_400, i)),
    page(5_000, 40, 98),
    page(5_000, 30, 99),
  ];
  const result = checkIngestion(pages);

  assert.equal(result.ok, true, "a couple of stub pages failed the whole crawl");
  assert.equal(result.warnings.length, 1, "thin pages should warn, not fail silently");
  assert.match(result.warnings[0], /2 of 17/);
});

test("does not fail a tiny crawl on yield alone", () => {
  // One or two pages is too small a sample to judge a ratio on — a single
  // code-heavy page can legitimately look sparse.
  const result = checkIngestion([page(400_000, 900, 0), page(400_000, 950, 1)]);
  assert.equal(result.ok, true, "a 2-page crawl was failed on a ratio");
});

test("reports stats even when it passes", () => {
  // The numbers matter for debugging a quality complaint later, so they are
  // returned on success too, not only on failure.
  const result = checkIngestion(Array.from({ length: 5 }, (_, i) => page(60_000, 2_400, i)));

  assert.equal(result.stats.pages, 5);
  assert.equal(result.stats.emptyPages, 0);
  assert.ok(result.stats.medianYieldPct > 0);
});
