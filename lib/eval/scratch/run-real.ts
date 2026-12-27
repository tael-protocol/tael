import postgres from "postgres";
import { sql as appSql } from "../../../db/client";
import { runEval, formatReport } from "../run";
import { MCP_CASES } from "../sets/mcp-docs";
const admin = postgres(process.env.DATABASE_ADMIN_URL ?? `postgres://${process.env.USER}@localhost:5432/tael_dev`, { max: 1 });
async function main() {
  const [w] = await admin`select id from workspace where slug='real'`;
  if (!w) throw new Error("run scratch-corpus.ts first");
  const limitArg = process.argv.indexOf("--limit");
  const limit = limitArg > -1 ? Number(process.argv[limitArg+1]) : 8;
  console.log(`\n  REAL CORPUS — 25 pages / 480 chunks, limit=${limit}`);
  console.log(formatReport(await runEval(w.id, MCP_CASES, { limit })));
  await admin.end(); await appSql.end();
}
main().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
