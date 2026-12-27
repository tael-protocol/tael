import { NextResponse } from "next/server";
import { currentWorkspaceId, NotAuthenticatedError, NoWorkspaceError } from "@/lib/auth/workspace";
import { eq } from "drizzle-orm";
import { withWorkspace } from "@/db/client";
import { workspace } from "@/db/schema";

/**
 * Check whether the customer actually added the discovery surface.
 *
 * **This really fetches.** The green check is this product's "the widget
 * appeared" moment — the one point where onboarding stops being homework and
 * becomes evidence. Faking it would be worse than having no check at all: the
 * customer would believe they were done, agents would keep guessing, and the
 * first they would hear of it is a support thread.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIMEOUT_MS = 8000;

type Check =
  | { ok: true; detail: string }
  | { ok: false; detail: string };

export async function POST(request: Request) {
  try {
    const workspaceId = await currentWorkspaceId();
    const body = (await request.json()) as { url?: string; step?: "header" | "well_known" | "llms" };

    const target = normalise(body.url ?? "");
    if (!target) {
      return NextResponse.json({ error: "A valid URL is required" }, { status: 400 });
    }

    /**
     * Only http(s), and never a private address.
     *
     * The customer supplies this URL and we fetch it from our own network —
     * that is server-side request forgery waiting to happen. Blocking private
     * ranges keeps a typo (or a deliberate `http://169.254.169.254/`) from
     * reaching anything internal.
     */
    if (isPrivate(target)) {
      return NextResponse.json(
        { error: "That address is not reachable from the public internet" },
        { status: 400 },
      );
    }

    const [ws] = await withWorkspace(workspaceId, (tx) =>
      tx.select({ slug: workspace.slug }).from(workspace).where(eq(workspace.id, workspaceId)),
    );

    const check =
      body.step === "well_known"
        ? await checkWellKnown(target, ws.slug)
        : body.step === "llms"
          ? await checkLlmsTxt(target, ws.slug)
          : await checkHeader(target, ws.slug);

    return NextResponse.json(check);
  } catch (err) {
    if (err instanceof NotAuthenticatedError) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    if (err instanceof NoWorkspaceError) {
      return NextResponse.json({ error: "Your account is not in a workspace yet" }, { status: 403 });
    }
    console.error("[api/discovery/verify]", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}

/**
 * The primary surface, and the one the experiment proved out.
 *
 * Fetched expecting a failure response: the header lives on 4xx/5xx, because
 * the moment an agent needs help is the moment something broke. A 200 here
 * usually means the customer pointed us at a healthy page rather than a
 * failing one, which is worth saying out loud rather than reporting as a miss.
 */
async function checkHeader(url: string, slug: string): Promise<Check> {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "Tael-Discovery-Check/1.0" },
    });

    const header = res.headers.get("x-ai-support");
    if (!header) {
      return {
        ok: false,
        detail:
          res.ok
            ? `That URL returned ${res.status} with no X-AI-Support header. Try a URL that actually errors — the header belongs on your 4xx and 5xx responses.`
            : `${res.status} received, but no X-AI-Support header was set on it.`,
      };
    }

    if (!header.includes(`/${slug}/`)) {
      return {
        ok: false,
        detail: `Found X-AI-Support: ${header} — but it does not point at this workspace.`,
      };
    }

    return { ok: true, detail: `X-AI-Support seen on a ${res.status} response.` };
  } catch (err) {
    return { ok: false, detail: reason(err) };
  }
}

async function checkWellKnown(url: string, slug: string): Promise<Check> {
  try {
    const target = new URL("/.well-known/ai-support.json", url).toString();
    const res = await fetch(target, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "Tael-Discovery-Check/1.0" },
    });

    if (!res.ok) return { ok: false, detail: `${target} returned ${res.status}.` };

    const body = (await res.json().catch(() => null)) as { ask?: string } | null;
    if (!body?.ask) return { ok: false, detail: "Served, but it has no `ask` URL in it." };
    if (!body.ask.includes(`/${slug}/`)) {
      return { ok: false, detail: `Its ask URL is ${body.ask}, which is not this workspace.` };
    }

    return { ok: true, detail: "Descriptor served and pointing here." };
  } catch (err) {
    return { ok: false, detail: reason(err) };
  }
}

async function checkLlmsTxt(url: string, slug: string): Promise<Check> {
  try {
    const target = new URL("/llms.txt", url).toString();
    const res = await fetch(target, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "Tael-Discovery-Check/1.0" },
    });

    if (!res.ok) return { ok: false, detail: `${target} returned ${res.status}.` };

    const text = (await res.text()).slice(0, 100_000);
    return text.includes(`/${slug}/ask`)
      ? { ok: true, detail: "Line found in llms.txt." }
      : { ok: false, detail: "llms.txt is served but has no support line." };
  } catch (err) {
    return { ok: false, detail: reason(err) };
  }
}

function normalise(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function isPrivate(raw: string): boolean {
  const host = new URL(raw).hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) return true;
  if (host === "::1" || host === "[::1]") return true;
  return (
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^0\./.test(host)
  );
}

function reason(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/timed? ?out|abort/i.test(message)) return "The request timed out after 8 seconds.";
  return `Could not reach it: ${message}`;
}
