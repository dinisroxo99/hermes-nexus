// Negative controls run separately from timed cases. Corrupt only the
// metadata, preserving the real trees, cat-file replies and contracts.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { inRepository } from "./conflict-git.mjs";
import { runLimitArm } from "./measure-contract-limits.mjs";
import { frozenCases, observedReader } from "./measure-shrinking-graphs.mjs";
import { prepareShrinking } from "./shrinking-graph-cases.mjs";

const modes = ["missing", "malformed", "inconsistent"];

function alter(raw, mode) {
  const lines = raw.toString("utf8").split("\0");
  assert.equal(lines.pop(), "");
  if (mode === "missing") lines.pop();
  else {
    for (const [i, line] of lines.entries()) {
      lines[i] = line.replace(/ ( +\d+|\d+)\t/, (_, field) => {
        const value = mode === "malformed" ? "?" : String(Number(field) + 1);
        return " " + value.padStart(7) + "\t";
      });
    }
  }
  return Buffer.from(lines.join("\0") + "\0");
}

export function verifyControls(rows) {
  const cases = frozenCases();
  assert.equal(rows.length, cases.length * modes.length);
  for (const [i, row] of rows.entries()) {
    const { reference } = cases[Math.floor(i / modes.length)];
    const mode = modes[i % modes.length];
    const inconsistent = mode === "inconsistent";
    const seen = new Map();
    let exact = 0, bytes = 0, queries = 0;
    for (const { clone, objects, demand } of reference.visits) {
      if (!seen.has(clone)) seen.set(clone, new Set());
      for (const index of demand) {
        queries++;
        const [id, length] = objects[index];
        if (seen.get(clone).has(id)) continue;
        seen.get(clone).add(id);
        exact++;
        bytes += length;
      }
    }
    const batches = inconsistent ? (reference.kib === 132 && reference.graph.project === "d3-array" ? 3 : 4) : 0;
    assert.deepEqual(row, { id: reference.id, mode, evidence: reference.evidence,
      listings: 5, invalid: inconsistent ? 0 : 5, queries: inconsistent ? 0 : queries,
      batches, rejected: batches, mismatches: batches, served: 0, exact, bytes });
  }
}

async function probe(f, item, expected) {
  const { reference, trial, binding, graph } = await prepareShrinking(f, item);
  assert.deepEqual(reference, expected);
  const rows = [];
  for (const mode of modes) {
    const faulty = { ...f, listPaths(...args) {
      return alter(f.listPaths(...args), mode);
    } };
    const s = await runLimitArm(faulty, trial, "sized", {},
      () => observedReader(faulty, "sized", binding, graph));
    const t = s.transport;
    assert.deepEqual(s.errors, []);
    assert.equal(t.sizing.invalid, s.listings.invalid);
    assert.equal(t.sizing.calls, s.listings.calls);
    assert.equal(t.unusedBytes, 0);
    assert.deepEqual(s.fallback, mode === "inconsistent" ? [] : graph.paths);
    rows.push({ id: item.id, mode, evidence: s.evidence, listings: s.listings.calls,
      invalid: t.sizing.invalid, queries: s["ls-tree"].calls, batches: t.groups.length,
      rejected: t.rejected, mismatches: t.sizing.mismatches, served: t.served,
      exact: t.exact, bytes: t.exactBytes });
  }
  return rows;
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const rows = [];
  for (const { item, reference } of frozenCases()) {
    rows.push(...await inRepository(resolve(process.argv[2]), item, (f) => probe(f, item, reference)));
  }
  verifyControls(rows);
  console.log(JSON.stringify(rows, null, 1));
}
