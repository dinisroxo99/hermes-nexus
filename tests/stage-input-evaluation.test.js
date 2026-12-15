import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { score } from "../scripts/benchmarks/check-stage-inputs.mjs";

test("wrong names, silent omissions and unsupported positives count separately", () => {
  const rows = [
    { status: "missing", expected: ["design", "tests"], missing: ["tests", "other"] },
    { status: "unknown", expected: ["target"] },
    { status: "missing", expected: null, missing: ["caller"] }
  ];
  assert.deepEqual(score(rows), { cases: 3, expectedMissing: 3, falsePositives: 2, omissions: 2, abstentions: 1 });
});

test("published stage input results retain the pinned artifacts and all no-decision controls", () => {
  const bytes = readFileSync(new URL("../scripts/benchmarks/example-cases.json", import.meta.url));
  const report = JSON.parse(readFileSync(new URL("../docs/development/stage-input-results.json", import.meta.url)));
  assert.equal(report.casesSha256, createHash("sha256").update(bytes).digest("hex"));
  const { tasks } = JSON.parse(bytes);
  assert.equal(report.results.length, tasks.length);
  for (const [index, result] of report.results.entries()) {
    const task = tasks[index];
    assert.equal(result.project, task.project);
    assert.equal(result.revision, task.revision);
    const paths = { target: task.target, caller: task.caller, "target-test": task.tests[0], "caller-test": task.tests[1] };
    for (const [name, path] of Object.entries(paths)) {
      assert.equal(result.inputs[name].path, path);
      assert.match(result.inputs[name].sha256, /^[0-9a-f]{64}$/);
    }
    assert.equal(new Set(result.rows.map((row) => row.id)).size, 11);
    assert.deepEqual(result.summary, score(result.rows));
    assert.deepEqual(result.summary, { cases: 11, expectedMissing: 7, falsePositives: 0, omissions: 0, abstentions: 6 });
    assert.deepEqual(result.control, { cases: 11, expectedMissing: 7, falsePositives: 0, omissions: 7, abstentions: 11 });
    for (const row of result.rows) {
      if (row.expected === null) {
        assert.equal(row.status, "unknown");
        assert.ok(row.reason);
        assert.equal(row.missing, undefined);
        continue;
      }
      const required = row.id === "empty" ? [] : Object.keys(paths);
      const absent = required.filter((name) => !row.supplied.includes(name)).sort();
      assert.deepEqual(row.expected, absent);
      assert.deepEqual(row.missing, absent);
      assert.equal(row.status, absent.length ? "missing" : "covered");
    }
  }
});
