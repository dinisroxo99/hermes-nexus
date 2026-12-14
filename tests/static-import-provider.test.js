import test from "node:test";
import assert from "node:assert/strict";
import { getAnalyzerProviderCapabilities, analyzeContextSources } from "../src/lib/analyzer-service.js";
import { buildProjectImpact } from "../src/lib/project-impact-service.js";
import { taskContextFixture } from "./helpers/task-context-fixture.js";

const project = { projectId: "PrJ_Imports", name: "imports" };
const analyzer = { staticImports: true, requiredCapabilities: ["dependencies"] };
const providerId = "native.typescript.static-imports";

function pairs(graph) {
  const paths = new Map(graph.nodes.map((node) => [node.id, node.file]));
  return graph.edges.map(({ from, to, relation }) => [paths.get(from), relation, paths.get(to)]);
}

test("static imports are explicit, structural and isolated from default symbol analysis", () => {
  const files = [{ path: "one.js", text: "export function One() {}" }];
  const baseline = analyzeContextSources(project, files, { requiredCapabilities: ["dependencies"] });
  assert.equal(baseline.provider.id, "native.typescript");
  assert.equal(baseline.provider.version, "5");
  assert.equal(getAnalyzerProviderCapabilities().some((p) => p.id === providerId), false);
  const provider = getAnalyzerProviderCapabilities([], analyzer).find((p) => p.id === providerId);
  assert.equal(provider.version, "1");
  assert.equal(provider.capabilities.dependencies, "structural");
  assert.equal(provider.capabilities.symbols, "unsupported");
  assert.equal(provider.capabilities.references, "unsupported");
  const graph = analyzeContextSources(project, files, analyzer);
  assert.deepEqual(graph.provider, provider);
  assert.equal(graph.status, "partial");
  assert.equal(graph.nodes[0].kind, "module");
  assert.equal(graph.snapshotToken, baseline.snapshotToken);
  assert.notEqual(graph.nodes[0].id, baseline.nodes[0].id);
  assert.equal(analyzeContextSources(project, files, { staticImports: true }).provider.id, baseline.provider.id);
  assert.equal(analyzeContextSources(project, files, { ...analyzer, minimumLevel: "semantic" }).status, "unsupported");
});

test("JS consumers bind implementations while TS consumers resolve the declaration in the same snapshot", () => {
  const files = [
    { path: "index.js", text: "export default function run() {}" },
    { path: "index.d.ts", text: "export default function run(): void;" },
    { path: "test.js", text: "import run from './index.js'; import './index.js';" },
    { path: "index.test-d.ts", text: "import run from './index.js';" },
    { path: "lib/source.ts", text: "export type Foo = number;" },
    { path: "types.ts", text: "import type { Foo } from './lib/source.js';" }
  ];
  const graph = analyzeContextSources(project, files, analyzer);
  assert.deepEqual(pairs(graph), [
    ["index.test-d.ts", "imports", "index.d.ts"],
    ["test.js", "imports", "index.js"],
    ["types.ts", "imports", "lib/source.ts"]
  ]);
  assert.deepEqual(graph, analyzeContextSources(project, [...files].reverse(), analyzer));
  const other = analyzeContextSources({ ...project, projectId: "PrJ_Other" }, files, analyzer);
  assert.notEqual(graph.snapshotToken, other.snapshotToken);
  assert.notEqual(graph.nodes[0].id, other.nodes[0].id);
});

test("ignored, unresolved and malformed imports cannot create speculative edges", () => {
  const files = [
    { path: "one.js", text: "export const Foo = 1;" },
    { path: "broken.ts", text: "import './one.js'; export const Bad = ;" },
    { path: "dynamic.js", text: "import('./one.js'); require('./one.js'); export * from './one.js';" },
    { path: "external.ts", text: "import { Foo } from 'one.js'; import '../one.js'; import '/one.js';" },
    { path: "missing.js", text: "import { Foo } from './missing-source.js'; // import './one.js';" },
    { path: "uncovered.py", text: "print('not a JS file')" }
  ];
  const graph = analyzeContextSources(project, files, analyzer);
  assert.equal(graph.provider.id, providerId);
  assert.equal(graph.status, "partial");
  assert.deepEqual(graph.coverage.uncovered, ["python"]);
  assert.equal(graph.nodes.length, 5);
  assert.deepEqual(graph.edges, []);
});

test("per-file edges deduplicate before applying caps and node truncation preserves resolution", () => {
  const files = [
    { path: "a.ts", text: "import './b.js'; import './b.js'; import './c.js';" },
    { path: "b.js", text: "" }, { path: "b.ts", text: "" }, { path: "c.js", text: "" }
  ];
  const exact = analyzeContextSources(project, files, { ...analyzer, edgeLimit: 2 });
  assert.equal(exact.limited, false);
  assert.equal(exact.edges.length, 2);
  const capped = analyzeContextSources(project, files, { ...analyzer, edgeLimit: 1 });
  assert.equal(capped.limited, true);
  assert.deepEqual(pairs(capped), [["a.ts", "imports", "b.ts"]]);
  const truncated = analyzeContextSources(project, files, { ...analyzer, nodeLimit: 2 });
  assert.equal(truncated.limited, true);
  assert.deepEqual(truncated.nodes.map((node) => node.file), ["a.ts", "b.js"]);
  assert.deepEqual(truncated.edges, []);
});

test("Impact traverses static imports through symbol-less modules with versioned structural witnesses", (t) => {
  const f = taskContextFixture(t);
  f.write("lib/source.js", "export const a = 1; export const b = 2;");
  f.write("lib/middle.js", "import { a, b } from './source.js';");
  f.write("lib/start.js", "import './middle.js';");
  f.write("tests/runtime.test.js", "import '../lib/start.js';");
  const head = f.commit();
  const input = { paths: ["lib/source.js"], includeTests: true, limits: { depth: 5 } };
  const impact = buildProjectImpact(f.request.projectId, input, { ...f.options, analyzer });
  assert.equal(impact.revision.commitSha, head);
  assert.equal(impact.status, "partial");
  assert.equal(impact.observation.incomplete, true);
  assert.deepEqual(impact.affectedFiles.map((item) => item.path), [
    "lib/middle.js", "lib/start.js", "tests/runtime.test.js"
  ]);
  assert.deepEqual(impact.affectedTests.candidates.map((item) => item.path), ["tests/runtime.test.js"]);
  const origin = impact.affectedTests.candidates[0].origins[0];
  assert.equal(origin.minimumDistance, 3);
  assert.equal(origin.witness.basis, "structural");
  assert.deepEqual(origin.witness.provider, { id: providerId, version: "1" });
  assert.equal(origin.witness.source.path, "tests/runtime.test.js");
});
