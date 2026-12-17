import fs from "node:fs";
import { isBuiltin } from "node:module";
import path from "node:path";
import ts from "typescript";

export function canonicalPath(value) {
  return typeof value === "string" && value.split("/").every((part) => part && part !== "." && part !== "..")
    && !/[\\:%*\p{Cc}?#\[\]<>|]/u.test(value);
}

export function builtinTarget(value) {
  return isBuiltin(value) ? `node:${value.replace(/^node:/u, "")}` : undefined;
}

export function repoPath(root, absolute) {
  const relative = path.relative(root, absolute).split(path.sep).join("/");
  if (!canonicalPath(relative)) throw new Error("path is outside the checkout or is not canonical");
  return relative;
}

export function checkoutFile(root, absolute) {
  const relative = repoPath(root, absolute);
  if (fs.realpathSync(absolute) !== absolute) throw new Error(`symlink is not auditable: ${relative}`);
  if (!fs.statSync(absolute).isFile()) throw new Error(`not a file: ${relative}`);
  return relative;
}

export function readJson(root, file) {
  const absolute = path.join(root, file);
  checkoutFile(root, absolute);
  return JSON.parse(fs.readFileSync(absolute, "utf8"));
}

function position(source, offset) {
  const { line, character } = source.getLineAndCharacterOfPosition(offset);
  return { line: line + 1, column: character + 1 };
}

const globals = new Map([["require", "require"], ["process", "node:process"], ["globalThis", "globalThis"]]);
const members = new Map([
  ["globalThis.process", "node:process"], ["node:process.getBuiltinModule", "getBuiltinModule"],
  ["node:module.createRequire", "createRequire"], ["require.resolve", "require.resolve"], ["import.meta.url", "url"],
]);
const callKinds = new Set(["import()", "createRequire", "require", "require.resolve", "getBuiltinModule"]);

function memberValue(receiver, property) {
  const kind = receiver?.namespace && property === "default" ? receiver.kind : members.get(`${receiver?.kind}.${property}`);
  if (kind) return { kind, error: receiver.error };
}

function builtinFacade(value, namespace = false) {
  const kind = typeof value === "string" && builtinTarget(value);
  if (kind === "node:module" || kind === "node:process") return { kind, namespace };
}

function* bindingValue(node, checker) {
  const declarations = checker.getSymbolAtLocation(node)?.declarations
    ?.filter((decl) => !ts.isTypeAliasDeclaration(decl) && !ts.isInterfaceDeclaration(decl));
  if (!declarations?.length) return { kind: globals.get(node.text) };
  if (declarations.length !== 1) return;
  const [decl] = declarations;
  if (ts.isVariableDeclaration(decl) || ts.isBindingElement(decl)) return yield decl;
  const cjs = ts.isImportEqualsDeclaration(decl) && !decl.isTypeOnly && ts.isExternalModuleReference(decl.moduleReference);
  const named = ts.isImportSpecifier(decl);
  const namespace = ts.isNamespaceImport(decl);
  const clause = named ? decl.parent.parent : namespace ? decl.parent : decl;
  const specifier = cjs ? decl.moduleReference.expression : ts.isImportClause(clause) && clause.parent.moduleSpecifier;
  const facade = builtinFacade(specifier && ts.isStringLiteralLike(specifier) && specifier.text, namespace);
  const name = named && (decl.propertyName ?? decl.name).text;
  return !name || name === "default" ? facade : memberValue(facade, name);
}

function* joinStrings(parts) {
  const values = [];
  for (const part of parts) values.push(typeof part === "string" ? part : yield part);
  if (values.every((value) => typeof value === "string")) return values.join("");
}

function* expressionValue(node, checker) {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isIdentifier(node)) return yield* bindingValue(node, checker);
  if (ts.isParenthesizedExpression(node)) return yield node.expression;
  if (ts.isVariableDeclaration(node) && (node.parent.flags & ts.NodeFlags.Const)) return yield node.initializer;
  if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent) && !node.initializer && !node.dotDotDotToken) {
    const name = node.propertyName ?? node.name;
    return memberValue(yield node.parent.parent, name.text ?? (yield name.expression));
  }
  if (ts.isPropertyAccessExpression(node)) return memberValue(yield node.expression, node.name.text);
  if (ts.isElementAccessExpression(node)) return memberValue(yield node.expression, yield node.argumentExpression);
  if (ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword) return { kind: "import.meta" };
  if (node.kind === ts.SyntaxKind.ImportKeyword) return { kind: "import()" };
  if (ts.isTemplateExpression(node)) {
    const parts = node.templateSpans.flatMap(({ expression, literal }) => [expression, literal.text]);
    return yield* joinStrings([node.head.text, ...parts]);
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return yield* joinStrings([node.left, node.right]);
  }
  if (!ts.isCallExpression(node)) return;
  const { kind, error } = (yield node.expression) ?? {};
  if (kind === "createRequire") {
    const valid = node.arguments.length === 1 && (yield node.arguments[0])?.kind === "url";
    return { kind: "require", error: valid ? undefined : "expected createRequire(import.meta.url)" };
  }
  if (!error && (kind === "require" || kind === "getBuiltinModule")) return builtinFacade(yield node.arguments[0]);
}

function moduleReference(node, valueOf) {
  if (ts.isImportDeclaration(node)) return ["import", node.moduleSpecifier];
  if (ts.isExportDeclaration(node) && node.moduleSpecifier) return ["reexport", node.moduleSpecifier];
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    return ["import-equals", node.moduleReference.expression];
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return ["import-type", node.argument.literal];
  if (!ts.isCallExpression(node)) return;
  const { kind, error } = valueOf(node.expression) ?? {};
  if (!callKinds.has(kind)) return;
  const cause = kind === "createRequire" ? valueOf(node)?.error : error
    ?? (kind === "require.resolve" && node.arguments.length > 1 ? "custom require.resolve context" : undefined);
  if (kind !== "createRequire" || cause) return [kind, node.arguments[0], cause];
}

function scanLoads(source, checker) {
  const loads = source.parseDiagnostics.map((error) => ({ code: "parse-error", kind: "parse",
    cause: ts.flattenDiagnosticMessageText(error.messageText, " "), ...position(source, error.start ?? 0) }));
  const values = new Map();
  const calls = new Map();
  function valueOf(node) {
    const stack = [];
    while (true) {
      if (node && !values.has(node)) {
        // A dependency on an active node is unknown; otherwise resume with its memoised value.
        values.set(node, undefined);
        stack.push({ node, steps: expressionValue(node, checker) });
      }
      if (!stack.length) return values.get(node);
      const { done, value } = stack.at(-1).steps.next(values.get(node));
      node = done ? stack.pop().node : value;
      if (done) values.set(node, value);
    }
  }
  function visit(node) {
    const reference = moduleReference(node, valueOf);
    if (reference) {
      const [kind, operand, error] = reference;
      const call = ts.isCallExpression(node);
      const value = call ? valueOf(operand) : operand && ts.isStringLiteralLike(operand) && operand.text;
      const specifier = typeof value === "string" ? value : undefined;
      const cause = error ?? (specifier === undefined ? "expected a literal module specifier" : undefined);
      const start = (call ? node : operand ?? node).getStart(source);
      const load = { kind, specifier, ...position(source, start), ...(cause ? { code: "unverifiable", cause } : {}) };
      const key = `${kind}:${start}`;
      // For a shared start, retain the inner call's start and locate the outer opening parenthesis.
      calls.get(key)?.();
      if (call) calls.set(key, () => Object.assign(load, position(source, node.arguments.pos - 1)));
      loads.push(load);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return loads;
}

export function sourceLoads(root, file) {
  if (file.endsWith(".json")) {
    readJson(root, file);
    return [];
  }
  if (!/\.[cm]?[jt]sx?$/u.test(file)) throw new Error(`unsupported source format: ${file}`);
  const absolute = path.join(root, file);
  checkoutFile(root, absolute);
  const source = ts.createSourceFile(file, fs.readFileSync(absolute, "utf8"), ts.ScriptTarget.Latest, true);
  // Bind local names for shadowing without reading tsconfig, declarations, or imported modules.
  const host = { getSourceFile: (name) => name === file ? source : undefined, getCurrentDirectory: () => "",
    getCanonicalFileName: (name) => name, getDefaultLibFileName: () => "", useCaseSensitiveFileNames: () => true,
    fileExists: (name) => name === file, readFile: (name) => name === file ? source.text : undefined };
  const program = ts.createProgram([file], { noResolve: true, noLib: true, types: [], allowJs: true }, host);
  return scanLoads(source, program.getTypeChecker());
}

export function packageName(value) {
  return typeof value === "string" && /^(?:@[a-z\d][a-z\d._-]*\/)?[a-z\d][a-z\d._-]*$/u.test(value);
}

function fromPackageSpecifier(specifier) {
  if (!canonicalPath(specifier)) return [];
  const parts = specifier.split("/");
  const name = parts.splice(0, specifier.startsWith("@") ? 2 : 1).join("/");
  return packageName(name) ? [name, parts.join("/")] : [];
}

function tryMissing(read) {
  try {
    return read();
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
  }
}

function checkedEntry(root, absolute, suffixes = [""]) {
  for (const suffix of suffixes) {
    const candidate = absolute + suffix;
    const relative = repoPath(root, candidate);
    const actual = tryMissing(() => fs.realpathSync(candidate));
    if (!actual) continue;
    if (actual !== candidate) throw new Error(`symlink is not auditable: ${relative}`);
    if (fs.statSync(actual).isFile()) return relative;
  }
}

function resolveFile(root, absolute, common, allowDirectory = common) {
  const suffixes = common ? ["", ".js", ".json", ".node"] : [""];
  const entry = checkedEntry(root, absolute, suffixes);
  return entry ?? (allowDirectory ? resolveDirectory(root, absolute) : undefined);
}

function resolveDirectory(root, absolute) {
  const directory = repoPath(root, absolute);
  const manifest = tryMissing(() => readJson(root, `${directory}/package.json`));
  const main = manifest?.main;
  const mainFile = main && typeof main === "string" && packageFile(root, directory, main, "legacy-main");
  return mainFile || resolveFile(root, path.join(absolute, "index"), true, false);
}

function packageFile(root, directory, entry, mode) {
  const relative = entry.replace(/^\.\//u, "");
  if (!canonicalPath(relative) || relative.split("/").includes("node_modules")) {
    throw new Error(`unsupported package entry in ${directory}`);
  }
  const absolute = path.join(root, directory, relative);
  if (mode === "common-subpath") return resolveFile(root, absolute, true);
  return mode === "legacy-main" ? (resolveFile(root, absolute, true, false)
    ?? resolveFile(root, path.join(absolute, "index"), true, false)) : checkedEntry(root, absolute);
}

function exportTarget(value, conditions) {
  if (typeof value === "string" && value.startsWith("./")) return value;
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("unsupported package exports target");
  for (const [condition, target] of Object.entries(value)) {
    if (!conditions.has(condition)) continue;
    const entry = exportTarget(target, conditions);
    if (entry !== undefined) return entry;
  }
}

function packageEntry(root, { directory, manifest }, subpath, common) {
  const exports = manifest.exports;
  if (exports !== undefined && exports !== null) {
    const keys = Object.keys(exports);
    const map = keys.some((key) => key.startsWith("."));
    if (map && keys.some((key) => !key.startsWith("."))) throw new Error("mixed package exports keys");
    const key = subpath ? `./${subpath}` : ".";
    const value = map && Object.hasOwn(exports, key) ? exports[key] : !map && !subpath ? exports : undefined;
    if (value === undefined) throw new Error(`missing exact package export: ${key}`);
    const conditions = new Set(["node", "node-addons", "module-sync", "default", common ? "require" : "import"]);
    const entry = exportTarget(value, conditions);
    if (!entry) throw new Error(`no active package export: ${key}`);
    return packageFile(root, directory, entry, "exact");
  }
  if (subpath) return packageFile(root, directory, subpath, common ? "common-subpath" : "exact");
  const main = manifest.main;
  if (main !== undefined && typeof main !== "string") throw new Error(`invalid main in ${directory}`);
  return (main && packageFile(root, directory, main, "legacy-main")) || packageFile(root, directory, "index.js", "exact");
}

function installedPackage(root, from, name) {
  let scopeFound = false;
  let directory;
  for (let cursor = path.join(root, path.dirname(from)); ; cursor = path.dirname(cursor)) {
    const atNodeModules = path.basename(cursor) === "node_modules";
    if (!scopeFound && !atNodeModules) {
      const scope = path.join(cursor, "package.json");
      const manifest = tryMissing(() => readJson(root, repoPath(root, scope)));
      if (manifest?.name === name && manifest.exports != null) return { directory: repoPath(root, cursor), manifest };
      scopeFound = manifest !== undefined;
    }
    if (!directory && !atNodeModules) {
      const absolute = path.join(cursor, "node_modules", name);
      if (tryMissing(() => fs.lstatSync(absolute))) directory = repoPath(root, absolute);
    }
    if (atNodeModules) scopeFound = true;
    if (cursor === root || (scopeFound && directory)) break;
  }
  if (!directory) throw new Error(`package is not installed inside checkout: ${name}`);
  return { directory, manifest: readJson(root, `${directory}/package.json`) };
}

export function packageDirectory(file) {
  const parts = file.split("/");
  const index = parts.lastIndexOf("node_modules");
  if (index < 0) return undefined;
  const end = index + (parts[index + 1]?.startsWith("@") ? 3 : 2);
  const name = parts.slice(index + 1, end).join("/");
  if (!packageName(name) || parts.length <= end) throw new Error(`invalid installed package path: ${file}`);
  return { directory: parts.slice(0, end).join("/"), name, subpath: parts.slice(end).join("/") };
}

export function isIntegrity(value) {
  return typeof value === "string" && /^sha(?:1|256|384|512)-[A-Za-z\d+/]+={0,2}$/u.test(value);
}

export function lockedPackage(root, { directory, name }) {
  const manifest = readJson(root, `${directory}/package.json`);
  const lock = readJson(root, "package-lock.json");
  const pin = lock.packages?.[directory];
  if (manifest.name !== name || (pin?.name !== undefined && pin.name !== name)) throw new Error(`name mismatch: ${name}`);
  if (typeof manifest.version !== "string" || manifest.version !== pin?.version) throw new Error(`version mismatch: ${name}`);
  if (!isIntegrity(pin.integrity) || pin.link) throw new Error(`missing installed integrity in lockfile: ${name}`);
  return { name, version: pin.version, integrity: pin.integrity };
}

export function resolveLoad(root, file, { specifier, kind }) {
  const builtin = builtinTarget(specifier);
  if (builtin) return { target: builtin, builtin: true };
  if (kind === "getBuiltinModule") throw new Error("expected a known Node builtin");
  const common = ["require", "require.resolve", "import-equals"].includes(kind);
  if (/^\.\.?\//u.test(specifier) && !/[\\:%*\p{Cc}?#\[\]<>|]/u.test(specifier)) {
    const absolute = path.resolve(root, path.dirname(file), specifier);
    const directoryOnly = /\/(?:\.{1,2})?$/u.test(specifier);
    const target = directoryOnly ? (common && resolveDirectory(root, absolute)) : resolveFile(root, absolute, common);
    if (!target) throw new Error(`module file not found: ${repoPath(root, absolute)}`);
    return { target };
  }
  const [name, subpath] = fromPackageSpecifier(specifier);
  if (!name) throw new Error("unsupported module specifier or resolution context");
  const installed = installedPackage(root, file, name);
  const target = packageEntry(root, installed, subpath, common);
  if (!target) throw new Error(`package entry not found: ${specifier}`);
  if (packageDirectory(target)?.directory !== installed.directory) throw new Error(`not a locked installed package: ${name}`);
  return { target, packageTarget: `package:${specifier}` };
}
