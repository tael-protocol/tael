#!/usr/bin/env node
/**
 * Build the widget into a single self-contained IIFE.
 *
 * Deliberately separate from the Next build: this ships to other people's
 * sites, so it must not drag the dashboard's dependency tree along. One file,
 * no imports, no runtime config.
 */
import { build } from "esbuild";
import { statSync, mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

mkdirSync("public/widget", { recursive: true });

const out = "public/widget/tael.js";
await build({
  entryPoints: ["widget/src/widget.tsx"],
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2020"],
  jsx: "automatic",
  jsxImportSource: "preact",
  outfile: out,
  legalComments: "none",
});

const raw = statSync(out).size;
const gz = gzipSync(readFileSync(out)).length;
const BUDGET = 30 * 1024;

console.log(`  ${out}`);
console.log(`  ${(raw/1024).toFixed(1)}KB raw   ${(gz/1024).toFixed(1)}KB gzipped`);

// A third-party script is a tax on someone else's page load. Fail the build
// rather than let it creep past the budget unnoticed.
if (gz > BUDGET) {
  console.error(`\n  FAIL: ${(gz/1024).toFixed(1)}KB gzipped exceeds the ${BUDGET/1024}KB budget`);
  process.exit(1);
}
console.log(`  within the ${BUDGET/1024}KB budget`);
