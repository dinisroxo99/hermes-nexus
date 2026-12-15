import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { blobReport, replayBlobs, summarizeBlobs } from "../scripts/benchmarks/check-contract-blobs.mjs";
import { batchReader, maxBytes, maxEntries } from "../scripts/benchmarks/contract-blob-reader.mjs";
import { blobCases, captureProject, recordBatch, strategies } from "../scripts/benchmarks/measure-contract-blobs.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";

const data = JSON.parse(readFileSync(new URL("../docs/development/blob-results.json", import.meta.url)));
const repo = resolve("fixture");
const other = resolve("clone");

test("private copies isolate consumers, original buffers, clones and batches", () => {
  const bytes = Buffer.from("source\n");
  const oid = blobId(bytes);
  const fixture = { repo, readBlob(id, dir) {
    assert.equal(id, oid);
    if (dir === other) throw Error("missing object in clone");
    return bytes;
  } };
  const { reader, stats } = batchReader(fixture, true);
  reader.readBlob(oid).fill(0);
  reader.readBlob(oid, repo).fill(1);
  assert.equal(reader.readBlob(oid).toString(), "source\n");
  assert.throws(() => reader.readBlob(oid, other), /missing object/);
  assert.deepEqual([stats.blob.calls, stats.hits, stats.entries, stats.bytes], [2, 2, 1, 7]);
  assert.throws(() => batchReader(fixture, true).reader.readBlob(oid), /Unverified/);
  const fresh = batchReader({ repo, readBlob: () => Buffer.from("source\n") }, false);
  for (let i = 0; i < 2; i++) fresh.reader.readBlob(oid);
  assert.equal(fresh.stats.blob.calls, 2);
  assert.equal(fresh.stats.entries, 0);
});

test("never admit incorrect object identifiers, binary data, missing reads or broken UTF-8", () => {
  let bytes = Buffer.from("wrong");
  const { reader, stats } = batchReader({ repo, readBlob: () => bytes }, true);
  const oid = blobId("valid");
  assert.throws(() => reader.readBlob("HEAD:path"));
  assert.throws(() => reader.readBlob(oid, "relative"));
  assert.equal(stats.blob.calls, 0);
  assert.throws(() => reader.readBlob(oid), /Unverified/);
  for (bytes of [Buffer.from([0]), Buffer.from([255])]) {
    assert.throws(() => reader.readBlob(blobId(bytes)), /Unverified/);
  }
  assert.equal(stats.entries, 0);
  bytes = Buffer.from("valid");
  assert.deepEqual(reader.readBlob(oid), bytes);
  assert.equal(stats.entries, 1);
});

test("entry and byte limits bypass new objects without evicting validated bytes", () => {
  for (const [limit, size] of [[maxEntries, 12], [16, maxBytes / 16]]) {
    let source;
    const { reader, stats } = batchReader({ repo, readBlob: () => source }, true);
    for (let i = 0; i <= limit; i++) {
      source = Buffer.from(String(i).padStart(size, "x"));
      assert.deepEqual(reader.readBlob(blobId(source)), source);
    }
    reader.readBlob(blobId(source));
    const first = Buffer.from("0".padStart(size, "x"));
    assert.deepEqual(reader.readBlob(blobId(first)), first);
    assert.deepEqual([stats.entries, stats.bytes, stats.hits, stats.bypass], [limit, limit * size, 1, 2]);
  }
});

test("real Git mode and tree changes preserve fresh VM, graph and verdict isolation", () => {
  const helper = fileURLToPath(new URL("./helpers/check-blob-fixture.mjs", import.meta.url));
  execFileSync(process.execPath, ["--experimental-vm-modules", helper], { timeout: 30000 });
});

test("all raw batches replay with identical Git controls and independent reuse decisions", () => {
  assert.deepEqual(replayBlobs(data), data);
  assert.equal(data.controlsPass, true);
  const { projects } = blobCases();
  assert.equal(data.results.length, 2);
  for (const [i, project] of data.results.entries()) {
    assert.deepEqual(project.rows.map((r) => r.outcome), projects[i].pairs.map((p) => p.expected));
    assert.equal(project.checks.full, 36);
    assert.ok(project.checks.intact > 0 && project.checks.intact < project.checks.full);
    for (const [fresh, cached] of [["full", "reuseFull"], ["selected", "reuseSelected"]]) {
      const qualified = project.samples.every(({ rounds }) => {
        const differences = rounds.map((r) => {
          const a = r.find((s) => s.arm === fresh), b = r.find((s) => s.arm === cached);
          assert.equal(a.blob.calls - b.blob.calls, b.hits);
          assert.ok(b.hits > 0);
          return a.total - b.total;
        });
        return differences.filter((n) => n > 0).length >= 6 && differences.reduce((a, b) => a + b) > 0;
      });
      assert.equal(project.repeatable[fresh], qualified);
    }
    for (const { summary } of project.summaries) {
      for (const arm of Object.keys(strategies)) assert.ok(summary[arm].readFraction > 0 && summary[arm].readFraction < 1);
    }
  }
});

test("tampered counts, order, retention or elapsed measurements invalidate a comparison", () => {
  for (const mutate of [
    (s) => { s.hits++; },
    (s) => { s.entries--; },
    (s) => { s.bytes = maxBytes + 1; },
    (s) => { s["rev-parse"].calls--; },
    (s) => { s["ls-tree"].calls--; },
    (s) => { s["write-tree"].calls--; },
    (s) => { s.blob.ns = s.total; },
    (s) => { s.planning = -1; },
    (s) => { s.arm = "full"; }
  ]) {
    const sample = structuredClone(data.results[0].samples[0]);
    mutate(sample.rounds[0].find((s) => s.arm === "reuseFull"));
    assert.throws(() => summarizeBlobs(sample, 4));
  }
});

test("missing individual failures disqualify even a retained interaction", () => {
  const report = structuredClone(data);
  const project = report.results[1];
  const row = project.rows.find((r) => r.outcome === "interaction");
  const omitted = row.decisions.full.names.find((name) => !row.decisions.intact.names.includes(name));
  assert.ok(omitted);
  for (const stage of ["forward", "reverse"]) row.runs[stage].results[omitted] = false;
  const changed = replayBlobs(report);
  assert.equal(changed.controlsPass, false);
  assert.equal(changed.results[1].repeatable.selected, false);
  assert.deepEqual(changed.results[1].mismatches.map((m) => m.lost), [[omitted], [omitted]]);
});

test("process comparisons reject different inputs, selections or runtimes", () => {
  const session = (order, i) => {
    const results = data.results.map(({ catalogue, rows, samples }) => structuredClone({ catalogue, rows, ...samples[i] }));
    return { order, environment: { ...data.environment }, results: i ? results.reverse() : results };
  };
  const first = session("forward", 0);
  for (const change of [
    (p) => { p.environment.node = "different"; },
    (p) => { p.results.reverse(); },
    (p) => { p.results[0].rows[0].decisions.intact.names.pop(); },
    (p) => { p.results[1].rows[1].runs.left.tree = "0".repeat(40); }
  ]) {
    const second = session("reverse", 1);
    change(second);
    assert.throws(() => blobReport(first, second));
  }
});

test("a failed control preserves completed projects, partial rounds and the rejected observation", async () => {
  const project = data.results[1];
  const { setup, rounds } = project.samples[0];
  const session = { results: [data.results[0]] };
  const partial = [rounds[0], rounds[1].slice(0, 2)];
  const sample = rounds[1][2];
  const policy = strategies[sample.arm].policy;
  const rows = project.rows;
  const plans = rows.map((row) => ({ choice: row.decisions[policy] }));
  const results = rows.map((row) => structuredClone(row.runs));
  results[0].base.tree = "0".repeat(40);
  const ok = await captureProject(session, "ramda", (progress) => {
    Object.assign(progress, { phase: "measurement", setup, rounds: partial, arm: sample.arm });
    return recordBatch(rows, { timing: { arm: policy }, plans, results }, sample, progress);
  });
  assert.equal(ok, false);
  const saved = JSON.parse(JSON.stringify(session));
  assert.deepEqual(saved.results, [data.results[0]]);
  assert.deepEqual(saved.failure.setup, setup);
  assert.deepEqual(saved.failure.rounds, partial);
  assert.deepEqual(saved.failure.rejected.sample, sample);
  assert.deepEqual(saved.failure.rejected.results, results);
  assert.match(saved.failure.error.message, /Different checks or Git trees/);
  assert.throws(() => blobReport(saved, {}), /Rejected measurement/);
});
