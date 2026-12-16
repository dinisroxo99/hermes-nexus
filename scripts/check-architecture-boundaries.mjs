import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  builtinTarget, canonicalPath, isIntegrity, lockedPackage, packageDirectory, packageName,
  readJson, resolveLoad, sourceLoads,
} from "./architecture-boundary-loads.mjs";

const policyFile = "docs/project-intelligence/architecture-boundary-exceptions.json";
const maxLoadVisits = 500_000;
const forbidFields = {
  paths: canonicalPath,
  prefixes: (prefix) => typeof prefix === "string" && prefix.endsWith("/") && canonicalPath(prefix.slice(0, -1)),
  builtins: (target) => typeof target === "string" && target.startsWith("node:") && builtinTarget(target) === target,
  packages: packageName,
};

function fields(value, keys) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).every((key) => keys.includes(key));
}

function text(value) {
  return typeof value === "string" && value.trim().length > 0 && value === value.trim();
}

function list(value, accepts, min = 0) {
  return Array.isArray(value) && value.length >= min && Array.from(value).every(accepts)
    && new Set(value).size === value.length;
}

function validRule(rule) {
  const isRoot = (root) => canonicalPath(root) && !root.split("/").includes("node_modules");
  if (!fields(rule, ["id", "roots", "forbid"]) || !text(rule.id) || !list(rule.roots, isRoot, 1)) return false;
  if (rule.forbid === undefined) return true;
  return fields(rule.forbid, Object.keys(forbidFields))
    && Object.entries(rule.forbid).every(([key, values]) => list(values, forbidFields[key]));
}

function validPackage(record, ruleIds) {
  if (!fields(record, ["name", "version", "integrity", "entry", "traverse", "rules"]) || !canonicalPath(record.entry)
      || !packageName(record.name) || !text(record.version) || !isIntegrity(record.integrity)
      || typeof record.traverse !== "boolean") return false;
  return packageDirectory(record.entry)?.name === record.name
    && (record.rules === undefined || list(record.rules, (id) => ruleIds.includes(id), 1));
}

function validatePolicy(policy) {
  if (!fields(policy, ["schemaVersion", "rules", "packages", "exceptions"]) || policy.schemaVersion !== 1) {
    throw new Error("expected schemaVersion 1 and known policy fields");
  }
  const { rules, packages = [], exceptions = [] } = policy;
  if (!list(rules, validRule, 1)) throw new Error("invalid rules, roots or forbid lists");
  const ids = rules.map(({ id }) => id);
  if (!list(ids, text)) throw new Error("duplicate rule id");
  if (!Array.isArray(exceptions)) throw new Error("exceptions must be an array");
  if (!list(packages, (record) => validPackage(record, ids))) throw new Error("invalid package boundary record");
  const scopes = new Set();
  for (const { entry, rules: appliesTo = ids } of packages) {
    for (const id of appliesTo) {
      const key = JSON.stringify([id, entry]);
      if (scopes.has(key)) throw new Error(`overlapping package boundary for ${id}: ${entry}`);
      scopes.add(key);
    }
  }
  return { rules, packages, exceptions };
}

function exceptionTarget(target) {
  if (!text(target)) return false;
  if (target.startsWith("node:")) return builtinTarget(target) === target;
  if (!target.startsWith("package:")) return canonicalPath(target);
  const specifier = target.slice("package:".length);
  const parts = specifier.split("/");
  return canonicalPath(specifier) && packageName(parts.slice(0, specifier.startsWith("@") ? 2 : 1).join("/"));
}

function validException(entry, rules) {
  if (!fields(entry, ["rule", "origin", "target", "chain", "reason", "owner", "removalTask"])) return false;
  const rule = rules.find(({ id }) => id === entry.rule);
  return rule?.roots.includes(entry.origin) && [entry.reason, entry.owner, entry.removalTask].every(text)
    && exceptionTarget(entry.target) && list(entry.chain, text, 2) && entry.chain[0] === entry.origin
    && entry.chain.at(-1) === entry.target && entry.chain.slice(0, -1).every(canonicalPath);
}

function exceptionDiagnostic(entry, code, cause, extra = {}) {
  const { rule, origin, chain } = entry ?? {};
  return { rule: text(rule) ? rule : null, origin: text(origin) ? origin : null,
    chain: Array.isArray(chain) ? chain.filter(text) : [], code, cause, ...extra };
}

function exceptionKey(rule, chain) {
  return JSON.stringify([rule, chain[0], chain.at(-1), chain]);
}

function indexExceptions({ rules, exceptions }, diagnostics) {
  const valid = new Map();
  const seen = new Set();
  for (const [index, entry] of exceptions.entries()) {
    if (!validException(entry, rules)) {
      const cause = "expected an exact chain and complete metadata";
      diagnostics.push(exceptionDiagnostic(entry, "invalid-exception", cause, { index }));
      continue;
    }
    const key = exceptionKey(entry.rule, entry.chain);
    if (seen.has(key)) {
      diagnostics.push(exceptionDiagnostic(entry, "duplicate-exception", "exception identity is repeated", { index }));
      valid.delete(key);
    } else {
      valid.set(key, { entry, index, used: false });
      seen.add(key);
    }
  }
  return valid;
}

function report(context, code, cause, extra = {}) {
  const { rule, chain, state } = context;
  state.diagnostics.push({ rule: rule.id, origin: chain[0], chain, code, cause, ...extra });
}

function forbidden(rule, edge) {
  const { paths = [], prefixes = [], builtins = [], packages = [] } = rule.forbid ?? {};
  const file = edge.package?.entry ?? edge.target;
  return paths.includes(file) || prefixes.some((prefix) => file.startsWith(prefix))
    || builtins.includes(edge.target) || packages.includes(edge.package?.name);
}

function permittedException({ rule, chain, state }) {
  const match = state.exceptions.get(exceptionKey(rule.id, chain));
  if (!match) return false;
  match.used = true;
  state.waivers++;
  return true;
}

function packageEdge({ state, rule, activePackage }, resolved, location) {
  const { directory, name, subpath } = location;
  if (!state.pins.has(directory)) state.pins.set(directory, lockedPackage(state.root, location));
  const evidence = { ...state.pins.get(directory), entry: resolved.target };
  if (activePackage === directory) return { target: resolved.target, traverse: true, directory, package: evidence };
  const record = state.packages.find(({ entry, rules }) => entry === resolved.target && (!rules || rules.includes(rule.id)));
  const terminal = resolved.packageTarget ?? `package:${name}/${subpath}`;
  if (!record) return { target: terminal, package: evidence, failure: "no boundary for this resolved entry and rule" };
  if (record.version !== evidence.version || record.integrity !== evidence.integrity) {
    return { target: terminal, package: evidence, failure: "package boundary version or integrity does not match lockfile" };
  }
  return { target: record.traverse ? resolved.target : terminal, traverse: record.traverse, directory, package: evidence };
}

function resolveEdge(context, from, load) {
  const { root, resolutions } = context.state;
  const key = JSON.stringify([from, load.kind, load.specifier]);
  if (!resolutions.has(key)) resolutions.set(key, resolveLoad(root, from, load));
  const resolved = resolutions.get(key);
  if (resolved.builtin) return { target: resolved.target };
  const location = packageDirectory(resolved.target);
  return location ? packageEdge(context, resolved, location) : { target: resolved.target, traverse: true };
}

function follow(context, from, load) {
  const { state, rule, chain } = context;
  if (load.code) {
    const { code, cause, ...location } = load;
    report(context, code, cause, { from, ...location });
    return;
  }
  let edge;
  try {
    edge = resolveEdge(context, from, load);
  } catch (error) {
    report({ ...context, chain: [...chain, load.specifier] }, "unresolved", error.message, { from, ...load });
    return;
  }
  const key = JSON.stringify([rule.id, from, load.line, load.column, load.kind]);
  const extra = { from, ...load, target: edge.target, ...(edge.package ? { package: edge.package } : {}) };
  state.edges.set(key, { rule: rule.id, ...extra });
  const next = { ...context, chain: [...chain, edge.target], activePackage: edge.directory };
  if (edge.failure) report(next, "package-boundary", edge.failure, extra);
  else if (chain.includes(edge.target)) report(next, "cycle", "dependency revisits a module in the chain", extra);
  else {
    if (forbidden(rule, edge) && !permittedException(next)) {
      report(next, "forbidden", "dependency matches a forbidden target", extra);
    }
    return edge.traverse ? next : undefined;
  }
}

function walk(context) {
  const { state, chain } = context;
  const from = chain.at(-1);
  try {
    if (!state.sources.has(from)) state.sources.set(from, sourceLoads(state.root, from));
  } catch (error) {
    report(context, "unresolved", error.message, { from });
    return;
  }
  return state.sources.get(from);
}

function pushFrame(stack, context) {
  const { state, rule, chain, activePackage } = context;
  const key = JSON.stringify([rule.id, chain.at(-1), activePackage]);
  if (state.clean.has(key)) return;
  const stamp = state.diagnostics.length + state.waivers;
  stack.push({ context, loads: walk(context) ?? [], cursor: 0, key, stamp });
}

function traverseRoots(rules, state) {
  let visits = 0;
  for (const rule of rules) {
    for (const origin of rule.roots) {
      const stack = [];
      pushFrame(stack, { rule, chain: [origin], state });
      while (stack.length) {
        const frame = stack.at(-1);
        const { context, loads, cursor } = frame;
        if (cursor === loads.length) {
          // A complete suffix without diagnostics or waivers has no chain-dependent verdict to revisit.
          if (frame.stamp === state.diagnostics.length + state.waivers) state.clean.add(frame.key);
          stack.pop();
          continue;
        }
        const from = context.chain.at(-1);
        const load = loads[frame.cursor++];
        if (visits === state.maxVisits) {
          const { kind, specifier, line, column } = load;
          report(context, "traversal-limit", `coverage incomplete after ${state.maxVisits} load visits`,
            { from, kind, specifier, line, column });
          return false;
        }
        visits++;
        const next = follow(context, from, load);
        if (next) pushFrame(stack, next);
      }
    }
  }
  return true;
}

function failed(code, error) {
  return { diagnostics: [{ rule: null, origin: null, chain: [], code, cause: error.message }], edges: [] };
}

export function checkArchitectureBoundaries({ root, policy, maxVisits = maxLoadVisits }) {
  if (!Number.isSafeInteger(maxVisits) || maxVisits < 1 || maxVisits > maxLoadVisits) {
    return failed("invalid-limit", new Error("expected a positive traversal budget up to the default limit"));
  }
  let config;
  try {
    config = validatePolicy(policy);
  } catch (error) {
    return failed("invalid-policy", error);
  }
  const diagnostics = [];
  const edges = new Map();
  try {
    root = fs.realpathSync(root);
    if (!fs.statSync(root).isDirectory()) throw new Error("checkout root is not a directory");
  } catch (error) {
    return failed("invalid-root", error);
  }
  const exceptions = indexExceptions(config, diagnostics);
  const complete = traverseRoots(config.rules, { root, diagnostics, edges, exceptions, packages: config.packages,
    pins: new Map(), sources: new Map(), resolutions: new Map(), clean: new Set(), waivers: 0, maxVisits });
  if (!complete) return { diagnostics, edges: [] };
  for (const { entry, index, used } of exceptions.values()) {
    if (!used) {
      diagnostics.push(exceptionDiagnostic(entry, "unused-exception", "no forbidden chain used this exception", { index }));
    }
  }
  return { diagnostics, edges: [...edges.values()] };
}

function cli() {
  let result;
  try {
    if (process.argv.length !== 2) throw new Error("no arguments are supported");
    const root = fs.realpathSync(fileURLToPath(new URL("../", import.meta.url)));
    result = checkArchitectureBoundaries({ root, policy: readJson(root, policyFile) });
  } catch (error) {
    result = failed("policy-read", error);
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exitCode = result.diagnostics.length ? 1 : 0;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) cli();
