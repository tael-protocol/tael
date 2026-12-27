import { NextResponse } from "next/server";

/**
 * CORS for the agent endpoints.
 *
 * `*` here, unlike the widget, and the difference is deliberate. The widget
 * key is published in page source, so the Origin check is what authorises it
 * and echoing the origin makes the browser enforce the allowlist too.
 *
 * An agent endpoint has no such key to protect. Its callers are servers and
 * CLIs with no Origin at all, and the ones that do run in a browser are not
 * spending anyone's credential. Locking it to an allowlist would only block
 * legitimate callers while protecting nothing — the quota is the control here.
 */
export function agentCors(response: NextResponse): NextResponse {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Tael-Key");
  response.headers.set("Access-Control-Max-Age", "86400");
  return response;
}

export async function agentOptions(): Promise<NextResponse> {
  return agentCors(new NextResponse(null, { status: 204 }));
}
