// Offline inspection only. Never link, evaluate or check out the modules.
import assert from "node:assert/strict";
import { isUtf8 } from "node:buffer";
import { join } from "node:path";
import vm from "node:vm";
import { batchOutputBytes } from "../../tests/helpers/git-fixture.js";
import { offlineGit, projects } from "./natural-graph-cases.mjs";
import { blobId } from "./select-merge-checks.mjs";

export function inspectSource(bytes, id) {
  assert.equal(blobId(bytes), id, "Content does not match the tree");
  if (!isUtf8(bytes) || bytes.includes(0)) return "invalidText";
  let module;
  try {
    module = new vm.SourceTextModule(bytes.toString("utf8"));
  } catch (error) {
    if (error instanceof SyntaxError) return "syntax";
    throw error;
  }
  assert.equal(module.status, "unlinked");
  assert.ok(module.moduleRequests, "Use Node 22.22.2 with --experimental-vm-modules");
  return module.moduleRequests.map(({ specifier, attributes }) =>
    Object.keys(attributes).length ? { attributed: specifier } : specifier);
}

export function scanProject(directory, { repo, revision }) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  const git = offlineGit.bind(null, directory);
  assert.equal(git(["rev-parse", "--is-bare-repository"]).toString(), "true\n");
  assert.equal(git(["rev-parse", revision + "^{commit}"]).toString(), revision + "\n");
  const tree = git(["rev-parse", revision + "^{tree}"]).toString().trim();
  assert.match(tree, /^[0-9a-f]{40}$/);
  const listing = git(["ls-tree", "-rz", tree, "--", "src/"]);
  assert.ok(isUtf8(listing) && listing.at(-1) === 0);
  const paths = [], nonregular = [];
  for (const entry of listing.toString("utf8", 0, listing.length - 1).split("\0")) {
    if (!entry.endsWith(".js")) continue;
    const match = /^(\d{6}) (blob|commit) ([a-f0-9]{40})\t(src\/[\s\S]+\.js)$/.exec(entry);
    assert.ok(match);
    const [, mode, kind, id, path] = match;
    if (mode === "100644" && kind === "blob") paths.push([path, id]);
    else nonregular.push([path, mode]);
  }
  assert.ok(paths.length && paths.length <= 4096);
  const ids = [...new Set(paths.map(([, id]) => id))];
  const sizes = git(["cat-file", "--batch-check"], ids.join("\n") + "\n").toString().trimEnd().split("\n");
  assert.equal(sizes.length, ids.length);
  const blobs = ids.map((id, i) => {
    const match = /^([a-f0-9]{40}) blob (\d+)$/.exec(sizes[i]);
    assert.equal(match?.[1], id, "Missing or unexpected Git object");
    const length = Number(match[2]);
    assert.ok(Number.isSafeInteger(length));
    if (length > batchOutputBytes) return [id, length, "oversize"];
    const bytes = git(["cat-file", "blob", id], undefined, batchOutputBytes);
    assert.equal(bytes.length, length);
    return [id, length, inspectSource(bytes, id)];
  });
  return { repo, revision, tree, nonregular, paths, blobs };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const records = projects().map((p) => scanProject(join(process.argv[2], p.revision), p));
  console.log(JSON.stringify({ version: 1, node: process.version, records }));
}
