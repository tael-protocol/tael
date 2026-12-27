import { eq } from "drizzle-orm";
import { withoutTenantScope } from "@/db/client";
import { workspace } from "@/db/schema";
import { verifyKey } from "@/lib/auth/apiKey";
import { checkRate, type RateResult } from "@/lib/auth/rateLimit";

/**
 * Who is calling the agent endpoints, and how much they may do.
 *
 * The experiment is the reason anonymous access exists at all. An agent
 * mid-task, that has just hit a 400 and read a header off the response, has no
 * credential and no way to get one. Requiring a key means it guesses instead —
 * 443 burned transfers in arm A. So anonymous works, and the limit is the
 * control.
 */

export type Tier = "anonymous" | "agent" | "member";

export type Caller = {
  workspaceId: string;
  tier: Tier;
  /** Rate-limit subject: the key id, or the client address for anonymous. */
  subject: string;
  keyId: string | null;
};

/**
 * Per-tier quotas.
 *
 * Agents do not get bored: a retry loop bills at machine speed, and the answer
 * path costs real money per call. These are deliberately tight for anonymous
 * callers — enough for an agent to resolve one problem, not enough to scrape
 * the knowledge base.
 */
export const QUOTA: Record<Tier, { ask: number; ticket: number; windowMs: number }> = {
  anonymous: { ask: 20, ticket: 5, windowMs: 60 * 60 * 1000 },
  agent: { ask: 300, ticket: 60, windowMs: 60 * 60 * 1000 },
  member: { ask: 1000, ticket: 200, windowMs: 60 * 60 * 1000 },
};

/**
 * A ceiling on the whole tenant, on top of the per-caller limit.
 *
 * Per-key limits do not bound the bill: an attacker rotating client addresses
 * gets a fresh anonymous allowance each time. This is the number that stops a
 * workspace waking up to a four-figure invoice.
 */
export const TENANT_CEILING = { ask: 2000, windowMs: 60 * 60 * 1000 };

export async function resolveWorkspace(slug: string): Promise<string | null> {
  const [row] = await withoutTenantScope((db) =>
    db.select({ id: workspace.id }).from(workspace).where(eq(workspace.slug, slug)).limit(1),
  );
  return row?.id ?? null;
}

/**
 * Identify the caller for a `/v1/{product}/…` request.
 *
 * A key that belongs to a *different* workspace than the URL names is treated
 * as anonymous rather than rejected. The slug decides the tenant; a valid key
 * for another tenant simply grants nothing here, and saying so out loud would
 * confirm that the key is real.
 */
export async function identify(
  request: Request,
  workspaceId: string,
): Promise<Caller> {
  const header = request.headers.get("authorization");
  const bearer = header?.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim()
    : request.headers.get("x-tael-key");

  const key = await verifyKey(bearer);

  if (key && key.workspaceId === workspaceId && (key.kind === "agent" || key.kind === "server")) {
    return {
      workspaceId,
      tier: key.kind === "server" ? "member" : "agent",
      subject: key.keyId,
      keyId: key.keyId,
    };
  }

  return { workspaceId, tier: "anonymous", subject: clientAddress(request), keyId: null };
}

/**
 * Both limits, checked together.
 *
 * Returns the per-caller result when that is what failed, so the caller's
 * Retry-After reflects their own window rather than the tenant's.
 */
export async function withinQuota(
  caller: Caller,
  kind: "ask" | "ticket",
): Promise<{ ok: true } | { ok: false; retryAfterSec: number; scope: "caller" | "tenant" }> {
  const quota = QUOTA[caller.tier];

  const mine: RateResult = await checkRate(
    `v1:${kind}:${caller.tier}:${caller.subject}`,
    quota[kind],
    quota.windowMs,
  );
  if (!mine.ok) return { ok: false, retryAfterSec: mine.retryAfterSec, scope: "caller" };

  if (kind === "ask") {
    const tenant = await checkRate(
      `v1:tenant:${caller.workspaceId}`,
      TENANT_CEILING.ask,
      TENANT_CEILING.windowMs,
    );
    if (!tenant.ok) return { ok: false, retryAfterSec: tenant.retryAfterSec, scope: "tenant" };
  }

  return { ok: true };
}

/**
 * Best-effort client address.
 *
 * Spoofable, which is exactly why it is only ever the *anonymous* subject and
 * why the tenant ceiling exists above it. It bounds an honest caller; the
 * ceiling bounds a dishonest one.
 */
function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}
