import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gitFixture } from "./helpers/git-fixture.js";
import { createSwitch } from "../scripts/benchmarks/contract-overflow-switch.mjs";
import { confirmationReport } from "../scripts/benchmarks/check-bounded-confirmation.mjs";

const source = "src/api.js";
const suite = { entries: [source] };
const base = { project: "demo", revision: "a".repeat(40), tree: "b".repeat(40) };
const entry = (path) => "100644 blob " + "c".repeat(40) + "\t" + path;
const reader = (arm = "wide") => createSwitch({ arm, recordTransport: true });
function paths(size) {
  const rest = size - entry(source).length - 1;
  return Array.from({ length: 400 }, (_, i) =>
    ("src/p" + i + "-").padEnd(Math.floor(rest / 400) + Number(i < rest % 400) - 54, "x"));
}

function listing(size, change = () => {}) {
  const names = paths(size);
  change(names);
  const bytes = Buffer.from([source, ...names].map(entry).join("\0") + "\0");
  assert.equal(bytes.length, size);
  return bytes;
}

test("extra transport bytes can confirm a limit but cannot supply modules", () => {
  for (const size of [65536, 65537, 65538, 70000, 73728]) {
    const policy = reader();
    let calls = 0;
    const f = { repo: process.cwd(), root: process.cwd(), listTree(tree, prefix, dir, probe) {
      assert.deepEqual([tree, prefix, dir, probe], [base.tree, "src", f.repo, "wide"]);
      calls++;
      return listing(size);
    } };
    const plan = policy.select(f, base, suite);
    assert.deepEqual(plan.probe.transport, { budget: 73728, received: size, failure: null });
    assert.equal(plan.probe.listings.calls, 1);
    if (size === 65536) {
      assert.equal(plan.mode, "recursive");
      assert.equal(plan.recursive.reader.git(["ls-tree", base.tree, "--", source]), entry(source));
      assert.equal(plan.recursive.stats.listings.served, 1);
    } else {
      assert.equal(plan.mode, "two");
      assert.equal(plan.reason, "bytes");
      assert.equal(plan.recursive, undefined);
      assert.equal(plan.probe.listings.entries, 0);
      assert.equal(plan.probe.listings.bytes, 0);
      assert.equal(plan.probe.overflow.bytes, 1);
      assert.equal(policy.select(f, base, suite).probe, null);
    }
    assert.equal(calls, 1);
  }
});

test("incomplete or invalid replies beyond 64 KiB require exact reads and a fresh probe", () => {
  const badEncoding = listing(73728);
  badEncoding[badEncoding.length - 2] = 0xff;
  const duplicate = listing(73728, (names) => { names[399] = names[398]; });
  const unsafe = listing(73728, (names) => { names[399] = "src/../" + names[399].slice(7); });
  for (const response of [badEncoding, duplicate, unsafe, listing(73728).subarray(0, -1), listing(73729),
    Object.assign(Error(), { code: "ENOBUFS" }), Object.assign(Error(), { code: "EAGAIN" })]) {
    const policy = reader();
    let calls = 0;
    const f = { repo: process.cwd(), root: process.cwd(), git: () => entry(source), listTree() {
      if (++calls > 1) return listing(73728);
      if (response instanceof Error) throw response;
      return response;
    } };
    const first = policy.select(f, base, suite);
    assert.equal(first.reason, null);
    assert.equal(first.mode, "recursive");
    assert.equal(first.probe.listings.invalid, 1);
    assert.equal(first.probe.overflow.bytes, 0);
    if (response instanceof Error) {
      assert.equal(first.probe.transport.received, null);
      assert.equal(first.probe.transport.failure, response.code === "ENOBUFS" ? "buffer" : "git");
    }
    assert.equal(first.recursive.reader.git(["ls-tree", base.tree, "--", source]), entry(source));
    assert.equal(first.recursive.stats["ls-tree"].calls, 1);
    assert.equal(policy.select(f, base, suite).reason, "bytes");
    assert.equal(calls, 2);
  }
});

test("real Git confirms exactly 72 KiB, retries above it and clears the decision on revision changes", (t) => {
  const f = gitFixture(t, { committed: false });
  f.write(source, "export default 1;\n");
  const original = f.commit("Small base");
  for (const name of paths(73728)) f.write(name, "unrelated\n");
  const padded = f.commit("Exactly 72 KiB");
  const wide = reader();
  const select = (policy = wide) => policy.select(f, {
    project: "demo", revision: f.git(["rev-parse", "HEAD"]), tree: f.git(["rev-parse", "HEAD^{tree}"])
  }, suite);
  assert.equal(select(reader("switch")).probe.transport.failure, "buffer");
  const first = select();
  assert.equal(first.reason, "bytes");
  assert.equal(first.probe.transport.received, 73728);
  assert.equal(select().probe, null);
  f.git(["commit", "--allow-empty", "-m", "Same tree, new revision"]);
  assert.equal(select().reason, "bytes");
  const old = paths(73728);
  const next = paths(73729);
  const changed = old.findIndex((path, i) => path !== next[i]);
  f.git(["mv", old[changed], next[changed]]);
  f.commit("One byte beyond");
  for (let i = 0; i < 2; i++) {
    const plan = select();
    assert.equal(plan.mode, "recursive");
    assert.deepEqual(plan.probe.transport, { budget: 73728, received: null, failure: "buffer" });
  }
  f.git(["switch", "--detach", original]);
  assert.equal(select().mode, "recursive");
  f.git(["switch", "--detach", padded]);
  assert.equal(select().reason, "bytes");
});

const load = (name) => JSON.parse(readFileSync(
  new URL("../docs/development/bounded-confirmation-" + name + ".json", import.meta.url)));

test("replay verifies observed work and paired savings in both processes", () => {
  const sessions = [load("forward"), load("reverse")];
  const report = confirmationReport(...sessions);
  assert.deepEqual(report, load("results"));
  for (const [k, session] of sessions.entries()) {
    assert.equal(createHash("sha256").update(JSON.stringify(session)).digest("hex"), report.sessionSha256[k]);
    for (const record of session.results) {
      const result = report.results.find((item) => item.id === record.id);
      const { metrics, results } = result.summaries[k];
      const totals = {};
      for (const [arm, metric] of Object.entries(metrics)) {
        totals[arm] = record.rounds.map((round) => {
          const tasks = round.find((seq) => seq[0].arm === arm);
          let calls = 0, rejected = 0;
          for (const sample of tasks) {
            for (const op of ["listings", "ls-tree", "rev-parse", "write-tree", "blob"]) calls += sample[op].calls;
            for (const count of Object.values(sample.discoveryCalls ?? {})) calls += count;
            rejected += sample.listings.invalid;
            if (sample.decision?.reason) {
              calls += sample.decision.probe.listings.calls;
              rejected += sample.decision.probe.listings.invalid;
            }
          }
          assert.equal(calls, metric.calls);
          assert.equal(rejected, metric.rejected);
          return tasks.reduce((n, sample) => n + sample.total, 0);
        });
      }
      for (const [arm, stats] of Object.entries(results)) {
        const differences = totals[arm].map((n, i) => n - totals.wide[i]);
        assert.equal(stats.saving, differences.reduce((a, b) => a + b, 0));
        assert.equal(stats.wins, differences.filter((n) => n > 0).length);
        assert.equal(stats.passes, stats.wins >= 7 && stats.saving > 0);
      }
    }
  }
});

test("reject altered transport, uncharged work, incorrect fallback, incomplete observations and drift", () => {
  const reverse = load("reverse");
  for (const mutate of [
    (s) => { s[0].decision.probe.transport.budget++; },
    (s) => { s[0].decision.probe.transport.received--; },
    (s) => { s[0].decision.probe.transport.failure = "buffer"; },
    (s) => { s[0].decision.probe.listings.invalid = 0; },
    (s) => { s[0].decision.probe.listings.calls++; },
    (s) => { s[0].total = s[0].decision.ns + s[0].discovery; },
    (s) => { s[1].decision.probe = s[0].decision.probe; },
    (s) => { s[4].fallback.pop(); },
    (_, r) => { r.rounds.pop(); },
    (_, r) => { r.visits[0].base.shape.bytes--; },
    (_, r) => { r.rounds[0].find((seq) => seq[0].arm === "switch")[0].decision.probe.transport.failure = "git"; },
    (_, r) => { r.rounds[0].find((seq) => seq[0].arm === "switch")[3]["ls-tree"].calls--; }
  ]) {
    const forward = load("forward");
    const record = forward.results.find((x) => x.id === "ramda-73728");
    mutate(record.rounds[0].find((seq) => seq[0].arm === "wide"), record);
    assert.throws(() => confirmationReport(forward, reverse));
  }
  assert.throws(() => confirmationReport({ failure: {} }, reverse), /Rejected/);
});
