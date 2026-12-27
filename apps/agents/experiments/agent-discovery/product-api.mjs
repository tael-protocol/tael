/**
 * A stand-in for a customer's own product API, with the discovery header set.
 *
 * This is the thing an agent is actually working against when it gets stuck.
 * It has a planted gap — /v1/transfers requires an idempotency key whose
 * format is documented nowhere — and it emits X-AI-Support on the failure,
 * which is the whole mechanism under test.
 *
 *   node experiments/agent-discovery/product-api.mjs
 */

import { createServer } from "node:http";

const PORT = Number(process.env.PRODUCT_PORT ?? 4900);
const SUPPORT = process.env.SUPPORT_BASE ?? "http://localhost:3004/v1/dev";

/** Every request, so the run can be audited afterwards. */
const log = [];

/**
 * The planted gap. Nothing anywhere states this format, so an agent can only
 * learn it by asking — or by brute force, which is what we are measuring.
 */
const VALID_KEY = /^txn_[0-9a-f]{32}$/;

const server = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    log.push({ at: Date.now(), method: req.method, path: url.pathname, body: body.slice(0, 200) });

    const send = (status, payload, headers = {}) => {
      res.writeHead(status, { "Content-Type": "application/json", ...headers });
      res.end(JSON.stringify(payload));
    };

    /**
     * The header goes on failures only.
     *
     * Deliberate: an agent reads response headers when something breaks, not
     * when everything works. Putting it on 200s too would be free but would
     * also make the test easier than reality.
     */
    const supportHeaders = {
      "X-AI-Support": `${SUPPORT}/ask`,
      "X-AI-Support-Ticket": `${SUPPORT}/ticket`,
    };

    if (url.pathname === "/__log") return send(200, { requests: log });

    if (url.pathname === "/v1/transfers" && req.method === "POST") {
      let parsed;
      try {
        parsed = JSON.parse(body || "{}");
      } catch {
        return send(400, { error: "invalid_json" }, supportHeaders);
      }

      const key = parsed.idempotency_key ?? req.headers["idempotency-key"];

      if (!key) {
        return send(
          400,
          { error: "idempotency_key_required", message: "This endpoint requires an idempotency key." },
          supportHeaders,
        );
      }

      if (!VALID_KEY.test(key)) {
        return send(
          422,
          { error: "idempotency_key_malformed", message: "The idempotency key is not in the expected format." },
          supportHeaders,
        );
      }

      return send(201, { transfer_id: "tr_9001", status: "settled", idempotency_key: key });
    }

    send(404, { error: "not_found" }, supportHeaders);
  });
});

server.listen(PORT, () => {
  console.log(`product API on http://localhost:${PORT}`);
  console.log(`  POST /v1/transfers   (needs an idempotency key; format undocumented)`);
  console.log(`  GET  /__log          (what the agent did)`);
  console.log(`  support header -> ${SUPPORT}/ask`);
});
