import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { blobTransport } from "../scripts/benchmarks/contract-batch-blobs.mjs";
import { sizedGroups, sizedListing } from "../scripts/benchmarks/contract-sized-blobs.mjs";
import { sizedReport } from "../scripts/benchmarks/check-sized-blobs.mjs";
import { verifyControls } from "../scripts/benchmarks/probe-sized-blobs.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";

const names = ["src/a.js", "src/b.js", "src/c.js", "src/d.js"];
const tree = "a".repeat(40);
const repo = process.cwd();
const record = (id, n, name) => "100644 blob " + id + " " + String(n).padStart(7) + "\t" + name + "\0";

function setup(sizes, delta = 0) {
  const sources = sizes.map((n, i) => Buffer.alloc(n, 65 + i));
  const ids = sources.map(blobId);
  const calls = [];
  const paths = names.slice(0, sizes.length);
  const f = {
    repo,
    listPaths(_, requested, dir, long) {
      assert.equal(long, true);
      return Buffer.from(requested.map((name) => {
        const i = names.indexOf(name);
        return record(ids[i], sizes[i] + (i === 1 ? delta : 0), name);
      }).join(""));
    },
    readBlob(id) { return sources[ids.indexOf(id)]; },
    readBlobs(group, dir) {
      calls.push([group, dir]);
      return Buffer.concat(group.map((id) => {
        const bytes = sources[ids.indexOf(id)];
        return Buffer.concat([Buffer.from(id + " blob " + bytes.length + "\n"), bytes, Buffer.from("\n")]);
      }));
    }
  };
  return { ...blobTransport(f, "sized"), calls, ids, paths, sources };
}

test("sized listings require complete, unique, bounded records and consistent object lengths", () => {
  const id = "b".repeat(40);
  const paths = names.slice(0, 2);
  const first = record(id, 12, paths[0]), second = record(id, 12, paths[1]);
  const valid = sizedListing(Buffer.from(first + second), paths);
  assert.equal(valid.lengths.size, 1);
  assert.equal(valid.lengths.get(id), 12);
  assert.equal(valid.raw.toString(), paths.map((p) => "100644 blob " + id + "\t" + p + "\0").join(""));
  for (const raw of [first, first + first, first + second.slice(0, -1), first + record(id, 13, paths[1]),
    first + second.replace("12", "?"), first + second.replace("12", "-1"),
    first + second.replace("12", "01"), first + second.replace("blob", "tree"),
    first + second.replace(id, "0".repeat(40)), first + second.replace(paths[1], names[2]),
    first + record(id, "9007199254740993", paths[1]), Buffer.alloc(65537)]) {
    assert.equal(sizedListing(Buffer.from(raw), paths), null);
  }
});

test("a reply at exactly 256 KiB fits and one additional byte forces individual reads", () => {
  for (const extra of [0, 1]) {
    const { fixture, ids, paths, stats, sources, calls } = setup([130000, 132036 + extra]);
    fixture.listPaths(tree, paths);
    for (const [i, id] of ids.entries()) assert.deepEqual(fixture.readBlob(id), sources[i]);
    assert.deepEqual(stats.sizing.planned, extra ? [] : [262144]);
    assert.equal(stats.received, extra ? 0 : 262144);
    assert.equal(stats.sizing.splits, extra);
    assert.equal(calls.length, 1 - extra);
    assert.equal(stats.exact, 2 * extra);
  }
  const ids = Array.from({ length: 25 }, (_, i) => i.toString(16).padStart(40, "0"));
  const plan = sizedGroups(ids, new Map(ids.map((id) => [id, 1])));
  assert.deepEqual(plan.groups.map((g) => g.ids.length), [24, 1]);
  assert.equal(plan.splits, 0);
});

test("an incorrect length for the last object rejects even the first verified member", () => {
  const { fixture, ids, paths, stats, sources } = setup([10, 20], 1);
  fixture.listPaths(tree, paths);
  for (const [i, id] of ids.entries()) assert.deepEqual(fixture.readBlob(id), sources[i]);
  assert.equal(stats.sizing.mismatches, 1);
  assert.equal(stats.rejected, 1);
  assert.equal(stats.served, 0);
  assert.equal(stats.fallback, 2);
  assert.equal(stats.exactBytes, 30);
});

test("pending data blocks a second speculative group without hiding reads or crossing clones", () => {
  const { fixture, ids, paths, stats, calls, sources, close } = setup([10, 140000, 140000, 10]);
  fixture.listPaths(tree, paths);
  assert.deepEqual(fixture.readBlob(ids[0]), sources[0]);
  assert.deepEqual(fixture.readBlob(ids[2]), sources[2]);
  assert.deepEqual(fixture.readBlob(ids[3]), sources[3]);
  const other = join(repo, "other");
  fixture.listPaths(tree, paths, other);
  assert.deepEqual(fixture.readBlob(ids[3], other), sources[3]);
  close();
  assert.deepEqual(calls, [[ids.slice(0, 2), repo], [ids.slice(2), other]]);
  assert.equal(stats.sizing.blocked, 1);
  assert.equal(stats.unusedBytes, 280000);
  assert.equal(stats.exact, 2);
  assert.equal(stats.rejected, 0);
});

const load = (name) => JSON.parse(readFileSync(new URL(
  "../docs/development/sized-blobs-" + name + ".json", import.meta.url)));

test("missing and malformed metadata force exact tree reads and inconsistent sizes reject batches", () => {
  const controls = load("controls");
  verifyControls(controls);
  assert.equal(controls.length, 18);
  for (const c of controls) {
    assert.equal(c.served, 0);
    if (c.mode === "inconsistent") {
      assert.ok(c.mismatches > 0);
      assert.equal(c.mismatches, c.batches);
    } else {
      assert.equal(c.invalid, 5);
      assert.ok(c.queries > 0);
    }
  }
  controls[0].exact--;
  assert.throws(() => verifyControls(controls));
});

test("replay includes listing overhead and every comparison across the six frozen cases", () => {
  const sessions = [load("forward"), load("reverse")];
  const report = sizedReport(...sessions);
  assert.deepEqual(report, load("results"));
  for (const [k, session] of sessions.entries()) {
    for (const record of session.results) {
      const row = report.results.find((item) => item.id === record.id);
      const { metrics, results } = row.summaries[k];
      const totals = {};
      for (const [arm, metric] of Object.entries(metrics)) {
        const listings = [];
        totals[arm] = record.rounds.map((round) => {
          const s = round.find((x) => x.arm === arm);
          const t = s.transport;
          assert.equal(metric.calls, t.exact + t.groups.length + 10);
          assert.equal(t.exactBytes + t.servedBytes, s.bytes);
          assert.equal(metric.listingBytes, s.listings.bytes + (arm === "sized" ? s.listings.entries * 8 : 0));
          listings.push(s.listings.ns);
          if (arm === "sized") {
            assert.equal(t.rejected, 0);
            assert.equal(t.sizing.planned.reduce((a, b) => a + b, 0), t.received);
            assert.ok(t.sizing.planned.every((n) => n <= 262144));
            assert.equal(t.sizing.splits, record.id.endsWith("-132") ? 4 : 0);
          }
          return s.total;
        });
        listings.sort((a, b) => a - b);
        assert.deepEqual(metric.listingNs, { median: (listings[3] + listings[4]) / 2, p95: listings[7] });
      }
      for (const [arm, stats] of Object.entries(results)) {
        const delta = totals[arm].map((n, i) => n - totals.sized[i]);
        assert.equal(stats.saving, delta.reduce((a, b) => a + b));
        assert.equal(stats.wins, delta.filter((n) => n > 0).length);
        assert.equal(stats.passes, stats.wins >= 7 && stats.saving > 0);
        assert.equal(row.repeatable[arm], row.summaries.every((s) => s.results[arm].passes));
      }
    }
  }
});

test("replay rejects altered budgets, uncharged metadata and missing evidence", () => {
  const reverse = load("reverse");
  for (const mutate of [
    (s) => { s.transport.sizing.bytes--; },
    (s) => { s.transport.sizing.calls--; },
    (s) => { s.transport.sizing.splits--; },
    (s) => { s.transport.sizing.planned[0]++; },
    (s) => { s.transport.sizing.mismatches++; },
    (s) => { s.transport.unusedBytes--; },
    (s) => { s.listings.ns = s.total; },
    (s) => { s.requests = "0".repeat(64); },
    (s) => { s.evidence = "0".repeat(64); }
  ]) {
    const forward = load("forward");
    const record = forward.results.find((r) => r.id === "ramda-132");
    mutate(record.rounds[0].find((s) => s.arm === "sized"));
    assert.throws(() => sizedReport(forward, reverse));
  }
});
