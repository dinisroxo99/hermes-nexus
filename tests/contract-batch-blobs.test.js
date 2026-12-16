import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gitFixture } from "./helpers/git-fixture.js";
import { blobTransport, decodeBlobs } from "../scripts/benchmarks/contract-batch-blobs.mjs";
import { batchReport } from "../scripts/benchmarks/check-batch-blobs.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";

const names = ["src/a.js", "src/b.js", "src/c.js"];
const sources = ["export default 'π';\n", "export default 2;", "export default 3;\n\n"].map((s) => Buffer.from(s));
const ids = sources.map(blobId);
const tree = "a".repeat(40);
const frame = (bytes) => Buffer.concat([Buffer.from(blobId(bytes) + " blob " + bytes.length + "\n"),
  bytes, Buffer.from("\n")]);
const reply = (group) => Buffer.concat(group.map((id) => frame(sources[ids.indexOf(id)])));

test("batch parser checks exact bytes and rejects the whole response on any bad record", () => {
  const raw = reply(ids);
  const valid = decodeBlobs(ids, raw);
  assert.deepEqual([...valid.values()], sources);
  const text = raw.toString();
  for (const bad of [raw.subarray(0, -1), Buffer.concat([raw, Buffer.from("x")]),
    Buffer.from(text.replace(" blob ", " tree ")), Buffer.from(text.replace(" blob ", " blob 0")),
    Buffer.from(text.replace(" blob ", " blob 1")), Buffer.from(text.replace("π", "α")),
    Buffer.from(text.replaceAll(ids[2], ids[0])), reply([...ids].reverse()),
    Buffer.from(ids[0] + " missing\n"), Buffer.alloc(262145)]) {
    assert.equal(decodeBlobs(ids, bad), null);
  }
  for (const bytes of [Buffer.from([0xff]), Buffer.from([0])]) {
    const bad = Buffer.concat([frame(sources[0]), frame(bytes)]);
    assert.equal(decodeBlobs([ids[0], blobId(bytes)], bad), null);
  }
  assert.equal(decodeBlobs([ids[0], ids[0]], reply([ids[0], ids[0]])), null);
  raw.fill(0);
  assert.deepEqual([...valid.values()], sources);
});

test("real Git preserves UTF-8, internal newlines and absent final newlines", (t) => {
  const f = gitFixture(t);
  for (const [i, name] of names.entries()) f.write(name, sources[i]);
  f.commit();
  const raw = f.readBlobs(ids);
  assert.deepEqual(raw, reply(ids));
  for (const bad of [[], [ids[0]], [ids[0], ids[0]], ["HEAD", ids[0]],
    [ids[0] + "\n", ids[1]], Array.from({ length: 25 }, (_, i) => i.toString(16).padStart(40, "0"))]) {
    assert.throws(() => f.readBlobs(bad), /Invalid fixture/);
  }
  const { fixture, stats, close } = blobTransport(f, "batch");
  fixture.listPaths(f.git(["rev-parse", "HEAD^{tree}"]), names);
  assert.deepEqual(fixture.readBlob(ids[1]), sources[1]);
  close();
  assert.equal(stats.served, 1);
  assert.equal(stats.unused, 2);
  assert.equal(stats.unusedBytes, sources[0].length + sources[2].length);
  assert.equal(stats.received, raw.length);
});

function setup(overrides = {}, arm = "batch") {
  return blobTransport({
    repo: process.cwd(),
    listPaths: (_, paths) => Buffer.from(paths.map((path) =>
      "100644 blob " + ids[names.indexOf(path)] + "\t" + path + "\0").join("")),
    readBlobs: reply,
    readBlob: (id) => sources[ids.indexOf(id)],
    ...overrides
  }, arm);
}

test("a failed batch never supplies an object, even before the damaged record", () => {
  for (const readBlobs of [
    (group) => reply(group).subarray(0, -1),
    (group) => reply([...group].reverse()),
    () => { throw Object.assign(Error("limit"), { code: "ENOBUFS", stdout: reply(ids) }); }
  ]) {
    const { fixture, stats } = setup({ readBlobs });
    fixture.listPaths(tree, names);
    for (const [i, id] of ids.entries()) assert.deepEqual(fixture.readBlob(id), sources[i]);
    assert.deepEqual(stats.groups, [3]);
    assert.equal(stats.served, 0);
    assert.equal(stats.rejected, 1);
    assert.equal(stats.fallback, 3);
    assert.equal(stats.exact, 3);
  }
  const { fixture } = setup({ readBlobs: () => Buffer.alloc(0), readBlob: () => { throw Error("missing"); } });
  fixture.listPaths(tree, names);
  assert.throws(() => fixture.readBlob(ids[0]), /missing/);
});

test("only the current validated listing can suggest IDs, and only for this clone and task", () => {
  const { fixture, stats } = setup();
  fixture.listPaths(tree, names.slice(0, 2));
  fixture.readBlob(ids[2]); // a new import absent from the paths
  fixture.readBlob(ids[0]);
  const other = join(fixture.repo, "other");
  fixture.readBlob(ids[1], other);
  assert.equal(stats.unused, 1);
  fixture.listPaths(tree, names, other);
  fixture.readBlob(ids[0], other);
  fixture.listPaths(tree, names);
  fixture.readBlob(ids[1]); // previously unused, now the only unseen ID
  assert.deepEqual(stats.groups, [2, 2]);
  assert.equal(stats.exact, 3);
  assert.equal(stats.unused, 2);
  const fresh = setup();
  fresh.fixture.listPaths(tree, names);
  fresh.fixture.readBlob(ids[0]);
  assert.deepEqual(fresh.stats.groups, [3]);
  const bad = setup({ listPaths: () => Buffer.from("invalid\0") });
  bad.fixture.listPaths(tree, names);
  bad.fixture.readBlob(ids[0]);
  assert.equal(bad.stats.exact, 1);
  assert.deepEqual(bad.stats.groups, []);
});

const load = (name) => JSON.parse(readFileSync(new URL(
  "../docs/development/batch-blobs-" + name + ".json", import.meta.url)));

test("replay includes all subprocesses, rejected work, paired times and changed imports", () => {
  const sessions = [load("forward"), load("reverse")];
  const report = batchReport(...sessions);
  assert.deepEqual(report, load("results"));
  for (const [k, session] of sessions.entries()) {
    for (const record of session.results) {
      const row = report.results.find((item) => item.id === record.id);
      for (const [key, indexes] of [["firstTwo", [0, 1]], ["later", [2, 3, 4]],
        ["changed", [4]], ["all", [0, 1, 2, 3, 4]]]) {
        const { metrics, results } = row.periods[key].summaries[k];
        const times = {};
        for (const [arm, metric] of Object.entries(metrics)) {
          times[arm] = record.rounds.map((round) => {
            const tasks = round.find((seq) => seq[0].arm === arm);
            let calls = 0, total = 0, volume = 0;
            for (const i of indexes) {
              const s = tasks[i];
              const tr = s.transport;
              calls += tr.exact + tr.groups.length + (i === 0 ? 1 : 0);
              for (const op of ["listings", "ls-tree", "rev-parse", "write-tree"]) calls += s[op].calls;
              calls += Object.values(s.discoveryCalls).reduce((a, b) => a + b);
              total += s.total;
              volume += tr.exactBytes + tr.received;
            }
            assert.equal(calls, metric.calls);
            assert.equal(volume, metric.bytes + metric.framing + metric.redundant);
            return total;
          });
          const sorted = [...times[arm]].sort((a, b) => a - b);
          assert.deepEqual(metric.total, { median: (sorted[3] + sorted[4]) / 2, p95: sorted[7] });
        }
        assert.equal(metrics.cut.rejected, indexes.length);
        assert.equal(metrics.cut.fallback, indexes.reduce((n, i) => n + record.graphs[i].paths.length, 0));
        assert.equal(metrics.batch.redundant, 0);
        assert.equal(metrics.batch.unused, 0);
        for (const [arm, stats] of Object.entries(results)) {
          const delta = times.single.map((n, i) => n - times[arm][i]);
          assert.equal(stats.saving, delta.reduce((a, b) => a + b));
          assert.equal(stats.wins, delta.filter((n) => n > 0).length);
          assert.equal(stats.passes, stats.wins >= 7 && stats.saving > 0);
          assert.equal(row.periods[key].repeatable[arm], row.periods[key].summaries.every((s) => s.results[arm].passes));
        }
      }
    }
  }
});

test("replay checks demand order even when all group counts and volumes match", () => {
  const forward = load("forward");
  const record = forward.results.find((r) => r.project === "ramda");
  const tasks = record.rounds[0].find((seq) => seq[0].arm === "four");
  const { groups } = tasks[0].transport;
  assert.notEqual(groups[0], groups[2]);
  [groups[0], groups[2]] = [groups[2], groups[0]];
  assert.throws(() => batchReport(forward, load("reverse")));
});

test("replay rejects altered work, omissions, cross-task state and incomplete evidence", () => {
  const reverse = load("reverse");
  for (const mutate of [
    (s) => { s[0].transport.received--; },
    (s) => { s[0].transport.sent--; },
    (s) => { s[1].transport.removed = 0; },
    (s) => { s[1].transport.exactBytes--; },
    (s) => { s[1].transport.layout[0].pop(); },
    (s) => { s[2].transport.groups[0]++; },
    (s) => { s[2].transport.batchNs = s[2].blob.ns; },
    (s) => { s[2].transport.rejected--; },
    (s) => { s[2].transport.fallback--; },
    (s) => { s[2].transport.unused++; },
    (s) => { s[3].hit = false; },
    (s) => { s[3].transport.served--; },
    (s) => { s[3].total = s[3].blob.ns; },
    (s) => { s[4].fallback = []; },
    (s) => { s[4].evidence = "0".repeat(64); }
  ]) {
    const forward = load("forward");
    mutate(forward.results[0].rounds[0].find((tasks) => tasks[0].arm === "cut"));
    assert.throws(() => batchReport(forward, reverse));
  }
  assert.throws(() => batchReport({ failure: {} }, reverse), /Rejected/);
});
