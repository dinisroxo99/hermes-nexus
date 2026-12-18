import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { gitFixture } from "./helpers/git-fixture.js";
import { buildProjectImpact } from "../src/lib/project-impact-service.js";
import { buildProjectTaskContext } from "../src/lib/task-context.js";
import { analyzeTypeScriptProject } from "../src/analyzers/typescript/typescript-analyzer.js";

// N1 tsconfig (user option A, snapshot mode only). C-* pin:
// - ONE parse of the snapshot tsconfig with TypeScript's JSONC config parser, used by the alias resolver AND the D6a
//   checker: comments, `*/` and `/**/` inside strings (include globs), trailing commas (C-1..C-3, C-15);
// - `extends` followed only through configs admitted to the snapshot; an unresolved extends, an extends cycle or an
//   invalid config is counted (partial) and never collapses into an empty config (C-4..C-7, C-14 spy);
// - an alias that matches a `paths` pattern but resolves to no snapshot file is counted even when the name fallback
//   draws an edge (C-8);
// - TypeScript pattern precedence pins: equal-prefix ties in tsconfig order, exact before an equal-length wildcard,
//   prefix length rather than pattern length (C-9..C-11); legacy keeps first-match (C-12); anchors and the counter
//   use the same selection (C-13).
const LIMITS = { nodeLimit: 2000, edgeLimit: 4000 };
function project(t, files, { tests = true } = {}) {
  const f = gitFixture(t, { committed: false });
  f.write("package.json", "{\"type\":\"module\"}\n");
  for (const [file, text] of Object.entries(files)) f.write(file, text);
  if (tests) f.write("tests/consumer.test.js", "import test from \"node:test\";\nimport { use } from \"../src/consumer.js\";\ntest(\"use\", () => use());\n");
  f.commit();
  const manualProjectsFile = path.join(f.root, "projects.json");
  fs.writeFileSync(manualProjectsFile, JSON.stringify([{ name: "fixture", rootId: "test", relativePath: "main", projectId: "PrJ_N1T" }]));
  const options = { registry: { roots: [{ id: "test", path: f.root }], manualProjectsFile, discoveredProjectsFile: path.join(f.root, "d.json") } };
  return {
    repo: f.repo,
    impact: (origin) => buildProjectImpact("PrJ_N1T", { paths: [origin], includeTests: true }, options),
    context: (origin) => buildProjectTaskContext({
      projectId: "PrJ_N1T", task: { title: "Dependency check", paths: [origin] }
    }, options)
  };
}
function snapshotGraph(files, root = "/__project_context__") {
  const all = { "package.json": "{\"type\":\"module\"}\n", ...files };
  const r = analyzeTypeScriptProject({ name: "snapshot", absolutePath: root }, { ...LIMITS, sourceFiles: Object.entries(all).map(([file, text]) => ({ path: file, text })) });
  const byId = new Map(r.nodes.map((n) => [n.id, n]));
  const name = (id) => `${byId.get(id).file}:${byId.get(id).label}`;
  return { result: r, edges: r.edges.map((e) => `${name(e.from)} -> ${name(e.to)} [${e.label}]`).sort(), unrep: r.unrepresentedImports };
}
const affected = (i) => i.affectedFiles.map((a) => a.path).sort();
const testsOf = (i) => i.affectedTests.candidates.map((c) => c.path).sort();
const reasons = (i) => Object.values(i.completeness).flat().sort();
const A = (n) => `export function a() { return ${n}; }\n`;
const STAR = "export * from \"./x.js\";\n";
const CONSUMER = (specifier) => `import { a } from "${specifier}";\nexport function use() { return a(); }\n`;
const tsconfig = (paths, extra = {}) => JSON.stringify({ compilerOptions: { baseUrl: ".", paths: Object.fromEntries(paths) }, ...extra }) + "\n";
const consumerEdgesTo = (g) => g.edges.filter((edge) => edge.startsWith("src/consumer.js:use ->")).map((edge) => edge.split(" -> ")[1]);
function assertFound(i, label, { test: withTest = true } = {}) {
  assert.ok(affected(i).includes("src/consumer.js"), `${label}: ${JSON.stringify(affected(i))}`);
  if (withTest) assert.deepEqual(testsOf(i), ["tests/consumer.test.js"], label);
  assert.equal(i.status, "available", `${label}: ${JSON.stringify(reasons(i))}`);
  assert.equal(i.observation.incomplete, false, label);
}
function assertPartial(i, label) {
  assert.equal(i.status, "partial", `${label}: ${JSON.stringify(reasons(i))}`);
  assert.ok(reasons(i).includes("provider_partial"), `${label}: ${JSON.stringify(reasons(i))}`);
}

// ---- JSONC parsing (resolver and checker) ----
test("C-1 (review R-a) `include` glob `src/**/*.ts` after `paths` is not a comment: the alias resolves, the consumer is found (available)", (t) => {
  const files = { "tsconfig.json": "{\"compilerOptions\":{\"baseUrl\":\".\",\"paths\":{\"@/*\":[\"src/*\"]}},\"include\":[\"src/**/*.ts\"]}\n",
    "src/impl.ts": "export function q() { return 1; }\n", "src/index.ts": "export { q as r } from './impl';\n",
    "src/c.ts": "import { r } from '@/index';\nexport function Use() { return r(); }\n" };
  const g = snapshotGraph(files);
  assert.ok(g.edges.includes("src/c.ts:Use -> src/impl.ts:q [importa]"), JSON.stringify(g.edges));
  assert.ok(g.edges.includes("src/c.ts:Use -> src/index.ts:<module> [importa barrel]"), JSON.stringify(g.edges));
  assert.equal(g.unrep, 0);
  const p = project(t, files, { tests: false });
  for (const target of ["src/impl.ts", "src/index.ts"]) {
    const i = p.impact(target);
    assert.ok(affected(i).includes("src/c.ts"), `${target} ${JSON.stringify(affected(i))}`);
    assert.equal(i.status, "available", `${target} ${JSON.stringify(reasons(i))}`);
  }
});

test("C-2 a `paths` target containing `*/` and real comments around it: parsed as JSONC, the alias resolves", () => {
  const g = snapshotGraph({ "tsconfig.json": "// project config\n{\n  /* aliases */\n  \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@mod/*\": [\"src/modules/*/index.js\"] } } // end\n}\n",
    "src/modules/m/index.js": A(1), "src/consumer.js": CONSUMER("@mod/m") });
  assert.deepEqual(consumerEdgesTo(g), ["src/modules/m/index.js:a [importa]"]);
  assert.equal(g.unrep, 0);
});

test("C-3 trailing commas (valid JSONC for tsc): `paths` are honoured with TypeScript precedence; Impact on the real lib finds consumer and test", (t) => {
  const files = { "tsconfig.json": "{\"compilerOptions\":{\"baseUrl\":\".\",\"paths\":{\"@lib/*\":[\"shadow/*\",],\"@lib/index.js\":[\"src/index.js\",],},},}\n",
    "src/x.js": A(1), "src/index.js": STAR, "shadow/x.js": A(2), "shadow/index.js": STAR, "src/consumer.js": CONSUMER("@lib/index.js") };
  const g = snapshotGraph(files);
  assert.deepEqual(consumerEdgesTo(g), ["src/index.js:<module> [importa barrel]", "src/x.js:a [importa]"]);
  assert.equal(g.unrep, 0);
  const p = project(t, files);
  assertFound(p.impact("src/x.js"), "src/x.js");
  assert.equal(affected(p.impact("shadow/x.js")).includes("src/consumer.js"), false);
});

// ---- extends ----
test("C-4 `extends` resolved inside the snapshot: `paths` from the base config (relative to the base config's directory) are used by resolver and checker", (t) => {
  const files = { "tsconfig.json": "{ \"extends\": \"./config/base.json\" }\n", "config/base.json": "{ \"compilerOptions\": { \"paths\": { \"@lib/*\": [\"../src/*\"] } } }\n",
    "src/x.js": A(1), "src/index.js": STAR, "src/consumer.js": CONSUMER("@lib/index.js") };
  const g = snapshotGraph(files);
  assert.deepEqual(consumerEdgesTo(g), ["src/index.js:<module> [importa barrel]", "src/x.js:a [importa]"]);
  assert.equal(g.unrep, 0);
  const p = project(t, files);
  assertFound(p.impact("src/x.js"), "src/x.js");
  assertFound(p.impact("src/index.js"), "src/index.js");
});

for (const [id, label, root, extra] of [
  ["C-5a", "unresolved `extends` (file missing from the snapshot)", "{ \"extends\": \"./missing.json\", \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@lib/*\": [\"src/*\"] } } }\n", {}],
  ["C-5b", "unresolved package `extends` (no node_modules in the snapshot)", "{ \"extends\": \"@tsconfig/node20/tsconfig.json\", \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@lib/*\": [\"src/*\"] } } }\n", {}],
  ["C-6", "`extends` cycle", "{ \"extends\": \"./b.json\", \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@lib/*\": [\"src/*\"] } } }\n", { "b.json": "{ \"extends\": \"./tsconfig.json\" }\n" }],
  ["C-7a", "invalid tsconfig (missing closing brace)", "{ \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@lib/*\": [\"src/*\"] } }\n", {}],
  ["C-7b", "invalid base config reached through `extends`", "{ \"extends\": \"./b.json\", \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@lib/*\": [\"src/*\"] } } }\n", { "b.json": "{ \"compilerOptions\": { \n" }]
]) {
  test(`${id} ${label}: counted, partial, and the readable part of the config is still used (no collapse into an empty config)`, (t) => {
    const files = { "tsconfig.json": root, ...extra, "src/x.js": A(1), "src/index.js": STAR, "src/consumer.js": CONSUMER("@lib/index.js") };
    const g = snapshotGraph(files);
    assert.deepEqual(consumerEdgesTo(g), ["src/index.js:<module> [importa barrel]", "src/x.js:a [importa]"], JSON.stringify(g.edges));
    assert.equal(g.unrep, 1);
    const p = project(t, files);
    for (const target of ["src/x.js", "src/index.js"]) {
      const i = p.impact(target);
      assert.ok(affected(i).includes("src/consumer.js"), `${target} ${JSON.stringify(affected(i))}`);
      assertPartial(i, target);
    }
  });
}

test("C-14 snapshot confinement with `extends`: config reads go to snapshot entries only; a config on disk but not admitted is never read (0 host fs calls)", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "n1-tsc-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "hidden.json"), "{ \"compilerOptions\": { \"paths\": { \"@h/*\": [\"src/*\"] } } }\n");
  fs.writeFileSync(path.join(root, "tsconfig.json"), "{ \"compilerOptions\": { \"paths\": { \"@disk/*\": [\"src/*\"] } } }\n");
  const files = { "tsconfig.json": "{ \"extends\": [\"./config/base.json\", \"./hidden.json\"] }\n", "config/base.json": "{ \"compilerOptions\": { \"paths\": { \"@lib/*\": [\"../src/*\"] } } }\n",
    "src/x.js": A(1), "src/consumer.js": "import { a } from \"@lib/x.js\";\nimport { a as b } from \"@h/x.js\";\nexport function use() { return [a(), b()]; }\n" };
  const calls = [];
  const methods = ["readFileSync", "existsSync", "statSync", "lstatSync", "readdirSync", "realpathSync", "openSync", "accessSync", "readFile", "stat", "readdir"];
  const originals = methods.map((m) => [m, fs[m]]);
  for (const [m, original] of originals) fs[m] = function spy(...args) { calls.push(`${m} ${String(args[0])}`); return original.apply(this, args); };
  let g;
  try { g = snapshotGraph(files, root); } finally { for (const [m, original] of originals) fs[m] = original; }
  assert.deepEqual(calls, [], "no host file-system access during snapshot analysis");
  assert.ok(g.edges.includes("src/consumer.js:use -> src/x.js:a [importa]"), JSON.stringify(g.edges));
  // hidden.json is not admitted: that `extends` entry is unresolved and counted; `@h/*` is unknown (not an alias).
  assert.equal(g.unrep, 1);
});

test("C-15 coherent config for the D6a checker: a barrel re-export through an alias defined only in an `extends` base resolves (available)", (t) => {
  const files = { "tsconfig.json": "{ \"extends\": \"./tsconfig.base.json\" }\n", "tsconfig.base.json": "{ \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@lib/*\": [\"src/*\"] } }, \"include\": [\"src/**/*.js\"] }\n",
    "src/lib.js": A(1), "src/index.js": "export { a as b } from \"@lib/lib.js\";\n", "src/consumer.js": "import { b } from \"./index.js\";\nexport function use() { return b(); }\n" };
  const g = snapshotGraph(files);
  assert.ok(g.edges.includes("src/consumer.js:use -> src/lib.js:a [importa]"), JSON.stringify(g.edges));
  assert.equal(g.unrep, 0);
  assertFound(project(t, files).impact("src/lib.js"), "src/lib.js");
});

// ---- unresolved aliases ----
test("C-8 (review R-b) an alias that matches `paths` but resolves to no snapshot file is counted, even when the name fallback draws an edge", (t) => {
  const base = { "tsconfig.json": "{\"compilerOptions\":{\"baseUrl\":\".\",\"paths\":{\"@gen/*\":[\"gen/*\"]}}}\n", "src/x.ts": "export function a() { return 1; }\n" };
  const plain = snapshotGraph({ ...base, "src/c.ts": "import { b } from '@gen/index';\nexport function Use() { return b(); }\n" });
  assert.deepEqual(plain.edges, []);
  assert.equal(plain.unrep, 1);
  const files = { ...base, "src/c.ts": "import { a } from '@gen/index';\nexport function Use() { return a(); }\n" };
  const fallback = snapshotGraph(files);
  assert.deepEqual(fallback.edges, ["src/c.ts:Use -> src/x.ts:a [importa]"]);
  assert.equal(fallback.unrep, 1);
  assertPartial(project(t, files, { tests: false }).impact("src/x.ts"), "src/x.ts");
});

// ---- precedence pins ----
const pairOrders = (entries) => [["as listed", entries], ["reversed", [...entries].reverse()]];
for (const [id, label, entries, files, spec, winner, loser] of [
  ["C-9", "equal-prefix tie `@lib/*` vs `@lib/*.js` (first declared wins; kills Q4/P1-M4, Q11)", [["@lib/*", ["shadow/*"]], ["@lib/*.js", ["src/*.js"]]],
    { "src/x.js": A(1), "shadow/x.js": A(2) }, "@lib/x.js", null, null],
  ["C-10", "exact `@lib/x` vs equal-length-prefix wildcard `@lib/x*` (exact wins; kills P1-M3)", [["@lib/x*", ["shadow/x*.js"]], ["@lib/x", ["src/x.js"]]],
    { "src/x.js": A(1), "shadow/x.js": A(2) }, "@lib/x", "src/x.js", "shadow/x.js"],
  ["C-11", "longest prefix, not longest pattern: `@lib/x/*` beats `@lib/*.js` (kills P1-M5)", [["@lib/*.js", ["shadow/*.js"]], ["@lib/x/*", ["src/*"]]],
    { "src/a.js": A(1), "shadow/x/a.js": A(2) }, "@lib/x/a.js", "src/a.js", "shadow/x/a.js"]
]) {
  for (const [order, list] of pairOrders(entries)) {
    test(`${id} ${label}, ${order}`, (t) => {
      const real = winner || (list[0][0] === "@lib/*" ? "shadow/x.js" : "src/x.js");
      const other = loser || (real === "src/x.js" ? "shadow/x.js" : "src/x.js");
      const all = { "tsconfig.json": tsconfig(list), ...files, "src/consumer.js": CONSUMER(spec) };
      const g = snapshotGraph(all);
      assert.deepEqual(consumerEdgesTo(g), [`${real}:a [importa]`]);
      assert.equal(g.unrep, 0);
      const p = project(t, all);
      assertFound(p.impact(real), real);
      assert.equal(affected(p.impact(other)).includes("src/consumer.js"), false, other);
    });
  }
}

test("C-12 legacy (non-snapshot) analysis keeps first-match alias selection, byte-for-byte as before N1 (kills Q12/P1-M6)", (t) => {
  const p = project(t, { "tsconfig.json": tsconfig([["@lib/*", ["shadow/*"]], ["@lib/x.js", ["src/x.js"]]]), "src/x.js": A(1), "shadow/x.js": A(2), "src/consumer.js": CONSUMER("@lib/x.js") }, { tests: false });
  const legacy = analyzeTypeScriptProject({ name: "fixture", absolutePath: p.repo }, LIMITS);
  const fileOf = new Map(legacy.nodes.map((n) => [n.id, n.file]));
  assert.deepEqual([...new Set(legacy.edges.map((e) => `${fileOf.get(e.from)}->${fileOf.get(e.to)}`))].sort(), ["src/consumer.js->shadow/x.js"]);
  assert.equal(legacy.unrepresentedImports, 0);
});

test("C-13 anchors and the counter use the same alias selection (Q8a pin): re-export through an alias whose selected target is missing", () => {
  for (const entries of [[["@lib/*", ["shadow/*"]], ["@lib/deep/*", ["missing/*"]]], [["@lib/deep/*", ["missing/*"]], ["@lib/*", ["shadow/*"]]]]) {
    const g = snapshotGraph({ "tsconfig.json": tsconfig(entries), "shadow/deep/x.js": A(2), "shadow/deep/index.js": STAR,
      "src/outer.js": "export { a } from \"@lib/deep/index.js\";\n", "src/consumer.js": CONSUMER("./outer.js") });
    assert.equal(g.result.nodes.some((n) => n.file === "src/outer.js"), false, JSON.stringify(g.result.nodes.map((n) => n.file)));
    // TypeScript selects `@lib/deep/*` (longest prefix), whose target is missing: outer.js resolves no local module,
    // so it gets no anchor and the consumer no edge into it. Counted: 3 (2 as at a852d0b, plus the alias that matched
    // but did not resolve). Selecting `@lib/*` for anchors only (Q8a) adds an outer.js anchor and drops the count.
    assert.deepEqual(g.edges, ["shadow/deep/index.js:<module> -> shadow/deep/x.js:a [re-exporta]"]);
    assert.equal(g.unrep, 3);
  }
});

// ---- B8: TypeScript config-merge semantics (pins; kill the Tester's N4, N5, N6) ----
test("C-16 an `extends` array: later entries override earlier ones, so the LAST entry's `paths` win (kills N4)", (t) => {
  const files = { "tsconfig.json": "{ \"extends\": [\"./a.json\", \"./b.json\"] }\n",
    "a.json": "{ \"compilerOptions\": { \"paths\": { \"@lib/*\": [\"first/*\"] } } }\n", "b.json": "{ \"compilerOptions\": { \"paths\": { \"@lib/*\": [\"last/*\"] } } }\n",
    "first/x.js": A(1), "last/x.js": A(2), "src/consumer.js": CONSUMER("@lib/x.js") };
  const g = snapshotGraph(files);
  assert.deepEqual(consumerEdgesTo(g), ["last/x.js:a [importa]"]);
  assert.equal(g.unrep, 0);
  const p = project(t, files);
  assertFound(p.impact("last/x.js"), "last/x.js");
  assert.equal(affected(p.impact("first/x.js")).includes("src/consumer.js"), false);
});

test("C-17 a child's `paths` REPLACE the parent's (no merge): a parent-only pattern is not used (kills N5)", (t) => {
  // TypeScript keeps only the child's `paths`, so `@p/x.js` matches the child's `@*` pattern -> src/p/x.js. Merging the
  // parent's longer `@p/*` pattern in would select shadow/x.js instead.
  const files = { "tsconfig.json": "{ \"extends\": \"./base.json\", \"compilerOptions\": { \"paths\": { \"@*\": [\"src/*\"] } } }\n",
    "base.json": "{ \"compilerOptions\": { \"paths\": { \"@p/*\": [\"shadow/*\"] } } }\n",
    "src/p/x.js": A(1), "shadow/x.js": A(2), "src/consumer.js": CONSUMER("@p/x.js") };
  const g = snapshotGraph(files);
  assert.deepEqual(consumerEdgesTo(g), ["src/p/x.js:a [importa]"]);
  assert.equal(g.unrep, 0);
  const p = project(t, files);
  assertFound(p.impact("src/p/x.js"), "src/p/x.js");
  assert.equal(affected(p.impact("shadow/x.js")).includes("src/consumer.js"), false);
});

for (const [id, label, files, real, other] of [
  ["C-18a", "`baseUrl` inherited from a base config in `cfg/`, `paths` declared in the root config",
    { "tsconfig.json": "{ \"extends\": \"./cfg/base.json\", \"compilerOptions\": { \"paths\": { \"@lib/*\": [\"x/*\"] } } }\n", "cfg/base.json": "{ \"compilerOptions\": { \"baseUrl\": \".\" } }\n" },
    "cfg/x/m.js", "x/m.js"],
  ["C-18b", "`baseUrl` and `paths` in the same root config",
    { "tsconfig.json": "{ \"compilerOptions\": { \"baseUrl\": \"src\", \"paths\": { \"@lib/*\": [\"x/*\"] } } }\n" },
    "src/x/m.js", "x/m.js"]
]) {
  test(`${id} with \`baseUrl\` set, \`paths\` targets resolve from baseUrl, not from the declaring config (kills N6): ${label}`, (t) => {
    const all = { ...files, [real]: A(1), [other]: A(2), "src/consumer.js": CONSUMER("@lib/m.js") };
    const g = snapshotGraph(all);
    assert.deepEqual(consumerEdgesTo(g), [`${real}:a [importa]`]);
    assert.equal(g.unrep, 0);
    const p = project(t, all);
    assertFound(p.impact(real), real);
    assert.equal(affected(p.impact(other)).includes("src/consumer.js"), false);
  });
}

// ---- B-2 option (b): configs the analyzer does not read yet fail closed (snapshot mode) ----
// Only the root tsconfig.json is read. A solution-style root (`references`, e.g. the Vite default with `paths` in
// tsconfig.app.json) or a root jsconfig.json may hold aliases the analyzer cannot see, so each is counted once and
// the result is partial, never available while an importer is missing. Reading them is the follow-up B-2(c).
const BARREL_VIA_ALIAS = { "src/impl.ts": "export function q() { return 1; }\n", "src/index.ts": "export { q as r } from './impl';\n",
  "src/c.ts": "import { r } from '@/index';\nexport function Use() { return r(); }\n" };
const APP = "{ \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@/*\": [\"src/*\"] } }, \"include\": [\"src\"] }\n";
for (const [id, label, configs] of [
  ["C-19", "Vite-style solution root (`files: []` + references, `paths` only in tsconfig.app.json)",
    { "tsconfig.json": "{\n  \"files\": [],\n  \"references\": [{ \"path\": \"./tsconfig.app.json\" }, { \"path\": \"./tsconfig.node.json\" }]\n}\n", "tsconfig.app.json": APP, "tsconfig.node.json": "{ \"compilerOptions\": { \"composite\": true }, \"include\": [\"vite.config.ts\"] }\n" }],
  ["C-20", "root `references` next to own (unrelated) `paths`",
    { "tsconfig.json": "{ \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"#x/*\": [\"x/*\"] } }, \"references\": [{ \"path\": \"./tsconfig.app.json\" }] }\n", "tsconfig.app.json": APP }],
  ["C-21", "jsconfig.json-only project", { "jsconfig.json": APP }],
  ["C-22", "jsconfig.json next to a tsconfig.json without `paths`", { "jsconfig.json": APP, "tsconfig.json": "{ \"compilerOptions\": { \"allowJs\": true } }\n" }]
]) {
  test(`${id} ${label}: counted once, partial, never available while missing the importer`, (t) => {
    const files = { ...configs, ...BARREL_VIA_ALIAS };
    const g = snapshotGraph(files);
    assert.equal(g.edges.some((edge) => edge.startsWith("src/c.ts:")), false, "the alias is not read yet (B-2(c))");
    assert.equal(g.unrep, 1);
    const p = project(t, files, { tests: false });
    for (const target of ["src/impl.ts", "src/index.ts"]) assertPartial(p.impact(target), target);
  });
}

test("C-23 control: a plain root tsconfig without `references` is not made partial, even with other tsconfig.*.json files in the snapshot", (t) => {
  const files = { "tsconfig.json": APP, "tsconfig.app.json": APP, "tsconfig.node.json": "{ \"compilerOptions\": { \"composite\": true } }\n", ...BARREL_VIA_ALIAS };
  const g = snapshotGraph(files);
  assert.ok(g.edges.includes("src/c.ts:Use -> src/impl.ts:q [importa]"), JSON.stringify(g.edges));
  assert.equal(g.unrep, 0);
  const p = project(t, files, { tests: false });
  for (const target of ["src/impl.ts", "src/index.ts"]) {
    const i = p.impact(target);
    assert.ok(affected(i).includes("src/c.ts"), target);
    assert.equal(i.status, "available", `${target} ${JSON.stringify(reasons(i))}`);
  }
});

test("C-24 legacy (non-snapshot) analysis ignores `references` and jsconfig.json exactly as before", (t) => {
  const p = project(t, { "tsconfig.json": "{ \"files\": [], \"references\": [{ \"path\": \"./tsconfig.app.json\" }] }\n", "tsconfig.app.json": APP, "jsconfig.json": APP, ...BARREL_VIA_ALIAS }, { tests: false });
  const legacy = analyzeTypeScriptProject({ name: "fixture", absolutePath: p.repo }, LIMITS);
  assert.equal(legacy.unrepresentedImports, 0);
  assert.equal(legacy.metadata.pathAliasCount, 0);
});

// ---- B10: D6a confinement on the `references` path (kills the Tester's K5b/K5d) ----
test("C-25 snapshot confinement with solution-style `references`: referenced configs (admitted, disk-only, outside the root) are never read from the host (0 host fs calls)", (t) => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "n1-refs-"));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const root = path.join(parent, "project");
  fs.mkdirSync(path.join(parent, "outside"), { recursive: true });
  fs.mkdirSync(root);
  const decoy = "{ \"compilerOptions\": { \"paths\": { \"@/*\": [\"src/*\"] } } }\n";
  for (const file of ["tsconfig.json", "tsconfig.app.json", "tsconfig.disk.json"]) fs.writeFileSync(path.join(root, file), decoy);
  fs.writeFileSync(path.join(parent, "outside", "tsconfig.json"), decoy);
  const files = { "tsconfig.json": "{ \"files\": [], \"references\": [{ \"path\": \"./tsconfig.app.json\" }, { \"path\": \"./tsconfig.disk.json\" }, { \"path\": \"../outside\" }] }\n",
    "tsconfig.app.json": APP, ...BARREL_VIA_ALIAS };
  const calls = [];
  const methods = ["readFileSync", "existsSync", "statSync", "lstatSync", "readdirSync", "realpathSync", "openSync", "accessSync", "readFile", "stat", "readdir"];
  const originals = methods.map((m) => [m, fs[m]]);
  for (const [m, original] of originals) fs[m] = function spy(...args) { calls.push(`${m} ${String(args[0])}`); return original.apply(this, args); };
  let g;
  try { g = snapshotGraph(files, root); } finally { for (const [m, original] of originals) fs[m] = original; }
  assert.deepEqual(calls, [], "no host file-system access during snapshot analysis");
  assert.equal(g.edges.some((edge) => edge.startsWith("src/c.ts:")), false, "no referenced config is read, from the snapshot or the host");
  assert.equal(g.unrep, 1);
});

// ---- B-3 (one rule for the whole class): only the ROOT tsconfig.json is read; any other tsconfig.json / jsconfig.json
// in the snapshot (nested or subdirectory configs, a root jsconfig.json, case variants such as TSConfig.json), matched
// by basename case-insensitively, is not read and makes the result partial. Root `references` count too, even when
// the referenced config is not in the snapshot. ONE issue per project, however many such configs there are.
// Shapes: Reviewer check 6 (B-3, A-11) and Tester sixth check (B9: V6, V7, V8, V8b).
const UNDER = (pre) => ({ [`${pre}src/impl.ts`]: "export function q() { return 1; }\n", [`${pre}src/index.ts`]: "export { q as r } from './impl';\n",
  [`${pre}src/c.ts`]: "import { r } from '@/index';\nexport function Use() { return r(); }\n" });
const NESTED = "{ \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@/*\": [\"src/*\"] } } }\n";
for (const [id, label, configs, pre] of [
  ["C-26", "Reviewer B-3: subdirectory src/jsconfig.json (baseUrl `..`)", { "src/jsconfig.json": "{ \"compilerOptions\": { \"baseUrl\": \"..\", \"paths\": { \"@/*\": [\"src/*\"] } } }\n" }, ""],
  ["C-27", "Reviewer B-3: monorepo apps/web/tsconfig.json, no root config", { "apps/web/tsconfig.json": NESTED }, "apps/web/"],
  ["C-28", "Reviewer B-3: root tsconfig `{compilerOptions:{}}` + nested src/tsconfig.json with the paths", { "tsconfig.json": "{\"compilerOptions\":{}}\n", "src/tsconfig.json": "{ \"compilerOptions\": { \"paths\": { \"@/*\": [\"../src/*\"] } } }\n" }, ""],
  ["C-29", "Tester V6: packages/a/jsconfig.json only, no root config", { "packages/a/jsconfig.json": NESTED }, "packages/a/"],
  ["C-30", "Tester V7: packages/a/tsconfig.json only, no root config", { "packages/a/tsconfig.json": NESTED }, "packages/a/"],
  ["C-31", "Tester V8: root tsconfig (unrelated `#x/*`) + packages/a/jsconfig.json", { "tsconfig.json": "{ \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"#x/*\": [\"x/*\"] } } }\n", "packages/a/jsconfig.json": NESTED }, "packages/a/"],
  ["C-32", "Tester V8b: root tsconfig (no paths) + packages/a/tsconfig.json", { "tsconfig.json": "{ \"compilerOptions\": { \"allowJs\": true } }\n", "packages/a/tsconfig.json": NESTED }, "packages/a/"],
  ["C-33", "Reviewer A-11: root JSConfig.json (case variant)", { "JSConfig.json": NESTED }, ""],
  ["C-34", "Reviewer A-11 / Tester B9b: root TSConfig.json (case variant, not the root tsconfig.json) with references AND `paths` (never read, so no alias edge)", { "TSConfig.json": "{ \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@/*\": [\"src/*\"] } }, \"files\": [], \"references\": [{ \"path\": \"./tsconfig.app.json\" }] }\n", "tsconfig.app.json": APP }, ""],
  ["C-35", "nested case variant packages/a/TsConfig.JSON", { "packages/a/TsConfig.JSON": NESTED }, "packages/a/"],
  ["C-42", "Tester B11: scoped monorepo package packages/@scope/a/tsconfig.json (3 directory levels)", { "tsconfig.json": "{ \"compilerOptions\": { \"allowJs\": true } }\n", "packages/@scope/a/tsconfig.json": NESTED }, "packages/@scope/a/"],
  ["C-43", "Tester B11: a/b/c/d/e/jsconfig.json (5 directory levels), no root config", { "a/b/c/d/e/jsconfig.json": NESTED }, "a/b/c/d/e/"],
  ["C-45", "Tester K9r: root TSConfig.json (case variant) with ONLY references, `paths` only in tsconfig.app.json (counted regardless of content)", { "TSConfig.json": "{ \"files\": [], \"references\": [{ \"path\": \"./tsconfig.app.json\" }] }\n", "tsconfig.app.json": APP }, ""],
  ["C-46", "Tester K9r: nested packages/a/tsconfig.json whose `paths` come only through `extends` (no paths text in the nested file)", { "packages/a/tsconfig.json": "{ \"extends\": \"../../tsconfig.base.json\" }\n", "tsconfig.base.json": "{ \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@/*\": [\"packages/a/src/*\"] } } }\n" }, "packages/a/"],
  ["C-47", "Reviewer A-13: config in an admitted dot-dir, .storybook/tsconfig.json", { "tsconfig.json": "{ \"compilerOptions\": { \"allowJs\": true } }\n", ".storybook/tsconfig.json": NESTED }, ""],
  ["C-47b", "Reviewer A-13: config in an admitted dot-dir, .github/jsconfig.json, no root config", { ".github/jsconfig.json": NESTED }, ""],
  ["C-47c", "Tester DD2: config in an admitted dot-dir, .cache/tsconfig.json", { "tsconfig.json": "{ \"compilerOptions\": { \"allowJs\": true } }\n", ".cache/tsconfig.json": NESTED }, ""],
  ["C-47d", "Tester DD1: config in a dot-dir below the root, packages/a/.storybook/tsconfig.json", { "packages/a/.storybook/tsconfig.json": NESTED }, "packages/a/"]
]) {
  test(`${id} ${label}: not read, counted once, partial, never available while missing the importer`, (t) => {
    const files = { ...configs, ...UNDER(pre) };
    const g = snapshotGraph(files);
    assert.equal(g.edges.some((edge) => edge.startsWith(`${pre}src/c.ts:`)), false, "the unread config's alias is not used");
    assert.equal(g.unrep, 1);
    const p = project(t, files, { tests: false });
    for (const target of [`${pre}src/impl.ts`, `${pre}src/index.ts`]) assertPartial(p.impact(target), target);
  });
}

test("C-36 granularity: ONE issue per project, however many unread configs (references + root jsconfig + nested tsconfig/jsconfig + case variant)", () => {
  const g = snapshotGraph({ "tsconfig.json": "{ \"files\": [], \"references\": [{ \"path\": \"./tsconfig.app.json\" }, { \"path\": \"./packages/a\" }] }\n", "tsconfig.app.json": APP,
    "jsconfig.json": APP, "packages/a/tsconfig.json": NESTED, "packages/b/jsconfig.json": NESTED, "packages/c/TSConfig.json": NESTED, ...UNDER("packages/a/") });
  assert.equal(g.unrep, 1);
});

test("C-37 root `references` still count when no referenced config is in the snapshot (an unreadable reference is a missing config)", () => {
  const g = snapshotGraph({ "tsconfig.json": "{ \"files\": [], \"references\": [{ \"path\": \"./tsconfig.app.json\" }] }\n", ...BARREL_VIA_ALIAS });
  assert.equal(g.unrep, 1);
});

test("C-38 config diagnostics stay counted on top of the one unread-config issue (invalid root with references + nested config)", () => {
  const g = snapshotGraph({ "tsconfig.json": "{ \"references\": [{ \"path\": \"./tsconfig.app.json\" }]\n", "packages/a/tsconfig.json": NESTED, ...BARREL_VIA_ALIAS });
  assert.equal(g.unrep, 2);
});

test("C-39 control: only the root tsconfig.json plus non-config look-alikes (tsconfig.*.json, nested tsconfig.build.json, my-tsconfig.json, package.json) stays available", (t) => {
  const files = { "tsconfig.json": APP, "tsconfig.app.json": APP, "packages/a/tsconfig.build.json": NESTED, "config/my-tsconfig.json": NESTED, "packages/a/package.json": "{\"name\":\"a\"}\n", ...BARREL_VIA_ALIAS };
  const g = snapshotGraph(files);
  assert.ok(g.edges.includes("src/c.ts:Use -> src/impl.ts:q [importa]"), JSON.stringify(g.edges));
  assert.equal(g.unrep, 0);
  const p = project(t, files, { tests: false });
  for (const target of ["src/impl.ts", "src/index.ts"]) {
    const i = p.impact(target);
    assert.ok(affected(i).includes("src/c.ts"), target);
    assert.equal(i.status, "available", `${target} ${JSON.stringify(reasons(i))}`);
  }
});

test("C-40 legacy (non-snapshot) analysis ignores nested and case-variant configs exactly as before", (t) => {
  const p = project(t, { "tsconfig.json": "{ \"compilerOptions\": { \"allowJs\": true } }\n", "packages/a/tsconfig.json": NESTED, "src/jsconfig.json": NESTED, "JSConfig.json": NESTED, ...UNDER("packages/a/") }, { tests: false });
  const legacy = analyzeTypeScriptProject({ name: "fixture", absolutePath: p.repo }, LIMITS);
  assert.equal(legacy.unrepresentedImports, 0);
  assert.equal(legacy.metadata.pathAliasCount, 0);
});

test("C-41 snapshot confinement with unread nested, jsconfig and case-variant configs: detected from snapshot entries only, never read or probed on the host (0 host fs calls)", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "n1-unread-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const decoy = "{ \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@/*\": [\"src/*\"] } } }\n";
  for (const file of ["jsconfig.json", "src/jsconfig.json", "packages/a/tsconfig.json", "packages/b/jsconfig.json", "TSConfig.json"]) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), decoy);
  }
  const files = { "tsconfig.json": "{ \"compilerOptions\": { \"allowJs\": true } }\n", "jsconfig.json": NESTED, "src/jsconfig.json": NESTED,
    "packages/a/tsconfig.json": NESTED, "packages/c/JSConfig.json": NESTED, ...BARREL_VIA_ALIAS };
  const calls = [];
  const methods = ["readFileSync", "existsSync", "statSync", "lstatSync", "readdirSync", "realpathSync", "openSync", "accessSync", "readFile", "stat", "readdir"];
  const originals = methods.map((m) => [m, fs[m]]);
  for (const [m, original] of originals) fs[m] = function spy(...args) { calls.push(`${m} ${String(args[0])}`); return original.apply(this, args); };
  let g;
  try { g = snapshotGraph(files, root); } finally { for (const [m, original] of originals) fs[m] = original; }
  assert.deepEqual(calls, [], "no host file-system access during snapshot analysis");
  assert.equal(g.edges.some((edge) => edge.startsWith("src/c.ts:")), false, "no unread config is read, from the snapshot or the host");
  assert.equal(g.unrep, 1);
});

test("C-44 (Tester K3b) an empty root `references: []` names no config, so it is not counted: available", (t) => {
  const files = { "tsconfig.json": "{ \"compilerOptions\": { \"baseUrl\": \".\", \"paths\": { \"@/*\": [\"src/*\"] } }, \"references\": [] }\n", ...BARREL_VIA_ALIAS };
  const g = snapshotGraph(files);
  assert.ok(g.edges.includes("src/c.ts:Use -> src/impl.ts:q [importa]"), JSON.stringify(g.edges));
  assert.equal(g.unrep, 0);
  const p = project(t, files, { tests: false });
  for (const target of ["src/impl.ts", "src/index.ts"]) {
    const i = p.impact(target);
    assert.ok(affected(i).includes("src/c.ts"), target);
    assert.equal(i.status, "available", `${target} ${JSON.stringify(reasons(i))}`);
  }
});

test("C-48 (Reviewer A-13) .vscode stays excluded: a .vscode/tsconfig.json is rejected as snapshot input and never collected from disk, so it is not counted", (t) => {
  assert.throws(() => snapshotGraph({ "tsconfig.json": APP, ".vscode/tsconfig.json": NESTED, ...BARREL_VIA_ALIAS }), (error) => error.code === "invalid_context_sources");
  const files = { "tsconfig.json": APP, ".vscode/tsconfig.json": NESTED, ...BARREL_VIA_ALIAS };
  const p = project(t, files, { tests: false });
  for (const target of ["src/impl.ts", "src/index.ts"]) {
    const i = p.impact(target);
    assert.ok(affected(i).includes("src/c.ts"), target);
    assert.equal(i.status, "available", `${target} ${JSON.stringify(reasons(i))}`);
  }
});

// ---- Reviewer A-9 / A-10: pins for C-M9 and C-M12 ----
test("C-49 (Reviewer A-9) the D6a checker gets `pathsBasePath`, not baseUrl = root: a barrel re-export through an alias whose `paths` are declared, without baseUrl, in a base config in a subdirectory resolves (available)", (t) => {
  const files = { "tsconfig.json": "{ \"extends\": \"./config/base.json\" }\n", "config/base.json": "{ \"compilerOptions\": { \"paths\": { \"@lib/*\": [\"../src/*\"] } } }\n",
    "src/lib.js": A(1), "src/index.js": "export { a as b } from \"@lib/lib.js\";\n", "src/consumer.js": "import { b } from \"./index.js\";\nexport function use() { return b(); }\n" };
  const g = snapshotGraph(files);
  assert.ok(g.edges.includes("src/consumer.js:use -> src/lib.js:a [importa]"), JSON.stringify(g.edges));
  assert.equal(g.unrep, 0);
  assertFound(project(t, files).impact("src/lib.js"), "src/lib.js");
});

test("C-50 (Reviewer A-10) unresolved alias specifiers are counted per literal: two in one file count 2, not 1", (t) => {
  const files = { "tsconfig.json": tsconfig([["@lib/*", ["src/*"]]]), "src/x.js": A(1),
    "src/consumer.js": "import { a } from \"@lib/missing1.js\";\nimport { a as b } from \"@lib/missing2.js\";\nexport function use() { return [a(), b()]; }\n" };
  const g = snapshotGraph(files);
  assert.equal(g.unrep, 2);
  assertPartial(project(t, files).impact("src/x.js"), "src/x.js");
});

test("Impact follows emitted .js specifiers through a TypeScript barrel and ignores its JavaScript shadow", (t) => {
  const files = {
    "src/impl.ts": A(1),
    "src/impl.js": A(2),
    "src/index.ts": "export { a as b } from './impl.js';",
    "src/consumer.js": "import { b } from './index.js'; export function use() { return b(); }"
  };
  const p = project(t, files);
  for (const target of ["src/index.ts", "src/impl.ts"]) assertFound(p.impact(target), target);
  assert.deepEqual(affected(p.impact("src/impl.js")), []);
});

test("snapshot .jsx selects .tsx and .js selects .ts when the candidates coexist", () => {
  const files = { "src/x.ts": A(1), "src/x.tsx": A(2), "src/x.js": A(3), "src/x.jsx": A(4) };
  for (const [specifier, expected] of [["./x.jsx", "x.tsx"], ["./x.js", "x.ts"]]) {
    const g = snapshotGraph({ ...files, "src/consumer.js": CONSUMER(specifier) });
    assert.deepEqual(consumerEdgesTo(g), [`src/${expected}:a [importa]`]);
    assert.equal(g.unrep, 0);
  }
});

test("wildcard paths substitute emitted extensions while an explicit existing .js target stays exact", () => {
  const files = {
    "tsconfig.json": tsconfig([["@/*", ["src/*"]], ["@exact", ["src/x.js"]]]),
    "src/x.ts": A(1), "src/x.js": A(2)
  };
  for (const [specifier, expected] of [["@/x.js", "x.ts"], ["@exact", "x.js"]]) {
    const g = snapshotGraph({ ...files, "src/consumer.js": CONSUMER(specifier) });
    assert.deepEqual(consumerEdgesTo(g), [`src/${expected}:a [importa]`]);
    assert.equal(g.unrep, 0);
  }
});

test("an unresolved relative .js specifier keeps Impact partial even with a same-name fallback", (t) => {
  const files = { "src/unrelated.ts": A(1), "src/consumer.js": CONSUMER("./missing.js") };
  assert.equal(snapshotGraph(files).unrep, 1);
  assertPartial(project(t, files).impact("src/unrelated.ts"), "missing.js");
});

test("a declaration file takes precedence over JavaScript for a relative emitted specifier", () => {
  const g = snapshotGraph({
    "src/x.d.ts": "export declare function a(): number;",
    "src/x.js": A(1),
    "src/consumer.js": CONSUMER("./x.js")
  });
  assert.deepEqual(consumerEdgesTo(g), ["src/x.d.ts:a [importa]"]);
  assert.equal(g.unrep, 0);
});

test("explicit imports of admitted files with uppercase source extensions cannot be silently complete", () => {
  for (const extension of ["JS", "Ts", "JSX", "TSX"]) {
    const target = `src/X.${extension}`;
    const g = snapshotGraph({ [target]: A(1), "src/c.ts": `import './X.${extension}';` });
    assert.equal(g.unrep, 1, target);
  }
});

test("a tsconfig wildcard cannot overlap its own prefix and suffix", () => {
  const g = snapshotGraph({
    "tsconfig.json": tsconfig([["ab*b", ["src/*x.js"]]]),
    "src/x.js": A(1),
    "src/consumer.js": 'import "ab";'
  });
  assert.deepEqual(g.edges, []);
  assert.equal(g.unrep, 0);
});

test("a sibling .ts on disk cannot influence resolution inside a bounded snapshot", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "snapshot-js-extension-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "src"));
  fs.writeFileSync(path.join(root, "src/x.ts"), A(1));
  const files = { "src/consumer.js": CONSUMER("./x.js") };
  const missing = snapshotGraph(files, root);
  assert.equal(missing.unrep, 1);
  assert.deepEqual(missing.edges, []);
  const admitted = snapshotGraph({ ...files, "src/x.jsx": A(2) }, root);
  assert.deepEqual(consumerEdgesTo(admitted), ["src/x.jsx:a [importa]"]);
  assert.equal(admitted.unrep, 0);
});

test("legacy analysis retains the JavaScript target when a TypeScript sibling exists", (t) => {
  const p = project(t, { "src/x.ts": A(1), "src/x.js": A(2), "src/consumer.js": CONSUMER("./x.js") }, { tests: false });
  const legacy = analyzeTypeScriptProject({ name: "legacy", absolutePath: p.repo }, LIMITS);
  const nodes = new Map(legacy.nodes.map((node) => [node.id, node]));
  const targets = legacy.edges.filter((edge) => nodes.get(edge.from).file === "src/consumer.js")
    .map((edge) => nodes.get(edge.to).file);
  assert.deepEqual(targets, ["src/x.js"]);
});

test("baseUrl-only Impact follows bare imports and re-exports to the exact files under the base", (t) => {
  const p = project(t, {
    "tsconfig.json": JSON.stringify({ compilerOptions: { baseUrl: "modules" } }),
    "modules/source.ts": A(1),
    "modules/api/index.ts": "export { a as selected } from 'source';",
    "src/source.ts": A(2),
    "src/consumer.js": "import { selected } from 'api'; export function use() { return selected(); }"
  });
  for (const target of ["modules/source.ts", "modules/api/index.ts"]) assertFound(p.impact(target), target);
  assert.deepEqual(affected(p.impact("src/source.ts")), []);
});

test("an inherited baseUrl resolves bare names from its declaring directory and paths take precedence", () => {
  const files = {
    "tsconfig.json": JSON.stringify({ extends: "./config/base.json", compilerOptions: { paths: { alias: ["mapped"] } } }),
    "config/base.json": JSON.stringify({ compilerOptions: { baseUrl: "./modules" } }),
    "config/modules/alias.ts": A(1),
    "config/modules/mapped.ts": A(2),
    "config/modules/plain.ts": A(3),
    "modules/plain.ts": A(4)
  };
  for (const [name, target] of [["alias", "mapped"], ["plain", "plain"]]) {
    const g = snapshotGraph({ ...files, "src/consumer.js": CONSUMER(name) });
    assert.deepEqual(consumerEdgesTo(g), [`config/modules/${target}.ts:a [importa]`]);
    assert.equal(g.unrep, 0);
  }
});

test("a baseUrl module that is present but has no representable edge makes Impact partial", (t) => {
  const files = {
    "tsconfig.json": JSON.stringify({ compilerOptions: { baseUrl: "src" } }),
    "src/side.ts": "console.log('register');",
    "src/consumer.js": "import 'side'; export function use() {}"
  };
  assert.equal(snapshotGraph(files).unrep, 1);
  assertPartial(project(t, files).impact("src/side.ts"), "src/side.ts");
});

test("a baseUrl uses only snapshot files and does not count unmatched external packages or builtins", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-base-url-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "modules"));
  fs.writeFileSync(path.join(root, "modules/pkg.ts"), A(1));
  const files = {
    "tsconfig.json": JSON.stringify({ compilerOptions: { baseUrl: "modules" } }),
    "src/consumer.js": "import 'pkg'; import 'node:fs'; import 'third-party'; export function use() {}"
  };
  const hostCalls = ["existsSync", "readFileSync", "statSync", "readdirSync"].map((method) => t.mock.method(fs, method));
  const g = snapshotGraph(files, root);
  assert.deepEqual(g.edges, []);
  assert.equal(g.unrep, 0);

  const admitted = snapshotGraph({ ...files, "modules/pkg.ts": A(2),
    "src/consumer.js": CONSUMER("pkg") + "import 'node:fs'; import 'third-party';" }, root);
  assert.deepEqual(consumerEdgesTo(admitted), ["modules/pkg.ts:a [importa]"]);
  assert.equal(admitted.unrep, 0);
  for (const call of hostCalls) assert.equal(call.mock.callCount(), 0);
});

test("NEX-STAB-04: explicit Node imports do not bind to local homonyms", async (t) => {
  const origins = ["src/format.js", "src/format.d.ts"];
  const local = ["tests/dual-source.test.ts", "tests/relative-control.test.ts"];
  const consumer = (imports, use) => `${imports}\nexport function probe() { return ${use}; }\n`;
  const files = {
    [origins[0]]: "export function format(value) { return value; }",
    [origins[1]]: "export declare function format(value: string): string;",
    "tests/stdlib-direct.test.ts": consumer("import { format } from 'node:util';", "format('x')"),
    "tests/stdlib-rename.test.ts": consumer("import { format as nativeFormat } from 'node:util';", "nativeFormat('x')"),
    "tests/stdlib-default.test.ts": consumer("import format from 'node:util';", "format.format('x')"),
    [local[1]]: consumer("import { format } from '../src/format.js';", "format('x')"),
    [local[0]]: consumer(
      "import { format as nativeFormat } from 'node:util';\nimport { format as localFormat } from '../src/format.js';",
      "[nativeFormat('x'), localFormat('x')]"
    ),
    "tests/unrelated-native.test.ts": consumer("import { inspect } from 'node:util';", "inspect('x')")
  };

  const { result: graph } = snapshotGraph(files);
  assert.equal(graph.success, true);
  const byId = new Map(graph.nodes.map((node) => [node.id, node.file]));
  assert.deepEqual([...new Set(byId.values())].sort(), Object.keys(files).sort());
  const fixture = project(t, files, { tests: false });
  const impacts = origins.map(fixture.impact);
  const packs = origins.map(fixture.context);
  for (const { provider } of [...impacts, ...packs.map((pack) => pack.analysis)]) {
    assert.equal(provider.id, "native.typescript");
  }

  const edges = origins.map((origin) => graph.edges.filter((edge) => edge.relation === "imports"
    && byId.get(edge.to) === origin).map((edge) => byId.get(edge.from)).sort());
  const impacted = impacts.map((impact) => impact.affectedFiles.map(({ path, origins: [entry] }) =>
    [path, entry.minimumDistance, entry.witness.basis]).sort());
  const candidates = impacts.map((impact) => impact.affectedTests.candidates.map(({ path, provenance }) =>
    [path, provenance.basis, provenance.reason]).sort());
  const contextTests = packs.map((pack) => pack.sections.tests.items.map(({ path, confidence, provenance }) =>
    [path, confidence, provenance.reason]).sort());
  const surfaces = [
    ["graph imports", edges, [[], local]],
    ["affectedFiles", impacted, [[], local.map((file) => [file, 1, "structural"])]],
    ["affectedTests.candidates", candidates, [[], local.map((file) => [file, "heuristic", "test_path_convention"])]],
    ["Context Pack tests", contextTests, [[], local.map((file) => [file, "heuristic", "task_path_or_reference"])]],
  ];
  for (const [surface, actual, wanted] of surfaces) {
    await t.test(surface, (child) => {
      child.diagnostic(`NEX-STAB-04 ${JSON.stringify({ surface, origins, actual, expected: wanted })}`);
      assert.deepEqual(actual, wanted);
    });
  }
});
