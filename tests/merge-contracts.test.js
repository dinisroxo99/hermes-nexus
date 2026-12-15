import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { classify, draftProject, manifest, score } from "../scripts/benchmarks/check-merge-contracts.mjs";
import { scanChecks, scanResult } from "../scripts/benchmarks/check-merge-scan.mjs";
import { calibratedSummary, calibrationChecks } from "../scripts/benchmarks/verify-merge-contracts.mjs";

const read = (file) => JSON.parse(readFileSync(new URL("../docs/development/" + file, import.meta.url)));
const primary = read("merge-contract-results.json");
const scan = read("merge-scan-results.json");
const first = primary.results[0].rows[0];
const names = Object.keys(first.contracts.base.results);

test("the prediction input omits checks and expectations and uses neutral intents", () => {
  const cases = manifest();
  assert.equal(primary.casesSha256, cases.casesSha256);
  for (const project of cases.projects) {
    const input = draftProject(project);
    assert.ok(input.neutralIntents);
    assert.ok(!("checks" in input || "cases" in input));
    assert.deepEqual(input.pairs.map(([id]) => id), project.cases.map(({ id }) => id));
    assert.equal(Object.keys(input.changes).length, 4);
  }
});

test("read exact Git trees through relative module imports and reject invalid evidence", () => {
  const helper = fileURLToPath(new URL("./helpers/check-merge-fixture.mjs", import.meta.url));
  execFileSync(process.execPath, ["--experimental-vm-modules", helper], { timeout: 30000 });
});

test("a single-side regression takes precedence even if repaired by the other side", () => {
  const runs = structuredClone(first.contracts);
  const outcome = () => classify(first.git, runs, names);
  assert.equal(outcome(), "interaction");
  runs.left.results[names[0]] = false;
  assert.equal(outcome(), "left");
  runs.forward.results = runs.reverse.results = { ...runs.base.results };
  assert.equal(outcome(), "left");
  runs.right.results[names[1]] = false;
  assert.equal(outcome(), "both");
  runs.left.results[names[0]] = true;
  assert.equal(outcome(), "right");
});

test("an invalid or missing input cannot become a pass or an interaction", () => {
  for (const change of [
    (r) => { r.contracts.base.results[names[0]] = false; },
    (r) => { delete r.contracts.left.results[names[0]]; },
    (r) => { r.contracts.right.results[names[0]] = 1; },
    (r) => { r.contracts.reverse.results[names[0]] = true; },
    (r) => { r.contracts.forward.tree = r.contracts.reverse.tree = r.contracts.base.tree; },
    (r) => { r.git.reverse.tree = r.contracts.base.tree; },
    (r) => { r.git.forward.exit = r.git.reverse.exit = 1; },
    (r) => { r.git.forward.tree = r.git.reverse.tree = null; }
  ]) {
    const row = structuredClone(first);
    change(row);
    assert.throws(() => classify(row.git, row.contracts, names));
  }
  assert.throws(() => classify(first.git, first.contracts, []));
  const text = primary.results[0].rows.find((row) => row.outcome === "textual");
  assert.throws(() => classify(text.git, first.contracts, names));
});

test("every primary classification and matrix can be computed from the recorded observations", () => {
  const { projects } = manifest();
  const mismatches = [];
  let checked = 0;
  for (const [i, project] of projects.entries()) {
    const result = primary.results[i];
    assert.deepEqual([result.project, result.revision], [project.project, project.revision]);
    assert.deepEqual(result.rows.map((r) => r.id), project.cases.map((c) => c.id));
    assert.deepEqual(result.summary, score(result.rows));
    for (const [j, row] of result.rows.entries()) {
      const spec = project.cases[j];
      assert.deepEqual([row.kind, row.suite], [spec.kind, spec.suite]);
      assert.deepEqual(row.forward, row.reverse);
      const checks = Object.keys(project.checks[spec.suite].expressions);
      assert.equal(classify(row.git, row.contracts, checks), row.outcome);
      if (row.contracts) checked += 5 * checks.length;
      if (row.outcome !== spec.expected) mismatches.push({ project: project.project, id: row.id, expected: spec.expected });
    }
  }
  assert.equal(checked, 400);
  assert.deepEqual(mismatches, [{ project: "d3-array", id: "scan-pair", expected: "interaction" }]);
  assert.deepEqual(primary.mismatches, mismatches);
  assert.equal(primary.controlsPass, false);
  const rows = primary.results.flatMap((p) => p.rows);
  assert.deepEqual(primary.summary, score(rows));
  assert.deepEqual(primary.sameFile, score(rows.filter((r) => r.kind !== "direct-import")));
  assert.deepEqual(primary.directImport, score(rows.filter((r) => r.kind === "direct-import")));
  assert.deepEqual([primary.sameFile.pairs, primary.sameFile.textual, primary.directImport.pairs], [12, 2, 10]);
  const { pairs, textual, left, right, eligible, interactions, compatible, lost } = primary.summary;
  assert.deepEqual([pairs, textual, left, right, eligible, interactions, compatible, lost], [22, 2, 2, 2, 16, 7, 9, 2]);
  const matrix = ({ tp, fp, fn, tn }) => [tp, fp, fn, tn];
  assert.deepEqual(matrix(primary.summary.control), [3, 3, 4, 6]);
  assert.deepEqual(matrix(primary.summary.hunks), [1, 1, 6, 8]);
  assert.deepEqual(matrix(primary.summary.inclusive), [3, 3, 4, 6]);
});

test("the neutral rerun preserves all observations from the first measurement", () => {
  const initial = structuredClone(primary);
  // Only the original same-file subtotal omitted the two textual controls.
  initial.sameFile.pairs -= 2;
  initial.sameFile.textual -= 2;
  const digest = createHash("sha256").update(JSON.stringify(initial, null, 2) + "\n").digest("hex");
  assert.equal(digest, "48f3a76e7ccc547d4a49ecc7b8f766654a41e505395bf84fd5a53d7333cc6644");
});

test("the separate scan sweep agrees with an independent index calculation on all 125 inputs", () => {
  const inputs = Object.keys(scanChecks());
  assert.equal(scan.inputs, 125);
  assert.equal(inputs.length, 125);
  assert.equal(scan.casesSha256, primary.casesSha256);
  const expected = [];
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) for (let c = 0; c < 5; c++) {
    const values = [a, b, c];
    const shifted = [a, b - 1, c - 2];
    if (values.indexOf(Math.min(...values)) !== shifted.indexOf(Math.min(...shifted))) expected.push(values.join(""));
  }
  assert.equal(expected.length, 45);
  assert.deepEqual(scan.rows.map((r) => r.id), ["scan-pair", "scan-control"]);
  for (const [i, row] of scan.rows.entries()) {
    const base = primary.results[0].rows.find((r) => r.id === row.id);
    assert.equal(base.outcome, "compatible");
    assert.deepEqual(row.git, base.git);
    const failed = i ? [] : expected;
    assert.deepEqual(row.failures, { base: [], left: [], right: [], forward: failed, reverse: failed });
    const copy = structuredClone(base);
    for (const [key, run] of Object.entries(copy.contracts)) {
      run.results = Object.fromEntries(inputs.map((id) => [id, !row.failures[key].includes(id.slice(6))]));
    }
    assert.deepEqual(scanResult(copy, base), row);
    copy.contracts.left.tree = copy.contracts.base.tree;
    assert.throws(() => scanResult(copy, base));
  }
});

test("calibration is bound to the missed primary observation and preserves matched controls", () => {
  const { primarySha256, inputs, extra, ...result } = read("merge-calibration-results.json");
  const digest = createHash("sha256").update(JSON.stringify(primary, null, 2) + "\n").digest("hex");
  assert.equal(primarySha256, digest);
  const names = Object.keys(calibrationChecks());
  assert.equal(inputs, 81);
  assert.equal(names.length, 81);
  const expected = names.filter((name) => {
    const values = JSON.parse(name);
    const shifted = values.map((value, i) => value - i);
    return values.indexOf(Math.min(...values)) !== shifted.indexOf(Math.min(...shifted));
  });
  assert.equal(expected.length, 59);
  assert.deepEqual(extra[0].failures.forward, expected);
  assert.deepEqual(extra[1].failures.forward, []);
  const calibrated = calibratedSummary(primary, extra);
  assert.deepEqual(result, { version: 1, ...calibrated });
  assert.equal(calibrated.controlsPass, true);
  assert.equal(calibrated.summary.interactions, 8);
  assert.equal(primary.summary.interactions, 7);
  assert.equal(primary.controlsPass, false);
  const broken = structuredClone(extra);
  broken[0].failures.left = [names[0]];
  assert.equal(calibratedSummary(primary, broken).controlsPass, false);
  broken[0].failures.forward = [];
  assert.throws(() => calibratedSummary(primary, broken));
});
