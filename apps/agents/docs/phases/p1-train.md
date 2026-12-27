# P1 — Train (ingestion)

**Goal:** turn a customer's website and documents into retrievable chunks.

## Why it gets the most time

Retrieval quality is entirely downstream of chunk quality, and **no model
rescues bad chunks**. This is where products in this category actually die —
not in the LLM call, which is an afternoon.

## Scope

**In** — website crawl, document upload (PDF/DOCX/TXT/MD), snippets, scheduled
re-sync.

**Out** — Notion/Confluence/Zendesk connectors, OpenAPI ingestion. All P1.5,
after the pipeline is proven on one real site.

## Approach

```
source ─▶ fetch ─▶ extract ─▶ clean ─▶ chunk ─▶ embed ─▶ upsert
```

**Fetch** — sitemap first, crawl as fallback. Respect `robots.txt`. Per-domain
concurrency cap. Headless browser only for JS-rendered pages; most don't need it.

**Clean** — strip nav, footer, cookie banners, sidebars. Boilerplate is
identical across every page, so it matches everything and eats top-k slots.
This step matters more than the embedding model.

**Chunk** — structure-aware. Split on headings, not fixed character windows.
Carry the heading path into the chunk text (`Transfers > Retries > ...`) so a
fragment knows its own context.

**Embed** — batch, cache by content hash.

**Re-sync** — scheduled. Content-hash each page; unchanged pages skip
re-embedding entirely. Most re-crawls should be nearly free.

Runs in a **separate worker pool** — a 10k-page crawl must not starve live
traffic. Per-tenant concurrency caps.

## Done when

Train → Content is real: add a website, watch it sync, see chunk counts, re-sync
picks up only what changed. No `setTimeout` fakes left in `ContentLibrary.tsx`.

## Watch out

- **Build against one real customer's site**, not a clean test fixture. Real
  sites have pagination, duplicate content, PDFs, and JS-only nav.
- Store the source URL and heading path on every chunk — citations depend on it,
  and agents won't trust an answer they can't verify.
- Crawl failures need to be visible in the UI. A silently half-synced knowledge
  base produces confidently wrong answers.
