// Reuse only lengths and visit indices from the frozen graphs. Synthetic
// files have unrelated literal names of equal byte length. Never load a
// third-party module or pass a nested source path to the Git fixture.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gitFixture } from "../../tests/helpers/git-fixture.js";
import { orderReport } from "./check-import-order.mjs";
import { blobTransport } from "./contract-batch-blobs.mjs";
import { frozenGraphs, policies, primary } from "./replay-import-order.mjs";
import { blobId } from "./select-merge-checks.mjs";

export function baseline() {
  const raw = readFileSync(new URL("../../docs/development/import-order-traces.json", import.meta.url));
  const trace = JSON.parse(raw);
  const report = orderReport(trace);
  assert.equal(report.traceSha256, "a3a3343b8da44b3734b52f3b50afc876700f762c1e80b38c61620b511e3ce1a9");
  const saved = readFileSync(new URL("../../docs/development/import-order-results.json", import.meta.url));
  assert.deepEqual(report, JSON.parse(saved));
  return { trace, report, cases: frozenGraphs().cases };
}

function fixture(row, git) {
  const names = row.paths.map((p, i) => "src/" + String(i).padStart(2, "0") +
    "x".repeat(Buffer.byteLength(p) - 9) + ".js");
  const bytes = row.objects.map(([, n], i) => Buffer.alloc(n, 65 + i));
  const ids = bytes.map(blobId);
  const positions = new Map(ids.map((id, i) => [id, i]));
  assert.equal(positions.size, ids.length);
  const records = ids.map((id, i) => Buffer.concat([
    Buffer.from(id + " blob " + bytes[i].length + "\n"), bytes[i], Buffer.from("\n")
  ]));
  const listing = Buffer.from(names.map((path, i) =>
    "100644 blob " + ids[i] + " " + String(bytes[i].length).padStart(7) + "\t" + path + "\0").join(""));
  assert.equal(listing.length, row.listingBytes);
  let tree = "a".repeat(40);
  if (git) {
    for (const [i, path] of names.entries()) git.write(path, bytes[i]);
    git.commit("Synthetic object sizes");
    tree = git.git(["rev-parse", "HEAD^{tree}"]);
  }
  return (policy, demand, reconsider) => {
    const requests = [], blocked = [];
    const transport = {
      repo: git?.repo ?? "synthetic",
      listPaths(ref, paths, dir, long) {
        assert.equal(long, true);
        if (!git) return listing;
        const actual = git.listPaths(ref, paths, dir, long);
        assert.ok(actual.equals(listing));
        return actual;
      },
      readBlob(id, dir) {
        const i = positions.get(id);
        requests.push([i]);
        return git ? git.readBlob(id, dir) : bytes[i];
      },
      readBlobs(group, dir) {
        const indices = group.map((id) => positions.get(id));
        requests.push(indices);
        return git ? git.readBlobs(group, dir) : Buffer.concat(indices.map((i) => records[i]));
      }
    };
    const { fixture: reader, stats, close } = blobTransport(transport, policy, { reconsider });
    reader.listPaths(tree, names);
    for (const i of demand) {
      const before = stats.sizing.blocked;
      assert.ok(reader.readBlob(ids[i]).equals(bytes[i]));
      if (stats.sizing.blocked !== before) blocked.push(i);
    }
    close();
    assert.equal(stats.unused + stats.rejected + stats.fallback + stats.sizing.invalid, 0);
    assert.equal(stats.exactBytes + stats.servedBytes, row.payload);
    assert.equal(stats.sizing.bytes, row.listingBytes);
    return { requests, blocked, ...stats.reconsider,
      pipeBytes: stats.sent + stats.received + stats.exactBytes + stats.sizing.bytes };
  };
}

export function replayGroups() {
  const { trace, report, cases } = baseline();
  const roots = cases.map((row, i) => {
    const run = fixture(row);
    const trials = trace.roots[i].trials.map(({ order, demand }) => ({
      order, traces: Object.fromEntries(policies.map((arm) => [arm, run(arm, demand, true)]))
    }));
    return { root: row.root, trials };
  });
  return { version: 1, mode: "synthetic", baselineSha256: report.traceSha256, roots };
}

// Exercise Git framing separately. The same disposable object database
// serves both readers, each with a fresh transport and pending store.
export function checkGitControls(raw) {
  const { trace, report, cases } = baseline();
  let pairs = 0;
  for (const [i, row] of cases.entries()) {
    const cleanups = [];
    try {
      const git = gitFixture({ after: (fn) => cleanups.push(fn) }, { committed: false });
      const run = fixture(row, git);
      for (const [j, trial] of trace.roots[i].trials.slice(0, primary.length).entries()) {
        for (const arm of policies) {
          const fixed = run(arm, trial.demand, false);
          const { requests, blocked } = trial.traces[arm];
          const { pipeBytes } = report.roots[i].primary[j].costs[arm];
          assert.deepEqual(fixed, { requests, blocked, pipeBytes });
          assert.deepEqual(run(arm, trial.demand, true), raw.roots[i].trials[j].traces[arm]);
          pairs++;
        }
      }
    } finally {
      for (const fn of cleanups) fn();
    }
  }
  return pairs;
}

if (process.argv[1] === import.meta.filename) {
  if (process.argv.length === 2) console.log(JSON.stringify(replayGroups()));
  else {
    assert.equal(process.argv.length, 4);
    assert.equal(process.argv[2], "--git");
    const raw = JSON.parse(readFileSync(process.argv[3], "utf8"));
    assert.deepEqual(raw, replayGroups());
    console.log("Verified paired synthetic Git controls", checkGitControls(raw));
  }
}
