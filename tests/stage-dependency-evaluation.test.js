import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url));
const report = JSON.parse(read("docs/development/stage-dependency-results.json"));
const previous = JSON.parse(read("docs/development/stage-input-results.json"));
const expected = {
  leaf: ["acyclic"], diamond: ["acyclic"], self: ["cycle"], nested: ["cycle"],
  mixed: ["cycle", "missing_binding"], unbound: ["unknown", "missing_binding"],
  unobserved: ["unknown", "not_observed"], legacy: ["unknown", "missing_dependencies"],
  "wrong-stage": ["unknown", "stage_mismatch"], duplicate: ["unknown", "invalid_declaration"],
  truncated: ["unknown", "truncated_excerpt"], ambiguous: ["unknown", "ambiguous_path"]
};

test("dependency measurements use both sets of pinned source and caller artifacts", () => {
  const sha256 = createHash("sha256").update(read("scripts/benchmarks/example-cases.json")).digest("hex");
  assert.equal(report.version, 1);
  assert.equal(report.casesSha256, sha256);
  assert.deepEqual(report.results.map((result) => result.project), ["d3-array", "ramda"]);
  for (const [i, result] of report.results.entries()) {
    assert.equal(result.project, previous.results[i].project);
    assert.equal(result.revision, previous.results[i].revision);
    assert.deepEqual(result.inputs, previous.results[i].inputs);
    assert.deepEqual(result.rows.map((row) => row.id), Object.keys(expected));
  }
});

test("each published cycle closes over reachable evidence and uncertainty survives alongside it", () => {
  for (const row of report.results.flatMap((result) => result.rows)) {
    const [status, reason] = expected[row.id];
    assert.equal(row.expected, status);
    assert.equal(row.status, status);
    assert.deepEqual(row.issues.map((issue) => issue.reason), reason ? [reason] : []);
    assert.equal(row.issueCount, row.issues.length);
    assert.equal(row.issuesTruncated, false);
    assert.ok(Number.isInteger(row.addedBytes) && row.addedBytes > 0);
    const graph = new Map(row.evidence.map((node) => [node.id, node.dependsOn]));
    const reachable = new Set(["review"]);
    for (const id of reachable) {
      for (const next of graph.get(id) ?? []) reachable.add(next);
    }
    assert.equal(graph.size, row.evidence.length);
    for (const { id, sha256 } of row.evidence) {
      assert.ok(reachable.has(id));
      assert.match(sha256, /^[0-9a-f]{64}$/);
    }
    assert.deepEqual([...reachable].filter((id) => !graph.has(id)), row.issues.map(({ id }) => id));
    if (status !== "cycle") assert.equal(row.cycle, null);
    else {
      assert.ok(row.cycle.length >= 2);
      assert.equal(row.cycle[0], row.cycle.at(-1));
      assert.ok(row.cycle.slice(1).every((id, i) => graph.get(row.cycle[i]).includes(id)));
    }
  }
});
