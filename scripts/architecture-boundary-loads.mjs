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

function literal(node) {
  return node && ts.isStringLiteralLike(node) ? node.text : undefined;
}

function member(node) {
  if (ts.isPropertyAccessExpression(node)) return [node.expression, node.name.text];
  if (ts.isElementAccessExpression(node)) return [node.expression, literal(node.argumentExpression)];
  return [node, undefined];
}

function importedFrom(node) {
  while (node && !ts.isImportDeclaration(node)) node = node.parent;
  if (node) return builtinTarget(literal(node.moduleSpecifier));
}

function importedMember(node, checker, module, name) {
  const [base, property] = member(node);
  if (!ts.isIdentifier(base)) return false;
  const declaration = checker.getSymbolAtLocation(base)?.declarations?.[0];
  if (!declaration || importedFrom(declaration) !== module) return false;
  if (node === base && ts.isImportSpecifier(declaration)) {
    return (declaration.propertyName ?? declaration.name).text === name;
  }
  return property === name && (ts.isNamespaceImport(declaration) || ts.isImportClause(declaration));
}

function currentContext(args) {
  if (args.length !== 1) return false;
  const [base, property] = member(args[0]);
  return property === "url" && ts.isMetaProperty(base) && base.keywordToken === ts.SyntaxKind.ImportKeyword;
}

function globalName(node, name, checker) {
  return node && ts.isIdentifier(node) && node.text === name && !checker.getSymbolAtLocation(node)?.declarations?.length;
}

function commonModule(node, checker) {
  return ts.isCallExpression(node) && globalName(node.expression, "require", checker)
    && builtinTarget(literal(node.arguments[0])) === "node:module";
}

function constInitializer(declaration) {
  return declaration && ts.isVariableDeclaration(declaration) && (declaration.parent.flags & ts.NodeFlags.Const)
    ? declaration.initializer : undefined;
}

function requireFactory(node, checker) {
  const factory = resolveConst(node, checker);
  if (!factory) return false;
  if (importedMember(factory, checker, "node:module", "createRequire")) return true;
  const [base, property] = member(factory);
  if (property === "createRequire" && commonModule(base, checker)) return true;
  if (factory !== base || !ts.isIdentifier(base)) return false;
  const declaration = checker.getSymbolAtLocation(base)?.declarations?.[0];
  const binding = declaration && ts.isBindingElement(declaration) && ts.isObjectBindingPattern(declaration.parent);
  const initializer = binding && constInitializer(declaration.parent.parent);
  return initializer && !declaration.initializer && !declaration.dotDotDotToken
    && (declaration.propertyName ?? declaration.name).text === "createRequire" && commonModule(initializer, checker);
}

function resolveConst(node, checker) {
  const seen = new Set();
  while (ts.isIdentifier(node) && !seen.has(node)) {
    const initializer = constInitializer(checker.getSymbolAtLocation(node)?.declarations?.[0]);
    if (!initializer) return node;
    seen.add(node);
    node = initializer;
  }
  return seen.has(node) ? undefined : node;
}

function loader(node, checker) {
  const resolved = resolveConst(node, checker);
  if (!resolved || ts.isIdentifier(resolved)) return globalName(resolved, "require", checker);
  return ts.isCallExpression(resolved) && requireFactory(resolved.expression, checker) && currentContext(resolved.arguments);
}

function moduleCall(node, checker) {
  const { expression, arguments: args } = node;
  const [base, property] = member(expression);
  if (expression.kind === ts.SyntaxKind.ImportKeyword) return ["import()", args[0]];
  if (requireFactory(expression, checker)) {
    return currentContext(args) ? undefined : ["createRequire", args[0], "expected createRequire(import.meta.url)"];
  }
  const [receiver, namespace] = member(base);
  const globalProcess = globalName(base, "process", checker)
    || (namespace === "process" && globalName(receiver, "globalThis", checker));
  if ((globalProcess && property === "getBuiltinModule")
      || importedMember(expression, checker, "node:process", "getBuiltinModule")) {
    return ["getBuiltinModule", args[0]];
  }
  if (property === "resolve" && loader(base, checker)) {
    return ["require.resolve", args[0], args.length > 1 ? "custom require.resolve context" : undefined];
  }
  if (loader(expression, checker)) return ["require", args[0]];
}

function moduleReference(node, checker) {
  if (ts.isImportDeclaration(node)) return ["import", node.moduleSpecifier];
  if (ts.isExportDeclaration(node) && node.moduleSpecifier) return ["reexport", node.moduleSpecifier];
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    return ["import-equals", node.moduleReference.expression];
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return ["import-type", node.argument.literal];
  if (ts.isCallExpression(node)) return moduleCall(node, checker);
}

function scanLoads(source, checker) {
  const loads = source.parseDiagnostics.map((error) => ({ code: "parse-error", kind: "parse",
    cause: ts.flattenDiagnosticMessageText(error.messageText, " "), ...position(source, error.start ?? 0) }));
  function visit(node) {
    const reference = moduleReference(node, checker);
    if (reference) {
      const [kind, operand, error] = reference;
      const specifier = literal(operand);
      const cause = error ?? (specifier === undefined ? "expected a literal module specifier" : undefined);
      loads.push({ kind, specifier, ...position(source, (operand ?? node).getStart(source)),
        ...(cause ? { code: "unverifiable", cause } : {}) });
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
