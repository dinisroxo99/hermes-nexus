import assert from "node:assert/strict";
import { join } from "node:path";
import { gitFixture } from "./git-fixture.js";
import { profile } from "../../scripts/benchmarks/selection-coverage.mjs";
import { selectChecks } from "../../scripts/benchmarks/select-merge-checks.mjs";

const cleanup = [];
try {
  const f = gitFixture({ after(fn) { cleanup.push(fn); } }, { committed: false });
  // The benchmark harness only fetches from its two fixed local directory names.
  const provider = "src/leaf.js";
  const caller = "src/use.js";
  f.write(provider, [
    "export default function leaf(n) {",
    "  if (n > 0) {",
    "    return n + 1;",
    "  }",
    "  return 0;",
    "}"
  ].join("\n"));
  f.write(caller, 'import leaf from "./leaf.js";\nexport default function use(n) {\n  return leaf(n);\n}\n');
  f.write("src/unrelated.js", "export default function other() {return 1;}\n");
  const revision = f.commit();
  f.git(["clone", "--bare", f.repo, join(f.root, "ramda")]);
  f.write(provider, "throw Error('wrong checkout')");
  const contract = {
    entries: [provider, caller],
    expressions: { hit: "caller(2) === 3", miss: "caller(-1) === 0", provider: "api(1) === 2", unused: "true" }
  };
  const measure = (suite) => profile(f.root, { project: "ramda", revision, checks: { example: suite } });
  const catalogue = await measure(contract);
  const points = contract.entries.map((path) => ({ path, line: 3, before: catalogue.suites.example.sources[path] }));
  const decision = selectChecks(catalogue, revision, points);
  assert.deepEqual(decision.either.names, ["hit", "miss", "provider"]);
  assert.deepEqual(decision.both.names, ["hit"]);
  assert.deepEqual(await measure(contract), catalogue);
  await assert.rejects(measure({ ...contract, expressions: { failed: "false" } }), /Original contract/);
  await assert.rejects(measure({ entries: [provider, "src/unrelated.js"], expressions: { ok: "true" } }), /direct import/);
} finally {
  for (const fn of cleanup) fn();
}
