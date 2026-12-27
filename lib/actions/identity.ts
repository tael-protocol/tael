import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";

/**
 * End-user identity for actions.
 *
 * An action runs **as the end user**, never as the workspace. We do not have
 * the customer's user database and should not want it, so the customer's own
 * backend — which already knows who is signed in — mints a short-lived JWT with
 * a shared secret, and we verify it here.
 *
 * Hand-rolled rather than pulled from a library, because the two bugs that
 * matter are both about what we *refuse*: `alg: none` and algorithm confusion.
 * Both are rejected explicitly below, where they are visible in review.
 */

export type EndUser = {
  /** The customer's own id for this person. Opaque to us. */
  id: string;
  email?: string;
  /** Everything else the customer put in the token. */
  claims: Record<string, unknown>;
};

export type IdentityResult =
  | { ok: true; user: EndUser }
  | { ok: false; reason: string };

/** Tokens older than this are rejected even if `exp` says otherwise. */
const MAX_AGE_SECONDS = 60 * 60;

export function newEndUserSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function signEndUserToken(
  secret: string,
  claims: Record<string, unknown>,
  expiresInSeconds = 900,
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({ iat: now, exp: now + expiresInSeconds, ...claims }),
  );
  return `${header}.${payload}.${sign(`${header}.${payload}`, secret)}`;
}

/**
 * Verify a token minted by the customer's backend.
 *
 * Every failure returns the same shape with a reason, and no failure throws —
 * an unverifiable token is a normal condition (an expired session, a signed-out
 * visitor), not an error.
 */
export function verifyEndUserToken(
  token: string | null | undefined,
  secret: string | null | undefined,
): IdentityResult {
  if (!token) return { ok: false, reason: "no token" };
  if (!secret) return { ok: false, reason: "workspace has no end-user secret configured" };

  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed token" };

  const [headerPart, payloadPart, signaturePart] = parts;

  let header: { alg?: string };
  try {
    header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed header" };
  }

  /**
   * Pin the algorithm instead of reading it from the token.
   *
   * Trusting the header is the classic JWT break: `alg: none` verifies
   * everything, and `alg: HS256` against a key the verifier treats as public
   * lets an attacker sign their own. We accept exactly one algorithm.
   */
  if (header.alg !== "HS256") {
    return { ok: false, reason: `unsupported algorithm "${header.alg ?? "none"}"` };
  }

  const expected = sign(`${headerPart}.${payloadPart}`, secret);
  const given = Buffer.from(signaturePart);
  const want = Buffer.from(expected);

  // Length check first: timingSafeEqual throws on a mismatch rather than
  // returning false.
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    return { ok: false, reason: "bad signature" };
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed payload" };
  }

  const now = Math.floor(Date.now() / 1000);

  const exp = numeric(payload.exp);
  if (exp === null) return { ok: false, reason: "token has no expiry" };
  if (exp <= now) return { ok: false, reason: "token expired" };

  /**
   * Also bound by `iat`, not just `exp`.
   *
   * A customer who mints a token with a one-year expiry has effectively created
   * a bearer credential sitting in browser storage. Capping the age means the
   * worst case of a stolen token is an hour, whatever they set.
   */
  const iat = numeric(payload.iat);
  if (iat === null) return { ok: false, reason: "token has no issued-at" };
  if (now - iat > MAX_AGE_SECONDS) return { ok: false, reason: "token too old" };
  // 60s of clock skew — the customer's server and ours are not synchronised.
  if (iat - now > 60) return { ok: false, reason: "token issued in the future" };

  const id = payload.sub ?? payload.user_id ?? payload.id;
  if (typeof id !== "string" || !id) return { ok: false, reason: "token has no subject" };

  return {
    ok: true,
    user: {
      id,
      email: typeof payload.email === "string" ? payload.email : undefined,
      claims: payload,
    },
  };
}

function sign(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

function b64url(s: string): string {
  return Buffer.from(s, "utf8").toString("base64url");
}

function numeric(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
