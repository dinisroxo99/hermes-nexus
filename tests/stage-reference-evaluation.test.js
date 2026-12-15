import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url));
const bytes = read("scripts/benchmarks/stage-reference-cases.json");
const { projects } = JSON.parse(bytes);
const report = JSON.parse(read("docs/development/stage-reference-results.json"));
const previous = JSON.parse(read("docs/development/stage-input-results.json"));

test("the historical input matrix retains both revisions and the earlier study's current projects", () => {
  assert.equal(report.version, 1);
  assert.equal(report.casesSha256, createHash("sha256").update(bytes).digest("hex"));
  assert.deepEqual(report.results.map((result) => result.project), ["d3-array", "ramda"]);
  for (const [i, result] of report.results.entries()) {
    const project = projects[i];
    assert.equal(result.project, project.id);
    assert.equal(result.versions.length, 2);
    assert.equal(result.versions[1].revision, previous.results[i].revision);
    for (const [j, version] of result.versions.entries()) {
      const release = project.releases[j];
      assert.equal(version.revision, release.revision);
      assert.match(version.revision, /^[a-f0-9]{40}$/);
      const paths = { first: project.changed[0], second: project.changed[1],
        stable: project.stable, exclusive: release.exclusive };
      for (const [name, path] of Object.entries(paths)) {
        const input = version.inputs[name];
        assert.equal(input.name, name);
        assert.equal(input.path, path);
        assert.match(input.sha256, /^[a-f0-9]{64}$/);
      }
    }
    const [old, current] = result.versions.map((v) => v.inputs);
    assert.equal(old.stable.sha256, current.stable.sha256);
    assert.notEqual(old.exclusive.path, current.exclusive.path);
    for (const key of ["first", "second"]) assert.notEqual(old[key].sha256, current[key].sha256);
  }
});

test("derive every reference verdict from the recorded paths and hashes, including reverse comparisons", () => {
  for (const project of report.results) {
    const versions = new Map(project.versions.map((v) => [v.revision, Object.values(v.inputs)]));
    const pairs = new Set();
    assert.equal(versions.size, 2);
    assert.equal(project.pairs.length, 4);
    for (const pair of project.pairs) {
      pairs.add(pair.checkout + "/" + pair.supplied);
      const observed = new Map(versions.get(pair.checkout).map((file) => [file.path, file.sha256]));
      const expected = versions.get(pair.supplied).map(({ name, path, sha256 }) => {
        if (!observed.has(path)) return { name, status: "unknown", reason: "not_observed" };
        return { name, status: observed.get(path) === sha256 ? "match" : "mismatch" };
      });
      assert.deepEqual(pair.checks, expected.sort((a, b) => a.name.localeCompare(b.name)));
    }
    assert.equal(pairs.size, 4);
    assert.deepEqual(project.controls, [
      { name: "alias", status: "unknown", reason: "ambiguous_path" },
      { name: "nested", status: "unknown", reason: "not_observed" },
      { name: "symlink", status: "unknown", reason: "not_observed" },
      { name: "byte-limit", status: "unknown", reason: "not_observed" }
    ]);
  }
});
