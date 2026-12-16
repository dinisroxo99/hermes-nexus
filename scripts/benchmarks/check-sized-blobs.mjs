import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { compareGraphs } from "./check-shrinking-graphs.mjs";
import { orders } from "./measure-sized-blobs.mjs";
import { verifyControls } from "./probe-sized-blobs.mjs";

const study = { orders, widths: { single: 1, four: 4, batch: 24, sized: 24 },
  includeListings: true, comparisons: ["single", "four", "batch"].map((arm) => [arm, arm, "sized"]) };

export function sizedReport(forward, reverse) {
  const raw = readFileSync(new URL("../../docs/development/sized-blobs-controls.json", import.meta.url));
  verifyControls(JSON.parse(raw));
  const controlsSha256 = createHash("sha256").update(raw).digest("hex");
  return { ...compareGraphs(forward, reverse, study), controlsSha256 };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(sizedReport(...inputs), null, 1));
}
