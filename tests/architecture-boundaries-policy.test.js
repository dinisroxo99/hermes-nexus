import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { checkArchitectureBoundaries } from "../scripts/check-architecture-boundaries.mjs";

const policyPath = "docs/project-intelligence/architecture-boundary-exceptions.json";
const root = fileURLToPath(new URL("../", import.meta.url));
const policy = JSON.parse(readFileSync(join(root, policyPath), "utf8"));
const getRule = (id) => policy.rules.find((rule) => rule.id === id);
const impact = "src/lib/project-impact.js";
const transport = "src/analyzers/external/serena-transport.js";

function checkFixture(t, id, origin, files) {
  const rule = getRule(id);
  assert.ok(rule?.roots.includes(origin), `missing policy root: ${id}: ${origin}`);
  const fixture = mkdtempSync(join(tmpdir(), "nexus-architecture-policy-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  for (const [file, contents] of Object.entries(files)) {
    const path = join(fixture, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  }
  const selected = { schemaVersion: policy.schemaVersion, rules: [{ ...rule, roots: [origin] }] };
  const { diagnostics } = checkArchitectureBoundaries({ root: fixture, policy: selected });
  return diagnostics.map(({ code, chain }) => [code, chain]);
}

test("the Nexus producer rule blocks Serena directly and the Impact composer through src/lib", (t) => {
  const producer = "src/lib/direct-coupling-producer.js";
  const bridge = "src/lib/synthetic-policy-bridge.js";
  const result = checkFixture(t, "producers-independent", producer, {
    [producer]: 'import "../analyzers/external/serena-transport.js"; export * from "./synthetic-policy-bridge.js";',
    [bridge]: 'export * from "./project-impact.js";',
    [transport]: "export {};", [impact]: "export {};"
  });
  assert.deepEqual(result, [["forbidden", [producer, transport]], ["forbidden", [producer, bridge, impact]]]);
});

test("the Nexus conflict rule cannot substitute the concrete composer for supplied observations", (t) => {
  const conflict = "src/lib/task-conflict-comparison.js";
  assert.deepEqual(checkFixture(t, "conflicts-require-observations", conflict, {
    [conflict]: 'export * from "./project-impact.js";', [impact]: "export {};"
  }), [["forbidden", [conflict, impact]]]);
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
