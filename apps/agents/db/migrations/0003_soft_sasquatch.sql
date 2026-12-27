-- Switch to the local bge-small embedder (384 dims).
--
-- Vectors from different models are NOT comparable, so existing embeddings are
-- meaningless in the new space rather than merely lower-quality. Clearing them
-- is the honest move: a NULL embedding is visibly un-indexed and skipped by
-- retrieval, whereas a stale one silently returns wrong neighbours forever.
--
-- Re-sync each source to repopulate.
UPDATE "chunk" SET "embedding" = NULL;--> statement-breakpoint
ALTER TABLE "chunk" ALTER COLUMN "embedding" SET DATA TYPE vector(384);