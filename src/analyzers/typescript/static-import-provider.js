import path from "node:path";
import ts from "typescript";
import { normalizeProviderDescriptor } from "../common/analyzer-provider-contract.js";

export const STATIC_IMPORT_PROVIDER = normalizeProviderDescriptor({
  id: "native.typescript.static-imports",
  version: "1",
  kind: "native",
  priority: 210,
  languages: ["typescript", "javascript"],
  capabilities: { boundedSourceAnalysis: "structural", dependencies: "structural" }
});

const SCRIPT_KINDS = {
  ".js": ts.ScriptKind.JS, ".jsx": ts.ScriptKind.JSX, ".ts": ts.ScriptKind.TS, ".tsx": ts.ScriptKind.TSX
};
const scriptKind = (name) => SCRIPT_KINDS[path.posix.extname(name).toLowerCase()];
const isJavaScript = (name) => /\.jsx?$/i.test(name);

function importResolver(files) {
  const paths = new Set(files.map((file) => file.path));
  const host = { fileExists: (name) => name.startsWith("/") && paths.has(name.slice(1)), readFile: () => undefined };
  const options = { moduleResolution: ts.ModuleResolutionKind.Bundler, allowJs: true };
  const cache = ts.createModuleResolutionCache("/", (name) => name, options);
  return (from, specifier) => {
    if (!/^\.\.?\//.test(specifier) || /[\\?#\0]/.test(specifier)) return null;
    const relative = path.posix.join(path.posix.dirname(from), specifier);
    if (relative === ".." || relative.startsWith("../")) return null;
    // Runtime JS imports bind the literal implementation even when a sibling declaration file exists.
    if (isJavaScript(from)) return isJavaScript(relative) && paths.has(relative) ? relative : null;
    const { resolvedModule } = ts.resolveModuleName(specifier, "/" + from, options, host, cache);
    return resolvedModule?.resolvedFileName.slice(1) ?? null;
  };
}

function importedPaths(file, resolve) {
  const source = ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, false, scriptKind(file.path));
  const targets = new Set();
  if (source.parseDiagnostics.length) return targets;
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const target = resolve(file.path, statement.moduleSpecifier.text);
    if (target) targets.add(target);
  }
  return [...targets].sort();
}

export function analyzeStaticImports(snapshot, limits) {
  const files = snapshot.files.filter((file) => scriptKind(file.path));
  const retained = files.slice(0, limits.nodeLimit);
  const nodes = retained.map(({ path: file }) => ({ id: file, file, label: "<module>", kind: "module" }));
  const included = new Set(nodes.map((node) => node.file));
  // Resolve against the whole authorized snapshot so truncation cannot redirect an import to a different file.
  const resolve = importResolver(files);
  const edges = [];
  for (const file of retained) {
    for (const target of importedPaths(file, resolve)) {
      if (!included.has(target)) continue;
      if (edges.length === limits.edgeLimit) return { nodes, edges, limited: true };
      edges.push({ from: file.path, to: target, relation: "imports" });
    }
  }
  return { nodes, edges, limited: retained.length < files.length };
}
