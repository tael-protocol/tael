import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  integer,
  index,
  uniqueIndex,
  vector,
  customType,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { EMBEDDING_DIMENSIONS } from "@/lib/ingest/embed";

/**
 * Postgres full-text vector. Drizzle has no native tsvector type, and we want
 * the database to maintain it rather than the application — a generated column
 * can never drift out of sync with the text it indexes.
 */
const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

/**
 * P0 — tenancy only. Content, conversations, and events arrive in P1/P2.
 *
 * Every tenant-owned table carries `workspaceId` and is protected by RLS
 * (see db/rls.sql). Application-level scoping is the convention; RLS is the
 * guarantee — a forgotten WHERE clause returns zero rows instead of another
 * tenant's data.
 */

/** The tenant: a company using Tael. Not itself tenant-scoped. */
export const workspace = pgTable("workspace", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),

  /**
   * HMAC secret the customer signs end-user tokens with.
   *
   * Their backend — which already knows who is logged in — mints a short-lived
   * JWT; we verify it here. That is what lets an action run *as the end user*
   * rather than as the workspace, without us ever holding their user database.
   *
   * Nullable on purpose: a workspace that has not set one up can verify
   * nobody, so every identity-gated action is refused. Fails closed.
   */
  endUserSecret: text("end_user_secret"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // Slug is the {product} segment in /v1/{product}/ask, so it must be unique
  // globally rather than per tenant.
  uniqueIndex("workspace_slug_idx").on(t.slug),
]);

/** A human with dashboard access. */
export const member = pgTable("member", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role", { enum: ["owner", "admin", "agent"] }).notNull().default("agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("member_workspace_idx").on(t.workspaceId),
  uniqueIndex("member_workspace_email_idx").on(t.workspaceId, t.email),
]);

/**
 * Three key kinds, with very different blast radii:
 *
 *   public  browser widget   — visible in page source, so worthless off-domain
 *   server  customer backend — manage content
 *   agent   AI callers       — ask + file tickets, hard rate limits
 *
 * Only the hash is stored. The plaintext is shown once at creation.
 */
export const apiKey = pgTable("api_key", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["public", "server", "agent"] }).notNull(),
  name: text("name").notNull(),
  hash: text("hash").notNull(),
  /** Leading chars of the plaintext, for identifying a key in the UI. */
  prefix: text("prefix").notNull(),
  /** Public keys only: hostnames the widget may be embedded on. */
  domains: jsonb("domains").$type<string[]>().notNull().default([]),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("api_key_workspace_idx").on(t.workspaceId),
  uniqueIndex("api_key_hash_idx").on(t.hash),
]);

/* ─────────────────────────── P1 — Train ─────────────────────────── */

/**
 * A place content comes from. One row per website, upload batch, or snippet
 * collection; `config` holds the kind-specific settings (root URL, crawl depth).
 */
export const source = pgTable("source", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["website", "document", "snippet"] }).notNull(),
  label: text("label").notNull(),
  config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),

  /**
   * Drives the Enabled/Syncing pill in ContentLibrary. `failed` matters as much
   * as the others: a silently half-synced knowledge base produces confidently
   * wrong answers, so partial failure has to be visible in the UI.
   */
  status: text("status", { enum: ["pending", "syncing", "enabled", "failed"] })
    .notNull()
    .default("pending"),
  error: text("error"),

  documentCount: integer("document_count").notNull().default(0),
  chunkCount: integer("chunk_count").notNull().default(0),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("source_workspace_idx").on(t.workspaceId)]);

/** One crawled page or uploaded file. */
export const document = pgTable("document", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  sourceId: uuid("source_id").notNull().references(() => source.id, { onDelete: "cascade" }),

  /** Canonical URL, or an upload identifier. Cited back to the user verbatim. */
  url: text("url").notNull(),
  title: text("title"),
  content: text("content").notNull(),

  /**
   * Hash of the cleaned text. Re-crawls compare against this and skip
   * unchanged pages entirely, so a routine re-sync re-embeds almost nothing.
   */
  contentHash: text("content_hash").notNull(),

  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("document_source_idx").on(t.sourceId),
  uniqueIndex("document_source_url_idx").on(t.sourceId, t.url),
]);

/**
 * A retrievable passage. Both halves of hybrid retrieval live here: `embedding`
 * for semantic similarity, `searchVector` for exact terms.
 *
 * Agents ask about identifiers — `idempotency_key_required`, `X-AI-Support`,
 * `/v1/transfer`. Vector search is weak on those and keyword search is strong,
 * which is exactly why retrieval fuses both rather than picking one.
 */
export const chunk = pgTable("chunk", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  documentId: uuid("document_id").notNull().references(() => document.id, { onDelete: "cascade" }),

  ordinal: integer("ordinal").notNull(),

  /**
   * Heading path, e.g. "Transfers > Retries". Prepended to the text before
   * embedding so a fragment carries its own context, and shown in citations so
   * a reader lands on the right section rather than the top of the page.
   */
  heading: text("heading"),
  text: text("text").notNull(),
  tokens: integer("tokens").notNull(),

  // voyage-3 family is 1024-dimensional. Changing models means a re-embed.
  embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),

  /** Generated column — see db/rls.sql. The database owns it, not the app. */
  searchVector: tsvector("search_vector"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("chunk_document_idx").on(t.documentId),
  index("chunk_workspace_idx").on(t.workspaceId),
  index("chunk_search_idx").using("gin", t.searchVector),
  // HNSW over cosine distance. Built after the first real corpus exists —
  // an index on an empty table picks bad parameters.
  index("chunk_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
]);

/* ─────────────────────── P2 — Runtime ─────────────────────── */

/**
 * Workspace-level instructions layered on top of retrieved content: tone,
 * policy, things the docs don't say. Versioned, because a guidance edit changes
 * every answer and you need to know which version produced a given one.
 */
export const guidance = pgTable("guidance", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("guidance_workspace_idx").on(t.workspaceId)]);

/**
 * A conversation, deliberately channel-agnostic.
 *
 * The core never knows whether it is talking to a browser, an AI agent, or an
 * email thread — `channel` is metadata for analytics, not a branch in the
 * pipeline. That is what lets P6 and P8 be adapters rather than rewrites.
 */
export const conversation = pgTable("conversation", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  channel: text("channel", {
    enum: ["website", "agent_http", "email", "discord", "telegram", "preview"],
  }).notNull(),

  /** Browser visitor id, agent key id, or email address — whatever the channel has. */
  externalId: text("external_id"),

  /**
   * Resolution, per Fin's definition: `confirmed` when the user says so,
   * `assumed` when they stop replying. Billing depends on detecting this, so it
   * lives in the core rather than being inferred later.
   */
  resolution: text("resolution", { enum: ["open", "confirmed", "assumed", "escalated"] })
    .notNull()
    .default("open"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("conversation_workspace_idx").on(t.workspaceId),
  index("conversation_channel_idx").on(t.workspaceId, t.channel),
]);

/**
 * The spine. Append-only, never updated.
 *
 * "Record every conversation" is not a feature built later — it is the storage
 * format. Replay, analytics, evals, and the Suggestions clustering in P7 all
 * read from this one table, which is why nothing here is ever mutated.
 */
export const event = pgTable("event", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").notNull().references(() => conversation.id, { onDelete: "cascade" }),

  /** Monotonic within a conversation. Gives a total order the timestamp can't. */
  seq: integer("seq").notNull(),

  type: text("type", {
    enum: [
      "user_message",
      "retrieval",        // what was searched and what came back
      "answer",           // the drafted answer, pre-validation
      "resolved",         // validator passed
      "unknown",          // validator refused — this is what drives ticket filing
      "escalated",
      "proposed",         // waiting at the confirmation boundary
      "tool_call",
      "tool_result",
      "error",
    ],
  }).notNull(),

  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("event_conversation_idx").on(t.conversationId, t.seq),
  index("event_workspace_type_idx").on(t.workspaceId, t.type),
  // One event per sequence number per conversation — concurrent writers get a
  // constraint violation rather than a silently reordered transcript.
  uniqueIndex("event_conversation_seq_idx").on(t.conversationId, t.seq),
]);

/* ─────────────────────── P5 — Actions ─────────────────────── */

/**
 * A thing the agent can do, not just answer.
 *
 * Most support questions are account-specific — "where's my order" cannot be
 * answered from documentation at any quality of retrieval. Actions are where
 * resolution rate actually moves.
 *
 * The customer registers an HTTP endpoint they already own; we never hold
 * their business logic, only the contract for calling it.
 */
export const action = pgTable("action", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),

  /** Tool name the model sees. Must be a valid identifier. */
  name: text("name").notNull(),

  /**
   * Read by the model, not by a human. A vague description is the usual cause
   * of an action firing at the wrong moment — this field is a prompt.
   */
  description: text("description").notNull(),

  /** JSON Schema for the inputs. Enforced before the request is made. */
  inputSchema: jsonb("input_schema").$type<Record<string, unknown>>().notNull(),

  endpoint: text("endpoint").notNull(),
  method: text("method", { enum: ["GET", "POST"] }).notNull().default("POST"),

  /**
   * How the call authenticates. The secret is stored here rather than passed
   * from the browser — a widget visitor must never hold the customer's API
   * credentials.
   */
  authKind: text("auth_kind", { enum: ["none", "bearer", "header"] }).notNull().default("none"),
  authSecret: text("auth_secret"),
  authHeader: text("auth_header"),

  /**
   * The confirmation boundary — the one thing here that must not be wrong.
   *
   *   never           read-only lookups, runs silently
   *   always          any side effect: refund, cancel, write
   *   over_threshold  value-gated, e.g. refunds over $50
   */
  confirm: text("confirm", { enum: ["never", "always", "over_threshold"] })
    .notNull()
    .default("always"),
  /** Field in the input whose value is compared, for over_threshold. */
  thresholdField: text("threshold_field"),
  thresholdValue: integer("threshold_value"),

  /**
   * Who may trigger this.
   *
   *   identified  requires a verified end user — anything account-specific
   *   anonymous   safe for a visitor we cannot name: no account data, no writes
   *
   * Defaults to `identified` because the dangerous mistake is one-directional.
   * "Where is my order" answered for a visitor with no identity is a data leak;
   * the reverse is only an inconvenience.
   */
  audience: text("audience", { enum: ["identified", "anonymous"] })
    .notNull()
    .default("identified"),

  enabled: text("enabled", { enum: ["on", "off"] }).notNull().default("on"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("action_workspace_idx").on(t.workspaceId),
  // The model addresses tools by name, so two actions sharing one is ambiguous.
  uniqueIndex("action_workspace_name_idx").on(t.workspaceId, t.name),
]);

/** Per-turn cost and latency. Separate from `event` so analytics never scans the transcript. */
export const run = pgTable("run", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").notNull().references(() => conversation.id, { onDelete: "cascade" }),

  model: text("model").notNull(),
  phase: text("phase", { enum: ["refine", "generate", "validate"] }).notNull(),

  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cachedTokens: integer("cached_tokens").notNull().default(0),
  latencyMs: integer("latency_ms").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("run_workspace_idx").on(t.workspaceId, t.createdAt)]);

/* ──────────────────── P6 — Deploy → Agents ──────────────────── */

/**
 * Something an agent could not resolve and asked a human to answer.
 *
 * The experiment is the reason this exists at all: the arm B agent filed a
 * ticket 193s after receiving an `unknown`, then tried to poll it and could
 * not. It wanted to wait for the answer. A ticket an agent cannot read back is
 * a dead end.
 */
export const ticket = pgTable("ticket", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),

  title: text("title").notNull(),
  detail: text("detail").notNull(),
  /** How to reproduce, when the filer supplied it. Agents usually do. */
  repro: text("repro"),

  /**
   * Content hash of the normalised title and detail.
   *
   * A looping agent files the same issue hundreds of times at machine speed.
   * Deduping here means that lands as one ticket with a high occurrence count
   * rather than hundreds of rows — which is also what P7 needs to cluster
   * honestly.
   */
  fingerprint: text("fingerprint").notNull(),
  occurrences: integer("occurrences").notNull().default(1),

  status: text("status", { enum: ["open", "answered", "closed"] }).notNull().default("open"),
  /** What a human (or a later sync) answered. This is what the agent polls for. */
  answer: text("answer"),
  answeredAt: timestamp("answered_at", { withTimezone: true }),

  filedBy: text("filed_by", { enum: ["agent", "human"] }).notNull().default("agent"),
  /** The api key id or visitor id that filed it. */
  externalId: text("external_id"),
  conversationId: uuid("conversation_id").references(() => conversation.id, { onDelete: "set null" }),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("ticket_workspace_idx").on(t.workspaceId, t.createdAt),
  // Dedup is per tenant: two customers hitting the same bug are two tickets.
  uniqueIndex("ticket_workspace_fingerprint_idx").on(t.workspaceId, t.fingerprint),
]);

/* ─────────────────────── P7 — Analyze ─────────────────────── */

/**
 * A group of gaps that are the same question asked differently.
 *
 * "213 agents failed at this exact step this week" is the product. A cluster
 * with no suggested action is just a complaint, so `suggestedUrl` is what makes
 * it a Suggestion rather than a metric.
 *
 * Declared before `gap` so the foreign key is a plain reference rather than a
 * forward one — the TypeScript circularity that results is genuinely painful.
 */
export const cluster = pgTable("cluster", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),

  /** Short description of what the group is about, from the representative gap. */
  label: text("label").notNull(),
  /** Centroid of its members. Used to place a new gap without a full re-run. */
  centroid: vector("centroid", { dimensions: EMBEDDING_DIMENSIONS }),

  /** Sum of member occurrences, not member count — a loop must not inflate it. */
  weight: integer("weight").notNull().default(0),
  memberCount: integer("member_count").notNull().default(0),

  /** The page that should have covered this. Null when nothing came close. */
  suggestedUrl: text("suggested_url"),

  status: text("status", { enum: ["open", "addressed", "dismissed"] }).notNull().default("open"),

  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("cluster_workspace_idx").on(t.workspaceId, t.weight)]);

/**
 * A documentation gap with coordinates.
 *
 * One row per distinct question we could not answer — fed by both `unknown`
 * answers and filed tickets. The embedding is stored at the moment it happens
 * rather than computed at cluster time, so clustering is a query rather than a
 * re-embedding job over the whole history.
 */
export const gap = pgTable("gap", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),

  kind: text("kind", { enum: ["unknown", "ticket"] }).notNull(),
  /** The question as asked, or the ticket's title and detail. */
  text: text("text").notNull(),

  /** Normalised content hash. Dedup happens BEFORE clustering, never after. */
  fingerprint: text("fingerprint").notNull(),
  occurrences: integer("occurrences").notNull().default(1),

  embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),

  clusterId: uuid("cluster_id").references(() => cluster.id, { onDelete: "set null" }),

  /** Kept so a cluster can show what retrieval actually returned. */
  channel: text("channel", { enum: ["website", "agent_http", "email", "discord", "telegram", "preview"] }),
  conversationId: uuid("conversation_id").references(() => conversation.id, { onDelete: "set null" }),
  ticketId: uuid("ticket_id").references(() => ticket.id, { onDelete: "cascade" }),
  /** The page retrieval ranked first. Usually the page that should have covered it. */
  nearestUrl: text("nearest_url"),

  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("gap_workspace_idx").on(t.workspaceId, t.lastSeenAt),
  index("gap_cluster_idx").on(t.clusterId),
  uniqueIndex("gap_workspace_fingerprint_idx").on(t.workspaceId, t.fingerprint),
]);

/* ───────────────────────── Infrastructure ───────────────────────── */

/**
 * Rate-limit counters.
 *
 * Deliberately NOT tenant-scoped and exempt from RLS: the subject may be an
 * unauthenticated client address belonging to no workspace, and the row holds
 * a count and nothing else. Scoping it would make the limiter unable to bound
 * exactly the callers that most need bounding.
 */
export const rateWindow = pgTable("rate_window", {
  key: text("key").notNull(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  count: integer("count").notNull().default(0),
}, (t) => [
  uniqueIndex("rate_window_key_idx").on(t.key, t.windowStart),
  // The sweep deletes by age, so it needs its own index.
  index("rate_window_reset_idx").on(t.resetAt),
]);

export type Workspace = typeof workspace.$inferSelect;
export type Member = typeof member.$inferSelect;
export type ApiKey = typeof apiKey.$inferSelect;
export type Source = typeof source.$inferSelect;
export type Document = typeof document.$inferSelect;
export type Chunk = typeof chunk.$inferSelect;

export type Guidance = typeof guidance.$inferSelect;
export type Conversation = typeof conversation.$inferSelect;
export type Event = typeof event.$inferSelect;
export type Run = typeof run.$inferSelect;
export type Action = typeof action.$inferSelect;
export type Ticket = typeof ticket.$inferSelect;
export type Gap = typeof gap.$inferSelect;
export type Cluster = typeof cluster.$inferSelect;
