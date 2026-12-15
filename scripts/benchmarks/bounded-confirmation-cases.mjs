import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inRepository } from "./conflict-git.mjs";
import { padding, verifyReference } from "./contract-limit-cases.mjs";
import { prepareLimitCase } from "./measure-contract-limits.mjs";
import { collectPolicy } from "./measure-tree-policy.mjs";
import { policyCases, schedule } from "./tree-policy-cases.mjs";

export const referenceSha256 = "bbd77948cbba591eddb7bea642632488ede095183d7135f450245e33b98a7f30";

function fixtures() {
  return policyCases().filter((item) => item.kind === "original").flatMap((base) =>
    [0, 73728, 73729].map((targetBytes) => {
      if (!targetBytes) return base;
      const item = structuredClone(base);
      item.id = item.spec.project + "-" + targetBytes;
      item.kind = "bytes";
      item.padded = true;
      Object.assign(item.limit, { id: item.id, dimension: "bytes", targetBytes });
      item.expectedShape = padding(item.limit, item.control.original).shape;
      return item;
    }));
}

function bind(item, control) {
  if (item.padded) {
    verifyReference(item.limit, control);
    assert.deepEqual(control.original, item.control.original);
    item.control = control;
    item.revision = control.revision;
  } else assert.equal(control, null);
  return item;
}

export function confirmationCases() {
  const raw = readFileSync(new URL("../../docs/development/bounded-confirmation-reference.json", import.meta.url));
  assert.equal(createHash("sha256").update(raw).digest("hex"), referenceSha256);
  const records = JSON.parse(raw);
  const items = fixtures();
  assert.deepEqual(records.map((record) => record.id), items.map((item) => item.id));
  return items.map((item, i) => ({ ...bind(item, records[i].control), reference: records[i] }));
}

// Independent disposable clones for the single-pair fixture and the
// complete sequence. Keep exact lookup evidence, never reference times.
if (process.argv[1] === import.meta.filename) {
  const directory = resolve(process.argv[2]);
  const records = [];
  for (const item of fixtures()) {
    const control = item.padded ? await inRepository(directory, item.spec, async (f) =>
      (await prepareLimitCase(f, item.limit)).reference) : null;
    bind(item, control);
    const plan = { ...schedule, orders: [["individual", "two"]] };
    const { id, references, visits, graphs, rounds } = await inRepository(directory, item.spec, (f) =>
      collectPolicy(f, item, {}, plan));
    const evidence = rounds[0][0].map((s) => s.evidence);
    assert.deepEqual(rounds[0][1].map((s) => s.evidence), evidence);
    if (!item.padded) assert.deepEqual(evidence, item.prior.samples[0][0][0].map((s) => s.evidence));
    records.push({ id, control, references, visits, graphs, evidence });
  }
  console.log(JSON.stringify(records, null, 1));
}
