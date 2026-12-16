import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { retainImports, verifyPair } from "./demand-blob-cases.mjs";
import { frozenCases, measureGraphs, referenceSha256 } from "./measure-shrinking-graphs.mjs";
import { balancedOrders } from "./timing-statistics.mjs";

export const orders = balancedOrders(["single", "sized", "fence", "demand"]);
const retainedSha256 = "d6a3f6651dac3c42aadaf58e5ab1cf5a118f755e24e2fa63b185c0eb9a279025";
export const corpusSha256 = createHash("sha256").update(referenceSha256 + retainedSha256).digest("hex");

export function pairedCases() {
  const raw = readFileSync(new URL("../../docs/development/demand-blobs-reference.json", import.meta.url));
  assert.equal(createHash("sha256").update(raw).digest("hex"), retainedSha256);
  const records = JSON.parse(raw);
  const original = frozenCases();
  assert.equal(records.length, original.length);
  return original.flatMap((base, i) => {
    const item = retainImports(base.item);
    const reference = records[i];
    verifyPair(item, reference, base.reference);
    return [base, { item, reference }];
  });
}

if (process.argv[1] === import.meta.filename) {
  await measureGraphs(process.argv.slice(2), orders, pairedCases(), corpusSha256);
}
