/**
 * A stand-in for the customer's own API, for the local actions demo.
 *
 *   node lib/actions/scratch/fake-api.mjs
 */

import { createServer } from "node:http";

const PORT = 4780;

createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    console.log(`${req.method} ${req.url} ${body}`);

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      req.url.startsWith("/refunds")
        ? JSON.stringify({ refund_id: "rf_8812", status: "issued", eta: "3-5 business days" })
        : JSON.stringify({ order_id: "A-77", status: "out for delivery", eta: "Thursday" }),
    );
  });
}).listen(PORT, () => console.log(`fake customer API on http://localhost:${PORT}`));
