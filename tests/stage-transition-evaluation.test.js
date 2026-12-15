import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url));
const report = JSON.parse(read("docs/development/stage-transition-results.json"));
const previous = JSON.parse(read("docs/development/stage-dependency-results.json"));
const cases = {
  "missing-source": "unavailable", mutual: [true, true], self: [true, true],
  reverse: ["missing_next_stages", "missing_previous_stages"],
  "source-excludes": [false, true], "target-excludes": [true, false], "both-empty": [false, false],
  "missing-list": ["missing_next_stages", true], "partial-denial": [false, "missing_previous_stages"],
  "dependency-only": ["missing_next_stages", "missing_previous_stages"],
  "missing-target": [true, "not_observed"], "wrong-stage": [true, "stage_mismatch"],
  duplicate: [true, "invalid_declaration"], truncated: ["truncated_excerpt", true],
  omitted: "omitted", ambiguous: [true, "ambiguous_path"]
};

test("transition pairs retain the project snapshots and every forward, reverse and incomplete case", () => {
  const sha256 = createHash("sha256").update(read("scripts/benchmarks/example-cases.json")).digest("hex");
  assert.equal(report.version, 1);
  assert.equal(report.casesSha256, sha256);
  assert.deepEqual(report.results.map(({ project }) => project), ["d3-array", "ramda"]);
  for (const [i, result] of report.results.entries()) {
    assert.equal(result.project, previous.results[i].project);
    assert.equal(result.revision, previous.results[i].revision);
    assert.deepEqual(result.inputs, previous.results[i].inputs);
    assert.deepEqual(result.rows.map(({ id }) => id), Object.keys(cases));
    const find = (id) => result.rows.find((row) => row.id === id);
    assert.equal(find("mutual").from.sha256, find("reverse").to.sha256);
    assert.equal(find("mutual").to.sha256, find("reverse").from.sha256);
    assert.deepEqual(find("self").from, find("self").to);
  }
});

test("both published endpoint decisions are necessary to verify agreement or contradiction", () => {
  const counts = { declared: 0, contradicted: 0, unknown: 0 };
  for (const row of report.results.flatMap(({ rows }) => rows)) {
    assert.ok(Number.isInteger(row.addedBytes) && row.addedBytes > 0);
    const expected = cases[row.id];
    let status = "unknown";
    if (typeof expected === "string") {
      assert.equal(row.reason, expected);
      assert.equal(row.from, undefined);
      assert.equal(row.to, undefined);
    } else {
      const pair = [row.from, row.to];
      const ids = row.id === "reverse" ? ["verify", "review"] : ["review", row.id === "self" ? "review" : "verify"];
      assert.deepEqual(pair.map(({ id }) => id), ids);
      for (const side of pair) {
        assert.notEqual(Object.hasOwn(side, "listed"), Object.hasOwn(side, "reason"));
        const unverified = ["not_observed", "ambiguous_path", "truncated_excerpt"].includes(side.reason);
        if (unverified) assert.equal(side.sha256, undefined);
        else assert.match(side.sha256, /^[0-9a-f]{64}$/);
      }
      assert.deepEqual(pair.map((side) => side.listed ?? side.reason), expected);
      if (pair.every((side) => typeof side.listed === "boolean")) {
        status = pair.every((side) => side.listed) ? "declared" : "contradicted";
      }
    }
    assert.equal(row.status, status);
    assert.equal(row.expected, status);
    counts[status]++;
  }
  assert.deepEqual(counts, { declared: 4, contradicted: 6, unknown: 22 });
});
