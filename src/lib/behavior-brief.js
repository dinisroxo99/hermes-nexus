import path from "node:path";
import ts from "typescript";
import { collectContextSources, isContextPathAllowed } from "./project-context-files.js";
import { buildProjectImpact } from "./project-impact-service.js";
import { isTestPath } from "./test-path.js";
import { extractBehaviorExamples } from "./test-behavior-examples.js";

const stem = (file) => path.posix.parse(file).name;
const NOTE = "Prior test behavior (partial, inferred). Follow the requested change over conflicting examples.";
const LIMIT = 6;

function normalize(request) {
  const { target, maxBytes = 768 } = request ?? {};
  if (!isContextPathAllowed(target) || !/\.[jt]s$/.test(target) || isTestPath(target)
      || !/^[a-zA-Z_$][a-zA-Z0-9_$]{0,63}$/.test(stem(target))
      || !Number.isInteger(maxBytes) || maxBytes < 256 || maxBytes > 2048
      || Object.keys(request).some((key) => !["target", "maxBytes"].includes(key))) {
    throw new TypeError("invalid_behavior_brief");
  }
  return { target, symbol: stem(target), maxBytes };
}

function matches(file, target, symbol) {
  if (file === target) return true;
  const name = stem(file);
  if (!/\.[jt]s$/.test(file)) return false;
  if (name === symbol && !isTestPath(file)) return true;
  const prefix = target.match(/^(.*\/)(?:src|source)\//)?.[1];
  if (prefix && !file.startsWith(prefix)) return false;
  return (isTestPath(file) || /-test$/.test(name))
    && name.replace(/[.-](test|spec)$/, "") === symbol;
}

// Only render a restricted signature on the named top-level declaration, never arbitrary JSDoc text.
function signature(file, symbol) {
  let source;
  try {
    source = ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, true);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
  if (source.parseDiagnostics.length) return null;
  for (const statement of source.statements) {
    const declaration = ts.isVariableStatement(statement) ? statement.declarationList.declarations[0] : statement;
    if (declaration.name?.getText(source) !== symbol) continue;
    const tag = ts.getJSDocTags(statement).find((item) => item.tagName.text === "sig");
    const type = typeof tag?.comment === "string" ? tag.comment.trim() : "";
    const atom = "(?:Number|Boolean|String|Object|Array|Function|[a-z])";
    if (type.length > 96 || !new RegExp("^" + atom + "(?: (?:->|\\|) " + atom + ")+$").test(type)) continue;
    const line = source.getLineAndCharacterOfPosition(tag.getStart(source)).line + 1;
    return { line, example: symbol + " " + type, kind: "contract", reason: "declared_signature" };
  }
  return null;
}

function candidates(files, request) {
  const assertions = [];
  const contracts = [];
  const seen = new Set();
  for (const file of files) {
    const origin = { path: file.path, sha256: file.sha256 };
    if (file.path === request.target) {
      const item = signature(file, request.symbol);
      if (item) contracts.push({ ...item, origin });
      continue;
    }
    for (const item of extractBehaviorExamples(file.text, request.symbol)) {
      if (seen.has(item.example)) continue;
      seen.add(item.example);
      assertions.push({ ...item, origin, reason: "matching_test_name_and_call" });
    }
  }
  const ordinary = assertions.filter((item) => item.kind === "example");
  const edges = assertions.filter((item) => item.kind === "edge");
  // Include one normal result, then favor distinct boundary outcomes over repeated examples.
  const results = new Set();
  const first = [];
  const rest = [];
  for (const item of edges) {
    const key = item.example.split(" => ").at(-1);
    (results.has(key) ? rest : first).push(item);
    results.add(key);
  }
  return [...contracts, ...ordinary.slice(0, 1), ...first, ...rest, ...ordinary.slice(1)];
}

function select(entries, maxBytes) {
  const items = [];
  const render = () => [NOTE, ...items.map((item) => item.example)].join("\n");
  for (const entry of entries) {
    if (items.length >= LIMIT) break;
    items.push(entry);
    if (Buffer.byteLength(render()) > maxBytes) items.pop();
  }
  const text = items.length ? render() : NOTE + "\nNo supported examples found.";
  return { items, text, omitted: entries.length - items.length };
}

export function buildBehaviorBrief(projectId, request, options = {}) {
  const input = normalize(request);
  const { target, symbol, maxBytes } = input;
  let observed;
  // The normal scan may exhaust its file budget before reaching tests. Apply the same safety
  // checks and entry limits while reading matching modules and same-stem tests.
  const collectSources = (project, config) => {
    observed = collectContextSources(project, config, (file) => matches(file, target, symbol));
    return observed;
  };
  const impact = buildProjectImpact(projectId, { paths: [target] }, { ...options, collectSources });
  const source = impact.observation.targetSource;
  const ambiguous = observed.files.some((f) =>
    f.path !== target && stem(f.path) === symbol && !isTestPath(f.path));
  if (ambiguous) throw new Error("behavior_evidence_unavailable");
  if (!source || impact.revision.status !== "available" || !observed.files.some((f) =>
    f.path === target && f.sha256 === source.hash)) throw new Error("behavior_evidence_unavailable");
  const { items, text, omitted } = select(candidates(observed.files, input), maxBytes);
  return {
    projectId: impact.projectId, revision: impact.revision, target: source, snapshotToken: impact.snapshotToken,
    kind: "behavior", symbol, items, text,
    coverage: { incomplete: true, basis: "static_same_stem_tests", maxBytes, matchedTestFiles: observed.files.length - 1,
      sourceLimited: observed.truncated, omitted, truncated: omitted > 0, selectionLimit: LIMIT,
      unsupported: ["dynamic_assertions", "other_file_names", "runtime_results"] }
  };
}
