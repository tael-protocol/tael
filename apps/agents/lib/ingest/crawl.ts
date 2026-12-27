/**
 * Sitemap-first crawler.
 *
 * Sitemaps are the author's own list of what matters — following one avoids
 * discovering pagination, tag archives, and faceted-search permutations that a
 * naive link crawl drowns in. Link crawling is the fallback, not the default.
 */

export type CrawlOptions = {
  maxPages?: number;
  /** Per-domain concurrency. Kept low — we are a guest on someone's site. */
  concurrency?: number;
  timeoutMs?: number;
};

export type CrawlPage = { url: string; html: string };

const UA = "TaelBot/1.0 (+https://tael.com/bot)";

async function get(url: string, timeoutMs: number): Promise<Response | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml" },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
    });
    return res.ok ? res : null;
  } catch {
    return null;
  }
}

/**
 * Minimal robots.txt: collect Disallow prefixes that apply to us. Not a full
 * implementation of the spec, but it honours the common case, which is the
 * part that matters for being a well-behaved crawler.
 */
async function disallowedPrefixes(origin: string, timeoutMs: number): Promise<string[]> {
  const res = await get(`${origin}/robots.txt`, timeoutMs);
  if (!res) return [];
  const body = await res.text();

  const prefixes: string[] = [];
  let applies = false;
  for (const raw of body.split("\n")) {
    const line = raw.split("#")[0].trim();
    const [field, ...rest] = line.split(":");
    const value = rest.join(":").trim();
    if (!value && !/^user-agent$/i.test(field)) continue;

    if (/^user-agent$/i.test(field)) {
      applies = value === "*" || value.toLowerCase() === "taelbot";
    } else if (applies && /^disallow$/i.test(field) && value) {
      prefixes.push(value);
    }
  }
  return prefixes;
}

/** Follows sitemap index files one level down. */
async function fromSitemaps(origin: string, timeoutMs: number): Promise<string[]> {
  const seen = new Set<string>();
  const queue = [`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`];
  const urls: string[] = [];

  while (queue.length && urls.length < 5000) {
    const sitemapUrl = queue.shift()!;
    if (seen.has(sitemapUrl)) continue;
    seen.add(sitemapUrl);

    const res = await get(sitemapUrl, timeoutMs);
    if (!res) continue;
    const xml = await res.text();

    const isIndex = /<sitemapindex/i.test(xml);
    for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
      const loc = m[1];
      if (isIndex) queue.push(loc);
      else urls.push(loc);
    }
  }
  return urls;
}

/** Same-origin links, normalised and de-fragmented. */
function linksFrom(html: string, base: string, origin: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/href\s*=\s*["']([^"'#]+)/gi)) {
    try {
      const u = new URL(m[1], base);
      if (u.origin !== origin) continue;
      if (/\.(png|jpe?g|gif|svg|webp|ico|css|js|zip|pdf|mp4|woff2?)$/i.test(u.pathname)) continue;
      u.hash = "";
      u.search = "";
      out.add(u.toString());
    } catch {
      // Malformed href — skip it rather than failing the page.
    }
  }
  return [...out];
}

export async function crawl(
  rootUrl: string,
  { maxPages = 200, concurrency = 4, timeoutMs = 15_000 }: CrawlOptions = {},
): Promise<CrawlPage[]> {
  const root = new URL(rootUrl.includes("://") ? rootUrl : `https://${rootUrl}`);
  const origin = root.origin;

  const blocked = await disallowedPrefixes(origin, timeoutMs);
  const allowed = (u: string) => {
    const path = new URL(u).pathname;
    return !blocked.some((p) => path.startsWith(p));
  };

  const sitemapUrls = (await fromSitemaps(origin, timeoutMs)).filter(allowed);

  /**
   * Scope the sitemap to the path the caller asked for.
   *
   * Without this, pointing at `site.com/docs/intro` indexes whatever the
   * sitemap happens to list first — in testing that meant crawling /community
   * while the docs were never touched. A root URL with a path is a statement of
   * intent, not just a starting point.
   *
   * The prefix is the containing directory, so `/docs/intro` scopes to `/docs/`
   * rather than to that one page.
   */
  const scope = root.pathname.replace(/\/[^/]*$/, "/");
  const inScope = scope === "/" ? sitemapUrls : sitemapUrls.filter((u) => new URL(u).pathname.startsWith(scope));

  /**
   * If the sitemap exists but nothing matches the requested path, fall back to
   * link-crawling from the root URL — NOT to the whole sitemap.
   *
   * Real sitemaps don't always list the URL you were given: this site lists
   * `/docs/<version>/getting-started/intro` while the unversioned path
   * redirects there. Falling back to the full sitemap silently indexed
   * `/community` for a request that asked for docs, which is the worst
   * outcome — a knowledge base that looks populated and answers about the
   * wrong thing. Starting from where the caller pointed respects the intent.
   */
  const useSitemap = inScope.length > 0;
  const frontier = useSitemap ? inScope : [root.toString()];
  const discovered = useSitemap;

  const visited = new Set<string>();
  const pages: CrawlPage[] = [];

  while (frontier.length && pages.length < maxPages) {
    const batch = frontier.splice(0, concurrency).filter((u) => !visited.has(u));
    batch.forEach((u) => visited.add(u));

    const results = await Promise.all(
      batch.map(async (url) => {
        const res = await get(url, timeoutMs);
        if (!res) return null;
        if (!(res.headers.get("content-type") ?? "").includes("html")) return null;
        return { url, html: await res.text() };
      }),
    );

    for (const page of results) {
      if (!page || pages.length >= maxPages) continue;
      pages.push(page);

      // Only expand the frontier when there was no sitemap to trust.
      if (!discovered) {
        for (const link of linksFrom(page.html, page.url, origin)) {
          if (!visited.has(link) && allowed(link)) frontier.push(link);
        }
      }
    }
  }

  return pages;
}
