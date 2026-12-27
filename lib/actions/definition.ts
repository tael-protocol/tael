import { action } from "@/db/schema";

/**
 * Validating an action definition.
 *
 * Lives here rather than in the route because a Next.js route file may only
 * export route handlers — and because the rules below are worth testing
 * directly. Each one stops a specific way an action can be dangerous or
 * quietly broken, not merely untidy.
 */

/** A valid tool name for the model API: letters, digits, underscore. */
const NAME = /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/;

/** Everything the DB needs except the tenant, which comes from the session. */
export type ActionDefinition = Omit<typeof action.$inferInsert, "workspaceId">;

export function parseDefinition(
  body: Record<string, unknown>,
): { value: ActionDefinition } | { error: string } {
  const name = String(body.name ?? "").trim();
  if (!NAME.test(name)) {
    return { error: "Name must start with a letter and contain only letters, digits, and underscores" };
  }

  const description = String(body.description ?? "").trim();
  if (description.length < 10) {
    // Not arbitrary pedantry: the description is the prompt that decides when
    // the action fires. "refund" as a description is how an action runs at the
    // wrong moment.
    return { error: "Describe when the model should use this — at least a sentence" };
  }

  const endpoint = String(body.endpoint ?? "").trim();
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return { error: "Endpoint must be a full URL" };
  }
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    /**
     * Plain HTTP would send the customer's own API credential in clear text to
     * a third party. Localhost is exempted so an action can be developed
     * against a local server.
     */
    return { error: "Endpoint must be https (http is allowed only for localhost)" };
  }

  let inputSchema: Record<string, unknown>;
  try {
    const raw = typeof body.inputSchema === "string" ? JSON.parse(body.inputSchema) : body.inputSchema;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error();
    inputSchema = raw as Record<string, unknown>;
  } catch {
    return { error: "Input schema must be a JSON object" };
  }

  const confirm = String(body.confirm ?? "always");
  if (!["never", "always", "over_threshold"].includes(confirm)) {
    return { error: "Confirm must be never, always, or over_threshold" };
  }

  const thresholdField = body.thresholdField ? String(body.thresholdField).trim() : null;
  const thresholdValue =
    body.thresholdValue === "" || body.thresholdValue == null ? null : Number(body.thresholdValue);

  if (confirm === "over_threshold" && (!thresholdField || thresholdValue == null || !Number.isFinite(thresholdValue))) {
    // Caught here as well as at execution time. decide() fails closed on an
    // incomplete threshold, but silently requiring approval for everything is
    // not what the person configuring this intended — tell them now.
    return { error: "A value-gated action needs both a field and a limit" };
  }

  const authKind = String(body.authKind ?? "none");
  if (!["none", "bearer", "header"].includes(authKind)) {
    return { error: "Auth must be none, bearer, or header" };
  }
  const authSecret = body.authSecret ? String(body.authSecret) : null;
  if (authKind !== "none" && !authSecret) {
    return { error: "A secret is required for this auth type" };
  }
  const authHeader = body.authHeader ? String(body.authHeader).trim() : null;
  if (authKind === "header" && !authHeader) {
    return { error: "A header name is required for header auth" };
  }

  const audience = String(body.audience ?? "identified");
  if (!["identified", "anonymous"].includes(audience)) {
    return { error: "Audience must be identified or anonymous" };
  }
  if (audience === "anonymous" && confirm !== "never") {
    /**
     * A visitor we cannot name must not be able to trigger a side effect, and
     * an approval prompt does not fix that — an anonymous person approving a
     * refund is still an anonymous person issuing a refund.
     */
    return { error: "An anonymous action must be read-only (confirm: never)" };
  }

  return {
    value: {
      name,
      description,
      inputSchema,
      endpoint,
      method: body.method === "GET" ? ("GET" as const) : ("POST" as const),
      authKind: authKind as "none" | "bearer" | "header",
      authSecret,
      authHeader,
      confirm: confirm as "never" | "always" | "over_threshold",
      thresholdField: confirm === "over_threshold" ? thresholdField : null,
      thresholdValue: confirm === "over_threshold" ? thresholdValue : null,
      audience: audience as "identified" | "anonymous",
      enabled: body.enabled === "off" ? ("off" as const) : ("on" as const),
    },
  };
}