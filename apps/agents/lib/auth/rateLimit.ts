import { sql as dsql } from "drizzle-orm";
import { withoutTenantScope } from "@/db/client";

/**
 * Rate limiting, on Postgres.
 *
 * The counter has to be shared. An in-process map — which this was — allows N
 * instances to each grant the full limit, and a deploy resets every window. On
 * a public endpoint whose key is published in page source, backed by an answer
 * path that costs real money per call, that is not a quota. It is a suggestion.
 *
 * **Postgres rather than Redis**, despite the stack doc naming Upstash. The
 * counter is already in the same database as everything else it protects, the
 * write is one statement, and it removes a service from the critical path of
 * every request. Redis wins at a volume this is nowhere near; adding it now
 * buys an operational dependency and no correctness.
 *
 * Fixed window, not sliding. A sliding window is more exact at the boundary —
 * a caller can get up to 2× the limit across two adjacent windows — but it
 * needs per-request timestamps, and the bound that matters here is "cannot run
 * up an unbounded bill", which a fixed window gives.
 */

export type RateResult = { ok: boolean; remaining: number; retryAfterSec: number };

/**
 * Counting and limiting in one statement.
 *
 * Read-then-write would let two concurrent requests both see `count = limit`
 * and both proceed, which is precisely the case a rate limiter exists for —
 * machine-speed callers arrive concurrently by definition. The upsert makes
 * the increment atomic and returns the post-increment value.
 *
 * `rate_window` is not tenant-scoped: the subject may be an unauthenticated
 * client address, which belongs to no workspace. It is exempt from RLS and
 * carries nothing a tenant could want.
 */
export async function checkRate(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateResult> {
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const resetAtMs = windowStart + windowMs;

  /**
   * ISO strings, not Date objects.
   *
   * Dates bind fine through Drizzle's typed query builder but throw inside a
   * raw `execute()` — postgres-js receives the object and expects a string.
   * The failure surfaces as ERR_INVALID_ARG_TYPE from deep in the driver,
   * which reads like a bug in this file rather than a binding quirk.
   */
  try {
    const rows = await withoutTenantScope((db) =>
      db.execute<{ count: number }>(dsql`
        insert into rate_window (key, window_start, reset_at, count)
        values (
          ${key},
          ${new Date(windowStart).toISOString()},
          ${new Date(resetAtMs).toISOString()},
          1
        )
        on conflict (key, window_start)
          do update set count = rate_window.count + 1
        returning count
      `),
    );

    const count = Number(rows[0]?.count ?? 1);

    if (count > limit) {
      return {
        ok: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((resetAtMs - now) / 1000)),
      };
    }

    return { ok: true, remaining: limit - count, retryAfterSec: 0 };
  } catch (err) {
    /**
     * Fail **open**, and say so loudly.
     *
     * The alternative is that a database blip takes down the whole public
     * surface. A rate limiter is a cost control, not a security boundary —
     * the security boundaries here are the API key, the Origin allowlist, and
     * RLS, none of which depend on this. Closing instead would trade a
     * bounded billing risk for a total outage.
     */
    console.error("[rate] check failed, allowing the request:", err);
    return { ok: true, remaining: limit, retryAfterSec: 0 };
  }
}

/**
 * Drop windows that have expired.
 *
 * Called from the scheduled job. Without it the table grows by one row per
 * distinct subject per window forever — slow, but it never stops.
 */
export async function sweepRateWindows(): Promise<number> {
  const rows = await withoutTenantScope((db) =>
    db.execute<{ id: string }>(dsql`
      delete from rate_window where reset_at < now() - interval '1 hour' returning key
    `),
  );
  return rows.length;
}
