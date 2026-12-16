import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { positionCases, verifyPosition } from "./blob-position-cases.mjs";
import { verifyPair } from "./demand-blob-cases.mjs";
import { corpusSha256 } from "./measure-demand-blobs.mjs";
import { measureGraphs } from "./measure-shrinking-graphs.mjs";
import { balancedOrders } from "./timing-statistics.mjs";

export const orders = balancedOrders(["sized", "ends", "fence", "demand"]);
const interiorSha256 = "4e7ba8c3dca82b78f710040f5696c74562479c5a3fcdf375c2b776888a1f22d8";
export const positionSha256 = createHash("sha256").update(corpusSha256 + interiorSha256).digest("hex");

export function matchedPositions() {
  const raw = readFileSync(new URL("../../docs/development/blob-position-reference.json", import.meta.url));
  assert.equal(createHash("sha256").update(raw).digest("hex"), interiorSha256);
  const records = JSON.parse(raw);
  const cases = [];
  let i = 0;
  for (const spec of positionCases()) {
    const { item } = spec;
    const reference = spec.existing ?? records[i++];
    verifyPosition(spec, reference);
    if (item.retain) verifyPair(item, reference, cases.at(-1).reference);
    cases.push({ item, reference });
  }
  assert.equal(i, records.length);
  assert.equal(cases.length, 12);
  return cases;
}

if (process.argv[1] === import.meta.filename) {
  await measureGraphs(process.argv.slice(2), orders, matchedPositions(), positionSha256);
}
