import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { checkArchitectureBoundaries } from "../scripts/check-architecture-boundaries.mjs";

const policyPath = "docs/project-intelligence/architecture-boundary-exceptions.json";
const root = fileURLToPath(new URL("../", import.meta.url));
const policy = JSON.parse(readFileSync(join(root, policyPath), "utf8"));
const getRule = (id) => policy.rules.find((rule) => rule.id === id);
const impact = "src/lib/project-impact.js";
const transport = "src/analyzers/external/serena-transport.js";
const selector = "src/analyzers/common/analyzer-registry.js";
const witness = "src/lib/symbol-target-completeness-witness.js";
const bridge = "src/lib/synthetic-policy-bridge.js";

function checkFixture(t, { rule: id, origin, target }, files) {
  const rule = getRule(id);
  assert.ok(rule?.roots.includes(origin), `missing policy root: ${id}: ${origin}`);
  const fixture = mkdtempSync(join(tmpdir(), "nexus-architecture-policy-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  for (const [file, contents] of Object.entries(files)) {
    const path = join(fixture, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  }
  const exceptions = policy.exceptions.filter((entry) =>
    entry.rule === id && entry.origin === origin && entry.target === target
  );
  const selected = { schemaVersion: policy.schemaVersion, rules: [{ ...rule, roots: [origin] }], exceptions };
  return checkArchitectureBoundaries({ root: fixture, policy: selected });
}

function specifier(from, to) {
  const relative = posix.relative(posix.dirname(from), to);
  return JSON.stringify(relative.startsWith("../") ? relative : `./${relative}`);
}

const diagnostic = ({ code, rule, origin, target, chain, kind }) => ({ code, rule, origin, target, chain, kind });

test("the Nexus producer rule blocks Serena directly and the Impact composer through src/lib", (t) => {
  const producer = "src/lib/direct-coupling-producer.js";
  const { diagnostics } = checkFixture(t, { rule: "producers-independent", origin: producer }, {
    [producer]: 'import "../analyzers/external/serena-transport.js"; export * from "./synthetic-policy-bridge.js";',
    [bridge]: 'export * from "./project-impact.js";',
    [transport]: "export {};", [impact]: "export {};"
  });
  assert.deepEqual(diagnostics.map(({ code, chain }) => [code, chain]), [
    ["forbidden", [producer, transport]], ["forbidden", [producer, bridge, impact]]
  ]);
});

test("the Nexus conflict rule cannot substitute the concrete composer for supplied observations", (t) => {
  const conflict = "src/lib/task-conflict-comparison.js";
  const { diagnostics } = checkFixture(t, { rule: "conflicts-require-observations", origin: conflict }, {
    [conflict]: 'export * from "./project-impact.js";', [impact]: "export {};"
  });
  assert.deepEqual(diagnostics.map(({ code, chain }) => [code, chain]), [["forbidden", [conflict, impact]]]);
});

const boundaries = [
  { rule: "selection-independent", origin: selector, target: witness },
  { rule: "producers-independent", origin: witness, target: "src/lib/compare-observed-tasks.js" }
];

for (const boundary of boundaries) {
  const { rule, origin, target } = boundary;
  test(`${rule} rejects a direct import of ${target}`, (t) => {
    const { diagnostics } = checkFixture(t, boundary, {
      [origin]: `import ${specifier(origin, target)};`, [target]: "export {};"
    });
    assert.deepEqual(diagnostics.map(diagnostic), [
      { code: "forbidden", rule, origin, target, chain: [origin, target], kind: "import" }
    ]);
  });

  test(`${rule} rejects a transitive reexport of ${target}`, (t) => {
    const { diagnostics } = checkFixture(t, boundary, {
      [origin]: `import ${specifier(origin, bridge)};`,
      [bridge]: `export * from ${specifier(bridge, target)};`, [target]: "export {};"
    });
    assert.deepEqual(diagnostics.map(diagnostic), [
      { code: "forbidden", rule, origin, target, chain: [origin, bridge, target], kind: "reexport" }
    ]);
  });
}

test("the Nexus producer rule admits the shared analyzer contract", (t) => {
  const contract = getRule("selection-independent").roots.find(
    (file) => file === "src/analyzers/common/analyzer-provider-contract.js"
  );
  assert.ok(contract, "missing analyzer contract in the manifest");
  const rule = "producers-independent";
  const { diagnostics, edges } = checkFixture(t, { rule, origin: witness, target: contract }, {
    [witness]: `import ${specifier(witness, contract)};`, [contract]: "export {};"
  });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(edges.map(({ rule, from, target }) => [rule, from, target]), [[rule, witness, contract]]);
});

test("the Nexus selector waiver does not admit a reexport of the same producer", (t) => {
  const rule = "selection-independent";
  const target = "src/analyzers/dotnet/dotnet-analyzer.js";
  const { diagnostics } = checkFixture(t, { rule, origin: selector, target }, {
    [selector]: `import ${specifier(selector, target)}; import ${specifier(selector, bridge)};`,
    [bridge]: `export * from ${specifier(bridge, target)};`, [target]: "export {};"
  });
  assert.deepEqual(diagnostics.map(diagnostic), [
    { code: "forbidden", rule, origin: selector, target, chain: [selector, bridge, target], kind: "reexport" }
  ]);
});

test("the Nexus isolation rule follows the real YAML browser parser and composer without a waiver", () => {
  const rule = getRule("icm-isolation");
  assert.ok(rule?.roots.includes("src/icm/task-resumption.js"));
  assert.ok(rule.roots.includes("src/icm/stage-observation.js"));
  assert.ok(!policy.exceptions.some(({ rule }) => rule === "icm-isolation"));
  const packages = policy.packages.filter(({ rules }) => !rules || rules.includes(rule.id))
    .map((record) => ({ ...record, rules: [rule.id] }));
  assert.deepEqual(packages.map(({ name, entry, traverse }) => [name, entry, traverse]), [
    ["yaml", "node_modules/yaml/browser/index.js", true]
  ]);
  const selected = { schemaVersion: policy.schemaVersion, rules: [rule], packages };
  const { diagnostics, edges } = checkArchitectureBoundaries({ root, policy: selected });
  assert.deepEqual(diagnostics, []);
  const targets = new Set(edges.map(({ target }) => target));
  assert.ok(targets.has("node_modules/yaml/browser/dist/parse/parser.js"));
  assert.ok(targets.has("node_modules/yaml/browser/dist/compose/composer.js"));
  assert.ok(![...targets].some((target) => target.startsWith("node:") || target.startsWith("package:")));
});

test("the full Nexus policy covers its convergent graph within the default budget", () => {
  const { diagnostics, edges } = checkArchitectureBoundaries({ root, policy });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual([...new Set(edges.map(({ rule }) => rule))].sort(), policy.rules.map(({ id }) => id).sort());
});
