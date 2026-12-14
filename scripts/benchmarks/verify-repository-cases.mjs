// Independent check for these two frozen corpora. V8 parses module requests without linking or evaluating code.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import vm from "node:vm";

function readManifest(file) {
  return JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
}

function frozenSources(directory, revision) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("invalid_revision");
  const git = (...args) => execFileSync("git", ["--no-replace-objects", ...args], {
    cwd: directory, encoding: "utf8", maxBuffer: 8 * 1024 * 1024, env: { PATH: process.env.PATH }
  });
  const files = git("ls-tree", "-r", "--name-only", "-z", revision).split("\0")
    .filter((name) => /\.(?:[cm]?js|ts)$/.test(name));
  return new Map(files.map((file) => [file, git("cat-file", "blob", revision + ":" + file)]));
}

function destination(files, importer, specifier) {
  const relative = path.posix.join(path.posix.dirname(importer), specifier);
  // Only the pinned p-limit declaration check needs TypeScript extension substitution.
  if (importer.endsWith(".ts") && relative.endsWith(".js")) {
    for (const suffix of [".ts", ".d.ts"]) {
      const file = relative.slice(0, -3) + suffix;
      if (files.has(file)) return file;
    }
  }
  if (files.has(relative)) return relative;
  throw new Error("unresolved_local_request: " + importer + " -> " + specifier);
}

export function consumers(files) {
  const reverse = new Map([...files.keys()].map((file) => [file, new Set()]));
  for (const [file, source] of files) {
    const script = file.endsWith(".ts") ? stripTypeScriptTypes(source) : source;
    const parsed = new vm.SourceTextModule(script, { identifier: file });
    for (const specifier of parsed.dependencySpecifiers) {
      if (!/^\.\.?\//.test(specifier)) continue;
      reverse.get(destination(files, file, specifier)).add(file);
    }
  }
  return reverse;
}

export function expectedPaths(graph, target, accept) {
  if (!graph.has(target)) throw new Error("unknown_target");
  const seen = new Set([target]);
  for (const file of seen) {
    for (const consumer of graph.get(file)) seen.add(consumer);
  }
  seen.delete(target);
  return [...seen].filter(accept).sort();
}

function checkProject(project, directory) {
  const graph = consumers(frozenSources(directory, project.revision));
  for (const c of project.cases) {
    const prefix = c.kind === "tests" ? "tests/" : "src/";
    const accept = project.id === "p-limit" ? (name) => name.startsWith("test.") || name.includes(".test-")
      : (name) => name.startsWith(prefix) && name.endsWith(".js");
    const observed = expectedPaths(graph, c.target, accept);
    if (JSON.stringify(observed) !== JSON.stringify([...c.expected].sort())) {
      throw new Error("oracle_mismatch: " + c.id + " " + JSON.stringify(observed));
    }
  }
  return { project: project.id, revision: project.revision, modules: graph.size, matched: project.cases.length };
}

if (process.argv[1] === import.meta.filename) {
  const [, , pLimit, nexus = path.resolve(import.meta.dirname, "../..")] = process.argv;
  if (!pLimit || !vm.SourceTextModule) throw new Error("Use --experimental-vm-modules and supply a p-limit checkout");
  const [project, limit] = readManifest("repository-cases.json").projects;
  const extension = readManifest("repository-extension.json");
  if (project.id !== extension.project || project.revision !== extension.revision || limit.id !== "p-limit") {
    throw new Error("unbound_oracle_project");
  }
  project.cases.push(...extension.cases);
  console.log(JSON.stringify([checkProject(project, nexus), checkProject(limit, pLimit)]));
}
