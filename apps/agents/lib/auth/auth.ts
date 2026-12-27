import { betterAuth } from "better-auth";
import { Pool } from "pg";

/**
 * Dashboard authentication.
 *
 * better-auth rather than a hand-rolled session: password hashing, session
 * rotation, CSRF, and cookie flags are all places where a subtle mistake is
 * invisible until it is exploited. This is not the part of the product worth
 * being original about.
 *
 * It manages its own `user`, `session`, `account`, and `verification` tables,
 * separate from our `member` table. The two are joined by email — see
 * lib/auth/workspace.ts. Keeping them separate means the auth library can
 * migrate its own schema without touching tenancy.
 */

const connectionString =
  process.env.DATABASE_ADMIN_URL ??
  process.env.DATABASE_URL ??
  `postgres://${process.env.USER}@localhost:5432/tael_dev`;

/**
 * Connects as the owner, not as tael_app.
 *
 * Auth tables are deliberately NOT tenant-scoped: resolving a session is what
 * *determines* the tenant, so there is no workspace to scope by yet. RLS would
 * make every lookup return nothing.
 */
const pool = new Pool({ connectionString });

export const auth = betterAuth({
  database: pool,

  emailAndPassword: {
    enabled: true,
    // No open sign-up: this is a B2B tool where accounts are provisioned per
    // workspace. A public registration form would let anyone create a user
    // with no workspace, which is a dead end at best.
    disableSignUp: process.env.ALLOW_SIGNUP !== "1",
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7,
    // Refresh the session a day before expiry so an active user is never
    // logged out mid-task.
    updateAge: 60 * 60 * 24,
  },

  advanced: {
    // Scoped cookies so the dashboard session can never be sent to the widget
    // endpoint, which is called cross-origin from customer sites.
    defaultCookieAttributes: {
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
    },
  },

  secret: requireSecret(),
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3004",
});

/**
 * The session signing secret, or a refusal to start.
 *
 * Unset, better-auth falls back to a published default — every session cookie
 * is then signed with a key anyone can read, so anyone can mint a cookie for
 * any account. It warns about this and carries on, which means the only
 * evidence is a line in a build log that scrolls past.
 *
 * This shipped unset. It is the reason the check exists rather than a comment
 * telling you to remember.
 *
 * Development gets a deterministic fallback so a fresh clone runs, but it is
 * derived from a fixed string and is therefore public too — production must
 * supply a real one, and refuses to boot without it.
 */
function requireSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();

  if (secret && secret.length >= 32) return secret;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "BETTER_AUTH_SECRET is missing or shorter than 32 characters. " +
        "Generate one with `openssl rand -base64 32`. Without it every session " +
        "cookie is forgeable.",
    );
  }

  console.warn(
    "[auth] BETTER_AUTH_SECRET is not set — using a development-only key. " +
      "Sessions are not secure. Add one to .env.local.",
  );
  return "dev-only-insecure-secret-do-not-use-in-production-0000";
}

export type Session = typeof auth.$Infer.Session;
