import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkArchitectureBoundaries } from "../scripts/check-architecture-boundaries.mjs";

const origin = "origin.ts";
const bridge = "bridge.ts";
const target = "dep.ts";
const rule = { id: "load-coverage", roots: [origin], forbid: { paths: [target], builtins: ["node:fs"] } };

function check(t, declarations, calls) {
  const root = mkdtempSync(join(tmpdir(), "nexus-load-coverage-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // The verifier only reads these files; the test never imports or evaluates them.
  writeFileSync(join(root, origin), 'export * from "./bridge.ts";');
  writeFileSync(join(root, bridge), [...declarations, ...calls.map((call) => `  ${call};`)].join("\n"));
  writeFileSync(join(root, target), 'throw new Error("fixture must not execute");');
  return checkArchitectureBoundaries({ root, policy: { schemaVersion: 1, rules: [rule] } });
}

function positions(items) {
  return items.filter(({ from }) => from === bridge).map(({ kind, target, line, column }) => [kind, target, line, column]);
}

function sameDecision(t, { declarations, calls, kind, expected, setupEdges = [] }) {
  const { diagnostics, edges } = check(t, declarations, calls);
  assert.deepEqual(positions(edges).filter(([observed]) => observed === kind),
    [...setupEdges, ...calls.map((_, index) => [kind, expected, declarations.length + index + 1, 3])]);
  assert.deepEqual(diagnostics.map(({ code, origin: from, chain, kind, line, column }) =>
    [code, from, chain, kind, line, column]), calls.map((_, index) =>
    ["forbidden", origin, [origin, bridge, expected], kind, declarations.length + index + 1, 3]));
}

test("getBuiltinModule keeps the built-in decision through lexical receivers, members and operands", (t) => {
  sameDecision(t, {
    declarations: [
      'import { getBuiltinModule as imported } from "node:process";',
      'import * as processModule from "node:process";',
      'import defaultProcess from "process";',
      'const builtin = "fs";',
      'const key = "getBuiltinModule";',
      'const host = globalThis;',
      'const receiver = host.process;',
      'const read = receiver[key];',
      'const readImport = imported;',
      'const importedReceiver = processModule;',
      'const { getBuiltinModule: readMember } = defaultProcess;',
      'const required = require("node:process");',
    ],
    calls: [
      'process.getBuiltinModule("node:fs")', 'globalThis["process"]["getBuiltinModule"]("fs")', 'imported("fs")',
      'processModule.getBuiltinModule("fs")', 'defaultProcess.getBuiltinModule("fs")', 'read(builtin)',
      'readImport(builtin)', 'importedReceiver[key](builtin)', 'readMember(builtin)', 'required.getBuiltinModule(builtin)',
    ],
    kind: "getBuiltinModule", expected: "node:fs",
  });
});

test("dynamic imports keep their target with statically known string operands", (t) => {
  sameDecision(t, {
    declarations: ['const basename = "dep";', 'const specifier = ("./" + basename + ".ts");', 'const alias = specifier;'],
    calls: ['import("./dep.ts")', 'import(alias)', 'import(`./${basename}.ts`)'],
    kind: "import()", expected: target,
  });
});

test("CommonJS require and createRequire share the target through static aliases and context", (t) => {
  sameDecision(t, {
    declarations: [
      'import { createRequire } from "node:module";',
      'const req = require;',
      'const moduleId = "node:module";',
      'const mod = req(moduleId);',
      'const { createRequire: make } = mod;',
      'const makeBuiltin = process.getBuiltinModule(moduleId).createRequire;',
      'const meta = import.meta;',
      'const url = meta.url;',
      'const specifier = "./dep.ts";',
      'const load = make(url);',
      'const alias = (load);',
    ],
    calls: [
      'require("./dep.ts")', 'req(specifier)', 'createRequire(import.meta.url)("./dep.ts")', 'alias(specifier)',
      'makeBuiltin(url)(specifier)', 'mod.createRequire(url)(specifier)',
    ],
    setupEdges: [["require", "node:module", 4, 13]],
    kind: "require", expected: target,
  });
});

test("require.resolve keeps CommonJS resolution through aliased and destructured members", (t) => {
  sameDecision(t, {
    declarations: [
      'import * as mod from "node:module";',
      'const context = import.meta.url;',
      'const load = mod.createRequire(context);',
      'const alias = require;',
      'const resolve = alias.resolve;',
      'const { resolve: find } = load;',
      'const specifier = "./dep.ts";',
    ],
    calls: ['require.resolve("./dep.ts")', 'load.resolve(specifier)', 'resolve(specifier)', 'find(specifier)'],
    kind: "require.resolve", expected: target,
  });
});

test("known loaders with unknown operands or contexts report each call and its traversal chain", (t) => {
  const declarations = [
    'import { createRequire as make } from "node:module";',
    'const read = process.getBuiltinModule;',
    'const resolve = require.resolve;',
    'const unknown = getSpecifier();',
    'const alien = make(getContext());',
    'const { resolve: alienResolve } = alien;',
    'const first = second; const second = first;',
    'const concat = `fs${suffix}`; const suffix = concat + "";',
  ];
  const cases = [
    ['read(unknown)', "getBuiltinModule", /literal/u],
    ['import(first)', "import()", /literal/u],
    ['require(`./${unknown}.ts`)', "require", /literal/u],
    ['resolve("./dep.ts", options)', "require.resolve", /custom require\.resolve context/u],
    ['alien("./dep.ts")', "require", /createRequire\(import\.meta\.url\)/u],
    ['alienResolve("./dep.ts")', "require.resolve", /createRequire\(import\.meta\.url\)/u],
    ['require(concat)', "require", /literal/u],
  ];
  const { diagnostics, edges } = check(t, declarations, cases.map(([call]) => call));
  const expected = [["createRequire", 5, 15, /createRequire\(import\.meta\.url\)/u],
    ...cases.map(([, kind, cause], index) => [kind, declarations.length + index + 1, 3, cause])];
  assert.deepEqual(diagnostics.map(({ code, origin, from, chain, kind, line, column }) =>
    [code, origin, from, chain, kind, line, column]), expected.map(([kind, line, column]) =>
    ["unverifiable", origin, bridge, [origin, bridge], kind, line, column]));
  diagnostics.forEach(({ cause }, index) => assert.match(cause, expected[index][3]));
  assert.deepEqual(positions(edges), [["import", "node:module", 1, 39]]);
});

test("shadowed and runtime aliases do not acquire loader provenance", (t) => {
  const { diagnostics, edges } = check(t, [
    'import { createRequire as make } from "node:module";',
    'const actual = process;',
    'let read = actual.getBuiltinModule;',
    'const unresolved = choose(require);',
    'function local(process, globalThis, require, make, actual) {',
    '  const { getBuiltinModule } = process;',
    '  const alias = actual.getBuiltinModule;',
    '  getBuiltinModule("fs"); alias("fs"); globalThis.process.getBuiltinModule("fs");',
    '  const load = require; load("./dep.ts"); make(unknown);',
    '}',
  ], ['read("fs")', 'unresolved("./dep.ts")', 'actual.getBuiltinModule("node:util")']);
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(positions(edges), [["import", "node:module", 1, 39], ["getBuiltinModule", "node:util", 13, 3]]);
});

test("a TypeScript type declaration does not hide an unambiguous lexical value", (t) => {
  sameDecision(t, {
    declarations: [
      'const load = require; type load = typeof require;',
      'function local(load) { type load = typeof require; load("fs"); }',
    ],
    calls: ['require("fs")', 'load("fs")'],
    kind: "require", expected: "node:fs",
  });
});

test("nested lexical bindings and named default imports keep getBuiltinModule provenance", (t) => {
  const declarations = [
    'import { default as p } from "node:process";',
    'const { process: { getBuiltinModule: read } } = globalThis;',
  ];
  const { diagnostics, edges } = check(t, declarations, [
    'read("fs")', 'read(unknown)', 'p.getBuiltinModule("fs")', 'p.getBuiltinModule(unknown)',
  ]);
  assert.deepEqual(positions(edges), [
    ["import", "node:process", 1, declarations[0].indexOf('"') + 1],
    ["getBuiltinModule", "node:fs", 3, 3], ["getBuiltinModule", "node:fs", 5, 3],
  ]);
  const findings = diagnostics.map(({ code, kind, origin: from, chain, line, column }) =>
    [line, code, kind, from, chain, column]);
  assert.deepEqual(findings, [
    [3, "forbidden", "getBuiltinModule", origin, [origin, bridge, "node:fs"], 3],
    [4, "unverifiable", "getBuiltinModule", origin, [origin, bridge], 3],
    [5, "forbidden", "getBuiltinModule", origin, [origin, bridge, "node:fs"], 3],
    [6, "unverifiable", "getBuiltinModule", origin, [origin, bridge], 3],
  ]);
});

test("static built-in namespace defaults keep loader provenance without widening runtime objects", (t) => {
  const declarations = [
    'import * as p from "node:process";',
    'import * as mod from "node:module";',
    'import processObject from "node:process";',
    'const { default: def } = p;',
    'const cjs = require("node:process");',
    'function shadow(p) { p.default.getBuiltinModule("fs"); }',
  ];
  const { diagnostics, edges } = check(t, declarations, [
    'p.default.getBuiltinModule("fs")', 'p.default.getBuiltinModule(unknown)',
    'mod["default"].createRequire(import.meta.url)("fs")',
    'process.default.getBuiltinModule("fs")', 'processObject.default.getBuiltinModule("fs")',
    'cjs.default.getBuiltinModule("fs")', 'p.default.default.getBuiltinModule("fs")',
    'def["getBuiltinModule"]("fs")',
  ]);
  const findings = diagnostics.map(({ code, kind, origin: from, chain, line, column }) =>
    [line, code, kind, from, chain, column]);
  assert.deepEqual({ edges: positions(edges), findings }, {
    edges: [
      ["import", "node:process", 1, 20], ["import", "node:module", 2, 22],
      ["import", "node:process", 3, 27], ["require", "node:process", 5, 13],
      ["getBuiltinModule", "node:fs", 7, 3], ["require", "node:fs", 9, 3], ["getBuiltinModule", "node:fs", 14, 3],
    ],
    findings: [
      [7, "forbidden", "getBuiltinModule", origin, [origin, bridge, "node:fs"], 3],
      [8, "unverifiable", "getBuiltinModule", origin, [origin, bridge], 3],
      [9, "forbidden", "require", origin, [origin, bridge, "node:fs"], 3],
      [14, "forbidden", "getBuiltinModule", origin, [origin, bridge, "node:fs"], 3],
    ],
  });
  assert.match(diagnostics[1].cause, /literal/u);
});

test("TypeScript import-equals preserves CommonJS loader provenance and local shadowing", (t) => {
  const declarations = [
    'import mod = require("node:module");',
    'import host = require("node:process");',
    'const { createRequire: make } = mod;',
    'const detect = host.getBuiltinModule;',
    'const load = make(import.meta.url);',
    'function local(host, mod, detect, load) {',
    '  host.getBuiltinModule("fs"); mod.createRequire(import.meta.url)("./dep.ts");',
    '  detect("fs"); load("./dep.ts");',
    '}',
  ];
  const { diagnostics, edges } = check(t, declarations, [
    'detect("fs")', 'load("./dep.ts")', 'detect(unknown)', 'load.resolve(unknown)',
  ]);
  assert.deepEqual(positions(edges), [
    ["import-equals", "node:module", 1, declarations[0].indexOf('"') + 1],
    ["import-equals", "node:process", 2, declarations[1].indexOf('"') + 1],
    ["getBuiltinModule", "node:fs", 10, 3], ["require", target, 11, 3],
  ]);
  assert.deepEqual(diagnostics.map(({ code, kind, origin: from, chain, line, column }) =>
    [code, kind, from, chain, line, column]), [
    ["forbidden", "getBuiltinModule", origin, [origin, bridge, "node:fs"], 10, 3],
    ["forbidden", "require", origin, [origin, bridge, target], 11, 3],
    ["unverifiable", "getBuiltinModule", origin, [origin, bridge], 12, 3],
    ["unverifiable", "require.resolve", origin, [origin, bridge], 13, 3],
  ]);
});

test("long lexical alias chains are checked without losing independent loads", (t) => {
  const links = 10_000;
  const declarations = ['import "node:path";', 'const load0 = require;',
    ...Array.from({ length: links }, (_, index) => `const load${index + 1} = load${index};`)];
  const { diagnostics, edges } = check(t, declarations, [`load${links}("fs")`, 'require("node:util")']);
  assert.deepEqual(positions(edges), [["import", "node:path", 1, 8],
    ["require", "node:fs", declarations.length + 1, 3], ["require", "node:util", declarations.length + 2, 3]],
  JSON.stringify(diagnostics));
  assert.deepEqual(diagnostics.map(({ code, chain, kind, line, column }) => [code, chain, kind, line, column]),
    [["forbidden", [origin, bridge, "node:fs"], "require", declarations.length + 1, 3]]);
});

test("long static concatenation chains keep their target decision and independent loads", (t) => {
  const links = 10_000;
  const declarations = ['import "node:path";', 'const s0 = "fs";',
    ...Array.from({ length: links }, (_, index) => `const s${index + 1} = s${index} + "";`)];
  const { diagnostics, edges } = check(t, declarations, [`require(s${links})`, 'require("node:util")']);
  const line = declarations.length + 1;
  assert.deepEqual(positions(edges), [["import", "node:path", 1, 8],
    ["require", "node:fs", line, 3], ["require", "node:util", line + 1, 3]], JSON.stringify(diagnostics));
  assert.deepEqual(diagnostics.map(({ code, chain, kind, line, column }) => [code, chain, kind, line, column]),
    [["forbidden", [origin, bridge, "node:fs"], "require", line, 3]]);
});

test("coincident nested require calls retain both positions and edges even for the same target", (t) => {
  const inline = 'require("node:module").createRequire(import.meta.url)';
  const outerColumn = inline.length + 3;
  const { diagnostics, edges } = check(t, [], [
    `${inline}("node:fs")`, `${inline}("node:module")`, 'require("node:util")',
  ]);
  assert.deepEqual(positions(edges), [
    ["require", "node:fs", 1, outerColumn], ["require", "node:module", 1, 3],
    ["require", "node:module", 2, outerColumn], ["require", "node:module", 2, 3], ["require", "node:util", 3, 3],
  ]);
  assert.deepEqual(diagnostics.map(({ code, chain, kind, line, column }) => [code, chain, kind, line, column]),
    [["forbidden", [origin, bridge, "node:fs"], "require", 1, outerColumn]]);
});
