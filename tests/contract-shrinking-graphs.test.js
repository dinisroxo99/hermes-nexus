import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gitFixture } from "./helpers/git-fixture.js";
import { blobTransport } from "../scripts/benchmarks/contract-batch-blobs.mjs";
import { shrinkingReport } from "../scripts/benchmarks/check-shrinking-graphs.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";

const names = ["src/a.js", "src/b.js", "src/c.js", "src/d.js"];
const sources = names.map((p) => Buffer.from(p));
const ids = sources.map(blobId);
const tree = "a".repeat(40);
const repo = process.cwd();
const other = join(repo, "other");

function setup(fail = false) {
  const calls = [];
  const f = {
    repo,
    listPaths: (_, paths) => Buffer.from(paths.map((path) =>
      "100644 blob " + ids[names.indexOf(path)] + "\t" + path + "\0").join("")),
    readBlobs(group, dir) {
      calls.push([dir, group]);
      if (fail) throw Object.assign(Error(), { code: "ENOBUFS", stdout: Buffer.alloc(20) });
      return Buffer.concat(group.map((id) => {
        const bytes = sources[ids.indexOf(id)];
        return Buffer.concat([Buffer.from(id + " blob " + bytes.length + "\n"), bytes, Buffer.from("\n")]);
      }));
    },
    readBlob: (id) => sources[ids.indexOf(id)]
  };
  return { ...blobTransport(f, "trim"), calls };
}

test("unused data disables grouping only on later visits in this task and clone", () => {
  for (const fail of [false, true]) {
    const { fixture, stats, close, calls } = setup(fail);
    fixture.listPaths(tree, names, repo);
    assert.deepEqual(fixture.readBlob(ids[0], repo), sources[0]);
    fixture.listPaths(tree, names, other);
    for (const id of ids) fixture.readBlob(id, other);
    fixture.listPaths(tree, names, repo);
    for (const [i, id] of ids.entries()) {
      if (i) assert.deepEqual(fixture.readBlob(id, repo), sources[i]);
    }
    close();
    assert.deepEqual(calls, [[repo, ids], [other, ids]]);
    assert.equal(stats.individualVisits, 1);
    assert.equal(stats.unused, fail ? 0 : 3);
    assert.equal(stats.unusedBytes, fail ? 0 : sources.slice(1).reduce((a, b) => a + b.length, 0));
    assert.equal(stats.rejected, fail ? 2 : 0);
    assert.equal(stats.fallback, fail ? 5 : 0);
    assert.equal(stats.exact, fail ? 8 : 3);
    const fresh = setup();
    fresh.fixture.listPaths(tree, names, repo);
    fresh.fixture.readBlob(ids[0], repo);
    assert.deepEqual(fresh.stats.groups, [4]);
  }
});

test("consumed groups keep the next visit eligible and exclude only already delivered IDs", () => {
  const { fixture, stats, calls } = setup();
  fixture.listPaths(tree, names.slice(0, 2));
  fixture.readBlob(ids[1]);
  fixture.readBlob(ids[0]);
  fixture.listPaths(tree, names);
  fixture.readBlob(ids[3]);
  fixture.readBlob(ids[2]);
  assert.deepEqual(calls, [[repo, ids.slice(0, 2)], [repo, ids.slice(2)]]);
  assert.equal(stats.individualVisits, 0);
  assert.equal(stats.unusedBytes, 0);
});

test("real Git overflow discards even a complete first record and retries only requested IDs", (t) => {
  const f = gitFixture(t);
  const bytes = names.map((path, i) => Buffer.from(path + "x".repeat(i === 1 || i === 2 ? 132 * 1024 : 0)));
  for (const [i, path] of names.entries()) f.write(path, bytes[i]);
  f.commit();
  const head = f.git(["rev-parse", "HEAD^{tree}"]);
  const exact = [], errors = [];
  const { fixture, stats, close } = blobTransport({ ...f, readBlob(id, dir) {
    exact.push(id);
    return f.readBlob(id, dir);
  }, readBlobs(group, dir) {
    try {
      return f.readBlobs(group, dir);
    } catch (error) {
      errors.push(error.code);
      throw error;
    }
  } }, "trim");
  fixture.listPaths(head, names);
  assert.deepEqual(fixture.readBlob(blobId(bytes[0])), bytes[0]);
  assert.deepEqual(fixture.readBlob(blobId(bytes[2])), bytes[2]);
  fixture.listPaths(head, names);
  assert.deepEqual(fixture.readBlob(blobId(bytes[3])), bytes[3]);
  close();
  assert.deepEqual(errors, ["ENOBUFS"]);
  assert.deepEqual(exact, [0, 2, 3].map((i) => blobId(bytes[i])));
  assert.deepEqual(stats.groups, [4]);
  assert.equal(stats.served, 0);
  assert.equal(stats.rejected, 1);
  assert.equal(stats.fallback, 2);
  assert.equal(stats.individualVisits, 1);
  assert.equal(stats.unusedBytes, 0);
});

const load = (name) => JSON.parse(readFileSync(new URL(
  "../docs/development/shrinking-graphs-" + name + ".json", import.meta.url)));

test("paired replay accounts for physical Git calls and discarded and rejected output separately", () => {
  const sessions = [load("forward"), load("reverse")];
  const report = shrinkingReport(...sessions);
  assert.deepEqual(report, load("results"));
  for (const [k, session] of sessions.entries()) {
    for (const record of session.results) {
      const row = report.results.find((item) => item.id === record.id);
      const { metrics, results } = row.summaries[k];
      const totals = {};
      for (const [arm, metric] of Object.entries(metrics)) {
        let captured = 0, stdout = 0;
        totals[arm] = record.rounds.map((round) => {
          const s = round.find((x) => x.arm === arm);
          const t = s.transport;
          const errors = s.errors.reduce((a, b) => a + b.captured, 0);
          captured += errors;
          stdout += t.received + t.exactBytes;
          assert.equal(t.received, errors + metric.accepted);
          assert.equal(metric.calls, t.exact + t.groups.length + 10);
          assert.equal(t.servedBytes + t.exactBytes, s.bytes);
          assert.equal(t.exact + t.served, s.entries);
          assert.equal(metric.unused, t.unused);
          assert.equal(metric.unusedBytes, t.unusedBytes);
          return s.total;
        });
        assert.equal(captured, metric.captured.sum);
        assert.equal(stdout, metric.stdout.sum);
        const sorted = [...totals[arm]].sort((a, b) => a - b);
        assert.deepEqual(metric.total, { median: (sorted[3] + sorted[4]) / 2, p95: sorted[7] });
      }
      if (record.id.endsWith("-132")) {
        assert.equal(metrics.batch.rejected, 4);
        assert.equal(metrics.trim.rejected, 3);
        assert.equal(metrics.trim.fallback, metrics.batch.fallback - 1);
        assert.equal(metrics.trim.unusedBytes, 0);
      } else {
        assert.ok(metrics.trim.unusedBytes > 0);
        assert.equal(metrics.batch.unusedBytes, 2 * metrics.trim.unusedBytes);
      }
      for (const [name, stats] of Object.entries(results)) {
        const [before, after] = name === "trimVsBatch" ? ["batch", "trim"] : ["single", name];
        const delta = totals[before].map((n, i) => n - totals[after][i]);
        assert.equal(stats.saving, delta.reduce((a, b) => a + b));
        assert.equal(stats.wins, delta.filter((n) => n > 0).length);
        assert.equal(stats.passes, stats.wins >= 7 && stats.saving > 0);
        assert.equal(row.repeatable[name], row.summaries.every((s) => s.results[name].passes));
      }
    }
  }
});

test("replay rejects missing, misattributed and uncharged work", () => {
  const reverse = load("reverse");
  for (const mutate of [
    (s) => { s.errors[0].code = "OTHER"; },
    (s) => { s.transport.received -= s.errors[0].captured; s.errors[0].captured = 0; },
    (s) => { s.transport.rejected--; },
    (s) => { s.transport.fallback--; },
    (s) => { s.transport.unusedBytes++; },
    (s) => { s.transport.individualVisits--; },
    (s) => { s.transport.layout[0].pop(); },
    (s) => { s.transport.batchNs = s.blob.ns; },
    (s) => { s["write-tree"].calls--; },
    (s) => { s.total = s.blob.ns; },
    (s) => { s.requests = "0".repeat(64); },
    (s) => { s.evidence = "0".repeat(64); }
  ]) {
    const forward = load("forward");
    const record = forward.results.find((r) => r.id === "ramda-132");
    mutate(record.rounds[0].find((s) => s.arm === "trim"));
    assert.throws(() => shrinkingReport(forward, reverse));
  }
  assert.throws(() => shrinkingReport({ ...load("forward"), failure: {} }, reverse), /Rejected/);
});
