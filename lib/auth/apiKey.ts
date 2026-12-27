import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { eq, and, isNull } from "drizzle-orm";
import { withoutTenantScope } from "@/db/client";
import { apiKey } from "@/db/schema";

/**
 * API key issuance and verification.
 *
 * A public widget key ships in the page source of every customer site. Treat it
 * as published, not secret: anyone can read it, so it must be worthless off the
 * customer's own domain. That is what the domain allowlist is for — the key
 * identifies the workspace, the Origin check is what authorises the request.
 */

export type KeyKind = "public" | "server" | "agent";

const PREFIXES: Record<KeyKind, string> = {
  public: "tael_pk_", // publishable — appears in page source
  server: "tael_sk_", // secret — server to server
  agent: "tael_ak_", // agent callers
};

/**
 * SHA-256, not bcrypt/argon2.
 *
 * Password hashing is deliberately slow to resist brute force against
 * low-entropy human-chosen secrets. These are 256 bits of CSPRNG output, so
 * there is nothing to brute force, and a slow hash on a per-request lookup
 * would just be latency on every widget call.
 */
const hash = (plaintext: string) => createHash("sha256").update(plaintext).digest("hex");

export function generateKey(kind: KeyKind): { plaintext: string; hash: string; prefix: string } {
  const plaintext = PREFIXES[kind] + randomBytes(32).toString("base64url");
  return {
    plaintext,
    hash: hash(plaintext),
    // Enough to identify the key in a list, far too little to reconstruct it.
    prefix: plaintext.slice(0, PREFIXES[kind].length + 6),
  };
}

export type VerifiedKey = {
  workspaceId: string;
  keyId: string;
  kind: KeyKind;
  domains: string[];
};

/**
 * Resolve a key to its workspace.
 *
 * Runs unscoped by necessity: this is what *determines* the tenant, so there is
 * no workspace to scope by yet. Every caller must pass the resolved
 * workspaceId into withWorkspace() for everything downstream.
 */
export async function verifyKey(plaintext: string | null | undefined): Promise<VerifiedKey | null> {
  if (!plaintext) return null;

  const candidate = hash(plaintext.trim());

  const rows = await withoutTenantScope((db) =>
    db
      .select({
        id: apiKey.id,
        workspaceId: apiKey.workspaceId,
        kind: apiKey.kind,
        hash: apiKey.hash,
        domains: apiKey.domains,
      })
      .from(apiKey)
      .where(and(eq(apiKey.hash, candidate), isNull(apiKey.revokedAt)))
      .limit(1),
  );

  const row = rows[0];
  if (!row) return null;

  // The index lookup already matched exactly; this guards against a future
  // change to a non-exact lookup leaking timing information.
  const a = Buffer.from(row.hash);
  const b = Buffer.from(candidate);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  return {
    workspaceId: row.workspaceId,
    keyId: row.id,
    kind: row.kind as KeyKind,
    domains: row.domains ?? [],
  };
}

/**
 * Is this request coming from a domain the key is allowed on?
 *
 * The real authorisation step for a public key. An empty allowlist denies
 * everything rather than allowing everything — a key created without domains
 * configured should be inert, not open to the internet.
 *
 * Subdomains are NOT implied: `acme.com` does not authorise
 * `evil.acme.com.attacker.net`, and does not authorise `app.acme.com` either.
 * Wildcards must be explicit.
 */
export function originAllowed(origin: string | null, domains: string[]): boolean {
  if (!domains.length) return false;
  if (!origin) return false;

  let host: string;
  try {
    host = new URL(origin).hostname.toLowerCase();
  } catch {
    return false;
  }

  return domains.some((raw) => {
    const pattern = raw.trim().toLowerCase();
    if (!pattern) return false;

    if (pattern.startsWith("*.")) {
      const base = pattern.slice(2);
      // "*.acme.com" covers sub.acme.com and acme.com itself.
      return host === base || host.endsWith(`.${base}`);
    }
    return host === pattern;
  });
}

/** Localhost is allowed in development so the widget can be tested. */
export function isLocalOrigin(origin: string | null): boolean {
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}
