import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { checkArchitectureBoundaries } from "../scripts/check-architecture-boundaries.mjs";

const origin = "src/core.ts";
const target = "src/runtime.ts";
const bridge = "src/lib/bridge.ts";

function put(root, file, contents) {
  const location = path.join(root, file);
  fs.mkdirSync(path.dirname(location), { recursive: true });
  fs.writeFileSync(location, typeof contents === "string" ? contents : JSON.stringify(contents));
}

function checkout(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-architecture-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [file, contents] of Object.entries(files)) put(root, file, contents);
  return root;
}

const policy = (overrides = {}) => ({ schemaVersion: 1, packages: [], exceptions: [],
  rules: [{ id: "R1", roots: [origin], forbid: { paths: [target] } }], ...overrides });
const check = (t, files, overrides) => checkArchitectureBoundaries({ root: checkout(t, files), policy: policy(overrides) });
const shape = ({ rule, origin, chain, code }) => ({ rule, origin, chain, code });

test("inventories a safe resolved edge and reports a direct forbidden edge at its source", (t) => {
  const { diagnostics, edges } = check(t, {
    [origin]: 'import "./safe.ts";\nimport "./runtime.ts";',
    "src/safe.ts": 'throw new Error("must never execute");',
    [target]: "export {};",
  });
  assert.deepEqual(diagnostics.map(shape), [{ rule: "R1", origin, chain: [origin, target], code: "forbidden" }]);
  assert.equal(diagnostics[0].line, 2);
  assert.equal(diagnostics[0].column, 8);
  assert.equal(diagnostics[0].specifier, "./runtime.ts");
  assert.deepEqual(edges.map(({ from, target: to }) => [from, to]), [[origin, "src/safe.ts"], [origin, target]]);
});

test("follows a reexport through src/lib without hiding the chain", (t) => {
  const result = check(t, {
    [origin]: 'import "./lib/bridge.ts";', [bridge]: 'export * from "../runtime.ts";', [target]: "export {};",
  });
  assert.deepEqual(result.diagnostics.map(shape), [{ rule: "R1", origin, chain: [origin, bridge, target],
    code: "forbidden" }]);
  assert.equal(result.diagnostics[0].from, bridge);
  assert.equal(result.diagnostics[0].kind, "reexport");
});

test("statically follows literal import() but refuses computed import() with its position", (t) => {
  const result = check(t, {
    [origin]: 'import(`./runtime.ts`);\nimport(`./${name}.ts`);', [target]: "export {};",
  });
  assert.deepEqual(result.diagnostics.map(({ code, line }) => [code, line]), [["forbidden", 1], ["unverifiable", 2]]);
  assert.match(result.diagnostics[1].cause, /literal/u);
});

test("recognizes CommonJS, import-equals and createRequire aliases, not shadowed names", (t) => {
  const result = check(t, { [origin]: [
    'import { createRequire } from "node:module";',
    "const make = createRequire;",
    "const factory = make;",
    "const load = factory(import.meta.url);",
    'function unrelated(make, load) { make("/not-a-context"); load("./not-a-dependency.ts"); }',
    'require("./runtime.ts");',
    'load.resolve("./runtime.ts");',
    'import runtime = require("./runtime.ts");',
    'load("./runtime.ts");',
    'load(variable);',
  ].join("\n"), [target]: "export {};" });
  assert.deepEqual(result.diagnostics.map(({ code, kind, line }) => [code, kind, line]), [
    ["forbidden", "require", 6], ["forbidden", "require.resolve", 7],
    ["forbidden", "import-equals", 8], ["forbidden", "require", 9], ["unverifiable", "require", 10],
  ]);
});

test("recognizes destructured CommonJS createRequire aliases and rejects unresolved package contexts", (t) => {
  const { diagnostics } = check(t, { [origin]: [
    'const { createRequire: make } = require("node:module");',
    'const load = make(import.meta.url);',
    'const alias = load;',
    'alias.resolve("./runtime.ts");',
    'require("./runtime.ts/");',
  ].join("\n"), [target]: "export {};" });
  assert.deepEqual(diagnostics.map(({ code, line }) => [code, line]), [["forbidden", 4], ["unresolved", 5]]);
});

test("rejects unidentified createRequire and require.resolve contexts", (t) => {
  const result = check(t, { [origin]: [
    'import * as mod from "node:module";',
    'const make = mod.createRequire;',
    'const alien = make("/elsewhere/package.json");',
    'require.resolve("./runtime.ts", { paths: search });',
  ].join("\n"), [target]: "export {};" });
  assert.deepEqual(result.diagnostics.map(({ code, line }) => [code, line]), [["unverifiable", 3], ["unverifiable", 4]]);
  assert.match(result.diagnostics[0].cause, /createRequire\(import\.meta\.url\)/u);
});

test("recognizes global process and globalThis.process, but not shadowed receivers", (t) => {
  const rules = [{ id: "R1", roots: [origin], forbid: { builtins: ["node:fs"] } }];
  const result = check(t, { [origin]: [
    'process.getBuiltinModule("fs");', 'process.getBuiltinModule(value);',
    'globalThis.process.getBuiltinModule("node:fs");', 'globalThis["process"]["getBuiltinModule"](value);',
    'function local(globalThis, process) { globalThis.process.getBuiltinModule("fs"); process.getBuiltinModule(value); }',
  ].join("\n") }, { rules });
  assert.deepEqual(result.diagnostics.map(({ code, line, chain }) => [code, line, chain]), [
    ["forbidden", 1, [origin, "node:fs"]], ["unverifiable", 2, [origin]],
    ["forbidden", 3, [origin, "node:fs"]], ["unverifiable", 4, [origin]],
  ]);
});

test("reports a missing file, an escape, an external symlink and an arbitrary protocol", (t) => {
  const other = checkout(t, { "outside.ts": "export {};" });
  const root = checkout(t, { [origin]: [
    'import "./absent.ts";', 'import "../../outsider.ts";', 'import "./link/outside.ts";', 'import "https://bad.test/m.js";',
  ].join("\n") });
  fs.symlinkSync(other, path.join(root, "src/link"), "junction");
  const { diagnostics, edges } = checkArchitectureBoundaries({ root, policy: policy() });
  assert.deepEqual(diagnostics.map(({ code, line }) => [code, line]), [
    ["unresolved", 1], ["unresolved", 2], ["unresolved", 3], ["unresolved", 4],
  ]);
  assert.match(diagnostics[1].cause, /outside the checkout/u);
  assert.match(diagnostics[2].cause, /symlink/u);
  assert.match(diagnostics[3].cause, /specifier/u);
  assert.deepEqual(edges, []);
});

test("fails a cycle and preserves the back edge and full cycle chain", (t) => {
  const result = check(t, { [origin]: 'import "./lib/bridge.ts";', [bridge]: 'import "../core.ts";' });
  assert.deepEqual(result.diagnostics.map(shape), [{ rule: "R1", origin, chain: [origin, bridge, origin],
    code: "cycle" }]);
  assert.ok(result.edges.some((edge) => edge.from === bridge && edge.target === origin));
});

test("fails closed rather than reporting coverage after exhausting the traversal budget", (t) => {
  const next = (level) => `import "./a${level}.ts"; import "./b${level}.ts";`;
  const files = { [origin]: next(0) };
  // The graph is valid; a deliberately smaller budget must not certify a partial traversal.
  for (let level = 0; level < 18; level++) {
    for (const branch of ["a", "b"]) files[`src/${branch}${level}.ts`] = level === 17 ? "" : next(level + 1);
  }
  const { diagnostics, edges } = checkArchitectureBoundaries({ root: checkout(t, files), policy: policy(), maxVisits: 64 });
  assert.deepEqual(diagnostics.map(({ code, rule, origin }) => [code, rule, origin]), [["traversal-limit", "R1", origin]]);
  assert.deepEqual(edges, []);
});

const alternate = "src/lib/alternate.ts";
const legacy = { rule: "R1", origin, target, chain: [origin, bridge, target],
  reason: "temporary fixture dependency", owner: "architecture", removalTask: "NEX-ARCH-TEST" };

function legacyGraph(t, exceptions, files = {}) {
  return check(t, {
    [origin]: 'import "./lib/bridge.ts";', [bridge]: 'export * from "../runtime.ts";', [target]: "export {};", ...files,
  }, { exceptions });
}

test("grants only the full exception chain and continues beyond the waived edge", (t) => {
  const result = legacyGraph(t, [legacy], {
    [origin]: 'import "./lib/bridge.ts"; import "./lib/alternate.ts";',
    [alternate]: 'export * from "./bridge.ts";', [target]: 'import "./absent.ts";',
  });
  assert.deepEqual(result.diagnostics.map(({ code, chain }) => [code, chain]), [
    ["unresolved", [origin, bridge, target, "./absent.ts"]],
    ["forbidden", [origin, alternate, bridge, target]],
    ["unresolved", [origin, alternate, bridge, target, "./absent.ts"]],
  ]);
});

test("rejects duplicate exceptions without waiving their edge", (t) => {
  const result = legacyGraph(t, [legacy, { ...legacy, reason: "different metadata, same chain" }]);
  assert.deepEqual(result.diagnostics.map(({ code }) => code), ["duplicate-exception", "forbidden"]);
});

test("rejects an unused otherwise-valid exception", (t) => {
  const result = legacyGraph(t, [legacy], { [bridge]: "export {};" });
  assert.deepEqual(result.diagnostics.map(shape), [{ rule: "R1", origin, chain: legacy.chain, code: "unused-exception" }]);
});

test("a valid waiver does not mask a cycle beyond its edge", (t) => {
  const result = legacyGraph(t, [legacy], { [target]: 'import "./core.ts";' });
  assert.deepEqual(result.diagnostics.map(shape), [{ rule: "R1", origin, chain: [...legacy.chain, origin], code: "cycle" }]);
});

test("rejects malformed, cyclic and unknown-rule exceptions", (t) => {
  const result = legacyGraph(t, [{ ...legacy, owner: " " }, { ...legacy, rule: "R2" },
    { ...legacy, chain: [origin, bridge, origin, target] }, { ...legacy, target: "src/*.ts" }]);
  assert.deepEqual(result.diagnostics.map(({ code }) => code), Array(4).fill("invalid-exception").concat("forbidden"));
});

test("rejects unknown policy fields and non-canonical roots", (t) => {
  const invalid = [{ id: "R1", roots: [origin], forbid: { path: [target] } }, { id: "R1", roots: ["src/../core.ts"] }];
  for (const rule of invalid) {
    const { diagnostics, edges } = check(t, { [origin]: "export {};" }, { rules: [rule] });
    assert.deepEqual(diagnostics.map(({ code }) => code), ["invalid-policy"]);
    assert.deepEqual(edges, []);
  }
});

const packageDir = "node_modules/yaml-fixture";
const browser = `${packageDir}/browser/index.js`;
const browserLeaf = `${packageDir}/browser/parse.js`;
const node = `${packageDir}/dist/index.js`;
const info = `${packageDir}/package.json`;
const name = "yaml-fixture";
const version = "2.9.1";
const integrity = "sha512-3NxN8+78OdzbT7C/WjGsyfPAtJaN3FNDsWxv7Y7mcDsT/oOmgW8BpyQQFFBnvZE3j9Y2Sdz1ULFLezL7Eb2yFw==";

function packageFiles(source) {
  return { [origin]: source, [browser]: 'export * from "./parse.js";', [browserLeaf]: 'import "node:fs";',
    [node]: 'throw new Error("must not execute the opaque Node entry");',
    [info]: { name, version, exports: { ".": { types: "./index.d.ts", import: "./dist/index.js", default: "./dist/index.js" },
      "./package.json": "./package.json" } },
    "package-lock.json": { lockfileVersion: 3, packages: { [packageDir]: { version, integrity } } } };
}

const pkg = (entry, traverse, rules) => ({ name, version, integrity, entry, traverse, rules });

test("audits the physically selected browser package closure without letting a Node entry cover R1", (t) => {
  const rules = [{ id: "R1", roots: [origin], forbid: { builtins: ["node:fs"] } }, { id: "R2", roots: [origin] }];
  const packages = [pkg(browser, true), pkg(node, false, ["R2"])];
  const result = check(t, packageFiles(`import "../${browser}"; import "${name}";`), { rules, packages });
  assert.deepEqual(result.diagnostics.map(({ rule, code, chain }) => [rule, code, chain]), [
    ["R1", "forbidden", [origin, browser, browserLeaf, "node:fs"]],
    ["R1", "package-boundary", [origin, `package:${name}`]],
  ]);
  const leaf = result.edges.find((edge) => edge.rule === "R2" && edge.target === `package:${name}`);
  assert.deepEqual(leaf.package, { name, version, integrity, entry: node });
});

test("traverses the installed YAML browser ESM from its physical entry without executing it", (t) => {
  const directory = "node_modules/yaml";
  const entry = `${directory}/browser/index.js`;
  const lock = JSON.parse(fs.readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  const installed = new URL(`../${directory}/`, import.meta.url);
  const root = checkout(t, { [origin]: `import "../${entry}";`, "package-lock.json": lock });
  put(root, `${directory}/package.json`, fs.readFileSync(new URL("package.json", installed), "utf8"));
  fs.cpSync(fileURLToPath(new URL("browser/", installed)), path.join(root, directory, "browser"), { recursive: true });
  const pin = lock.packages[directory];
  const packages = [{ name: "yaml", version: pin.version, integrity: pin.integrity, entry, traverse: true, rules: ["R1"] }];
  const { diagnostics, edges } = checkArchitectureBoundaries({ root, policy: policy({ packages }) });
  assert.deepEqual(diagnostics, []);
  const resolved = new Set(edges.map((edge) => edge.target));
  assert.ok(resolved.size > 60);
  assert.ok([...resolved].every((target) => target.startsWith(`${directory}/browser/`)));
  const hotPaths = ["parse/parser.js", "compose/composer.js"];
  assert.ok(hotPaths.every((file) => resolved.has(`${directory}/browser/dist/${file}`)));
});

test("resolves the installed Node package entries without executing the opaque packages", (t) => {
  const entries = [
    ["yaml", "dist/index.js", 'import "yaml";'], ["minimatch", "dist/esm/index.js", 'import "minimatch";'],
    ["ts-morph", "dist/ts-morph.js", 'import "ts-morph";'], ["typescript", "lib/typescript.js", 'import "typescript";'],
    ["typescript", "package.json", 'require.resolve("typescript/package.json");'],
  ];
  const lock = JSON.parse(fs.readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  const root = checkout(t, { [origin]: entries.map(([, , source]) => source).join("\n"), "package-lock.json": lock });
  const packages = entries.map(([name, file]) => {
    const directory = `node_modules/${name}`;
    const entry = `${directory}/${file}`;
    const { version, integrity } = lock.packages[directory];
    const manifest = fs.readFileSync(new URL(`../${directory}/package.json`, import.meta.url), "utf8");
    put(root, `${directory}/package.json`, manifest);
    if (file !== "package.json") put(root, entry, fs.readFileSync(new URL(`../${entry}`, import.meta.url), "utf8"));
    return { name, version, integrity, entry, traverse: false };
  });
  const { diagnostics, edges } = checkArchitectureBoundaries({ root, policy: policy({ packages }) });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(edges.map((edge) => edge.package.entry), packages.map(({ entry }) => entry));
});

test("binds a public require.resolve package subpath to the exact locked entry and package name", (t) => {
  const rules = [{ id: "R1", roots: [origin], forbid: { packages: [name] } }];
  const files = packageFiles(`require.resolve("${name}/package.json");`);
  const result = check(t, files, { rules, packages: [pkg(info, false)] });
  assert.deepEqual(result.diagnostics.map(shape), [{ rule: "R1", origin, chain: [origin, `package:${name}/package.json`],
    code: "forbidden" }]);
  assert.equal(result.edges[0].package.entry, info);
});

test("resolves legacy CommonJS package subpaths: file before directory main before index", (t) => {
  const dir = `${packageDir}/subdir`;
  const main = `${dir}/main.cjs`;
  const file = `${dir}.js`;
  const files = { ...packageFiles(`require("${name}/subdir");`), [info]: { name, version },
    [`${dir}/package.json`]: { main: "main.cjs" }, [main]: "", [`${dir}/index.js`]: "" };
  const packages = [pkg(file, false), pkg(main, false)];
  for (const [fixture, expected] of [[files, main], [{ ...files, [file]: "" }, file]]) {
    const { diagnostics, edges } = check(t, fixture, { packages });
    assert.deepEqual(diagnostics, []);
    assert.deepEqual(edges.map((edge) => edge.package.entry), [expected]);
  }
});

test("refuses an unexported package subpath, unlisted entry, manifest mismatch or integrity mismatch", (t) => {
  const missingExport = check(t, packageFiles(`import "${name}/dist/index.js";`), { packages: [pkg(node, false)] });
  assert.equal(missingExport.diagnostics[0].code, "unresolved");
  assert.match(missingExport.diagnostics[0].cause, /export/u);
  const files = packageFiles(`import "${name}";`);
  assert.equal(check(t, files).diagnostics[0].code, "package-boundary");
  const mismatch = check(t, { ...files, [info]: { ...files[info], version: "1.0.0" } }, { packages: [pkg(node, false)] });
  assert.match(mismatch.diagnostics[0].cause, /version/u);
  const pin = { ...pkg(node, false), integrity: integrity.replace("3Nx", "9Nx") };
  assert.match(check(t, files, { packages: [pin] }).diagnostics[0].cause, /integrity/u);
});

test("CLI resolves the fixed policy relative to its own checkout and exits deterministically", (t) => {
  const root = checkout(t, { [origin]: 'import "./runtime.ts";', [target]: "export {};" });
  const dir = path.join(root, "node_modules");
  fs.mkdirSync(dir);
  const typescript = path.dirname(path.dirname(fileURLToPath(import.meta.resolve("typescript"))));
  fs.symlinkSync(typescript, path.join(dir, "typescript"), "junction");
  const scripts = ["check-architecture-boundaries.mjs", "architecture-boundary-loads.mjs"];
  for (const file of scripts) {
    put(root, `scripts/${file}`, fs.readFileSync(new URL(`../scripts/${file}`, import.meta.url), "utf8"));
  }
  put(root, "docs/project-intelligence/architecture-boundary-exceptions.json", policy());
  const run = () => spawnSync(process.execPath, [path.join(root, "scripts/check-architecture-boundaries.mjs")],
    { encoding: "utf8", cwd: path.join(root, "src") });
  const failure = run();
  assert.equal(failure.status, 1, failure.stderr);
  assert.equal(JSON.parse(failure.stdout).diagnostics[0].code, "forbidden");
  assert.equal(run().stdout, failure.stdout);
  put(root, origin, "export {};");
  const success = run();
  assert.equal(success.status, 0, success.stderr);
  assert.deepEqual(JSON.parse(success.stdout), { diagnostics: [], edges: [] });
});
